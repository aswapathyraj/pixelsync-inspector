/**
 * Pure design-inventory rules for Phase 3 (colors, typography, spacing).
 *
 * The content runtime walks the DOM and feeds raw computed values in; these helpers normalize,
 * dedupe, count, and cap the results so untrusted pages produce small, deterministic payloads.
 */
import { formatHex8, parse } from 'culori';

export const MAX_SCAN_ELEMENTS = 1500;
export const MAX_COLOR_ITEMS = 64;
export const MAX_TYPOGRAPHY_ITEMS = 48;
export const MAX_SPACING_ITEMS = 48;
export const MAX_FONT_FAMILY_LENGTH = 160;
export const MAX_COLOR_VALUE_LENGTH = 32;
export const MAX_SPACING_VALUE_LENGTH = 24;

export type ColorUsage = 'text' | 'background' | 'border';

export interface ColorInventoryItem {
  readonly value: string; // normalized #RRGGBBAA
  readonly usages: readonly ColorUsage[];
  readonly count: number;
}

export interface TypographyInventoryItem {
  readonly fontFamily: string;
  readonly fontSize: string;
  readonly fontWeight: string;
  readonly lineHeight: string;
  readonly letterSpacing: string;
  readonly count: number;
}

export interface SpacingInventoryItem {
  readonly value: string;
  readonly count: number;
}

export interface DesignInventory {
  readonly scannedElements: number;
  readonly truncated: boolean;
  readonly colors: readonly ColorInventoryItem[];
  readonly typography: readonly TypographyInventoryItem[];
  readonly spacing: readonly SpacingInventoryItem[];
}

export function normalizeColor(raw: string): string | null {
  const value = raw.trim();
  if (value.length === 0) return null;
  const parsed = parse(value);
  if (parsed === undefined) return null;
  // Ignore fully transparent colors.
  const alpha = parsed.alpha ?? 1;
  if (alpha <= 0) return null;
  const hex = formatHex8(parsed);
  return hex.toLowerCase();
}

function clampCount(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.min(1_000_000, Math.round(n)) : 0;
}

export function normalizeSpacingValue(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  if (value.length === 0 || value.length > MAX_SPACING_VALUE_LENGTH) return null;
  const match = /^(-?(?:\d+\.?\d*|\.\d+))px$/.exec(value);
  if (!match) return null;
  const num = Number.parseFloat(match[1] ?? '');
  if (!Number.isFinite(num) || Math.abs(num) > 10000) return null;
  // ignore zero-ish values as "no spacing" signal noise? keep 0 because it's meaningful.
  const rounded = Math.round(num * 100) / 100;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return `${normalized}px`;
}

export function normalizeFontToken(raw: string, max = MAX_FONT_FAMILY_LENGTH): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, max);
}

interface MutableColorItem {
  value: string;
  usages: Set<ColorUsage>;
  count: number;
}

export class DesignInventoryBuilder {
  private scanned = 0;
  private truncated = false;
  private readonly colors = new Map<string, MutableColorItem>();
  private readonly typography = new Map<string, TypographyInventoryItem & { count: number }>();
  private readonly spacing = new Map<string, number>();

  noteElementScanned(): boolean {
    if (this.scanned >= MAX_SCAN_ELEMENTS) {
      this.truncated = true;
      return false;
    }
    this.scanned += 1;
    return true;
  }

  markTruncated(): void {
    this.truncated = true;
  }

  addColor(raw: string, usage: ColorUsage): void {
    const value = normalizeColor(raw);
    if (value === null || value.length > MAX_COLOR_VALUE_LENGTH) return;
    const existing = this.colors.get(value);
    if (existing) {
      existing.count += 1;
      existing.usages.add(usage);
      return;
    }
    this.colors.set(value, { value, usages: new Set([usage]), count: 1 });
  }

  addTypography(input: {
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    lineHeight: string;
    letterSpacing: string;
  }): void {
    const fontFamily = normalizeFontToken(input.fontFamily);
    const fontSize = normalizeFontToken(input.fontSize, 24);
    const fontWeight = normalizeFontToken(input.fontWeight, 16);
    const lineHeight = normalizeFontToken(input.lineHeight, 24);
    const letterSpacing = normalizeFontToken(input.letterSpacing, 24);
    if (!fontFamily && !fontSize) return;
    const key = [fontFamily, fontSize, fontWeight, lineHeight, letterSpacing].join('|');
    const existing = this.typography.get(key);
    if (existing) {
      this.typography.set(key, { ...existing, count: existing.count + 1 });
      return;
    }
    this.typography.set(key, {
      fontFamily,
      fontSize,
      fontWeight,
      lineHeight,
      letterSpacing,
      count: 1,
    });
  }

  addSpacing(raw: string): void {
    const value = normalizeSpacingValue(raw);
    if (value === null) return;
    this.spacing.set(value, (this.spacing.get(value) ?? 0) + 1);
  }

  build(): DesignInventory {
    const colors = [...this.colors.values()]
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
      .slice(0, MAX_COLOR_ITEMS)
      .map((item) => ({
        value: item.value,
        usages: [...item.usages].sort() as ColorUsage[],
        count: clampCount(item.count),
      }));
    const typography = [...this.typography.values()]
      .sort((a, b) => b.count - a.count || a.fontFamily.localeCompare(b.fontFamily))
      .slice(0, MAX_TYPOGRAPHY_ITEMS)
      .map((item) => ({ ...item, count: clampCount(item.count) }));
    const spacing = [...this.spacing.entries()]
      .sort((a, b) => b[1] - a[1] || parseFloat(a[0]) - parseFloat(b[0]))
      .slice(0, MAX_SPACING_ITEMS)
      .map(([value, count]) => ({ value, count: clampCount(count) }));
    return {
      scannedElements: this.scanned,
      truncated:
        this.truncated ||
        this.colors.size > MAX_COLOR_ITEMS ||
        this.typography.size > MAX_TYPOGRAPHY_ITEMS ||
        this.spacing.size > MAX_SPACING_ITEMS,
      colors,
      typography,
      spacing,
    };
  }
}
