/**
 * ?tour=long: the captioned tour for the submission video (at most three
 * minutes; docs/submission/VIDEO-SHOTLIST.md). Like the short tour it only
 * sends events to the real interface. It opens with the finished cloth, goes
 * back to the first screen, and then makes that same cloth: before it starts,
 * the same drawing and the same choices are made once behind a cover, without
 * the pauses, so what is shown first is really what is woven later (checked at
 * the end, see the console). No name and no address appear.
 */
import { $, cellOf, Cursor, find, nearest, sleep, type TourHooks } from './tour';

/** Seconds from the start: each part begins at its mark. */
export const MARKS = {
  light: 4, record: 9, rewind: 14.5, begin: 21, draw: 24, choose: 41, edge: 62, weave: 89, follow: 101, step: 112, off: 128, end: 154, stop: 166,
} as const;

/** With `quick`, the same moves without the pauses (the preparation behind the cover). */
class Pace {
  private t0 = performance.now();
  constructor(readonly quick: boolean) {}
  start(): void { this.t0 = performance.now(); }
  get seconds(): number { return (performance.now() - this.t0) / 1000; }
  ms(x: number): number { return this.quick ? Math.min(x, 1) : x; }
  wait(ms: number): Promise<void> { return sleep(this.ms(ms)); }
  async at(s: number): Promise<void> {
    if (this.quick) return;
    const ms = s * 1000 - (performance.now() - this.t0);
    if (ms > 0) await sleep(ms);
    else if (ms < -40) console.info(`tour: the ${s} s mark was reached ${(-ms / 1000).toFixed(2)} s late`);
  }
}

const caption = document.createElement('div');
caption.id = 'tour-caption';
/** The line under the picture; '' takes it away. Runs of Chinese are marked as such. */
async function say(p: Pace, text: string): Promise<void> {
  if (p.quick) return;
  caption.classList.remove('on');
  if (caption.textContent) await sleep(300);
  caption.innerHTML = text.replace(/[\u4e00-\u9fff]+/g, (zh) => `<span lang="zh">${zh}</span>`);
  if (text) caption.classList.add('on');
}

const stage = async (s: string) => {
  for (let i = 0; i < 100 && (document.body.dataset.stage !== s || document.body.classList.contains('fading')); i++) await sleep(50);
};

export async function runLongTour(h: TourHooks): Promise<void> {
  const cover = document.createElement('div');
  cover.id = 'tour-cover';
  document.body.append(cover, caption);
  h.holdFinish(true);
  const cur = new Cursor(window.innerWidth * 0.62, window.innerHeight * 0.72);
  try {
    // ---- Behind the cover: make the cloth once ----
    const quick = new Pace(true);
    await begin(cur, quick);
    await draw(h, cur, quick);
    await choose(h, cur, quick);
    await stage('weave');
    h.showCloth();
    const first = h.clothKey();
    await sleep(400);

    // ---- The take ----
    const p = new Pace(false);
    p.start();
    cover.classList.add('off');
    await opening(h, p);
    await begin(cur, p);
    await draw(h, cur, p);
    await choose(h, cur, p);
    await weave(cur, p, h);
    await off(h, cur, p);
    await ending(h, cur, p);
    console.info(`tour: done in ${p.seconds.toFixed(2)} s; the cloth is ${h.clothKey() === first ? 'the one shown first' : 'NOT the one shown first'}`);
  } catch (e) {
    cur.remove();
    cover.remove();
    document.body.classList.remove('tour-clean');
    caption.remove();
    throw e;
  }
}

async function opening(h: TourHooks, p: Pace): Promise<void> {
  document.body.classList.add('tour-clean'); // the cloth alone, without the panels of ③
  await p.wait(500);
  await say(p, '缂丝 kesi, silk tapestry: each coloured weft turns back where its colour ends.');
  await p.at(MARKS.light);
  $<HTMLButtonElement>('#viewbar [data-t="backlit"]').click();
  await say(p, 'Held to the light, it shows where two colours met and each weft turned back.');
  await p.at(MARKS.record);
  h.showFinish();
  await say(p, 'Its record: how many shuttles it took, and what each choice left in the cloth.');
  await p.at(MARKS.rewind);
  await say(p, '');
  h.rewind(); // fades, resets everything, and the first screen weaves the sample
  await p.wait(900);
  document.body.classList.remove('tour-clean');
  await say(p, 'Back to the start. Every step that made this cloth follows.');
}

async function begin(cur: Cursor, p: Pace): Promise<void> {
  await p.at(MARKS.begin);
  cur.fade(!p.quick);
  await cur.toEl(await find('#idle .begin'), p.ms(1100));
  await p.wait(250);
  await cur.click(p.ms(90));
  await stage('draw');
}

// ---- ① ----
async function draw(h: TourHooks, cur: Cursor, p: Pace): Promise<void> {
  await say(p, '1 · Draw. The pattern is already a grid: warps across, rows of weft going up.');
  await p.at(MARKS.draw);
  const d0 = h.drawing();
  const ochre = nearest(d0.palette, [184, 140, 62]);
  const madder = nearest(d0.palette, [150, 70, 55], d0.cells); // the red curl
  await cur.toEl(await find(`#left .swatches > :nth-child(${ochre + 1})`), p.ms(1200));
  await cur.click(p.ms(90));
  const { x, y } = stalk(d0.warps, d0.rows, 0);
  const [sx, sy] = h.cellToCss(x, y);
  await cur.to(sx, sy, p.ms(1100));
  for (let i = 0; i < 3; i++) {
    cur.key(']'); // the brush circle grows
    await p.wait(260);
  }
  await say(p, 'A stalk in ochre thread: two long upright edges, where slits will open.');
  await p.wait(500);
  cur.down();
  for (let i = 1; i <= STALK; i++) {
    await p.wait(110);
    const c = stalk(d0.warps, d0.rows, i);
    cur.jump(...h.cellToCss(c.x, c.y));
  }
  cur.up();
  await p.wait(700);
  await say(p, 'Filling a block changes one colour area, and with it one group of shuttles.');
  await cur.toEl(await find('#left .main-tools button:nth-child(2)'), p.ms(1000));
  await cur.click(p.ms(90));
  const [cw, cr] = cellOf(h.drawing(), madder);
  await cur.to(...h.cellToCss(cw, cr), p.ms(1100));
  await p.wait(500);
  await cur.click(p.ms(90));
  await p.at(MARKS.choose - 2);
  await say(p, ''); // the step bar is under the words
  await cur.toEl(await find('#stepnav .next'), p.ms(1000));
  await cur.click(p.ms(90));
  await stage('tech');
}
const STALK = 24;
/** The stalk's path: up from the bottom edge, below the cloud's tail, nearly upright. */
function stalk(W: number, R: number, i: number): { x: number; y: number } {
  const u = i / STALK;
  return { x: W * (0.2 + 0.008 * Math.sin(u * Math.PI * 0.9)), y: R * (0.015 + 0.29 * u) };
}

// ---- ② ----
const card = (zh: string) => find(`#guide .gcard[aria-label^="${zh}"]`);
async function choose(h: TourHooks, cur: Cursor, p: Pace): Promise<void> {
  const pick = async (zh: string, text: string, hold: number) => {
    await cur.toEl(await card(zh), p.ms(800));
    await cur.click(p.ms(90)); // the cloth is rewoven at once
    await say(p, text);
    await p.wait(hold);
  };
  await say(p, '2 · Choose how each part is woven. The line points at the place in question.');
  await p.at(MARKS.choose + 4.5);
  await pick('掼', '掼 guàn, stepped shading: the colour goes from shade to shade along its outline.', 5200);
  await cur.toEl(await find('#guide .next'), p.ms(700));
  await cur.click(p.ms(90)); // on to the cloud's edge
  await p.wait(900);
  await pick('木梳戗', '木梳戗 mushu qiang, comb hatching: even teeth of one colour run into the other.', 5200);

  // One edge, three ways: the stalk's, picked on the cloth itself.
  await p.at(MARKS.edge);
  await say(p, 'Now one edge of the stalk. It can be woven in several ways; here are three, held to the light.');
  const d = h.drawing();
  const c = stalk(d.warps, d.rows, STALK / 2);
  const row = Math.floor(c.y), W = d.warps;
  const inside = d.cells[row * W + Math.floor(c.x)];
  let w = Math.floor(c.x);
  while (d.cells[row * W + w + 1] === inside) w++;
  await cur.to(...h.cellToCss(w + 1, row + 0.5), p.ms(1100));
  await p.wait(200);
  await cur.click(p.ms(90));
  await p.wait(1500);
  if (!p.quick) await threeWays(h, cur, p, w + 1, row + 0.5);
  await pick('搭梭', 'For this cloth: joined.', 0);
  await p.at(MARKS.weave - 1.6);
  await say(p, '');
  await cur.toEl(await find('#stepnav .next'), p.ms(900));
  await cur.click(p.ms(90));
}
/** The same edge of the same cloth, really woven each way, held to the light from one camera position. */
async function threeWays(h: TourHooks, cur: Cursor, p: Pace, w: number, r: number): Promise<void> {
  const cover = $('#tour-cover');
  const cut = async (change: () => void) => {
    cover.classList.add('fast');
    cover.classList.remove('off');
    await sleep(320);
    change();
    await sleep(250);
    cover.classList.add('off');
  };
  cur.fade(false);
  await cut(() => {
    document.body.classList.add('tour-clean');
    h.cut('weave');
    h.showCloth();
    h.reweave('slit');
    h.closeUp(w, r, 34);
  });
  await say(p, 'Left open: both colours turn back on neighbouring warps, and a long slit runs up the edge.');
  await sleep(4600);
  h.reweave('changduan');
  await say(p, '长短戗 changduan qiang, long and short teeth: the long slit is broken into many small ones.');
  await sleep(4600);
  h.reweave('join');
  await say(p, '搭梭 dasuo, a join: at intervals the weft wraps a warp across the edge, and the slit is cut short.');
  await sleep(4600);
  h.reweave('slit'); // as it was: the choice itself is made in ②
  await cut(() => {
    h.cut('tech');
    document.body.classList.remove('tour-clean');
  });
  cur.fade(true);
}

// ---- ③ ----
async function weave(cur: Cursor, p: Pace, h: TourHooks): Promise<void> {
  await stage('weave');
  await say(p, '3 · Weave. Each shuttle crosses only its own colour, there and back; the comb beats it down.');
  await cur.to(window.innerWidth * 0.5, window.innerHeight * 0.86, 900);
  cur.fade(false);
  await p.at(MARKS.follow);
  cur.fade(true);
  const follow = await find('.panel.weave [data-t="follow"]');
  await cur.toEl(follow, 800);
  await cur.click();
  await say(p, 'The cloth grows block by block, not line by line. A block waits until what lies under it is woven.');
  await cur.to(window.innerWidth * 0.5, window.innerHeight * 0.7, 800);
  cur.fade(false);
  await p.at(MARKS.step);
  cur.fade(true);
  await cur.toEl(follow, 800);
  await cur.click(); // the camera steps back
  await say(p, 'The order comes from the drawing. In this model, any order the rules allow gives the same cloth.');
  await cur.to(window.innerWidth * 0.5, window.innerHeight * 0.7, 800);
  cur.fade(false);
  for (let i = 0; i < 200 && !h.woven(); i++) await sleep(50);
  if (!h.woven()) throw new Error('tour: the weave did not finish in time; record again on a faster computer');
}

async function off(h: TourHooks, cur: Cursor, p: Pace): Promise<void> {
  await p.at(MARKS.off);
  cur.fade(true);
  await cur.toEl(await find('.panel.weave [data-v="off"]'), 800);
  await cur.click();
  await say(p, 'Off the loom.');
  await cur.to(window.innerWidth * 0.66, window.innerHeight * 0.55, 900);
  await h.swing(0.5, 1500);
  await cur.toEl(await find('#viewbar .status'), 700);
  await cur.click(); // the view switches open
  await sleep(300);
  await cur.toEl(await find('#viewbar [data-t="slits"]'), 500);
  await cur.click();
  await say(p, 'Every slit, marked: long along the open edges, scattered where the teeth are.');
  await sleep(4600);
  await cur.click(); // marks off
  await cur.toEl(await find('#viewbar [data-t="backlit"]'), 600);
  await cur.click();
  await say(p, 'The same slits with light behind them. Nothing is painted on: they are gaps between warps.');
  await sleep(4600);
  await cur.click();
  await cur.toEl(await find('#viewbar [data-t="flipped"]'), 500);
  await cur.click();
  await say(p, 'The back: in this model every shuttle leaves a loose end where it starts and where it stops.');
  await cur.toEl(await find('#viewbar .status'), 600);
  await cur.click();
  cur.fade(false);
}

async function ending(h: TourHooks, cur: Cursor, p: Pace): Promise<void> {
  await p.at(MARKS.end);
  setTimeout(() => cur.remove(), 500);
  await say(p, '');
  h.holdFinish(false);
  h.showFinish();
  await sleep(2600);
  await say(p, 'Draw something else, or choose differently, and the cloth and its record change with it.');
  await p.at(MARKS.stop - 4);
  await say(p, '');
  await p.at(MARKS.stop); // the last frame: the cloth and its record
}
