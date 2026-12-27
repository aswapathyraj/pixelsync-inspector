import {
  isCandidateElement,
  resolveInitialCandidate,
  stepCandidate,
} from '@/content/dom-candidates';
import { buildElementSnapshot, createElementRef } from '@/content/dom-snapshot';
import { ElementRegistry } from '@/content/element-registry';
import { SelectionOverlay } from '@/content/selection-overlay';
import { createAppError } from '@/core/contracts/errors';
import type { InspectorSelectionState } from '@/core/contracts/inspector';
import type {
  ElementRef,
  ElementSnapshot,
  PickerDirection,
} from '@/core/domain/elements/element-inspection';

export interface PickerStateResult {
  readonly picking: boolean;
  readonly candidate: ElementRef | null;
}

export interface PickerStepResult {
  readonly candidate: ElementRef | null;
}

export interface ConfirmPickerResult {
  readonly picking: false;
  readonly selection: ElementSnapshot;
}

export interface InspectElementResult {
  readonly selection: ElementSnapshot;
}

export interface ClearSelectionResult {
  readonly cleared: true;
}

const PICKER_KEY_DIRECTIONS: Readonly<Record<string, PickerDirection>> = {
  ArrowUp: 'parent',
  ArrowDown: 'first-child',
  ArrowLeft: 'previous-sibling',
  ArrowRight: 'next-sibling',
};

/** How long a pointerup-confirmed selection keeps swallowing the trailing click event. */
const CLICK_SWALLOW_MS = 500;

const SUPPRESSION_EVENTS = [
  'pointerdown',
  'mousedown',
  'pointerup',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
] as const;

export interface ElementInspectorOptions {
  readonly document: Document;
  /** Called whenever the picker flag or the confirmed selection changes. */
  readonly onSelectionChange?: (state: InspectorSelectionState) => void;
}

function targetElement(event: Event): Element | null {
  const target = event.target;
  return target instanceof Element ? target : null;
}

/**
 * Content-side controller for Phase 2 element inspection.
 *
 * It owns the picker cursor, the confirmed selection, pointer/keyboard interception, and the
 * highlight overlay. The controller never talks to the background directly: the content
 * entry point validates the lease and forwards `onSelectionChange` reports.
 */
export class ElementInspector {
  private readonly doc: Document;
  private readonly registry = new ElementRegistry();
  private readonly overlay: SelectionOverlay;
  private readonly onSelectionChange: ((state: InspectorSelectionState) => void) | null;

  private picking = false;
  private candidate: Element | null = null;
  private selection: ElementSnapshot | null = null;
  private selectionElement: Element | null = null;

  private pickerListenersAttached = false;
  private suppressionListenersAttached = false;
  private viewportListenersAttached = false;
  private swallowClicks = false;
  private swallowTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  constructor(options: ElementInspectorOptions) {
    this.doc = options.document;
    this.overlay = new SelectionOverlay(options.document);
    this.onSelectionChange = options.onSelectionChange ?? null;
  }

  /* ------------------------------------------------------------------ */
  /* Session commands                                                    */
  /* ------------------------------------------------------------------ */

  startPicker(): PickerStateResult {
    if (this.picking) {
      return { picking: true, candidate: this.candidateRef() };
    }
    this.clearClickSwallow();
    this.picking = true;
    this.candidate = resolveInitialCandidate(this.doc, this.selectionElement);
    this.attachPickerListeners();
    this.attachSuppressionListeners();
    this.renderOverlay();
    this.emitSelection();
    return { picking: true, candidate: this.candidateRef() };
  }

  stopPicker(): PickerStateResult {
    if (this.picking) {
      this.endPicking();
      this.renderOverlay();
      this.emitSelection();
    }
    return { picking: false, candidate: null };
  }

  stepPicker(direction: PickerDirection): PickerStepResult {
    if (!this.picking) {
      throw createAppError('INVALID_MESSAGE', 'The element picker is not active.');
    }
    return { candidate: this.stepInternal(direction) };
  }

  confirmPicker(): ConfirmPickerResult {
    if (!this.picking) {
      throw createAppError('INVALID_MESSAGE', 'The element picker is not active.');
    }
    const target = this.liveCandidate();
    const snapshot = target !== null ? this.selectElement(target, false) : null;
    if (snapshot === null) {
      throw createAppError(
        'ELEMENT_DETACHED',
        'The highlighted element is no longer attached to the page.',
        { recoverable: true },
      );
    }
    return { picking: false, selection: snapshot };
  }

  inspectElement(elementId: string): InspectElementResult {
    const element = this.registry.lookup(elementId);
    if (element === null) {
      throw createAppError(
        'ELEMENT_DETACHED',
        'The inspected element is no longer attached to the page.',
        { recoverable: true },
      );
    }
    const snapshot = buildElementSnapshot(element, this.registry);
    this.selection = snapshot;
    this.selectionElement = element;
    this.renderOverlay();
    this.emitSelection();
    return { selection: snapshot };
  }

  clearSelection(): ClearSelectionResult {
    if (this.selection !== null || this.selectionElement !== null) {
      this.selection = null;
      this.selectionElement = null;
      this.renderOverlay();
      this.emitSelection();
    }
    return { cleared: true };
  }

  /** Drops all picker, selection, overlay, and registry state without emitting a report. */
  reset(): void {
    this.picking = false;
    this.candidate = null;
    this.selection = null;
    this.selectionElement = null;
    this.clearClickSwallow();
    this.detachPickerListeners();
    this.detachSuppressionListeners();
    this.overlay.remove();
    this.registry.clear();
    this.syncViewportListeners();
  }

  /* ------------------------------------------------------------------ */
  /* Internal state transitions                                          */
  /* ------------------------------------------------------------------ */

  private liveCandidate(): Element | null {
    const candidate = this.candidate;
    return candidate !== null && candidate.isConnected && isCandidateElement(candidate)
      ? candidate
      : null;
  }

  private candidateRef(): ElementRef | null {
    const candidate = this.liveCandidate();
    return candidate !== null ? createElementRef(candidate, this.registry) : null;
  }

  private emitSelection(): void {
    this.onSelectionChange?.({ picking: this.picking, selection: this.selection });
  }

  private renderOverlay(): void {
    const hover = this.picking ? this.liveCandidate() : null;
    const selected =
      this.selectionElement !== null && this.selectionElement.isConnected
        ? this.selectionElement
        : null;
    this.overlay.update({ hover, selected });
    this.syncViewportListeners();
  }

  private stepInternal(direction: PickerDirection): ElementRef | null {
    const base = this.liveCandidate() ?? resolveInitialCandidate(this.doc, null);
    const next = stepCandidate(this.doc, base, direction) ?? base;
    if (next !== this.candidate) {
      this.candidate = next;
      this.renderOverlay();
    }
    return this.candidateRef();
  }

  private endPicking(): void {
    this.picking = false;
    this.candidate = null;
    this.clearClickSwallow();
    this.detachPickerListeners();
    this.detachSuppressionListeners();
  }

  private selectElement(target: Element, keepClickGuard: boolean): ElementSnapshot | null {
    if (!target.isConnected || !isCandidateElement(target)) {
      return null;
    }
    const snapshot = buildElementSnapshot(target, this.registry);
    this.selection = snapshot;
    this.selectionElement = target;
    this.picking = false;
    this.candidate = null;
    this.detachPickerListeners();
    if (keepClickGuard) {
      this.armClickSwallow();
    } else {
      this.clearClickSwallow();
      this.detachSuppressionListeners();
    }
    this.renderOverlay();
    this.emitSelection();
    return snapshot;
  }

  private armClickSwallow(): void {
    this.clearSwallowTimer();
    this.swallowClicks = true;
    this.swallowTimer = globalThis.setTimeout(() => {
      this.swallowTimer = null;
      this.swallowClicks = false;
      this.detachSuppressionListeners();
    }, CLICK_SWALLOW_MS);
  }

  private clearClickSwallow(): void {
    this.clearSwallowTimer();
    this.swallowClicks = false;
  }

  private clearSwallowTimer(): void {
    if (this.swallowTimer !== null) {
      globalThis.clearTimeout(this.swallowTimer);
      this.swallowTimer = null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Page event listeners                                               */
  /* ------------------------------------------------------------------ */

  private consumeEvent(event: Event): void {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  private pointerTarget(event: Event): Element | null {
    const eventTarget = targetElement(event);
    if (eventTarget !== null && eventTarget.isConnected && isCandidateElement(eventTarget)) {
      return eventTarget;
    }
    return this.liveCandidate();
  }

  private readonly handleSuppressionEvent = (event: Event): void => {
    if (this.picking) {
      this.consumeEvent(event);
      if (event.type === 'pointerup') {
        const target = this.pointerTarget(event);
        if (target !== null) {
          this.selectElement(target, true);
        }
        return;
      }
      if (event.type === 'click') {
        const target = this.pointerTarget(event);
        if (target !== null) {
          this.selectElement(target, false);
        }
      }
      return;
    }
    if (this.swallowClicks) {
      this.consumeEvent(event);
      if (event.type === 'click') {
        this.clearClickSwallow();
        this.detachSuppressionListeners();
      }
    }
  };

  private readonly handlePointerMove = (event: Event): void => {
    if (!this.picking) {
      return;
    }
    const element = targetElement(event);
    if (element === null || !element.isConnected || !isCandidateElement(element)) {
      return;
    }
    if (element === this.candidate) {
      return;
    }
    this.candidate = element;
    this.renderOverlay();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.picking) {
      return;
    }
    const direction = PICKER_KEY_DIRECTIONS[event.key];
    if (direction !== undefined) {
      this.consumeEvent(event);
      this.stepInternal(direction);
      return;
    }
    if (event.key === 'Enter') {
      this.consumeEvent(event);
      const target = this.liveCandidate();
      if (target !== null) {
        this.selectElement(target, false);
      }
      return;
    }
    if (event.key === 'Escape') {
      this.consumeEvent(event);
      this.endPicking();
      this.renderOverlay();
      this.emitSelection();
    }
  };

  private readonly handleViewportChange = (): void => {
    this.renderOverlay();
  };

  private attachPickerListeners(): void {
    if (this.pickerListenersAttached) {
      return;
    }
    this.pickerListenersAttached = true;
    this.doc.addEventListener('pointermove', this.handlePointerMove, {
      capture: true,
      passive: true,
    });
    this.doc.addEventListener('keydown', this.handleKeyDown, true);
  }

  private detachPickerListeners(): void {
    if (!this.pickerListenersAttached) {
      return;
    }
    this.pickerListenersAttached = false;
    this.doc.removeEventListener('pointermove', this.handlePointerMove, true);
    this.doc.removeEventListener('keydown', this.handleKeyDown, true);
  }

  private attachSuppressionListeners(): void {
    if (this.suppressionListenersAttached) {
      return;
    }
    this.suppressionListenersAttached = true;
    for (const type of SUPPRESSION_EVENTS) {
      this.doc.addEventListener(type, this.handleSuppressionEvent, true);
    }
  }

  private detachSuppressionListeners(): void {
    if (!this.suppressionListenersAttached) {
      return;
    }
    this.suppressionListenersAttached = false;
    for (const type of SUPPRESSION_EVENTS) {
      this.doc.removeEventListener(type, this.handleSuppressionEvent, true);
    }
  }

  private attachViewportListeners(): void {
    if (this.viewportListenersAttached) {
      return;
    }
    this.viewportListenersAttached = true;
    this.doc.addEventListener('scroll', this.handleViewportChange, {
      capture: true,
      passive: true,
    });
    this.doc.defaultView?.addEventListener('resize', this.handleViewportChange, {
      passive: true,
    });
  }

  private detachViewportListeners(): void {
    if (!this.viewportListenersAttached) {
      return;
    }
    this.viewportListenersAttached = false;
    this.doc.removeEventListener('scroll', this.handleViewportChange, true);
    this.doc.defaultView?.removeEventListener('resize', this.handleViewportChange);
  }

  private syncViewportListeners(): void {
    const selectedLive = this.selectionElement !== null && this.selectionElement.isConnected;
    if (this.picking || selectedLive) {
      this.attachViewportListeners();
    } else {
      this.detachViewportListeners();
    }
  }
}
