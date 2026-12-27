import type {
  SettingsLoadResult,
  SettingsRepository,
} from '@/core/application/ports/settings-repository';
import { createAppError, isAppError } from '@/core/contracts/errors';
import {
  DEFAULT_SETTINGS,
  SETTINGS_SCHEMA_VERSION,
  SETTINGS_STORAGE_KEY,
  STORAGE_QUOTA_BYTES,
  SettingsSchema,
  type Settings,
} from '@/core/contracts/settings';
import type { SettingsKeyValueStore } from '@/infrastructure/storage/chrome-key-value-store';

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function extractMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return typeof error.message === 'string' ? error.message : '';
  }
  return '';
}

/**
 * Versioned settings persistence on top of `chrome.storage.local`.
 * - Loading corrupt or future-version data returns defaults and leaves the stored value intact.
 * - Saving validates first, checks the 10 MB local quota when the browser exposes usage, and
 *   writes a versioned payload.
 */
export class ChromeSettingsRepository implements SettingsRepository {
  constructor(private readonly store: SettingsKeyValueStore) {}

  async load(): Promise<SettingsLoadResult> {
    let stored: unknown;
    try {
      stored = await this.store.get(SETTINGS_STORAGE_KEY);
    } catch {
      return {
        settings: DEFAULT_SETTINGS,
        error: createAppError(
          'INTERNAL_ERROR',
          'Saved settings could not be read. Defaults are in use.',
          { recoverable: true },
        ),
      };
    }

    if (stored === undefined) {
      return { settings: DEFAULT_SETTINGS, error: null };
    }

    const parsed = SettingsSchema.safeParse(stored);
    if (!parsed.success) {
      return {
        settings: DEFAULT_SETTINGS,
        error: createAppError(
          'STORAGE_CORRUPT',
          'Saved settings were invalid or from an unsupported version. Defaults are in use and stored data was left untouched.',
        ),
      };
    }
    return { settings: parsed.data, error: null };
  }

  async save(settings: Settings): Promise<void> {
    const parsed = SettingsSchema.safeParse(settings);
    if (!parsed.success) {
      throw createAppError('INVALID_MESSAGE', 'Settings are invalid and were not saved.');
    }

    const payload: Settings = {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      theme: parsed.data.theme,
    };
    const projectedKeyBytes = byteLength(JSON.stringify(payload));

    try {
      const existingKeyBytes = await this.store.getBytesInUse(SETTINGS_STORAGE_KEY);
      if (existingKeyBytes !== null) {
        const totalBytes = (await this.store.getBytesInUse(null)) ?? existingKeyBytes;
        const projectedTotal = Math.max(0, totalBytes - existingKeyBytes) + projectedKeyBytes;
        if (projectedTotal > STORAGE_QUOTA_BYTES) {
          throw createAppError(
            'STORAGE_QUOTA_EXCEEDED',
            'Local extension storage is full. Settings were not saved.',
            { recoverable: true },
          );
        }
      }
    } catch (error) {
      if (isAppError(error)) {
        throw error;
      }
      throw createAppError(
        'INTERNAL_ERROR',
        'Local storage usage could not be checked. Settings were not saved.',
        { recoverable: true },
      );
    }

    try {
      await this.store.set({ [SETTINGS_STORAGE_KEY]: payload });
    } catch (error) {
      const message = extractMessage(error);
      if (/quota/i.test(message)) {
        throw createAppError(
          'STORAGE_QUOTA_EXCEEDED',
          'Local extension storage is full. Settings were not saved.',
          { recoverable: true },
        );
      }
      throw createAppError(
        'INTERNAL_ERROR',
        'Settings could not be saved to local extension storage.',
        { recoverable: true },
      );
    }
  }
}
