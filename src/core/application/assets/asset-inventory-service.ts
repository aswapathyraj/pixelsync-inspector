import type { PanelAssetsPort } from '@/core/application/ports/panel-assets-port';
import { toAppError, type AppError } from '@/core/contracts/errors';
import type { AssetInventoryContract } from '@/core/contracts/assets';

export interface AssetInventoryState {
  readonly sessionId: string | null;
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly inventory: AssetInventoryContract | null;
  readonly error: AppError | null;
}

export const INITIAL_ASSET_INVENTORY_STATE: AssetInventoryState = {
  sessionId: null,
  status: 'idle',
  inventory: null,
  error: null,
};

export class AssetInventoryService {
  private state: AssetInventoryState = INITIAL_ASSET_INVENTORY_STATE;
  private readonly listeners = new Set<(state: AssetInventoryState) => void>();
  private generation = 0;

  constructor(private readonly port: PanelAssetsPort) {}

  readonly subscribe = (listener: (state: AssetInventoryState) => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): AssetInventoryState => this.state;

  setSession(sessionId: string | null): void {
    if (this.state.sessionId === sessionId) return;
    this.generation += 1;
    this.state = { sessionId, status: 'idle', inventory: null, error: null };
    this.emit();
  }

  async refresh(): Promise<void> {
    const sessionId = this.state.sessionId;
    if (!sessionId) return;
    const generation = ++this.generation;
    this.state = { ...this.state, status: 'loading', error: null };
    this.emit();
    try {
      const result = await this.port.getAssetInventory(sessionId);
      if (generation !== this.generation || this.state.sessionId !== sessionId) return;
      this.state = { ...this.state, status: 'ready', inventory: result.inventory, error: null };
      this.emit();
    } catch (error) {
      if (generation !== this.generation || this.state.sessionId !== sessionId) return;
      this.state = {
        ...this.state,
        status: 'error',
        error: toAppError(error, 'Could not extract assets.'),
      };
      this.emit();
    }
  }

  private emit(): void {
    for (const l of [...this.listeners]) l(this.state);
  }
}
