import { z } from 'zod';

export const SETTINGS_STORAGE_KEY = 'pixelsync.settings' as const;
export const SETTINGS_SCHEMA_VERSION = 1 as const;
export const STORAGE_QUOTA_BYTES = 10_485_760;

export const THEMES = ['dark', 'light'] as const;
export const ThemeSchema = z.enum(THEMES);
export type Theme = z.infer<typeof ThemeSchema>;

export const SettingsSchema = z.strictObject({
  schemaVersion: z.literal(SETTINGS_SCHEMA_VERSION),
  theme: ThemeSchema,
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  theme: 'dark',
};
