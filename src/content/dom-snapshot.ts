import type { ElementRegistry } from '@/content/element-registry';
import {
  buildBoxModel,
  COMPUTED_STYLE_GROUPS,
  formatDomPath,
  MAX_ANCESTRY_DEPTH,
  MAX_ATTRIBUTES,
  MAX_ATTRIBUTE_NAME_LENGTH,
  MAX_ATTRIBUTE_VALUE_LENGTH,
  MAX_BOX_VALUE,
  MAX_CLASS_COUNT,
  MAX_CLASS_LENGTH,
  MAX_DOM_ID_LENGTH,
  MAX_STYLE_COUNT,
  MAX_STYLE_VALUE_LENGTH,
  MAX_TAG_NAME_LENGTH,
  roundMetric,
  stripControlCharacters,
  summarizeText,
  truncateValue,
  type ComputedStyleEntry,
  type ElementAttribute,
  type ElementRect,
  type ElementRef,
  type ElementSnapshot,
} from '@/core/domain/elements/element-inspection';

function sanitizeToken(raw: string): string {
  return stripControlCharacters(raw).replace(/\s+/g, ' ').trim();
}

function readTagName(element: Element): string {
  const cleaned = sanitizeToken(element.tagName.toLowerCase());
  return truncateValue(cleaned.length > 0 ? cleaned : 'unknown', MAX_TAG_NAME_LENGTH).value;
}

function readDomId(element: Element): string | null {
  const raw = element.getAttribute('id');
  if (raw === null) {
    return null;
  }
  const cleaned = sanitizeToken(raw);
  if (cleaned.length === 0) {
    return null;
  }
  return truncateValue(cleaned, MAX_DOM_ID_LENGTH).value;
}

function readClassNames(element: Element): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const token of Array.from(element.classList)) {
    const cleaned = sanitizeToken(token);
    if (cleaned.length === 0 || seen.has(cleaned)) {
      continue;
    }
    seen.add(cleaned);
    names.push(truncateValue(cleaned, MAX_CLASS_LENGTH).value);
    if (names.length === MAX_CLASS_COUNT) {
      break;
    }
  }
  return names;
}

/** Builds the opaque reference used in ancestry lists and picker responses. */
export function createElementRef(element: Element, registry: ElementRegistry): ElementRef {
  return {
    elementId: registry.getOrCreate(element),
    tagName: readTagName(element),
    domId: readDomId(element),
    classNames: readClassNames(element),
  };
}

function readAttributes(element: Element): {
  readonly attributes: ElementAttribute[];
  readonly truncated: boolean;
} {
  const all = Array.from(element.attributes);
  const attributes: ElementAttribute[] = [];
  for (const attribute of all.slice(0, MAX_ATTRIBUTES)) {
    const name = truncateValue(sanitizeToken(attribute.name), MAX_ATTRIBUTE_NAME_LENGTH);
    const value = truncateValue(attribute.value, MAX_ATTRIBUTE_VALUE_LENGTH);
    attributes.push({
      name: name.value,
      value: value.value,
      truncated: name.truncated || value.truncated,
    });
  }
  return { attributes, truncated: all.length > MAX_ATTRIBUTES };
}

function collectAncestry(
  element: Element,
  registry: ElementRegistry,
): { readonly ancestry: ElementRef[]; readonly truncated: boolean } {
  const chain: Element[] = [];
  let cursor: Element | null = element;
  let truncated = false;
  while (cursor !== null) {
    if (chain.length === MAX_ANCESTRY_DEPTH) {
      truncated = true;
      break;
    }
    chain.push(cursor);
    cursor = cursor.parentElement;
  }
  chain.reverse();
  return {
    ancestry: chain.map((node) => createElementRef(node, registry)),
    truncated,
  };
}

function boundMetric(value: number, allowNegative: boolean): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const clamped = Math.min(MAX_BOX_VALUE, Math.max(allowNegative ? -MAX_BOX_VALUE : 0, value));
  return roundMetric(clamped);
}

function readRect(rect: {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}): ElementRect {
  return {
    x: boundMetric(rect.x, true),
    y: boundMetric(rect.y, true),
    width: boundMetric(rect.width, false),
    height: boundMetric(rect.height, false),
  };
}

function readStyleValue(style: CSSStyleDeclaration | null, property: string): string {
  if (style === null) {
    return '';
  }
  return style.getPropertyValue(property).trim();
}

function readComputedStyles(style: CSSStyleDeclaration | null): ComputedStyleEntry[] {
  const entries: ComputedStyleEntry[] = [];
  for (const group of COMPUTED_STYLE_GROUPS) {
    for (const property of group.properties) {
      if (entries.length === MAX_STYLE_COUNT) {
        return entries;
      }
      const raw = readStyleValue(style, property);
      if (raw.length === 0) {
        continue;
      }
      const value = truncateValue(raw, MAX_STYLE_VALUE_LENGTH);
      entries.push({ name: property, value: value.value, truncated: value.truncated });
    }
  }
  return entries;
}

/**
 * Captures everything the Inspector view shows for one element using native browser APIs
 * only (`getComputedStyle`, `getBoundingClientRect`, DOM traversal). Every value is bounded
 * by the shared domain limits so untrusted page data stays small and safe to render.
 */
export function buildElementSnapshot(element: Element, registry: ElementRegistry): ElementSnapshot {
  const ref = createElementRef(element, registry);
  const { ancestry, truncated: ancestryTruncated } = collectAncestry(element, registry);
  const { attributes, truncated: attributesTruncated } = readAttributes(element);
  const text = summarizeText(element.textContent ?? '');

  const rect = readRect(element.getBoundingClientRect());
  const view = element.ownerDocument.defaultView;
  const computed = view !== null ? view.getComputedStyle(element) : null;
  const style = (property: string): string => readStyleValue(computed, property);

  const boxModel = buildBoxModel({
    display: style('display'),
    boxSizing: style('box-sizing'),
    rendered: { width: rect.width, height: rect.height },
    margin: {
      top: style('margin-top'),
      right: style('margin-right'),
      bottom: style('margin-bottom'),
      left: style('margin-left'),
    },
    border: {
      top: style('border-top-width'),
      right: style('border-right-width'),
      bottom: style('border-bottom-width'),
      left: style('border-left-width'),
    },
    padding: {
      top: style('padding-top'),
      right: style('padding-right'),
      bottom: style('padding-bottom'),
      left: style('padding-left'),
    },
  });

  return {
    elementId: ref.elementId,
    tagName: ref.tagName,
    domId: ref.domId,
    classNames: ref.classNames,
    domPath: formatDomPath(ancestry),
    ancestry,
    ancestryTruncated,
    attributes,
    attributesTruncated,
    textPreview: text.text,
    textTruncated: text.truncated,
    rect,
    boxModel,
    computedStyles: readComputedStyles(computed),
  };
}
