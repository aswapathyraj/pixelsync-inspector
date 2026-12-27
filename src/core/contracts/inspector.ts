import { z } from 'zod';
import { ElementRefSchema, ElementSnapshotSchema } from '@/core/contracts/element';
import {
  DocumentIdSchema,
  ElementIdSchema,
  InstanceIdSchema,
  SessionIdSchema,
} from '@/core/contracts/ids';
import { PICKER_DIRECTIONS } from '@/core/domain/elements/element-inspection';

/** Payload shared by every inspector command that targets an active session. */
export const InspectorSessionPayloadSchema = z.strictObject({
  sessionId: SessionIdSchema,
});

export const InspectorInspectElementPayloadSchema = z.strictObject({
  sessionId: SessionIdSchema,
  elementId: ElementIdSchema,
});

export const PickerDirectionSchema = z.enum(PICKER_DIRECTIONS);

export const InspectorStepPickerPayloadSchema = z.strictObject({
  sessionId: SessionIdSchema,
  direction: PickerDirectionSchema,
});

/** Response to `inspector/start-picker` and `inspector/stop-picker`. */
export const PickerStateResponseDataSchema = z.strictObject({
  picking: z.boolean(),
  candidate: ElementRefSchema.nullable(),
});

/** Response to `inspector/step-picker`: only the newly highlighted candidate moves. */
export const PickerStepResponseDataSchema = z.strictObject({
  candidate: ElementRefSchema.nullable(),
});

export const ConfirmPickerResponseDataSchema = z.strictObject({
  picking: z.literal(false),
  selection: ElementSnapshotSchema,
});

export const InspectElementResponseDataSchema = z.strictObject({
  selection: ElementSnapshotSchema,
});

export const ClearSelectionResponseDataSchema = z.strictObject({
  cleared: z.literal(true),
});

/**
 * Selection state broadcast from the content runtime through the background to the owning
 * panel. `selection` is the last confirmed element and survives while the picker is active.
 */
export const InspectorSelectionStateSchema = z.strictObject({
  picking: z.boolean(),
  selection: ElementSnapshotSchema.nullable(),
});

export const ContentSelectionReportPayloadSchema = z.strictObject({
  sessionId: SessionIdSchema,
  instanceId: InstanceIdSchema,
  documentId: DocumentIdSchema,
  picking: z.boolean(),
  selection: ElementSnapshotSchema.nullable(),
});

export type InspectorSessionPayload = z.infer<typeof InspectorSessionPayloadSchema>;
export type InspectorInspectElementPayload = z.infer<typeof InspectorInspectElementPayloadSchema>;
export type PickerDirectionContract = z.infer<typeof PickerDirectionSchema>;
export type InspectorStepPickerPayload = z.infer<typeof InspectorStepPickerPayloadSchema>;
export type PickerStateResponseData = z.infer<typeof PickerStateResponseDataSchema>;
export type PickerStepResponseData = z.infer<typeof PickerStepResponseDataSchema>;
export type ConfirmPickerResponseData = z.infer<typeof ConfirmPickerResponseDataSchema>;
export type InspectElementResponseData = z.infer<typeof InspectElementResponseDataSchema>;
export type ClearSelectionResponseData = z.infer<typeof ClearSelectionResponseDataSchema>;
export type InspectorSelectionState = z.infer<typeof InspectorSelectionStateSchema>;
export type ContentSelectionReportPayload = z.infer<typeof ContentSelectionReportPayloadSchema>;
