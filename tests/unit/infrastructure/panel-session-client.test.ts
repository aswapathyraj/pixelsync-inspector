import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '@/core/contracts/errors';
import {
  createActionInvokedSignal,
  createErrorResponse,
  createSuccessResponse,
  type PanelRequest,
} from '@/core/contracts/messages';
import { PANEL_PORT_NAME, REQUEST_TIMEOUT_MS } from '@/core/contracts/protocol';
import {
  ChromePanelSessionClient,
  type PanelSessionClientOptions,
} from '@/infrastructure/messaging/panel-session-client';

const SESSION_ID = 'sess_0123456789abcdef01234567';
const PAGE = {
  url: 'https://example.com/docs',
  origin: 'https://example.com',
  pathname: '/docs',
  title: 'Docs',
};

type RuntimeMessageListener = (
  message: unknown,
  sender: chrome.runtime.MessageSender,
) => boolean | void;

class FakePort {
  readonly posted: unknown[] = [];
  readonly postMessage = vi.fn((message: unknown) => {
    this.posted.push(message);
  });
  readonly disconnect = vi.fn();
  private readonly messageListeners: Array<(message: unknown) => void> = [];
  private readonly disconnectListeners: Array<() => void> = [];

  constructor(readonly name: string) {}

  readonly onMessage = {
    addListener: (listener: (message: unknown) => void): void => {
      this.messageListeners.push(listener);
    },
  };

  readonly onDisconnect = {
    addListener: (listener: () => void): void => {
      this.disconnectListeners.push(listener);
    },
  };

  emitMessage(message: unknown): void {
    for (const listener of [...this.messageListeners]) {
      listener(message);
    }
  }

  emitDisconnect(): void {
    for (const listener of [...this.disconnectListeners]) {
      listener();
    }
  }

  lastRequest(): PanelRequest {
    const request = this.posted.at(-1);
    expect(request).toBeDefined();
    return request as PanelRequest;
  }
}

function createHarness() {
  const ports: FakePort[] = [];
  const runtimeListeners: RuntimeMessageListener[] = [];
  const connectError: { value: unknown } = { value: null };
  const connect = vi.fn((info: { name?: string }) => {
    if (connectError.value !== null) {
      throw connectError.value;
    }
    const port = new FakePort(info.name ?? '');
    ports.push(port);
    return port as unknown as chrome.runtime.Port;
  });
  const runtime = {
    id: 'runtime-id',
    connect,
    onMessage: {
      addListener: (listener: RuntimeMessageListener): void => {
        runtimeListeners.push(listener);
      },
    },
  } as unknown as typeof chrome.runtime;

  const getCurrent = vi.fn(async () => ({ id: 7 }) as chrome.windows.Window);
  const windows = { getCurrent } as unknown as Pick<typeof chrome.windows, 'getCurrent'>;

  const emitRuntimeMessage = (message: unknown, sender: chrome.runtime.MessageSender): void => {
    for (const listener of [...runtimeListeners]) {
      listener(message, sender);
    }
  };

  const createClient = (
    overrides: Omit<PanelSessionClientOptions, 'runtime' | 'windows'> = {},
  ): ChromePanelSessionClient => new ChromePanelSessionClient({ runtime, windows, ...overrides });

  return {
    ports,
    connect,
    connectError,
    getCurrent,
    runtimeListeners,
    emitRuntimeMessage,
    createClient,
  };
}

describe('ChromePanelSessionClient', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('port management', () => {
    it('opens the panel port lazily and only once', () => {
      const harness = createHarness();
      const client = harness.createClient();
      expect(harness.connect).not.toHaveBeenCalled();

      client.ensureConnected();
      client.ensureConnected();

      expect(harness.connect).toHaveBeenCalledTimes(1);
      expect(harness.connect).toHaveBeenCalledWith({ name: PANEL_PORT_NAME });
      expect(harness.ports[0]?.name).toBe('pixelsync/panel');
    });

    it('uses the plain panel port name when no fixture tab id is present', () => {
      const harness = createHarness();
      const client = harness.createClient({ search: '?e2eTabId=42' });
      client.ensureConnected();
      expect(harness.connect).toHaveBeenCalledWith({ name: 'pixelsync/panel' });
    });

    it('surfaces a NO_RECEIVER AppError when connecting throws', () => {
      const harness = createHarness();
      harness.connectError.value = new Error('Extension context invalidated');
      const client = harness.createClient();
      expect(() => {
        client.ensureConnected();
      }).toThrowError(
        expect.objectContaining({
          code: 'NO_RECEIVER',
          message: 'Could not reach the PixelSync background service.',
        }),
      );
    });
  });

  describe('getCurrentWindowId', () => {
    it('returns the id of the current window', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      await expect(client.getCurrentWindowId()).resolves.toBe(7);
    });

    it('rejects windows without an id', async () => {
      const harness = createHarness();
      harness.getCurrent.mockResolvedValueOnce({} as chrome.windows.Window);
      const client = harness.createClient();
      await expect(client.getCurrentWindowId()).rejects.toMatchObject({
        code: 'NO_RECEIVER',
        message: 'Could not determine the current browser window.',
      });
    });

    it('normalizes lookup failures', async () => {
      const harness = createHarness();
      harness.getCurrent.mockRejectedValueOnce(new Error('No current window'));
      const client = harness.createClient();
      await expect(client.getCurrentWindowId()).rejects.toMatchObject({ code: 'NO_RECEIVER' });
    });
  });

  describe('requests and correlation', () => {
    it('sends a typed session/start request and resolves validated data', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const port = harness.ports[0]!;
      const request = port.lastRequest();

      expect(request).toMatchObject({
        protocolVersion: 1,
        kind: 'request',
        type: 'session/start',
        payload: { windowId: 7 },
      });
      expect(request.requestId).toMatch(/^req_[0-9a-f]{24}$/);

      port.emitMessage(
        createSuccessResponse(request.requestId, { sessionId: SESSION_ID, page: PAGE }),
      );
      await expect(pending).resolves.toEqual({ sessionId: SESSION_ID, page: PAGE });
    });

    it('sends a typed session/heartbeat request', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.renewSession({ sessionId: SESSION_ID });
      const port = harness.ports[0]!;
      const request = port.lastRequest();
      expect(request).toMatchObject({
        type: 'session/heartbeat',
        payload: { sessionId: SESSION_ID },
      });
      port.emitMessage(createSuccessResponse(request.requestId, { renewed: true }));
      await expect(pending).resolves.toEqual({ renewed: true });
    });

    it('rejects with the AppError from an error response', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const request = harness.ports[0]!.lastRequest();
      const error = createAppError('PERMISSION_REQUIRED', 'Click the toolbar icon.');
      harness.ports[0]!.emitMessage(createErrorResponse(request.requestId, error));
      await expect(pending).rejects.toEqual(error);
    });

    it('rejects invalid response envelopes that carry a request id', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const request = harness.ports[0]!.lastRequest();
      harness.ports[0]!.emitMessage({
        protocolVersion: 1,
        kind: 'response',
        requestId: request.requestId,
        ok: 'maybe',
      });
      await expect(pending).rejects.toMatchObject({
        code: 'INVALID_MESSAGE',
        message: 'The background service sent an invalid response.',
      });
    });

    it('ignores invalid messages that have no request id and responses for unknown requests', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const port = harness.ports[0]!;
      const request = port.lastRequest();

      port.emitMessage(null);
      port.emitMessage({ nope: true });
      port.emitMessage(createSuccessResponse('req_ffffffffffffffffffffffff', { renewed: true }));
      // Still pending and unaffected by the stray messages.
      port.emitMessage(
        createSuccessResponse(request.requestId, { sessionId: SESSION_ID, page: PAGE }),
      );
      await expect(pending).resolves.toMatchObject({ sessionId: SESSION_ID });
    });

    it('rejects success responses whose data does not match the schema', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const request = harness.ports[0]!.lastRequest();
      harness.ports[0]!.emitMessage(createSuccessResponse(request.requestId, { sessionId: 'bad' }));
      await expect(pending).rejects.toMatchObject({
        code: 'INVALID_MESSAGE',
        message: 'The background service returned an unexpected response.',
      });
    });

    it('rejects with NO_RECEIVER when postMessage throws', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const port = harness.ports[0]!;
      port.postMessage.mockImplementationOnce(() => {
        throw new Error('Message port closed');
      });
      // Trigger another request while postMessage is set to throw.
      const failing = client.renewSession({ sessionId: SESSION_ID });
      await expect(failing).rejects.toMatchObject({
        code: 'NO_RECEIVER',
        message: 'The connection to the background service was lost.',
      });
      // The first request is still pending; close it through a port disconnect.
      port.emitDisconnect();
      await expect(pending).rejects.toMatchObject({ code: 'NO_RECEIVER' });
    });

    it('rejects when the port cannot be opened', async () => {
      const harness = createHarness();
      harness.connectError.value = new Error('No service worker');
      const client = harness.createClient();
      await expect(client.startSession({ windowId: 7 })).rejects.toMatchObject({
        code: 'NO_RECEIVER',
        message: 'Could not reach the PixelSync background service.',
      });
    });

    it('ignores messages delivered by an old port after reconnecting', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const first = client.startSession({ windowId: 7 });
      const oldPort = harness.ports[0]!;
      const firstRequest = oldPort.lastRequest();
      oldPort.emitDisconnect();
      await expect(first).rejects.toMatchObject({ code: 'NO_RECEIVER' });

      const second = client.startSession({ windowId: 7 });
      const newPort = harness.ports[1]!;
      expect(newPort).not.toBe(oldPort);
      const secondRequest = newPort.lastRequest();

      // A late message on the old port is ignored because it is no longer the active port.
      oldPort.emitMessage(createSuccessResponse(secondRequest.requestId, { renewed: true }));
      oldPort.emitDisconnect();
      newPort.emitMessage(
        createSuccessResponse(secondRequest.requestId, { sessionId: SESSION_ID, page: PAGE }),
      );
      await expect(second).resolves.toMatchObject({ sessionId: SESSION_ID });
      expect(firstRequest.requestId).not.toBe(secondRequest.requestId);
    });
  });

  describe('timeouts', () => {
    it('rejects with TIMEOUT when the background does not answer', async () => {
      vi.useFakeTimers();
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const expectation = expect(pending).rejects.toMatchObject({
        code: 'TIMEOUT',
        message: 'The background service did not respond in time.',
      });
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
      await expectation;
    });

    it('clears the timeout after a response arrives', async () => {
      vi.useFakeTimers();
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const request = harness.ports[0]!.lastRequest();
      harness.ports[0]!.emitMessage(
        createSuccessResponse(request.requestId, { sessionId: SESSION_ID, page: PAGE }),
      );
      await expect(pending).resolves.toMatchObject({ sessionId: SESSION_ID });
      expect(vi.getTimerCount()).toBe(0);
    });

    it('ignores a late response after a timeout', async () => {
      vi.useFakeTimers();
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const port = harness.ports[0]!;
      const request = port.lastRequest();
      const expectation = expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' });
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
      await expectation;
      // Late response for the timed-out request must not throw.
      port.emitMessage(
        createSuccessResponse(request.requestId, { sessionId: SESSION_ID, page: PAGE }),
      );
    });
  });

  describe('intentional and unexpected disconnects', () => {
    it('is a no-op when disconnecting without a port', () => {
      const harness = createHarness();
      const client = harness.createClient();
      expect(() => {
        client.disconnect();
      }).not.toThrow();
    });

    it('cancels pending requests and closes the port', async () => {
      vi.useFakeTimers();
      const harness = createHarness();
      const client = harness.createClient();
      const pending = client.startSession({ windowId: 7 });
      const port = harness.ports[0]!;
      const onDisconnect = vi.fn();
      client.onDisconnect(onDisconnect);

      client.disconnect();

      await expect(pending).rejects.toMatchObject({
        code: 'CANCELLED',
        message: 'The request was cancelled because the session was reset.',
      });
      expect(port.disconnect).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
      // Intentional disconnect must not notify disconnect listeners even if the port fires it.
      port.emitDisconnect();
      expect(onDisconnect).not.toHaveBeenCalled();
    });

    it('tolerates a port whose disconnect throws', () => {
      const harness = createHarness();
      const client = harness.createClient();
      client.ensureConnected();
      harness.ports[0]!.disconnect.mockImplementationOnce(() => {
        throw new Error('Already closed');
      });
      expect(() => {
        client.disconnect();
      }).not.toThrow();
    });

    it('rejects pending requests and notifies listeners on unexpected disconnect', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const onDisconnect = vi.fn();
      const unsubscribe = client.onDisconnect(onDisconnect);
      const pending = client.startSession({ windowId: 7 });
      const port = harness.ports[0]!;

      port.emitDisconnect();

      await expect(pending).rejects.toMatchObject({
        code: 'NO_RECEIVER',
        message: 'The connection to the PixelSync background service was interrupted.',
      });
      expect(onDisconnect).toHaveBeenCalledTimes(1);

      // A duplicate disconnect from the same, now inactive port is ignored.
      port.emitDisconnect();
      expect(onDisconnect).toHaveBeenCalledTimes(1);

      unsubscribe();
      client.ensureConnected();
      harness.ports[1]!.emitDisconnect();
      expect(onDisconnect).toHaveBeenCalledTimes(1);
    });

    it('rejects all in-flight requests when the port disconnects', async () => {
      const harness = createHarness();
      const client = harness.createClient();
      const first = client.startSession({ windowId: 7 });
      const second = client.renewSession({ sessionId: SESSION_ID });
      harness.ports[0]!.emitDisconnect();
      const results = await Promise.allSettled([first, second]);
      expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
    });
  });

  describe('events and signals', () => {
    const validSender = { id: 'runtime-id' } as chrome.runtime.MessageSender;

    it('dispatches validated session/reset events to listeners', () => {
      const harness = createHarness();
      const client = harness.createClient();
      const listener = vi.fn();
      const unsubscribe = client.onSessionReset(listener);

      client.ensureConnected();
      const port = harness.ports[0]!;
      expect(port.name).toBe(PANEL_PORT_NAME);

      // Malformed events are dropped.
      port.emitMessage({ kind: 'event', type: 'session/reset' });
      expect(listener).not.toHaveBeenCalled();

      const event = {
        protocolVersion: 1,
        kind: 'event',
        sessionId: SESSION_ID,
        seq: 1,
        type: 'session/reset',
        payload: { reason: 'tab-navigated' },
      };
      port.emitMessage(event);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith({ reason: 'tab-navigated' });

      unsubscribe();
      port.emitMessage({ ...event, seq: 2 });
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('dispatches action-invoked signals only from the extension runtime', () => {
      const harness = createHarness();
      const client = harness.createClient();
      const listener = vi.fn();
      const unsubscribe = client.onActionInvoked(listener);
      const signal = createActionInvokedSignal();

      harness.emitRuntimeMessage(signal, validSender);
      expect(listener).toHaveBeenCalledTimes(1);

      harness.emitRuntimeMessage(signal, { id: 'someone-else' });
      harness.emitRuntimeMessage(signal, {
        id: 'runtime-id',
        tab: { id: 1 } as chrome.tabs.Tab,
      });
      harness.emitRuntimeMessage({ kind: 'signal', type: 'panel/other' }, validSender);
      harness.emitRuntimeMessage(null, validSender);
      expect(listener).toHaveBeenCalledTimes(1);

      unsubscribe();
      harness.emitRuntimeMessage(signal, validSender);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('returns false from the runtime message listener so other listeners can respond', () => {
      const harness = createHarness();
      harness.createClient();
      const [listener] = harness.runtimeListeners;
      expect(listener?.(createActionInvokedSignal(), validSender)).toBe(false);
    });
  });
});
