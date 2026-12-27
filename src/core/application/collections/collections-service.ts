import type { CollectionsRepository } from '@/core/application/ports/collections-repository';
import { toAppError, type AppError } from '@/core/contracts/errors';
import {
  addCollectionRecord,
  createCollectionRecord,
  EMPTY_COLLECTIONS,
  normalizeCollectionName,
  removeCollectionRecord,
  type CollectionRecord,
  type CollectionsStateData,
} from '@/core/domain/collections/collection';
import type { TokenExport } from '@/core/domain/tokens/design-tokens';

export interface CollectionsState {
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly data: CollectionsStateData;
  readonly error: AppError | null;
  readonly notice: string | null;
}

export const INITIAL_COLLECTIONS_STATE: CollectionsState = {
  status: 'idle',
  data: EMPTY_COLLECTIONS,
  error: null,
  notice: null,
};

export class CollectionsService {
  private state: CollectionsState = INITIAL_COLLECTIONS_STATE;
  private readonly listeners = new Set<(state: CollectionsState) => void>();

  constructor(private readonly repository: CollectionsRepository) {}

  readonly subscribe = (listener: (state: CollectionsState) => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): CollectionsState => this.state;

  async load(): Promise<void> {
    this.state = { ...this.state, status: 'loading', error: null, notice: null };
    this.emit();
    const result = await this.repository.load();
    this.state = {
      status: result.error ? 'error' : 'ready',
      data: result.state,
      error: result.error,
      notice: null,
    };
    this.emit();
  }

  async saveTokenExport(name: string, tokenExport: TokenExport): Promise<void> {
    const record = createCollectionRecord({ name: normalizeCollectionName(name), tokenExport });
    const next = addCollectionRecord(this.state.data, record);
    try {
      await this.repository.save(next);
      this.state = { status: 'ready', data: next, error: null, notice: `Saved “${record.name}”.` };
      this.emit();
    } catch (error) {
      this.state = {
        ...this.state,
        status: 'ready',
        error: toAppError(error, 'Could not save collection.'),
        notice: null,
      };
      this.emit();
    }
  }

  async remove(id: string): Promise<void> {
    const next = removeCollectionRecord(this.state.data, id);
    try {
      await this.repository.save(next);
      this.state = { status: 'ready', data: next, error: null, notice: 'Collection removed.' };
      this.emit();
    } catch (error) {
      this.state = {
        ...this.state,
        status: 'ready',
        error: toAppError(error, 'Could not remove collection.'),
        notice: null,
      };
      this.emit();
    }
  }

  clearNotice(): void {
    if (!this.state.notice && !this.state.error) return;
    this.state = { ...this.state, notice: null, error: null };
    this.emit();
  }

  getRecords(): readonly CollectionRecord[] {
    return this.state.data.records;
  }

  private emit(): void {
    for (const l of [...this.listeners]) l(this.state);
  }
}
