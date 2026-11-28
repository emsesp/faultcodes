// Builds the packs (packs/<brand>.<lang>.json, what the Web UI installs) from the source files in brands/,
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
// --check: build in memory and fail if a file in packs/ differs (for CI).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PACKS_DIR, ROOT, listBrands, loadBrand, writeText } from './lib.mjs';

const check = process.argv.includes('--check');
let differs = false;
const index = { format: 1, brands: [] };

export const buildPack = (b, lang) => {
  const { brand, codes, texts } = b;
  const def = texts[brand.default];
  const t = texts[lang];
  const classes = {};
  for (const [id, c] of Object.entries(brand.classes)) {
    const tx = t?.classes?.[id] ?? def.classes[id];
    classes[id] = { title: tx.title, meaning: tx.meaning, severity: c.severity };
  }
  const rows = codes.map(([id, code, add, cls, scope]) => {
    const own = t?.codes?.[id];
    const x = own ?? def.codes[id];
    const row = [code, add, cls, x.title, x.cause, x.fix];
    let flag = '';
    if (lang !== brand.default) {
      if (!own) flag = 'f';
      else if (own.machine) flag = 'm';
    }
    if (flag || scope) row.push(flag);
    if (scope) row.push(scope);
    return row;
  });
  const notice = t?.notice ?? def.notice;
  return {
    format: 1,
    brand: brand.brand,
    lang,
    version: brand.version,
    source: brand.source,
    license: brand.license,
    ...(notice !== undefined ? { notice } : {}),
    ...(brand.applies ? { applies: brand.applies } : {}),
    ...(brand.scopes && Object.keys(brand.scopes).length ? { scopes: brand.scopes } : {}),
    classes,
    codes: rows
  };
};

for (const name of listBrands()) {
  const b = loadBrand(name);
  const langs = Object.keys(b.texts).sort((a, c) => (a === b.brand.default ? -1 : c === b.brand.default ? 1 : a.localeCompare(c)));
  index.brands.push({ brand: b.brand.brand, default: b.brand.default, version: b.brand.version, languages: langs, entries: b.codes.length });
  for (const lang of langs) {
    const text = JSON.stringify(buildPack(b, lang));
    const file = join(PACKS_DIR, `${b.brand.brand}.${lang}.json`);
    if (check) {
      if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
        console.log(`differs: ${file}`);
        differs = true;
      }
    } else {
      writeText(file, text);
      console.log(`built packs/${b.brand.brand}.${lang}.json (${b.codes.length} entries)`);
    }
  }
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
