import { isCandidateElement } from '@/content/dom-candidates';
import {
  DesignInventoryBuilder,
  type DesignInventory,
} from '@/core/domain/design/design-inventory';

const STYLE_PROPS = {
  color: 'color',
  backgroundColor: 'background-color',
  borderColor: 'border-top-color',
  fontFamily: 'font-family',
  fontSize: 'font-size',
  fontWeight: 'font-weight',
  lineHeight: 'line-height',
  letterSpacing: 'letter-spacing',
} as const;

function read(style: CSSStyleDeclaration, prop: string): string {
  return style.getPropertyValue(prop).trim();
}

function addSpacingFromStyle(builder: DesignInventoryBuilder, style: CSSStyleDeclaration): void {
  for (const prop of [
    'margin-top',
    'margin-right',
    'margin-bottom',
    'margin-left',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'gap',
    'row-gap',
    'column-gap',
  ]) {
    const value = read(style, prop);
    if (value) builder.addSpacing(value);
  }
}

/**
 * Scans the live document and returns a bounded design inventory (colors, typography, spacing).
 * Uses getComputedStyle only; no stylesheet parsing or network access.
 */
export function scanDesignInventory(doc: Document): DesignInventory {
  const builder = new DesignInventoryBuilder();
  const view = doc.defaultView;
  if (view === null) return builder.build();

  const root = doc.documentElement;
  if (!root) return builder.build();

  const queue: Element[] = [root];
  while (queue.length > 0) {
    const element = queue.shift();
    if (!element) continue;
    if (!isCandidateElement(element)) continue;
    if (!builder.noteElementScanned()) {
      // cap reached; mark truncated and stop.
      builder.markTruncated();
      break;
    }

    const style = view.getComputedStyle(element);
    builder.addColor(read(style, STYLE_PROPS.color), 'text');
    builder.addColor(read(style, STYLE_PROPS.backgroundColor), 'background');
    builder.addColor(read(style, STYLE_PROPS.borderColor), 'border');
    builder.addTypography({
      fontFamily: read(style, STYLE_PROPS.fontFamily),
      fontSize: read(style, STYLE_PROPS.fontSize),
      fontWeight: read(style, STYLE_PROPS.fontWeight),
      lineHeight: read(style, STYLE_PROPS.lineHeight),
      letterSpacing: read(style, STYLE_PROPS.letterSpacing),
    });
    addSpacingFromStyle(builder, style);

    for (let i = 0; i < element.children.length; i += 1) {
      const child = element.children.item(i);
      if (child) queue.push(child);
    }
  }

  return builder.build();
}
