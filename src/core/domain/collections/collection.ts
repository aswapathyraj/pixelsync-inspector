import { TOKEN_SCHEMA_VERSION, type TokenExport } from '@/core/domain/tokens/design-tokens';

export const COLLECTIONS_SCHEMA_VERSION = 1 as const;
export const COLLECTION_KIND_TOKEN_SET = 'token-set' as const;

export type CollectionKind = typeof COLLECTION_KIND_TOKEN_SET;

export interface CollectionRecord {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string; // ISO
  readonly kind: CollectionKind;
  readonly tokenExport: TokenExport;
}

export interface CollectionsStateData {
  readonly schemaVersion: typeof COLLECTIONS_SCHEMA_VERSION;
  readonly records: readonly CollectionRecord[];
}

export const EMPTY_COLLECTIONS: CollectionsStateData = {
  schemaVersion: COLLECTIONS_SCHEMA_VERSION,
  records: [],
};

const MAX_NAME = 80;
const MAX_RECORDS = 50;

export function normalizeCollectionName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return name || 'Untitled collection';
}

export function createCollectionRecord(input: {
  name: string;
  tokenExport: TokenExport;
  now?: Date;
  id?: string;
}): CollectionRecord {
  return {
    id: input.id ?? `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
    name: normalizeCollectionName(input.name),
    createdAt: (input.now ?? new Date()).toISOString(),
    kind: COLLECTION_KIND_TOKEN_SET,
    tokenExport: {
      schemaVersion: TOKEN_SCHEMA_VERSION,
      kind: input.tokenExport.kind,
      groups: input.tokenExport.groups,
    },
  };
}

export function addCollectionRecord(
  state: CollectionsStateData,
  record: CollectionRecord,
): CollectionsStateData {
  const next = [record, ...state.records.filter((r) => r.id !== record.id)];
  return { schemaVersion: COLLECTIONS_SCHEMA_VERSION, records: next.slice(0, MAX_RECORDS) };
}

export function removeCollectionRecord(
  state: CollectionsStateData,
  id: string,
): CollectionsStateData {
  return {
    schemaVersion: COLLECTIONS_SCHEMA_VERSION,
    records: state.records.filter((r) => r.id !== id),
  };
}
