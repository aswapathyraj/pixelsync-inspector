// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { scanDesignInventory } from '@/content/design-scanner';

describe('scanDesignInventory', () => {
  it('collects colors, typography, and spacing from computed styles', () => {
    document.body.innerHTML = `
      <main>
        <h1 style="color: rgb(10, 20, 30); font-family: Inter; font-size: 24px; font-weight: 700; line-height: 32px; letter-spacing: 1px; margin-bottom: 16px;">Title</h1>
        <p style="color: rgb(10, 20, 30); font-family: Inter; font-size: 14px; font-weight: 400; line-height: 20px; padding-left: 8px;">Body</p>
      </main>
    `;

    const inventory = scanDesignInventory(document);

    expect(inventory.scannedElements).toBeGreaterThan(0);
    expect(inventory.truncated).toBe(false);
    expect(inventory.colors.some((c) => c.value === '#0a141eff' && c.usages.includes('text'))).toBe(
      true,
    );
    expect(inventory.typography.some((t) => t.fontSize === '24px' && t.fontWeight === '700')).toBe(
      true,
    );
    expect(inventory.spacing.some((s) => s.value === '16px')).toBe(true);
  });

  it('returns an empty inventory when there is no document element', () => {
    const emptyDoc = document.implementation.createHTMLDocument('empty');
    emptyDoc.documentElement.remove();
    const inventory = scanDesignInventory(emptyDoc);
    expect(inventory).toEqual({
      scannedElements: 0,
      truncated: false,
      colors: [],
      typography: [],
      spacing: [],
    });
  });
});
