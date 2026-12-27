/**
 * Pure token model and exporters for Phase 4.
 * Tokens are derived from a DesignInventory; names are editable, values are deterministic.
 */
import type { DesignInventory } from '@/core/domain/design/design-inventory';

export const TOKEN_SCHEMA_VERSION = 1 as const;
export const TOKEN_KIND = 'pixelsync-design-tokens' as const;

export type TokenGroup = 'color' | 'typography' | 'spacing';

export interface ColorToken {
  readonly id: string;
  readonly group: 'color';
  readonly name: string;
  readonly value: string; // hex8
}

export interface TypographyTokenValue {
  readonly fontFamily: string;
  readonly fontSize: string;
  readonly fontWeight: string;
  readonly lineHeight: string;
  readonly letterSpacing: string;
}

export interface TypographyToken {
  readonly id: string;
  readonly group: 'typography';
  readonly name: string;
  readonly value: TypographyTokenValue;
}

export interface SpacingToken {
  readonly id: string;
  readonly group: 'spacing';
  readonly name: string;
  readonly value: string; // px
}

export type DesignToken = ColorToken | TypographyToken | SpacingToken;

export interface TokenSet {
  readonly schemaVersion: typeof TOKEN_SCHEMA_VERSION;
  readonly kind: typeof TOKEN_KIND;
  readonly tokens: readonly DesignToken[];
}

export interface TokenExport {
  readonly schemaVersion: typeof TOKEN_SCHEMA_VERSION;
  readonly kind: typeof TOKEN_KIND;
  readonly groups: {
    readonly color: readonly { name: string; value: string }[];
    readonly typography: readonly { name: string; value: TypographyTokenValue }[];
    readonly spacing: readonly { name: string; value: string }[];
  };
}

const MAX_NAME_LENGTH = 64;
const NAME_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;

export function sanitizeTokenName(raw: string, fallback: string): string {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/[-._]{2,}/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '')
    .slice(0, MAX_NAME_LENGTH);
  const candidate = normalized.length > 0 ? normalized : fallback;
  return NAME_PATTERN.test(candidate) ? candidate : fallback;
}

function uniqueName(base: string, used: Set<string>): string {
  let name = base;
  let n = 2;
  while (used.has(name)) {
    name = `${base}-${n}`;
    n += 1;
  }
  used.add(name);
  return name;
}

export function createTokenSetFromInventory(inventory: DesignInventory): TokenSet {
  const used = new Set<string>();
  const tokens: DesignToken[] = [];

  inventory.colors.forEach((item, index) => {
    const base = sanitizeTokenName(`color-${index + 1}`, `color-${index + 1}`);
    tokens.push({
      id: `tok_color_${index + 1}`,
      group: 'color',
      name: uniqueName(base, used),
      value: item.value,
    });
  });
  const usedTypo = new Set<string>();
  inventory.typography.forEach((item, index) => {
    const base = sanitizeTokenName(`type-${index + 1}`, `type-${index + 1}`);
    tokens.push({
      id: `tok_typography_${index + 1}`,
      group: 'typography',
      name: uniqueName(base, usedTypo),
      value: {
        fontFamily: item.fontFamily,
        fontSize: item.fontSize,
        fontWeight: item.fontWeight,
        lineHeight: item.lineHeight,
        letterSpacing: item.letterSpacing,
      },
    });
  });
  const usedSpace = new Set<string>();
  inventory.spacing.forEach((item, index) => {
    const base = sanitizeTokenName(`space-${index + 1}`, `space-${index + 1}`);
    tokens.push({
      id: `tok_spacing_${index + 1}`,
      group: 'spacing',
      name: uniqueName(base, usedSpace),
      value: item.value,
    });
  });

  return { schemaVersion: TOKEN_SCHEMA_VERSION, kind: TOKEN_KIND, tokens };
}

export function renameToken(tokenSet: TokenSet, tokenId: string, nextName: string): TokenSet {
  const target = tokenSet.tokens.find((t) => t.id === tokenId);
  if (!target) return tokenSet;
  const used = new Set(
    tokenSet.tokens.filter((t) => t.group === target.group && t.id !== tokenId).map((t) => t.name),
  );
  const fallback = target.name;
  const base = sanitizeTokenName(nextName, fallback);
  const name = used.has(base) ? uniqueName(base, used) : base;
  if (name === target.name) return tokenSet;
  return {
    ...tokenSet,
    tokens: tokenSet.tokens.map((t) => (t.id === tokenId ? { ...t, name } : t)),
  };
}

export function toTokenExport(tokenSet: TokenSet): TokenExport {
  return {
    schemaVersion: TOKEN_SCHEMA_VERSION,
    kind: TOKEN_KIND,
    groups: {
      color: tokenSet.tokens
        .filter((t): t is ColorToken => t.group === 'color')
        .map((t) => ({ name: t.name, value: t.value })),
      typography: tokenSet.tokens
        .filter((t): t is TypographyToken => t.group === 'typography')
        .map((t) => ({ name: t.name, value: t.value })),
      spacing: tokenSet.tokens
        .filter((t): t is SpacingToken => t.group === 'spacing')
        .map((t) => ({ name: t.name, value: t.value })),
    },
  };
}

function cssPropName(name: string): string {
  return `--${name}`;
}

export function exportAsCssVariables(tokenSet: TokenSet): string {
  const lines: string[] = [':root {'];
  for (const t of tokenSet.tokens) {
    if (t.group === 'color') lines.push(`  ${cssPropName(t.name)}: ${t.value};`);
    else if (t.group === 'spacing') lines.push(`  ${cssPropName(t.name)}: ${t.value};`);
    else {
      lines.push(`  ${cssPropName(`${t.name}-font-family`)}: ${t.value.fontFamily};`);
      lines.push(`  ${cssPropName(`${t.name}-font-size`)}: ${t.value.fontSize};`);
      lines.push(`  ${cssPropName(`${t.name}-font-weight`)}: ${t.value.fontWeight};`);
      lines.push(`  ${cssPropName(`${t.name}-line-height`)}: ${t.value.lineHeight};`);
      lines.push(`  ${cssPropName(`${t.name}-letter-spacing`)}: ${t.value.letterSpacing};`);
    }
  }
  lines.push('}');
  return lines.join('\n');
}

export function exportAsJson(tokenSet: TokenSet): string {
  return JSON.stringify(toTokenExport(tokenSet), null, 2);
}

export function exportAsTailwind(tokenSet: TokenSet): string {
  const colors: Record<string, string> = {};
  const spacing: Record<string, string> = {};
  const fontSize: Record<
    string,
    [string, { lineHeight: string; letterSpacing: string; fontWeight: string }]
  > = {};
  const fontFamily: Record<string, string[]> = {};

  for (const t of tokenSet.tokens) {
    if (t.group === 'color') colors[t.name] = t.value;
    else if (t.group === 'spacing') spacing[t.name] = t.value;
    else {
      fontFamily[t.name] = t.value.fontFamily
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      fontSize[t.name] = [
        t.value.fontSize,
        {
          lineHeight: t.value.lineHeight,
          letterSpacing: t.value.letterSpacing,
          fontWeight: t.value.fontWeight,
        },
      ];
    }
  }

  const theme = { theme: { extend: { colors, spacing, fontFamily, fontSize } } };
  return `/** @type {import('tailwindcss').Config} */\nexport default ${JSON.stringify(theme, null, 2)};\n`;
}
