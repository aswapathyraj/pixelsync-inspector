import { scanAssetInventory } from '@/content/asset-scanner';
import { scanDesignInventory } from '@/content/design-scanner';
import type { ElementInspector } from '@/content/element-inspector';
import type { SessionLease } from '@/content/session-lease';
import { createAppError, isAppError } from '@/core/contracts/errors';
import {
  createErrorResponse,
  createSuccessResponse,
  type ContentCommandRequest,
  type ResponseEnvelope,
} from '@/core/contracts/messages';
import { toPageIdentity } from '@/core/domain/elements/page-identity';

export interface ContentCommandContext {
  readonly lease: SessionLease;
  readonly inspector: ElementInspector;
  readonly instanceId: string;
  readonly documentId: string;
}

type SessionScopedRequest = Extract<
  ContentCommandRequest,
  {
    type:
      | 'content/start-picker'
      | 'content/stop-picker'
      | 'content/step-picker'
      | 'content/confirm-picker'
      | 'content/inspect-element'
      | 'content/clear-selection'
      | 'content/get-design-inventory'
      | 'content/get-assets-inventory';
  }
>;

function runSessionCommand<T>(
  request: SessionScopedRequest,
  lease: SessionLease,
  run: () => T,
): ResponseEnvelope<T> {
  if (!lease.isActive(request.payload.sessionId)) {
    return createErrorResponse(
      request.requestId,
      createAppError('STALE_SESSION', 'The inspection lease is no longer active.', {
        recoverable: true,
      }),
    );
  }
  try {
    return createSuccessResponse(request.requestId, run());
  } catch (error) {
    if (isAppError(error)) {
      return createErrorResponse(request.requestId, error);
    }
    return createErrorResponse(
      request.requestId,
      createAppError('INTERNAL_ERROR', 'The element inspector could not complete the request.'),
    );
  }
}

/**
 * Dispatches one validated content command. Session-scoped inspector commands require the
 * active lease; activating, releasing, or expiring the lease resets all inspector state.
 */
export function handleContentCommand(
  request: ContentCommandRequest,
  context: ContentCommandContext,
): ResponseEnvelope<unknown> {
  const { lease, inspector, instanceId, documentId } = context;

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
      inspector.reset();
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
      if (lease.release(request.payload.sessionId)) {
        inspector.reset();
      }
      return createSuccessResponse(request.requestId, { released: true as const });
    }
    case 'content/start-picker':
      return runSessionCommand(request, lease, () => inspector.startPicker());
    case 'content/stop-picker':
      return runSessionCommand(request, lease, () => inspector.stopPicker());
    case 'content/step-picker':
      return runSessionCommand(request, lease, () =>
        inspector.stepPicker(request.payload.direction),
      );
    case 'content/confirm-picker':
      return runSessionCommand(request, lease, () => inspector.confirmPicker());
    case 'content/inspect-element':
      return runSessionCommand(request, lease, () =>
        inspector.inspectElement(request.payload.elementId),
      );
    case 'content/clear-selection':
      return runSessionCommand(request, lease, () => inspector.clearSelection());
    case 'content/get-design-inventory':
      return runSessionCommand(request, lease, () => ({
        inventory: scanDesignInventory(document),
      }));
    case 'content/get-assets-inventory':
      return runSessionCommand(request, lease, () => ({
        inventory: scanAssetInventory(document),
      }));
  }
}
