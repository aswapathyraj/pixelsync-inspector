import { describe, expect, it } from 'vitest';
import {
  DesignInventoryBuilder,
  MAX_COLOR_ITEMS,
  MAX_SCAN_ELEMENTS,
  normalizeColor,
  normalizeSpacingValue,
} from '@/core/domain/design/design-inventory';

describe('design inventory normalization', () => {
  it('normalizes colors to hex8 and drops transparent/invalid values', () => {
    expect(normalizeColor('rgb(255, 0, 0)')).toBe('#ff0000ff');
    expect(normalizeColor('#0f0')).toBe('#00ff00ff');
    expect(normalizeColor('rgba(0,0,0,0)')).toBeNull();
    expect(normalizeColor('transparent')).toBeNull();
    expect(normalizeColor('not-a-color')).toBeNull();
  });

  it('normalizes spacing px values and rejects non-px/huge values', () => {
    expect(normalizeSpacingValue('16px')).toBe('16px');
    expect(normalizeSpacingValue(' 4.5px ')).toBe('4.5px');
    expect(normalizeSpacingValue('-2px')).toBe('-2px');
    expect(normalizeSpacingValue('0')).toBeNull();
    expect(normalizeSpacingValue('2rem')).toBeNull();
    expect(normalizeSpacingValue('999999px')).toBeNull();
  });
});

describe('DesignInventoryBuilder', () => {
  it('aggregates, sorts, and caps results', () => {
    const builder = new DesignInventoryBuilder();
    builder.noteElementScanned();
    builder.addColor('rgb(0,0,0)', 'text');
    builder.addColor('rgb(0,0,0)', 'text');
    builder.addColor('#fff', 'background');
    builder.addTypography({
      fontFamily: 'Inter',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
      letterSpacing: 'normal',
    });
    builder.addTypography({
      fontFamily: 'Inter',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
      letterSpacing: 'normal',
    });
    builder.addSpacing('16px');
    builder.addSpacing('8px');
    builder.addSpacing('16px');

    const inventory = builder.build();
    expect(inventory.scannedElements).toBe(1);
    expect(inventory.colors[0]).toMatchObject({ value: '#000000ff', count: 2 });
    expect(inventory.colors[0]?.usages).toEqual(['text']);
    expect(inventory.typography[0]).toMatchObject({
      fontFamily: 'Inter',
      fontSize: '16px',
      count: 2,
    });
    expect(inventory.spacing[0]).toEqual({ value: '16px', count: 2 });
  });

  it('marks truncation when scan cap is exceeded', () => {
    const builder = new DesignInventoryBuilder();
    for (let i = 0; i < MAX_SCAN_ELEMENTS + 5; i += 1) builder.noteElementScanned();
    expect(builder.build().truncated).toBe(true);
  });
});
