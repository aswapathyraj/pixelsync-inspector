import type {
  SessionHeartbeatRequestPayload,
  SessionHeartbeatResponseData,
  SessionResetEventPayload,
  SessionStartRequestPayload,
  SessionStartResponseData,
} from '@/core/contracts/messages';

/**
 * Application boundary for talking to the side-panel runtime. Implementations own transport
 * concerns (ports, correlation IDs, timeouts, response validation); the service owns state.
 */
export interface PanelSessionPort {
  /** Opens the runtime port if it is not already open. Idempotent. */
  ensureConnected(): void;
  /** Intentionally closes the runtime port and cancels pending requests. */
  disconnect(): void;
  /** Resolves the Chrome window that hosts this side panel. */
  getCurrentWindowId(): Promise<number>;
  startSession(payload: SessionStartRequestPayload): Promise<SessionStartResponseData>;
  renewSession(payload: SessionHeartbeatRequestPayload): Promise<SessionHeartbeatResponseData>;
  /** Fired when the background ends the active session (includes a reset reason). */
  onSessionReset(listener: (payload: SessionResetEventPayload) => void): () => void;
  /** Fired when the runtime port closes without the panel asking it to. */
  onDisconnect(listener: () => void): () => void;
  /** Fired when the user clicks the extension action while this panel is open. */
  onActionInvoked(listener: () => void): () => void;
}
