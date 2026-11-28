// Translation by text units: every different sentence is translated once, and the entries are put together from them.
// Fault texts repeat a lot (Buderus: 9595 lines, 3144 of them different), so this is faster and consistent.
//
//   node tools/lines.mjs export <brand> [--chunk 100] [--langs en,fr,...] [--out todo]
//       writes <out>/<brand>.NNN.json: { brand, from, to: [languages], src: [sentences] } in the order the entries have them
//   (a translator fills <out>/<brand>.NNN.tr.json: { "en": [translated sentences, same order and length], "fr": [...] })
//   node tools/lines.mjs compose <brand> [--out todo]
//       builds brands/<brand>/texts/<lang>.json from the filled files; only entries whose sentences are all translated
//       are written, marked "machine": true (not checked by a person). Texts of people are never replaced.
//   node tools/lines.mjs status <brand> [--out todo]
//
// A unit is a paragraph or a bullet of a text; the line breaks inside it are not kept (they only wrapped the text).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { BRANDS_DIR, formatTexts, loadBrand, writeText } from './lib.mjs';

const [cmd, name, ...rest] = process.argv.slice(2);
const opt = (k, d) => {
  const i = rest.indexOf(`--${k}`);
  return i >= 0 ? rest[i + 1] : d;
};
const out = opt('out', 'todo');
const die = (m) => { console.error(m); process.exit(1); };
if (!cmd || !name) die('Usage: node tools/lines.mjs export|compose|status <brand> [--chunk N] [--langs a,b] [--out todo]');

// a text as units: [{ b: starts with a bullet, t: sentence }]
export const parse = (text) =>
  String(text ?? '')
    .split(/\n\s*\n|\n(?=• )/)
    .map((u) => u.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
    .map((u) => (u.startsWith('• ') ? { b: true, t: u.slice(2).trim() } : { b: false, t: u }));
export const join_ = (units) => units.map((u, i) => (i === 0 ? '' : u.b ? '\n' : '\n\n') + (u.b ? '• ' : '') + u.t).join('');

const b = loadBrand(name);
const from = b.brand.default;
const src = b.texts[from];

// every text of the list in a fixed order: notice, types, entries
const fields = [];
if (src.notice !== undefined) fields.push({ key: 'notice', text: src.notice });
for (const [id, c] of Object.entries(src.classes)) {
  fields.push({ key: `class:${id}:title`, text: c.title });
  fields.push({ key: `class:${id}:meaning`, text: c.meaning });
}
for (const [id] of b.codes) {
  const x = src.codes[id];
  for (const f of ['title', 'cause', 'fix']) fields.push({ key: `code:${id}:${f}`, text: x[f] });
}
const unique = [];
const indexOf = new Map();
for (const f of fields) {
  f.units = parse(f.text);
  for (const u of f.units) if (!indexOf.has(u.t)) { indexOf.set(u.t, unique.length); unique.push(u.t); }
}

const byKey = new Map(fields.map((f) => [f.key, f]));
const chunkFiles = () => (existsSync(out) ? readdirSync(out).filter((f) => new RegExp(`^${name}\\.\\d{3}\\.json$`).test(f)).sort() : []);

if (cmd === 'export') {
  const size = Math.max(1, Number(opt('chunk', '100')));
  const langs = (opt('langs', 'en') ?? 'en').split(',').filter(Boolean);
  mkdirSync(out, { recursive: true });
  const n = Math.ceil(unique.length / size);
  for (let i = 0; i < n; i++) {
    const file = join(out, `${name}.${String(i + 1).padStart(3, '0')}.json`);
    writeFileSync(file, `${JSON.stringify({ brand: name, from, to: langs, src: unique.slice(i * size, (i + 1) * size) }, null, 1)}\n`, 'utf8');
  }
  console.log(`${unique.length} different sentences (${fields.reduce((a, f) => a + f.units.length, 0)} in total) -> ${n} file(s) in ${out}`);
} else if (cmd === 'compose' || cmd === 'status') {
  // the translations of every language: sentence -> translated sentence
  const maps = {};
  let offset = 0;
  for (const f of chunkFiles()) {
    const s = JSON.parse(readFileSync(join(out, f), 'utf8'));
    const trFile = join(out, f.replace(/\.json$/, '.tr.json'));
    if (existsSync(trFile)) {
      const tr = JSON.parse(readFileSync(trFile, 'utf8'));
      for (const [lang, arr] of Object.entries(tr)) {
        if (!Array.isArray(arr) || arr.length !== s.src.length) die(`${trFile}: "${lang}" must have ${s.src.length} sentences, it has ${Array.isArray(arr) ? arr.length : 'none'}`);
        const m = (maps[lang] ??= new Map());
        s.src.forEach((t, i) => { if (typeof arr[i] === 'string' && arr[i].trim()) m.set(t, arr[i].trim()); });
      }
    }
    offset += s.src.length;
  }
  for (const [lang, m] of Object.entries(maps)) {
    const text = (f) => {
      const parts = [];
      for (const u of f.units) {
        const t = m.get(u.t);
        if (t === undefined) return null;
        parts.push({ b: u.b, t });
      }
      return join_(parts);
    };
    const old = b.texts[lang] ?? { lang, classes: {}, codes: {} };
    const t = { ...old, classes: { ...old.classes }, codes: { ...old.codes } };
    let have = 0;
    const get = (key) => text(byKey.get(key));
    const nt = get('notice');
    if (src.notice !== undefined && nt !== null && t.notice === undefined) t.notice = nt;
    for (const id of Object.keys(src.classes)) {
      const ti = get(`class:${id}:title`);
      const me = get(`class:${id}:meaning`);
      if (ti !== null && me !== null && !t.classes[id]) t.classes[id] = { title: ti, meaning: me };
    }
    for (const [id] of b.codes) {
      const ti = get(`code:${id}:title`);
      const ca = get(`code:${id}:cause`);
      const fx = get(`code:${id}:fix`);
      const was = old.codes[id];
      if (ti !== null && ca !== null && fx !== null) {
        if (!was || was.machine) t.codes[id] = { title: ti, cause: ca, fix: fx, machine: true };
        have++;
      } else if (was) have++;
    }
    const total = b.codes.length;
    console.log(`${name} ${lang}: ${have} of ${total} entries (${Math.round((100 * have) / total)} %), ${m.size} of ${unique.length} sentences`);
    if (cmd === 'compose') {
      const ordered = {};
      for (const [id] of b.codes) if (t.codes[id]) ordered[id] = t.codes[id];
      t.codes = ordered;
      writeText(join(BRANDS_DIR, name, 'texts', `${lang}.json`), formatTexts(t, b.codes.map((r) => r[0])));
    }
  }
  if (!Object.keys(maps).length) console.log('no translations found yet');
} else die('unknown command');
