import type { PanelInspectorPort } from '@/core/application/ports/panel-inspector-port';
import { createAppError, toAppError, type AppError } from '@/core/contracts/errors';
import type { InspectorSelectionState } from '@/core/contracts/inspector';
import type {
  ElementRef,
  ElementSnapshot,
  PickerDirection,
} from '@/core/domain/elements/element-inspection';

export interface InspectorState {
  readonly sessionId: string | null;
  readonly picking: boolean;
  readonly candidate: ElementRef | null;
  readonly selection: ElementSnapshot | null;
  readonly busy: boolean;
  readonly error: AppError | null;
}

export const INITIAL_INSPECTOR_STATE: InspectorState = {
  sessionId: null,
  picking: false,
  candidate: null,
  selection: null,
  busy: false,
  error: null,
};

function sameRef(a: ElementRef | null, b: ElementRef | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  return (
    a.elementId === b.elementId &&
    a.tagName === b.tagName &&
    a.domId === b.domId &&
    a.classNames.length === b.classNames.length &&
    a.classNames.every((name, index) => name === b.classNames[index])
  );
}

function statesEqual(a: InspectorState, b: InspectorState): boolean {
  return (
    a.sessionId === b.sessionId &&
    a.picking === b.picking &&
    a.busy === b.busy &&
    a.selection === b.selection &&
    sameRef(a.candidate, b.candidate) &&
    a.error?.code === b.error?.code &&
    a.error?.message === b.error?.message
  );
}

function detachedError(): AppError {
  return createAppError(
    'STALE_SESSION',
    'Connect to a supported page before using the inspector.',
    { recoverable: true },
  );
}

export class ElementInspectorService {
  private state: InspectorState = INITIAL_INSPECTOR_STATE;
  private readonly listeners = new Set<(state: InspectorState) => void>();
  private generation = 0;

  constructor(private readonly port: PanelInspectorPort) {
    this.port.onInspectorSelection((sessionId, payload) => {
      this.handleSelectionEvent(sessionId, payload);
    });
  }

  readonly subscribe = (listener: (state: InspectorState) => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): InspectorState => this.state;

  /** Syncs the inspector to the active connected session (or clears it). */
  setSession(sessionId: string | null): void {
    if (this.state.sessionId === sessionId) {
      return;
    }
    this.generation += 1;
    this.update({
      sessionId,
      picking: false,
      candidate: null,
      selection: null,
      busy: false,
      error: null,
    });
  }

  dismissError(): void {
    if (this.state.error === null) return;
    this.update({ ...this.state, error: null });
  }

  async startPicker(): Promise<void> {
    await this.run('start', async (sessionId, generation) => {
      const result = await this.port.startPicker(sessionId);
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({
        ...this.state,
        picking: result.picking,
        candidate: result.candidate,
        busy: false,
        error: null,
      });
    });
  }

  async stopPicker(): Promise<void> {
    await this.run('stop', async (sessionId, generation) => {
      const result = await this.port.stopPicker(sessionId);
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({
        ...this.state,
        picking: result.picking,
        candidate: result.candidate,
        busy: false,
        error: null,
      });
    });
  }

  async stepPicker(direction: PickerDirection): Promise<void> {
    const sessionId = this.state.sessionId;
    if (sessionId === null || this.state.busy || !this.state.picking) {
      return;
    }
    const generation = ++this.generation;
    this.update({ ...this.state, busy: true, error: null });
    try {
      const result = await this.port.stepPicker(sessionId, direction);
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({
        ...this.state,
        candidate: result.candidate,
        busy: false,
        error: null,
      });
    } catch (error) {
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({ ...this.state, busy: false, error: this.normalizeError(error) });
    }
  }

  async confirmPicker(): Promise<void> {
    await this.run('confirm', async (sessionId, generation) => {
      const result = await this.port.confirmPicker(sessionId);
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({
        ...this.state,
        picking: result.picking,
        candidate: null,
        selection: result.selection,
        busy: false,
        error: null,
      });
    });
  }

  async inspectElement(elementId: string): Promise<void> {
    const sessionId = this.state.sessionId;
    if (sessionId === null || this.state.busy) {
      if (sessionId === null) this.update({ ...this.state, error: detachedError() });
      return;
    }
    const generation = ++this.generation;
    this.update({ ...this.state, busy: true, error: null });
    try {
      const result = await this.port.inspectElement(sessionId, elementId);
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({
        ...this.state,
        selection: result.selection,
        busy: false,
        error: null,
      });
    } catch (error) {
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({ ...this.state, busy: false, error: this.normalizeError(error) });
    }
  }

  async clearSelection(): Promise<void> {
    const sessionId = this.state.sessionId;
    if (sessionId === null) {
      this.update({ ...INITIAL_INSPECTOR_STATE, error: null });
      return;
    }
    if (this.state.busy) return;
    const generation = ++this.generation;
    this.update({ ...this.state, busy: true, error: null });
    try {
      await this.port.clearSelection(sessionId);
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({
        ...this.state,
        selection: null,
        busy: false,
        error: null,
      });
    } catch (error) {
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({ ...this.state, busy: false, error: this.normalizeError(error) });
    }
  }

  private async run(
    _label: string,
    operation: (sessionId: string, generation: number) => Promise<void>,
  ): Promise<void> {
    const sessionId = this.state.sessionId;
    if (sessionId === null) {
      this.update({ ...this.state, error: detachedError() });
      return;
    }
    if (this.state.busy) {
      return;
    }
    const generation = ++this.generation;
    this.update({ ...this.state, busy: true, error: null });
    try {
      await operation(sessionId, generation);
    } catch (error) {
      if (!this.isCurrent(generation, sessionId)) return;
      this.update({ ...this.state, busy: false, error: this.normalizeError(error) });
    }
  }

  private handleSelectionEvent(sessionId: string, payload: InspectorSelectionState): void {
    if (sessionId !== this.state.sessionId) {
      return;
    }
    // A content-originated report is authoritative for picking/selection state, but it does not
    // carry the ephemeral hover candidate (only step/start responses do).
    this.update({
      ...this.state,
      picking: payload.picking,
      selection: payload.selection,
      candidate: payload.picking ? this.state.candidate : null,
    });
  }

  private isCurrent(generation: number, sessionId: string): boolean {
    return generation === this.generation && sessionId === this.state.sessionId;
  }

  private normalizeError(error: unknown): AppError {
    return toAppError(error, 'The element inspector request failed.');
  }

  private update(next: InspectorState): void {
    if (statesEqual(this.state, next)) {
      return;
    }
    this.state = next;
    for (const listener of [...this.listeners]) {
      listener(this.state);
    }
  }
}
