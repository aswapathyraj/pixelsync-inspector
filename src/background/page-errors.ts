import { createAppError, isAppError, type AppError } from '@/core/contracts/errors';
import { isSupportedPageUrl } from '@/core/domain/elements/page-identity';

const UNSUPPORTED_URL_PATTERN =
  /(?:(?:chrome|edge|brave|opera|vivaldi|arc|about|devtools|view-source|chrome-extension|moz-extension):|file:\/\/)|chromewebstore\.google\.com|chrome\.google\.com\/webstore|extensions gallery|chrome web store/i;

const PERMISSION_PATTERN =
  /cannot access|cannot be scripted|permission|not allowed|missing host|activetab|must request/i;

const NO_RECEIVER_PATTERN =
  /no tab with id|tab was closed|invalid tab id|frame.*removed|receiving end does not exist|message port closed|could not establish connection/i;

/** Safely extracts a message from Errors, strings, or `{ message }` objects. */
export function readErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return typeof error.message === 'string' ? error.message : '';
  }
  return '';
}

export function createUnsupportedPageError(): AppError {
  return createAppError(
    'UNSUPPORTED_PAGE',
    'PixelSync can inspect regular http and https pages only. Browser pages, the Chrome Web Store, and local files are not supported.',
  );
}

export function createPermissionRequiredError(): AppError {
  return createAppError(
    'PERMISSION_REQUIRED',
    'Chrome needs permission to inspect this page. Click the PixelSync toolbar icon, then reconnect.',
    { recoverable: true },
  );
}

/**
 * Maps a `chrome.scripting.executeScript` failure to a user-actionable error.
 * Known tab URLs are checked first so restricted surfaces never look like a transient failure.
 */
export function classifyInjectionError(error: unknown, tabUrl?: string | null): AppError {
  if (isAppError(error)) {
    return error;
  }
  if (typeof tabUrl === 'string' && tabUrl.length > 0 && !isSupportedPageUrl(tabUrl)) {
    return createUnsupportedPageError();
  }

  const message = readErrorMessage(error);
  if (message.length === 0) {
    return createAppError(
      'INTERNAL_ERROR',
      'Could not inject the PixelSync inspector into this page.',
      {
        recoverable: true,
      },
    );
  }
  if (UNSUPPORTED_URL_PATTERN.test(message)) {
    return createUnsupportedPageError();
  }
  if (PERMISSION_PATTERN.test(message)) {
    return createPermissionRequiredError();
  }
  if (NO_RECEIVER_PATTERN.test(message)) {
    return createAppError(
      'NO_RECEIVER',
      'The page is no longer available. Reload it and try again.',
      {
        recoverable: true,
      },
    );
  }
  return createAppError(
    'INTERNAL_ERROR',
    'Could not inject the PixelSync inspector into this page.',
    {
      recoverable: true,
    },
  );
}

/** Maps failures from `chrome.tabs.sendMessage` (content script unreachable, tab gone, etc.). */
export function classifyContentMessageError(error: unknown): AppError {
  if (isAppError(error)) {
    return error;
  }
  const message = readErrorMessage(error);
  if (NO_RECEIVER_PATTERN.test(message) || /not responding/i.test(message)) {
    return createAppError('NO_RECEIVER', 'The page is not responding. Reload it and try again.', {
      recoverable: true,
    });
  }
  return createAppError('INTERNAL_ERROR', 'The page could not be reached.', { recoverable: true });
}

/** Maps failures from resolving the target tab with `chrome.tabs.query` / `chrome.tabs.get`. */
export function classifyTabLookupError(error: unknown): AppError {
  if (isAppError(error)) {
    return error;
  }
  const message = readErrorMessage(error);
  if (NO_RECEIVER_PATTERN.test(message)) {
    return createAppError('NO_RECEIVER', 'The active tab is no longer available.', {
      recoverable: true,
    });
  }
  return createAppError('INTERNAL_ERROR', 'The active tab could not be inspected.', {
    recoverable: true,
  });
}
