import type { PanelSessionPort } from '@/core/application/ports/panel-session-port';
import { createAppError, toAppError, type AppError } from '@/core/contracts/errors';
import type { SessionResetEventPayload } from '@/core/contracts/messages';
import { HEARTBEAT_INTERVAL_MS, type ResetReason } from '@/core/contracts/protocol';
import type { PageIdentity } from '@/core/domain/elements/page-identity';

export type SessionPhase =
  'idle' | 'connecting' | 'connected' | 'permission-required' | 'unsupported' | 'error';

export interface SessionState {
  readonly phase: SessionPhase;
  readonly sessionId: string | null;
  readonly page: PageIdentity | null;
  readonly error: AppError | null;
  readonly resetReason: ResetReason | null;
}

export const INITIAL_SESSION_STATE: SessionState = {
  phase: 'idle',
  sessionId: null,
  page: null,
  error: null,
  resetReason: null,
};

function statesEqual(a: SessionState, b: SessionState): boolean {
  return (
    a.phase === b.phase &&
    a.sessionId === b.sessionId &&
    a.page === b.page &&
    a.error === b.error &&
    a.resetReason === b.resetReason
  );
}

function stateForError(error: AppError, resetReason: ResetReason | null = null): SessionState {
  let phase: SessionPhase = 'error';
  if (error.code === 'PERMISSION_REQUIRED' || error.code === 'STALE_SESSION') {
    phase = 'permission-required';
  } else if (error.code === 'UNSUPPORTED_PAGE') {
    phase = 'unsupported';
  }
  return {
    phase,
    sessionId: null,
    page: null,
    error,
    resetReason,
  };
}

/**
 * Owns the side-panel inspection session state machine. It is UI-agnostic and exposes a
 * `useSyncExternalStore`-compatible surface (`subscribe`, `getState`, arrow-bound `connect`).
 */
export class InspectionSessionService {
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): SessionState => this.state;

  readonly connect = async (force = false): Promise<void> => {
    if (!force) {
      if (this.state.phase === 'connected') {
        return;
      }
      if (this.connectPromise) {
        return this.connectPromise;
      }
    }

    // Invalidate any in-flight attempt and tear down the previous transport connection.
    this.generation += 1;
    this.stopHeartbeat();
    this.disconnectPort();
    this.connectPromise = null;

    const generation = ++this.generation;
    this.updateState({
      phase: 'connecting',
      sessionId: null,
      page: null,
      error: null,
      resetReason: null,
    });

    const attempt = this.performConnect(generation);
    this.connectPromise = attempt;
    try {
      await attempt;
    } finally {
      if (this.connectPromise === attempt) {
        this.connectPromise = null;
      }
    }
  };

  readonly handleActionInvoked = (): void => {
    void this.connect(true);
  };

  private readonly handleSessionReset = (payload: SessionResetEventPayload): void => {
    if (this.state.phase !== 'connected' && this.state.phase !== 'connecting') {
      return;
    }
    this.invalidateConnection();
    this.updateState({
      phase: 'permission-required',
      sessionId: null,
      page: null,
      error: null,
      resetReason: payload.reason,
    });
  };

  private readonly handleUnexpectedDisconnect = (): void => {
    if (this.intentionalDisconnect) {
      return;
    }
    if (this.state.phase !== 'connected' && this.state.phase !== 'connecting') {
      return;
    }
    this.failWithError(
      createAppError(
        'NO_RECEIVER',
        'The connection to the PixelSync background service was interrupted. Reconnect to continue.',
        { recoverable: true },
      ),
    );
  };

  private state: SessionState = INITIAL_SESSION_STATE;
  private readonly listeners = new Set<() => void>();
  private generation = 0;
  private heartbeatTimer: ReturnType<typeof globalThis.setInterval> | null = null;
  private heartbeatInFlight = false;
  private connectPromise: Promise<void> | null = null;
  private intentionalDisconnect = false;

  constructor(private readonly port: PanelSessionPort) {
    this.port.onSessionReset(this.handleSessionReset);
    this.port.onDisconnect(this.handleUnexpectedDisconnect);
    this.port.onActionInvoked(this.handleActionInvoked);
  }

  private async performConnect(generation: number): Promise<void> {
    try {
      this.port.ensureConnected();
      const windowId = await this.port.getCurrentWindowId();
      if (!this.isCurrent(generation)) {
        return;
      }
      const session = await this.port.startSession({ windowId });
      if (!this.isCurrent(generation)) {
        return;
      }
      this.updateState({
        phase: 'connected',
        sessionId: session.sessionId,
        page: session.page,
        error: null,
        resetReason: null,
      });
      this.startHeartbeat(session.sessionId);
    } catch (error) {
      if (!this.isCurrent(generation)) {
        return;
      }
      this.failWithError(toAppError(error, 'Could not start the inspection session.'));
    }
  }

  private async sendHeartbeat(sessionId: string): Promise<void> {
    if (this.heartbeatInFlight || this.state.phase !== 'connected') {
      return;
    }
    if (this.state.sessionId !== sessionId) {
      return;
    }
    const generation = this.generation;
    this.heartbeatInFlight = true;
    try {
      await this.port.renewSession({ sessionId });
    } catch (error) {
      if (
        generation !== this.generation ||
        this.state.phase !== 'connected' ||
        this.state.sessionId !== sessionId
      ) {
        return;
      }
      this.failWithError(toAppError(error, 'The inspection session could not be renewed.'));
    } finally {
      this.heartbeatInFlight = false;
    }
  }

  private startHeartbeat(sessionId: string): void {
    this.stopHeartbeat();
    this.heartbeatTimer = globalThis.setInterval(() => {
      void this.sendHeartbeat(sessionId);
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      globalThis.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private failWithError(error: AppError): void {
    this.invalidateConnection();
    this.updateState(stateForError(error));
  }

  private invalidateConnection(): void {
    this.generation += 1;
    this.connectPromise = null;
    this.stopHeartbeat();
    this.disconnectPort();
  }

  private disconnectPort(): void {
    this.intentionalDisconnect = true;
    try {
      this.port.disconnect();
    } catch {
      // A transport that is already closing has nothing left to clean up.
    } finally {
      this.intentionalDisconnect = false;
    }
  }

  private isCurrent(generation: number): boolean {
    return generation === this.generation && this.state.phase === 'connecting';
  }

  private updateState(next: SessionState): void {
    if (statesEqual(this.state, next)) {
      return;
    }
    this.state = next;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}
