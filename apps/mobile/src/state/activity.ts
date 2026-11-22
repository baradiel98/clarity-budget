/**
 * Phase 9E (audit M4): when the person last touched or typed in Clarity, for the foreground idle lock.
 *
 * Only genuine input calls `mark`: a touch starting or moving anywhere in the app (captured once at the root, see
 * `SessionProvider`) and text typed into an `Input`. Rendering, timers, data refreshes and lifecycle events never do.
 * While a session is unlocked the session installs a guard: input that arrives after the timeout has already passed
 * locks the app instead of keeping it open (a late touch never revives an expired session).
 */
type Guard = (now: number) => boolean; // true = the session has expired and is being locked

let lastAt = Date.now();
let guard: Guard | null = null;

export const userActivity = {
  get lastAt(): number {
    return lastAt;
  },
  /** Record input. Returns false when the input arrived after the timeout (the app locks instead). */
  mark(now = Date.now()): boolean {
    if (guard?.(now)) return false;
    lastAt = now;
    return true;
  },
  /** A new session starts its own idle period (input before an unlock never counts for it). */
  reset(now = Date.now()): void {
    lastAt = now;
  },
  setGuard(g: Guard | null): void {
    guard = g;
  },
};

/** The idle timeout in ms. Settings validation keeps it 1–240 minutes; anything else falls back to the shortest (1). */
export function idleTimeoutMs(autoLockMinutes: number): number {
  const m = Number.isFinite(autoLockMinutes) && autoLockMinutes >= 1 ? Math.min(autoLockMinutes, 240) : 1;
  return m * 60_000;
}

/** Ms left before the idle lock (0 or less = lock now). Pure, for tests. */
export function idleRemainingMs(lastActivityAt: number, now: number, autoLockMinutes: number): number {
  return lastActivityAt + idleTimeoutMs(autoLockMinutes) - now;
}

export function idleExpired(lastActivityAt: number, now: number, autoLockMinutes: number): boolean {
  return idleRemainingMs(lastActivityAt, now, autoLockMinutes) <= 0;
}
