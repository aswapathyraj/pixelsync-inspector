import { describe, expect, it, vi } from 'vitest';
import type {
  SettingsLoadResult,
  SettingsRepository,
} from '@/core/application/ports/settings-repository';
import {
  INITIAL_SETTINGS_STATE,
  SettingsStore,
  type SettingsState,
} from '@/core/application/settings/settings-store';
import { createAppError } from '@/core/contracts/errors';
import { DEFAULT_SETTINGS, type Settings } from '@/core/contracts/settings';

const LIGHT: Settings = { schemaVersion: 1, theme: 'light' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class FakeSettingsRepository implements SettingsRepository {
  loadImpl: () => Promise<SettingsLoadResult> = () =>
    Promise.resolve({ settings: DEFAULT_SETTINGS, error: null });
  saveImpl: (settings: Settings) => Promise<void> = () => Promise.resolve();
  saved: Settings[] = [];

  readonly load = vi.fn((): Promise<SettingsLoadResult> => this.loadImpl());

  readonly save = vi.fn((settings: Settings): Promise<void> => {
    this.saved.push(settings);
    return this.saveImpl(settings);
  });
}

describe('SettingsStore', () => {
  function createReadyStore(initial: Settings = DEFAULT_SETTINGS) {
    const repository = new FakeSettingsRepository();
    repository.loadImpl = () => Promise.resolve({ settings: initial, error: null });
    const store = new SettingsStore(repository);
    return { repository, store };
  }

  it('starts idle with dark defaults', () => {
    const store = new SettingsStore(new FakeSettingsRepository());
    expect(store.getState()).toEqual(INITIAL_SETTINGS_STATE);
    expect(store.getState().settings.theme).toBe('dark');
  });

  it('loads saved settings once and publishes loading/ready transitions', async () => {
    const { repository, store } = createReadyStore(LIGHT);
    const load = deferred<SettingsLoadResult>();
    repository.loadImpl = () => load.promise;

    const seen: SettingsState[] = [];
    const unsubscribe = store.subscribe(() => {
      seen.push(store.getState());
    });

    const first = store.load();
    expect(store.getState().status).toBe('loading');
    const second = store.load();
    await second;
    expect(repository.load).toHaveBeenCalledTimes(1);

    load.resolve({ settings: LIGHT, error: null });
    await first;
    expect(store.getState()).toEqual({
      status: 'ready',
      settings: LIGHT,
      saving: false,
      loadError: null,
      saveError: null,
    });
    expect(seen.map((state) => state.status)).toEqual(['loading', 'ready']);

    await store.load();
    expect(repository.load).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('keeps defaults and surfaces the load error returned by the repository', async () => {
    const repository = new FakeSettingsRepository();
    const corrupt = createAppError('STORAGE_CORRUPT', 'Stored settings were invalid.');
    repository.loadImpl = () => Promise.resolve({ settings: DEFAULT_SETTINGS, error: corrupt });
    const store = new SettingsStore(repository);
    await store.load();
    expect(store.getState()).toMatchObject({
      status: 'ready',
      settings: DEFAULT_SETTINGS,
      loadError: corrupt,
    });
  });

  it('normalizes a thrown load failure', async () => {
    const repository = new FakeSettingsRepository();
    repository.loadImpl = () => Promise.reject(new Error('Disk on fire'));
    const store = new SettingsStore(repository);
    await store.load();
    expect(store.getState()).toMatchObject({
      status: 'ready',
      settings: DEFAULT_SETTINGS,
      loadError: { code: 'INTERNAL_ERROR', message: 'Disk on fire' },
    });
  });

  it('uses a fallback load error message for unknown failures', async () => {
    const repository = new FakeSettingsRepository();
    repository.loadImpl = () => Promise.reject('nope');
    const store = new SettingsStore(repository);
    await store.load();
    expect(store.getState().loadError?.message).toBe(
      'Saved settings could not be read. Defaults are in use.',
    );
  });

  it('ignores theme changes before settings finish loading or when unchanged', async () => {
    const { repository, store } = createReadyStore();
    await store.setTheme('light');
    expect(store.getState().settings.theme).toBe('dark');

    const pendingLoad = deferred<SettingsLoadResult>();
    repository.loadImpl = () => pendingLoad.promise;
    const loading = store.load();
    await store.setTheme('light');
    expect(repository.save).not.toHaveBeenCalled();
    pendingLoad.resolve({ settings: DEFAULT_SETTINGS, error: null });
    await loading;

    await store.setTheme('dark');
    expect(repository.save).not.toHaveBeenCalled();
    expect(store.getState().saving).toBe(false);
  });

  it('optimistically saves a theme change and clears the saving flag on success', async () => {
    const { repository, store } = createReadyStore();
    await store.load();
    const pending = deferred<void>();
    repository.saveImpl = () => pending.promise;

    const save = store.setTheme('light');
    expect(store.getState()).toMatchObject({
      settings: LIGHT,
      saving: true,
      saveError: null,
    });
    expect(repository.saved).toEqual([LIGHT]);

    pending.resolve();
    await save;
    expect(store.getState()).toMatchObject({ settings: LIGHT, saving: false, saveError: null });
  });

  it('rolls back the optimistic change when saving fails', async () => {
    const { repository, store } = createReadyStore();
    await store.load();
    repository.saveImpl = () =>
      Promise.reject(createAppError('STORAGE_QUOTA_EXCEEDED', 'Storage is full.'));

    await store.setTheme('light');
    expect(store.getState()).toEqual({
      status: 'ready',
      settings: DEFAULT_SETTINGS,
      saving: false,
      loadError: null,
      saveError: createAppError('STORAGE_QUOTA_EXCEEDED', 'Storage is full.'),
    });
  });

  it('normalizes unknown save failures and keeps the previous theme', async () => {
    const { repository, store } = createReadyStore(LIGHT);
    await store.load();
    repository.saveImpl = () => Promise.reject('unexpected');
    await store.setTheme('dark');
    expect(store.getState()).toMatchObject({
      settings: LIGHT,
      saving: false,
      saveError: {
        code: 'INTERNAL_ERROR',
        message: 'The theme could not be saved to local storage.',
      },
    });
  });

  it('ignores a stale late failure that was superseded by a newer write', async () => {
    const { repository, store } = createReadyStore();
    await store.load();
    const first = deferred<void>();
    const second = deferred<void>();
    repository.saveImpl = vi
      .fn<(settings: Settings) => Promise<void>>()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);

    const firstWrite = store.setTheme('light');
    const secondWrite = store.setTheme('dark');
    second.resolve();
    await secondWrite;
    expect(store.getState()).toMatchObject({ settings: DEFAULT_SETTINGS, saving: false });

    first.reject(createAppError('INTERNAL_ERROR', 'Late failure'));
    await firstWrite;
    expect(store.getState()).toMatchObject({
      settings: DEFAULT_SETTINGS,
      saving: false,
      saveError: null,
    });
  });

  it('ignores a stale late success that was superseded by a newer write', async () => {
    const { repository, store } = createReadyStore();
    await store.load();
    const first = deferred<void>();
    const second = deferred<void>();
    repository.saveImpl = vi
      .fn<(settings: Settings) => Promise<void>>()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);

    const firstWrite = store.setTheme('light');
    const secondWrite = store.setTheme('dark');
    first.resolve();
    await firstWrite;
    expect(store.getState().saving).toBe(true);
    second.resolve();
    await secondWrite;
    expect(store.getState().saving).toBe(false);
  });

  it('clears the save error on request and ignores repeated state', async () => {
    const { repository, store } = createReadyStore();
    await store.load();
    const listener = vi.fn();
    store.subscribe(listener);

    store.clearSaveError();
    expect(listener).not.toHaveBeenCalled();

    repository.saveImpl = () => Promise.reject(createAppError('INTERNAL_ERROR', 'Nope.'));
    await store.setTheme('light');
    expect(store.getState().saveError).not.toBeNull();
    const callsBefore = listener.mock.calls.length;

    store.clearSaveError();
    expect(store.getState().saveError).toBeNull();
    expect(listener.mock.calls.length).toBe(callsBefore + 1);

    store.clearSaveError();
    expect(listener.mock.calls.length).toBe(callsBefore + 1);
  });

  it('unsubscribes listeners cleanly', async () => {
    const { store } = createReadyStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    await store.load();
    expect(listener).not.toHaveBeenCalled();
  });

  it('does not emit when the loaded state equals the current state', async () => {
    const store = new SettingsStore(new FakeSettingsRepository());
    await store.load();
    const listener = vi.fn();
    store.subscribe(listener);
    // status is already ready, so a second load is a no-op.
    await store.load();
    expect(listener).not.toHaveBeenCalled();
  });

  it('skips state updates when a load result matches the loading state', async () => {
    const repository = new FakeSettingsRepository();
    repository.loadImpl = () => Promise.resolve({ settings: DEFAULT_SETTINGS, error: null });
    const store = new SettingsStore(repository);
    await store.load();
    expect(store.getState().status).toBe('ready');

    // A rejected load after ready must still fall through the guard and be ignored.
    repository.loadImpl = () => Promise.reject(new Error('ignored'));
    await store.load();
    expect(store.getState().loadError).toBeNull();
  });
});
