import { describe, expect, it } from 'vitest';
import type { DesignInventory } from '@/core/domain/design/design-inventory';
import {
  createTokenSetFromInventory,
  exportAsCssVariables,
  exportAsJson,
  exportAsTailwind,
  renameToken,
} from '@/core/domain/tokens/design-tokens';

const inventory: DesignInventory = {
  scannedElements: 12,
  truncated: false,
  colors: [
    { value: '#112233ff', usages: ['text'], count: 3 },
    { value: '#ffffffff', usages: ['background'], count: 2 },
  ],
  typography: [
    {
      fontFamily: 'Inter, sans-serif',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
      letterSpacing: '0px',
      count: 5,
    },
  ],
  spacing: [
    { value: '8px', count: 4 },
    { value: '16px', count: 2 },
  ],
};

describe('design tokens domain', () => {
  it('creates a deterministic token set from inventory', () => {
    const tokens = createTokenSetFromInventory(inventory);
    expect(tokens.schemaVersion).toBe(1);
    expect(tokens.kind).toBe('pixelsync-design-tokens');
    expect(tokens.tokens.map((t) => ({ id: t.id, name: t.name, group: t.group }))).toEqual([
      { id: 'tok_color_1', name: 'color-1', group: 'color' },
      { id: 'tok_color_2', name: 'color-2', group: 'color' },
      { id: 'tok_typography_1', name: 'type-1', group: 'typography' },
      { id: 'tok_spacing_1', name: 'space-1', group: 'spacing' },
      { id: 'tok_spacing_2', name: 'space-2', group: 'spacing' },
    ]);
  });

  it('renames tokens with sanitization and uniqueness within group', () => {
    const tokens = createTokenSetFromInventory(inventory);
    const renamed = renameToken(tokens, 'tok_color_1', 'Brand Primary');
    expect(renamed.tokens.find((t) => t.id === 'tok_color_1')?.name).toBe('brand-primary');

    const conflict = renameToken(renamed, 'tok_color_2', 'brand-primary');
    expect(conflict.tokens.find((t) => t.id === 'tok_color_2')?.name).toBe('brand-primary-2');

    const same = renameToken(renamed, 'tok_color_1', 'brand-primary');
    expect(same).toBe(renamed);
  });

  it('exports CSS variables', () => {
    const css = exportAsCssVariables(createTokenSetFromInventory(inventory));
    expect(css).toContain(':root {');
    expect(css).toContain('--color-1: #112233ff;');
    expect(css).toContain('--space-1: 8px;');
    expect(css).toContain('--type-1-font-family: Inter, sans-serif;');
    expect(css).toContain('--type-1-font-size: 16px;');
  });

  it('exports versioned JSON', () => {
    const json = JSON.parse(exportAsJson(createTokenSetFromInventory(inventory))) as {
      schemaVersion: number;
      kind: string;
      groups: { color: unknown[] };
    };
    expect(json.schemaVersion).toBe(1);
    expect(json.kind).toBe('pixelsync-design-tokens');
    expect(json.groups.color).toEqual([
      { name: 'color-1', value: '#112233ff' },
      { name: 'color-2', value: '#ffffffff' },
    ]);
  });

  it('exports Tailwind config', () => {
    const tw = exportAsTailwind(createTokenSetFromInventory(inventory));
    expect(tw).toContain("import('tailwindcss').Config");
    expect(tw).toContain('"color-1": "#112233ff"');
    expect(tw).toContain('"space-1": "8px"');
    expect(tw).toContain('"fontFamily"');
  });
});
