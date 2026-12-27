import { describe, expect, it, vi } from 'vitest';
import { createAppError } from '@/core/contracts/errors';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  STORAGE_QUOTA_BYTES,
  type Settings,
} from '@/core/contracts/settings';
import type { SettingsKeyValueStore } from '@/infrastructure/storage/chrome-key-value-store';
import { ChromeSettingsKeyValueStore } from '@/infrastructure/storage/chrome-key-value-store';
import { ChromeSettingsRepository } from '@/infrastructure/storage/chrome-settings-repository';
import { restrictStorageToTrustedContexts } from '@/infrastructure/storage/storage-access';

const LIGHT: Settings = { schemaVersion: 1, theme: 'light' };
const PAYLOAD_BYTES = new TextEncoder().encode(JSON.stringify(LIGHT)).byteLength;

class FakeKeyValueStore implements SettingsKeyValueStore {
  value: unknown = undefined;
  getImpl: (key: string) => Promise<unknown> = () => Promise.resolve(this.value);
  setImpl: (items: Record<string, unknown>) => Promise<void> = (items) => {
    this.written.push(items);
    return Promise.resolve();
  };
  bytesByKey: Record<string, number> | null = { [SETTINGS_STORAGE_KEY]: 30 };
  totalBytes: number | null = 30;
  bytesError: unknown = null;
  written: Record<string, unknown>[] = [];

  get(key: string): Promise<unknown> {
    return this.getImpl(key);
  }

  set(items: Record<string, unknown>): Promise<void> {
    return this.setImpl(items);
  }

  getBytesInUse(key: string | null): Promise<number | null> {
    if (this.bytesError !== null) {
      return Promise.reject(this.bytesError);
    }
    if (this.bytesByKey === null) {
      return Promise.resolve(null);
    }
    if (key === null) {
      return Promise.resolve(this.totalBytes);
    }
    return Promise.resolve(this.bytesByKey[key] ?? 0);
  }
}

describe('ChromeSettingsRepository.load', () => {
  it('returns defaults with no error when nothing is stored', async () => {
    const store = new FakeKeyValueStore();
    const repository = new ChromeSettingsRepository(store);
    await expect(repository.load()).resolves.toEqual({
      settings: DEFAULT_SETTINGS,
      error: null,
    });
  });

  it('returns valid persisted settings', async () => {
    const store = new FakeKeyValueStore();
    store.value = LIGHT;
    const repository = new ChromeSettingsRepository(store);
    await expect(repository.load()).resolves.toEqual({ settings: LIGHT, error: null });
  });

  it.each([
    ['wrong theme', { schemaVersion: 1, theme: 'neon' }],
    ['future schema version', { schemaVersion: 2, theme: 'light' }],
    ['extra keys', { schemaVersion: 1, theme: 'dark', accent: 'pink' }],
    ['non-object value', 'dark'],
    ['null value', null],
  ])('returns defaults with STORAGE_CORRUPT for %s without overwriting', async (_label, stored) => {
    const store = new FakeKeyValueStore();
    store.value = stored;
    const repository = new ChromeSettingsRepository(store);
    const result = await repository.load();
    expect(result.settings).toEqual(DEFAULT_SETTINGS);
    expect(result.error).toMatchObject({
      code: 'STORAGE_CORRUPT',
      recoverable: false,
    });
    expect(store.written).toEqual([]);
    expect(store.value).toBe(stored);
  });

  it('returns defaults with an INTERNAL_ERROR when storage read fails', async () => {
    const store = new FakeKeyValueStore();
    store.getImpl = () => Promise.reject(new Error('Storage unavailable'));
    const repository = new ChromeSettingsRepository(store);
    const result = await repository.load();
    expect(result.settings).toEqual(DEFAULT_SETTINGS);
    expect(result.error).toMatchObject({
      code: 'INTERNAL_ERROR',
      recoverable: true,
      message: 'Saved settings could not be read. Defaults are in use.',
    });
  });
});

describe('ChromeSettingsRepository.save', () => {
  it('validates and writes a versioned payload', async () => {
    const store = new FakeKeyValueStore();
    const repository = new ChromeSettingsRepository(store);
    await repository.save(LIGHT);
    expect(store.written).toEqual([{ [SETTINGS_STORAGE_KEY]: LIGHT }]);
  });

  it('strips nothing because schemas are strict and rejects invalid settings', async () => {
    const store = new FakeKeyValueStore();
    const repository = new ChromeSettingsRepository(store);
    await expect(
      repository.save({ schemaVersion: 2, theme: 'light' } as unknown as Settings),
    ).rejects.toMatchObject({ code: 'INVALID_MESSAGE' });
    await expect(
      repository.save({ schemaVersion: 1, theme: 'sepia' } as unknown as Settings),
    ).rejects.toMatchObject({ code: 'INVALID_MESSAGE' });
    expect(store.written).toEqual([]);
  });

  it('skips the quota check when usage reporting is unavailable', async () => {
    const store = new FakeKeyValueStore();
    store.bytesByKey = null;
    const repository = new ChromeSettingsRepository(store);
    await repository.save(LIGHT);
    expect(store.written).toHaveLength(1);
  });

  it('allows a write that lands exactly on the quota boundary', async () => {
    const store = new FakeKeyValueStore();
    store.bytesByKey = { [SETTINGS_STORAGE_KEY]: 100 };
    store.totalBytes = STORAGE_QUOTA_BYTES - PAYLOAD_BYTES + 100;
    const repository = new ChromeSettingsRepository(store);
    await repository.save(LIGHT);
    expect(store.written).toHaveLength(1);
  });

  it('rejects a projected write that exceeds the local storage quota', async () => {
    const store = new FakeKeyValueStore();
    store.bytesByKey = { [SETTINGS_STORAGE_KEY]: 100 };
    store.totalBytes = STORAGE_QUOTA_BYTES - PAYLOAD_BYTES + 101;
    const repository = new ChromeSettingsRepository(store);
    await expect(repository.save(LIGHT)).rejects.toMatchObject({
      code: 'STORAGE_QUOTA_EXCEEDED',
      recoverable: true,
    });
    expect(store.written).toEqual([]);
  });

  it('falls back to the per-key usage when total usage is null', async () => {
    const store = new FakeKeyValueStore();
    store.bytesByKey = { [SETTINGS_STORAGE_KEY]: 100 };
    store.totalBytes = null;
    const repository = new ChromeSettingsRepository(store);
    await repository.save(LIGHT);
    expect(store.written).toHaveLength(1);
  });

  it('never lets the projected total go negative when existing usage exceeds total', async () => {
    const store = new FakeKeyValueStore();
    store.bytesByKey = { [SETTINGS_STORAGE_KEY]: 500 };
    store.totalBytes = 100;
    const repository = new ChromeSettingsRepository(store);
    await repository.save(LIGHT);
    expect(store.written).toHaveLength(1);
  });

  it('propagates AppErrors raised while checking usage', async () => {
    const store = new FakeKeyValueStore();
    const existing = createAppError('STORAGE_QUOTA_EXCEEDED', 'Already full.');
    store.bytesError = existing;
    const repository = new ChromeSettingsRepository(store);
    await expect(repository.save(LIGHT)).rejects.toBe(existing);
  });

  it('normalizes unexpected usage-check failures', async () => {
    const store = new FakeKeyValueStore();
    store.bytesError = new Error('Usage API failed');
    const repository = new ChromeSettingsRepository(store);
    await expect(repository.save(LIGHT)).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Local storage usage could not be checked. Settings were not saved.',
      recoverable: true,
    });
    expect(store.written).toEqual([]);
  });

  it.each([
    [
      'an Error mentioning quota',
      new Error('QUOTA_BYTES quota exceeded'),
      'STORAGE_QUOTA_EXCEEDED',
    ],
    ['a string mentioning quota', 'Resource quota exceeded', 'STORAGE_QUOTA_EXCEEDED'],
    ['an object with a quota message', { message: 'quota exceeded' }, 'STORAGE_QUOTA_EXCEEDED'],
    ['a plain Error', new Error('Write failed'), 'INTERNAL_ERROR'],
    ['a string failure', 'Write failed', 'INTERNAL_ERROR'],
    ['an object message failure', { message: 'Write failed' }, 'INTERNAL_ERROR'],
    ['an object without a string message', { message: 42 }, 'INTERNAL_ERROR'],
    ['an unknown value', 42, 'INTERNAL_ERROR'],
  ])('maps %s from storage.set to %s', async (_label, failure, expectedCode) => {
    const store = new FakeKeyValueStore();
    store.setImpl = () => Promise.reject(failure);
    const repository = new ChromeSettingsRepository(store);
    const error = await repository.save(LIGHT).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: expectedCode, recoverable: true });
    if (expectedCode === 'INTERNAL_ERROR') {
      expect(error).toMatchObject({
        message: 'Settings could not be saved to local extension storage.',
      });
    } else {
      expect(error).toMatchObject({
        message: 'Local extension storage is full. Settings were not saved.',
      });
    }
  });
});

describe('ChromeSettingsKeyValueStore', () => {
  function createArea() {
    return {
      get: vi.fn(async (key: string) => ({ [key]: 'stored-value' })),
      set: vi.fn(async () => undefined),
      getBytesInUse: vi.fn(async (keys: string | string[] | null | undefined) =>
        keys === null ? 2048 : 512,
      ),
    };
  }

  it('reads a single key from the storage area', async () => {
    const area = createArea();
    const store = new ChromeSettingsKeyValueStore(area as unknown as chrome.storage.StorageArea);
    await expect(store.get('pixelsync.settings')).resolves.toBe('stored-value');
    expect(area.get).toHaveBeenCalledWith('pixelsync.settings');
  });

  it('forwards writes to the storage area', async () => {
    const area = createArea();
    const store = new ChromeSettingsKeyValueStore(area as unknown as chrome.storage.StorageArea);
    await store.set({ key: { value: 1 } });
    expect(area.set).toHaveBeenCalledWith({ key: { value: 1 } });
  });

  it('queries bytes for a key or for the whole area', async () => {
    const area = createArea();
    const store = new ChromeSettingsKeyValueStore(area as unknown as chrome.storage.StorageArea);
    await expect(store.getBytesInUse('pixelsync.settings')).resolves.toBe(512);
    expect(area.getBytesInUse).toHaveBeenLastCalledWith(['pixelsync.settings']);
    await expect(store.getBytesInUse(null)).resolves.toBe(2048);
    expect(area.getBytesInUse).toHaveBeenLastCalledWith(null);
  });

  it('returns null when getBytesInUse is unavailable', async () => {
    const get = vi.fn(async () => ({}));
    const set = vi.fn(async () => undefined);
    const store = new ChromeSettingsKeyValueStore({
      get,
      set,
    } as unknown as chrome.storage.StorageArea);
    await expect(store.getBytesInUse('pixelsync.settings')).resolves.toBeNull();
  });
});

describe('restrictStorageToTrustedContexts', () => {
  it('locks storage access to trusted extension contexts', async () => {
    const setAccessLevel = vi.fn(async () => undefined);
    await restrictStorageToTrustedContexts({ setAccessLevel });
    expect(setAccessLevel).toHaveBeenCalledWith({ accessLevel: 'TRUSTED_CONTEXTS' });
  });
});
