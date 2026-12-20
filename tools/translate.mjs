// Translation without a translation service. Nothing here talks to the internet.
//
//   node tools/translate.mjs status [brand]
//       how much of every language is translated, and how much of it is machine translated
//   node tools/translate.mjs export <brand> <lang> [--chunk 100] [--out todo]
//       writes the texts that are missing in <lang> into files (todo/<brand>.<lang>.001.json, ...). Give a file to
//       a translator (a person, a translation tool or an AI chat), who fills in "tr" and sends it back
//   node tools/translate.mjs import <file> ... [--reviewed]
//       reads the filled files and adds the texts to brands/<brand>/texts/<lang>.json. They are marked as machine
//       translated ("machine": true) unless a person reviewed them (--reviewed). Existing texts are not replaced
//       (--replace-machine replaces machine translations only).
//
// Why this way: a fault text can be about gas, safety or electricity. A machine translation is never shown as if
// a person had checked it, and the Web UI can show a hint for it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { isStale, listBrands, loadBrand, readJson, saveBrand, srcHash } from './lib.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith('--') && !/^--(chunk|out)$/.test(a)));
const opt = (name, fallback) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : fallback;
};
const args = rest.filter((a, i) => !a.startsWith('--') && !(i > 0 && /^--(chunk|out)$/.test(rest[i - 1])));

const NAME = /^[a-z0-9-]{1,24}$/;
const die = (m) => {
  console.error(m);
  process.exit(1);
};

const INSTRUCTIONS = [
  'Translate the texts of every entry from the language "from" into the language "to".',
  'Fill in "tr" ({title, cause, fix}) of each entry; leave an entry as it is (tr: null) if you cannot translate it.',
  'Keep line breaks (\\n), bullet points, numbers, units, product names, part names and codes as they are.',
  'Do not add or remove steps, do not shorten, do not explain. These are service texts for heating systems: a wrong word can be dangerous.',
  'Return the same JSON file, only "tr" changed.'
];

const status = (brandName) => {
  for (const name of brandName ? [brandName] : listBrands()) {
    const b = loadBrand(name);
    const total = b.codes.length;
    console.log(`${name} (${total} entries, original language ${b.brand.default})`);
    for (const [lang, t] of Object.entries(b.texts)) {
      const have = b.codes.filter((r) => t.codes?.[r[0]]).length;
      const machine = b.codes.filter((r) => t.codes?.[r[0]]?.machine).length;
      console.log(`  ${lang}: ${have} of ${total} (${Math.round((100 * have) / total)} %)${machine ? `, ${machine} machine translated, not reviewed` : ''}`);
    }
  }
};

const exportTodo = () => {
  const [name, lang] = args;
  if (!name || !lang) die('Usage: node tools/translate.mjs export <brand> <lang> [--chunk 100] [--out todo]');
  if (!NAME.test(lang)) die('language: a-z, 0-9, -');
  const b = loadBrand(name);
  const from = b.brand.default;
  if (lang === from) die(`${lang} is the original language`);
  const src = b.texts[from];
  const dst = b.texts[lang] ?? { lang, classes: {}, codes: {} };
  const classes = {};
  for (const id of Object.keys(b.brand.classes)) {
    if (!dst.classes?.[id]) classes[id] = { [from]: src.classes[id], tr: null };
  }
  const entries = [];
  for (const [id, code, add] of b.codes) {
    // missing, or a machine translation of a text that was corrected since
    if (!dst.codes?.[id] || isStale(dst.codes[id], src.codes[id])) entries.push([id, { code, add, [from]: src.codes[id], tr: null }]);
  }
  const notice = dst.notice === undefined && src.notice !== undefined ? { [from]: src.notice, tr: null } : undefined;
  const size = Math.max(1, Number(opt('chunk', '100')));
  const out = opt('out', 'todo');
  mkdirSync(out, { recursive: true });
  if (!entries.length && !Object.keys(classes).length && !notice) return console.log(`nothing to translate: ${lang} is complete`);
  const chunks = Math.max(1, Math.ceil(entries.length / size));
  for (let i = 0; i < chunks; i++) {
    const slice = entries.slice(i * size, (i + 1) * size);
    const file = {
      brand: name,
      from,
      to: lang,
      instructions: INSTRUCTIONS,
      ...(i === 0 && notice ? { notice } : {}),
      ...(i === 0 && Object.keys(classes).length ? { classes } : {}),
      entries: Object.fromEntries(slice)
    };
    const path = join(out, `${name}.${lang}.${String(i + 1).padStart(3, '0')}.json`);
    writeFileSync(path, `${JSON.stringify(file, null, 1)}\n`, 'utf8');
    console.log(`${path}: ${slice.length} entries`);
  }
  console.log(`${entries.length} entries and ${Object.keys(classes).length} classes to translate into ${lang}`);
};

const isText = (v) => typeof v === 'string';
const validTr = (tr) => tr && isText(tr.title) && isText(tr.cause) && isText(tr.fix);

const importDone = () => {
  if (!args.length) die('Usage: node tools/translate.mjs import <file> ... [--reviewed] [--replace-machine]');
  const reviewed = flags.has('--reviewed');
  const replaceMachine = flags.has('--replace-machine');
  const byTarget = new Map();
  for (const f of args) {
    if (!existsSync(f)) die(`${f}: no such file`);
    const j = readJson(f);
    if (!isText(j.brand) || !NAME.test(j.to ?? '') || typeof j.entries !== 'object') die(`${f}: not a file made by "export"`);
    const key = `${j.brand}|${j.to}`;
    byTarget.set(key, [...(byTarget.get(key) ?? []), { f, j }]);
  }
  for (const [key, files] of byTarget) {
    const [name, lang] = key.split('|');
    const b = loadBrand(name);
    const ids = new Set(b.codes.map((r) => r[0]));
    const t = b.texts[lang] ?? { lang, classes: {}, codes: {} };
    let added = 0;
    let skipped = 0;
    let bad = 0;
    for (const { f, j } of files) {
      if (j.from !== b.brand.default) die(`${f}: "from" is ${j.from}, the original language is ${b.brand.default}`);
      for (const [id, e] of Object.entries(j.entries)) {
        if (!ids.has(id)) { console.log(`${f}: ${id} is not an entry of ${name}`); bad++; continue; }
        if (e.tr === null || e.tr === undefined) { skipped++; continue; }
        if (!validTr(e.tr)) { console.log(`${f}: ${id}: tr needs title, cause and fix as text`); bad++; continue; }
        if (!e.tr.title.trim()) { console.log(`${f}: ${id}: the title is empty`); bad++; continue; }
        const old = t.codes[id];
        if (old && !(replaceMachine && old.machine) && !isStale(old, b.texts[b.brand.default]?.codes?.[id])) { skipped++; continue; }
        t.codes[id] = { title: e.tr.title, cause: e.tr.cause, fix: e.tr.fix, ...(reviewed ? {} : { machine: true, from: srcHash(b.texts[b.brand.default]?.codes?.[id]) }) };
        added++;
      }
      for (const [id, c] of Object.entries(j.classes ?? {})) {
        if (!b.brand.classes[id]) { bad++; continue; }
        if (c.tr && isText(c.tr.title) && isText(c.tr.meaning) && !t.classes[id]) t.classes[id] = { title: c.tr.title, meaning: c.tr.meaning };
      }
      if (j.notice?.tr && isText(j.notice.tr) && t.notice === undefined) t.notice = j.notice.tr;
    }
    // keep the order of codes.json
    const ordered = {};
    for (const r of b.codes) if (t.codes[r[0]]) ordered[r[0]] = t.codes[r[0]];
    t.codes = ordered;
    saveBrand(name, { codes: b.codes, texts: { [lang]: t } });
    console.log(`${name} ${lang}: ${added} texts added${reviewed ? '' : ' (marked as machine translated)'}, ${skipped} skipped, ${bad} problems. Run node tools/build.mjs`);
  }
};

if (cmd === 'status') status(args[0]);
else if (cmd === 'export') exportTodo();
else if (cmd === 'import') importDone();
else die('Usage: node tools/translate.mjs status | export <brand> <lang> | import <file> ...');
