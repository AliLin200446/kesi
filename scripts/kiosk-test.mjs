/**
 * Plays the exhibition package the way a stand would run it: opened from
 * files in a folder of its own, in a browser with a new, empty profile and no
 * network, by touch. Then breaks it on purpose. Not part of the build.
 *   npm run build:kiosk && node scripts/kiosk-test.mjs "<path to a Chrome or Chromium binary>" [folder for screenshots]
 */
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [bin, shots] = process.argv.slice(2);
if (!bin) throw new Error('usage: kiosk-test.mjs <chrome binary> [screenshots folder]');
if (shots) mkdirSync(shots, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'kesi kiosk ')); // a path with spaces, away from the project
cpSync('dist-kiosk', join(tmp, 'package'), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, note = '') => {
  results.push(ok);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${note ? ` (${note})` : ''}`);
};

const running = new Set();
process.on('exit', () => running.forEach((p) => p.kill('SIGKILL'))); // also when the test times out

/** `before`: a script to run in the piece before its own. */
async function open(name, flags = [], before = '') {
  const proc = spawn(bin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(tmp, `profile-${name}`)}`, '--no-first-run',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--autoplay-policy=no-user-gesture-required', '--window-size=1920,1080', ...flags, 'about:blank']);
  running.add(proc);
  const url = await new Promise((r, no) => {
    let b = '';
    proc.stderr.on('data', (d) => { const m = /ws:\/\/\S+/.exec((b += d)); if (m) r(m[0]); });
    setTimeout(() => no(new Error('the browser did not start')), 20_000);
  });
  const ws = new WebSocket(url);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map(), requests = [], errors = [];
  const b = { app: null, opened: 0, requests, errors };
  const send = (method, params = {}, sessionId) => new Promise((a, no) => { waiting.set(++id, [a, no]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const [a, no] = waiting.get(m.id); waiting.delete(m.id); return m.error ? no(new Error(m.error.message)) : a(m.result); }
    if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Target.attachedToTarget' && m.params.targetInfo.type === 'iframe') {
      b.app = m.params.sessionId;
      b.opened++;
      for (const d of ['Network', 'Runtime']) void send(`${d}.enable`, {}, b.app).catch(() => {});
      if (before) void send('Page.enable', {}, b.app).catch(() => {}), void send('Page.addScriptToEvaluateOnNewDocument', { source: before }, b.app).catch(() => {});
      void send('Runtime.runIfWaitingForDebugger', {}, b.app).catch(() => {});
    }
  };
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId: shell } = await send('Target.attachToTarget', { targetId, flatten: true });
  for (const d of ['Page', 'Network', 'Runtime']) await send(`${d}.enable`, {}, shell);
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, shell);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true }, shell);
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: !!before, flatten: true }, shell);
  const ev = async (x, s) => {
    const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }, s);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  Object.assign(b, {
    send, shell: (x) => ev(x, shell), piece: (x) => ev(x, b.app),
    until: async (what, ms, where = 'piece') => {
      for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) {
        const v = await Promise.race([b[where](what).catch(() => false), sleep(700)]);
        if (v) return Date.now() - t;
      }
      return -1;
    },
    /** A finger on the element, through the whole page (as the browser delivers it). */
    tap: async (sel) => {
      const at = await b.piece(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.checkVisibility({opacityProperty:true,visibilityProperty:true}));if(!e)return null;const r=e.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;const h=document.elementFromPoint(x,y);return h&&(e===h||e.contains(h))?[x,y]:null})()`);
      if (!at) return false;
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at[0], y: at[1] }] }, shell);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, shell);
      return true;
    },
    shot: async (file) => {
      if (!shots) return;
      const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }, shell);
      writeFileSync(join(shots, file), Buffer.from(data, 'base64'));
    },
    downloads: (dir) => send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir }),
    close: () => new Promise((r) => { proc.once('exit', r); proc.kill(); }),
  });
  await send('Page.navigate', { url: pathToFileURL(join(tmp, 'package', 'KESI.html')).href }, shell);
  return b;
}
const IDLE = `document.body.classList.contains('idle') && !document.body.classList.contains('fading') && !!document.querySelector('#idle .use:not([hidden])')`;
const RECORDING = `(()=>{const v=document.querySelector('video');return !!v&&v.currentTime>0.3})()`;
const visible = (sel) => `[...document.querySelectorAll('${sel}')].some(e=>e.checkVisibility({opacityProperty:true,visibilityProperty:true}))`;

async function quickPath() {
  const b = await open('path');
  const dl = join(tmp, 'saved');
  mkdirSync(dl);
  await b.downloads(dl);
  const opens = (await b.until(IDLE, 20_000)) >= 0;
  check('the first screen opens', opens);
  if (!opens) return b.close();
  await sleep(4000);
  await b.shot('1-first-screen.jpg');
  const fonts = await b.piece(`document.fonts.ready.then(()=>[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family.replace(/"/g,'')).filter((x,i,a)=>a.indexOf(x)===i).join(', '))`);
  check('the shipped fonts are used', /Cormorant/.test(fonts) && /Noto Serif SC/.test(fonts), fonts);
  const t0 = Date.now();
  check('one touch on "Use this pattern" opens ②', (await b.tap('#idle .use')) && (await b.until(`document.body.dataset.stage==='tech' && !document.body.classList.contains('fading')`, 8000)) >= 0);
  await sleep(1200);
  await b.shot('2-techniques.jpg');
  await b.tap('#guide .gcard:nth-of-type(2), #guide .gcard + .gcard');
  await sleep(800);
  check('②: next', await b.tap('#stepnav .next'));
  check('③ weaves, with "Finish now" on screen', (await b.until(`document.body.dataset.stage==='weave' && ${visible('#viewbar .rush')}`, 8000)) >= 0);
  check('no expert panel, no export list, no numbers', !(await b.piece(`${visible('.lil-gui.root')}||${visible('.panel.weave .export')}||${visible('.debug-only')}`)));
  await sleep(3500);
  await b.shot('3-weaving.jpg');
  await b.piece(`(()=>{const s=document.querySelector('.panel.weave .speed');s.value=100;s.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await sleep(500);
  check('"Finish now" stays after a hand on the speed', await b.tap('#viewbar .rush'));
  const pressed = Date.now();
  for (let i = 0; i < 8; i++) { await b.tap('#viewbar .rush'); await sleep(200); }
  check('the finished screen opens', (await b.until(`document.body.classList.contains('finished')`, 12_000)) >= 0);
  check('pressing it again does not slow it down', Date.now() - pressed < 4500, `${((Date.now() - pressed) / 1000).toFixed(1)} s`);
  check('the quick path fits in 90 s', Date.now() - t0 < 90_000, `${((Date.now() - t0) / 1000).toFixed(0)} s by script, without reading time`);
  await sleep(5500);
  await b.shot('4-finished.jpg');
  for (const [f, name, ms] of [['card', 'kesi-weaving-record.png', 8000], ['image', '.png', 20_000], ['video', '.mp4', 60_000]]) {
    const before = readdirSync(dl).length;
    await b.tap(`#finish [data-f=${f}]`);
    let file;
    for (const t = Date.now(); Date.now() - t < ms && !file; await sleep(250)) file = readdirSync(dl).length > before && readdirSync(dl).find((x) => x.endsWith(name) && !x.includes('crdownload') && (f !== 'image' || !x.includes('record')));
    check(`saving the ${f}`, !!file && statSync(join(dl, file)).size > 10_000, file && `${file}, ${(statSync(join(dl, file)).size / 1e6).toFixed(1)} MB`);
    await b.until(`!document.querySelector('.export-cover')`, 5000);
    await sleep(600);
  }
  const out = b.requests.filter((u) => !/^(file|data|blob|about):/.test(u));
  check('nothing was asked of the network', out.length === 0, out[0]);
  check('no script errors', b.errors.length === 0, b.errors[0]);
  await b.close();
}
async function failures() {
  const b = await open('failures');
  const recovers = async (name, breakIt, ms) => {
    await b.until(IDLE, 20_000);
    await sleep(1500);
    const n = b.opened;
    await breakIt();
    const t = Date.now();
    while (b.opened === n && Date.now() - t < ms) await sleep(100);
    const again = b.opened > n && (await b.until(IDLE, 20_000)) >= 0;
    check(`${name}: opens again`, again, `${((Date.now() - t) / 1000).toFixed(0)} s`);
  };
  await recovers('graphics context lost', () => b.piece(`document.getElementById('fabric').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`), 8000);
  await recovers('drawing stops', () => b.piece(`window.requestAnimationFrame=()=>0`), 20_000);
  await recovers('a script that never returns', () => b.piece(`setTimeout(()=>{for(;;);},50)`), 30_000);
  await b.until(IDLE, 20_000);
  await sleep(1500);
  await b.piece(`document.getElementById('fabric').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()`);
  check('a fourth failure in a row: the recording plays', (await b.until(RECORDING, 10_000, 'shell')) >= 0);
  await b.close();
}
/** Chrome may put a new frame into the hung process: a second hang shows whether it does. */
async function hangsTwice() {
  const b = await open('hangs');
  const good = [];
  for (const break_ of [`window.requestAnimationFrame=()=>0`, `setTimeout(()=>{for(;;);},50)`, `setTimeout(()=>{for(;;);},50)`]) {
    await b.until(IDLE, 20_000);
    await sleep(1000);
    const n = b.opened;
    await b.piece(break_);
    for (const t = Date.now(); b.opened === n && Date.now() - t < 32_000; ) await sleep(100);
    good.push(b.opened > n && (await b.until(IDLE, 12_000)) >= 0);
  }
  check('stops, then hangs twice: opens again each time', good.every(Boolean), good.join(', '));
  await b.close();
}
async function noWebgl() {
  const b = await open('no-webgl', ['--disable-3d-apis']);
  check('no WebGL: the recording plays', (await b.until(RECORDING, 15_000, 'shell')) >= 0);
  await sleep(1500);
  await b.shot('5-recording.jpg');
  await b.close();
}
async function stuckExport() {
  const b = await open('export');
  await b.until(IDLE, 20_000);
  await sleep(1500); // the words still move while the fonts come in
  await b.tap('#idle .use');
  await b.until(`document.body.dataset.stage==='tech' && !document.body.classList.contains('fading')`, 8000);
  await sleep(500);
  await b.tap('#stepnav .next');
  await b.until(visible('#viewbar .rush'), 8000);
  await sleep(700);
  await b.tap('#viewbar .rush');
  await b.until(visible('#finish [data-f=video]'), 12_000);
  await sleep(1500);
  // An encoder that takes frames and never answers.
  await b.piece(`VideoEncoder.prototype.encode=()=>{};VideoEncoder.prototype.flush=()=>new Promise(()=>{});Object.defineProperty(VideoEncoder.prototype,'encodeQueueSize',{get:()=>99});0`);
  const n = b.opened;
  await b.tap('#finish [data-f=video]');
  const stuck = (await b.until(`!!document.querySelector('.export-cover')`, 4000)) >= 0;
  const t = Date.now();
  while (b.opened === n && Date.now() - t < 55_000) await sleep(200);
  check('an export that never ends: opens again', stuck && b.opened > n && (await b.until(IDLE, 20_000)) >= 0, `${((Date.now() - t) / 1000).toFixed(0)} s`);
  await b.close();
}
async function slowStart() {
  const b = await open('slow', [], `{const r=window.requestAnimationFrame.bind(window);let n=0;window.requestAnimationFrame=(f)=>r((t)=>{if(!n++){const e=performance.now()+22000;while(performance.now()<e);}f(t);});}`);
  await sleep(18_000);
  const ms = await b.until(IDLE, 30_000);
  await sleep(4000);
  check('a slow first picture (22 s) is not taken for a failure', ms >= 0 && b.opened === 1, `opened ${b.opened}×`);
  await b.close();
}
const timeout = setTimeout(() => { console.error('FAIL timed out'); process.exit(1); }, 200_000);
for (const r of await Promise.allSettled([quickPath(), failures(), hangsTwice(), noWebgl(), stuckExport(), slowStart()])) if (r.status === 'rejected') check(`test run: ${r.reason.message}`, false);
clearTimeout(timeout);
rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
const failed = results.filter((x) => !x).length;
console.log(failed ? `${failed} of ${results.length} failed` : `all ${results.length} passed`);
process.exit(failed ? 1 : 0);
