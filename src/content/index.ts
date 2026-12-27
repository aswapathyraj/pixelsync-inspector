import { SessionLease } from '@/content/session-lease';
import { createAppError } from '@/core/contracts/errors';
import { createRandomId } from '@/core/contracts/ids';
import {
  createErrorResponse,
  createSuccessResponse,
  extractRequestId,
  parseContentCommandRequest,
  type ContentCommandRequest,
  type ContentLeaseExpiredRequest,
  type ResponseEnvelope,
} from '@/core/contracts/messages';
import { PROTOCOL_VERSION } from '@/core/contracts/protocol';
import { toPageIdentity } from '@/core/domain/elements/page-identity';

const RUNTIME_GUARD = Symbol.for('pixelsync.inspector.content.runtime');

// Re-injection (for example after a service worker wake-up) reuses the existing runtime.
if (Reflect.get(globalThis, RUNTIME_GUARD) !== true) {
  Reflect.set(globalThis, RUNTIME_GUARD, true);
  installContentRuntime();
}

function installContentRuntime(): void {
  const instanceId = createRandomId('inst');
  const documentId = createRandomId('doc');

  const reportLeaseExpired = (sessionId: string): void => {
    const request: ContentLeaseExpiredRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/report-lease-expired',
      payload: { sessionId, instanceId, documentId },
    };
    void chrome.runtime.sendMessage(request).catch(() => undefined);
  };

  const lease = new SessionLease(reportLeaseExpired);

  chrome.runtime.onMessage.addListener(
    (
      raw: unknown,
      sender: chrome.runtime.MessageSender,
      sendResponse: (response: unknown) => void,
    ): boolean | undefined => {
      // Only the extension's own service worker / extension pages may command this runtime.
      if (sender.id !== chrome.runtime.id || sender.tab !== undefined) {
        return undefined;
      }

      const request = parseContentCommandRequest(raw);
      if (request === null) {
        const requestId = extractRequestId(raw);
        if (requestId === null) {
          return undefined;
        }
        sendResponse(
          createErrorResponse(
            requestId,
            createAppError('INVALID_MESSAGE', 'The content runtime received an invalid command.'),
          ),
        );
        return false;
      }

      sendResponse(handleCommand(request, lease, instanceId, documentId));
      return false;
    },
  );
}

function handleCommand(
  request: ContentCommandRequest,
  lease: SessionLease,
  instanceId: string,
  documentId: string,
): ResponseEnvelope<unknown> {
  switch (request.type) {
    case 'content/handshake': {
      const page = toPageIdentity(globalThis.location.href, document.title);
      if (page === null) {
        return createErrorResponse(
          request.requestId,
          createAppError('UNSUPPORTED_PAGE', 'This page cannot be inspected by PixelSync.'),
        );
      }
      return createSuccessResponse(request.requestId, { instanceId, documentId, page });
    }
    case 'content/activate-session': {
      lease.activate(request.payload.sessionId, request.payload.leaseTtlMs);
      return createSuccessResponse(request.requestId, { active: true as const });
    }
    case 'content/renew-lease': {
      const renewed = lease.renew(request.payload.sessionId, request.payload.leaseTtlMs);
      if (!renewed) {
        return createErrorResponse(
          request.requestId,
          createAppError('STALE_SESSION', 'The inspection lease is no longer active.', {
            recoverable: true,
          }),
        );
      }
      return createSuccessResponse(request.requestId, { renewed: true as const });
    }
    case 'content/release': {
      // No-op when the session ID does not match the active lease.
      lease.release(request.payload.sessionId);
      return createSuccessResponse(request.requestId, { released: true as const });
    }
    default: {
      return createErrorResponse(
        request.requestId,
        createAppError('INVALID_MESSAGE', 'The content runtime does not support this command.'),
      );
    }
  }
}
