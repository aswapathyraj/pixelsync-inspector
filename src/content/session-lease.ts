export type LeaseTimerHandle = ReturnType<typeof globalThis.setTimeout>;

export interface SessionLeaseTimers {
  setTimeout(callback: () => void, delayMs: number): LeaseTimerHandle;
  clearTimeout(handle: LeaseTimerHandle): void;
}

const DEFAULT_TIMERS: SessionLeaseTimers = {
  setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clearTimeout: (handle) => {
    globalThis.clearTimeout(handle);
  },
};

function assertPositiveTtl(ttlMs: number): void {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new RangeError('Lease TTL must be a positive, finite number of milliseconds.');
  }
}

/**
 * Holds the single active inspection lease for a content-script instance.
 * Activating a lease replaces any previous one; renewals only succeed for the active session.
 * Expiry clears the lease before invoking the callback so duplicate reports cannot be sent.
 */
export class SessionLease {
  private activeId: string | null = null;
  private timer: LeaseTimerHandle | null = null;

  constructor(
    private readonly onExpired: (sessionId: string) => void,
    private readonly timers: SessionLeaseTimers = DEFAULT_TIMERS,
  ) {}

  get activeSessionId(): string | null {
    return this.activeId;
  }

  isActive(sessionId: string): boolean {
    return this.activeId === sessionId;
  }

  activate(sessionId: string, ttlMs: number): void {
    assertPositiveTtl(ttlMs);
    this.clearTimer();
    this.activeId = sessionId;
    this.arm(sessionId, ttlMs);
  }

  renew(sessionId: string, ttlMs: number): boolean {
    if (this.activeId !== sessionId) {
      return false;
    }
    assertPositiveTtl(ttlMs);
    this.clearTimer();
    this.arm(sessionId, ttlMs);
    return true;
  }

  release(sessionId: string): boolean {
    if (this.activeId !== sessionId) {
      return false;
    }
    this.clearTimer();
    this.activeId = null;
    return true;
  }

  private arm(sessionId: string, ttlMs: number): void {
    this.timer = this.timers.setTimeout(() => {
      this.timer = null;
      if (this.activeId !== sessionId) {
        return;
      }
      this.activeId = null;
      this.onExpired(sessionId);
    }, ttlMs);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      this.timers.clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
