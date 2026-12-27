import { z } from 'zod';
import { AppErrorSchema, type AppError } from '@/core/contracts/errors';
import {
  DocumentIdSchema,
  InstanceIdSchema,
  RequestIdSchema,
  SessionIdSchema,
} from '@/core/contracts/ids';
import { DesignInventorySchema, type DesignInventoryContract } from '@/core/contracts/design';
import { AssetInventorySchema, type AssetInventoryContract } from '@/core/contracts/assets';
import {
  ClearSelectionResponseDataSchema,
  ConfirmPickerResponseDataSchema,
  ContentSelectionReportPayloadSchema,
  InspectElementResponseDataSchema,
  InspectorInspectElementPayloadSchema,
  InspectorSelectionStateSchema,
  InspectorSessionPayloadSchema,
  InspectorStepPickerPayloadSchema,
  PickerStateResponseDataSchema,
  PickerStepResponseDataSchema,
  type ClearSelectionResponseData,
  type ConfirmPickerResponseData,
  type InspectElementResponseData,
  type PickerStateResponseData,
  type PickerStepResponseData,
} from '@/core/contracts/inspector';
import { PageIdentitySchema } from '@/core/contracts/page';
import {
  MAX_LEASE_TTL_MS,
  MIN_LEASE_TTL_MS,
  PROTOCOL_VERSION,
  ProtocolVersionSchema,
  ResetReasonSchema,
} from '@/core/contracts/protocol';

function requestEnvelope<TType extends string, TPayload extends z.ZodType>(
  type: TType,
  payload: TPayload,
) {
  return z.strictObject({
    protocolVersion: ProtocolVersionSchema,
    kind: z.literal('request'),
    requestId: RequestIdSchema,
    type: z.literal(type),
    payload,
  });
}

export const LeaseTtlMsSchema = z.number().int().min(MIN_LEASE_TTL_MS).max(MAX_LEASE_TTL_MS);

/* -------------------------------------------------------------------------- */
/* Panel → background requests                                                */
/* -------------------------------------------------------------------------- */

export const SessionStartRequestSchema = requestEnvelope(
  'session/start',
  z.strictObject({ windowId: z.number().int().positive() }),
);

export const SessionHeartbeatRequestSchema = requestEnvelope(
  'session/heartbeat',
  z.strictObject({ sessionId: SessionIdSchema }),
);

export const InspectorStartPickerRequestSchema = requestEnvelope(
  'inspector/start-picker',
  InspectorSessionPayloadSchema,
);

export const InspectorStopPickerRequestSchema = requestEnvelope(
  'inspector/stop-picker',
  InspectorSessionPayloadSchema,
);

export const InspectorStepPickerRequestSchema = requestEnvelope(
  'inspector/step-picker',
  InspectorStepPickerPayloadSchema,
);

export const InspectorConfirmPickerRequestSchema = requestEnvelope(
  'inspector/confirm-picker',
  InspectorSessionPayloadSchema,
);

export const InspectorInspectElementRequestSchema = requestEnvelope(
  'inspector/inspect-element',
  InspectorInspectElementPayloadSchema,
);

export const InspectorClearSelectionRequestSchema = requestEnvelope(
  'inspector/clear-selection',
  InspectorSessionPayloadSchema,
);

export const DesignGetInventoryRequestSchema = requestEnvelope(
  'design/get-inventory',
  InspectorSessionPayloadSchema,
);

export const AssetsGetInventoryRequestSchema = requestEnvelope(
  'assets/get-inventory',
  InspectorSessionPayloadSchema,
);

export const PanelRequestSchema = z.discriminatedUnion('type', [
  SessionStartRequestSchema,
  SessionHeartbeatRequestSchema,
  InspectorStartPickerRequestSchema,
  InspectorStopPickerRequestSchema,
  InspectorStepPickerRequestSchema,
  InspectorConfirmPickerRequestSchema,
  InspectorInspectElementRequestSchema,
  InspectorClearSelectionRequestSchema,
  DesignGetInventoryRequestSchema,
  AssetsGetInventoryRequestSchema,
]);

export type SessionStartRequest = z.infer<typeof SessionStartRequestSchema>;
export type SessionHeartbeatRequest = z.infer<typeof SessionHeartbeatRequestSchema>;
export type InspectorStartPickerRequest = z.infer<typeof InspectorStartPickerRequestSchema>;
export type InspectorStopPickerRequest = z.infer<typeof InspectorStopPickerRequestSchema>;
export type InspectorStepPickerRequest = z.infer<typeof InspectorStepPickerRequestSchema>;
export type InspectorConfirmPickerRequest = z.infer<typeof InspectorConfirmPickerRequestSchema>;
export type InspectorInspectElementRequest = z.infer<typeof InspectorInspectElementRequestSchema>;
export type InspectorClearSelectionRequest = z.infer<typeof InspectorClearSelectionRequestSchema>;
export type DesignGetInventoryRequest = z.infer<typeof DesignGetInventoryRequestSchema>;
export type AssetsGetInventoryRequest = z.infer<typeof AssetsGetInventoryRequestSchema>;
export type PanelRequest = z.infer<typeof PanelRequestSchema>;
export type PanelRequestType = PanelRequest['type'];
export type SessionStartRequestPayload = SessionStartRequest['payload'];
export type SessionHeartbeatRequestPayload = SessionHeartbeatRequest['payload'];

/* -------------------------------------------------------------------------- */
/* Content commands (background → content)                                    */
/* -------------------------------------------------------------------------- */

export const ContentHandshakeRequestSchema = requestEnvelope(
  'content/handshake',
  z.strictObject({}),
);

export const ContentActivateSessionRequestSchema = requestEnvelope(
  'content/activate-session',
  z.strictObject({ sessionId: SessionIdSchema, leaseTtlMs: LeaseTtlMsSchema }),
);

export const ContentRenewLeaseRequestSchema = requestEnvelope(
  'content/renew-lease',
  z.strictObject({ sessionId: SessionIdSchema, leaseTtlMs: LeaseTtlMsSchema }),
);

export const ContentReleaseRequestSchema = requestEnvelope(
  'content/release',
  z.strictObject({ sessionId: SessionIdSchema }),
);

export const ContentStartPickerRequestSchema = requestEnvelope(
  'content/start-picker',
  InspectorSessionPayloadSchema,
);

export const ContentStopPickerRequestSchema = requestEnvelope(
  'content/stop-picker',
  InspectorSessionPayloadSchema,
);

export const ContentStepPickerRequestSchema = requestEnvelope(
  'content/step-picker',
  InspectorStepPickerPayloadSchema,
);

export const ContentConfirmPickerRequestSchema = requestEnvelope(
  'content/confirm-picker',
  InspectorSessionPayloadSchema,
);

export const ContentInspectElementRequestSchema = requestEnvelope(
  'content/inspect-element',
  InspectorInspectElementPayloadSchema,
);

export const ContentClearSelectionRequestSchema = requestEnvelope(
  'content/clear-selection',
  InspectorSessionPayloadSchema,
);

export const ContentGetDesignInventoryRequestSchema = requestEnvelope(
  'content/get-design-inventory',
  InspectorSessionPayloadSchema,
);

export const ContentGetAssetsInventoryRequestSchema = requestEnvelope(
  'content/get-assets-inventory',
  InspectorSessionPayloadSchema,
);

export const ContentCommandRequestSchema = z.discriminatedUnion('type', [
  ContentHandshakeRequestSchema,
  ContentActivateSessionRequestSchema,
  ContentRenewLeaseRequestSchema,
  ContentReleaseRequestSchema,
  ContentStartPickerRequestSchema,
  ContentStopPickerRequestSchema,
  ContentStepPickerRequestSchema,
  ContentConfirmPickerRequestSchema,
  ContentInspectElementRequestSchema,
  ContentClearSelectionRequestSchema,
  ContentGetDesignInventoryRequestSchema,
  ContentGetAssetsInventoryRequestSchema,
]);

export type ContentCommandRequest = z.infer<typeof ContentCommandRequestSchema>;
export type ContentCommandType = ContentCommandRequest['type'];
export type ContentHandshakeRequest = z.infer<typeof ContentHandshakeRequestSchema>;
export type ContentActivateSessionRequest = z.infer<typeof ContentActivateSessionRequestSchema>;
export type ContentRenewLeaseRequest = z.infer<typeof ContentRenewLeaseRequestSchema>;
export type ContentReleaseRequest = z.infer<typeof ContentReleaseRequestSchema>;
export type ContentStartPickerRequest = z.infer<typeof ContentStartPickerRequestSchema>;
export type ContentStopPickerRequest = z.infer<typeof ContentStopPickerRequestSchema>;
export type ContentStepPickerRequest = z.infer<typeof ContentStepPickerRequestSchema>;
export type ContentConfirmPickerRequest = z.infer<typeof ContentConfirmPickerRequestSchema>;
export type ContentInspectElementRequest = z.infer<typeof ContentInspectElementRequestSchema>;
export type ContentClearSelectionRequest = z.infer<typeof ContentClearSelectionRequestSchema>;
export type ContentGetDesignInventoryRequest = z.infer<
  typeof ContentGetDesignInventoryRequestSchema
>;
export type ContentGetAssetsInventoryRequest = z.infer<
  typeof ContentGetAssetsInventoryRequestSchema
>;

/* -------------------------------------------------------------------------- */
/* Content-originated request (content → background)                          */
/* -------------------------------------------------------------------------- */

export const ContentLeaseExpiredRequestSchema = requestEnvelope(
  'content/report-lease-expired',
  z.strictObject({
    sessionId: SessionIdSchema,
    instanceId: InstanceIdSchema,
    documentId: DocumentIdSchema,
  }),
);

export const ContentReportSelectionRequestSchema = requestEnvelope(
  'content/report-selection',
  ContentSelectionReportPayloadSchema,
);

export type ContentLeaseExpiredRequest = z.infer<typeof ContentLeaseExpiredRequestSchema>;
export type ContentReportSelectionRequest = z.infer<typeof ContentReportSelectionRequestSchema>;

/* -------------------------------------------------------------------------- */
/* Response envelopes and data schemas                                        */
/* -------------------------------------------------------------------------- */

export const RawSuccessResponseSchema = z.strictObject({
  protocolVersion: ProtocolVersionSchema,
  kind: z.literal('response'),
  requestId: RequestIdSchema,
  ok: z.literal(true),
  data: z.unknown(),
});

export const ErrorResponseEnvelopeSchema = z.strictObject({
  protocolVersion: ProtocolVersionSchema,
  kind: z.literal('response'),
  requestId: RequestIdSchema,
  ok: z.literal(false),
  error: AppErrorSchema,
});

export const RawResponseEnvelopeSchema = z.discriminatedUnion('ok', [
  RawSuccessResponseSchema,
  ErrorResponseEnvelopeSchema,
]);

export type ErrorResponseEnvelope = z.infer<typeof ErrorResponseEnvelopeSchema>;
export interface SuccessResponseEnvelope<T> {
  readonly protocolVersion: typeof PROTOCOL_VERSION;
  readonly kind: 'response';
  readonly requestId: string;
  readonly ok: true;
  readonly data: T;
}
export type ResponseEnvelope<T> = SuccessResponseEnvelope<T> | ErrorResponseEnvelope;

export const SessionStartResponseDataSchema = z.strictObject({
  sessionId: SessionIdSchema,
  page: PageIdentitySchema,
});

export const SessionHeartbeatResponseDataSchema = z.strictObject({
  renewed: z.literal(true),
});

export const HandshakeResponseDataSchema = z.strictObject({
  instanceId: InstanceIdSchema,
  documentId: DocumentIdSchema,
  page: PageIdentitySchema,
});

export const ActivateSessionResponseDataSchema = z.strictObject({
  active: z.literal(true),
});

export const RenewLeaseResponseDataSchema = z.strictObject({
  renewed: z.literal(true),
});

export const ReleaseSessionResponseDataSchema = z.strictObject({
  released: z.literal(true),
});

export const LeaseExpiredAckResponseDataSchema = z.strictObject({
  acknowledged: z.literal(true),
});

export type SessionStartResponseData = z.infer<typeof SessionStartResponseDataSchema>;
export type SessionHeartbeatResponseData = z.infer<typeof SessionHeartbeatResponseDataSchema>;
export type HandshakeResponseData = z.infer<typeof HandshakeResponseDataSchema>;
export type ActivateSessionResponseData = z.infer<typeof ActivateSessionResponseDataSchema>;
export type RenewLeaseResponseData = z.infer<typeof RenewLeaseResponseDataSchema>;
export type ReleaseSessionResponseData = z.infer<typeof ReleaseSessionResponseDataSchema>;
export type LeaseExpiredAckResponseData = z.infer<typeof LeaseExpiredAckResponseDataSchema>;

export const InspectorStartPickerResponseDataSchema = PickerStateResponseDataSchema;
export const InspectorStopPickerResponseDataSchema = PickerStateResponseDataSchema;
export const InspectorStepPickerResponseDataSchema = PickerStepResponseDataSchema;
export const InspectorConfirmPickerResponseDataSchema = ConfirmPickerResponseDataSchema;
export const InspectorInspectElementResponseDataSchema = InspectElementResponseDataSchema;
export const InspectorClearSelectionResponseDataSchema = ClearSelectionResponseDataSchema;
export const DesignInventoryResponseDataSchema = z.strictObject({
  inventory: DesignInventorySchema,
});
export const AssetInventoryResponseDataSchema = z.strictObject({
  inventory: AssetInventorySchema,
});

export const ContentPickerStateResponseDataSchema = PickerStateResponseDataSchema;
export const ContentPickerStepResponseDataSchema = PickerStepResponseDataSchema;
export const ContentConfirmPickerResponseDataSchema = ConfirmPickerResponseDataSchema;
export const ContentInspectElementResponseDataSchema = InspectElementResponseDataSchema;
export const ContentClearSelectionResponseDataSchema = ClearSelectionResponseDataSchema;
export const ContentDesignInventoryResponseDataSchema = DesignInventoryResponseDataSchema;
export const ContentAssetInventoryResponseDataSchema = AssetInventoryResponseDataSchema;

export const PANEL_RESPONSE_DATA_SCHEMAS = {
  'session/start': SessionStartResponseDataSchema,
  'session/heartbeat': SessionHeartbeatResponseDataSchema,
  'inspector/start-picker': InspectorStartPickerResponseDataSchema,
  'inspector/stop-picker': InspectorStopPickerResponseDataSchema,
  'inspector/step-picker': InspectorStepPickerResponseDataSchema,
  'inspector/confirm-picker': InspectorConfirmPickerResponseDataSchema,
  'inspector/inspect-element': InspectorInspectElementResponseDataSchema,
  'inspector/clear-selection': InspectorClearSelectionResponseDataSchema,
  'design/get-inventory': DesignInventoryResponseDataSchema,
  'assets/get-inventory': AssetInventoryResponseDataSchema,
} as const;

export interface PanelResponseDataMap {
  'session/start': SessionStartResponseData;
  'session/heartbeat': SessionHeartbeatResponseData;
  'inspector/start-picker': PickerStateResponseData;
  'inspector/stop-picker': PickerStateResponseData;
  'inspector/step-picker': PickerStepResponseData;
  'inspector/confirm-picker': ConfirmPickerResponseData;
  'inspector/inspect-element': InspectElementResponseData;
  'inspector/clear-selection': ClearSelectionResponseData;
  'design/get-inventory': { inventory: DesignInventoryContract };
  'assets/get-inventory': { inventory: AssetInventoryContract };
}
export type PanelResponseData<T extends PanelRequestType> = PanelResponseDataMap[T];

export function createSuccessResponse<T>(requestId: string, data: T): SuccessResponseEnvelope<T> {
  return {
    protocolVersion: PROTOCOL_VERSION,
    kind: 'response',
    requestId,
    ok: true,
    data,
  };
}

export function createErrorResponse(requestId: string, error: AppError): ErrorResponseEnvelope {
  return {
    protocolVersion: PROTOCOL_VERSION,
    kind: 'response',
    requestId,
    ok: false,
    error,
  };
}

/* -------------------------------------------------------------------------- */
/* Background → panel events                                                  */
/* -------------------------------------------------------------------------- */

export const SessionResetEventPayloadSchema = z.strictObject({
  reason: ResetReasonSchema,
});

export const SessionResetEventSchema = z.strictObject({
  protocolVersion: ProtocolVersionSchema,
  kind: z.literal('event'),
  sessionId: SessionIdSchema,
  seq: z.number().int().positive(),
  type: z.literal('session/reset'),
  payload: SessionResetEventPayloadSchema,
});

export const InspectorSelectionEventSchema = z.strictObject({
  protocolVersion: ProtocolVersionSchema,
  kind: z.literal('event'),
  sessionId: SessionIdSchema,
  seq: z.number().int().positive(),
  type: z.literal('inspector/selection'),
  payload: InspectorSelectionStateSchema,
});

export const ServerEventSchema = z.discriminatedUnion('type', [
  SessionResetEventSchema,
  InspectorSelectionEventSchema,
]);

export type SessionResetEventPayload = z.infer<typeof SessionResetEventPayloadSchema>;
export type SessionResetEvent = z.infer<typeof SessionResetEventSchema>;
export type InspectorSelectionEvent = z.infer<typeof InspectorSelectionEventSchema>;
export type ServerEvent = z.infer<typeof ServerEventSchema>;

export type {
  ClearSelectionResponseData,
  ConfirmPickerResponseData,
  ContentSelectionReportPayload,
  InspectElementResponseData,
  InspectorSelectionState,
  InspectorSessionPayload,
  InspectorInspectElementPayload,
  InspectorStepPickerPayload,
  PickerStateResponseData,
  PickerStepResponseData,
} from '@/core/contracts/inspector';

/* -------------------------------------------------------------------------- */
/* One-shot background → panel signals                                        */
/* -------------------------------------------------------------------------- */

export const ActionInvokedSignalSchema = z.strictObject({
  protocolVersion: ProtocolVersionSchema,
  kind: z.literal('signal'),
  type: z.literal('panel/action-invoked'),
});

export type ActionInvokedSignal = z.infer<typeof ActionInvokedSignalSchema>;

export function createActionInvokedSignal(): ActionInvokedSignal {
  return {
    protocolVersion: PROTOCOL_VERSION,
    kind: 'signal',
    type: 'panel/action-invoked',
  };
}

/* -------------------------------------------------------------------------- */
/* Parsing helpers                                                            */
/* -------------------------------------------------------------------------- */

export function parsePanelRequest(raw: unknown): PanelRequest | null {
  const result = PanelRequestSchema.safeParse(raw);
  return result.success ? result.data : null;
}

export function parseContentCommandRequest(raw: unknown): ContentCommandRequest | null {
  const result = ContentCommandRequestSchema.safeParse(raw);
  return result.success ? result.data : null;
}

export function parseContentLeaseExpiredRequest(raw: unknown): ContentLeaseExpiredRequest | null {
  const result = ContentLeaseExpiredRequestSchema.safeParse(raw);
  return result.success ? result.data : null;
}

export function parseContentReportSelectionRequest(
  raw: unknown,
): ContentReportSelectionRequest | null {
  const result = ContentReportSelectionRequestSchema.safeParse(raw);
  return result.success ? result.data : null;
}

/** Extracts a syntactically valid request ID so malformed messages can still be answered. */
export function extractRequestId(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null || !('requestId' in raw)) {
    return null;
  }
  const result = RequestIdSchema.safeParse(raw.requestId);
  return result.success ? result.data : null;
}
