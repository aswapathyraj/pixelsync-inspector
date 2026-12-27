import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentClient, ContentScriptInjector } from '@/background/content-client';
import {
  SessionManager,
  type ContentSenderLike,
  type RuntimePort,
  type SessionManagerDeps,
  type TabsLookup,
} from '@/background/session-manager';
import { createAppError } from '@/core/contracts/errors';
import { createRandomId } from '@/core/contracts/ids';
import {
  createSuccessResponse,
  type ContentCommandRequest,
  type HandshakeResponseData,
  type SessionResetEvent,
  type SessionStartResponseData,
} from '@/core/contracts/messages';
import {
  PANEL_PORT_NAME,
  SESSION_LEASE_TTL_MS,
  WATCHDOG_GRACE_MS,
} from '@/core/contracts/protocol';

const RUNTIME_ID = 'abcdefghijklmnopabcdefghijklmnop';
const INSTANCE_ID = 'inst_0123456789abcdef01234567';
const DOCUMENT_ID = 'doc_0123456789abcdef01234567';
const PAGE = {
  url: 'https://example.com/docs',
  origin: 'https://example.com',
  pathname: '/docs',
  title: 'Docs',
};
const PANEL_SENDER: chrome.runtime.MessageSender = {
  id: RUNTIME_ID,
  url: `chrome-extension://${RUNTIME_ID}/sidepanel.html`,
};

const PASSIVE_PORT = {
  onMessage: { addListener: () => undefined },
  onDisconnect: { addListener: () => undefined },
};

class FakePort implements RuntimePort {
  readonly posted: unknown[] = [];
  readonly postMessage = vi.fn((message: unknown) => {
    this.posted.push(message);
  });
  readonly disconnect = vi.fn();
  private readonly messageListeners: Array<(message: unknown) => void> = [];
  private readonly disconnectListeners: Array<() => void> = [];

  constructor(
    readonly name: string = PANEL_PORT_NAME,
    readonly sender: chrome.runtime.MessageSender | undefined = PANEL_SENDER,
  ) {}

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

  responses(): Array<Record<string, unknown>> {
    return this.posted.filter(
      (message): message is Record<string, unknown> =>
        typeof message === 'object' &&
        message !== null &&
        'kind' in message &&
        message.kind === 'response',
    );
  }

  resets(): SessionResetEvent[] {
    return this.posted.filter(
      (message): message is SessionResetEvent =>
        typeof message === 'object' &&
        message !== null &&
        'kind' in message &&
        message.kind === 'event',
    );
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

function startRequest(windowId = 7) {
  return {
    protocolVersion: 1,
    kind: 'request',
    requestId: createRandomId('req'),
    type: 'session/start',
    payload: { windowId },
  };
}

function heartbeatRequest(sessionId: string) {
  return {
    protocolVersion: 1,
    kind: 'request',
    requestId: createRandomId('req'),
    type: 'session/heartbeat',
    payload: { sessionId },
  };
}

function leaseReport(sessionId: string, instanceId = INSTANCE_ID, documentId = DOCUMENT_ID) {
  return {
    protocolVersion: 1,
    kind: 'request',
    requestId: createRandomId('req'),
    type: 'content/report-lease-expired',
    payload: { sessionId, instanceId, documentId },
  };
}

const CONTENT_SENDER: ContentSenderLike = {
  id: RUNTIME_ID,
  tab: { id: 101 },
  frameId: 0,
};

function activeTab(id = 101, url = 'https://example.com/docs', windowId = 7) {
  return { id, windowId, url } as chrome.tabs.Tab;
}

describe('SessionManager', () => {
  let port: FakePort;
  let tabs: {
    query: ReturnType<typeof vi.fn<TabsLookup['query']>>;
    get: ReturnType<typeof vi.fn<TabsLookup['get']>>;
  };
  let injector: { inject: ReturnType<typeof vi.fn<ContentScriptInjector['inject']>> };
  let contentClient: {
    handshake: ReturnType<typeof vi.fn<ContentClient['handshake']>>;
    activateSession: ReturnType<typeof vi.fn<ContentClient['activateSession']>>;
    renewLease: ReturnType<typeof vi.fn<ContentClient['renewLease']>>;
    release: ReturnType<typeof vi.fn<ContentClient['release']>>;
    startPicker: ReturnType<typeof vi.fn<ContentClient['startPicker']>>;
    stopPicker: ReturnType<typeof vi.fn<ContentClient['stopPicker']>>;
    stepPicker: ReturnType<typeof vi.fn<ContentClient['stepPicker']>>;
    confirmPicker: ReturnType<typeof vi.fn<ContentClient['confirmPicker']>>;
    inspectElement: ReturnType<typeof vi.fn<ContentClient['inspectElement']>>;
    clearSelection: ReturnType<typeof vi.fn<ContentClient['clearSelection']>>;
    getDesignInventory: ReturnType<typeof vi.fn<ContentClient['getDesignInventory']>>;
    getAssetInventory: ReturnType<typeof vi.fn<ContentClient['getAssetInventory']>>;
  };
  let manager: SessionManager;
  let registeredPorts: WeakSet<FakePort>;

  const handshakeData: HandshakeResponseData = {
    instanceId: INSTANCE_ID,
    documentId: DOCUMENT_ID,
    page: PAGE,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    registeredPorts = new WeakSet();
    port = new FakePort();
    tabs = {
      query: vi.fn<TabsLookup['query']>(async () => [activeTab()]),
      get: vi.fn<TabsLookup['get']>(async () => activeTab()),
    };
    injector = { inject: vi.fn<ContentScriptInjector['inject']>(async () => undefined) };
    contentClient = {
      handshake: vi.fn<ContentClient['handshake']>(async () => handshakeData),
      activateSession: vi.fn<ContentClient['activateSession']>(async () => ({
        active: true as const,
      })),
      renewLease: vi.fn<ContentClient['renewLease']>(async () => ({ renewed: true as const })),
      release: vi.fn<ContentClient['release']>(async () => ({ released: true as const })),
      startPicker: vi.fn<ContentClient['startPicker']>(async () => ({
        picking: true as const,
        candidate: null,
      })),
      stopPicker: vi.fn<ContentClient['stopPicker']>(async () => ({
        picking: false as const,
        candidate: null,
      })),
      stepPicker: vi.fn<ContentClient['stepPicker']>(async () => ({ candidate: null })),
      confirmPicker: vi.fn<ContentClient['confirmPicker']>(async () => {
        throw new Error('confirmPicker mock not configured');
      }),
      inspectElement: vi.fn<ContentClient['inspectElement']>(async () => {
        throw new Error('inspectElement mock not configured');
      }),
      clearSelection: vi.fn<ContentClient['clearSelection']>(async () => ({
        cleared: true as const,
      })),
      getDesignInventory: vi.fn<ContentClient['getDesignInventory']>(async () => ({
        inventory: {
          scannedElements: 0,
          truncated: false,
          colors: [],
          typography: [],
          spacing: [],
        },
      })),
      getAssetInventory: vi.fn<ContentClient['getAssetInventory']>(async () => ({
        inventory: {
          scannedElements: 0,
          truncated: false,
          assets: [],
        },
      })),
    };
    const deps: SessionManagerDeps = {
      runtimeId: RUNTIME_ID,
      tabs,
      injector,
      contentClient,
      leaseTtlMs: 6000,
      watchdogGraceMs: 2000,
    };
    manager = new SessionManager(deps);
  });

  afterEach(async () => {
    // Let queued start tasks finish before restoring real timers.
    await vi.advanceTimersByTimeAsync(0);
    vi.useRealTimers();
  });

  const settle = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(0);
  };

  async function startSession(targetPort: FakePort = port, windowId = 7) {
    if (!registeredPorts.has(targetPort)) {
      registeredPorts.add(targetPort);
      manager.handlePanelPort(targetPort);
    }
    const request = startRequest(windowId);
    targetPort.emitMessage(request);
    await settle();
    const response = targetPort.responses().find((entry) => entry.requestId === request.requestId);
    return { request, response };
  }

  function sessionData(response: Record<string, unknown> | undefined): SessionStartResponseData {
    expect(response).toMatchObject({ ok: true });
    return (response as { data: SessionStartResponseData }).data;
  }

  describe('panel port authentication', () => {
    it.each([
      ['wrong sender id', new FakePort(PANEL_PORT_NAME, { ...PANEL_SENDER, id: 'other' })],
      ['missing sender url', new FakePort(PANEL_PORT_NAME, { id: RUNTIME_ID })],
      [
        'non-extension url',
        new FakePort(PANEL_PORT_NAME, {
          ...PANEL_SENDER,
          url: 'https://evil.example/sidepanel.html',
        }),
      ],
      [
        'different extension',
        new FakePort(PANEL_PORT_NAME, {
          ...PANEL_SENDER,
          url: 'chrome-extension://zzzz/sidepanel.html',
        }),
      ],
      [
        'different page path',
        new FakePort(PANEL_PORT_NAME, {
          ...PANEL_SENDER,
          url: `chrome-extension://${RUNTIME_ID}/options.html`,
        }),
      ],
      ['malformed url', new FakePort(PANEL_PORT_NAME, { ...PANEL_SENDER, url: '::::' })],
      ['unknown port name', new FakePort('pixelsync/other')],
      ['fixture port name outside E2E', new FakePort(`${PANEL_PORT_NAME}#42`)],
      ['fixture port with invalid id', new FakePort(`${PANEL_PORT_NAME}#abc`)],
      [
        'missing sender',
        new FakePort(PANEL_PORT_NAME, null as unknown as chrome.runtime.MessageSender),
      ],
    ])('rejects and disconnects %s', (_label, invalidPort) => {
      manager.handlePanelPort(invalidPort);
      expect(invalidPort.disconnect).toHaveBeenCalledTimes(1);
    });

    it('tolerates invalid ports whose disconnect throws', () => {
      const invalidPort = new FakePort('wrong');
      invalidPort.disconnect.mockImplementation(() => {
        throw new Error('Already disconnected');
      });
      expect(() => {
        manager.handlePanelPort(invalidPort);
      }).not.toThrow();
    });

    it('accepts the authenticated side panel port', () => {
      manager.handlePanelPort(port);
      expect(port.disconnect).not.toHaveBeenCalled();
    });
  });

  describe('session/start', () => {
    it('injects, handshakes, activates a lease, and responds with the page identity', async () => {
      const { request, response } = await startSession();

      expect(tabs.query).toHaveBeenCalledWith({ active: true, windowId: 7 });
      expect(injector.inject).toHaveBeenCalledWith(101);
      expect(contentClient.handshake).toHaveBeenCalledWith(101);

      const sessionId = (response as { data: SessionStartResponseData }).data.sessionId;
      expect(sessionId).toMatch(/^sess_[0-9a-f]{24}$/);
      expect(contentClient.activateSession).toHaveBeenCalledWith(101, sessionId, 6000);
      expect(response).toEqual({
        protocolVersion: 1,
        kind: 'response',
        requestId: request.requestId,
        ok: true,
        data: { sessionId, page: PAGE },
      });
    });

    it('ignores malformed panel requests without a valid request id', async () => {
      manager.handlePanelPort(port);
      port.emitMessage({ nope: true });
      port.emitMessage({ requestId: 'not-a-request-id' });
      port.emitMessage(null);
      await settle();
      expect(port.posted).toEqual([]);
    });

    it('answers malformed panel requests that carry a valid request id', async () => {
      manager.handlePanelPort(port);
      const requestId = createRandomId('req');
      port.emitMessage({
        protocolVersion: 1,
        kind: 'request',
        requestId,
        type: 'session/start',
        payload: { windowId: 0 },
      });
      await settle();
      expect(port.posted).toEqual([
        {
          protocolVersion: 1,
          kind: 'response',
          requestId,
          ok: false,
          error: {
            code: 'INVALID_MESSAGE',
            message: 'The panel sent an invalid request.',
            recoverable: false,
          },
        },
      ]);
    });

    it('rejects unsupported pages before injecting', async () => {
      tabs.query.mockResolvedValueOnce([activeTab(101, 'chrome://extensions')]);
      const { response } = await startSession();
      expect(response).toMatchObject({ ok: false, error: { code: 'UNSUPPORTED_PAGE' } });
      expect(injector.inject).not.toHaveBeenCalled();
    });

    it('allows tabs whose URL is unknown and lets the content handshake decide', async () => {
      tabs.query.mockResolvedValueOnce([{ id: 101, windowId: 7 } as chrome.tabs.Tab]);
      const { response } = await startSession();
      expect(response).toMatchObject({ ok: true });
      expect(contentClient.handshake).toHaveBeenCalledWith(101);
    });

    it('reports when no active tab exists', async () => {
      tabs.query.mockResolvedValueOnce([]);
      const { response } = await startSession();
      expect(response).toMatchObject({
        ok: false,
        error: { code: 'NO_RECEIVER', message: 'No active tab was found in this window.' },
      });
    });

    it('reports when the active tab has no id', async () => {
      tabs.query.mockResolvedValueOnce([
        { windowId: 7, url: 'https://example.com/' } as chrome.tabs.Tab,
      ]);
      const { response } = await startSession();
      expect(response).toMatchObject({ ok: false, error: { code: 'NO_RECEIVER' } });
    });

    it('classifies tab lookup failures', async () => {
      tabs.query.mockRejectedValueOnce(new Error('No tab with id: 99'));
      const { response } = await startSession();
      expect(response).toMatchObject({
        ok: false,
        error: { code: 'NO_RECEIVER', message: 'The active tab is no longer available.' },
      });

      tabs.query.mockRejectedValueOnce(new Error('Tabs API exploded'));
      const second = await startSession();
      expect(second.response).toMatchObject({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'The active tab could not be inspected.' },
      });
    });

    it('classifies injection failures, including permission and unsupported pages', async () => {
      injector.inject.mockRejectedValueOnce(
        new Error('Cannot access contents of the page; missing host permission'),
      );
      const permission = await startSession();
      expect(permission.response).toMatchObject({
        ok: false,
        error: { code: 'PERMISSION_REQUIRED' },
      });

      tabs.query.mockResolvedValueOnce([activeTab(101, 'chrome://settings')]);
      const unsupported = await startSession();
      expect(unsupported.response).toMatchObject({
        ok: false,
        error: { code: 'UNSUPPORTED_PAGE' },
      });

      injector.inject.mockRejectedValueOnce(new Error('Unknown internal failure'));
      const internal = await startSession();
      expect(internal.response).toMatchObject({
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Could not inject the PixelSync inspector into this page.',
        },
      });
    });

    it('surfaces AppErrors from the injector unchanged', async () => {
      injector.inject.mockRejectedValueOnce(createAppError('CANCELLED', 'Cancelled by user'));
      const { response } = await startSession();
      expect(response).toMatchObject({ ok: false, error: { code: 'CANCELLED' } });
    });

    it('propagates handshake and activation failures without arming a session', async () => {
      contentClient.handshake.mockRejectedValueOnce(new Error('The page is not responding'));
      const handshakeFailure = await startSession();
      expect(handshakeFailure.response).toMatchObject({
        ok: false,
        error: { code: 'NO_RECEIVER' },
      });
      expect(contentClient.activateSession).not.toHaveBeenCalled();

      contentClient.handshake.mockRejectedValueOnce(
        createAppError('UNSUPPORTED_PAGE', 'Not supported'),
      );
      const handshakeAppError = await startSession();
      expect(handshakeAppError.response).toMatchObject({
        ok: false,
        error: { code: 'UNSUPPORTED_PAGE' },
      });

      contentClient.handshake.mockRejectedValueOnce('raw failure');
      const handshakeRaw = await startSession();
      expect(handshakeRaw.response).toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } });

      contentClient.activateSession.mockRejectedValueOnce(
        new Error('Receiving end does not exist'),
      );
      const activateFailure = await startSession();
      expect(activateFailure.response).toMatchObject({ ok: false, error: { code: 'NO_RECEIVER' } });

      contentClient.handshake.mockResolvedValueOnce(handshakeData);
      contentClient.activateSession.mockRejectedValueOnce('raw failure');
      const activateRaw = await startSession();
      expect(activateRaw.response).toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } });

      contentClient.activateSession.mockRejectedValueOnce(createAppError('TIMEOUT', 'Slow'));
      const activateAppError = await startSession();
      expect(activateAppError.response).toMatchObject({ ok: false, error: { code: 'TIMEOUT' } });
    });

    it('retires the previous session when the same panel starts a new session', async () => {
      const first = await startSession();
      const firstSessionId = sessionData(first.response).sessionId;

      const second = await startSession();
      const secondSessionId = sessionData(second.response).sessionId;

      expect(secondSessionId).not.toBe(firstSessionId);
      expect(contentClient.release).toHaveBeenCalledWith(101, firstSessionId);
      expect(contentClient.release).toHaveBeenCalledTimes(1);
      // Same connection replacement is silent.
      expect(port.resets()).toEqual([]);
    });

    it('notifies another panel connected to the same tab with session-replaced', async () => {
      const firstPanel = new FakePort();
      const first = await startSession(firstPanel);
      const firstSessionId = sessionData(first.response).sessionId;

      const secondPanel = new FakePort();
      const second = await startSession(secondPanel);
      expect(sessionData(second.response).sessionId).not.toBe(firstSessionId);

      expect(firstPanel.resets()).toEqual([
        {
          protocolVersion: 1,
          kind: 'event',
          sessionId: firstSessionId,
          seq: 1,
          type: 'session/reset',
          payload: { reason: 'session-replaced' },
        },
      ]);
      expect(contentClient.release).toHaveBeenCalledWith(101, firstSessionId);

      // The first panel's heartbeats are now stale.
      const stale = heartbeatRequest(firstSessionId);
      firstPanel.emitMessage(stale);
      await settle();
      expect(
        firstPanel.responses().find((entry) => entry.requestId === stale.requestId),
      ).toMatchObject({ ok: false, error: { code: 'STALE_SESSION' } });
    });

    it('rejects a superseded start attempt with CANCELLED and keeps the newer session', async () => {
      manager.handlePanelPort(port);
      const firstInjection = deferred<void>();
      injector.inject.mockImplementationOnce(() => firstInjection.promise);

      const firstRequest = startRequest();
      const secondRequest = startRequest();
      port.emitMessage(firstRequest);
      await settle();
      // The first task is queued behind the injector; the second start supersedes it.
      port.emitMessage(secondRequest);
      await settle();

      firstInjection.resolve();
      await settle();

      const firstResponse = port
        .responses()
        .find((entry) => entry.requestId === firstRequest.requestId);
      const secondResponse = port
        .responses()
        .find((entry) => entry.requestId === secondRequest.requestId);
      expect(firstResponse).toMatchObject({ ok: false, error: { code: 'CANCELLED' } });
      expect(secondResponse).toMatchObject({ ok: true });
      expect(injector.inject).toHaveBeenCalledTimes(2);
      expect(contentClient.release).toHaveBeenCalledTimes(0);
    });

    it('cancels the start without a response when the port disconnects mid-flight', async () => {
      manager.handlePanelPort(port);
      const injection = deferred<void>();
      injector.inject.mockImplementationOnce(() => injection.promise);

      port.emitMessage(startRequest());
      await settle();
      port.emitDisconnect();
      injection.resolve();
      await settle();

      expect(contentClient.handshake).not.toHaveBeenCalled();
      expect(port.responses()).toEqual([]);
    });

    it('releases the freshly activated lease if the port disconnects during activation', async () => {
      manager.handlePanelPort(port);
      let activationSessionId = '';
      let targetPort: FakePort = port;
      contentClient.activateSession.mockImplementationOnce(async (_tabId, sessionId) => {
        activationSessionId = sessionId;
        targetPort.emitDisconnect();
        return { active: true as const };
      });

      port.emitMessage(startRequest());
      await settle();
      targetPort = port;

      expect(activationSessionId).toMatch(/^sess_/);
      expect(contentClient.release).toHaveBeenCalledWith(101, activationSessionId);
      expect(port.responses()).toEqual([]);
    });

    it('releases the activated lease if the start was superseded during activation', async () => {
      manager.handlePanelPort(port);
      const activation = deferred<{ active: true }>();
      contentClient.activateSession.mockImplementationOnce(() => activation.promise);

      const firstRequest = startRequest();
      const secondRequest = startRequest();
      port.emitMessage(firstRequest);
      await settle();
      // Wait until activation is in flight, then supersede.
      await vi.waitFor(() => {
        expect(contentClient.activateSession).toHaveBeenCalledTimes(1);
      });
      port.emitMessage(secondRequest);
      activation.resolve({ active: true });
      await settle();

      const firstResponse = port
        .responses()
        .find((entry) => entry.requestId === firstRequest.requestId);
      const secondResponse = port
        .responses()
        .find((entry) => entry.requestId === secondRequest.requestId);
      expect(firstResponse).toMatchObject({ ok: false, error: { code: 'CANCELLED' } });
      expect(secondResponse).toMatchObject({ ok: true });
      // One release for the cancelled activation's session.
      expect(contentClient.release).toHaveBeenCalledWith(
        101,
        contentClient.activateSession.mock.calls[0]?.[1],
      );
    });

    it('serializes concurrent starts from two panels so the later one wins the tab', async () => {
      const panelA = new FakePort();
      const panelB = new FakePort();
      manager.handlePanelPort(panelA);
      manager.handlePanelPort(panelB);

      const requestA = startRequest(7);
      const requestB = startRequest(7);
      panelA.emitMessage(requestA);
      panelB.emitMessage(requestB);
      await settle();

      const responseA = panelA.responses().find((entry) => entry.requestId === requestA.requestId);
      const responseB = panelB.responses().find((entry) => entry.requestId === requestB.requestId);
      expect(responseA).toMatchObject({ ok: true });
      expect(responseB).toMatchObject({ ok: true });
      expect(panelA.resets()).toHaveLength(1);
      expect(panelA.resets()[0]?.payload.reason).toBe('session-replaced');
      expect(sessionData(responseA).sessionId).not.toBe(sessionData(responseB).sessionId);
    });
  });

  describe('session/heartbeat and watchdog', () => {
    it('renews the content lease and replies renewed', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      const request = heartbeatRequest(sessionId);
      port.emitMessage(request);
      await settle();

      expect(contentClient.renewLease).toHaveBeenCalledWith(101, sessionId, 6000);
      expect(port.responses().find((entry) => entry.requestId === request.requestId)).toEqual({
        protocolVersion: 1,
        kind: 'response',
        requestId: request.requestId,
        ok: true,
        data: { renewed: true },
      });
    });

    it('rejects heartbeats for unknown sessions', async () => {
      manager.handlePanelPort(port);
      const request = heartbeatRequest(createRandomId('sess'));
      port.emitMessage(request);
      await settle();
      expect(port.responses().find((entry) => entry.requestId === request.requestId)).toMatchObject(
        {
          ok: false,
          error: { code: 'STALE_SESSION' },
        },
      );
    });

    it('treats a failed renewal as content-unavailable and resets the session', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      contentClient.renewLease.mockRejectedValueOnce(new Error('Receiving end does not exist'));

      const request = heartbeatRequest(sessionId);
      port.emitMessage(request);
      await settle();

      expect(port.responses().find((entry) => entry.requestId === request.requestId)).toMatchObject(
        {
          ok: false,
          error: { code: 'STALE_SESSION' },
        },
      );
      expect(port.resets()).toEqual([
        {
          protocolVersion: 1,
          kind: 'event',
          sessionId,
          seq: 1,
          type: 'session/reset',
          payload: { reason: 'content-unavailable' },
        },
      ]);
      // The content lease already expired or is unreachable; no release is attempted.
      expect(contentClient.release).not.toHaveBeenCalled();
    });

    it('does not emit a duplicate reset when renewal fails after retirement', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      const renewal = deferred<{ renewed: true }>();
      contentClient.renewLease.mockImplementationOnce(() => renewal.promise);

      const request = heartbeatRequest(sessionId);
      port.emitMessage(request);
      await settle();
      // Retire via navigation while renewal is in flight.
      manager.handleTabUpdated(101, { status: 'loading' });
      await settle();

      renewal.reject(new Error('late failure'));
      await settle();

      expect(
        port.resets().filter((event) => event.payload.reason === 'content-unavailable'),
      ).toEqual([]);
      expect(port.resets().map((event) => event.payload.reason)).toEqual(['tab-navigated']);
      expect(port.responses().find((entry) => entry.requestId === request.requestId)).toMatchObject(
        {
          ok: false,
          error: { code: 'STALE_SESSION' },
        },
      );
    });

    it('reports a stale session if the session was retired while the renewal succeeded', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      const renewal = deferred<{ renewed: true }>();
      contentClient.renewLease.mockImplementationOnce(() => renewal.promise);

      const request = heartbeatRequest(sessionId);
      port.emitMessage(request);
      await settle();
      manager.handleTabRemoved(101);
      await settle();

      renewal.resolve({ renewed: true });
      await settle();

      expect(port.responses().find((entry) => entry.requestId === request.requestId)).toMatchObject(
        {
          ok: false,
          error: { code: 'STALE_SESSION' },
        },
      );
    });

    it('ends the session with lease-expired when the watchdog fires', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;

      await vi.advanceTimersByTimeAsync(SESSION_LEASE_TTL_MS + WATCHDOG_GRACE_MS - 1);
      expect(port.resets()).toEqual([]);

      await vi.advanceTimersByTimeAsync(1);
      expect(port.resets()).toEqual([
        {
          protocolVersion: 1,
          kind: 'event',
          sessionId,
          seq: 1,
          type: 'session/reset',
          payload: { reason: 'lease-expired' },
        },
      ]);
      expect(contentClient.release).toHaveBeenCalledWith(101, sessionId);
    });

    it('re-arms the watchdog on every successful heartbeat', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;

      await vi.advanceTimersByTimeAsync(5000);
      port.emitMessage(heartbeatRequest(sessionId));
      await settle();

      // Original deadline (8000ms) passes without a reset because the watchdog moved.
      await vi.advanceTimersByTimeAsync(3000);
      expect(port.resets()).toEqual([]);

      await vi.advanceTimersByTimeAsync(5000);
      expect(port.resets()).toHaveLength(1);
      expect(port.resets()[0]?.payload.reason).toBe('lease-expired');
    });

    it('ignores a stale watchdog callback', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      await vi.advanceTimersByTimeAsync(1000);
      manager.handleTabRemoved(101);
      await settle();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(port.resets().map((event) => event.payload.reason)).toEqual(['tab-closed']);
      expect(sessionId).toMatch(/^sess_/);
    });

    it('tolerates release failures during retirement', async () => {
      await startSession();
      contentClient.release.mockRejectedValueOnce(new Error('Tab gone'));
      manager.handleTabRemoved(101);
      await settle();
      expect(port.resets()).toHaveLength(1);
    });
  });

  describe('browser lifecycle hooks', () => {
    it('resets on tab activation in the same window for a different tab', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;

      manager.handleTabActivated({ tabId: 101, windowId: 7 });
      manager.handleTabActivated({ tabId: 202, windowId: 8 });
      await settle();
      expect(port.resets()).toEqual([]);

      manager.handleTabActivated({ tabId: 202, windowId: 7 });
      await settle();
      expect(port.resets()).toEqual([
        {
          protocolVersion: 1,
          kind: 'event',
          sessionId,
          seq: 1,
          type: 'session/reset',
          payload: { reason: 'tab-activated' },
        },
      ]);
      expect(contentClient.release).toHaveBeenCalledWith(101, sessionId);
    });

    it('resets on navigation (loading status or URL change) only', async () => {
      await startSession();
      manager.handleTabUpdated(999, { status: 'loading' });
      manager.handleTabUpdated(101, { status: 'complete' });
      manager.handleTabUpdated(101, { title: 'Changed' } as { status?: string });
      await settle();
      expect(port.resets()).toEqual([]);

      manager.handleTabUpdated(101, { url: 'https://example.com/next' });
      await settle();
      expect(port.resets().map((event) => event.payload.reason)).toEqual(['tab-navigated']);
    });

    it('resets on loading status updates', async () => {
      await startSession();
      manager.handleTabUpdated(101, { status: 'loading' });
      await settle();
      expect(port.resets().map((event) => event.payload.reason)).toEqual(['tab-navigated']);
    });

    it('resets on tab removal without trying to release content', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      manager.handleTabRemoved(999);
      manager.handleTabRemoved(101);
      await settle();
      expect(port.resets()).toEqual([
        {
          protocolVersion: 1,
          kind: 'event',
          sessionId,
          seq: 1,
          type: 'session/reset',
          payload: { reason: 'tab-closed' },
        },
      ]);
      expect(contentClient.release).not.toHaveBeenCalled();
    });

    it('increments the event sequence per connection across multiple resets', async () => {
      const panelA = new FakePort();
      await startSession(panelA);
      manager.handleTabUpdated(101, { url: 'https://example.com/next' });
      await settle();

      // A new session on the same connection uses the next sequence number.
      await startSession(panelA);
      manager.handleTabRemoved(101);
      await settle();
      expect(panelA.resets().map((event) => event.seq)).toEqual([1, 2]);
    });
  });

  describe('panel disconnect', () => {
    it('retires the session silently and releases the content lease', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;

      port.emitDisconnect();
      port.emitDisconnect();
      await settle();

      expect(contentClient.release).toHaveBeenCalledWith(101, sessionId);
      expect(contentClient.release).toHaveBeenCalledTimes(1);
      expect(port.resets()).toEqual([]);
    });

    it('ignores messages and disconnects from a port that closed before starting', async () => {
      manager.handlePanelPort(port);
      port.emitDisconnect();
      port.emitMessage(startRequest());
      await settle();
      expect(port.posted).toEqual([]);
      expect(tabs.query).not.toHaveBeenCalled();
    });

    it('drops a session whose connection lost its session mapping', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      // A new session started by the same panel replaces the record on the tab.
      const replacement = await startSession();
      expect(sessionData(replacement.response).sessionId).not.toBe(sessionId);
      // Disconnecting now only tears down the current session.
      port.emitDisconnect();
      await settle();
      expect(contentClient.release).toHaveBeenLastCalledWith(
        101,
        sessionData(replacement.response).sessionId,
      );
    });

    it('treats a throwing postMessage as a disconnect', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      port.postMessage.mockImplementationOnce(() => {
        throw new Error('Port closed');
      });
      manager.handleTabUpdated(101, { status: 'loading' });
      await settle();
      expect(contentClient.release).toHaveBeenCalledTimes(1);
      expect(contentClient.release).toHaveBeenCalledWith(101, sessionId);
    });

    it('drops queued start responses when the port is no longer registered', async () => {
      manager.handlePanelPort(port);
      const injection = deferred<void>();
      injector.inject.mockImplementationOnce(() => injection.promise);
      const request = startRequest();
      port.emitMessage(request);
      await settle();
      port.emitDisconnect();
      injection.resolve();
      await settle();
      expect(port.responses()).toEqual([]);
    });
  });

  describe('handleRuntimeMessage (lease expiry reports)', () => {
    it('ignores unrelated messages', () => {
      expect(manager.handleRuntimeMessage({ type: 'other' }, CONTENT_SENDER)).toBeNull();
      expect(manager.handleRuntimeMessage(null, CONTENT_SENDER)).toBeNull();
      expect(
        manager.handleRuntimeMessage('content/report-lease-expired', CONTENT_SENDER),
      ).toBeNull();
    });

    it('ignores lease reports without a valid request id', () => {
      expect(
        manager.handleRuntimeMessage(
          { type: 'content/report-lease-expired', requestId: 'bad' },
          CONTENT_SENDER,
        ),
      ).toBeNull();
      expect(
        manager.handleRuntimeMessage({ type: 'content/report-lease-expired' }, CONTENT_SENDER),
      ).toBeNull();
    });

    it.each([
      ['wrong extension id', { ...CONTENT_SENDER, id: 'other' }],
      ['missing sender tab', { id: RUNTIME_ID, frameId: 0 }],
      ['non-main frame', { ...CONTENT_SENDER, frameId: 2 }],
      ['missing frame id', { id: RUNTIME_ID, tab: { id: 101 } }],
    ])('rejects unauthorized lease report senders: %s', (_label, sender) => {
      const report = leaseReport(createRandomId('sess'));
      expect(manager.handleRuntimeMessage(report, sender)).toEqual({
        protocolVersion: 1,
        kind: 'response',
        requestId: report.requestId,
        ok: false,
        error: {
          code: 'PERMISSION_REQUIRED',
          message: 'The report sender is not allowed.',
          recoverable: false,
        },
      });
    });

    it('rejects malformed lease reports from valid senders', () => {
      const report = { ...leaseReport(createRandomId('sess')), payload: { sessionId: 'bad' } };
      expect(manager.handleRuntimeMessage(report, CONTENT_SENDER)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_MESSAGE', message: 'The lease report is malformed.' },
      });
    });

    it('acknowledges reports for unknown sessions idempotently', () => {
      const report = leaseReport(createRandomId('sess'));
      expect(manager.handleRuntimeMessage(report, CONTENT_SENDER)).toEqual(
        createSuccessResponse(report.requestId, { acknowledged: true }),
      );
    });

    it('rejects reports from a different tab than the session', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      const report = leaseReport(sessionId);
      expect(
        manager.handleRuntimeMessage(report, { ...CONTENT_SENDER, tab: { id: 202 } }),
      ).toMatchObject({
        ok: false,
        error: {
          code: 'PERMISSION_REQUIRED',
          message: 'The lease report did not match the inspected tab.',
        },
      });
    });

    it('rejects reports whose instance or document does not match the session', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;

      const wrongInstance = leaseReport(sessionId, createRandomId('inst'), DOCUMENT_ID);
      expect(manager.handleRuntimeMessage(wrongInstance, CONTENT_SENDER)).toMatchObject({
        ok: false,
        error: { code: 'STALE_SESSION' },
      });

      const wrongDocument = leaseReport(sessionId, INSTANCE_ID, createRandomId('doc'));
      expect(manager.handleRuntimeMessage(wrongDocument, CONTENT_SENDER)).toMatchObject({
        ok: false,
        error: { code: 'STALE_SESSION' },
      });
      expect(port.resets()).toEqual([]);
    });

    it('retires the session on a valid lease expiry report without releasing content again', async () => {
      const { response } = await startSession();
      const sessionId = sessionData(response).sessionId;
      const report = leaseReport(sessionId);

      expect(manager.handleRuntimeMessage(report, CONTENT_SENDER)).toEqual(
        createSuccessResponse(report.requestId, { acknowledged: true }),
      );
      await settle();

      expect(port.resets()).toEqual([
        {
          protocolVersion: 1,
          kind: 'event',
          sessionId,
          seq: 1,
          type: 'session/reset',
          payload: { reason: 'lease-expired' },
        },
      ]);
      expect(contentClient.release).not.toHaveBeenCalled();

      // A duplicate report is acknowledged without a second reset.
      const duplicate = leaseReport(sessionId);
      expect(manager.handleRuntimeMessage(duplicate, CONTENT_SENDER)).toEqual(
        createSuccessResponse(duplicate.requestId, { acknowledged: true }),
      );
      await settle();
      expect(port.resets()).toHaveLength(1);
    });
  });

  describe('runtime port contract', () => {
    it('does not throw when a panel sends a content-command shaped message', async () => {
      manager.handlePanelPort(port);
      const command: ContentCommandRequest = {
        protocolVersion: 1,
        kind: 'request',
        requestId: createRandomId('req'),
        type: 'content/handshake',
        payload: {},
      };
      port.emitMessage(command);
      await settle();
      expect(port.responses()).toHaveLength(1);
      expect(port.responses()[0]).toMatchObject({ ok: false, error: { code: 'INVALID_MESSAGE' } });
    });

    it('uses passive listener objects compatible with chrome.runtime.Port', () => {
      // Compile-time smoke check that RuntimePort's listener shape matches a real port.
      const fakeChromePort = {
        name: PANEL_PORT_NAME,
        sender: PANEL_SENDER,
        postMessage: () => undefined,
        disconnect: () => undefined,
        onMessage: { addListener: () => undefined },
        onDisconnect: { addListener: () => undefined },
      } satisfies RuntimePort;
      expect(fakeChromePort).toBeDefined();
      expect(PASSIVE_PORT).toBeDefined();
    });
  });
});
