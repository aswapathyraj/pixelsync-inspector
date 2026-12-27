import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ChromeContentClient,
  ChromeContentScriptInjector,
  type ChromeContentClientOptions,
} from '@/background/content-client';
import { createAppError } from '@/core/contracts/errors';
import { createRandomId } from '@/core/contracts/ids';
import {
  createErrorResponse,
  createSuccessResponse,
  type ContentCommandRequest,
} from '@/core/contracts/messages';

const INSTANCE_ID = 'inst_0123456789abcdef01234567';
const DOCUMENT_ID = 'doc_0123456789abcdef01234567';
const PAGE = {
  url: 'https://example.com/docs',
  origin: 'https://example.com',
  pathname: '/docs',
  title: 'Docs',
};

type SendMessage = NonNullable<ChromeContentClientOptions['tabs']>['sendMessage'];

function createTabs(sendMessage: SendMessage) {
  return { sendMessage } as unknown as Pick<typeof chrome.tabs, 'sendMessage'>;
}

function captureRequests() {
  const requests: ContentCommandRequest[] = [];
  const sendMessage = vi.fn(async (_tabId: number, message: unknown): Promise<unknown> => {
    requests.push(message as ContentCommandRequest);
    return undefined;
  });
  return { requests, sendMessage };
}

describe('ChromeContentScriptInjector', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('injects content.js into the main frame of the tab', async () => {
    const executeScript = vi.fn(async () => undefined);
    vi.stubGlobal('chrome', { scripting: { executeScript } });
    const injector = new ChromeContentScriptInjector();
    await injector.inject(42);
    expect(executeScript).toHaveBeenCalledWith({
      target: { tabId: 42, frameIds: [0] },
      files: ['content.js'],
    });
  });

  it('propagates injection failures to the caller', async () => {
    const executeScript = vi.fn(() =>
      Promise.reject(new Error('Cannot access contents of the page')),
    );
    vi.stubGlobal('chrome', { scripting: { executeScript } });
    const injector = new ChromeContentScriptInjector();
    await expect(injector.inject(42)).rejects.toThrow('Cannot access contents of the page');
  });
});

describe('ChromeContentClient', () => {
  it('sends a handshake envelope and validates the reply', async () => {
    const sendMessage = vi.fn(async (_tabId: number, request: ContentCommandRequest) => {
      expect(request.type).toBe('content/handshake');
      expect(request.payload).toEqual({});
      return createSuccessResponse(request.requestId, {
        instanceId: INSTANCE_ID,
        documentId: DOCUMENT_ID,
        page: PAGE,
      });
    });
    const client = new ChromeContentClient({ tabs: createTabs(sendMessage) });

    const result = await client.handshake(101);

    expect(sendMessage).toHaveBeenCalledWith(101, expect.any(Object), { frameId: 0 });
    expect(result).toEqual({ instanceId: INSTANCE_ID, documentId: DOCUMENT_ID, page: PAGE });
    expect(result).not.toBeUndefined();
  });

  it('sends activate-session, renew-lease, and release envelopes', async () => {
    const { requests, sendMessage } = captureRequests();
    sendMessage.mockImplementation(async (_tabId: number, message: unknown) => {
      const request = message as ContentCommandRequest;
      requests.push(request);
      switch (request.type) {
        case 'content/activate-session':
          return createSuccessResponse(request.requestId, { active: true });
        case 'content/renew-lease':
          return createSuccessResponse(request.requestId, { renewed: true });
        case 'content/release':
          return createSuccessResponse(request.requestId, { released: true });
        default:
          throw new Error(`Unexpected command ${request.type}`);
      }
    });
    const client = new ChromeContentClient({ tabs: createTabs(sendMessage) });
    const sessionId = createRandomId('sess');

    await expect(client.activateSession(101, sessionId, 6000)).resolves.toEqual({ active: true });
    await expect(client.renewLease(101, sessionId, 3000)).resolves.toEqual({ renewed: true });
    await expect(client.release(101, sessionId)).resolves.toEqual({ released: true });

    expect(requests.map((request) => request.type)).toEqual([
      'content/activate-session',
      'content/renew-lease',
      'content/release',
    ]);
    expect(requests[0]).toMatchObject({
      protocolVersion: 1,
      kind: 'request',
      payload: { sessionId, leaseTtlMs: 6000 },
    });
    expect(requests[1]).toMatchObject({ payload: { sessionId, leaseTtlMs: 3000 } });
    expect(requests[2]).toMatchObject({ payload: { sessionId } });
    for (const request of requests) {
      expect(request.requestId).toMatch(/^req_[0-9a-f]{24}$/);
    }
  });

  it('fails when the tab returns an error envelope', async () => {
    const error = createAppError('STALE_SESSION', 'Lease is gone.');
    const sendMessage = vi.fn(async (_tabId: number, request: ContentCommandRequest) =>
      createErrorResponse(request.requestId, error),
    );
    const client = new ChromeContentClient({ tabs: createTabs(sendMessage) });
    await expect(client.renewLease(101, createRandomId('sess'), 6000)).rejects.toEqual(error);
  });

  it('rejects invalid response envelopes', async () => {
    const sendMessage = vi.fn(async () => 'not-an-envelope');
    const client = new ChromeContentClient({ tabs: createTabs(sendMessage) });
    await expect(client.handshake(101)).rejects.toMatchObject({
      code: 'INVALID_MESSAGE',
      message: 'The page returned an invalid response.',
    });
  });

  it('rejects responses whose request id does not match', async () => {
    const sendMessage = vi.fn(async (_tabId: number, _request: ContentCommandRequest) =>
      createSuccessResponse(createRandomId('req'), {
        instanceId: INSTANCE_ID,
        documentId: DOCUMENT_ID,
        page: PAGE,
      }),
    );
    const client = new ChromeContentClient({ tabs: createTabs(sendMessage) });
    await expect(client.handshake(101)).rejects.toMatchObject({
      code: 'INVALID_MESSAGE',
      message: 'The page returned an invalid response.',
    });
  });

  it('rejects success envelopes whose data fails schema validation', async () => {
    const sendMessage = vi.fn(async (_tabId: number, request: ContentCommandRequest) =>
      createSuccessResponse(request.requestId, { active: false }),
    );
    const client = new ChromeContentClient({ tabs: createTabs(sendMessage) });
    await expect(client.activateSession(101, createRandomId('sess'), 6000)).rejects.toMatchObject({
      code: 'INVALID_MESSAGE',
      message: 'The page returned an unexpected response.',
    });
  });

  it('normalizes missing-receiver transport errors', async () => {
    const sendMessage = vi.fn(() =>
      Promise.reject(new Error('Could not establish connection. Receiving end does not exist.')),
    );
    const client = new ChromeContentClient({ tabs: createTabs(sendMessage) });
    await expect(client.handshake(101)).rejects.toMatchObject({
      code: 'NO_RECEIVER',
      message: 'The page is not responding. Reload it and try again.',
    });
  });

  it('normalizes unknown transport errors', async () => {
    const sendMessage = vi.fn(() => Promise.reject('odd failure'));
    const client = new ChromeContentClient({ tabs: createTabs(sendMessage) });
    await expect(client.handshake(101)).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'The page could not be reached.',
    });
  });

  describe('timeouts', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('times out when the page never responds', async () => {
      const sendMessage = vi.fn(() => new Promise<never>(() => undefined));
      const client = new ChromeContentClient({
        tabs: createTabs(sendMessage),
        requestTimeoutMs: 250,
      });
      const pending = client.handshake(101);
      const expectation = expect(pending).rejects.toMatchObject({
        code: 'TIMEOUT',
        message: 'The page did not respond in time.',
      });
      await vi.advanceTimersByTimeAsync(250);
      await expectation;
    });

    it('clears the timeout once the page responds', async () => {
      const sendMessage = vi.fn(async (_tabId: number, request: ContentCommandRequest) =>
        createSuccessResponse(request.requestId, {
          instanceId: INSTANCE_ID,
          documentId: DOCUMENT_ID,
          page: PAGE,
        }),
      );
      const client = new ChromeContentClient({
        tabs: createTabs(sendMessage),
        requestTimeoutMs: 250,
      });
      await expect(client.handshake(101)).resolves.toMatchObject({ instanceId: INSTANCE_ID });
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
