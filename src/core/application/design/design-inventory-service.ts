import type { PanelDesignPort } from '@/core/application/ports/panel-design-port';
import { toAppError, type AppError } from '@/core/contracts/errors';
import type { DesignInventoryContract } from '@/core/contracts/design';

export interface DesignInventoryState {
  readonly sessionId: string | null;
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly inventory: DesignInventoryContract | null;
  readonly error: AppError | null;
}

export const INITIAL_DESIGN_INVENTORY_STATE: DesignInventoryState = {
  sessionId: null,
  status: 'idle',
  inventory: null,
  error: null,
};

export class DesignInventoryService {
  private state: DesignInventoryState = INITIAL_DESIGN_INVENTORY_STATE;
  private readonly listeners = new Set<(state: DesignInventoryState) => void>();
  private generation = 0;

  constructor(private readonly port: PanelDesignPort) {}

  readonly subscribe = (listener: (state: DesignInventoryState) => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): DesignInventoryState => this.state;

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
      const result = await this.port.getDesignInventory(sessionId);
      if (generation !== this.generation || this.state.sessionId !== sessionId) return;
      this.state = { ...this.state, status: 'ready', inventory: result.inventory, error: null };
      this.emit();
    } catch (error) {
      if (generation !== this.generation || this.state.sessionId !== sessionId) return;
      this.state = {
        ...this.state,
        status: 'error',
        error: toAppError(error, 'Could not extract design inventory.'),
      };
      this.emit();
    }
  }
  private emit(): void {
    for (const l of [...this.listeners]) l(this.state);
  }
}
