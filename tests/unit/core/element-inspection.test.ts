import { describe, expect, it } from 'vitest';
import {
  buildBoxModel,
  COMPUTED_STYLE_GROUPS,
  formatDomPath,
  formatElementLabel,
  MAX_BOX_VALUE,
  MAX_DISPLAY_LENGTH,
  MAX_DOM_PATH_LENGTH,
  MAX_TEXT_PREVIEW_LENGTH,
  parseCssPixels,
  PICKER_DIRECTIONS,
  roundBoxValue,
  roundMetric,
  stripControlCharacters,
  summarizeText,
  truncateValue,
  type BoxModelInput,
} from '@/core/domain/elements/element-inspection';

function boxInput(overrides: Partial<BoxModelInput> = {}): BoxModelInput {
  return {
    display: 'block',
    boxSizing: 'border-box',
    rendered: { width: 200, height: 100 },
    margin: { top: '8px', right: '12px', bottom: '8px', left: '12px' },
    border: { top: '1px', right: '2px', bottom: '1px', left: '2px' },
    padding: { top: '16px', right: '20px', bottom: '16px', left: '20px' },
    ...overrides,
  };
}

describe('element inspection text helpers', () => {
  it('strips control characters while keeping whitespace controls', () => {
    expect(stripControlCharacters('a\u0000b\u0007c\u001fd\u007fe')).toBe('abcde');
    expect(stripControlCharacters('line\tone\nline\rtwo')).toBe('line\tone\nline\rtwo');
    expect(stripControlCharacters('plain text')).toBe('plain text');
  });

  it('truncates values with an ellipsis that counts toward the limit', () => {
    expect(truncateValue('short', 10)).toEqual({ value: 'short', truncated: false });
    expect(truncateValue('abcdefghij', 10)).toEqual({ value: 'abcdefghij', truncated: false });
    expect(truncateValue('abcdefghijk', 10)).toEqual({ value: 'abcdefghi…', truncated: true });
    expect(truncateValue('abc', 1)).toEqual({ value: 'a', truncated: true });
    expect(truncateValue('abc', 0)).toEqual({ value: '', truncated: true });
    expect(truncateValue('a\u0000b', 10)).toEqual({ value: 'ab', truncated: false });
  });

  it('summarizes text into a collapsed, bounded preview', () => {
    expect(summarizeText('  Hello\n\t world   again  ')).toEqual({
      text: 'Hello world again',
      truncated: false,
    });
    expect(summarizeText(' \n\t ')).toEqual({ text: '', truncated: false });
    const long = summarizeText('word '.repeat(100));
    expect(long.truncated).toBe(true);
    expect(long.text).toHaveLength(MAX_TEXT_PREVIEW_LENGTH);
    expect(long.text.endsWith('…')).toBe(true);
    expect(summarizeText('abcdefghij', 5)).toEqual({ text: 'abcd…', truncated: true });
    expect(summarizeText('abc', 3)).toEqual({ text: 'abc', truncated: false });
  });
});

describe('CSS pixel parsing and rounding', () => {
  it('parses computed pixel lengths and ignores non-pixel values', () => {
    expect(parseCssPixels('12px')).toBe(12);
    expect(parseCssPixels('-4.5px')).toBe(-4.5);
    expect(parseCssPixels('.5px')).toBe(0.5);
    expect(parseCssPixels(' +8PX ')).toBe(8);
    expect(parseCssPixels('0')).toBe(0);
    expect(parseCssPixels('auto')).toBe(0);
    expect(parseCssPixels('normal')).toBe(0);
    expect(parseCssPixels('12em')).toBe(0);
    expect(parseCssPixels('')).toBe(0);
    expect(parseCssPixels('1e3px')).toBe(0);
  });

  it('rounds to two decimals and normalizes non-finite and negative-zero values', () => {
    expect(roundBoxValue(12.345)).toBe(12.35);
    expect(roundBoxValue(-0.004)).toBe(0);
    expect(Object.is(roundBoxValue(-0.004), 0)).toBe(true);
    expect(roundBoxValue(Number.NaN)).toBe(0);
    expect(roundBoxValue(Number.POSITIVE_INFINITY)).toBe(0);
    expect(roundMetric(-120.5)).toBe(-120.5);
    expect(roundMetric(0.1 + 0.2)).toBe(0.3);
  });
});

describe('buildBoxModel', () => {
  it('derives content dimensions from the rendered border box minus border and padding', () => {
    const model = buildBoxModel(boxInput());
    expect(model).toEqual({
      display: 'block',
      boxSizing: 'border-box',
      margin: { top: 8, right: 12, bottom: 8, left: 12 },
      border: { top: 1, right: 2, bottom: 1, left: 2 },
      padding: { top: 16, right: 20, bottom: 16, left: 20 },
      content: { width: 156, height: 66 },
      rendered: { width: 200, height: 100 },
    });
  });

  it('preserves negative margins and clamps negative border, padding, and content to zero', () => {
    const model = buildBoxModel(
      boxInput({
        margin: { top: '-10px', right: 'auto', bottom: '-0.5px', left: '4px' },
        border: { top: '-1px', right: '1px', bottom: '1px', left: '1px' },
        padding: { top: '2px', right: '-4px', bottom: '2px', left: '2px' },
        rendered: { width: 4, height: 3 },
      }),
    );
    expect(model.margin).toEqual({ top: -10, right: 0, bottom: -0.5, left: 4 });
    expect(model.border).toEqual({ top: 0, right: 1, bottom: 1, left: 1 });
    expect(model.padding).toEqual({ top: 2, right: 0, bottom: 2, left: 2 });
    expect(model.content).toEqual({ width: 0, height: 0 });
  });

  it('normalizes box-sizing and display values', () => {
    expect(buildBoxModel(boxInput({ boxSizing: 'content-box' })).boxSizing).toBe('content-box');
    expect(buildBoxModel(boxInput({ boxSizing: ' BORDER-BOX ' })).boxSizing).toBe('border-box');
    expect(buildBoxModel(boxInput({ boxSizing: 'padding-box' })).boxSizing).toBe('other');
    expect(buildBoxModel(boxInput({ display: '   ' })).display).toBe('unknown');
    expect(buildBoxModel(boxInput({ display: 'x'.repeat(100) })).display).toHaveLength(
      MAX_DISPLAY_LENGTH,
    );
  });

  it('bounds rendered and content dimensions to the contract range', () => {
    const huge = buildBoxModel(
      boxInput({
        rendered: { width: 5_000_000, height: -20 },
        border: { top: '2px', right: '2px', bottom: '2px', left: '2px' },
        padding: { top: '2px', right: '2px', bottom: '2px', left: '2px' },
      }),
    );
    expect(huge.rendered).toEqual({ width: MAX_BOX_VALUE, height: 0 });
    expect(huge.content).toEqual({ width: MAX_BOX_VALUE - 8, height: 0 });

    const nonFinite = buildBoxModel(
      boxInput({ rendered: { width: Number.NaN, height: Number.POSITIVE_INFINITY } }),
    );
    expect(nonFinite.rendered).toEqual({ width: 0, height: 0 });
    expect(nonFinite.content).toEqual({ width: 0, height: 0 });
  });
});

describe('element labels and DOM paths', () => {
  it('formats CSS-like labels with optional id and classes', () => {
    expect(
      formatElementLabel({ tagName: 'button', domId: 'cta', classNames: ['primary', 'large'] }),
    ).toBe('button#cta.primary.large');
    expect(formatElementLabel({ tagName: 'div', domId: null, classNames: [] })).toBe('div');
    expect(formatElementLabel({ tagName: 'div', domId: '', classNames: ['card'] })).toBe(
      'div.card',
    );
  });

  it('joins ancestry into a readable path and bounds its length', () => {
    const root = { tagName: 'html', domId: null, classNames: [] };
    const body = { tagName: 'body', domId: null, classNames: ['page'] };
    const button = { tagName: 'button', domId: 'cta', classNames: ['primary'] };
    expect(formatDomPath([root, body, button])).toBe('html > body.page > button#cta.primary');
    expect(formatDomPath([])).toBe('');

    const deep = Array.from({ length: 200 }, (_, index) => ({
      tagName: 'section',
      domId: null,
      classNames: [`level-${index}`],
    }));
    const path = formatDomPath(deep);
    expect(path).toHaveLength(MAX_DOM_PATH_LENGTH);
    expect(path.endsWith('…')).toBe(true);
  });
});

describe('computed style groups and picker directions', () => {
  it('defines unique, bounded style groups', () => {
    const properties = COMPUTED_STYLE_GROUPS.flatMap((group) => group.properties);
    expect(new Set(properties).size).toBe(properties.length);
    expect(COMPUTED_STYLE_GROUPS.map((group) => group.id)).toEqual([
      'layout',
      'typography',
      'color',
      'effects',
    ]);
    expect(properties.length).toBeLessThanOrEqual(48);
  });

  it('exposes the four keyboard picker directions', () => {
    expect(PICKER_DIRECTIONS).toEqual([
      'parent',
      'first-child',
      'previous-sibling',
      'next-sibling',
    ]);
  });
});
