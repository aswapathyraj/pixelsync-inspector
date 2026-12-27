import { describe, expect, it } from 'vitest';
import {
  addCollectionRecord,
  createCollectionRecord,
  removeCollectionRecord,
  EMPTY_COLLECTIONS,
} from '@/core/domain/collections/collection';

const tokenExport = {
  schemaVersion: 1 as const,
  kind: 'pixelsync-design-tokens' as const,
  groups: { color: [{ name: 'color-1', value: '#ffffffff' }], typography: [], spacing: [] },
};

describe('collections domain', () => {
  it('creates, adds, and removes records', () => {
    const record = createCollectionRecord({
      name: '  My Tokens  ',
      tokenExport,
      now: new Date('2026-01-01T00:00:00Z'),
      id: 'col_1',
    });
    expect(record.name).toBe('My Tokens');
    const added = addCollectionRecord(EMPTY_COLLECTIONS, record);
    expect(added.records).toHaveLength(1);
    const removed = removeCollectionRecord(added, 'col_1');
    expect(removed.records).toHaveLength(0);
  });
});
