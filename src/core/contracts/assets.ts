import { z } from 'zod';

const BoundedCountSchema = z.number().int().min(0).max(1_000_000);

export const AssetKindSchema = z.enum(['image', 'svg', 'background-image']);

export const AssetInventoryItemSchema = z.strictObject({
  id: z.string().min(1).max(64),
  kind: AssetKindSchema,
  name: z.string().max(120),
  url: z.string().max(2048).nullable(),
  width: z.number().int().min(1).max(100000).nullable(),
  height: z.number().int().min(1).max(100000).nullable(),
  context: z.string().max(120),
  count: BoundedCountSchema,
});

export const AssetInventorySchema = z.strictObject({
  scannedElements: BoundedCountSchema,
  truncated: z.boolean(),
  assets: z.array(AssetInventoryItemSchema).max(80),
});

export type AssetInventoryContract = z.infer<typeof AssetInventorySchema>;
