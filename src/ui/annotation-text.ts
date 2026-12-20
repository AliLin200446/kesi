/**
 * Bilingual annotation text for weave events (CONTRACT §7: the weaving
 * layer gives codes, the interface writes the words). Restrained: a few
 * words each. Kinds the scheduler does not emit (turn-slit, jie) have none.
 */
import type { WeaveEvent } from '../contracts';

export interface AnnotationText { zh: string; en: string }

/** Higher shows first when several events compete. */
export const ANNOTATION_PRIORITY: Partial<Record<WeaveEvent['kind'], number>> = {
  'wait-below': 7, 'slit-long': 6, qiang: 5, 'guan-step': 4, join: 3, outline: 3, 'run-end': 2, 'run-start': 1,
};

export function annotationText(e: WeaveEvent, slitMinRun: number): AnnotationText | null {
  const count = typeof e.data?.count === 'number' && e.data.count > 1 ? ` ×${e.data.count}` : '';
  switch (e.kind) {
    case 'run-start': return { zh: `换梭${count}`, en: 'new shuttle' };
    case 'run-end': return { zh: `剪线，留线头${count}`, en: 'cut; the tail stays on the back' };
    case 'wait-below': return { zh: '等下方先织到这一行', en: 'waits for the block below' };
    case 'join': return { zh: `搭梭：两色共绕一根经线${count}`, en: 'join: both colours wrap one warp' };
    case 'slit-long':
      return slitMinRun <= 1
        ? { zh: `两色各自折返，留下缝${count}`, en: 'a slit opens: both colours turn back' }
        : { zh: `缝长到 ${slitMinRun} 行${count}`, en: `slit reaches ${slitMinRun} rows` };
    case 'qiang': return { zh: '戗：齿口交错', en: 'qiang: teeth interlock' };
    case 'outline': return { zh: '勾：沿边界勾一道线', en: 'outline along the boundary' };
    case 'guan-step': return { zh: '掼：换一级', en: 'guan: next shade' };
    default: return null;
  }
}
