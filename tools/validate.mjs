// Checks the source files in brands/ and the packs in packs/ against FORMAT.md.
// Usage: node tools/validate.mjs            everything
//        node tools/validate.mjs <pack file> ...   only these pack files
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { KEY, PACKS_DIR, isStale, ROOT, listBrands, loadBrand, loadStore } from './lib.mjs';

const SEVERITIES = ['info', 'service', 'warn', 'error', 'unknown'];
const NAME = /^[a-z0-9-]{1,24}$/;
// in a pack, the scopes of an included base list are named "<base>:<id>" (see build.mjs)
const PACK_SCOPE = /^(?:[a-z0-9-]{1,24}:)?[a-z0-9-]{1,24}$/;
const ID = KEY; // the key of an entry (see lib.mjs): code and number, a variant gets -v and a hash
const VERSION = /^[A-Za-z0-9._-]{1,32}$/;
const MAX_BYTES = 2_000_000;
// The gateway refuses a pack larger than 256 KB compressed (FORMAT.md, section 6). A pack above WARN_GZ_KB is a warning,
// above FAIL_GZ_KB an error, so that a list never grows past the limit by surprise.
const WARN_GZ_KB = 180;
const FAIL_GZ_KB = 240;

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v) => typeof v === 'string';

// the scopes of a brand or pack: { id: { name, products?: [numbers], names?: [text], source?: text } }
// a list of manuals in a pack: [{ title, url }], links are https only
const checkManuals = (m, where, problems) => {
  if (m === undefined) return;
  if (!Array.isArray(m) || !m.every((x) => isObject(x) && typeof x.title === 'string' && x.title && /^https:\/\/[^\s"'<>]+$/.test(x.url ?? ''))) problems.push(`${where}: manuals must be a list of { title, https url }`);
};

const checkScopes = (scopes, where, problems, idPattern = NAME) => {
  if (scopes === undefined) return;
  if (!isObject(scopes)) return problems.push(`${where}: scopes must be an object`);
  for (const [id, sc] of Object.entries(scopes)) {
    const bad = (m) => problems.push(`${where}: scope ${id}: ${m}`);
    if (!idPattern.test(id)) bad(idPattern === NAME ? 'the id is a-z, 0-9, -' : 'the id is a-z, 0-9, -, optionally after "<base>:"');
    if (!isObject(sc) || !isText(sc.name) || !sc.name) { bad('a name is required'); continue; }
    if (sc.products !== undefined && !(Array.isArray(sc.products) && sc.products.every((n) => Number.isInteger(n) && n >= 0))) bad('products is a list of product ids');
    if (sc.names !== undefined && !(Array.isArray(sc.names) && sc.names.every((n) => isText(n) && n.trim()))) bad('names is a list of texts');
    if (sc.source !== undefined && !isText(sc.source)) bad('source must be text');
    if (!sc.products?.length && !sc.names?.length) bad('needs products or names, otherwise it matches nothing');
  }
};
const checkApplies = (a, where, problems) => {
  if (a === undefined) return;
  if (!isObject(a)) return problems.push(`${where}: applies must be an object`);
  if (a.brands !== undefined && !(Array.isArray(a.brands) && a.brands.every((n) => isText(n) && NAME.test(n)))) problems.push(`${where}: applies.brands is a list of brand names (a-z, 0-9, -)`);
};

// ---- a pack file (what the Web UI installs) ----
const warnings = [];
const checkPack = (file) => {
  const problems = [];
  const text = readFileSync(file, 'utf8');
  if (text.length > MAX_BYTES) problems.push('file larger than 2 MB');
  const gzKb = Math.ceil(gzipSync(text).length / 1024);
  if (gzKb > FAIL_GZ_KB) problems.push(`${gzKb} KB compressed: the gateway accepts 256 KB, the limit here is ${FAIL_GZ_KB} KB; limit entries to scopes or split the list`);
  else if (gzKb > WARN_GZ_KB) warnings.push(`${file}: ${gzKb} KB compressed, getting close to the 256 KB the gateway accepts (warning from ${WARN_GZ_KB} KB)`);
  let p;
  try {
    p = JSON.parse(text);
  } catch (e) {
    return [`not valid JSON: ${e.message}`];
  }
  if (!isObject(p)) return ['not an object'];
  if (p.type !== 'faultpack') problems.push('type must be "faultpack"');
  if (p.format !== 1) problems.push('format must be 1');
  if (!isText(p.brand) || !NAME.test(p.brand)) problems.push('brand: a-z, 0-9, -');
  if (!isText(p.lang) || !NAME.test(p.lang)) problems.push('lang: a-z, 0-9, -');
  if (!isText(p.version) || !VERSION.test(p.version)) problems.push('version: A-Z, a-z, 0-9, . _ -');
  if (!isText(p.source) || p.source === '') problems.push('source is required');
  if (!isText(p.license) || p.license === '') problems.push('license is required');
  if (p.notice !== undefined && !isText(p.notice)) problems.push('notice must be text');
  checkScopes(p.scopes, 'pack', problems, PACK_SCOPE);
  checkManuals(p.manuals, 'pack', problems);
  for (const [id, sc] of Object.entries(p.scopes ?? {})) checkManuals(sc.manuals, `pack scope ${id}`, problems);
  checkApplies(p.applies, 'pack', problems);
  if (!isObject(p.classes)) problems.push('classes must be an object');
  else {
    for (const [id, c] of Object.entries(p.classes)) {
      if (!isObject(c) || !isText(c.title) || !isText(c.meaning) || !SEVERITIES.includes(c.severity)) {
        problems.push(`class ${id}: title, meaning and a severity of ${SEVERITIES.join('/')}`);
      }
    }
  }
  if (!Array.isArray(p.codes)) problems.push('codes must be a list');
  else {
    const seen = new Set();
    p.codes.forEach((r, i) => {
      const ok =
        Array.isArray(r) &&
        (r.length === 6 || (r.length === 7 && (r[6] === 'f' || r[6] === 'm')) || (r.length === 8 && ['', 'f', 'm'].includes(r[6]) && isText(r[7]))) &&
        isText(r[0]) &&
        (r[1] === null || typeof r[1] === 'number') &&
        [2, 3, 4, 5].every((k) => isText(r[k]));
      if (!ok) return problems.push(`codes[${i}]: [code, additional code or null, class, title, cause, remedy, optional "f" or "m" ("" with a scope), optional scope id]`);
      if (r.length === 8 && !(isObject(p.scopes) && r[7] in p.scopes)) problems.push(`codes[${i}] (${r[0]}): unknown scope ${r[7]}`);
      if (isObject(p.classes) && !(r[2] in p.classes)) problems.push(`codes[${i}] (${r[0]}): unknown class ${r[2]}`);
      // the same code can have several entries (variants of a product); an identical entry twice is a mistake
      const key = JSON.stringify(r);
      if (seen.has(key)) problems.push(`codes[${i}]: identical entry twice: ${r[0]} (${r[1]})`);
      seen.add(key);
    });
  }
  const base = basename(file);
  if (isText(p.brand) && isText(p.lang) && base !== `${p.brand}.${p.lang}.json`) {
    problems.push(`file name should be ${p.brand}.${p.lang}.json`);
  }
  return problems;
};

// ---- the source files of a brand ----
export const checkBrand = (name) => {
  const problems = [];
  const info = [];
  let b;
  try {
    b = loadBrand(name);
  } catch (e) {
    return { problems: [`cannot read the files: ${e.message}`], info };
  }
  const { brand, codes, texts } = b;
  if (brand.brand !== name) problems.push(`brand.json: brand must be "${name}"`);
  if (!VERSION.test(brand.version ?? '')) problems.push('brand.json: version: A-Z, a-z, 0-9, . _ -');
  if (!isText(brand.source) || !brand.source) problems.push('brand.json: source is required');
  if (!isText(brand.license) || !brand.license) problems.push('brand.json: license is required');
  if (brand.devices !== undefined) {
    if (!Array.isArray(brand.devices) || !brand.devices.every((d) => isObject(d) && Number.isInteger(d.p) && d.p >= 0 && isText(d.name) && d.name.trim())) {
      problems.push('brand.json: devices is a list of { p: product id, name, type? }');
    }
  }
  if (brand.extends !== undefined) {
    if (!Array.isArray(brand.extends) || !brand.extends.every((n) => isText(n) && NAME.test(n) && n !== brand.brand && listBrands().includes(n))) {
      problems.push('brand.json: extends is a list of other brands that have source files');
    }
  }
  checkScopes(brand.scopes, 'brand.json', problems);
  checkApplies(brand.applies, 'brand.json', problems);
  if (!isObject(brand.classes)) problems.push('brand.json: classes must be an object');
  else {
    for (const [id, c] of Object.entries(brand.classes)) {
      if (!isObject(c) || !SEVERITIES.includes(c.severity)) problems.push(`brand.json: class ${id}: severity of ${SEVERITIES.join('/')}`);
      else if (c.alias !== undefined && !(Array.isArray(c.alias) && c.alias.every((a) => isText(a) && a !== id))) problems.push(`brand.json: class ${id}: alias is a list of the older class ids this class replaces`);
    }
  }
  if (!Array.isArray(codes)) return { problems: [...problems, 'codes.json must be a list'], info };

  const ids = new Set();
  const seen = new Set();
  const byKey = new Map();
  codes.forEach((r, i) => {
    const ok = Array.isArray(r) && (r.length === 4 || (r.length === 5 && isText(r[4]))) && ID.test(r[0]) && isText(r[1]) && (r[2] === null || typeof r[2] === 'number') && isText(r[3]);
    if (!ok) return problems.push(`codes.json[${i}]: [id, code, additional code or null, class, optional scope]`);
    if (r.length === 5 && !(isObject(brand.scopes) && r[4] in brand.scopes)) problems.push(`codes.json: ${r[0]} has unknown scope ${r[4]}`);
    if (ids.has(r[0])) problems.push(`codes.json[${i}]: id ${r[0]} twice`);
    ids.add(r[0]);
    if (isObject(brand.classes) && !(r[3] in brand.classes)) problems.push(`codes.json: ${r[0]} has unknown class ${r[3]}`);
    const key = `${r[1]}|${r[2]}|${r[4] ?? ''}`;
    if (seen.has(key)) info.push(`code ${r[1]} (${r[2]}) has more than one entry (variants${r[4] ? ` of scope ${r[4]}` : ''}); fine if the texts differ`);
    seen.add(key);
    byKey.set(key, [...(byKey.get(key) ?? []), [r[0], r[3]]]);
  });

  if (!texts[brand.default]) {
    problems.push(`texts/${brand.default}.json (the default language) is missing`);
    return { problems, info };
  }
  // the same code, additional code and scope twice with the same class and text is a duplicate (a mistake, e.g. a list imported twice)
  const defText = texts[brand.default].codes ?? {};
  for (const [key, list] of byKey) {
    if (list.length < 2) continue;
    const same = new Map();
    for (const [id, cls] of list) {
      const x = defText[id];
      const sig = x ? JSON.stringify([cls, x.title, x.cause, x.fix]) : id;
      same.set(sig, [...(same.get(sig) ?? []), id]);
    }
    for (const ids2 of same.values()) if (ids2.length > 1) problems.push(`duplicate entries with the same text: ${ids2.join(', ')} (${key.replaceAll('|', ' | ')})`);
  }
  for (const [lang, t] of Object.entries(texts)) {
    const where = `texts/${lang}.json`;
    if (!NAME.test(lang)) problems.push(`${where}: file name must be a language code`);
    if (t.lang !== lang) problems.push(`${where}: "lang" must be "${lang}"`);
    if (t.notice !== undefined && !isText(t.notice)) problems.push(`${where}: notice must be text`);
    for (const id of Object.keys(brand.classes ?? {})) {
      const c = t.classes?.[id];
      if (c === undefined) {
        if (lang === brand.default) problems.push(`${where}: class ${id} has no text`);
      } else if (!isObject(c) || !isText(c.title) || !isText(c.meaning)) problems.push(`${where}: class ${id}: title and meaning`);
    }
    let missing = 0;
    let machine = 0;
    let stale = 0;
    for (const [id, x] of Object.entries(t.codes ?? {})) {
      if (!ids.has(id)) problems.push(`${where}: ${id} is not in codes.json`);
      if (!isObject(x) || !isText(x.title) || !isText(x.cause) || !isText(x.fix)) problems.push(`${where}: ${id}: title, cause and fix must be text`);
      else if (x.machine !== undefined && x.machine !== true) problems.push(`${where}: ${id}: machine can only be true`);
      if (isObject(x) && x.from !== undefined && !/^[0-9a-f]{6}$/.test(x.from)) problems.push(`${where}: ${id}: from is six hex characters`);
      if (isObject(x) && x.machine) machine++;
      if (isStale(x, texts[brand.default]?.codes?.[id])) stale++;
    }
    for (const id of ids) if (!t.codes?.[id]) missing++;
    if (lang === brand.default && missing) problems.push(`${where}: ${missing} entries have no text`);
    info.push(`${lang}: ${ids.size - missing} of ${ids.size} entries translated${machine ? `, ${machine} machine translated` : ''}${stale ? `, ${stale} OUTDATED (the original text changed; shown as original until translated again: node tools/translate.mjs export)` : ''}`);
  }
  return { problems, info };
};

// ---- the entries (entries/): every fault code exists once; where it is used is only a list of tokens ----
// Rules that keep the lists free of copies without anybody having to compare by hand:
//  - an entry is used by a brand once ("<brand>" or "<brand>:<scope>"), the scope must exist in that brand
//  - two entries with the same code, additional code, class and text are one entry: add the second brand/scope to
//    the "applies" of the first instead of a copy
//  - every text belongs to an entry
export const checkEntries = () => {
  const problems = [];
  const store = loadStore(true);
  const brands = new Map(listBrands().map((n) => [n, loadBrand(n)]));
  const ids = new Set();
  store.rows.forEach((r, i) => {
    const ok = Array.isArray(r) && r.length === 5 && ID.test(r[0]) && isText(r[1]) && (r[2] === null || typeof r[2] === 'number') && isText(r[3]) && Array.isArray(r[4]) && r[4].length > 0 && r[4].every(isText);
    if (!ok) return problems.push(`entries/codes.json[${i}]: [id, code, additional code or null, class, applies: ["<brand>" or "<brand>:<scope>", ...]]`);
    if (ids.has(r[0])) problems.push(`entries/codes.json[${i}]: id ${r[0]} twice`);
    ids.add(r[0]);
    const used = new Set();
    for (const t of r[4]) {
      const [name, scope] = t.split(':');
      const b = brands.get(name);
      if (!b) { problems.push(`${r[0]}: applies "${t}": no brand ${name}`); continue; }
      if (used.has(name)) problems.push(`${r[0]}: used twice by ${name} (${r[4].filter((x) => x === name || x.startsWith(`${name}:`)).join(', ')}); one entry can only be in one list of a brand`);
      used.add(name);
      if (scope !== undefined && !(isObject(b.brand.scopes) && scope in b.brand.scopes)) problems.push(`${r[0]}: applies "${t}": ${name} has no scope ${scope}`);
    }
  });
  for (const [lang, t] of Object.entries(store.texts)) {
    for (const id of Object.keys(t.codes ?? {})) if (!ids.has(id)) problems.push(`entries/texts/${lang}.json: ${id} is not an entry`);
  }
  // identical entries: the text in the language of the first brand that uses the entry
  const same = new Map();
  for (const r of store.rows) {
    if (!Array.isArray(r[4]) || !r[4].length) continue;
    const first = brands.get(r[4][0].split(':')[0]);
    const lang = first?.brand.default;
    const x = store.texts[lang]?.codes?.[r[0]];
    if (!x) continue;
    const sig = JSON.stringify([r[1], r[2], r[3], lang, x.title, x.cause, x.fix]);
    same.set(sig, [...(same.get(sig) ?? []), r[0]]);
  }
  for (const list of same.values()) {
    if (list.length > 1) problems.push(`the same entry exists ${list.length} times (${list.join(', ')}): keep one and add the other brands/scopes to its "applies"`);
  }
  return problems;
};

let failed = false;
const files = process.argv.slice(2);
if (files.length === 0) {
  const ep = checkEntries();
  console.log(`${ep.length ? 'FAIL' : 'ok  '} entries (${loadStore().rows.length})`);
  ep.slice(0, 30).forEach((m) => console.log(`     ${m}`));
  if (ep.length) failed = true;
  // the product ids of the groups of devices must exist in data/devices.json (the list of EMS-ESP), else the group never matches
  const known = new Set(JSON.parse(readFileSync(join(ROOT, 'data', 'devices.json'), 'utf8')).devices.map((d) => d.p));
  const unknown = [];
  for (const name of listBrands()) {
    for (const [id, sc] of Object.entries(loadBrand(name).brand.scopes ?? {})) {
      for (const p of sc.products ?? []) if (!known.has(p)) unknown.push(`${name}:${id} uses product id ${p}, which is not in data/devices.json (node tools/devices.mjs updates the list)`);
    }
  }
  // the devices of a main list (brand.json "devices") must exist there as well
  for (const name of listBrands()) {
    for (const d of loadBrand(name).brand.devices ?? []) {
      if (!known.has(d.p)) unknown.push(`${name}: devices lists product id ${d.p} (${d.name}), which is not in data/devices.json (node tools/devices.mjs updates the list)`);
    }
  }
  console.log(`${unknown.length ? 'FAIL' : 'ok  '} product ids of the device groups`);
  unknown.forEach((m) => console.log(`     ${m}`));
  if (unknown.length) failed = true;
  // a group of devices that several brands share (same id) must be defined the same way everywhere
  const groups = new Map();
  const groupProblems = [];
  for (const name of listBrands()) {
    for (const [id, sc] of Object.entries(loadBrand(name).brand.scopes ?? {})) {
      const sig = JSON.stringify([sc.name, sc.products ?? null, sc.names ?? null]);
      if (groups.has(id) && groups.get(id).sig !== sig) groupProblems.push(`group ${id} differs between ${groups.get(id).brand} and ${name} (name, product ids and device names must be the same)`);
      else if (!groups.has(id)) groups.set(id, { sig, brand: name });
    }
  }
  console.log(`${groupProblems.length ? 'FAIL' : 'ok  '} groups of devices shared by brands`);
  groupProblems.forEach((m) => console.log(`     ${m}`));
  if (groupProblems.length) failed = true;
  // sources.json: the manuals the lists are made from (links only, never the documents)
  const srcProblems = [];
  const srcFile = join(ROOT, 'sources.json');
  if (existsSync(srcFile)) {
    const seen = new Set();
    for (const x of JSON.parse(readFileSync(srcFile, 'utf8')).sources ?? []) {
      const at = `sources.json ${x.id}`;
      if (!/^[a-z0-9-]{1,40}$/.test(x.id ?? '') || seen.has(x.id)) srcProblems.push(`${at}: the id must be new: a-z, 0-9, -`);
      seen.add(x.id);
      if (typeof x.title !== 'string' || !x.title.trim()) srcProblems.push(`${at}: a title is needed`);
      if (x.url && !/^https:\/\/\S+$/.test(x.url)) srcProblems.push(`${at}: the url must be an https address`);
      for (const l of x.lists ?? []) {
        const b = listBrands().includes(l.brand) ? loadBrand(l.brand).brand : null;
        if (!b) srcProblems.push(`${at}: no brand ${l.brand}`);
        else if (l.scope && !b.scopes?.[l.scope]) srcProblems.push(`${at}: brand ${l.brand} has no group ${l.scope}`);
      }
      if (!Array.isArray(x.lists) || !x.lists.length) srcProblems.push(`${at}: lists is needed`);
    }
    console.log(`${srcProblems.length ? 'FAIL' : 'ok  '} sources.json`);
    srcProblems.forEach((m) => console.log(`     ${m}`));
    if (srcProblems.length) failed = true;
  }
  for (const name of listBrands()) {
    const { problems, info } = checkBrand(name);
    console.log(`${problems.length ? 'FAIL' : 'ok  '} brands/${name}`);
    info.slice(0, 12).forEach((m) => console.log(`     ${m}`));
    problems.slice(0, 20).forEach((m) => console.log(`     ${m}`));
    if (problems.length) failed = true;
  }
}
// one folder per manufacturer: packs/<brand>/<brand>.<lang>.json
const packs = files.length
  ? files
  : readdirSync(PACKS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .flatMap((d) => readdirSync(join(PACKS_DIR, d.name)).filter((f) => f.endsWith('.json')).map((f) => join(PACKS_DIR, d.name, f)));
for (const f of packs) {
  const problems = checkPack(f);
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${f}`);
  problems.slice(0, 20).forEach((m) => console.log(`     ${m}`));
  if (problems.length) failed = true;
}
warnings.forEach((m) => console.log(`WARN ${m}`));
process.exit(failed ? 1 : 0);
