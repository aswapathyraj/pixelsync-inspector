// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { handleContentCommand } from '@/content/command-handler';
import { ElementInspector } from '@/content/element-inspector';
import { SessionLease } from '@/content/session-lease';
import { createRandomId } from '@/core/contracts/ids';
import type { ContentCommandRequest } from '@/core/contracts/messages';
import { PROTOCOL_VERSION } from '@/core/contracts/protocol';

const SESSION_ID = 'sess_0123456789abcdef01234567';
const OTHER_SESSION_ID = 'sess_aaaaaaaaaaaaaaaaaaaaaaaa';
const INSTANCE_ID = 'inst_0123456789abcdef01234567';
const DOCUMENT_ID = 'doc_0123456789abcdef01234567';

function req<TType extends ContentCommandRequest['type']>(
  type: TType,
  payload: Extract<ContentCommandRequest, { type: TType }>['payload'],
): ContentCommandRequest {
  return {
    protocolVersion: PROTOCOL_VERSION,
    kind: 'request',
    requestId: createRandomId('req'),
    type,
    payload,
  } as ContentCommandRequest;
}

function makeContext() {
  const expired = vi.fn();
  const lease = new SessionLease(expired);
  const inspector = new ElementInspector({ document });
  return { lease, inspector, instanceId: INSTANCE_ID, documentId: DOCUMENT_ID, expired };
}

describe('handleContentCommand', () => {
  it('returns a handshake response for supported pages', () => {
    document.title = 'Fixture';
    const ctx = makeContext();
    const response = handleContentCommand(req('content/handshake', {}), ctx) as {
      ok: boolean;
      data: { instanceId: string; documentId: string; page: { title: string } };
    };
    expect(response.ok).toBe(true);
    expect(response.data.instanceId).toBe(INSTANCE_ID);
    expect(response.data.documentId).toBe(DOCUMENT_ID);
    expect(response.data.page.title).toBe('Fixture');
  });

  it('rejects inspector commands when there is no active lease', () => {
    const ctx = makeContext();
    const response = handleContentCommand(
      req('content/start-picker', { sessionId: SESSION_ID }),
      ctx,
    ) as {
      ok: boolean;
      error: { code: string };
    };
    expect(response.ok).toBe(false);
    expect(response.error.code).toBe('STALE_SESSION');
  });

  it('activates a lease, supports picker commands, and releases/clears state', () => {
    document.body.innerHTML = '<button id="cta">Go</button>';
    const ctx = makeContext();

    const activated = handleContentCommand(
      req('content/activate-session', { sessionId: SESSION_ID, leaseTtlMs: 6000 }),
      ctx,
    ) as { ok: boolean; data: { active: boolean } };
    expect(activated).toEqual(expect.objectContaining({ ok: true, data: { active: true } }));
    expect(ctx.lease.activeSessionId).toBe(SESSION_ID);

    const started = handleContentCommand(
      req('content/start-picker', { sessionId: SESSION_ID }),
      ctx,
    ) as {
      ok: boolean;
      data: { picking: boolean; candidate: { tagName: string } | null };
    };
    expect(started.ok).toBe(true);
    expect(started.data.picking).toBe(true);
    expect(started.data.candidate?.tagName).toBe('body');

    const stepped = handleContentCommand(
      req('content/step-picker', { sessionId: SESSION_ID, direction: 'first-child' }),
      ctx,
    ) as { ok: boolean; data: { candidate: { tagName: string; domId: string | null } | null } };
    expect(stepped.ok).toBe(true);
    expect(stepped.data.candidate).toMatchObject({ tagName: 'button', domId: 'cta' });

    const confirmed = handleContentCommand(
      req('content/confirm-picker', { sessionId: SESSION_ID }),
      ctx,
    ) as {
      ok: boolean;
      data: { picking: boolean; selection: { tagName: string; domId: string | null } };
    };
    expect(confirmed.ok).toBe(true);
    expect(confirmed.data.picking).toBe(false);
    expect(confirmed.data.selection).toMatchObject({ tagName: 'button', domId: 'cta' });

    const cleared = handleContentCommand(
      req('content/clear-selection', { sessionId: SESSION_ID }),
      ctx,
    ) as {
      ok: boolean;
      data: { cleared: boolean };
    };
    expect(cleared).toEqual(expect.objectContaining({ ok: true, data: { cleared: true } }));

    const released = handleContentCommand(
      req('content/release', { sessionId: SESSION_ID }),
      ctx,
    ) as {
      ok: boolean;
      data: { released: boolean };
    };
    expect(released).toEqual(expect.objectContaining({ ok: true, data: { released: true } }));
    expect(ctx.lease.activeSessionId).toBeNull();
  });

  it('rejects mismatched session commands but allows idempotent release for another session', () => {
    const ctx = makeContext();
    handleContentCommand(
      req('content/activate-session', { sessionId: SESSION_ID, leaseTtlMs: 6000 }),
      ctx,
    );

    const mismatch = handleContentCommand(
      req('content/start-picker', { sessionId: OTHER_SESSION_ID }),
      ctx,
    ) as {
      ok: boolean;
      error: { code: string };
    };
    expect(mismatch.ok).toBe(false);
    expect(mismatch.error.code).toBe('STALE_SESSION');

    const releaseOther = handleContentCommand(
      req('content/release', { sessionId: OTHER_SESSION_ID }),
      ctx,
    ) as {
      ok: boolean;
      data: { released: boolean };
    };
    expect(releaseOther.ok).toBe(true);
    expect(ctx.lease.activeSessionId).toBe(SESSION_ID);
  });

  it('maps detached inspect targets to ELEMENT_DETACHED', () => {
    const ctx = makeContext();
    handleContentCommand(
      req('content/activate-session', { sessionId: SESSION_ID, leaseTtlMs: 6000 }),
      ctx,
    );
    const response = handleContentCommand(
      req('content/inspect-element', {
        sessionId: SESSION_ID,
        elementId: 'el_000000000000000000000001',
      }),
      ctx,
    ) as { ok: boolean; error: { code: string; recoverable: boolean } };
    expect(response.ok).toBe(false);
    expect(response.error.code).toBe('ELEMENT_DETACHED');
    expect(response.error.recoverable).toBe(true);
  });

  it('returns a design inventory for the active session', () => {
    document.body.innerHTML =
      '<main style="color: rgb(10, 20, 30); margin-top: 8px;"><p style="font-size: 16px;">Hello</p></main>';
    const ctx = makeContext();
    handleContentCommand(
      req('content/activate-session', { sessionId: SESSION_ID, leaseTtlMs: 6000 }),
      ctx,
    );

    const response = handleContentCommand(
      req('content/get-design-inventory', { sessionId: SESSION_ID }),
      ctx,
    ) as {
      ok: boolean;
      data: {
        inventory: {
          scannedElements: number;
          colors: unknown[];
          typography: unknown[];
          spacing: unknown[];
        };
      };
    };

    expect(response.ok).toBe(true);
    expect(response.data.inventory.scannedElements).toBeGreaterThan(0);
    expect(response.data.inventory.colors.length).toBeGreaterThan(0);
    expect(Array.isArray(response.data.inventory.typography)).toBe(true);
    expect(Array.isArray(response.data.inventory.spacing)).toBe(true);
  });

  it('rejects design inventory when session is stale', () => {
    const ctx = makeContext();
    handleContentCommand(
      req('content/activate-session', { sessionId: SESSION_ID, leaseTtlMs: 6000 }),
      ctx,
    );
    const response = handleContentCommand(
      req('content/get-design-inventory', { sessionId: OTHER_SESSION_ID }),
      ctx,
    ) as { ok: boolean; error: { code: string } };
    expect(response.ok).toBe(false);
    expect(response.error.code).toBe('STALE_SESSION');
  });

  it('renews only the active lease', () => {
    const ctx = makeContext();
    handleContentCommand(
      req('content/activate-session', { sessionId: SESSION_ID, leaseTtlMs: 6000 }),
      ctx,
    );
    const renewed = handleContentCommand(
      req('content/renew-lease', { sessionId: SESSION_ID, leaseTtlMs: 6000 }),
      ctx,
    ) as { ok: boolean; data: { renewed: boolean } };
    expect(renewed).toEqual(expect.objectContaining({ ok: true, data: { renewed: true } }));

    const stale = handleContentCommand(
      req('content/renew-lease', { sessionId: OTHER_SESSION_ID, leaseTtlMs: 6000 }),
      ctx,
    ) as { ok: boolean; error: { code: string } };
    expect(stale.ok).toBe(false);
    expect(stale.error.code).toBe('STALE_SESSION');
  });
});
