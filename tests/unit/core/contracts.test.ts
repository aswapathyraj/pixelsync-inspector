import { describe, expect, it } from 'vitest';
import { AppErrorSchema, createAppError } from '@/core/contracts/errors';
import {
  createRandomId,
  DocumentIdSchema,
  ElementIdSchema,
  InstanceIdSchema,
  RequestIdSchema,
  SessionIdSchema,
} from '@/core/contracts/ids';
import {
  ActionInvokedSignalSchema,
  ContentCommandRequestSchema,
  ContentLeaseExpiredRequestSchema,
  ContentReportSelectionRequestSchema,
  createActionInvokedSignal,
  createErrorResponse,
  createSuccessResponse,
  ErrorResponseEnvelopeSchema,
  extractRequestId,
  HandshakeResponseDataSchema,
  InspectorSelectionEventSchema,
  PANEL_RESPONSE_DATA_SCHEMAS,
  PanelRequestSchema,
  parseContentCommandRequest,
  parseContentLeaseExpiredRequest,
  parseContentReportSelectionRequest,
  parsePanelRequest,
  RawResponseEnvelopeSchema,
  ServerEventSchema,
  SessionResetEventSchema,
  SessionStartRequestSchema,
} from '@/core/contracts/messages';
import { PageIdentitySchema } from '@/core/contracts/page';
import { ELEMENT_ID, makeElementSnapshot } from '../../fixtures/element';
import { PROTOCOL_VERSION } from '@/core/contracts/protocol';
import {
  DEFAULT_SETTINGS,
  SETTINGS_SCHEMA_VERSION,
  SETTINGS_STORAGE_KEY,
  SettingsSchema,
  STORAGE_QUOTA_BYTES,
  ThemeSchema,
} from '@/core/contracts/settings';

const ids = {
  req: createRandomId('req'),
  sess: createRandomId('sess'),
  inst: createRandomId('inst'),
  doc: createRandomId('doc'),
  el: createRandomId('el'),
};

const page = {
  url: 'https://example.com/docs',
  origin: 'https://example.com',
  pathname: '/docs',
  title: 'Docs',
};

describe('contract identifiers', () => {
  it('generates prefixed random identifiers with the expected shape', () => {
    for (const prefix of ['req', 'sess', 'inst', 'doc', 'el'] as const) {
      const id = createRandomId(prefix);
      expect(id).toMatch(new RegExp(`^${prefix}_[0-9a-f]{24}$`));
    }
    expect(createRandomId('req')).not.toBe(createRandomId('req'));
  });

  it('validates prefixes strictly', () => {
    expect(RequestIdSchema.safeParse(ids.req).success).toBe(true);
    expect(SessionIdSchema.safeParse(ids.sess).success).toBe(true);
    expect(InstanceIdSchema.safeParse(ids.inst).success).toBe(true);
    expect(DocumentIdSchema.safeParse(ids.doc).success).toBe(true);
    expect(ElementIdSchema.safeParse(ids.el).success).toBe(true);
    expect(ElementIdSchema.safeParse(ELEMENT_ID).success).toBe(true);

    expect(RequestIdSchema.safeParse(ids.sess).success).toBe(false);
    expect(SessionIdSchema.safeParse(ids.req).success).toBe(false);
    expect(InstanceIdSchema.safeParse(ids.doc).success).toBe(false);
    expect(DocumentIdSchema.safeParse(ids.inst).success).toBe(false);
    expect(ElementIdSchema.safeParse(ids.sess).success).toBe(false);
    expect(ElementIdSchema.safeParse(ids.doc).success).toBe(false);
    expect(RequestIdSchema.safeParse('req_short').success).toBe(false);
    expect(RequestIdSchema.safeParse('req_GGGGGGGGGGGGGGGGGGGGGGGG').success).toBe(false);
    expect(RequestIdSchema.safeParse(42).success).toBe(false);
  });
});

describe('settings contracts', () => {
  it('exposes versioned settings defaults', () => {
    expect(SETTINGS_STORAGE_KEY).toBe('pixelsync.settings');
    expect(SETTINGS_SCHEMA_VERSION).toBe(1);
    expect(STORAGE_QUOTA_BYTES).toBe(10_485_760);
    expect(DEFAULT_SETTINGS).toEqual({ schemaVersion: 1, theme: 'dark' });
    expect(SettingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(SettingsSchema.safeParse({ schemaVersion: 2, theme: 'dark' }).success).toBe(false);
    expect(SettingsSchema.safeParse({ schemaVersion: 1, theme: 'sepia' }).success).toBe(false);
    expect(SettingsSchema.safeParse({ schemaVersion: 1, theme: 'dark', extra: true }).success).toBe(
      false,
    );
    expect(ThemeSchema.options).toEqual(['dark', 'light']);
  });
});

describe('page identity schema', () => {
  it('accepts valid http(s) identities and rejects invalid ones', () => {
    expect(PageIdentitySchema.parse(page)).toEqual(page);
    expect(PageIdentitySchema.safeParse({ ...page, url: 'chrome://extensions' }).success).toBe(
      false,
    );
    expect(PageIdentitySchema.safeParse({ ...page, origin: 'file:///tmp' }).success).toBe(false);
    expect(PageIdentitySchema.safeParse({ ...page, url: 'not-a-url' }).success).toBe(false);
    expect(PageIdentitySchema.safeParse({ ...page, pathname: '' }).success).toBe(false);
    expect(PageIdentitySchema.safeParse({ ...page, title: '' }).success).toBe(false);
    expect(
      PageIdentitySchema.safeParse({ ...page, url: `https://example.com/${'a'.repeat(600)}` })
        .success,
    ).toBe(false);
  });
});

describe('message contracts', () => {
  it('parses panel requests', () => {
    const start = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: ids.req,
      type: 'session/start',
      payload: { windowId: 7 },
    };
    const heartbeat = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: ids.req,
      type: 'session/heartbeat',
      payload: { sessionId: ids.sess },
    };
    expect(parsePanelRequest(start)).toEqual(start);
    expect(parsePanelRequest(heartbeat)).toEqual(heartbeat);
    expect(PanelRequestSchema.safeParse({ ...start, payload: { windowId: 0 } }).success).toBe(
      false,
    );
    expect(PanelRequestSchema.safeParse({ ...start, payload: { windowId: 1.5 } }).success).toBe(
      false,
    );
    expect(PanelRequestSchema.safeParse({ ...start, extra: true }).success).toBe(false);
    expect(SessionStartRequestSchema.safeParse({ ...start, type: 'session/nope' }).success).toBe(
      false,
    );
    expect(parsePanelRequest({ ...start, protocolVersion: 2 })).toBeNull();
    expect(parsePanelRequest({ ...heartbeat, payload: { sessionId: ids.req } })).toBeNull();
    expect(parsePanelRequest(null)).toBeNull();
  });

  it('parses inspector panel requests', () => {
    const base = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: ids.req,
    };
    const requests = [
      { ...base, type: 'inspector/start-picker', payload: { sessionId: ids.sess } },
      { ...base, type: 'inspector/stop-picker', payload: { sessionId: ids.sess } },
      {
        ...base,
        type: 'inspector/step-picker',
        payload: { sessionId: ids.sess, direction: 'next-sibling' },
      },
      { ...base, type: 'inspector/confirm-picker', payload: { sessionId: ids.sess } },
      {
        ...base,
        type: 'inspector/inspect-element',
        payload: { sessionId: ids.sess, elementId: ids.el },
      },
      { ...base, type: 'inspector/clear-selection', payload: { sessionId: ids.sess } },
    ];
    for (const request of requests) {
      expect(parsePanelRequest(request)).toEqual(request);
    }
    expect(
      PanelRequestSchema.safeParse({
        ...base,
        type: 'inspector/step-picker',
        payload: { sessionId: ids.sess, direction: 'sideways' },
      }).success,
    ).toBe(false);
    expect(
      PanelRequestSchema.safeParse({
        ...base,
        type: 'inspector/inspect-element',
        payload: { sessionId: ids.sess, elementId: ids.sess },
      }).success,
    ).toBe(false);
    expect(
      PanelRequestSchema.safeParse({
        ...base,
        type: 'inspector/clear-selection',
        payload: { sessionId: ids.sess, extra: true },
      }).success,
    ).toBe(false);
  });

  it('parses content commands', () => {
    const base = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: ids.req,
    };
    const handshake = { ...base, type: 'content/handshake', payload: {} };
    const activate = {
      ...base,
      type: 'content/activate-session',
      payload: { sessionId: ids.sess, leaseTtlMs: 6000 },
    };
    const renew = {
      ...base,
      type: 'content/renew-lease',
      payload: { sessionId: ids.sess, leaseTtlMs: 250 },
    };
    const release = {
      ...base,
      type: 'content/release',
      payload: { sessionId: ids.sess },
    };

    for (const request of [handshake, activate, renew, release]) {
      expect(parseContentCommandRequest(request)).toEqual(request);
    }
    expect(ContentCommandRequestSchema.safeParse(handshake).success).toBe(true);
    expect(
      ContentCommandRequestSchema.safeParse({
        ...activate,
        payload: { sessionId: ids.sess, leaseTtlMs: 249 },
      }).success,
    ).toBe(false);
    expect(
      ContentCommandRequestSchema.safeParse({
        ...activate,
        payload: { sessionId: ids.sess, leaseTtlMs: 60_001 },
      }).success,
    ).toBe(false);
    expect(
      ContentCommandRequestSchema.safeParse({
        ...handshake,
        payload: { extra: true },
      }).success,
    ).toBe(false);
    expect(parseContentCommandRequest('nope')).toBeNull();

    const inspectorCommands = [
      { ...base, type: 'content/start-picker', payload: { sessionId: ids.sess } },
      { ...base, type: 'content/stop-picker', payload: { sessionId: ids.sess } },
      {
        ...base,
        type: 'content/step-picker',
        payload: { sessionId: ids.sess, direction: 'parent' },
      },
      { ...base, type: 'content/confirm-picker', payload: { sessionId: ids.sess } },
      {
        ...base,
        type: 'content/inspect-element',
        payload: { sessionId: ids.sess, elementId: ids.el },
      },
      { ...base, type: 'content/clear-selection', payload: { sessionId: ids.sess } },
    ];
    for (const command of inspectorCommands) {
      expect(parseContentCommandRequest(command)).toEqual(command);
    }
    expect(
      ContentCommandRequestSchema.safeParse({
        ...base,
        type: 'content/start-picker',
        payload: {},
      }).success,
    ).toBe(false);
    expect(
      ContentCommandRequestSchema.safeParse({
        ...base,
        type: 'content/step-picker',
        payload: { sessionId: ids.sess, direction: 'child' },
      }).success,
    ).toBe(false);
  });

  it('parses content lease expiry reports', () => {
    const report = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: ids.req,
      type: 'content/report-lease-expired',
      payload: { sessionId: ids.sess, instanceId: ids.inst, documentId: ids.doc },
    };
    expect(parseContentLeaseExpiredRequest(report)).toEqual(report);
    expect(ContentLeaseExpiredRequestSchema.safeParse({ ...report, type: 'other' }).success).toBe(
      false,
    );
    expect(parseContentLeaseExpiredRequest({ ...report, payload: {} })).toBeNull();
  });

  it('parses content selection reports', () => {
    const selection = makeElementSnapshot();
    const report = {
      protocolVersion: PROTOCOL_VERSION,
      kind: 'request',
      requestId: ids.req,
      type: 'content/report-selection',
      payload: {
        sessionId: ids.sess,
        instanceId: ids.inst,
        documentId: ids.doc,
        picking: true,
        selection,
      },
    };
    expect(parseContentReportSelectionRequest(report)).toEqual(report);
    expect(ContentReportSelectionRequestSchema.safeParse(report).success).toBe(true);
    expect(
      ContentReportSelectionRequestSchema.safeParse({
        ...report,
        payload: { ...report.payload, selection: { ...selection, domPath: '' } },
      }).success,
    ).toBe(false);
    expect(
      parseContentReportSelectionRequest({
        ...report,
        payload: { ...report.payload, picking: 'yes' },
      }),
    ).toBeNull();
    expect(
      parseContentReportSelectionRequest({
        ...report,
        payload: { ...report.payload, selection: null },
      })?.payload.selection,
    ).toBeNull();
  });

  it('builds and validates response envelopes', () => {
    const success = createSuccessResponse(ids.req, { renewed: true });
    expect(success).toEqual({
      protocolVersion: 1,
      kind: 'response',
      requestId: ids.req,
      ok: true,
      data: { renewed: true },
    });
    expect(RawResponseEnvelopeSchema.parse(success)).toEqual(success);

    const error = createAppError('TIMEOUT', 'Too slow');
    const failure = createErrorResponse(ids.req, error);
    expect(ErrorResponseEnvelopeSchema.parse(failure)).toEqual(failure);
    expect(RawResponseEnvelopeSchema.parse(failure)).toEqual(failure);
    expect(RawResponseEnvelopeSchema.safeParse({ ...success, ok: 'yes' }).success).toBe(false);
  });

  it('validates response payload schemas', () => {
    expect(
      HandshakeResponseDataSchema.parse({
        instanceId: ids.inst,
        documentId: ids.doc,
        page,
      }),
    ).toMatchObject({ page });
    expect(HandshakeResponseDataSchema.safeParse({ instanceId: ids.inst }).success).toBe(false);
    expect(
      AppErrorSchema.safeParse({ code: 'TIMEOUT', message: 'x', recoverable: true }).success,
    ).toBe(true);
  });

  it('validates events and action signals', () => {
    const event = {
      protocolVersion: 1,
      kind: 'event',
      sessionId: ids.sess,
      seq: 1,
      type: 'session/reset',
      payload: { reason: 'tab-navigated' },
    };
    expect(SessionResetEventSchema.parse(event)).toEqual(event);
    expect(SessionResetEventSchema.safeParse({ ...event, seq: 0 }).success).toBe(false);
    expect(
      SessionResetEventSchema.safeParse({ ...event, payload: { reason: 'other' } }).success,
    ).toBe(false);

    const signal = createActionInvokedSignal();
    expect(signal).toEqual({
      protocolVersion: 1,
      kind: 'signal',
      type: 'panel/action-invoked',
    });
    expect(ActionInvokedSignalSchema.safeParse(signal).success).toBe(true);
    expect(ActionInvokedSignalSchema.safeParse({ ...signal, kind: 'event' }).success).toBe(false);
  });

  it('validates inspector selection events and panel response schemas', () => {
    const selection = makeElementSnapshot();
    const event = {
      protocolVersion: 1,
      kind: 'event',
      sessionId: ids.sess,
      seq: 2,
      type: 'inspector/selection',
      payload: { picking: false, selection },
    };
    expect(InspectorSelectionEventSchema.parse(event)).toEqual(event);
    expect(ServerEventSchema.parse(event)).toEqual(event);
    expect(ServerEventSchema.safeParse({ ...event, payload: { picking: false } }).success).toBe(
      false,
    );
    expect(
      ServerEventSchema.safeParse({
        ...event,
        payload: { picking: false, selection: { ...selection, domPath: '' } },
      }).success,
    ).toBe(false);

    expect(Object.keys(PANEL_RESPONSE_DATA_SCHEMAS).sort()).toEqual([
      'assets/get-inventory',
      'design/get-inventory',
      'inspector/clear-selection',
      'inspector/confirm-picker',
      'inspector/inspect-element',
      'inspector/start-picker',
      'inspector/step-picker',
      'inspector/stop-picker',
      'session/heartbeat',
      'session/start',
    ]);
    const candidate = {
      elementId: ELEMENT_ID,
      tagName: 'button',
      domId: 'primary-action',
      classNames: ['button-primary'],
    };
    expect(
      PANEL_RESPONSE_DATA_SCHEMAS['inspector/start-picker'].parse({
        picking: true,
        candidate,
      }),
    ).toEqual({ picking: true, candidate });
    expect(PANEL_RESPONSE_DATA_SCHEMAS['inspector/step-picker'].parse({ candidate: null })).toEqual(
      { candidate: null },
    );
    expect(
      PANEL_RESPONSE_DATA_SCHEMAS['inspector/confirm-picker'].parse({
        picking: false,
        selection,
      }),
    ).toEqual({ picking: false, selection });
    expect(PANEL_RESPONSE_DATA_SCHEMAS['inspector/inspect-element'].parse({ selection })).toEqual({
      selection,
    });
    expect(
      PANEL_RESPONSE_DATA_SCHEMAS['inspector/clear-selection'].parse({ cleared: true }),
    ).toEqual({ cleared: true });
    expect(
      PANEL_RESPONSE_DATA_SCHEMAS['inspector/confirm-picker'].safeParse({
        picking: true,
        selection,
      }).success,
    ).toBe(false);
  });

  it('extracts only valid request IDs from arbitrary values', () => {
    expect(extractRequestId({ requestId: ids.req })).toBe(ids.req);
    expect(extractRequestId({ requestId: 'bad' })).toBeNull();
    expect(extractRequestId({ requestId: 123 })).toBeNull();
    expect(extractRequestId({})).toBeNull();
    expect(extractRequestId(null)).toBeNull();
    expect(extractRequestId('string')).toBeNull();
  });
});
