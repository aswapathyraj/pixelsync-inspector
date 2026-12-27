/**
 * Pure asset inventory rules for Phase 5.
 * Content runtime feeds DOM-discovered asset candidates; domain normalizes, dedupes, and caps.
 */

export const MAX_SCAN_ASSET_ELEMENTS = 1500;
export const MAX_ASSET_ITEMS = 80;
export const MAX_ASSET_URL_LENGTH = 2048;
export const MAX_ASSET_LABEL_LENGTH = 120;

export type AssetKind = 'image' | 'svg' | 'background-image';

export interface AssetInventoryItem {
  readonly id: string;
  readonly kind: AssetKind;
  readonly name: string;
  readonly url: string | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly context: string;
  readonly count: number;
}

export interface AssetInventory {
  readonly scannedElements: number;
  readonly truncated: boolean;
  readonly assets: readonly AssetInventoryItem[];
}

function clampCount(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.min(1_000_000, Math.round(n)) : 0;
}

function clampDim(n: number): number | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(100000, Math.round(n));
}

export function normalizeAssetUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > MAX_ASSET_URL_LENGTH) return null;
  if (value.startsWith('data:')) return value.slice(0, 120) + (value.length > 120 ? '…' : '');
  return value;
}

export function normalizeAssetLabel(raw: string, fallback: string): string {
  const value = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_ASSET_LABEL_LENGTH);
  return value || fallback;
}

export function fileNameFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const part = u.pathname.split('/').filter(Boolean).pop() ?? '';
    return part || u.hostname;
  } catch {
    const part = url.split('/').filter(Boolean).pop() ?? '';
    return part.split('?')[0]?.split('#')[0] ?? '';
  }
}

interface MutableAsset {
  kind: AssetKind;
  name: string;
  url: string | null;
  width: number | null;
  height: number | null;
  context: string;
  count: number;
}

export class AssetInventoryBuilder {
  private scanned = 0;
  private truncated = false;
  private readonly items = new Map<string, MutableAsset>();

  noteElementScanned(): boolean {
    if (this.scanned >= MAX_SCAN_ASSET_ELEMENTS) {
      this.truncated = true;
      return false;
    }
    this.scanned += 1;
    return true;
  }

  markTruncated(): void {
    this.truncated = true;
  }

  add(input: {
    kind: AssetKind;
    name: string;
    url?: string | null;
    width?: number | null;
    height?: number | null;
    context: string;
  }): void {
    const url = input.url ? normalizeAssetUrl(input.url) : null;
    const name = normalizeAssetLabel(input.name, input.kind);
    const context = normalizeAssetLabel(input.context, input.kind);
    const width = input.width == null ? null : clampDim(input.width);
    const height = input.height == null ? null : clampDim(input.height);
    const key = `${input.kind}|${url ?? ''}|${name}|${width ?? ''}x${height ?? ''}`;
    const existing = this.items.get(key);
    if (existing) {
      existing.count += 1;
      return;
    }
    this.items.set(key, { kind: input.kind, name, url, width, height, context, count: 1 });
  }

  build(): AssetInventory {
    const assets = [...this.items.values()]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, MAX_ASSET_ITEMS)
      .map((item, index) => ({
        id: `asset_${index + 1}`,
        kind: item.kind,
        name: item.name,
        url: item.url,
        width: item.width,
        height: item.height,
        context: item.context,
        count: clampCount(item.count),
      }));
    return {
      scannedElements: this.scanned,
      truncated: this.truncated || this.items.size > MAX_ASSET_ITEMS,
      assets,
    };
  }
}
