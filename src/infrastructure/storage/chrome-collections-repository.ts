import type {
  CollectionsLoadResult,
  CollectionsRepository,
} from '@/core/application/ports/collections-repository';
import { createAppError, isAppError } from '@/core/contracts/errors';
import { COLLECTIONS_STORAGE_KEY, CollectionsStateSchema } from '@/core/contracts/collections';
import { STORAGE_QUOTA_BYTES } from '@/core/contracts/settings';
import { EMPTY_COLLECTIONS, type CollectionsStateData } from '@/core/domain/collections/collection';
import type { SettingsKeyValueStore } from '@/infrastructure/storage/chrome-key-value-store';

function byteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}
function extractMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return typeof error.message === 'string' ? error.message : '';
  }
  return '';
}

export class ChromeCollectionsRepository implements CollectionsRepository {
  constructor(private readonly store: SettingsKeyValueStore) {}

  async load(): Promise<CollectionsLoadResult> {
    let stored: unknown;
    try {
      stored = await this.store.get(COLLECTIONS_STORAGE_KEY);
    } catch {
      return {
        state: EMPTY_COLLECTIONS,
        error: createAppError('INTERNAL_ERROR', 'Saved collections could not be read.', {
          recoverable: true,
        }),
      };
    }
    if (stored === undefined) return { state: EMPTY_COLLECTIONS, error: null };
    const parsed = CollectionsStateSchema.safeParse(stored);
    if (!parsed.success) {
      return {
        state: EMPTY_COLLECTIONS,
        error: createAppError(
          'STORAGE_CORRUPT',
          'Saved collections were invalid or from an unsupported version. Stored data was left untouched.',
        ),
      };
    }
    return { state: parsed.data, error: null };
  }

  async save(state: CollectionsStateData): Promise<void> {
    const parsed = CollectionsStateSchema.safeParse(state);
    if (!parsed.success)
      throw createAppError('INVALID_MESSAGE', 'Collection data is invalid and was not saved.');
    const payload = parsed.data;
    const projectedKeyBytes = byteLength(JSON.stringify(payload));
    try {
      const existingKeyBytes = await this.store.getBytesInUse(COLLECTIONS_STORAGE_KEY);
      if (existingKeyBytes !== null) {
        const totalBytes = (await this.store.getBytesInUse(null)) ?? existingKeyBytes;
        const projectedTotal = Math.max(0, totalBytes - existingKeyBytes) + projectedKeyBytes;
        if (projectedTotal > STORAGE_QUOTA_BYTES) {
          throw createAppError(
            'STORAGE_QUOTA_EXCEEDED',
            'Local extension storage is full. Collection was not saved.',
            { recoverable: true },
          );
        }
      }
    } catch (error) {
      if (isAppError(error)) throw error;
      throw createAppError(
        'INTERNAL_ERROR',
        'Local storage usage could not be checked. Collection was not saved.',
        { recoverable: true },
      );
    }
    try {
      await this.store.set({ [COLLECTIONS_STORAGE_KEY]: payload });
    } catch (error) {
      const message = extractMessage(error);
      if (/quota/i.test(message)) {
        throw createAppError(
          'STORAGE_QUOTA_EXCEEDED',
          'Local extension storage is full. Collection was not saved.',
          { recoverable: true },
        );
      }
      throw createAppError(
        'INTERNAL_ERROR',
        'Collection could not be saved to local extension storage.',
        { recoverable: true },
      );
    }
  }
}
