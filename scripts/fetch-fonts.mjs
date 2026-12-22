/**
 * Run by hand (needs the network), then commit the result: downloads the three
 * typefaces into src/assets/fonts and writes src/ui/fonts.css, so the piece
 * never asks another server for anything. Noto Serif SC is cut down to the
 * Chinese characters the source uses; scripts/check-offline.mjs fails the
 * build when a new character is missing (then run this again).
 * All three are under the SIL Open Font License 1.1 (public/font-licenses.txt).
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'src/assets/fonts';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'; // woff2
const CJK = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/g;
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(d, f.name)) : [join(d, f.name)]));
const source = [...files('src').filter((f) => /\.(ts|glsl|vert|frag|css)$/.test(f)), 'index.html'].map((f) => readFileSync(f, 'utf8')).join('');
const han = [...new Set(source.match(CJK))].sort().join('');
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const get = async (u) => {
  const r = await fetch(u, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${r.status} ${u}`);
  return r;
};
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith('.woff2')) rmSync(join(OUT, f));
let css = '/* Written by scripts/fetch-fonts.mjs. SIL Open Font License 1.1: public/font-licenses.txt */\n';
const add = async (sheet, keep, name) => {
  for (const [, subset, body] of sheet.matchAll(/(?:\/\* ([\w-]+) \*\/\s*)?@font-face \{([^}]*)\}/g)) {
    if (!keep(subset)) continue;
    const g = (k) => new RegExp(`${k}: ([^;]+);`).exec(body)?.[1];
    const file = `${name}-${g('font-weight')}${g('font-style') === 'italic' ? 'i' : ''}${subset ? `-${subset}` : ''}.woff2`;
    writeFileSync(join(OUT, file), Buffer.from(await (await get(/url\(([^)]+)\)/.exec(body)[1])).arrayBuffer()));
    const range = g('unicode-range');
    css += `@font-face { font-family: ${g('font-family')}; font-style: ${g('font-style')}; font-weight: ${g('font-weight')}; font-display: swap; src: url('../assets/fonts/${file}') format('woff2');${range ? ` unicode-range: ${range};` : ''} }\n`;
  }
};
const G = 'https://fonts.googleapis.com/css2?display=swap&family=';
const latin = (s) => s === 'latin' || s === 'latin-ext';
await add(await (await get(`${G}Cormorant+Garamond:ital,wght@0,400;0,500;1,400`)).text(), latin, 'cormorant');
await add(await (await get(`${G}IBM+Plex+Mono:wght@300;400`)).text(), latin, 'plex-mono');
await add(await (await get(`${G}Noto+Serif+SC:wght@300;500&text=${encodeURIComponent(ascii + han)}`)).text(), () => true, 'noto-serif-sc');
writeFileSync('src/ui/fonts.css', css);
writeFileSync(join(OUT, 'charset.txt'), han + '\n');
console.log(`${han.length} Chinese characters`);
