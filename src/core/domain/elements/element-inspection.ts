/**
 * Pure element-inspection rules shared by the content runtime, messaging contracts, and UI.
 *
 * Everything in this module is deterministic and DOM-free. The content runtime gathers raw
 * values from native browser APIs; these rules sanitize, bound, and format those values so
 * untrusted page data can never bloat messages, layout, or storage.
 */

export const MAX_TAG_NAME_LENGTH = 64;
export const MAX_DOM_ID_LENGTH = 128;
export const MAX_CLASS_COUNT = 24;
export const MAX_CLASS_LENGTH = 64;
export const MAX_ANCESTRY_DEPTH = 64;
export const MAX_ATTRIBUTES = 48;
export const MAX_ATTRIBUTE_NAME_LENGTH = 128;
export const MAX_ATTRIBUTE_VALUE_LENGTH = 1024;
export const MAX_TEXT_PREVIEW_LENGTH = 240;
export const MAX_DOM_PATH_LENGTH = 1024;
export const MAX_STYLE_PROPERTY_LENGTH = 64;
export const MAX_STYLE_VALUE_LENGTH = 320;
export const MAX_STYLE_COUNT = 48;
export const MAX_DISPLAY_LENGTH = 64;
export const MAX_BOX_VALUE = 1_000_000;

export const PICKER_DIRECTIONS = [
  'parent',
  'first-child',
  'previous-sibling',
  'next-sibling',
] as const;

export type PickerDirection = (typeof PICKER_DIRECTIONS)[number];

export interface ElementRef {
  readonly elementId: string;
  readonly tagName: string;
  readonly domId: string | null;
  readonly classNames: readonly string[];
}

export interface ElementAttribute {
  readonly name: string;
  readonly value: string;
  readonly truncated: boolean;
}

export interface BoxSides {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export type BoxSizing = 'border-box' | 'content-box' | 'other';

export interface BoxModel {
  readonly display: string;
  readonly boxSizing: BoxSizing;
  readonly margin: BoxSides;
  readonly border: BoxSides;
  readonly padding: BoxSides;
  readonly content: { readonly width: number; readonly height: number };
  readonly rendered: { readonly width: number; readonly height: number };
}

export interface ComputedStyleEntry {
  readonly name: string;
  readonly value: string;
  readonly truncated: boolean;
}

export interface ElementRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ElementSnapshot {
  readonly elementId: string;
  readonly tagName: string;
  readonly domId: string | null;
  readonly classNames: readonly string[];
  readonly domPath: string;
  /** Root → inspected element. The last entry always describes the inspected element itself. */
  readonly ancestry: readonly ElementRef[];
  readonly ancestryTruncated: boolean;
  readonly attributes: readonly ElementAttribute[];
  readonly attributesTruncated: boolean;
  readonly textPreview: string;
  readonly textTruncated: boolean;
  readonly rect: ElementRect;
  readonly boxModel: BoxModel;
  readonly computedStyles: readonly ComputedStyleEntry[];
}

export interface ComputedStyleGroup {
  readonly id: 'layout' | 'typography' | 'color' | 'effects';
  readonly label: string;
  readonly properties: readonly string[];
}

/** Curated, ordered properties read with `getComputedStyle().getPropertyValue()`. */
export const COMPUTED_STYLE_GROUPS: readonly ComputedStyleGroup[] = [
  {
    id: 'layout',
    label: 'Layout',
    properties: [
      'display',
      'position',
      'flex-direction',
      'flex-wrap',
      'justify-content',
      'align-items',
      'gap',
      'grid-template-columns',
      'width',
      'height',
      'min-width',
      'max-width',
      'box-sizing',
      'z-index',
    ],
  },
  {
    id: 'typography',
    label: 'Typography',
    properties: [
      'font-family',
      'font-size',
      'font-weight',
      'line-height',
      'letter-spacing',
      'text-align',
      'text-transform',
      'text-decoration-line',
      'white-space',
    ],
  },
  {
    id: 'color',
    label: 'Color & background',
    properties: ['color', 'background-color', 'background-image', 'opacity'],
  },
  {
    id: 'effects',
    label: 'Border & effects',
    properties: ['border-radius', 'box-shadow', 'overflow', 'transform', 'transition'],
  },
];

export interface TruncatedValue {
  readonly value: string;
  readonly truncated: boolean;
}

export interface TruncatedText {
  readonly text: string;
  readonly truncated: boolean;
}

/**
 * Removes C0 control characters (except tab/newline/carriage return) and DEL so page data
 * cannot smuggle terminal escapes or invisible payloads into the side panel.
 */
export function stripControlCharacters(raw: string): string {
  // eslint-disable-next-line no-control-regex -- stripping control characters is the intent
  return raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
}

/** Truncates a single-line value to `maxLength` characters (ellipsis counts toward the limit). */
export function truncateValue(raw: string, maxLength: number): TruncatedValue {
  const cleaned = stripControlCharacters(raw);
  if (cleaned.length <= maxLength) {
    return { value: cleaned, truncated: false };
  }
  if (maxLength <= 1) {
    return { value: cleaned.slice(0, Math.max(0, maxLength)), truncated: true };
  }
  return { value: `${cleaned.slice(0, maxLength - 1)}…`, truncated: true };
}

/** Collapses whitespace into a compact text preview bounded to `maxLength` characters. */
export function summarizeText(raw: string, maxLength = MAX_TEXT_PREVIEW_LENGTH): TruncatedText {
  const collapsed = stripControlCharacters(raw).replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) {
    return { text: '', truncated: false };
  }
  const truncated = truncateValue(collapsed, maxLength);
  return { text: truncated.value, truncated: truncated.truncated };
}

/** Parses computed-style pixel values (`"12px"`, `"-4.5px"`). Non-pixel values (auto, normal) become 0. */
export function parseCssPixels(raw: string): number {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))px$/i.exec(raw.trim());
  if (match === null) {
    return 0;
  }
  const parsed = Number.parseFloat(match[1] ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Rounds a metric to two decimals and normalizes negative zero. */
export function roundBoxValue(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

function boundedBoxValue(value: number, allowNegative: boolean): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const clamped = Math.min(MAX_BOX_VALUE, Math.max(allowNegative ? -MAX_BOX_VALUE : 0, value));
  return roundBoxValue(clamped);
}

function normalizeDimension(value: number): number {
  return boundedBoxValue(value, false);
}

export interface RawBoxSides {
  readonly top: string;
  readonly right: string;
  readonly bottom: string;
  readonly left: string;
}

export interface BoxModelInput {
  readonly display: string;
  readonly boxSizing: string;
  readonly rendered: { readonly width: number; readonly height: number };
  readonly margin: RawBoxSides;
  readonly border: RawBoxSides;
  readonly padding: RawBoxSides;
}

function parseSides(raw: RawBoxSides, allowNegative: boolean): BoxSides {
  return {
    top: boundedBoxValue(parseCssPixels(raw.top), allowNegative),
    right: boundedBoxValue(parseCssPixels(raw.right), allowNegative),
    bottom: boundedBoxValue(parseCssPixels(raw.bottom), allowNegative),
    left: boundedBoxValue(parseCssPixels(raw.left), allowNegative),
  };
}

function normalizeBoxSizing(raw: string): BoxSizing {
  const value = raw.trim().toLowerCase();
  if (value === 'border-box' || value === 'content-box') {
    return value;
  }
  return 'other';
}

/**
 * Derives the layer values of the CSS box model from computed styles and the element's
 * rendered border-box. Content dimensions are the rendered box minus computed border and
 * padding; for `display: none` and zero-box inline elements they resolve to 0.
 */
export function buildBoxModel(input: BoxModelInput): BoxModel {
  const rendered = {
    width: normalizeDimension(input.rendered.width),
    height: normalizeDimension(input.rendered.height),
  };
  const margin = parseSides(input.margin, true);
  const border = parseSides(input.border, false);
  const padding = parseSides(input.padding, false);
  const display = truncateValue(input.display.trim() || 'unknown', MAX_DISPLAY_LENGTH).value;

  return {
    display,
    boxSizing: normalizeBoxSizing(input.boxSizing),
    margin,
    border,
    padding,
    content: {
      width: normalizeDimension(
        rendered.width - border.left - border.right - padding.left - padding.right,
      ),
      height: normalizeDimension(
        rendered.height - border.top - border.bottom - padding.top - padding.bottom,
      ),
    },
    rendered,
  };
}

export interface ElementLabelSource {
  readonly tagName: string;
  readonly domId: string | null;
  readonly classNames: readonly string[];
}

/** Formats a CSS-like label such as `button#cta.button-primary`. */
export function formatElementLabel(source: ElementLabelSource): string {
  const id = source.domId !== null && source.domId.length > 0 ? `#${source.domId}` : '';
  const classes = source.classNames.map((name) => `.${name}`).join('');
  return `${source.tagName}${id}${classes}`;
}

/** Formats a readable DOM path from root to element, bounded to the message size limit. */
export function formatDomPath(ancestry: readonly ElementLabelSource[]): string {
  const path = ancestry.map((node) => formatElementLabel(node)).join(' > ');
  return truncateValue(path, MAX_DOM_PATH_LENGTH).value;
}

/** Rounding helper for viewport rect metrics; negative positions are preserved. */
export function roundMetric(value: number): number {
  return roundBoxValue(value);
}
