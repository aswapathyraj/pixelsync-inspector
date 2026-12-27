import type { AppError } from '@/core/contracts/errors';
import type { Settings } from '@/core/contracts/settings';

export interface SettingsLoadResult {
  readonly settings: Settings;
  /** Non-null when saved data was corrupt or storage could not be read; defaults are returned. */
  readonly error: AppError | null;
}

export interface SettingsRepository {
  load(): Promise<SettingsLoadResult>;
  save(settings: Settings): Promise<void>;
}
