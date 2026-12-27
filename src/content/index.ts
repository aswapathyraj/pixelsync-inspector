import { handleContentCommand, type ContentCommandContext } from '@/content/command-handler';
import { ElementInspector } from '@/content/element-inspector';
import { SessionLease } from '@/content/session-lease';
import { createAppError } from '@/core/contracts/errors';
import { createRandomId } from '@/core/contracts/ids';
import type { InspectorSelectionState } from '@/core/contracts/inspector';
import {
  createErrorResponse,
  extractRequestId,
  parseContentCommandRequest,
  type ContentLeaseExpiredRequest,
  type ContentReportSelectionRequest,
} from '@/core/contracts/messages';
import { PROTOCOL_VERSION } from '@/core/contracts/protocol';

const RUNTIME_GUARD = Symbol.for('pixelsync.inspector.content.runtime');

// Re-injection (for example after a service worker wake-up) reuses the existing runtime.
if (Reflect.get(globalThis, RUNTIME_GUARD) !== true) {
  Reflect.set(globalThis, RUNTIME_GUARD, true);
  installContentRuntime();
}

function installContentRuntime(): void {
  const instanceId = createRandomId('inst');
  const documentId = createRandomId('doc');

  let lease: SessionLease | null = null;

  const reportSelection = (state: InspectorSelectionState): void => {
    const sessionId = lease?.activeSessionId ?? null;
    if (sessionId === null) {
      return;
    }
    const request: ContentReportSelectionRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/report-selection',
      payload: {
        sessionId,
        instanceId,
        documentId,
        picking: state.picking,
        selection: state.selection,
      },
    };
    void chrome.runtime.sendMessage(request).catch(() => undefined);
  };

  const inspector = new ElementInspector({
    document,
    onSelectionChange: reportSelection,
  });

  const reportLeaseExpired = (sessionId: string): void => {
    inspector.reset();
    const request: ContentLeaseExpiredRequest = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: createRandomId('req'),
      type: 'content/report-lease-expired',
      payload: { sessionId, instanceId, documentId },
    };
    void chrome.runtime.sendMessage(request).catch(() => undefined);
  };

  lease = new SessionLease(reportLeaseExpired);
  const commandContext: ContentCommandContext = {
    lease,
    inspector,
    instanceId,
    documentId,
  };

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

      sendResponse(handleContentCommand(request, commandContext));
      return false;
    },
  );
}
