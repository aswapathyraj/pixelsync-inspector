// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { SessionState } from '@/core/application/session/inspection-session-service';
import { createAppError } from '@/core/contracts/errors';
import { RESET_REASONS } from '@/core/contracts/protocol';
import { cn } from '@/shared/lib/cn';
import { getSessionGuidance, getSessionStatusDisplay } from '@/shared/lib/session-status';
import { applyTheme } from '@/shared/lib/theme';

const BASE: SessionState = {
  phase: 'idle',
  sessionId: null,
  page: null,
  error: null,
  resetReason: null,
};

describe('cn', () => {
  it('joins truthy class names and drops empty values', () => {
    expect(cn('a', false, undefined, null, '', 'b')).toBe('a b');
    expect(cn()).toBe('');
  });
});

describe('applyTheme', () => {
  it('sets the data-theme attribute and color scheme on the root', () => {
    const root = document.createElement('html');
    applyTheme('light', root);
    expect(root.dataset.theme).toBe('light');
    expect(root.style.colorScheme).toBe('light');
    applyTheme('dark', root);
    expect(root.dataset.theme).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
  });
});

describe('getSessionStatusDisplay', () => {
  it.each([
    ['idle', 'Idle', 'neutral'],
    ['connecting', 'Connecting', 'progress'],
    ['connected', 'Connected', 'success'],
    ['permission-required', 'Permission needed', 'warning'],
    ['unsupported', 'Unsupported page', 'danger'],
    ['error', 'Connection error', 'danger'],
  ] as const)('maps %s to %s / %s', (phase, label, tone) => {
    expect(getSessionStatusDisplay({ ...BASE, phase })).toEqual({ label, tone });
  });
});

describe('getSessionGuidance', () => {
  it('guides idle users to connect', () => {
    expect(getSessionGuidance(BASE)).toMatchObject({
      title: 'Ready when you are',
      actionLabel: 'Connect',
      tone: 'info',
    });
  });

  it('shows progress copy while connecting', () => {
    const guidance = getSessionGuidance({ ...BASE, phase: 'connecting' });
    expect(guidance).toMatchObject({ title: 'Connecting to the active tab', tone: 'info' });
    expect(guidance.actionLabel).toBeNull();
  });

  it('celebrates an active session', () => {
    const guidance = getSessionGuidance({
      ...BASE,
      phase: 'connected',
      sessionId: 'sess_0123456789abcdef01234567',
      page: {
        url: 'https://example.com/',
        origin: 'https://example.com',
        pathname: '/',
        title: 'Example',
      },
    });
    expect(guidance).toMatchObject({ title: 'Session active', tone: 'success' });
    expect(guidance.actionLabel).toBeNull();
  });

  it('renders reset-specific copy for every reset reason', () => {
    const titles = new Map<string, string>();
    for (const reason of RESET_REASONS) {
      const guidance = getSessionGuidance({
        ...BASE,
        phase: 'permission-required',
        resetReason: reason,
      });
      expect(guidance.actionLabel).toBe('Reconnect');
      expect(guidance.tone).toBe('warning');
      expect(guidance.description.length).toBeGreaterThan(20);
      expect(titles.has(guidance.title)).toBe(false);
      titles.set(guidance.title, reason);
    }
    expect(titles.size).toBe(RESET_REASONS.length);
  });

  it('uses the error message for permission-required without a reset reason', () => {
    const withError = getSessionGuidance({
      ...BASE,
      phase: 'permission-required',
      error: createAppError('PERMISSION_REQUIRED', 'Click the toolbar icon first.'),
    });
    expect(withError).toMatchObject({
      title: 'Permission needed',
      description: 'Click the toolbar icon first.',
      actionLabel: 'Reconnect',
    });

    const withoutError = getSessionGuidance({ ...BASE, phase: 'permission-required' });
    expect(withoutError.description.length).toBeGreaterThan(20);
  });

  it('explains unsupported pages with the error message or a fallback', () => {
    expect(
      getSessionGuidance({
        ...BASE,
        phase: 'unsupported',
        error: createAppError('UNSUPPORTED_PAGE', 'Custom unsupported message.'),
      }),
    ).toMatchObject({
      title: 'This page can’t be inspected',
      description: 'Custom unsupported message.',
      actionLabel: 'Check active tab',
      tone: 'danger',
    });
    const fallback = getSessionGuidance({ ...BASE, phase: 'unsupported' });
    expect(fallback.description).toContain('http or https');
    expect(fallback.tone).toBe('danger');
  });

  it('explains connection errors with the error message or a fallback', () => {
    expect(
      getSessionGuidance({
        ...BASE,
        phase: 'error',
        error: createAppError('NO_RECEIVER', 'Background gone.'),
      }),
    ).toMatchObject({
      title: 'Connection interrupted',
      description: 'Background gone.',
      actionLabel: 'Try again',
      tone: 'danger',
    });
    const fallback = getSessionGuidance({ ...BASE, phase: 'error' });
    expect(fallback.description).toContain('tab is still open');
  });
});
