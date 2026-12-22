/**
 * Self-recovery. main.ts calls beat() after every frame it has drawn; if the
 * frames stop (an error in the frame loop, a lost picture) the page restarts.
 * A script that never returns also stops this timer: that case is caught from
 * outside, by kiosk/KESI.html, which stops hearing from the page.
 */
import { showFallback } from './fallback';
import { IN_SHELL, KIOSK } from './mode';
import { nextRestart, stalled } from './restart-policy';

const KEY = 'kesi-restarts';
let last = performance.now();
let started = false;
let leaving = false;
export function beat(): void {
  last = performance.now();
  started = true;
}

/** Tell the shell (kiosk/KESI.html). The page is sandboxed there, so it has no origin to name. */
export const tell = (what: 'beat' | 'restart' | 'refresh' | 'fallback') => window.parent.postMessage({ kesi: what }, '*');

export function restart(why: string): void {
  if (leaving) return;
  leaving = true;
  console.error(`kesi restarts: ${why}`);
  if (IN_SHELL) return tell('restart');
  let times: number[] = [];
  try {
    times = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as number[];
  } catch {
    /* no storage: go by this page only */
  }
  const next = nextRestart(times, Date.now());
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next ?? []));
  } catch {
    return giveUp(true); // restarts could not be counted, so they might never end
  }
  if (next) location.reload();
  else giveUp(true);
}

/** A fresh start while nobody is there (long-running stands); not counted as a failure. */
export function refresh(): void {
  if (leaving) return;
  leaving = true;
  if (IN_SHELL) tell('refresh');
  else location.reload();
}

/** The piece cannot run here: the recording instead. */
export function giveUp(ran = false): void {
  leaving = true;
  if (IN_SHELL) tell('fallback');
  else showFallback(ran);
}

export function startWatch(canvas: HTMLCanvasElement): void {
  // The picture cannot be brought back in place, on a stand or on an ordinary visit: start the page again.
  canvas.addEventListener('webglcontextlost', () => restart('the graphics context was lost'));
  if (!KIOSK) return;
  let checked = performance.now();
  last = checked;
  setInterval(() => {
    const now = performance.now(), gap = now - checked;
    checked = now;
    if (leaving) return;
    if (gap > 4_000 || document.hidden) last = now; // back from sleep: give it time to draw again
    if (stalled(now - last, started, !document.hidden, gap)) return restart('frames stopped');
    if (IN_SHELL && started) tell('beat'); // not before the first frame: a slow start gets the shell's longer wait
  }, 1000);
}
