import type { AppError } from '@/core/contracts/errors';
import type { CollectionsStateData } from '@/core/domain/collections/collection';

export interface CollectionsLoadResult {
  readonly state: CollectionsStateData;
  readonly error: AppError | null;
}

export interface CollectionsRepository {
  load(): Promise<CollectionsLoadResult>;
  save(state: CollectionsStateData): Promise<void>;
}
