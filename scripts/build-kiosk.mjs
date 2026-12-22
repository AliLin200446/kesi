/**
 * `npm run build:kiosk`: the exhibition package, dist-kiosk/ (docs/KIOSK.md).
 * Everything runs from files, with no server. Browsers refuse separate module
 * files opened that way, so the script, the styles and the fonts are written
 * into the page, and the page is kept as text in piece.js. KESI.html, the
 * shell, writes it into a frame and restarts it.
 */
import { chmodSync, cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

const OUT = 'dist-kiosk';
rmSync(OUT, { recursive: true, force: true });

await build({
  base: './',
  publicDir: false,
  logLevel: 'warn',
  build: {
    outDir: `${OUT}/app`,
    assetsInlineLimit: (file) => !/\.mp4$/.test(file),
    chunkSizeWarningLimit: 4000,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

// The one script and the styles go into the page.
const assets = `${OUT}/app/assets`;
let page = readFileSync(`${OUT}/app/index.html`, 'utf8');
const take = (ext, tag, put) => {
  const names = readdirSync(assets).filter((f) => f.endsWith(ext));
  if (names.length !== 1) throw new Error(`expected one ${ext} file, found ${names.length}: ${names.join(', ')}`);
  const text = readFileSync(`${assets}/${names[0]}`, 'utf8');
  const found = [...page.matchAll(tag)].filter((m) => m[0].includes(names[0]));
  if (found.length !== 1) throw new Error(`${names[0]} is not in the page exactly once`);
  page = page.replace(found[0][0], '');
  put(text);
  rmSync(`${assets}/${names[0]}`);
};
take('.css', /<link[^>]*>/g, (t) => { page = page.replace('</head>', () => `<style>${t}</style>\n</head>`); });
take('.js', /<script[^>]*><\/script>/g, (t) => {
  // In script text only these two sequences can end or confuse the element.
  const code = t.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  page = page.replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
});
writeFileSync(`${OUT}/piece.js`, `const KESI_PIECE = ${JSON.stringify(page)};\n`);
rmSync(`${OUT}/app`, { recursive: true }); // what is left is a second copy of the recording
for (const f of ['KESI.html', 'start-mac.command', 'start-windows.bat', 'README.txt']) cpSync(`kiosk/${f}`, `${OUT}/${f}`);
chmodSync(`${OUT}/start-mac.command`, 0o755);
cpSync('src/assets/fallback.mp4', `${OUT}/recording.mp4`);
cpSync('public/font-licenses.txt', `${OUT}/font-licenses.txt`);
