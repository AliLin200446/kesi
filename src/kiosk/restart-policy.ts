/**
 * How often the piece may restart itself before it gives up and plays the
 * recording: `max` restarts within `windowMs`. The same numbers are in
 * kiosk/KESI.html (which cannot import this file).
 */
export const RESTARTS = { max: 3, windowMs: 180_000, retryMs: 300_000 } as const;

/** The restarts still counted at `now`, with this one added; null = too many, stop restarting. */
export function nextRestart(times: number[], now: number): number[] | null {
  const recent = times.filter((t) => now - t < RESTARTS.windowMs && t <= now);
  return recent.length >= RESTARTS.max ? null : [...recent, now];
}

/** Seconds without a drawn frame before a visible page counts as stopped: longer while it is still loading. */
export const STALL = { loadingMs: 50_000, runningMs: 10_000 } as const;
/**
 * Has the page stopped? `gap` is the time since the last check: a long one
 * means the machine slept or the page was put aside, which is not a stall.
 */
export function stalled(sinceFrame: number, started: boolean, visible: boolean, gap: number): boolean {
  if (!visible || gap > 4_000) return false;
  return sinceFrame > (started ? STALL.runningMs : STALL.loadingMs);
}
