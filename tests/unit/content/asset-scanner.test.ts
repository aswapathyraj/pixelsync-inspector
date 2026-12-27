// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { scanAssetInventory } from '@/content/asset-scanner';

describe('scanAssetInventory', () => {
  it('collects img, inline svg, and background-image assets', () => {
    document.body.innerHTML = `
      <div>
        <img src="https://example.com/logo.png" alt="Logo" />
        <svg aria-label="Icon" width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/></svg>
        <div style="background-image: url('https://example.com/bg.png');">bg</div>
      </div>
    `;

    const inventory = scanAssetInventory(document);
    expect(inventory.scannedElements).toBeGreaterThan(0);
    expect(inventory.assets.some((a) => a.kind === 'image' && a.url?.includes('logo.png'))).toBe(
      true,
    );
    expect(inventory.assets.some((a) => a.kind === 'svg' && a.name === 'Icon')).toBe(true);
    expect(
      inventory.assets.some((a) => a.kind === 'background-image' && a.url?.includes('bg.png')),
    ).toBe(true);
  });
});
