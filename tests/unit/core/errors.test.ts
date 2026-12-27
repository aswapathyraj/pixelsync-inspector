import { describe, expect, it } from 'vitest';
import {
  ERROR_CODES,
  createAppError,
  isAppError,
  isErrorCode,
  toAppError,
} from '@/core/contracts/errors';

describe('contract errors', () => {
  it('creates errors with code-specific recoverability defaults', () => {
    expect(createAppError('PERMISSION_REQUIRED', 'Need access')).toMatchObject({
      code: 'PERMISSION_REQUIRED',
      message: 'Need access',
      recoverable: true,
    });
    expect(createAppError('UNSUPPORTED_PAGE', 'Nope')).toMatchObject({
      recoverable: false,
    });
    expect(createAppError('INTERNAL_ERROR', 'Boom')).toMatchObject({ recoverable: false });
  });

  it('supports explicit recoverability, details, and message fallbacks', () => {
    const error = createAppError('INTERNAL_ERROR', '   ', {
      recoverable: true,
      details: { retryAfterMs: 100 },
    });
    expect(error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
      recoverable: true,
      details: { retryAfterMs: 100 },
    });
    expect('details' in createAppError('TIMEOUT', 'Slow')).toBe(false);
  });

  it('recognizes valid AppError objects', () => {
    const error = createAppError('TIMEOUT', 'Slow');
    expect(isAppError(error)).toBe(true);
    expect(isAppError({ ...error, code: 'NOT_A_CODE' })).toBe(false);
    expect(isAppError({ ...error, message: '' })).toBe(false);
    expect(isAppError(new Error('nope'))).toBe(false);
    expect(isAppError(null)).toBe(false);
  });

  it('normalizes thrown values safely', () => {
    const existing = createAppError('STALE_SESSION', 'Gone');
    expect(toAppError(existing)).toBe(existing);

    const fromError = toAppError(new Error('Something broke'));
    expect(fromError).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Something broke',
      recoverable: false,
    });

    const fromEmptyError = toAppError(new Error('   '), 'Fallback text');
    expect(fromEmptyError.message).toBe('Fallback text');

    expect(toAppError('plain string', 'Fallback text')).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Fallback text',
    });
    expect(toAppError(null).message).toBe('An unexpected error occurred.');
  });

  it('guards error codes', () => {
    for (const code of ERROR_CODES) {
      expect(isErrorCode(code)).toBe(true);
    }
    expect(isErrorCode('NOPE')).toBe(false);
  });
});
