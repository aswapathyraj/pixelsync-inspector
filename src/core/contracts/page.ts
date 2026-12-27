import { z } from 'zod';
import { MAX_PAGE_TITLE_LENGTH, MAX_PATHNAME_LENGTH } from '@/core/domain/elements/page-identity';

export const PageIdentitySchema = z.strictObject({
  url: z
    .string()
    .url()
    .refine((value) => /^https?:\/\//i.test(value), 'Only http(s) URLs are supported')
    .refine((value) => value.length <= MAX_PATHNAME_LENGTH + 64, 'Page URL is too long'),
  origin: z
    .string()
    .url()
    .refine((value) => /^https?:\/\//i.test(value), 'Only http(s) origins are supported'),
  pathname: z.string().min(1).max(MAX_PATHNAME_LENGTH),
  title: z
    .string()
    .min(1)
    .max(MAX_PAGE_TITLE_LENGTH + 1),
});
