import type { ContentClient, ContentScriptInjector } from '@/background/content-client';
import {
  classifyContentMessageError,
  classifyInjectionError,
  classifyTabLookupError,
  createUnsupportedPageError,
} from '@/background/page-errors';
import { createAppError, isAppError, toAppError, type AppError } from '@/core/contracts/errors';
import { createRandomId } from '@/core/contracts/ids';
import {
  createErrorResponse,
  createSuccessResponse,
  extractRequestId,
  parseContentLeaseExpiredRequest,
  parseContentReportSelectionRequest,
  parsePanelRequest,
  type ContentSelectionReportPayload,
  type ErrorResponseEnvelope,
  type InspectorSelectionEvent,
  type LeaseExpiredAckResponseData,
  type PanelResponseData,
  type PanelRequest,
  type PanelRequestType,
  type SessionHeartbeatResponseData,
  type SessionStartResponseData,
  type SuccessResponseEnvelope,
} from '@/core/contracts/messages';
import {
  PANEL_PORT_NAME,
  PROTOCOL_VERSION,
  SESSION_LEASE_TTL_MS,
  WATCHDOG_GRACE_MS,
  type ResetReason,
} from '@/core/contracts/protocol';
import { isSupportedPageUrl, type PageIdentity } from '@/core/domain/elements/page-identity';

export interface RuntimePort {
  readonly name: string;
  readonly sender?: chrome.runtime.MessageSender | undefined;
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

export interface TabsLookup {
  query(queryInfo: chrome.tabs.QueryInfo): Promise<chrome.tabs.Tab[]>;
  get(tabId: number): Promise<chrome.tabs.Tab>;
}

export interface ContentSenderLike {
  readonly id?: string | undefined;
  readonly tab?: { readonly id?: number | undefined } | undefined;
  readonly frameId?: number | undefined;
}

export interface SessionManagerDeps {
  readonly runtimeId: string;
  readonly tabs: TabsLookup;
  readonly injector: ContentScriptInjector;
  readonly contentClient: ContentClient;
  readonly leaseTtlMs?: number;
  readonly watchdogGraceMs?: number;
}

interface PanelConnection {
  readonly port: RuntimePort;
  readonly fixtureTabId: number | null;
  closed: boolean;
  sessionId: string | null;
  eventSeq: number;
  startAttempt: number;
}

interface SessionRecord {
  readonly sessionId: string;
  readonly tabId: number;
  readonly windowId: number;
  readonly fixtureMode: boolean;
  readonly connection: PanelConnection;
  readonly instanceId: string;
  readonly documentId: string;
  readonly page: PageIdentity;
  watchdogTimer: ReturnType<typeof globalThis.setTimeout> | null;
}

interface TargetTab {
  readonly tabId: number;
  readonly windowId: number;
  readonly url: string | null;
  readonly fixtureMode: boolean;
}

interface HandshakeResult {
  readonly instanceId: string;
  readonly documentId: string;
  readonly page: PageIdentity;
}

type LeaseReportReply =
  SuccessResponseEnvelope<LeaseExpiredAckResponseData> | ErrorResponseEnvelope;

type RetireOptions =
  | { readonly notifyReason: ResetReason; readonly releaseContent: boolean }
  | { readonly notifyReason: null; readonly releaseContent: boolean };

const CANCELLED_MESSAGE = 'The connection attempt was replaced.';
const STALE_SESSION_MESSAGE = 'This inspection session is no longer active.';

function staleSessionError(): AppError {
  return createAppError('STALE_SESSION', STALE_SESSION_MESSAGE, { recoverable: true });
}

function cancelledError(): AppError {
  return createAppError('CANCELLED', CANCELLED_MESSAGE, { recoverable: true });
}

/**
 * Background session broker for the side panel and content runtime.
 *
 * Lifecycle:
 * - authenticates panel ports (`chrome-extension://<id>/sidepanel.html`)
 * - injects the content script and negotiates a session via handshake + lease activation
 * - renews the content lease on heartbeats, backed by a watchdog timer
 * - resets sessions on tab switches, navigation, tab close, lease expiry, unreachable content,
 *   or replacement by another panel; the owning panel receives a `session/reset` event
 */
export class SessionManager {
  private readonly runtimeId: string;
  private readonly tabs: TabsLookup;
  private readonly injector: ContentScriptInjector;
  private readonly contentClient: ContentClient;
  private readonly leaseTtlMs: number;
  private readonly watchdogGraceMs: number;

  private readonly connections = new Set<PanelConnection>();
  private readonly sessionsByTab = new Map<number, SessionRecord>();
  private readonly sessionsById = new Map<string, SessionRecord>();
  private startQueue: Promise<void> = Promise.resolve();

  constructor(deps: SessionManagerDeps) {
    this.runtimeId = deps.runtimeId;
    this.tabs = deps.tabs;
    this.injector = deps.injector;
    this.contentClient = deps.contentClient;
    this.leaseTtlMs = deps.leaseTtlMs ?? SESSION_LEASE_TTL_MS;
    this.watchdogGraceMs = deps.watchdogGraceMs ?? WATCHDOG_GRACE_MS;
  }

  /* ---------------------------------------------------------------------- */
  /* Panel port lifecycle                                                   */
  /* ---------------------------------------------------------------------- */

  handlePanelPort(port: RuntimePort): void {
    const resolved = this.resolvePanelPort(port);
    if (resolved === null) {
      try {
        port.disconnect();
      } catch {
        // Invalid ports are disconnected immediately; ignore a port that is already closed.
      }
      return;
    }

    const connection: PanelConnection = {
      port,
      fixtureTabId: resolved.fixtureTabId,
      closed: false,
      sessionId: null,
      eventSeq: 0,
      startAttempt: 0,
    };
    this.connections.add(connection);

    port.onMessage.addListener((message: unknown) => {
      void this.handlePanelMessage(connection, message);
    });
    port.onDisconnect.addListener(() => {
      this.handlePanelDisconnect(connection);
    });
  }

  private resolvePanelPort(port: RuntimePort): { fixtureTabId: number | null } | null {
    if (!this.isPanelSender(port.sender)) {
      return null;
    }
    if (port.name === PANEL_PORT_NAME) {
      return { fixtureTabId: null };
    }
    if (__PIXELSYNC_E2E__) {
      const prefix = `${PANEL_PORT_NAME}#`;
      if (port.name.startsWith(prefix)) {
        const raw = port.name.slice(prefix.length);
        if (/^[1-9]\d*$/.test(raw)) {
          const fixtureTabId = Number(raw);
          if (Number.isSafeInteger(fixtureTabId)) {
            return { fixtureTabId };
          }
        }
      }
    }
    return null;
  }

  private isPanelSender(sender: chrome.runtime.MessageSender | undefined): boolean {
    if (sender?.id !== this.runtimeId || typeof sender.url !== 'string') {
      return false;
    }
    try {
      const url = new URL(sender.url);
      return (
        url.protocol === 'chrome-extension:' &&
        url.host === this.runtimeId &&
        url.pathname === '/sidepanel.html'
      );
    } catch {
      return false;
    }
  }

  private handlePanelDisconnect(connection: PanelConnection): void {
    if (connection.closed) {
      return;
    }
    connection.closed = true;
    this.connections.delete(connection);
    if (connection.sessionId === null) {
      return;
    }
    const session = this.sessionsById.get(connection.sessionId);
    if (session !== undefined && session.connection === connection) {
      void this.retireSession(session, { notifyReason: null, releaseContent: true });
    }
  }

  private async handlePanelMessage(connection: PanelConnection, raw: unknown): Promise<void> {
    if (connection.closed) {
      return;
    }
    const request = parsePanelRequest(raw);
    if (request === null) {
      const requestId = extractRequestId(raw);
      if (requestId !== null) {
        this.postToConnection(
          connection,
          createErrorResponse(
            requestId,
            createAppError('INVALID_MESSAGE', 'The panel sent an invalid request.'),
          ),
        );
      }
      return;
    }

    let response:
      SuccessResponseEnvelope<PanelResponseData<PanelRequestType>> | ErrorResponseEnvelope;
    try {
      const data = await this.dispatchPanelRequest(connection, request);
      response = createSuccessResponse(request.requestId, data);
    } catch (error) {
      response = createErrorResponse(
        request.requestId,
        toAppError(error, 'The background service could not complete the request.'),
      );
    }
    if (!connection.closed && this.connections.has(connection)) {
      this.postToConnection(connection, response);
    }
  }

  private async dispatchPanelRequest(
    connection: PanelConnection,
    request: PanelRequest,
  ): Promise<PanelResponseData<PanelRequestType>> {
    switch (request.type) {
      case 'session/start':
        return this.startSession(connection, request.payload.windowId);
      case 'session/heartbeat':
        return this.heartbeat(connection, request.payload.sessionId);
      case 'inspector/start-picker':
        return this.runInspectorCommand(connection, request.payload.sessionId, (session) =>
          this.contentClient.startPicker(session.tabId, session.sessionId),
        );
      case 'inspector/stop-picker':
        return this.runInspectorCommand(connection, request.payload.sessionId, (session) =>
          this.contentClient.stopPicker(session.tabId, session.sessionId),
        );
      case 'inspector/step-picker':
        return this.runInspectorCommand(connection, request.payload.sessionId, (session) =>
          this.contentClient.stepPicker(
            session.tabId,
            session.sessionId,
            request.payload.direction,
          ),
        );
      case 'inspector/confirm-picker':
        return this.runInspectorCommand(connection, request.payload.sessionId, (session) =>
          this.contentClient.confirmPicker(session.tabId, session.sessionId),
        );
      case 'inspector/inspect-element':
        return this.runInspectorCommand(connection, request.payload.sessionId, (session) =>
          this.contentClient.inspectElement(
            session.tabId,
            session.sessionId,
            request.payload.elementId,
          ),
        );
      case 'inspector/clear-selection':
        return this.runInspectorCommand(connection, request.payload.sessionId, (session) =>
          this.contentClient.clearSelection(session.tabId, session.sessionId),
        );
      case 'design/get-inventory':
        return this.runInspectorCommand(connection, request.payload.sessionId, (session) =>
          this.contentClient.getDesignInventory(session.tabId, session.sessionId),
        );
      case 'assets/get-inventory':
        return this.runInspectorCommand(connection, request.payload.sessionId, (session) =>
          this.contentClient.getAssetInventory(session.tabId, session.sessionId),
        );
    }
  }

  private async runInspectorCommand<T>(
    connection: PanelConnection,
    sessionId: string,
    run: (session: SessionRecord) => Promise<T>,
  ): Promise<T> {
    const session = this.sessionsById.get(sessionId);
    if (
      session === undefined ||
      session.connection !== connection ||
      connection.sessionId !== sessionId
    ) {
      throw staleSessionError();
    }
    try {
      const result = await run(session);
      const current = this.sessionsById.get(sessionId);
      if (current !== session || current.connection !== connection) {
        throw staleSessionError();
      }
      return result;
    } catch (error) {
      if (isAppError(error) && error.code === 'ELEMENT_DETACHED') {
        throw error;
      }
      if (isAppError(error) && error.code === 'STALE_SESSION') {
        throw error;
      }
      const current = this.sessionsById.get(sessionId);
      if (current === session) {
        await this.retireSession(session, {
          notifyReason: 'content-unavailable',
          releaseContent: false,
        });
      }
      throw staleSessionError();
    }
  }

  private postToConnection(connection: PanelConnection, message: unknown): void {
    if (connection.closed) {
      return;
    }
    try {
      connection.port.postMessage(message);
    } catch {
      this.handlePanelDisconnect(connection);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Session start                                                          */
  /* ---------------------------------------------------------------------- */

  private startSession(
    connection: PanelConnection,
    windowId: number,
  ): Promise<SessionStartResponseData> {
    const attempt = ++connection.startAttempt;
    const task = async (): Promise<SessionStartResponseData> => {
      this.assertStartCurrent(connection, attempt);
      await this.releaseConnectionSession(connection);
      this.assertStartCurrent(connection, attempt);

      const target = await this.resolveTargetTab(connection, windowId);
      this.assertStartCurrent(connection, attempt);

      if (target.url !== null && !isSupportedPageUrl(target.url)) {
        throw createUnsupportedPageError();
      }

      try {
        await this.injector.inject(target.tabId);
      } catch (error) {
        throw classifyInjectionError(error, target.url);
      }
      this.assertStartCurrent(connection, attempt);

      const handshake = await this.handshake(target.tabId);
      this.assertStartCurrent(connection, attempt);

      const existing = this.sessionsByTab.get(target.tabId);
      if (existing !== undefined) {
        await this.retireSession(existing, {
          notifyReason: existing.connection === connection ? null : 'session-replaced',
          releaseContent: true,
        });
      }
      this.assertStartCurrent(connection, attempt);

      const sessionId = createRandomId('sess');
      await this.activate(target.tabId, sessionId);

      if (connection.closed || connection.startAttempt !== attempt) {
        void this.contentClient.release(target.tabId, sessionId).catch(() => undefined);
        throw cancelledError();
      }

      const session: SessionRecord = {
        sessionId,
        tabId: target.tabId,
        windowId: target.windowId,
        fixtureMode: target.fixtureMode,
        connection,
        instanceId: handshake.instanceId,
        documentId: handshake.documentId,
        page: handshake.page,
        watchdogTimer: null,
      };
      connection.sessionId = sessionId;
      this.sessionsByTab.set(target.tabId, session);
      this.sessionsById.set(sessionId, session);
      this.armWatchdog(session);

      return { sessionId, page: handshake.page };
    };
    return this.enqueueStart(task);
  }

  private enqueueStart<T>(task: () => Promise<T>): Promise<T> {
    const result = this.startQueue.then(task, task);
    this.startQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private assertStartCurrent(connection: PanelConnection, attempt: number): void {
    if (connection.closed || connection.startAttempt !== attempt) {
      throw cancelledError();
    }
  }

  private async releaseConnectionSession(connection: PanelConnection): Promise<void> {
    if (connection.sessionId === null) {
      return;
    }
    const session = this.sessionsById.get(connection.sessionId);
    if (session !== undefined && session.connection === connection) {
      await this.retireSession(session, { notifyReason: null, releaseContent: true });
    } else {
      connection.sessionId = null;
    }
  }

  private async resolveTargetTab(
    connection: PanelConnection,
    windowId: number,
  ): Promise<TargetTab> {
    try {
      if (connection.fixtureTabId !== null) {
        const tab = await this.tabs.get(connection.fixtureTabId);
        if (tab.id === undefined) {
          throw createAppError('NO_RECEIVER', 'The fixture tab is not available.', {
            recoverable: true,
          });
        }
        return {
          tabId: tab.id,
          windowId: tab.windowId,
          url: tab.url ?? null,
          fixtureMode: true,
        };
      }

      const tabs = await this.tabs.query({ active: true, windowId });
      const tab = tabs[0];
      if (tab?.id === undefined) {
        throw createAppError('NO_RECEIVER', 'No active tab was found in this window.', {
          recoverable: true,
        });
      }
      return { tabId: tab.id, windowId, url: tab.url ?? null, fixtureMode: false };
    } catch (error) {
      throw classifyTabLookupError(error);
    }
  }

  private async handshake(tabId: number): Promise<HandshakeResult> {
    try {
      return await this.contentClient.handshake(tabId);
    } catch (error) {
      if (isAppError(error)) {
        throw error;
      }
      throw classifyContentMessageError(error);
    }
  }

  private async activate(tabId: number, sessionId: string): Promise<void> {
    try {
      await this.contentClient.activateSession(tabId, sessionId, this.leaseTtlMs);
    } catch (error) {
      if (isAppError(error)) {
        throw error;
      }
      throw classifyContentMessageError(error);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Heartbeats and watchdog                                                */
  /* ---------------------------------------------------------------------- */

  private async heartbeat(
    connection: PanelConnection,
    sessionId: string,
  ): Promise<SessionHeartbeatResponseData> {
    const session = this.sessionsById.get(sessionId);
    if (
      connection.closed ||
      session === undefined ||
      session.connection !== connection ||
      connection.sessionId !== sessionId
    ) {
      throw staleSessionError();
    }

    try {
      await this.contentClient.renewLease(session.tabId, sessionId, this.leaseTtlMs);
    } catch {
      if (this.sessionsById.get(sessionId) === session) {
        await this.retireSession(session, {
          notifyReason: 'content-unavailable',
          releaseContent: false,
        });
      }
      throw staleSessionError();
    }

    if (this.sessionsById.get(sessionId) !== session) {
      throw staleSessionError();
    }
    this.armWatchdog(session);
    return { renewed: true };
  }

  private armWatchdog(session: SessionRecord): void {
    if (session.watchdogTimer !== null) {
      globalThis.clearTimeout(session.watchdogTimer);
    }
    session.watchdogTimer = globalThis.setTimeout(() => {
      session.watchdogTimer = null;
      void this.handleWatchdog(session);
    }, this.leaseTtlMs + this.watchdogGraceMs);
  }

  private async handleWatchdog(session: SessionRecord): Promise<void> {
    if (this.sessionsById.get(session.sessionId) !== session) {
      return;
    }
    await this.retireSession(session, { notifyReason: 'lease-expired', releaseContent: true });
  }

  /* ---------------------------------------------------------------------- */
  /* Retirement and reset notifications                                     */
  /* ---------------------------------------------------------------------- */

  private async retireSession(session: SessionRecord, options: RetireOptions): Promise<void> {
    if (this.sessionsById.get(session.sessionId) !== session) {
      return;
    }
    this.sessionsById.delete(session.sessionId);
    if (this.sessionsByTab.get(session.tabId) === session) {
      this.sessionsByTab.delete(session.tabId);
    }
    if (session.watchdogTimer !== null) {
      globalThis.clearTimeout(session.watchdogTimer);
      session.watchdogTimer = null;
    }
    if (session.connection.sessionId === session.sessionId) {
      session.connection.sessionId = null;
    }

    if (options.notifyReason !== null) {
      this.sendSessionReset(session, options.notifyReason);
    }

    if (options.releaseContent) {
      try {
        await this.contentClient.release(session.tabId, session.sessionId);
      } catch {
        // The document may already be gone (navigation, tab close, lease expiry). Best effort only.
      }
    }
  }

  private sendSessionReset(session: SessionRecord, reason: ResetReason): void {
    const connection = session.connection;
    if (connection.closed) {
      return;
    }
    connection.eventSeq += 1;
    this.postToConnection(connection, {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'event',
      sessionId: session.sessionId,
      seq: connection.eventSeq,
      type: 'session/reset',
      payload: { reason },
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Browser lifecycle hooks                                                */
  /* ---------------------------------------------------------------------- */

  handleTabActivated(activeInfo: { readonly tabId: number; readonly windowId: number }): void {
    for (const session of [...this.sessionsByTab.values()]) {
      if (
        !session.fixtureMode &&
        session.windowId === activeInfo.windowId &&
        session.tabId !== activeInfo.tabId
      ) {
        void this.retireSession(session, {
          notifyReason: 'tab-activated',
          releaseContent: true,
        });
      }
    }
  }

  handleTabUpdated(
    tabId: number,
    changeInfo: { readonly status?: string; readonly url?: string },
  ): void {
    const session = this.sessionsByTab.get(tabId);
    if (session === undefined) {
      return;
    }
    if (changeInfo.status === 'loading' || changeInfo.url !== undefined) {
      void this.retireSession(session, {
        notifyReason: 'tab-navigated',
        releaseContent: true,
      });
    }
  }

  handleTabRemoved(tabId: number): void {
    const session = this.sessionsByTab.get(tabId);
    if (session !== undefined) {
      void this.retireSession(session, { notifyReason: 'tab-closed', releaseContent: false });
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Content-originated lease expiry reports                                */
  /* ---------------------------------------------------------------------- */

  /**
   * Handles runtime messages delivered to the service worker. Returns a reply envelope for
   * content-originated reports, or null for unrelated messages. Responses are sent synchronously.
   */
  handleRuntimeMessage(raw: unknown, sender: ContentSenderLike): LeaseReportReply | null {
    if (!isContentReportCandidate(raw)) {
      return null;
    }
    const requestId = extractRequestId(raw);
    if (requestId === null) {
      return null;
    }

    const tabId = sender.tab?.id;
    if (sender.id !== this.runtimeId || typeof tabId !== 'number' || sender.frameId !== 0) {
      return createErrorResponse(
        requestId,
        createAppError('PERMISSION_REQUIRED', 'The report sender is not allowed.', {
          recoverable: false,
        }),
      );
    }

    if (raw.type === 'content/report-lease-expired') {
      const request = parseContentLeaseExpiredRequest(raw);
      if (request === null) {
        return createErrorResponse(
          requestId,
          createAppError('INVALID_MESSAGE', 'The lease report is malformed.'),
        );
      }
      return this.handleLeaseExpiredReport(requestId, tabId, request.payload);
    }

    const request = parseContentReportSelectionRequest(raw);
    if (request === null) {
      return createErrorResponse(
        requestId,
        createAppError('INVALID_MESSAGE', 'The selection report is malformed.'),
      );
    }
    return this.handleSelectionReport(requestId, tabId, request.payload);
  }

  private handleLeaseExpiredReport(
    requestId: string,
    tabId: number,
    payload: { sessionId: string; instanceId: string; documentId: string },
  ): LeaseReportReply {
    const session = this.sessionsById.get(payload.sessionId);
    if (session === undefined) {
      return createSuccessResponse(requestId, { acknowledged: true });
    }
    if (session.tabId !== tabId) {
      return createErrorResponse(
        requestId,
        createAppError('PERMISSION_REQUIRED', 'The lease report did not match the inspected tab.'),
      );
    }
    if (session.instanceId !== payload.instanceId || session.documentId !== payload.documentId) {
      return createErrorResponse(requestId, staleSessionError());
    }
    void this.retireSession(session, { notifyReason: 'lease-expired', releaseContent: false });
    return createSuccessResponse(requestId, { acknowledged: true });
  }

  private handleSelectionReport(
    requestId: string,
    tabId: number,
    payload: ContentSelectionReportPayload,
  ): LeaseReportReply {
    const session = this.sessionsById.get(payload.sessionId);
    if (session === undefined) {
      return createSuccessResponse(requestId, { acknowledged: true });
    }
    if (session.tabId !== tabId) {
      return createErrorResponse(
        requestId,
        createAppError(
          'PERMISSION_REQUIRED',
          'The selection report did not match the inspected tab.',
        ),
      );
    }
    if (session.instanceId !== payload.instanceId || session.documentId !== payload.documentId) {
      return createErrorResponse(requestId, staleSessionError());
    }

    session.connection.eventSeq += 1;
    const event: InspectorSelectionEvent = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'event',
      sessionId: session.sessionId,
      seq: session.connection.eventSeq,
      type: 'inspector/selection',
      payload: { picking: payload.picking, selection: payload.selection },
    };
    this.postToConnection(session.connection, event);
    return createSuccessResponse(requestId, { acknowledged: true });
  }
}

function isContentReportCandidate(raw: unknown): raw is { type: string } {
  return (
    typeof raw === 'object' &&
    raw !== null &&
    'type' in raw &&
    (raw.type === 'content/report-lease-expired' || raw.type === 'content/report-selection')
  );
}
