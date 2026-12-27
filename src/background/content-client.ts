import { classifyContentMessageError } from '@/background/page-errors';
import { createAppError, isAppError } from '@/core/contracts/errors';
import { createRandomId } from '@/core/contracts/ids';
import {
  ActivateSessionResponseDataSchema,
  ContentClearSelectionResponseDataSchema,
  ContentConfirmPickerResponseDataSchema,
  ContentDesignInventoryResponseDataSchema,
  ContentAssetInventoryResponseDataSchema,
  ContentInspectElementResponseDataSchema,
  ContentPickerStateResponseDataSchema,
  ContentPickerStepResponseDataSchema,
  HandshakeResponseDataSchema,
  RawResponseEnvelopeSchema,
  ReleaseSessionResponseDataSchema,
  RenewLeaseResponseDataSchema,
  type ActivateSessionResponseData,
  type ClearSelectionResponseData,
  type ConfirmPickerResponseData,
  type ContentActivateSessionRequest,
  type ContentClearSelectionRequest,
  type ContentCommandRequest,
  type ContentConfirmPickerRequest,
  type ContentGetDesignInventoryRequest,
  type ContentGetAssetsInventoryRequest,
  type ContentHandshakeRequest,
  type ContentInspectElementRequest,
  type ContentReleaseRequest,
  type ContentRenewLeaseRequest,
  type ContentStartPickerRequest,
  type ContentStepPickerRequest,
  type ContentStopPickerRequest,
  type HandshakeResponseData,
  type InspectElementResponseData,
  type PickerStateResponseData,
  type PickerStepResponseData,
  type ReleaseSessionResponseData,
  type RenewLeaseResponseData,
} from '@/core/contracts/messages';
import type { DesignInventoryContract } from '@/core/contracts/design';
import type { AssetInventoryContract } from '@/core/contracts/assets';
import type { PickerDirection } from '@/core/domain/elements/element-inspection';
import { PROTOCOL_VERSION, REQUEST_TIMEOUT_MS } from '@/core/contracts/protocol';

export interface ContentScriptInjector {
  inject(tabId: number): Promise<void>;
}

/** Injects the separately bundled, classic-script `content.js` into the main frame. */
export class ChromeContentScriptInjector implements ContentScriptInjector {
  async inject(tabId: number): Promise<void> {
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: ['content.js'],
    });
  }
}

export interface ContentClient {
  handshake(tabId: number): Promise<HandshakeResponseData>;
  activateSession(
    tabId: number,
    sessionId: string,
    leaseTtlMs: number,
  ): Promise<ActivateSessionResponseData>;
  renewLease(tabId: number, sessionId: string, leaseTtlMs: number): Promise<RenewLeaseResponseData>;
  release(tabId: number, sessionId: string): Promise<ReleaseSessionResponseData>;
  startPicker(tabId: number, sessionId: string): Promise<PickerStateResponseData>;
  stopPicker(tabId: number, sessionId: string): Promise<PickerStateResponseData>;
  stepPicker(
    tabId: number,
    sessionId: string,
    direction: PickerDirection,
  ): Promise<PickerStepResponseData>;
  confirmPicker(tabId: number, sessionId: string): Promise<ConfirmPickerResponseData>;
  inspectElement(
    tabId: number,
    sessionId: string,
    elementId: string,
  ): Promise<InspectElementResponseData>;
  clearSelection(tabId: number, sessionId: string): Promise<ClearSelectionResponseData>;
  getDesignInventory(
    tabId: number,
    sessionId: string,
  ): Promise<{ inventory: DesignInventoryContract }>;
  getAssetInventory(
    tabId: number,
    sessionId: string,
  ): Promise<{ inventory: AssetInventoryContract }>;
  release(tabId: number, sessionId: string): Promise<ReleaseSessionResponseData>;
}

export interface ChromeContentClientOptions {
  readonly tabs?: Pick<typeof chrome.tabs, 'sendMessage'>;
  readonly requestTimeoutMs?: number;
}

/**
 * Sends typed content-script commands to frame 0 of a tab and validates every reply envelope.
 * Transport failures are normalized into AppError values that the session manager can act on.
 */
export class ChromeContentClient implements ContentClient {
  private readonly tabs: Pick<typeof chrome.tabs, 'sendMessage'>;
  private readonly requestTimeoutMs: number;

  constructor(options: ChromeContentClientOptions = {}) {
    this.tabs = options.tabs ?? chrome.tabs;
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  }

  handshake(tabId: number): Promise<HandshakeResponseData> {
    const requestId = createRandomId('req');
    const request: ContentHandshakeRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId,
      type: 'content/handshake',
      payload: {},
    };
    return this.send(tabId, request, (data) => HandshakeResponseDataSchema.parse(data));
  }

  activateSession(
    tabId: number,
    sessionId: string,
    leaseTtlMs: number,
  ): Promise<ActivateSessionResponseData> {
    const requestId = createRandomId('req');
    const request: ContentActivateSessionRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId,
      type: 'content/activate-session',
      payload: { sessionId, leaseTtlMs },
    };
    return this.send(tabId, request, (data) => ActivateSessionResponseDataSchema.parse(data));
  }

  renewLease(
    tabId: number,
    sessionId: string,
    leaseTtlMs: number,
  ): Promise<RenewLeaseResponseData> {
    const requestId = createRandomId('req');
    const request: ContentRenewLeaseRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId,
      type: 'content/renew-lease',
      payload: { sessionId, leaseTtlMs },
    };
    return this.send(tabId, request, (data) => RenewLeaseResponseDataSchema.parse(data));
  }

  release(tabId: number, sessionId: string): Promise<ReleaseSessionResponseData> {
    const requestId = createRandomId('req');
    const request: ContentReleaseRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId,
      type: 'content/release',
      payload: { sessionId },
    };
    return this.send(tabId, request, (data) => ReleaseSessionResponseDataSchema.parse(data));
  }

  startPicker(tabId: number, sessionId: string): Promise<PickerStateResponseData> {
    const request: ContentStartPickerRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/start-picker',
      payload: { sessionId },
    };
    return this.send(tabId, request, (data) => ContentPickerStateResponseDataSchema.parse(data));
  }

  stopPicker(tabId: number, sessionId: string): Promise<PickerStateResponseData> {
    const request: ContentStopPickerRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/stop-picker',
      payload: { sessionId },
    };
    return this.send(tabId, request, (data) => ContentPickerStateResponseDataSchema.parse(data));
  }

  stepPicker(
    tabId: number,
    sessionId: string,
    direction: PickerDirection,
  ): Promise<PickerStepResponseData> {
    const request: ContentStepPickerRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/step-picker',
      payload: { sessionId, direction },
    };
    return this.send(tabId, request, (data) => ContentPickerStepResponseDataSchema.parse(data));
  }

  confirmPicker(tabId: number, sessionId: string): Promise<ConfirmPickerResponseData> {
    const request: ContentConfirmPickerRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/confirm-picker',
      payload: { sessionId },
    };
    return this.send(tabId, request, (data) => ContentConfirmPickerResponseDataSchema.parse(data));
  }

  inspectElement(
    tabId: number,
    sessionId: string,
    elementId: string,
  ): Promise<InspectElementResponseData> {
    const request: ContentInspectElementRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/inspect-element',
      payload: { sessionId, elementId },
    };
    return this.send(tabId, request, (data) => ContentInspectElementResponseDataSchema.parse(data));
  }

  clearSelection(tabId: number, sessionId: string): Promise<ClearSelectionResponseData> {
    const request: ContentClearSelectionRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/clear-selection',
      payload: { sessionId },
    };
    return this.send(tabId, request, (data) => ContentClearSelectionResponseDataSchema.parse(data));
  }

  getDesignInventory(
    tabId: number,
    sessionId: string,
  ): Promise<{ inventory: DesignInventoryContract }> {
    const request: ContentGetDesignInventoryRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/get-design-inventory',
      payload: { sessionId },
    };
    return this.send(tabId, request, (data) =>
      ContentDesignInventoryResponseDataSchema.parse(data),
    );
  }

  getAssetInventory(
    tabId: number,
    sessionId: string,
  ): Promise<{ inventory: AssetInventoryContract }> {
    const request: ContentGetAssetsInventoryRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/get-assets-inventory',
      payload: { sessionId },
    };
    return this.send(tabId, request, (data) => ContentAssetInventoryResponseDataSchema.parse(data));
  }

  private async send<T>(
    tabId: number,
    request: ContentCommandRequest,
    validateData: (data: unknown) => T,
  ): Promise<T> {
    let timer: ReturnType<typeof globalThis.setTimeout> | null = null;
    try {
      const raw: unknown = await Promise.race([
        this.tabs.sendMessage(tabId, request, { frameId: 0 }),
        new Promise<never>((_resolve, reject) => {
          timer = globalThis.setTimeout(() => {
            reject(
              createAppError('TIMEOUT', 'The page did not respond in time.', { recoverable: true }),
            );
          }, this.requestTimeoutMs);
        }),
      ]);

      const parsed = RawResponseEnvelopeSchema.safeParse(raw);
      if (!parsed.success || parsed.data.requestId !== request.requestId) {
        throw createAppError('INVALID_MESSAGE', 'The page returned an invalid response.', {
          recoverable: true,
        });
      }
      if (!parsed.data.ok) {
        throw parsed.data.error;
      }
      try {
        return validateData(parsed.data.data);
      } catch {
        throw createAppError('INVALID_MESSAGE', 'The page returned an unexpected response.', {
          recoverable: true,
        });
      }
    } catch (error) {
      if (isAppError(error)) {
        throw error;
      }
      throw classifyContentMessageError(error);
    } finally {
      if (timer !== null) {
        globalThis.clearTimeout(timer);
      }
    }
  }
}
