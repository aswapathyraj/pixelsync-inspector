import { z } from 'zod';

const TypographyValueSchema = z.strictObject({
  fontFamily: z.string().max(160),
  fontSize: z.string().max(24),
  fontWeight: z.string().max(16),
  lineHeight: z.string().max(24),
  letterSpacing: z.string().max(24),
});

const TokenExportSchema = z.strictObject({
  schemaVersion: z.literal(1),
  kind: z.literal('pixelsync-design-tokens'),
  groups: z.strictObject({
    color: z.array(z.strictObject({ name: z.string().max(64), value: z.string().max(32) })).max(64),
    typography: z
      .array(z.strictObject({ name: z.string().max(64), value: TypographyValueSchema }))
      .max(48),
    spacing: z
      .array(z.strictObject({ name: z.string().max(64), value: z.string().max(24) }))
      .max(48),
  }),
});

export const CollectionRecordSchema = z.strictObject({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  createdAt: z.string().min(1).max(64),
  kind: z.literal('token-set'),
  tokenExport: TokenExportSchema,
});

export const CollectionsStateSchema = z.strictObject({
  schemaVersion: z.literal(1),
  records: z.array(CollectionRecordSchema).max(50),
});

export type CollectionsStateContract = z.infer<typeof CollectionsStateSchema>;
export type CollectionRecordContract = z.infer<typeof CollectionRecordSchema>;

export const COLLECTIONS_STORAGE_KEY = 'pixelsync.collections' as const;
