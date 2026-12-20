// Builds the packs (packs/<brand>/<brand>.<lang>.json, what the Web UI installs) from the source files in brands/,
// and index.json (the brands and languages, for the editor). Usage: node tools/build.mjs [--check]
//
// A pack has every entry of codes.json. An entry without a text in the language is taken from the default
// language of the brand and marked "f" (fallback), so a new entry appears in every language at once. An
// entry whose text is marked as machine translated gets "m". Both are a 7th value of the row; entries of
// the default language and reviewed translations have the 6 values of format 1.
//
// An entry can have a scope (5th value in codes.json): the product series or devices it is for, described in
// brand.json under "scopes". The pack then has "scopes", and the row has the scope id as 8th value (the 7th
// is "" when there is no flag).
//
// A brand can extend other brands ("extends": ["buderus"] in brand.json). Its pack then has the entries of the
// other lists too, so a user installs ONE file: the entries of the brand itself come first and replace an entry
// of a base list with the same code and number. The classes and scopes of a base list are named "<base>:<id>" in
// the pack. A base entry has the language of its own list ("f" when the pack has another language).
//
// --check: build in memory and fail if a file in packs/ differs (for CI).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PACKS_DIR, ROOT, isStale, listBrands, loadBrand, writeText } from './lib.mjs';

const check = process.argv.includes('--check');
let differs = false;
const index = { format: 1, brands: [] };

const all = new Map(listBrands().map((n) => [n, loadBrand(n)]));

// the link of the manual a group of devices was made from (sources.json), so a person can read the original
const manuals = existsSync(join(ROOT, 'sources.json')) ? JSON.parse(readFileSync(join(ROOT, 'sources.json'), 'utf8')).sources : [];
// every manual with a link that a list (brand, group or null for the main list) is made from
const manualsOf = (brand, scope) =>
  manuals.filter((s) => s.url && s.lists.some((l) => l.brand === brand && (l.scope ?? null) === scope)).map((s) => ({ title: s.title, url: s.url }));

// the brand itself and the lists it extends, in the order of priority; a list is only taken once
export const chainOf = (name, seen = []) => {
  if (seen.includes(name)) throw new Error(`"extends" is circular: ${[...seen, name].join(' > ')}`);
  const b = all.get(name);
  if (!b) throw new Error(`"extends": the brand "${name}" has no source files`);
  const out = [name];
  for (const base of b.brand.extends ?? []) for (const n of chainOf(base, [...seen, name])) if (!out.includes(n)) out.push(n);
  return out;
};

export const languagesOf = (name) => {
  const def = all.get(name).brand.default;
  const set = new Set(chainOf(name).flatMap((n) => Object.keys(all.get(n).texts)));
  return [...set].sort((a, c) => (a === def ? -1 : c === def ? 1 : a.localeCompare(c)));
};

export const buildPack = (name, lang) => {
  const chain = chainOf(name);
  const own = all.get(name);
  const ownDef = own.texts[own.brand.default];
  const classes = {};
  const scopes = {};
  const rows = [];
  const taken = new Set();
  chain.forEach((n, i) => {
    const b = all.get(n);
    const def = b.texts[b.brand.default];
    const t = b.texts[lang];
    const pre = (id) => (i === 0 ? id : `${n}:${id}`);
    for (const [id, c] of Object.entries(b.brand.classes)) {
      const tx = t?.classes?.[id] ?? def.classes[id];
      classes[pre(id)] = { title: tx.title, meaning: tx.meaning, severity: c.severity };
    }
    for (const [id, sc] of Object.entries(b.brand.scopes ?? {})) {
      const ms = manualsOf(n, id);
      scopes[pre(id)] = ms.length ? { ...sc, manuals: ms } : sc;
    }
    for (const [id, code, add, cls, scope] of b.codes) {
      const key = `${code}|${add}`;
      // an entry of a base list is replaced by an entry of the brand with the same code and number
      if (i > 0 && taken.has(key)) continue;
      // a machine translation of a text that was corrected since is not shown (the original text is, flag f)
      const ownText = isStale(t?.codes?.[id], def.codes[id]) ? undefined : t?.codes?.[id];
      const x = ownText ?? def.codes[id];
      const row = [code, add, pre(cls), x.title, x.cause, x.fix];
      let flag = '';
      if (lang !== b.brand.default) {
        if (!ownText) flag = 'f';
        else if (ownText.machine) flag = 'm';
      }
      if (flag || scope) row.push(flag);
      if (scope) row.push(pre(scope));
      rows.push(row);
    }
    // keys of this list stop later lists
    for (const [, code, add] of b.codes) taken.add(`${code}|${add}`);
  });
  const notice = chain.map((n) => all.get(n).texts[lang]?.notice).find((x) => x !== undefined) ?? ownDef.notice;
  const bases = chain.slice(1);
  const source = bases.length ? `${own.brand.source}; plus the entries of ${bases.map((n) => `${n}: ${all.get(n).brand.source}`).join('; plus ')}` : own.brand.source;
  const version = chain.map((n) => all.get(n).brand.version).sort().at(-1);
  const mainManuals = chain.flatMap((n) => manualsOf(n, null));
  return {
    type: 'faultpack', // the header the Download/Upload page of EMS-ESP recognizes
    format: 1,
    brand: own.brand.brand,
    lang,
    version,
    source,
    license: own.brand.license,
    ...(notice !== undefined ? { notice } : {}),
    ...(own.brand.applies ? { applies: own.brand.applies } : {}),
    ...(bases.length ? { extends: bases } : {}),
    ...(Object.keys(scopes).length ? { scopes } : {}),
    ...(mainManuals.length ? { manuals: mainManuals } : {}),
    classes,
    codes: rows
  };
};

for (const name of all.keys()) {
  const langs = languagesOf(name);
  const b = all.get(name);
  const def = b.brand.default;
  let entries = 0;
  for (const lang of langs) {
    const pack = buildPack(name, lang);
    if (lang === def) entries = pack.codes.length;
    const text = JSON.stringify(pack);
    const file = join(PACKS_DIR, name, `${name}.${lang}.json`);
    if (check) {
      if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
        console.log(`differs: ${file}`);
        differs = true;
      }
    } else {
      writeText(file, text);
      console.log(`built packs/${name}/${name}.${lang}.json (${pack.codes.length} entries)`);
    }
  }
  const own = Object.keys(b.texts).sort((x, y) => (x === def ? -1 : y === def ? 1 : x.localeCompare(y)));
  index.brands.push({
    brand: name,
    default: def,
    version: buildPack(name, def).version,
    languages: own,
    entries,
    // the devices the groups are for, so a program can suggest the list that fits a device (by product id or name)
    ...(() => {
      const sc = chainOf(name).flatMap((n) => Object.values(all.get(n).brand.scopes ?? {}));
      // the devices of the main list (brand.json "devices") count as well, otherwise a device only the main list is for
      // (e.g. a GB212) would get no suggestion
      const main = chainOf(name).flatMap((n) => all.get(n).brand.devices ?? []);
      const products = [...new Set([...sc.flatMap((s) => s.products ?? []), ...main.map((d) => d.p)])].sort((x, y) => x - y);
      const names = [...new Set(sc.flatMap((s) => s.names ?? []))].sort();
      return { ...(products.length ? { products } : {}), ...(names.length ? { names } : {}) };
    })(),
    ...(b.brand.extends?.length ? { extends: b.brand.extends, packLanguages: langs } : {})
  });
}

const indexText = `${JSON.stringify(index, null, 2)}\n`;
const indexFile = join(ROOT, 'index.json');
if (check) {
  if (!existsSync(indexFile) || readFileSync(indexFile, 'utf8') !== indexText) {
    console.log('differs: index.json');
    differs = true;
  }
  process.exit(differs ? 1 : 0);
} else {
  writeText(indexFile, indexText);
}
