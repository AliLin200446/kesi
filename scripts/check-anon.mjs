/**
 * The submission address serves the same build as the public site, and the
 * jury phase is anonymous: nothing that is served may name the author.
 * Runs after every build and fails it if a trace is found in dist/.
 * (Patterns only; this file is not served.) It reads text: it cannot see into
 * pictures, and the address itself has to be checked on the live site.
 * TODO: add the author's name in Chinese characters.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const NAMES = [/\bali[\s_.-]*lin/i, /alilin/i, /\blin[\s,_.-]+ali\b/i, /cl7578/i, /\/Users\/\w+/, /@(?:gmail|nyu|icloud|outlook|qq|163)\.\w+/i];
const LEAKS = [/github\.com\/(?!Vanilagy|CatharsisFonts)[\w-]+/i, /rel=["']author["']/i, /name=["']author["']/i, /sourceMappingURL/];
const bad = [];
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const text = `${p}\n${readFileSync(p).toString('latin1')}\n${readFileSync(p, 'utf8')}`;
    for (const re of [...NAMES, ...LEAKS]) {
      const m = re.exec(text);
      if (m) bad.push(`${p}: ${re} → …${text.slice(Math.max(0, m.index - 30), m.index + 40).replace(/\s+/g, ' ')}…`);
    }
  }
};
const dir = process.argv[2] ?? 'dist';
walk(dir);
if (bad.length) {
  console.error('Author traces in the build:\n' + bad.join('\n'));
  process.exit(1);
}
console.log('check-anon: no author traces in ' + dir + '/');
