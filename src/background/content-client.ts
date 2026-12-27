import { classifyContentMessageError } from '@/background/page-errors';
import { createAppError, isAppError } from '@/core/contracts/errors';
import { createRandomId } from '@/core/contracts/ids';
import {
  ActivateSessionResponseDataSchema,
  HandshakeResponseDataSchema,
  RawResponseEnvelopeSchema,
  ReleaseSessionResponseDataSchema,
  RenewLeaseResponseDataSchema,
  type ActivateSessionResponseData,
  type ContentActivateSessionRequest,
  type ContentCommandRequest,
  type ContentHandshakeRequest,
  type ContentReleaseRequest,
  type ContentRenewLeaseRequest,
  type HandshakeResponseData,
  type ReleaseSessionResponseData,
  type RenewLeaseResponseData,
} from '@/core/contracts/messages';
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
