/**
 * The piece must run with no network: nothing a page loads by itself may
 * point to another server, and every Chinese character on screen must be in
 * the font that is shipped (else run scripts/fetch-fonts.mjs again). Runs
 * after every build. The real proof is scripts/kiosk-test.mjs, which plays
 * the package with the network off.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist';
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(d, f.name)) : [join(d, f.name)]));
const have = new Set(readFileSync('src/assets/fonts/charset.txt', 'utf8').trim());
const bad = [];
for (const f of files(dir)) {
  if (!/\.(html|css|js)$/.test(f)) continue;
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/(?:<(?:link|script|img|video|source|iframe)[^>]*?(?:href|src)=|url\(|@import )["'\\]*((?:https?:)?\/\/[^"')\s]+)/g)) bad.push(`${f}: loads ${m[1]}`);
  for (const m of s.matchAll(/(?:fetch|import)\(["'`](https?:[^"'`]+)/g)) bad.push(`${f}: loads ${m[1]}`);
  const missing = [...new Set(s.match(/[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/g) ?? [])].filter((c) => !have.has(c));
  if (missing.length) bad.push(`${f}: not in the font: ${missing.join('')}`);
}
if (bad.length) {
  console.error('Not ready to run offline:\n' + bad.join('\n'));
  process.exit(1);
}
console.log(`check-offline: ${dir}/ loads nothing from other servers`);
