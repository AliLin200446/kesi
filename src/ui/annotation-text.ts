/**
 * Annotation text for weave events (CONTRACT §7: the weaving layer gives
 * codes, the interface writes the words). One to three English words; kesi
 * terms as 中文 + pinyin (`term`). No colour names, numbers or counts.
 * Kinds the scheduler does not emit (turn-slit, jie) have none.
 */
import type { WeaveEvent } from '../contracts';

/** `term`: the kesi term in Chinese, shown before the words (lang="zh"). */
export interface AnnotationText { en: string; term?: string }

/** Higher shows first when several events compete. */
export const ANNOTATION_PRIORITY: Partial<Record<WeaveEvent['kind'], number>> = {
  'wait-below': 7, 'slit-long': 6, qiang: 5, 'guan-step': 4, join: 3, outline: 3, 'run-end': 2, 'run-start': 1,
};

export function annotationText(e: WeaveEvent): AnnotationText | null {
  switch (e.kind) {
    case 'run-start': return { en: 'Shuttle change' };
    case 'run-end': return { en: 'Thread cut' };
    case 'wait-below': return { en: 'Waiting for the block below' };
    case 'join': return { term: '搭梭', en: 'dasuo' };
    case 'slit-long': return { en: 'Slit' };
    case 'qiang': return { term: '戗', en: 'qiang' };
    case 'outline': return { term: '勾', en: 'gōu' };
    case 'guan-step': return { term: '掼', en: 'guàn' };
    default: return null;
  }
}
