/**
 * `?kiosk=1`: the piece on an exhibition stand (docs/KIOSK.md). A public
 * machine: no expert panel, no data layer, no file dialogs, no share sheet;
 * the ways to keep a piece are on the finished screen; and it restarts
 * itself (watch.ts). The tour is never a kiosk.
 */
const q = new URLSearchParams(location.search);
/** Inside kiosk/KESI.html, which restarts this page even when it hangs. It names the frame: a page written into a frame has no address of its own. */
export const IN_SHELL = window.name === 'kesi-shell' && window.parent !== window;
export const KIOSK = IN_SHELL || (q.get('kiosk') === '1' && !/^(1|long)$/.test(q.get('tour') ?? ''));

if (KIOSK) {
  document.documentElement.classList.add('kiosk');
  const stop = (e: Event) => e.preventDefault();
  // Nothing that leaves the piece: no menu, no dragged or dropped file, no page zoom.
  for (const t of ['contextmenu', 'dragstart', 'dragover', 'drop', 'gesturestart']) window.addEventListener(t, stop, { capture: true });
  window.addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { capture: true, passive: false });
}
