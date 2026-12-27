import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SessionLease,
  type LeaseTimerHandle,
  type SessionLeaseTimers,
} from '@/content/session-lease';

const SESSION_A = 'sess_aaaaaaaaaaaaaaaaaaaaaaaa';
const SESSION_B = 'sess_bbbbbbbbbbbbbbbbbbbbbbbb';

function createManualTimers() {
  let nextHandle = 1;
  const scheduled = new Map<number, { callback: () => void; delayMs: number }>();
  const timers: SessionLeaseTimers = {
    setTimeout(callback, delayMs) {
      const handle = nextHandle++;
      scheduled.set(handle, { callback, delayMs });
      return handle as unknown as LeaseTimerHandle;
    },
    clearTimeout(handle) {
      scheduled.delete(handle as unknown as number);
    },
  };
  return {
    timers,
    scheduled,
    fire(handle: number) {
      const entry = scheduled.get(handle);
      if (entry === undefined) {
        throw new Error(`No timer scheduled for handle ${handle}`);
      }
      scheduled.delete(handle);
      entry.callback();
    },
  };
}

describe('SessionLease', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts with no active session', () => {
    const lease = new SessionLease(() => undefined);
    expect(lease.activeSessionId).toBeNull();
    expect(lease.isActive(SESSION_A)).toBe(false);
    expect(lease.renew(SESSION_A, 1000)).toBe(false);
    expect(lease.release(SESSION_A)).toBe(false);
  });

  it('activates a lease and reports expiry through the default timers', () => {
    const onExpired = vi.fn();
    const lease = new SessionLease(onExpired);
    lease.activate(SESSION_A, 6000);
    expect(lease.activeSessionId).toBe(SESSION_A);
    expect(lease.isActive(SESSION_A)).toBe(true);

    vi.advanceTimersByTime(5999);
    expect(onExpired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(onExpired).toHaveBeenCalledWith(SESSION_A);
    expect(lease.activeSessionId).toBeNull();

    // Expiry is one-shot.
    vi.advanceTimersByTime(20_000);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('renews only the active session and resets the TTL', () => {
    const manual = createManualTimers();
    const onExpired = vi.fn();
    const lease = new SessionLease(onExpired, manual.timers);

    lease.activate(SESSION_A, 6000);
    const firstHandle = [...manual.scheduled.keys()][0];
    expect(firstHandle).toBeDefined();
    expect(manual.scheduled.get(firstHandle!)?.delayMs).toBe(6000);

    expect(lease.renew(SESSION_B, 6000)).toBe(false);
    expect([...manual.scheduled.keys()]).toEqual([firstHandle]);

    expect(lease.renew(SESSION_A, 4000)).toBe(true);
    expect(manual.scheduled.has(firstHandle!)).toBe(false);
    const secondHandle = [...manual.scheduled.keys()][0];
    expect(manual.scheduled.get(secondHandle!)?.delayMs).toBe(4000);

    manual.fire(secondHandle!);
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(onExpired).toHaveBeenCalledWith(SESSION_A);
  });

  it('replaces the active lease when another session is activated', () => {
    const manual = createManualTimers();
    const onExpired = vi.fn();
    const lease = new SessionLease(onExpired, manual.timers);

    lease.activate(SESSION_A, 6000);
    lease.activate(SESSION_B, 3000);
    expect(lease.activeSessionId).toBe(SESSION_B);
    expect(lease.isActive(SESSION_A)).toBe(false);
    expect(manual.scheduled.size).toBe(1);

    const handle = [...manual.scheduled.keys()][0]!;
    manual.fire(handle);
    expect(onExpired).toHaveBeenCalledWith(SESSION_B);
    expect(lease.activeSessionId).toBeNull();
  });

  it('releases only the active session and cancels its timer', () => {
    const manual = createManualTimers();
    const onExpired = vi.fn();
    const lease = new SessionLease(onExpired, manual.timers);

    lease.activate(SESSION_A, 6000);
    expect(lease.release(SESSION_B)).toBe(false);
    expect(lease.activeSessionId).toBe(SESSION_A);
    expect(manual.scheduled.size).toBe(1);

    expect(lease.release(SESSION_A)).toBe(true);
    expect(lease.activeSessionId).toBeNull();
    expect(manual.scheduled.size).toBe(0);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('ignores a stale timer callback that fires for a session that is no longer active', () => {
    const manual = createManualTimers();
    const onExpired = vi.fn();
    const lease = new SessionLease(onExpired, manual.timers);

    lease.activate(SESSION_A, 6000);
    const staleHandle = [...manual.scheduled.keys()][0]!;
    const staleCallback = manual.scheduled.get(staleHandle)!.callback;
    lease.activate(SESSION_B, 6000);

    // Simulate a timer source that invokes an already-cleared callback.
    staleCallback();
    expect(onExpired).not.toHaveBeenCalled();
    expect(lease.activeSessionId).toBe(SESSION_B);
  });

  it('rejects non-positive and non-finite TTLs', () => {
    const lease = new SessionLease(() => undefined);
    expect(() => lease.activate(SESSION_A, 0)).toThrow(RangeError);
    expect(() => lease.activate(SESSION_A, -5)).toThrow(RangeError);
    expect(() => lease.activate(SESSION_A, Number.NaN)).toThrow(RangeError);
    expect(() => lease.activate(SESSION_A, Number.POSITIVE_INFINITY)).toThrow(RangeError);

    lease.activate(SESSION_A, 1000);
    expect(() => lease.renew(SESSION_A, 0)).toThrow(RangeError);
    // The previous timer stays armed after a rejected renewal.
    expect(lease.activeSessionId).toBe(SESSION_A);
  });
});
