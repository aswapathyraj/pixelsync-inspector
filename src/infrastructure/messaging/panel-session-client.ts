import type { PanelDesignPort } from '@/core/application/ports/panel-design-port';
import type { PanelAssetsPort } from '@/core/application/ports/panel-assets-port';
import type { DesignInventoryContract } from '@/core/contracts/design';
import type { AssetInventoryContract } from '@/core/contracts/assets';
import type { PanelInspectorPort } from '@/core/application/ports/panel-inspector-port';
import type { PanelSessionPort } from '@/core/application/ports/panel-session-port';
import { createAppError, toAppError, type AppError } from '@/core/contracts/errors';
import { createRandomId } from '@/core/contracts/ids';
import type {
  ClearSelectionResponseData,
  ConfirmPickerResponseData,
  InspectElementResponseData,
  InspectorSelectionState,
  PickerStateResponseData,
  PickerStepResponseData,
} from '@/core/contracts/inspector';
import {
  ActionInvokedSignalSchema,
  PANEL_RESPONSE_DATA_SCHEMAS,
  RawResponseEnvelopeSchema,
  ServerEventSchema,
  extractRequestId,
  type PanelRequest,
  type PanelRequestType,
  type SessionHeartbeatRequestPayload,
  type SessionHeartbeatResponseData,
  type SessionResetEventPayload,
  type SessionStartRequestPayload,
  type SessionStartResponseData,
} from '@/core/contracts/messages';
import type { PickerDirection } from '@/core/domain/elements/element-inspection';
import type { z } from 'zod';
import { PANEL_PORT_NAME, PROTOCOL_VERSION, REQUEST_TIMEOUT_MS } from '@/core/contracts/protocol';

interface PendingRequest {
  readonly validateData: (data: unknown) => unknown;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: unknown) => void;
  readonly timer: ReturnType<typeof globalThis.setTimeout>;
}

export interface PanelSessionClientOptions {
  readonly runtime?: typeof chrome.runtime;
  readonly windows?: Pick<typeof chrome.windows, 'getCurrent'>;
  readonly requestTimeoutMs?: number;
  /** Optional override used by tests; defaults to the current page's query string. */
  readonly search?: string;
}

/**
 * Chrome runtime port client for the side panel.
 *
 * Responsibilities:
 * - opens `pixelsync/panel` (or the test-only fixture port in the E2E build)
 * - correlates typed requests/responses with request IDs and a timeout
 * - validates every response, event, and signal with the shared Zod contracts
 * - reports unexpected port disconnects and toolbar-action signals
 */
export class ChromePanelSessionClient
  implements PanelSessionPort, PanelInspectorPort, PanelDesignPort, PanelAssetsPort
{
  private readonly runtime: typeof chrome.runtime;
  private readonly windows: Pick<typeof chrome.windows, 'getCurrent'>;
  private readonly requestTimeoutMs: number;
  private readonly search: string | null;

  private port: chrome.runtime.Port | null = null;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly resetListeners = new Set<(payload: SessionResetEventPayload) => void>();
  private readonly inspectorListeners = new Set<
    (sessionId: string, payload: InspectorSelectionState) => void
  >();
  private readonly disconnectListeners = new Set<() => void>();
  private readonly actionListeners = new Set<() => void>();

  constructor(options: PanelSessionClientOptions = {}) {
    // Defaults are resolved lazily so unit tests can inject fakes without a global `chrome`.
    this.runtime = options.runtime ?? chrome.runtime;
    this.windows = options.windows ?? chrome.windows;
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
    this.search = options.search ?? null;
    this.runtime.onMessage.addListener(this.handleRuntimeMessage);
  }

  readonly onSessionReset = (
    listener: (payload: SessionResetEventPayload) => void,
  ): (() => void) => {
    this.resetListeners.add(listener);
    return () => {
      this.resetListeners.delete(listener);
    };
  };

  readonly onInspectorSelection = (
    listener: (sessionId: string, payload: InspectorSelectionState) => void,
  ): (() => void) => {
    this.inspectorListeners.add(listener);
    return () => {
      this.inspectorListeners.delete(listener);
    };
  };

  readonly onDisconnect = (listener: () => void): (() => void) => {
    this.disconnectListeners.add(listener);
    return () => {
      this.disconnectListeners.delete(listener);
    };
  };

  readonly onActionInvoked = (listener: () => void): (() => void) => {
    this.actionListeners.add(listener);
    return () => {
      this.actionListeners.delete(listener);
    };
  };

  ensureConnected(): void {
    if (this.port !== null) {
      return;
    }
    let port: chrome.runtime.Port;
    try {
      port = this.runtime.connect({ name: this.resolvePortName() });
    } catch {
      throw createAppError('NO_RECEIVER', 'Could not reach the PixelSync background service.', {
        recoverable: true,
      });
    }
    this.port = port;
    port.onMessage.addListener((message: unknown) => {
      if (this.port === port) {
        this.handleIncomingMessage(message);
      }
    });
    port.onDisconnect.addListener(() => {
      this.handlePortDisconnect(port);
    });
  }

  disconnect(): void {
    const port = this.port;
    if (port === null) {
      return;
    }
    // Clear first so the intentional port.onDisconnect callback is ignored.
    this.port = null;
    this.rejectAllPending(
      createAppError('CANCELLED', 'The request was cancelled because the session was reset.', {
        recoverable: true,
      }),
    );
    try {
      port.disconnect();
    } catch {
      // The port may already be closing; there is nothing else to clean up.
    }
  }

  async getCurrentWindowId(): Promise<number> {
    try {
      const current = await this.windows.getCurrent();
      if (typeof current.id === 'number') {
        return current.id;
      }
    } catch {
      // Fall through to the normalized error below.
    }
    throw createAppError('NO_RECEIVER', 'Could not determine the current browser window.', {
      recoverable: true,
    });
  }

  startSession(payload: SessionStartRequestPayload): Promise<SessionStartResponseData> {
    return this.sendRequest(
      (requestId): PanelRequest => ({
        protocolVersion: PROTOCOL_VERSION,
        kind: 'request',
        requestId,
        type: 'session/start',
        payload,
      }),
      (data) => PANEL_RESPONSE_DATA_SCHEMAS['session/start'].parse(data),
    );
  }

  renewSession(payload: SessionHeartbeatRequestPayload): Promise<SessionHeartbeatResponseData> {
    return this.sendRequest(
      (requestId): PanelRequest => ({
        protocolVersion: PROTOCOL_VERSION,
        kind: 'request',
        requestId,
        type: 'session/heartbeat',
        payload,
      }),
      (data) => PANEL_RESPONSE_DATA_SCHEMAS['session/heartbeat'].parse(data),
    );
  }

  startPicker(sessionId: string): Promise<PickerStateResponseData> {
    return this.sendInspectorRequest('inspector/start-picker', { sessionId });
  }

  stopPicker(sessionId: string): Promise<PickerStateResponseData> {
    return this.sendInspectorRequest('inspector/stop-picker', { sessionId });
  }

  stepPicker(sessionId: string, direction: PickerDirection): Promise<PickerStepResponseData> {
    return this.sendInspectorRequest('inspector/step-picker', { sessionId, direction });
  }

  confirmPicker(sessionId: string): Promise<ConfirmPickerResponseData> {
    return this.sendInspectorRequest('inspector/confirm-picker', { sessionId });
  }

  inspectElement(sessionId: string, elementId: string): Promise<InspectElementResponseData> {
    return this.sendInspectorRequest('inspector/inspect-element', { sessionId, elementId });
  }

  clearSelection(sessionId: string): Promise<ClearSelectionResponseData> {
    return this.sendInspectorRequest('inspector/clear-selection', { sessionId });
  }

  getDesignInventory(sessionId: string): Promise<{ inventory: DesignInventoryContract }> {
    return this.sendInspectorRequest('design/get-inventory', { sessionId });
  }

  getAssetInventory(sessionId: string): Promise<{ inventory: AssetInventoryContract }> {
    return this.sendInspectorRequest('assets/get-inventory', { sessionId });
  }

  private sendInspectorRequest<TType extends PanelRequestType>(
    type: TType,
    payload: Extract<PanelRequest, { type: TType }>['payload'],
  ): Promise<z.infer<(typeof PANEL_RESPONSE_DATA_SCHEMAS)[TType]>> {
    const schema = PANEL_RESPONSE_DATA_SCHEMAS[type];
    return this.sendRequest(
      (requestId) =>
        ({
          protocolVersion: PROTOCOL_VERSION,
          kind: 'request',
          requestId,
          type,
          payload,
        }) as PanelRequest,
      (data) => schema.parse(data) as z.infer<(typeof PANEL_RESPONSE_DATA_SCHEMAS)[TType]>,
    );
  }

  private readonly handleRuntimeMessage = (
    message: unknown,
    sender: chrome.runtime.MessageSender,
  ): boolean => {
    if (
      sender.id === this.runtime.id &&
      sender.tab === undefined &&
      ActionInvokedSignalSchema.safeParse(message).success
    ) {
      for (const listener of [...this.actionListeners]) {
        listener();
      }
    }
    return false;
  };

  private resolvePortName(): string {
    if (__PIXELSYNC_E2E__) {
      const search = this.search ?? globalThis.location.search;
      const fixtureTabId = new URLSearchParams(search).get('e2eTabId');
      if (fixtureTabId !== null && /^\d+$/.test(fixtureTabId)) {
        return `pixelsync/panel#${fixtureTabId}`;
      }
    }
    return PANEL_PORT_NAME;
  }

  private sendRequest<T>(
    buildRequest: (requestId: string) => PanelRequest,
    validateData: (data: unknown) => T,
  ): Promise<T> {
    try {
      this.ensureConnected();
    } catch (error) {
      return Promise.reject(toAppError(error, 'Could not reach the PixelSync background service.'));
    }
    if (this.port === null) {
      return Promise.reject(
        createAppError('NO_RECEIVER', 'Could not reach the PixelSync background service.', {
          recoverable: true,
        }),
      );
    }
    const activePort = this.port;
    const request = buildRequest(createRandomId('req'));

    return new Promise<T>((resolve, reject) => {
      const timer = globalThis.setTimeout(() => {
        this.rejectPending(
          request.requestId,
          createAppError('TIMEOUT', 'The background service did not respond in time.', {
            recoverable: true,
          }),
        );
      }, this.requestTimeoutMs);

      this.pending.set(request.requestId, {
        validateData,
        resolve: (value) => {
          resolve(value as T);
        },
        reject,
        timer,
      });

      try {
        activePort.postMessage(request);
      } catch {
        this.rejectPending(
          request.requestId,
          createAppError('NO_RECEIVER', 'The connection to the background service was lost.', {
            recoverable: true,
          }),
        );
      }
    });
  }

  private handleIncomingMessage(raw: unknown): void {
    const event = ServerEventSchema.safeParse(raw);
    if (event.success) {
      if (event.data.type === 'session/reset') {
        for (const listener of [...this.resetListeners]) {
          listener(event.data.payload);
        }
      } else {
        for (const listener of [...this.inspectorListeners]) {
          listener(event.data.sessionId, event.data.payload);
        }
      }
      return;
    }

    const parsed = RawResponseEnvelopeSchema.safeParse(raw);
    if (!parsed.success) {
      const requestId = extractRequestId(raw);
      if (requestId !== null) {
        this.rejectPending(
          requestId,
          createAppError('INVALID_MESSAGE', 'The background service sent an invalid response.', {
            recoverable: true,
          }),
        );
      }
      return;
    }

    const response = parsed.data;
    const pending = this.pending.get(response.requestId);
    if (pending === undefined) {
      return;
    }
    this.pending.delete(response.requestId);
    globalThis.clearTimeout(pending.timer);

    if (!response.ok) {
      pending.reject(response.error);
      return;
    }

    try {
      pending.resolve(pending.validateData(response.data));
    } catch {
      pending.reject(
        createAppError(
          'INVALID_MESSAGE',
          'The background service returned an unexpected response.',
          {
            recoverable: true,
          },
        ),
      );
    }
  }

  private handlePortDisconnect(port: chrome.runtime.Port): void {
    if (this.port !== port) {
      return;
    }
    this.port = null;
    this.rejectAllPending(
      createAppError(
        'NO_RECEIVER',
        'The connection to the PixelSync background service was interrupted.',
        {
          recoverable: true,
        },
      ),
    );
    for (const listener of [...this.disconnectListeners]) {
      listener();
    }
  }

  private rejectPending(requestId: string, error: AppError): void {
    const pending = this.pending.get(requestId);
    if (pending === undefined) {
      return;
    }
    this.pending.delete(requestId);
    globalThis.clearTimeout(pending.timer);
    pending.reject(error);
  }

  private rejectAllPending(error: AppError): void {
    for (const [requestId, pending] of [...this.pending.entries()]) {
      this.pending.delete(requestId);
      globalThis.clearTimeout(pending.timer);
      pending.reject(error);
    }
  }
}
