/**
 * Where WebGL2 cannot run (or keeps failing), a recording of the piece plays
 * in a loop: the piece's own video export (docs/KIOSK.md says how it was
 * made). It says that it is a recording.
 */
import mp4 from '../assets/fallback.mp4';
import { KIOSK } from './mode';
import { RESTARTS } from './restart-policy';

/** `ran`: the piece did start here, but kept stopping. */
export function showFallback(ran: boolean): void {
  document.body.className = 'fallback';
  const el = document.createElement('section');
  el.id = 'fallback';
  el.innerHTML = `<video autoplay loop muted playsinline><source src="${mp4}" type="video/mp4"></video>
    <p><span lang="zh">缂丝</span> <i>kesi</i> · A recording of the piece.${KIOSK ? '' : ran ? ' The live version stopped several times; reload the page to try again.' : ' The live version needs WebGL2, which this browser could not start.'}</p>`;
  document.body.append(el);
  void el.querySelector('video')!.play().catch(() => undefined); // autoplay refused: the first frame stands
  if (KIOSK) setTimeout(() => location.reload(), RESTARTS.retryMs); // try the live piece again later
}
