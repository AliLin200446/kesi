/**
 * ?tour=1: the scripted 30-second tour for a screen recording (tour.ts);
 * ?tour=long: the three-minute one (long.ts).
 * Imported first in main.ts, so its listeners run before any other: while
 * the tour plays, real mouse, touch, wheel and key input is swallowed (a
 * hand resting on the mouse cannot change a take); the tour's own events
 * are synthetic (isTrusted false) and pass. The system cursor is hidden;
 * the tour draws its own.
 */
const mode = new URLSearchParams(location.search).get('tour');
/** `?tour=long`: the captioned three-minute tour (long.ts). */
export const TOUR_LONG = mode === 'long';
export const TOUR = mode === '1' || TOUR_LONG;

const TYPES = [
    'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave',
    'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu', 'auxclick',
    'touchstart', 'touchmove', 'touchend', 'wheel', 'keydown', 'keyup', 'keypress',
    'dragenter', 'dragover', 'dragleave', 'drop', // a file dropped mid-take would replace the drawing
];
const swallow = (e: Event) => {
  if (!e.isTrusted) return;
  e.stopImmediatePropagation();
  if (e.cancelable) e.preventDefault();
};
if (TOUR) {
  document.documentElement.classList.add('tour');
  for (const t of TYPES) window.addEventListener(t, swallow, { capture: true, passive: false });
}

/** Give the page back to real input (the tour failed part-way). */
export function releaseTour(): void {
  document.documentElement.classList.remove('tour');
  for (const t of TYPES) window.removeEventListener(t, swallow, { capture: true });
}
