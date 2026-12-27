import type {
  SessionPhase,
  SessionState,
} from '@/core/application/session/inspection-session-service';
import type { ResetReason } from '@/core/contracts/protocol';

export type StatusTone = 'neutral' | 'progress' | 'success' | 'warning' | 'danger';
export type GuidanceTone = 'info' | 'success' | 'warning' | 'danger';

export interface SessionStatusDisplay {
  readonly label: string;
  readonly tone: StatusTone;
}

export interface SessionGuidance {
  readonly title: string;
  readonly description: string;
  readonly actionLabel: string | null;
  readonly tone: GuidanceTone;
}

const STATUS_DISPLAY: Record<SessionPhase, SessionStatusDisplay> = {
  idle: { label: 'Idle', tone: 'neutral' },
  connecting: { label: 'Connecting', tone: 'progress' },
  connected: { label: 'Connected', tone: 'success' },
  'permission-required': { label: 'Permission needed', tone: 'warning' },
  unsupported: { label: 'Unsupported page', tone: 'danger' },
  error: { label: 'Connection error', tone: 'danger' },
};

const RESET_COPY: Record<ResetReason, { title: string; description: string }> = {
  'tab-activated': {
    title: 'Active tab changed',
    description:
      'PixelSync only keeps a session with the tab that was active when you connected. Switch back to the page you want to inspect and reconnect.',
  },
  'tab-navigated': {
    title: 'Page navigated',
    description:
      'The inspected page reloaded or moved to a new address, so the session ended. Reconnect to keep inspecting.',
  },
  'tab-closed': {
    title: 'Tab closed',
    description: 'The inspected tab was closed. Open the page you want to inspect, then reconnect.',
  },
  'lease-expired': {
    title: 'Session timed out',
    description:
      'The inspector stopped receiving heartbeats from this panel and ended the session to protect the page. Reconnect to continue.',
  },
  'content-unavailable': {
    title: 'Page stopped responding',
    description:
      'The inspector lost contact with the page runtime. Reload the page if needed, then reconnect.',
  },
  'session-replaced': {
    title: 'Session moved to another panel',
    description:
      'Another PixelSync side panel started inspecting this tab. Reconnect here to take over the session.',
  },
};

export function getSessionStatusDisplay(state: SessionState): SessionStatusDisplay {
  return STATUS_DISPLAY[state.phase];
}

export function getSessionGuidance(state: SessionState): SessionGuidance {
  switch (state.phase) {
    case 'idle':
      return {
        title: 'Ready when you are',
        description: 'Connect to start a private, local inspection session with the active tab.',
        actionLabel: 'Connect',
        tone: 'info',
      };
    case 'connecting':
      return {
        title: 'Connecting to the active tab',
        description:
          'PixelSync is requesting access, injecting the inspector, and starting a secure page session.',
        actionLabel: null,
        tone: 'info',
      };
    case 'connected':
      return {
        title: 'Session active',
        description:
          'The inspector is connected to the page. Element inspection and extraction tools arrive in the next phases.',
        actionLabel: null,
        tone: 'success',
      };
    case 'permission-required': {
      if (state.resetReason !== null) {
        const copy = RESET_COPY[state.resetReason];
        return {
          title: copy.title,
          description: copy.description,
          actionLabel: 'Reconnect',
          tone: 'warning',
        };
      }
      return {
        title: 'Permission needed',
        description:
          state.error?.message ??
          'Chrome needs a fresh click on the PixelSync toolbar icon before this page can be inspected.',
        actionLabel: 'Reconnect',
        tone: 'warning',
      };
    }
    case 'unsupported':
      return {
        title: 'This page can’t be inspected',
        description:
          state.error?.message ??
          'Chrome extensions cannot inspect browser pages, the Chrome Web Store, or local files. Open a regular http or https page, then connect.',
        actionLabel: 'Check active tab',
        tone: 'danger',
      };
    case 'error':
      return {
        title: 'Connection interrupted',
        description:
          state.error?.message ??
          'The inspector could not reach the page. Check that the tab is still open, then try again.',
        actionLabel: 'Try again',
        tone: 'danger',
      };
  }
}
