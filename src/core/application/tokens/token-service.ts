import {
  createTokenSetFromInventory,
  exportAsCssVariables,
  exportAsJson,
  exportAsTailwind,
  renameToken,
  type TokenSet,
} from '@/core/domain/tokens/design-tokens';
import type { DesignInventory } from '@/core/domain/design/design-inventory';

export type ExportFormat = 'css' | 'json' | 'tailwind';

export interface TokenState {
  readonly inventory: DesignInventory | null;
  readonly tokenSet: TokenSet | null;
  readonly format: ExportFormat;
  readonly exportText: string;
}

export const INITIAL_TOKEN_STATE: TokenState = {
  inventory: null,
  tokenSet: null,
  format: 'css',
  exportText: '',
};

function exportText(tokenSet: TokenSet | null, format: ExportFormat): string {
  if (!tokenSet) return '';
  switch (format) {
    case 'css':
      return exportAsCssVariables(tokenSet);
    case 'json':
      return exportAsJson(tokenSet);
    case 'tailwind':
      return exportAsTailwind(tokenSet);
  }
}

export class TokenService {
  private state: TokenState = INITIAL_TOKEN_STATE;
  private readonly listeners = new Set<(state: TokenState) => void>();

  readonly subscribe = (listener: (state: TokenState) => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): TokenState => this.state;

  setInventory(inventory: DesignInventory | null): void {
    if (this.state.inventory === inventory) return;
    if (this.state.tokenSet === null) {
      this.state = { ...this.state, inventory };
      this.emit();
      return;
    }
    this.state = { ...this.state, inventory };
    this.emit();
  }

  generate(): void {
    const inventory = this.state.inventory;
    if (!inventory) return;
    const tokenSet = createTokenSetFromInventory(inventory);
    this.state = {
      ...this.state,
      tokenSet,
      exportText: exportText(tokenSet, this.state.format),
    };
    this.emit();
  }

  rename(tokenId: string, name: string): void {
    const tokenSet = this.state.tokenSet;
    if (!tokenSet) return;
    const next = renameToken(tokenSet, tokenId, name);
    if (next === tokenSet) return;
    this.state = { ...this.state, tokenSet: next, exportText: exportText(next, this.state.format) };
    this.emit();
  }

  setFormat(format: ExportFormat): void {
    if (format === this.state.format) return;
    this.state = {
      ...this.state,
      format,
      exportText: exportText(this.state.tokenSet, format),
    };
    this.emit();
  }

  clear(): void {
    this.state = INITIAL_TOKEN_STATE;
    this.emit();
  }

  private emit(): void {
    for (const l of [...this.listeners]) l(this.state);
  }
}
