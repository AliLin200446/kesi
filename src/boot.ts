/**
 * The page's entry: checks that WebGL2 starts, then loads the piece. A
 * failure while loading or a lost context restarts the page, and after a few
 * restarts the recording plays (src/kiosk/).
 */
// First: in ?tour=1 its listeners must run before any other (tour/guard.ts).
import './tour/guard';
import { giveUp, restart, startWatch } from './kiosk/watch';

function webgl2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // give the test context back
    return !!gl;
  } catch {
    return false;
  }
}

if (!webgl2()) giveUp();
else {
  startWatch(document.getElementById('fabric') as HTMLCanvasElement);
  import('./main').catch((err: unknown) => restart(`the piece did not load: ${(err as Error)?.message ?? err}`));
}
