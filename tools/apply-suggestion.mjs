// Applies a suggestion from the editor (the text of a GitHub issue, or the JSON block in it) to the source files.
//   node tools/apply-suggestion.mjs <file> [--dry-run]
// The file is the text of the issue (the JSON is read from the ```json block) or only the JSON.
// Everything in it is untrusted: it is checked before anything is written. Review the result with `git diff`,
// then run `node tools/build.mjs` and `node tools/validate.mjs`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BRANDS_DIR, formatBrand, formatCodes, formatTexts, loadBrand, writeText } from './lib.mjs';

const file = process.argv[2];
const dry = process.argv.includes('--dry-run');
if (!file) {
  console.error('Usage: node tools/apply-suggestion.mjs <file> [--dry-run]');
  process.exit(1);
}
const die = (m) => {
  console.error(`refused: ${m}`);
  process.exit(1);
};

const raw = readFileSync(file, 'utf8');
const block = /```json\s*([\s\S]*?)```/.exec(raw);
let data;
try {
  data = JSON.parse(block ? block[1] : raw);
} catch (e) {
  die(`no valid JSON found (${e.message})`);
}

const NAME = /^[a-z0-9-]{1,24}$/;
const ID = /^[a-z0-9]+-\d{4,}$/;
const isText = (v, max = 20000) => typeof v === 'string' && v.length <= max;
const isProduct = (n) => Number.isInteger(n) && n >= 0 && n < 100000;

if (data.format !== 1 || !NAME.test(data.brand ?? '') || !Array.isArray(data.changes)) die('not a suggestion of the editor (format 1)');
if (data.newBrand) die('a new manufacturer comes as files (brand.json, codes.json, texts), not as a suggestion; use the editor to save the files');
if (data.changes.length > 500) die('too many changes in one suggestion');
if (!isText(data.source, 500) || !data.source.trim()) die('no source given');

const b = loadBrand(data.brand);
const brand = b.brand;
const codes = b.codes;
const texts = b.texts;
const log = [];

const sameSet = (a, c) => a.length === c.length && [...a].sort((x, y) => x - y).every((v, i) => v === [...c].sort((x, y) => x - y)[i]);
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'group';

for (const d of data.newDevices ?? []) {
  if (!isProduct(d.p) || !isText(d.name, 120) || !d.name.trim()) die('a new device needs a product id and a name');
  brand.devices ??= [];
  if (!brand.devices.some((x) => x.p === d.p && x.name === d.name)) {
    brand.devices.push({ p: d.p, name: d.name.trim(), ...(isText(d.type, 40) && d.type ? { type: d.type } : {}) });
    log.push(`device added: ${d.name} (id ${d.p})`);
  }
}

const scopeFor = (products, name) => {
  if (!products.length) return '';
  if (!products.every(isProduct)) die('a product id is not a number');
  brand.scopes ??= {};
  for (const [id, sc] of Object.entries(brand.scopes)) if (sc.products && sameSet(sc.products, products)) return id;
  const nm = isText(name, 80) && name.trim() ? name.trim() : `Devices ${products.slice(0, 3).join(', ')}`;
  let id = slug(nm);
  for (let i = 2; brand.scopes[id]; i++) id = `${slug(nm)}-${i}`;
  brand.scopes[id] = { name: nm, products: [...products].sort((x, y) => x - y) };
  log.push(`group of devices added: ${nm}`);
  return id;
};
const nextId = () => {
  const prefix = codes[0]?.[0].split('-')[0] ?? brand.brand.slice(0, 1);
  let n = 0;
  for (const r of codes) { const m = /-(\d+)$/.exec(r[0]); if (m) n = Math.max(n, Number(m[1])); }
  return `${prefix}-${String(n + 1).padStart(4, '0')}`;
};
const putTexts = (id, t) => {
  for (const [lang, x] of Object.entries(t ?? {})) {
    if (!NAME.test(lang)) die(`language code ${lang}`);
    if (!x || !isText(x.title) || !isText(x.cause) || !isText(x.fix)) die(`${id}: title, cause and fix must be text`);
    texts[lang] ??= { lang, classes: {}, codes: {} };
    texts[lang].codes[id] = { title: x.title, cause: x.cause, fix: x.fix, ...(x.machine ? { machine: true } : {}) };
  }
};

for (const c of data.changes) {
  if (!isText(c.code, 40)) die('a code is missing');
  const label = `${c.code}${c.add != null ? ` (${c.add})` : ''}`;
  if (c.op === 'remove') {
    if (!ID.test(c.id ?? '')) die(`remove: bad id ${c.id}`);
    const i = codes.findIndex((r) => r[0] === c.id);
    if (i < 0) { log.push(`skipped, not found: remove ${label}`); continue; }
    codes.splice(i, 1);
    for (const t of Object.values(texts)) delete t.codes[c.id];
    log.push(`removed ${label}`);
    continue;
  }
  if (c.add != null && !Number.isInteger(c.add)) die(`${label}: the number after the code must be a whole number`);
  if (!brand.classes[c.type]) die(`${label}: unknown type "${c.type}" (types: ${Object.keys(brand.classes).join(', ')})`);
  if (c.scope != null && !brand.scopes?.[c.scope]) die(`${label}: brand has no scope "${c.scope}"`);
  const scope = c.scope ?? scopeFor(c.devices ?? [], c.group);
  if (c.op === 'add') {
    const id = c.id && ID.test(c.id) && !codes.some((r) => r[0] === c.id) ? c.id : nextId();
    if (!c.texts?.[brand.default]) die(`${label}: the text in the original language (${brand.default}) is required`);
    codes.push([id, c.code, c.add ?? null, c.type, ...(scope ? [scope] : [])]);
    putTexts(id, c.texts);
    log.push(`added ${label} as ${id}`);
  } else if (c.op === 'edit') {
    if (!ID.test(c.id ?? '')) die(`edit: bad id ${c.id}`);
    const i = codes.findIndex((r) => r[0] === c.id);
    if (i < 0) { log.push(`skipped, not found: edit ${label}`); continue; }
    codes[i] = [c.id, c.code, c.add ?? null, c.type, ...(scope ? [scope] : [])];
    putTexts(c.id, c.texts);
    log.push(`changed ${label} (${c.id})`);
  } else die(`unknown operation ${c.op}`);
}

if (!log.length) die('nothing to apply');
log.forEach((l) => console.log(`  ${l}`));
console.log(`source: ${data.source}`);
if (dry) {
  console.log('dry run: nothing written');
  process.exit(0);
}
brand.version = new Date().toISOString().slice(0, 10);
const dir = join(BRANDS_DIR, data.brand);
writeText(join(dir, 'brand.json'), formatBrand(brand));
writeText(join(dir, 'codes.json'), formatCodes(codes));
const order = codes.map((r) => r[0]);
for (const [lang, t] of Object.entries(texts)) {
  const ordered = {};
  for (const id of order) if (t.codes[id]) ordered[id] = t.codes[id];
  writeText(join(dir, 'texts', `${lang}.json`), formatTexts({ ...t, codes: ordered }));
}
console.log('written. Next: node tools/validate.mjs && node tools/build.mjs, then review with git diff.');
