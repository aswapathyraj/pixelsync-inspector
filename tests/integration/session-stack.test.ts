import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChromeContentClient } from '@/background/content-client';
import { SessionManager } from '@/background/session-manager';
import { SessionLease } from '@/content/session-lease';
import { createAppError } from '@/core/contracts/errors';
import { createRandomId } from '@/core/contracts/ids';
import {
  createActionInvokedSignal,
  createErrorResponse,
  createSuccessResponse,
  parseContentCommandRequest,
  type ContentLeaseExpiredRequest,
} from '@/core/contracts/messages';
import { HEARTBEAT_INTERVAL_MS } from '@/core/contracts/protocol';
import { toPageIdentity } from '@/core/domain/elements/page-identity';
import { InspectionSessionService } from '@/core/application/session/inspection-session-service';
import { ChromePanelSessionClient } from '@/infrastructure/messaging/panel-session-client';

const RUNTIME_ID = 'ponmlkjihgfedcbaponmlkjihgfedcba';
const TAB_ID = 101;
const WINDOW_ID = 7;
const PANEL_SENDER = {
  id: RUNTIME_ID,
  url: `chrome-extension://${RUNTIME_ID}/sidepanel.html`,
};

interface PortSide {
  name: string;
  sender?: chrome.runtime.MessageSender;
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

interface Channel {
  readonly panel: PortSide;
  readonly background: PortSide;
}

/** In-memory pair of linked runtime ports with Chrome-like async message delivery. */
function createChannel(name: string): Channel {
  const panelMessageListeners: Array<(message: unknown) => void> = [];
  const panelDisconnectListeners: Array<() => void> = [];
  const backgroundMessageListeners: Array<(message: unknown) => void> = [];
  const backgroundDisconnectListeners: Array<() => void> = [];
  let closed = false;

  const panel: PortSide = {
    name,
    postMessage(message) {
      if (closed) {
        throw new Error('Attempting to use a disconnected port object');
      }
      queueMicrotask(() => {
        if (!closed) {
          for (const listener of [...backgroundMessageListeners]) {
            listener(message);
          }
        }
      });
    },
    disconnect() {
      if (closed) {
        return;
      }
      closed = true;
      for (const listener of [...backgroundDisconnectListeners]) {
        listener();
      }
    },
    onMessage: {
      addListener: (listener) => {
        panelMessageListeners.push(listener);
      },
    },
    onDisconnect: {
      addListener: (listener) => {
        panelDisconnectListeners.push(listener);
      },
    },
  };

  const background: PortSide = {
    name,
    sender: PANEL_SENDER,
    postMessage(message) {
      if (closed) {
        throw new Error('Attempting to use a disconnected port object');
      }
      queueMicrotask(() => {
        if (!closed) {
          for (const listener of [...panelMessageListeners]) {
            listener(message);
          }
        }
      });
    },
    disconnect() {
      if (closed) {
        return;
      }
      closed = true;
      for (const listener of [...panelDisconnectListeners]) {
        listener();
      }
    },
    onMessage: {
      addListener: (listener) => {
        backgroundMessageListeners.push(listener);
      },
    },
    onDisconnect: {
      addListener: (listener) => {
        backgroundDisconnectListeners.push(listener);
      },
    },
  };

  return { panel, background };
}

interface FakeDocument {
  href: string;
  title: string;
}

/**
 * Integration harness that wires the real side-panel stack:
 * InspectionSessionService → ChromePanelSessionClient → linked ports → SessionManager →
 * ChromeContentClient → in-memory content runtime (with the real SessionLease).
 */
function createStack() {
  const doc: FakeDocument = { href: 'https://example.com/docs?token=secret#hash', title: 'Docs' };
  const content = {
    instanceId: createRandomId('inst'),
    documentId: createRandomId('doc'),
    canInject: true,
    failRenewals: false,
    failHandshake: false,
    commands: [] as string[],
    staleLeaseActive: false,
  };

  const runtimeMessageListeners: Array<
    (message: unknown, sender: chrome.runtime.MessageSender) => boolean | void
  > = [];
  const channels: Channel[] = [];
  const renewLease = vi.fn();

  const lease = new SessionLease((sessionId) => {
    const report: ContentLeaseExpiredRequest = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/report-lease-expired',
      payload: { sessionId, instanceId: content.instanceId, documentId: content.documentId },
    };
    manager.handleRuntimeMessage(report, {
      id: RUNTIME_ID,
      tab: { id: TAB_ID },
      frameId: 0,
    });
  });

  const tabs = {
    query: vi.fn(async (_queryInfo: chrome.tabs.QueryInfo): Promise<chrome.tabs.Tab[]> => [
      { id: TAB_ID, windowId: WINDOW_ID, url: doc.href } as chrome.tabs.Tab,
    ]),
    get: vi.fn(
      async (_tabId: number): Promise<chrome.tabs.Tab> =>
        ({ id: TAB_ID, windowId: WINDOW_ID, url: doc.href }) as chrome.tabs.Tab,
    ),
    sendMessage: vi.fn(async (_tabId: number, raw: unknown) => {
      const command = parseContentCommandRequest(raw);
      if (command === null) {
        throw new Error('The integration content runtime received an invalid command.');
      }
      content.commands.push(command.type);
      switch (command.type) {
        case 'content/handshake': {
          if (content.failHandshake) {
            throw new Error('Could not establish connection. Receiving end does not exist.');
          }
          const page = toPageIdentity(doc.href, doc.title);
          if (page === null) {
            return createErrorResponse(
              command.requestId,
              createAppError('UNSUPPORTED_PAGE', 'Unsupported page'),
            );
          }
          return createSuccessResponse(command.requestId, {
            instanceId: content.instanceId,
            documentId: content.documentId,
            page,
          });
        }
        case 'content/activate-session': {
          lease.activate(command.payload.sessionId, command.payload.leaseTtlMs);
          return createSuccessResponse(command.requestId, { active: true });
        }
        case 'content/renew-lease': {
          renewLease(command.payload.sessionId);
          if (
            content.failRenewals ||
            !lease.renew(command.payload.sessionId, command.payload.leaseTtlMs)
          ) {
            return createErrorResponse(
              command.requestId,
              createAppError('STALE_SESSION', 'The inspection lease is no longer active.'),
            );
          }
          return createSuccessResponse(command.requestId, { renewed: true });
        }
        case 'content/release': {
          lease.release(command.payload.sessionId);
          return createSuccessResponse(command.requestId, { released: true });
        }
      }
    }),
  };

  const injector = {
    inject: vi.fn(async (_tabId: number): Promise<void> => {
      if (!content.canInject) {
        throw new Error(
          'Cannot access contents of the page. Extension manifest must request permission to access the respective host.',
        );
      }
    }),
  };

  const contentClient = new ChromeContentClient({
    tabs: tabs as unknown as Pick<typeof chrome.tabs, 'sendMessage'>,
  });

  const manager = new SessionManager({
    runtimeId: RUNTIME_ID,
    tabs,
    injector,
    contentClient,
  });

  const runtime = {
    id: RUNTIME_ID,
    connect: vi.fn((info: { name?: string }) => {
      const channel = createChannel(info.name ?? '');
      channels.push(channel);
      manager.handlePanelPort(channel.background);
      return channel.panel as unknown as chrome.runtime.Port;
    }),
    onMessage: {
      addListener: (
        listener: (message: unknown, sender: chrome.runtime.MessageSender) => boolean | void,
      ) => {
        runtimeMessageListeners.push(listener);
      },
    },
  } as unknown as typeof chrome.runtime;

  const windows = {
    getCurrent: vi.fn(async () => ({ id: WINDOW_ID })),
  } as unknown as typeof chrome.windows;

  const createPanel = () => {
    const client = new ChromePanelSessionClient({ runtime, windows });
    const service = new InspectionSessionService(client);
    return { client, service };
  };

  const emitActionSignal = () => {
    for (const listener of [...runtimeMessageListeners]) {
      listener(createActionInvokedSignal(), { id: RUNTIME_ID });
    }
  };

  const flush = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(0);
  };

  const simulateBackgroundRestart = (): void => {
    for (const channel of [...channels]) {
      channel.background.disconnect();
    }
  };

  return {
    manager,
    content,
    doc,
    tabs,
    injector,
    channels,
    lease,
    renewLease,
    createPanel,
    emitActionSignal,
    flush,
    simulateBackgroundRestart,
  };
}

describe('side panel ↔ background ↔ content integration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('completes the full connect handshake through real messaging adapters', async () => {
    const stack = createStack();
    const { service } = stack.createPanel();

    const attempt = service.connect();
    await stack.flush();
    await attempt;

    expect(service.getState()).toEqual({
      phase: 'connected',
      sessionId: expect.stringMatching(/^sess_[0-9a-f]{24}$/),
      page: {
        url: 'https://example.com/docs',
        origin: 'https://example.com',
        pathname: '/docs',
        title: 'Docs',
      },
      error: null,
      resetReason: null,
    });
    expect(stack.content.commands).toEqual(['content/handshake', 'content/activate-session']);
    expect(stack.tabs.query).toHaveBeenCalledWith({ active: true, windowId: WINDOW_ID });
    expect(stack.injector.inject).toHaveBeenCalledWith(TAB_ID);
    expect(stack.lease.activeSessionId).toBe(service.getState().sessionId);
    expect(stack.channels[0]?.panel.name).toBe('pixelsync/panel');
  });

  it('renews the content lease on heartbeats without dropping the session', async () => {
    const stack = createStack();
    const { service } = stack.createPanel();
    const attempt = service.connect();
    await stack.flush();
    await attempt;
    const sessionId = service.getState().sessionId;

    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 3);

    expect(stack.renewLease).toHaveBeenCalledTimes(3);
    expect(stack.renewLease).toHaveBeenLastCalledWith(sessionId);
    expect(stack.lease.isActive(sessionId!)).toBe(true);
    expect(service.getState().phase).toBe('connected');
    expect(stack.lease.activeSessionId).toBe(sessionId);
  });

  it('resets the panel when the content runtime stops renewing leases', async () => {
    const stack = createStack();
    const { service } = stack.createPanel();
    const attempt = service.connect();
    await stack.flush();
    await attempt;
    const oldSessionId = service.getState().sessionId!;

    stack.content.failRenewals = true;
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
    await stack.flush();

    expect(service.getState()).toMatchObject({
      phase: 'permission-required',
      sessionId: null,
      page: null,
      error: null,
      resetReason: 'content-unavailable',
    });

    // The abandoned content lease eventually expires; its late report is acknowledged and ignored.
    stack.content.failRenewals = false;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(service.getState().resetReason).toBe('content-unavailable');
    expect(stack.lease.isActive(oldSessionId)).toBe(false);
  });

  it('resets on navigation and lets the panel reconnect to the new document', async () => {
    const stack = createStack();
    const { service } = stack.createPanel();
    const attempt = service.connect();
    await stack.flush();
    await attempt;
    const firstSessionId = service.getState().sessionId!;

    stack.doc.href = 'https://example.com/second?token=secret';
    stack.doc.title = 'Second page';
    stack.manager.handleTabUpdated(TAB_ID, { status: 'loading' });
    await stack.flush();

    expect(service.getState()).toEqual({
      phase: 'permission-required',
      sessionId: null,
      page: null,
      error: null,
      resetReason: 'tab-navigated',
    });
    expect(stack.lease.activeSessionId).toBeNull();
    expect(stack.lease.isActive(firstSessionId)).toBe(false);

    const reconnect = service.connect(true);
    await stack.flush();
    await reconnect;

    expect(service.getState()).toMatchObject({
      phase: 'connected',
      page: {
        url: 'https://example.com/second',
        origin: 'https://example.com',
        pathname: '/second',
        title: 'Second page',
      },
      resetReason: null,
    });
    expect(service.getState().sessionId).not.toBe(firstSessionId);
  });

  it('requires permission until the toolbar action is available, then reconnects on signal', async () => {
    const stack = createStack();
    stack.content.canInject = false;
    const { service } = stack.createPanel();

    const attempt = service.connect();
    await stack.flush();
    await attempt;

    expect(service.getState()).toMatchObject({
      phase: 'permission-required',
      error: { code: 'PERMISSION_REQUIRED' },
      resetReason: null,
    });

    stack.content.canInject = true;
    stack.emitActionSignal();
    await stack.flush();
    await stack.flush();

    expect(service.getState()).toMatchObject({ phase: 'connected', resetReason: null });
    expect(stack.lease.activeSessionId).toBe(service.getState().sessionId);
  });

  it('reports NO_RECEIVER when the background connection drops and recovers on reconnect', async () => {
    const stack = createStack();
    const { service } = stack.createPanel();
    const attempt = service.connect();
    await stack.flush();
    await attempt;

    stack.simulateBackgroundRestart();
    await stack.flush();

    expect(service.getState()).toMatchObject({
      phase: 'error',
      sessionId: null,
      error: { code: 'NO_RECEIVER' },
    });
    const droppedSessionId = stack.lease.activeSessionId;
    expect(droppedSessionId).not.toBeNull();

    const reconnect = service.connect(true);
    await stack.flush();
    await reconnect;
    expect(service.getState().phase).toBe('connected');
    expect(stack.channels).toHaveLength(2);
    expect(stack.channels[1]?.panel.name).toBe('pixelsync/panel');
    // The new session replaces the orphaned content lease.
    expect(stack.lease.activeSessionId).toBe(service.getState().sessionId);
    expect(stack.lease.activeSessionId).not.toBe(droppedSessionId);
  });

  it('retires the old session with lease-expired when the content reports expiry', async () => {
    const stack = createStack();
    const { service } = stack.createPanel();
    const attempt = service.connect();
    await stack.flush();
    await attempt;
    const sessionId = service.getState().sessionId!;

    const report: ContentLeaseExpiredRequest = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/report-lease-expired',
      payload: {
        sessionId,
        instanceId: stack.content.instanceId,
        documentId: stack.content.documentId,
      },
    };
    const reply = stack.manager.handleRuntimeMessage(report, {
      id: RUNTIME_ID,
      tab: { id: TAB_ID },
      frameId: 0,
    });
    await stack.flush();

    expect(reply).toMatchObject({ ok: true, data: { acknowledged: true } });
    expect(service.getState()).toMatchObject({
      phase: 'permission-required',
      sessionId: null,
      resetReason: 'lease-expired',
    });
  });

  it('hands the tab session to a second panel and resets the first with session-replaced', async () => {
    const stack = createStack();
    const first = stack.createPanel();
    const firstAttempt = first.service.connect();
    await stack.flush();
    await firstAttempt;

    const second = stack.createPanel();
    const secondAttempt = second.service.connect();
    await stack.flush();
    await secondAttempt;

    expect(second.service.getState().phase).toBe('connected');
    expect(first.service.getState()).toMatchObject({
      phase: 'permission-required',
      resetReason: 'session-replaced',
    });

    // The second panel owns the content lease.
    expect(stack.lease.activeSessionId).toBe(second.service.getState().sessionId);
  });

  it('surfaces invalid handshakes and timeouts from the content runtime as errors', async () => {
    const stack = createStack();
    stack.content.failHandshake = true;
    const { service } = stack.createPanel();
    const attempt = service.connect();
    await stack.flush();
    await attempt;

    expect(service.getState()).toMatchObject({
      phase: 'error',
      error: { code: 'NO_RECEIVER' },
    });
    expect(stack.content.commands).toEqual(['content/handshake']);
    expect(stack.lease.activeSessionId).toBeNull();
  });
});
