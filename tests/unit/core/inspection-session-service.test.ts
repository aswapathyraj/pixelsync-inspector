import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelSessionPort } from '@/core/application/ports/panel-session-port';
import {
  INITIAL_SESSION_STATE,
  InspectionSessionService,
  type SessionState,
} from '@/core/application/session/inspection-session-service';
import { createAppError } from '@/core/contracts/errors';
import type {
  SessionHeartbeatRequestPayload,
  SessionHeartbeatResponseData,
  SessionResetEventPayload,
  SessionStartRequestPayload,
  SessionStartResponseData,
} from '@/core/contracts/messages';
import { HEARTBEAT_INTERVAL_MS, type ResetReason } from '@/core/contracts/protocol';

const SESSION_ID = 'sess_0123456789abcdef01234567';
const PAGE = {
  url: 'https://example.com/docs',
  origin: 'https://example.com',
  pathname: '/docs',
  title: 'Docs',
};

class FakePanelPort implements PanelSessionPort {
  ensureConnectedCalls = 0;
  disconnectCalls = 0;
  ensureConnectedError: unknown = null;
  windowId: Promise<number> = Promise.resolve(7);
  startSessionImpl: (payload: SessionStartRequestPayload) => Promise<SessionStartResponseData> =
    () => Promise.resolve({ sessionId: SESSION_ID, page: PAGE });
  renewSessionImpl: (
    payload: SessionHeartbeatRequestPayload,
  ) => Promise<SessionHeartbeatResponseData> = () => Promise.resolve({ renewed: true });
  disconnectImpl: () => void = () => undefined;

  private resetListener: ((payload: SessionResetEventPayload) => void) | null = null;
  private disconnectListener: (() => void) | null = null;
  private actionListener: (() => void) | null = null;

  ensureConnected(): void {
    this.ensureConnectedCalls += 1;
    if (this.ensureConnectedError !== null) {
      throw this.ensureConnectedError;
    }
  }

  disconnect(): void {
    this.disconnectCalls += 1;
    this.disconnectImpl();
  }

  getCurrentWindowId(): Promise<number> {
    return this.windowId;
  }

  startSession(payload: SessionStartRequestPayload): Promise<SessionStartResponseData> {
    return this.startSessionImpl(payload);
  }

  renewSession(payload: SessionHeartbeatRequestPayload): Promise<SessionHeartbeatResponseData> {
    return this.renewSessionImpl(payload);
  }

  onSessionReset(listener: (payload: SessionResetEventPayload) => void): () => void {
    this.resetListener = listener;
    return () => {
      this.resetListener = null;
    };
  }

  onDisconnect(listener: () => void): () => void {
    this.disconnectListener = listener;
    return () => {
      this.disconnectListener = null;
    };
  }

  onActionInvoked(listener: () => void): () => void {
    this.actionListener = listener;
    return () => {
      this.actionListener = null;
    };
  }

  emitReset(reason: ResetReason): void {
    this.resetListener?.({ reason });
  }

  emitDisconnect(): void {
    this.disconnectListener?.();
  }

  emitAction(): void {
    this.actionListener?.();
  }
}

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('InspectionSessionService', () => {
  let port: FakePanelPort;
  let service: InspectionSessionService;

  beforeEach(() => {
    vi.useFakeTimers();
    port = new FakePanelPort();
    service = new InspectionSessionService(port);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts idle and connects through the current window', async () => {
    expect(service.getState()).toEqual(INITIAL_SESSION_STATE);
    const seen: SessionState[] = [];
    const unsubscribe = service.subscribe(() => {
      seen.push(service.getState());
    });

    const startSpy = vi.spyOn(port, 'startSession');
    await service.connect();

    expect(port.ensureConnectedCalls).toBe(1);
    expect(startSpy).toHaveBeenCalledWith({ windowId: 7 });
    expect(service.getState()).toEqual({
      phase: 'connected',
      sessionId: SESSION_ID,
      page: PAGE,
      error: null,
      resetReason: null,
    });
    expect(seen.map((state) => state.phase)).toEqual(['connecting', 'connected']);

    unsubscribe();
    unsubscribe();
  });

  it('does not notify listeners when state is unchanged', async () => {
    await service.connect();
    const listener = vi.fn();
    service.subscribe(listener);
    await service.connect();
    expect(listener).not.toHaveBeenCalled();
    expect(port.ensureConnectedCalls).toBe(1);
  });

  it('shares an in-flight connection attempt', async () => {
    const pending = deferred<SessionStartResponseData>();
    port.startSessionImpl = () => pending.promise;
    const startSpy = vi.spyOn(port, 'startSession');
    const first = service.connect();
    const second = service.connect();
    pending.resolve({ sessionId: SESSION_ID, page: PAGE });
    await Promise.all([first, second]);
    expect(service.getState().phase).toBe('connected');
    expect(port.ensureConnectedCalls).toBe(1);
    expect(startSpy).toHaveBeenCalledTimes(1);
  });

  it('reports connecting before the window id resolves', async () => {
    const windowId = deferred<number>();
    port.windowId = windowId.promise;
    const attempt = service.connect();
    expect(service.getState()).toEqual({
      phase: 'connecting',
      sessionId: null,
      page: null,
      error: null,
      resetReason: null,
    });
    windowId.resolve(9);
    await attempt;
    expect(service.getState().phase).toBe('connected');
  });

  it('ignores a stale attempt when a forced reconnect supersedes it', async () => {
    const firstStart = deferred<SessionStartResponseData>();
    port.startSessionImpl = vi
      .fn<(payload: SessionStartRequestPayload) => Promise<SessionStartResponseData>>()
      .mockImplementationOnce(() => firstStart.promise)
      .mockResolvedValueOnce({ sessionId: SESSION_ID, page: PAGE });
    const first = service.connect();
    await vi.advanceTimersByTimeAsync(0);
    expect(port.startSessionImpl).toHaveBeenCalledTimes(1);

    const second = service.connect(true);
    await second;
    expect(service.getState().phase).toBe('connected');

    // The superseded attempt resolves late and must not overwrite the newer state.
    firstStart.resolve({ sessionId: 'sess_ffffffffffffffffffffffff', page: PAGE });
    await first;
    expect(service.getState().sessionId).toBe(SESSION_ID);
    expect(port.startSessionImpl).toHaveBeenCalledTimes(2);
  });

  it('ignores an in-flight attempt that resolves after state was not connecting', async () => {
    const start = deferred<SessionStartResponseData>();
    port.startSessionImpl = () => start.promise;
    const attempt = service.connect();
    port.emitReset('tab-navigated');
    start.resolve({ sessionId: SESSION_ID, page: PAGE });
    await attempt;
    expect(service.getState()).toMatchObject({
      phase: 'permission-required',
      resetReason: 'tab-navigated',
    });
  });

  it('ignores a failure from an attempt superseded during startSession', async () => {
    const firstStart = deferred<SessionStartResponseData>();
    port.startSessionImpl = vi
      .fn<(payload: SessionStartRequestPayload) => Promise<SessionStartResponseData>>()
      .mockImplementationOnce(() => firstStart.promise)
      .mockResolvedValueOnce({ sessionId: SESSION_ID, page: PAGE });
    const first = service.connect();
    await vi.advanceTimersByTimeAsync(0);
    const second = service.connect(true);
    await second;
    firstStart.reject(new Error('late failure'));
    await first;
    expect(service.getState().phase).toBe('connected');
    expect(port.ensureConnectedCalls).toBe(2);
  });

  it('maps stale-session start errors to permission-required', async () => {
    port.startSessionImpl = () =>
      Promise.reject(createAppError('STALE_SESSION', 'Click the toolbar icon.'));
    await service.connect();
    expect(service.getState()).toMatchObject({
      phase: 'permission-required',
      sessionId: null,
      page: null,
      error: { code: 'STALE_SESSION', message: 'Click the toolbar icon.' },
      resetReason: null,
    });
    // One disconnect before the attempt starts, one while failing the attempt.
    expect(port.disconnectCalls).toBe(2);
  });

  it('maps permission errors to permission-required and unsupported pages to unsupported', async () => {
    port.startSessionImpl = () =>
      Promise.reject(createAppError('PERMISSION_REQUIRED', 'Need a click.'));
    await service.connect();
    expect(service.getState().phase).toBe('permission-required');

    port.startSessionImpl = () =>
      Promise.reject(createAppError('UNSUPPORTED_PAGE', 'Browser pages are not supported.'));
    await service.connect(true);
    expect(service.getState()).toMatchObject({
      phase: 'unsupported',
      error: { code: 'UNSUPPORTED_PAGE' },
    });
  });

  it.each([
    ['TIMEOUT', 'error'],
    ['NO_RECEIVER', 'error'],
    ['INTERNAL_ERROR', 'error'],
    ['INVALID_MESSAGE', 'error'],
  ] as const)('maps %s to the %s phase', async (code, phase) => {
    port.startSessionImpl = () => Promise.reject(createAppError(code, 'Failure'));
    await service.connect();
    expect(service.getState().phase).toBe(phase);
  });

  it('normalizes non-AppError failures', async () => {
    port.ensureConnectedError = new Error('Port exploded');
    await service.connect();
    expect(service.getState()).toMatchObject({
      phase: 'error',
      error: { code: 'INTERNAL_ERROR', message: 'Port exploded' },
    });
  });

  it('uses a fallback message for non-Error failures', async () => {
    port.startSessionImpl = () => Promise.reject('nope');
    await service.connect();
    expect(service.getState().error?.message).toBe('Could not start the inspection session.');
  });

  it('sends heartbeats on the configured interval and stops after a failure', async () => {
    await service.connect();
    const renewSpy = vi.spyOn(port, 'renewSession');
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
    expect(renewSpy).toHaveBeenCalledTimes(1);
    expect(renewSpy).toHaveBeenCalledWith({ sessionId: SESSION_ID });
    expect(service.getState().phase).toBe('connected');

    renewSpy.mockRejectedValueOnce(createAppError('STALE_SESSION', 'The lease expired.'));
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
    expect(service.getState()).toMatchObject({
      phase: 'permission-required',
      sessionId: null,
      error: { code: 'STALE_SESSION', message: 'The lease expired.' },
    });

    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 3);
    expect(renewSpy).toHaveBeenCalledTimes(2);
  });

  it('maps heartbeat transport failures to error and stops the timer', async () => {
    await service.connect();
    const renewSpy = vi.spyOn(port, 'renewSession').mockRejectedValueOnce(new Error('Port closed'));
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
    expect(service.getState()).toMatchObject({
      phase: 'error',
      error: { code: 'INTERNAL_ERROR', message: 'Port closed' },
    });
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 2);
    expect(renewSpy).toHaveBeenCalledTimes(1);
  });

  it('does not overlap heartbeats while a renewal is in flight', async () => {
    await service.connect();
    const renewal = deferred<SessionHeartbeatResponseData>();
    const renewSpy = vi.spyOn(port, 'renewSession').mockImplementation(() => renewal.promise);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 3);
    expect(renewSpy).toHaveBeenCalledTimes(1);
    renewal.resolve({ renewed: true });
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
    expect(renewSpy).toHaveBeenCalledTimes(2);
  });

  it('ignores a heartbeat failure from a superseded session', async () => {
    await service.connect();
    const renewal = deferred<SessionHeartbeatResponseData>();
    vi.spyOn(port, 'renewSession').mockImplementationOnce(() => renewal.promise);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
    const reconnect = service.connect(true);
    renewal.reject(new Error('late'));
    await reconnect;
    expect(service.getState().phase).toBe('connected');
  });

  it('ignores a heartbeat failure after the session was reset', async () => {
    await service.connect();
    const renewal = deferred<SessionHeartbeatResponseData>();
    vi.spyOn(port, 'renewSession').mockImplementationOnce(() => renewal.promise);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
    port.emitReset('tab-closed');
    renewal.reject(new Error('late'));
    await Promise.resolve();
    expect(service.getState()).toMatchObject({
      phase: 'permission-required',
      resetReason: 'tab-closed',
    });
  });

  it('handles session reset events only while connected or connecting', async () => {
    port.emitReset('tab-activated');
    expect(service.getState().phase).toBe('idle');

    await service.connect();
    port.emitReset('tab-activated');
    expect(service.getState()).toEqual({
      phase: 'permission-required',
      sessionId: null,
      page: null,
      error: null,
      resetReason: 'tab-activated',
    });
    expect(port.disconnectCalls).toBe(2);

    port.emitReset('tab-closed');
    expect(service.getState().resetReason).toBe('tab-activated');
  });

  it('handles reset events during the connecting phase', async () => {
    const start = deferred<SessionStartResponseData>();
    port.startSessionImpl = () => start.promise;
    const attempt = service.connect();
    port.emitReset('session-replaced');
    expect(service.getState()).toMatchObject({
      phase: 'permission-required',
      resetReason: 'session-replaced',
    });
    start.resolve({ sessionId: SESSION_ID, page: PAGE });
    await attempt;
    expect(service.getState().phase).toBe('permission-required');
  });

  it('treats an unexpected port disconnect as NO_RECEIVER', async () => {
    await service.connect();
    port.emitDisconnect();
    expect(service.getState()).toMatchObject({
      phase: 'error',
      sessionId: null,
      error: { code: 'NO_RECEIVER' },
    });

    // A second disconnect while not connected is ignored.
    port.emitDisconnect();
    expect(service.getState().error?.code).toBe('NO_RECEIVER');
  });

  it('ignores the disconnect notification triggered by an intentional disconnect', async () => {
    port.disconnectImpl = () => {
      port.emitDisconnect();
    };
    await service.connect();
    expect(service.getState().phase).toBe('connected');
    port.emitReset('tab-navigated');
    expect(service.getState().phase).toBe('permission-required');
  });

  it('tolerates a port whose disconnect throws', async () => {
    port.disconnectImpl = () => {
      throw new Error('Already closed');
    };
    await service.connect();
    port.emitReset('tab-navigated');
    expect(service.getState().phase).toBe('permission-required');
  });

  it('ignores unexpected disconnects while idle', () => {
    port.emitDisconnect();
    expect(service.getState()).toEqual(INITIAL_SESSION_STATE);
  });

  it('reconnects when the toolbar action is invoked', async () => {
    await service.connect();
    port.emitAction();
    expect(service.getState().phase).toBe('connecting');
    // Flush the new connection attempt.
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(service.getState().phase).toBe('connected');
    expect(port.ensureConnectedCalls).toBe(2);
  });

  it('supports explicit force reconnect from a connected state', async () => {
    await service.connect();
    const startSpy = vi.spyOn(port, 'startSession');
    await service.connect(true);
    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(port.ensureConnectedCalls).toBe(2);
    expect(port.disconnectCalls).toBe(2);
    expect(service.getState().phase).toBe('connected');
  });
});
