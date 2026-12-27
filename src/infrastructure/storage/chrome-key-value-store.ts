export interface SettingsKeyValueStore {
  get(key: string): Promise<unknown>;
  set(items: Record<string, unknown>): Promise<void>;
  /** Returns bytes used by a key, total bytes for null, or null when the API is unavailable. */
  getBytesInUse(key: string | null): Promise<number | null>;
}

/** Thin adapter over `chrome.storage.local`; keeps Chrome types out of the repository logic. */
export class ChromeSettingsKeyValueStore implements SettingsKeyValueStore {
  constructor(private readonly area: chrome.storage.StorageArea) {}

  async get(key: string): Promise<unknown> {
    const items = await this.area.get(key);
    return items[key];
  }

  async set(items: Record<string, unknown>): Promise<void> {
    await this.area.set(items);
  }

  async getBytesInUse(key: string | null): Promise<number | null> {
    if (typeof this.area.getBytesInUse !== 'function') {
      return null;
    }
    return this.area.getBytesInUse(key === null ? null : [key]);
  }
}
