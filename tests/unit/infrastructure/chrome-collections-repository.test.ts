import { describe, expect, it } from 'vitest';
import { COLLECTIONS_STORAGE_KEY } from '@/core/contracts/collections';
import { STORAGE_QUOTA_BYTES } from '@/core/contracts/settings';
import { EMPTY_COLLECTIONS, type CollectionsStateData } from '@/core/domain/collections/collection';
import type { SettingsKeyValueStore } from '@/infrastructure/storage/chrome-key-value-store';
import { ChromeCollectionsRepository } from '@/infrastructure/storage/chrome-collections-repository';

const SAMPLE: CollectionsStateData = {
  schemaVersion: 1,
  records: [
    {
      id: 'col_1',
      name: 'Homepage',
      createdAt: '2026-01-01T00:00:00.000Z',
      kind: 'token-set',
      tokenExport: {
        schemaVersion: 1,
        kind: 'pixelsync-design-tokens',
        groups: { color: [{ name: 'color-1', value: '#ffffffff' }], typography: [], spacing: [] },
      },
    },
  ],
};

class FakeKeyValueStore implements SettingsKeyValueStore {
  value: unknown = undefined;
  bytesByKey: Record<string, number> | null = { [COLLECTIONS_STORAGE_KEY]: 10 };
  totalBytes: number | null = 10;
  bytesError: unknown = null;
  written: Record<string, unknown>[] = [];
  setImpl: (items: Record<string, unknown>) => Promise<void> = async (items) => {
    this.written.push(items);
  };

  async get(): Promise<unknown> {
    return this.value;
  }
  async set(items: Record<string, unknown>): Promise<void> {
    await this.setImpl(items);
  }
  async getBytesInUse(key: string | null): Promise<number | null> {
    if (this.bytesError !== null) throw this.bytesError;
    if (this.bytesByKey === null) return null;
    if (key === null) return this.totalBytes;
    return this.bytesByKey[key] ?? 0;
  }
}

describe('ChromeCollectionsRepository', () => {
  it('returns empty state when nothing is stored', async () => {
    const repo = new ChromeCollectionsRepository(new FakeKeyValueStore());
    await expect(repo.load()).resolves.toEqual({ state: EMPTY_COLLECTIONS, error: null });
  });

  it('loads valid stored collections', async () => {
    const store = new FakeKeyValueStore();
    store.value = SAMPLE;
    const repo = new ChromeCollectionsRepository(store);
    await expect(repo.load()).resolves.toEqual({ state: SAMPLE, error: null });
  });

  it('returns empty state with STORAGE_CORRUPT for invalid data without overwriting', async () => {
    const store = new FakeKeyValueStore();
    store.value = { schemaVersion: 2, records: [] };
    const repo = new ChromeCollectionsRepository(store);
    const result = await repo.load();
    expect(result.state).toEqual(EMPTY_COLLECTIONS);
    expect(result.error).toMatchObject({ code: 'STORAGE_CORRUPT' });
    expect(store.written).toHaveLength(0);
  });

  it('saves versioned collections', async () => {
    const store = new FakeKeyValueStore();
    const repo = new ChromeCollectionsRepository(store);
    await repo.save(SAMPLE);
    expect(store.written).toEqual([{ [COLLECTIONS_STORAGE_KEY]: SAMPLE }]);
  });

  it('rejects save when projected quota is exceeded', async () => {
    const store = new FakeKeyValueStore();
    store.totalBytes = STORAGE_QUOTA_BYTES;
    store.bytesByKey = { [COLLECTIONS_STORAGE_KEY]: 0 };
    const repo = new ChromeCollectionsRepository(store);
    await expect(repo.save(SAMPLE)).rejects.toMatchObject({ code: 'STORAGE_QUOTA_EXCEEDED' });
    expect(store.written).toHaveLength(0);
  });
});
