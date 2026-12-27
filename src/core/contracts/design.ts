import { z } from 'zod';
import {
  MAX_COLOR_ITEMS,
  MAX_COLOR_VALUE_LENGTH,
  MAX_FONT_FAMILY_LENGTH,
  MAX_SPACING_ITEMS,
  MAX_SPACING_VALUE_LENGTH,
  MAX_TYPOGRAPHY_ITEMS,
} from '@/core/domain/design/design-inventory';

export const ColorUsageSchema = z.enum(['text', 'background', 'border']);

export const ColorInventoryItemSchema = z.strictObject({
  value: z.string().min(4).max(MAX_COLOR_VALUE_LENGTH),
  usages: z.array(ColorUsageSchema).min(1).max(3),
  count: z.number().int().min(1).max(1_000_000),
});

export const TypographyInventoryItemSchema = z.strictObject({
  fontFamily: z.string().max(MAX_FONT_FAMILY_LENGTH),
  fontSize: z.string().max(24),
  fontWeight: z.string().max(16),
  lineHeight: z.string().max(24),
  letterSpacing: z.string().max(24),
  count: z.number().int().min(1).max(1_000_000),
});

export const SpacingInventoryItemSchema = z.strictObject({
  value: z.string().min(2).max(MAX_SPACING_VALUE_LENGTH),
  count: z.number().int().min(1).max(1_000_000),
});

export const DesignInventorySchema = z.strictObject({
  scannedElements: z.number().int().min(0).max(1_000_000),
  truncated: z.boolean(),
  colors: z.array(ColorInventoryItemSchema).max(MAX_COLOR_ITEMS),
  typography: z.array(TypographyInventoryItemSchema).max(MAX_TYPOGRAPHY_ITEMS),
  spacing: z.array(SpacingInventoryItemSchema).max(MAX_SPACING_ITEMS),
});

export type DesignInventoryContract = z.infer<typeof DesignInventorySchema>;
