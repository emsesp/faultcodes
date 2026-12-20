// Private helper (read-only): reports entries that exist more than once, within a brand and across brands.
// Changes nothing. Usage: node tools/dupes-report.mjs [--md <file>] [--lang de]
import fs from 'node:fs';

import { listBrands, loadBrand } from './lib.mjs';

const args = process.argv.slice(2);
const lang = args.includes('--lang') ? args[args.indexOf('--lang') + 1] : 'de';
const mdFile = args.includes('--md') ? args[args.indexOf('--md') + 1] : null;

const brands = listBrands();
const data = {};
for (const b of brands) {
  const v = loadBrand(b);
  data[b] = { meta: v.brand, rows: v.codes, texts: v.texts[v.brand.default]?.codes ?? {}, lang: v.brand.default };
}

const keyOf = (r) => `${r[1]}|${r[2] ?? ''}`;
const textOf = (b, r) => {
  const t = data[b].texts[r[0]];
  return t ? JSON.stringify([t.title ?? '', t.cause ?? '', t.fix ?? '']) : '';
};
const scopeOf = (r) => r[4] ?? 'main';
const label = (b, r) => `${b}:${r[0]} (${scopeOf(r)})`;

const out = [];
const p = (s = '') => out.push(s);

p('# Duplicate report');
p();
p(`Brands: ${brands.map((b) => `${b} ${data[b].rows.length}`).join(', ')}. Texts compared in the default language of each brand (${brands.map((b) => `${b}=${data[b].lang}`).join(', ')}); entries of brands with another default language are only compared by key.`);
p();

// 1. Within a brand
p('## 1. Same code and additional code more than once inside one brand');
p();
const within = { sameScope: [], mainVsScope: [], scopeVsScope: [] };
for (const b of brands) {
  const map = new Map();
  for (const r of data[b].rows) map.set(keyOf(r), (map.get(keyOf(r)) ?? []).concat([r]));
  for (const [k, rs] of map) {
    if (rs.length < 2) continue;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], c = rs[j];
      const same = textOf(b, a) === textOf(b, c);
      const item = { b, k, a: label(b, a), c: label(b, c), same, cls: a[3] === c[3] ? '' : ` (class ${a[3]} vs ${c[3]})` };
      if (scopeOf(a) === scopeOf(c)) within.sameScope.push(item);
      else if (scopeOf(a) === 'main' || scopeOf(c) === 'main') within.mainVsScope.push(item);
      else within.scopeVsScope.push(item);
    }
  }
}
const list = (items, hint) => {
  const eq = items.filter((i) => i.same), diff = items.filter((i) => !i.same);
  p(`- **${items.length} pairs**, identical text: ${eq.length}, different text: ${diff.length}. ${hint}`);
  for (const i of items.slice(0, 400)) p(`  - ${i.b} \`${i.k.replace('|', ' / ')}\`: ${i.a} = ${i.c}, ${i.same ? 'same text' : 'different text'}${i.cls}`);
};
p('### 1a. Same scope (a real duplicate, one of them has to go)');
list(within.sameScope, 'Check which one is right; the other is redundant or a typo.');
p();
p('### 1b. Main list and a scope');
list(within.mainVsScope, 'Identical text means the scope row is redundant (the scope inherits the main list); different text is a legitimate override.');
p();
p('### 1c. Two scopes');
list(within.scopeVsScope, 'Identical text can share one table; different text is legitimate.');
p();

// 2. Across brands (same code, additional code and scope name)
p('## 2. The same entry in more than one brand');
p();
for (let i = 0; i < brands.length; i++) for (let j = i + 1; j < brands.length; j++) {
  const A = brands[i], B = brands[j];
  const mb = new Map();
  for (const r of data[B].rows) mb.set(`${keyOf(r)}|${scopeOf(r)}`, r);
  let n = 0, eq = 0, textCompared = 0;
  const diffs = [];
  for (const r of data[A].rows) {
    const o = mb.get(`${keyOf(r)}|${scopeOf(r)}`);
    if (!o) continue;
    n++;
    if (data[A].lang === data[B].lang) {
      textCompared++;
      if (textOf(A, r) === textOf(B, o)) eq++; else diffs.push(`${label(A, r)} vs ${label(B, o)}`);
    }
  }
  if (!n) continue;
  p(`- **${A} / ${B}**: ${n} entries with the same code, additional code and scope name; ${textCompared ? `identical text ${eq} of ${textCompared}` : 'texts not compared (different languages)'}.`);
  for (const d of diffs.slice(0, 20)) p(`  - different text: ${d}`);
}
p();
p('Entries with the same code but another scope name or in a brand that `extends` another are not listed here; see section 1 for the inherited main list.');
p();

// 3. Rows of a brand that also exist in an extended brand
p('## 3. Brands that extend another brand');
p();
for (const b of brands) {
  const ext = data[b].meta.extends ?? [];
  for (const e of ext) {
    const base = new Map(data[e].rows.map((r) => [`${keyOf(r)}|${scopeOf(r)}`, r]));
    const hits = data[b].rows.filter((r) => base.has(`${keyOf(r)}|${scopeOf(r)}`));
    p(`- **${b} extends ${e}**: ${hits.length} of ${data[b].rows.length} rows repeat a row of ${e} (same code, additional code, scope name).`);
  }
}
if (!brands.some((b) => (data[b].meta.extends ?? []).length)) p('- none');
p();

// 4. Product ids used by more than one scope
p('## 4. A product id in more than one scope or brand');
p();
const byProduct = new Map();
for (const b of brands) for (const [s, v] of Object.entries(data[b].meta.scopes ?? {})) for (const id of v.products ?? []) byProduct.set(id, (byProduct.get(id) ?? []).concat([`${b}:${s}`]));
const multi = [...byProduct].filter(([, v]) => v.length > 1);
if (multi.length) for (const [id, v] of multi) p(`- product ${id}: ${v.join(', ')}`);
else p('- none (each product id belongs to one scope; devices of the same id from other series are not visible here, only `devices.json` shows them).');
p();

const text = out.join('\n') + '\n';
if (mdFile) { fs.writeFileSync(mdFile, text, 'utf8'); console.log(`written: ${mdFile}`); }
console.log(text);
