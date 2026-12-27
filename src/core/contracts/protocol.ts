import { z } from 'zod';

export const PROTOCOL_VERSION = 1 as const;
export const ProtocolVersionSchema = z.literal(PROTOCOL_VERSION);

export const PANEL_PORT_NAME = 'pixelsync/panel';

/** Timing contract shared by the side panel, service worker, and content runtime. */
export const REQUEST_TIMEOUT_MS = 8_000;
export const SESSION_LEASE_TTL_MS = 6_000;
export const HEARTBEAT_INTERVAL_MS = 2_000;
export const WATCHDOG_GRACE_MS = 2_000;

export const MIN_LEASE_TTL_MS = 250;
export const MAX_LEASE_TTL_MS = 60_000;

export const RESET_REASONS = [
  'tab-activated',
  'tab-navigated',
  'tab-closed',
  'lease-expired',
  'content-unavailable',
  'session-replaced',
] as const;

export const ResetReasonSchema = z.enum(RESET_REASONS);
export type ResetReason = z.infer<typeof ResetReasonSchema>;
