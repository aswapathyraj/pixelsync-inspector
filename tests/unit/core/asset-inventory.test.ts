import { describe, expect, it } from 'vitest';
import {
  AssetInventoryBuilder,
  fileNameFromUrl,
  normalizeAssetUrl,
} from '@/core/domain/assets/asset-inventory';

describe('asset inventory domain', () => {
  it('normalizes urls and filenames', () => {
    expect(normalizeAssetUrl(' https://example.com/a/logo.svg ')).toBe(
      'https://example.com/a/logo.svg',
    );
    expect(fileNameFromUrl('https://example.com/a/logo.svg?x=1')).toBe('logo.svg');
  });

  it('dedupes and counts assets', () => {
    const b = new AssetInventoryBuilder();
    b.noteElementScanned();
    b.add({
      kind: 'image',
      name: 'logo.svg',
      url: 'https://example.com/logo.svg',
      width: 24,
      height: 24,
      context: 'img',
    });
    b.add({
      kind: 'image',
      name: 'logo.svg',
      url: 'https://example.com/logo.svg',
      width: 24,
      height: 24,
      context: 'img',
    });
    b.add({ kind: 'svg', name: 'icon', url: null, width: 16, height: 16, context: 'inline svg' });
    const inv = b.build();
    expect(inv.scannedElements).toBe(1);
    expect(inv.assets).toHaveLength(2);
    expect(inv.assets[0]).toMatchObject({ kind: 'image', count: 2, name: 'logo.svg' });
  });
});
