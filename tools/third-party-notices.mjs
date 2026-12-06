// Writes app/dist/THIRD-PARTY-NOTICES.txt: the license of every npm package bundled into
// app/dist/app.js, taken from the package's own files. Reads the esbuild metafile.
import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const meta = JSON.parse(readFileSync('app/dist/meta.json', 'utf8'));
const pkgs = new Set();
for (const input of Object.keys(meta.inputs)) {
  const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(input);
  if (m) pkgs.add(m[1]);
}

let out = 'RSI Play for Samsung TVs includes the following third-party software.\n';
for (const name of [...pkgs].sort()) {
  const dir = join('node_modules', name);
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const file = readdirSync(dir).find(f => /^(licen[cs]e|copying)/i.test(f));
  out += `\n${'='.repeat(72)}\n${name} ${pkg.version} — ${pkg.license || 'see below'}\n`;
  if (pkg.homepage || pkg.repository) out += `${pkg.homepage || (pkg.repository.url || pkg.repository)}\n`;
  out += `${'='.repeat(72)}\n\n`;
  out += file ? readFileSync(join(dir, file), 'utf8').trim() + '\n' : `License: ${pkg.license}\n`;
}
writeFileSync('app/dist/THIRD-PARTY-NOTICES.txt', out);
rmSync('app/dist/meta.json');
console.log(`THIRD-PARTY-NOTICES.txt: ${pkgs.size} packages`);
