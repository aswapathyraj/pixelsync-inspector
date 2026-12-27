import { roundMetric } from '@/core/domain/elements/element-inspection';

export const OVERLAY_HOST_ATTRIBUTE = 'data-pixelsync-overlay';
export const OVERLAY_HIGHLIGHT_ATTRIBUTE = 'data-pixelsync-highlight';

const HOST_STYLES: readonly (readonly [string, string])[] = [
  ['all', 'initial'],
  ['display', 'block'],
  ['position', 'fixed'],
  ['top', '0'],
  ['left', '0'],
  ['width', '0'],
  ['height', '0'],
  ['overflow', 'visible'],
  ['margin', '0'],
  ['padding', '0'],
  ['border', '0'],
  ['background', 'transparent'],
  ['pointer-events', 'none'],
  ['z-index', '2147483647'],
];

const SHADOW_STYLES = `
  .ps-box {
    position: fixed;
    box-sizing: border-box;
    display: none;
    margin: 0;
    padding: 0;
    pointer-events: none;
    border-radius: 2px;
  }
  .ps-box[${OVERLAY_HIGHLIGHT_ATTRIBUTE}='hover'] {
    border: 2px solid #4aa8ff;
    background-color: rgba(74, 168, 255, 0.14);
  }
  .ps-box[${OVERLAY_HIGHLIGHT_ATTRIBUTE}='selected'] {
    border: 2px solid #00e5a0;
    background-color: rgba(0, 229, 160, 0.12);
  }
`;

export interface OverlayLayers {
  readonly hover: Element | null;
  readonly selected: Element | null;
}

function liveTarget(element: Element | null): Element | null {
  return element !== null && element.isConnected ? element : null;
}

/**
 * Fixed-position highlight boxes rendered inside a closed-off Shadow DOM host appended to
 * the page root. Page styles cannot reach into the shadow tree and the host is pointer-
 * transparent, so the overlay never interferes with the page's own layout or events.
 */
export class SelectionOverlay {
  private host: HTMLElement | null = null;
  private hoverBox: HTMLElement | null = null;
  private selectedBox: HTMLElement | null = null;

  constructor(private readonly doc: Document) {}

  /** Renders the requested layers, removing the host when nothing is highlighted. */
  update(layers: OverlayLayers): void {
    const hover = liveTarget(layers.hover);
    const selected = liveTarget(layers.selected);
    if (hover === null && selected === null) {
      this.remove();
      return;
    }
    if (!this.ensureHost()) {
      return;
    }
    this.positionBox(this.selectedBox, selected);
    this.positionBox(this.hoverBox, hover);
  }

  /** Removes the host and every box from the page. */
  remove(): void {
    this.host?.remove();
    this.host = null;
    this.hoverBox = null;
    this.selectedBox = null;
  }

  private ensureHost(): boolean {
    const root = this.doc.documentElement;
    if (root === null) {
      return false;
    }
    if (this.host !== null && this.host.parentNode === root) {
      return true;
    }
    this.remove();

    const host = this.doc.createElement('div');
    host.setAttribute(OVERLAY_HOST_ATTRIBUTE, '');
    host.setAttribute('aria-hidden', 'true');
    for (const [property, value] of HOST_STYLES) {
      host.style.setProperty(property, value, 'important');
    }

    const shadow = host.attachShadow({ mode: 'open' });
    const style = this.doc.createElement('style');
    style.textContent = SHADOW_STYLES;
    const selectedBox = this.createBox(shadow, 'selected');
    const hoverBox = this.createBox(shadow, 'hover');
    // Hover paints on top of the persistent selection highlight.
    shadow.append(style, selectedBox, hoverBox);
    root.appendChild(host);

    this.host = host;
    this.hoverBox = hoverBox;
    this.selectedBox = selectedBox;
    return true;
  }

  private createBox(shadow: ShadowRoot, kind: 'hover' | 'selected'): HTMLElement {
    const box = this.doc.createElement('div');
    box.className = 'ps-box';
    box.setAttribute(OVERLAY_HIGHLIGHT_ATTRIBUTE, kind);
    shadow.appendChild(box);
    return box;
  }

  private positionBox(box: HTMLElement | null, target: Element | null): void {
    if (box === null) {
      return;
    }
    if (target === null) {
      box.style.setProperty('display', 'none', 'important');
      return;
    }
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) {
      box.style.setProperty('display', 'none', 'important');
      return;
    }
    box.style.setProperty('display', 'block', 'important');
    box.style.setProperty('top', `${roundMetric(rect.top)}px`, 'important');
    box.style.setProperty('left', `${roundMetric(rect.left)}px`, 'important');
    box.style.setProperty('width', `${roundMetric(rect.width)}px`, 'important');
    box.style.setProperty('height', `${roundMetric(rect.height)}px`, 'important');
  }
}
