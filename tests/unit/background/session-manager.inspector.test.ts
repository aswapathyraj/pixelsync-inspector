import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentClient, ContentScriptInjector } from '@/background/content-client';
import {
  SessionManager,
  type RuntimePort,
  type SessionManagerDeps,
  type TabsLookup,
} from '@/background/session-manager';
import { createRandomId } from '@/core/contracts/ids';
import type { HandshakeResponseData } from '@/core/contracts/messages';
import { PANEL_PORT_NAME } from '@/core/contracts/protocol';

const RUNTIME_ID = 'abcdefghijklmnopabcdefghijklmnop';
const INSTANCE_ID = 'inst_0123456789abcdef01234567';
const DOCUMENT_ID = 'doc_0123456789abcdef01234567';
const PAGE = {
  url: 'https://example.com/docs',
  origin: 'https://example.com',
  pathname: '/docs',
  title: 'Docs',
};

class FakePort implements RuntimePort {
  readonly name = PANEL_PORT_NAME;
  readonly sender = { id: RUNTIME_ID, url: `chrome-extension://${RUNTIME_ID}/sidepanel.html` };
  readonly postMessage = vi.fn();
  private readonly messageListeners: Array<(message: unknown) => void> = [];
  private readonly disconnectListeners: Array<() => void> = [];
  readonly onMessage = {
    addListener: (listener: (message: unknown) => void) => {
      this.messageListeners.push(listener);
    },
  };
  readonly onDisconnect = {
    addListener: (listener: () => void) => {
      this.disconnectListeners.push(listener);
    },
  };
  emit(message: unknown) {
    for (const l of [...this.messageListeners]) l(message);
  }
  responses() {
    return this.postMessage.mock.calls.map((c) => c[0] as Record<string, unknown>);
  }
  disconnect(): void {}
}

function makeManager() {
  const port = new FakePort();
  const tabs: TabsLookup = {
    query: vi.fn<TabsLookup['query']>(async () => [
      { id: 101, windowId: 7, url: PAGE.url } as chrome.tabs.Tab,
    ]),
    get: vi.fn<TabsLookup['get']>(
      async () => ({ id: 101, windowId: 7, url: PAGE.url }) as chrome.tabs.Tab,
    ),
  };
  const injector: ContentScriptInjector = { inject: vi.fn(async () => undefined) };
  const handshake: HandshakeResponseData = {
    instanceId: INSTANCE_ID,
    documentId: DOCUMENT_ID,
    page: PAGE,
  };
  const contentClient: ContentClient = {
    handshake: vi.fn(async () => handshake),
    activateSession: vi.fn(async () => ({ active: true as const })),
    renewLease: vi.fn(async () => ({ renewed: true as const })),
    release: vi.fn(async () => ({ released: true as const })),
    startPicker: vi.fn(async () => ({ picking: true, candidate: null })),
    stopPicker: vi.fn(async () => ({ picking: false, candidate: null })),
    stepPicker: vi.fn(async () => ({ candidate: null })),
    confirmPicker: vi.fn(async () => ({
      picking: false as const,
      selection: {
        elementId: 'el_000000000000000000000001',
        tagName: 'button',
        domId: null,
        classNames: [],
        domPath: 'body > button',
        ancestry: [
          {
            elementId: 'el_000000000000000000000001',
            tagName: 'button',
            domId: null,
            classNames: [],
          },
        ],
        ancestryTruncated: false,
        attributes: [],
        attributesTruncated: false,
        textPreview: '',
        textTruncated: false,
        rect: { x: 0, y: 0, width: 0, height: 0 },
        boxModel: {
          display: 'block',
          boxSizing: 'border-box' as const,
          margin: { top: 0, right: 0, bottom: 0, left: 0 },
          border: { top: 0, right: 0, bottom: 0, left: 0 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
          content: { width: 0, height: 0 },
          rendered: { width: 0, height: 0 },
        },
        computedStyles: [],
      },
    })),
    inspectElement: vi.fn(async () => ({
      selection: {
        elementId: 'el_000000000000000000000001',
        tagName: 'button',
        domId: null,
        classNames: [],
        domPath: 'body > button',
        ancestry: [
          {
            elementId: 'el_000000000000000000000001',
            tagName: 'button',
            domId: null,
            classNames: [],
          },
        ],
        ancestryTruncated: false,
        attributes: [],
        attributesTruncated: false,
        textPreview: '',
        textTruncated: false,
        rect: { x: 0, y: 0, width: 0, height: 0 },
        boxModel: {
          display: 'block',
          boxSizing: 'border-box' as const,
          margin: { top: 0, right: 0, bottom: 0, left: 0 },
          border: { top: 0, right: 0, bottom: 0, left: 0 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
          content: { width: 0, height: 0 },
          rendered: { width: 0, height: 0 },
        },
        computedStyles: [],
      },
    })),
    clearSelection: vi.fn(async () => ({ cleared: true as const })),
    getDesignInventory: vi.fn(async () => ({
      inventory: { scannedElements: 0, truncated: false, colors: [], typography: [], spacing: [] },
    })),
    getAssetInventory: vi.fn(async () => ({
      inventory: { scannedElements: 0, truncated: false, assets: [] },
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
  const manager = new SessionManager(deps);
  return { manager, port, contentClient };
}

async function settle() {
  await vi.advanceTimersByTimeAsync(0);
}

describe('SessionManager inspector routing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(async () => {
    await settle();
    vi.useRealTimers();
  });

  it('routes inspector commands to content and forwards selection reports to the panel', async () => {
    const { manager, port, contentClient } = makeManager();
    manager.handlePanelPort(port);
    const start = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'session/start',
      payload: { windowId: 7 },
    };
    port.emit(start);
    await settle();
    const startResp = port.responses().find((r) => r.requestId === start.requestId);
    const sessionId = (startResp?.['data'] as { sessionId?: string } | undefined)?.sessionId ?? '';

    const pick = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'inspector/start-picker',
      payload: { sessionId },
    };
    port.emit(pick);
    await settle();
    // eslint-disable-next-line @typescript-eslint/unbound-method -- vitest mock assertion
    expect(contentClient.startPicker).toHaveBeenCalledWith(101, sessionId);
    expect(port.responses().find((r) => r.requestId === pick.requestId)).toMatchObject({
      ok: true,
      data: { picking: true, candidate: null },
    });

    const report = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/report-selection',
      payload: {
        sessionId,
        instanceId: INSTANCE_ID,
        documentId: DOCUMENT_ID,
        picking: true,
        selection: null,
      },
    };
    const ack = manager.handleRuntimeMessage(report, {
      id: RUNTIME_ID,
      tab: { id: 101 },
      frameId: 0,
    });
    expect(ack).toMatchObject({ ok: true, data: { acknowledged: true } });
    const event = port
      .responses()
      .find((r) => r.kind === 'event' && r.type === 'inspector/selection');
    expect(event).toMatchObject({
      sessionId,
      type: 'inspector/selection',
      payload: { picking: true, selection: null },
    });
  });

  it('routes asset inventory requests to content', async () => {
    const { manager, port, contentClient } = makeManager();
    manager.handlePanelPort(port);
    const start = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'session/start',
      payload: { windowId: 7 },
    };
    port.emit(start);
    await settle();
    const sessionId =
      (
        port.responses().find((r) => r.requestId === start.requestId)?.['data'] as {
          sessionId?: string;
        }
      )?.sessionId ?? '';

    const req = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'assets/get-inventory',
      payload: { sessionId },
    };
    port.emit(req);
    await settle();
    // eslint-disable-next-line @typescript-eslint/unbound-method -- vitest mock assertion
    expect(contentClient.getAssetInventory).toHaveBeenCalledWith(101, sessionId);
    expect(port.responses().find((r) => r.requestId === req.requestId)).toMatchObject({
      ok: true,
      data: { inventory: { scannedElements: 0, truncated: false, assets: [] } },
    });
  });

  it('routes design inventory requests to content', async () => {
    const { manager, port, contentClient } = makeManager();
    manager.handlePanelPort(port);
    const start = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'session/start',
      payload: { windowId: 7 },
    };
    port.emit(start);
    await settle();
    const sessionId =
      (
        port.responses().find((r) => r.requestId === start.requestId)?.['data'] as {
          sessionId?: string;
        }
      )?.sessionId ?? '';

    const req = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'design/get-inventory',
      payload: { sessionId },
    };
    port.emit(req);
    await settle();
    // eslint-disable-next-line @typescript-eslint/unbound-method -- vitest mock assertion
    expect(contentClient.getDesignInventory).toHaveBeenCalledWith(101, sessionId);
    expect(port.responses().find((r) => r.requestId === req.requestId)).toMatchObject({
      ok: true,
      data: {
        inventory: {
          scannedElements: 0,
          truncated: false,
          colors: [],
          typography: [],
          spacing: [],
        },
      },
    });
  });

  it('rejects inspector commands for a port that does not own the session', async () => {
    const { manager, port } = makeManager();
    manager.handlePanelPort(port);
    const start = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'session/start',
      payload: { windowId: 7 },
    };
    port.emit(start);
    await settle();
    const sessionId = (
      port.responses().find((r) => r.requestId === start.requestId)?.['data'] as {
        sessionId?: string;
      }
    ).sessionId;

    const other = new FakePort();
    manager.handlePanelPort(other);
    const req = {
      protocolVersion: 1,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'inspector/start-picker',
      payload: { sessionId },
    };
    other.emit(req);
    await settle();
    expect(other.responses().find((r) => r.requestId === req.requestId)).toMatchObject({
      ok: false,
      error: { code: 'STALE_SESSION' },
    });
  });
});
