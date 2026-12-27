import { z } from 'zod';

export const ERROR_CODES = [
  'INVALID_MESSAGE',
  'UNSUPPORTED_PAGE',
  'PERMISSION_REQUIRED',
  'NO_RECEIVER',
  'TIMEOUT',
  'STALE_SESSION',
  'ELEMENT_DETACHED',
  'CANCELLED',
  'STORAGE_QUOTA_EXCEEDED',
  'STORAGE_CORRUPT',
  'ASSET_FETCH_FAILED',
  'INTERNAL_ERROR',
] as const;

export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const AppErrorSchema = z.strictObject({
  code: ErrorCodeSchema,
  message: z.string().min(1).max(600),
  recoverable: z.boolean(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export type AppError = z.infer<typeof AppErrorSchema>;

const DEFAULT_RECOVERABLE: Record<ErrorCode, boolean> = {
  INVALID_MESSAGE: false,
  UNSUPPORTED_PAGE: false,
  PERMISSION_REQUIRED: true,
  NO_RECEIVER: true,
  TIMEOUT: true,
  STALE_SESSION: true,
  ELEMENT_DETACHED: true,
  CANCELLED: true,
  STORAGE_QUOTA_EXCEEDED: true,
  STORAGE_CORRUPT: false,
  ASSET_FETCH_FAILED: true,
  INTERNAL_ERROR: false,
};

export interface AppErrorOptions {
  readonly recoverable?: boolean;
  readonly details?: Record<string, unknown>;
}

export function createAppError(
  code: ErrorCode,
  message: string,
  options: AppErrorOptions = {},
): AppError {
  const trimmed = message.trim();
  return {
    code,
    message: trimmed.length > 0 ? trimmed : 'An unexpected error occurred.',
    recoverable: options.recoverable ?? DEFAULT_RECOVERABLE[code],
    ...(options.details !== undefined ? { details: options.details } : {}),
  };
}

export function isAppError(value: unknown): value is AppError {
  return AppErrorSchema.safeParse(value).success;
}

/** Converts unknown thrown values into a safe, serializable AppError. */
export function toAppError(
  value: unknown,
  fallbackMessage = 'An unexpected error occurred.',
): AppError {
  if (isAppError(value)) {
    return value;
  }
  if (value instanceof Error && value.message.trim().length > 0) {
    return createAppError('INTERNAL_ERROR', value.message);
  }
  return createAppError('INTERNAL_ERROR', fallbackMessage);
}

const ERROR_CODE_SET: ReadonlySet<string> = new Set(ERROR_CODES);

export function isErrorCode(value: string): value is ErrorCode {
  return ERROR_CODE_SET.has(value);
}
