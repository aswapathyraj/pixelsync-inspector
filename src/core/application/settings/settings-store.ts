import type { SettingsRepository } from '@/core/application/ports/settings-repository';
import { toAppError, type AppError } from '@/core/contracts/errors';
import { DEFAULT_SETTINGS, type Settings, type Theme } from '@/core/contracts/settings';

export type SettingsStatus = 'idle' | 'loading' | 'ready';

export interface SettingsState {
  readonly status: SettingsStatus;
  readonly settings: Settings;
  readonly saving: boolean;
  /** Set when stored data could not be read; defaults remain in effect and are not overwritten. */
  readonly loadError: AppError | null;
  /** Set when the most recent save failed; the optimistic change was rolled back. */
  readonly saveError: AppError | null;
}

export const INITIAL_SETTINGS_STATE: SettingsState = {
  status: 'idle',
  settings: DEFAULT_SETTINGS,
  saving: false,
  loadError: null,
  saveError: null,
};

function settingsEqual(a: Settings, b: Settings): boolean {
  return a.schemaVersion === b.schemaVersion && a.theme === b.theme;
}

function statesEqual(a: SettingsState, b: SettingsState): boolean {
  return (
    a.status === b.status &&
    settingsEqual(a.settings, b.settings) &&
    a.saving === b.saving &&
    a.loadError === b.loadError &&
    a.saveError === b.saveError
  );
}

/**
 * UI-agnostic settings store with an optimistic theme change, serialized writes, and rollback
 * on failure. Exposes a `useSyncExternalStore`-compatible surface.
 */
export class SettingsStore {
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): SettingsState => this.state;

  readonly load = async (): Promise<void> => {
    if (this.state.status !== 'idle') {
      return;
    }
    this.updateState({ ...this.state, status: 'loading' });
    try {
      const result = await this.repository.load();
      this.updateState({
        ...this.state,
        status: 'ready',
        settings: result.settings,
        loadError: result.error,
      });
    } catch (error) {
      this.updateState({
        ...this.state,
        status: 'ready',
        settings: DEFAULT_SETTINGS,
        loadError: toAppError(error, 'Saved settings could not be read. Defaults are in use.'),
      });
    }
  };

  readonly setTheme = async (theme: Theme): Promise<void> => {
    if (this.state.status === 'idle' || this.state.status === 'loading') {
      return;
    }
    if (this.state.settings.theme === theme) {
      return;
    }
    const previous = this.state.settings;
    const next: Settings = { ...previous, theme };
    const writeId = ++this.writeGeneration;
    this.updateState({ ...this.state, settings: next, saving: true, saveError: null });
    try {
      await this.repository.save(next);
      if (writeId === this.writeGeneration) {
        this.updateState({ ...this.state, saving: false });
      }
    } catch (error) {
      if (writeId !== this.writeGeneration) {
        return;
      }
      const appError = toAppError(error, 'The theme could not be saved to local storage.');
      this.updateState({
        ...this.state,
        settings: previous,
        saving: false,
        saveError: appError,
      });
    }
  };

  readonly clearSaveError = (): void => {
    if (this.state.saveError !== null) {
      this.updateState({ ...this.state, saveError: null });
    }
  };

  private state: SettingsState = INITIAL_SETTINGS_STATE;
  private readonly listeners = new Set<() => void>();
  private writeGeneration = 0;

  constructor(private readonly repository: SettingsRepository) {}

  private updateState(next: SettingsState): void {
    if (statesEqual(this.state, next)) {
      return;
    }
    this.state = next;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}
