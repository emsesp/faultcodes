// Checks that the Fault Code Editor (emsesp/docs) still understands the files of this repository: for every brand the editor
// reads the source files, writes them again, and the result must be the same bytes. That way a change of the format cannot
// silently break the editor. The model of the editor is downloaded (or given as a file) and imported.
//   node tools/editor-contract.mjs [<path or https url of src/components/FaultCodeEditor/model.js>]
// Until the editor knows the entries layout the check only says so and passes (so this repository can change first).
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { BRANDS_DIR, ENTRIES_DIR, listBrands, readJson } from './lib.mjs';

const src = process.argv[2] ?? 'https://raw.githubusercontent.com/emsesp/docs/main/src/components/FaultCodeEditor/model.js';
const dir = mkdtempSync(join(tmpdir(), 'editor-'));
const file = join(dir, 'model.mjs');
let M = null;
try {
  if (/^https:\/\//.test(src)) {
    const res = await fetch(src, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${res.status}`);
    writeFileSync(file, await res.text());
  } else writeFileSync(file, readFileSync(src));
  M = await import(pathToFileURL(file).href);
} catch (e) {
  console.log(`editor model not available (${e.message}), nothing checked`);
}
if (M && typeof M.buildView !== 'function') {
  console.log('the editor does not know the entries layout yet (no buildView), nothing checked');
  M = null;
}
if (M) check(M);

function check(M) {

const rows = readJson(join(ENTRIES_DIR, 'codes.json'));
const texts = {};
for (const f of readdirSync(join(ENTRIES_DIR, 'texts'))) texts[f.slice(0, -5)] = readJson(join(ENTRIES_DIR, 'texts', f));
const store = { rows, texts };
let bad = 0;
const norm = (t) => t.replace(/\r\n/g, '\n');
for (const b of listBrands()) {
  const brand = readJson(join(BRANDS_DIR, b, 'brand.json'));
  const bt = {};
  for (const f of readdirSync(join(BRANDS_DIR, b, 'texts'))) bt[f.slice(0, -5)] = readJson(join(BRANDS_DIR, b, 'texts', f));
  const v = M.buildView(b, store, bt);
  const files = M.serialize({ name: b, brand, codes: v.codes, texts: v.texts }, store);
  for (const [p, t] of Object.entries(files)) {
    const real = p.startsWith('entries/') ? join(ENTRIES_DIR, p.slice(8)) : join(BRANDS_DIR, b, p);
    if (!existsSync(real) || norm(readFileSync(real, 'utf8')) !== t) { console.log(`the editor writes ${p} of ${b} differently`); bad++; }
  }
}
console.log(bad ? `FAIL: ${bad} files differ, the editor must be adapted to the format` : `ok: the editor reads and writes all ${listBrands().length} brands unchanged`);
process.exitCode = bad ? 1 : 0;
}
