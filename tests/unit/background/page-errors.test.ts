import { describe, expect, it } from 'vitest';
import {
  classifyContentMessageError,
  classifyInjectionError,
  classifyTabLookupError,
  createPermissionRequiredError,
  createUnsupportedPageError,
  readErrorMessage,
} from '@/background/page-errors';
import { createAppError } from '@/core/contracts/errors';

describe('readErrorMessage', () => {
  it('reads messages from Errors, strings, and message objects', () => {
    expect(readErrorMessage(new Error('boom'))).toBe('boom');
    expect(readErrorMessage('plain')).toBe('plain');
    expect(readErrorMessage({ message: 'from object' })).toBe('from object');
  });

  it('returns an empty string for unsupported shapes', () => {
    expect(readErrorMessage(null)).toBe('');
    expect(readErrorMessage(undefined)).toBe('');
    expect(readErrorMessage(42)).toBe('');
    expect(readErrorMessage({ message: 123 })).toBe('');
    expect(readErrorMessage({})).toBe('');
  });
});

describe('error factories', () => {
  it('builds an unsupported-page error', () => {
    expect(createUnsupportedPageError()).toMatchObject({
      code: 'UNSUPPORTED_PAGE',
      recoverable: false,
    });
  });

  it('builds a recoverable permission error', () => {
    expect(createPermissionRequiredError()).toMatchObject({
      code: 'PERMISSION_REQUIRED',
      recoverable: true,
    });
  });
});

describe('classifyInjectionError', () => {
  it('passes existing AppErrors through unchanged', () => {
    const existing = createAppError('TIMEOUT', 'Slow page');
    expect(classifyInjectionError(existing)).toBe(existing);
  });

  it('treats known unsupported tab URLs as unsupported regardless of the error', () => {
    expect(
      classifyInjectionError(new Error('Cannot access contents of url'), 'chrome://extensions'),
    ).toMatchObject({ code: 'UNSUPPORTED_PAGE' });
    expect(classifyInjectionError(new Error('whatever'), 'file:///C:/notes.txt')).toMatchObject({
      code: 'UNSUPPORTED_PAGE',
    });
    expect(
      classifyInjectionError(
        new Error('The extensions gallery cannot be scripted.'),
        'https://chromewebstore.google.com/',
      ),
    ).toMatchObject({ code: 'UNSUPPORTED_PAGE' });
  });

  it('ignores empty or missing tab URLs and falls back to message classification', () => {
    expect(
      classifyInjectionError(new Error('Cannot access contents of the page'), ''),
    ).toMatchObject({ code: 'PERMISSION_REQUIRED' });
    expect(
      classifyInjectionError(new Error('Cannot access contents of the page'), null),
    ).toMatchObject({ code: 'PERMISSION_REQUIRED' });
    expect(
      classifyInjectionError(new Error('Cannot access contents of the page'), undefined),
    ).toMatchObject({ code: 'PERMISSION_REQUIRED' });
  });

  it('classifies unsupported-surface messages', () => {
    const messages = [
      'Cannot access a chrome:// URL',
      'Cannot access a chrome-extension:// URL of different extension',
      'Cannot access contents of the page at chrome://settings',
      'This page is on the Chrome Web Store',
      'Extensions gallery cannot be scripted',
      'The Chrome Web Store cannot be scripted',
      'Cannot access file:///C:/secret.txt',
      'Cannot access edge://settings',
    ];
    for (const message of messages) {
      expect(classifyInjectionError(new Error(message))).toMatchObject({
        code: 'UNSUPPORTED_PAGE',
      });
    }
  });

  it('classifies permission failures', () => {
    const messages = [
      'Cannot access contents of the page. Extension manifest must request permission to access the respective host.',
      'The tab cannot be scripted due to missing host permission',
      'activeTab permission is required',
      'This action is not allowed on this page',
    ];
    for (const message of messages) {
      expect(classifyInjectionError(new Error(message))).toMatchObject({
        code: 'PERMISSION_REQUIRED',
        recoverable: true,
      });
    }
  });

  it('classifies missing-tab failures as NO_RECEIVER', () => {
    const messages = [
      'No tab with id: 42',
      'The tab was closed.',
      'Invalid tab ID',
      'Frame with ID 0 was removed',
      'Could not establish connection. Receiving end does not exist.',
    ];
    for (const message of messages) {
      expect(classifyInjectionError(new Error(message))).toMatchObject({
        code: 'NO_RECEIVER',
        recoverable: true,
      });
    }
  });

  it('uses explicit URL rules before permission rules', () => {
    // "Cannot access a chrome:// URL" contains "cannot access" and must stay unsupported.
    expect(classifyInjectionError(new Error('Cannot access a chrome:// URL'))).toMatchObject({
      code: 'UNSUPPORTED_PAGE',
    });
  });

  it('returns a recoverable internal error for unknown or empty failures', () => {
    expect(classifyInjectionError(new Error('Something unusual happened'))).toMatchObject({
      code: 'INTERNAL_ERROR',
      recoverable: true,
      message: 'Could not inject the PixelSync inspector into this page.',
    });
    expect(classifyInjectionError(new Error('   '))).toMatchObject({
      code: 'INTERNAL_ERROR',
      recoverable: true,
    });
    expect(classifyInjectionError(null)).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(classifyInjectionError('String failure')).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(classifyInjectionError('Cannot access contents of the page')).toMatchObject({
      code: 'PERMISSION_REQUIRED',
    });
  });
});

describe('classifyContentMessageError', () => {
  it('passes existing AppErrors through', () => {
    const existing = createAppError('STALE_SESSION', 'Gone');
    expect(classifyContentMessageError(existing)).toBe(existing);
  });

  it('maps unreachable receivers to NO_RECEIVER', () => {
    for (const message of [
      'Could not establish connection. Receiving end does not exist.',
      'The message port closed before a response was received.',
      'Message port closed',
      'The page is not responding',
      'No tab with id: 5',
      'Frame was removed',
    ]) {
      expect(classifyContentMessageError(new Error(message))).toMatchObject({
        code: 'NO_RECEIVER',
        recoverable: true,
      });
    }
    expect(classifyContentMessageError('Invalid tab ID')).toMatchObject({ code: 'NO_RECEIVER' });
  });

  it('maps everything else to a recoverable INTERNAL_ERROR', () => {
    expect(
      classifyContentMessageError(new Error('Unexpected serialization failure')),
    ).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'The page could not be reached.',
      recoverable: true,
    });
    expect(classifyContentMessageError(undefined)).toMatchObject({ code: 'INTERNAL_ERROR' });
  });
});

describe('classifyTabLookupError', () => {
  it('passes existing AppErrors through', () => {
    const existing = createAppError('NO_RECEIVER', 'Missing tab');
    expect(classifyTabLookupError(existing)).toBe(existing);
  });

  it('maps missing tabs to NO_RECEIVER', () => {
    expect(classifyTabLookupError(new Error('No tab with id: 9'))).toMatchObject({
      code: 'NO_RECEIVER',
      message: 'The active tab is no longer available.',
      recoverable: true,
    });
  });

  it('maps other lookup failures to INTERNAL_ERROR', () => {
    expect(classifyTabLookupError(new Error('Tabs API unavailable'))).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'The active tab could not be inspected.',
      recoverable: true,
    });
  });
});
