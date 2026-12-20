// Shared by build.mjs, validate.mjs and the other tools: reading and writing the entries and the files of a brand.
// The layout of a brand is described in FORMAT.md ("Source files").
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const BRANDS_DIR = join(ROOT, 'brands');
export const PACKS_DIR = join(ROOT, 'packs');
export const ENTRIES_DIR = join(ROOT, 'entries');

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export const writeText = (file, text) => {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, text, 'utf8');
};

// one entry per line, so a change in one text is one changed line in a pull request
export const formatCodes = (rows) => `[\n${rows.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n]\n`;

export const formatTexts = (t) => {
  const lines = [];
  lines.push(`  "lang": ${JSON.stringify(t.lang)}`);
  if (t.notice !== undefined) lines.push(`  "notice": ${JSON.stringify(t.notice)}`);
  const classes = Object.entries(t.classes ?? {}).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  lines.push(`  "classes": {\n${classes.join(',\n')}\n  }`);
  const codes = Object.entries(t.codes ?? {}).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  lines.push(`  "codes": {\n${codes.join(',\n')}\n  }`);
  return `{\n${lines.join(',\n')}\n}\n`;
};

export const formatBrand = (b) => {
  const { classes, scopes, devices, ...rest } = b;
  const head = JSON.stringify(rest, null, 2).slice(0, -2); // without the closing brace
  const block = (name, o) => `  "${name}": {\n${Object.entries(o).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  }`;
  const parts = [head];
  if (devices && devices.length) parts.push(`  "devices": [\n${devices.map((d) => `    ${JSON.stringify(d)}`).join(',\n')}\n  ]`);
  if (scopes && Object.keys(scopes).length) parts.push(block('scopes', scopes));
  parts.push(block('classes', classes));
  return `${parts.join(',\n')}\n}\n`;
};

// the brands that have source files
export const listBrands = () =>
  existsSync(BRANDS_DIR)
    ? readdirSync(BRANDS_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
    : [];

// ---- entries: every fault code exists once, in entries/ -------------------------------------------------------
// entries/codes.json         rows [id, code, additional code, class, applies]; "applies" lists where the entry is used:
//                            "<brand>" = the main list of the brand, "<brand>:<scope>" = a scope of that brand.
//                            Adding a device or a brand to an existing entry = adding a token (no second copy).
// entries/texts/<lang>.json  the texts of the entries, by id
// brands/<brand>/brand.json and brands/<brand>/texts/<lang>.json keep the brand data: scopes, classes, notice.
// loadBrand() gives the list of one brand in the shape the rest of the tools know ({ brand, codes, texts }),
// saveBrand() takes that shape back and merges it into the entries.

// the texts of the entries in one language (the classes belong to the brand)
export const formatEntryTexts = (lang, codes) => {
  const lines = Object.entries(codes).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  return `{\n  "lang": ${JSON.stringify(lang)},\n  "codes": {\n${lines.join(',\n')}\n  }\n}\n`;
};

// the brand part of a language file: notice and class texts
export const formatBrandTexts = (t) => {
  const lines = [`  "lang": ${JSON.stringify(t.lang)}`];
  if (t.notice !== undefined) lines.push(`  "notice": ${JSON.stringify(t.notice)}`);
  const classes = Object.entries(t.classes ?? {}).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  lines.push(`  "classes": {\n${classes.join(',\n')}\n  }`);
  return `{\n${lines.join(',\n')}\n}\n`;
};

// the key of an entry: the code and the number ("a11-1039", "0a" without number). A second entry with the same code and
// number (another fault under the same message) gets "-v" and six characters of a hash of its first title and class.
// The key never changes afterwards, so two people who add entries at the same time cannot get the same key.
export const KEY = /^[a-z0-9_]+(-\d+)?(-v[0-9a-f]{6})?$/;
export const entryKey = (code, add, taken, seed = '') => {
  const base = `${String(code).toLowerCase().replace(/[^a-z0-9]/g, '_')}${add === null || add === undefined ? '' : `-${add}`}`;
  if (!taken.has(base)) return base;
  const h = (x) => createHash('sha1').update(x).digest('hex').slice(0, 6);
  let key = `${base}-v${h(seed)}`;
  for (let i = 1; taken.has(key); i++) key = `${base}-v${h(`${seed}|${i}`)}`;
  return key;
};

// "from" on a machine translation: six characters of a hash of the text it was translated from (title, cause, remedy of
// the original language). When somebody corrects the original text, the hash no longer fits: build.mjs then shows the
// original text instead of the old translation (flag f), and validate.mjs lists it, until it is translated again.
export const srcHash = (x) => createHash('sha1').update(`${x?.title ?? ''}\n${x?.cause ?? ''}\n${x?.fix ?? ''}`).digest('hex').slice(0, 6);
export const isStale = (own, src) => Boolean(own?.machine && own.from && src && own.from !== srcHash(src));

let storeCache = null;

export const loadStore = (fresh = false) => {
  if (storeCache && !fresh) return storeCache;
  const rows = existsSync(join(ENTRIES_DIR, 'codes.json')) ? readJson(join(ENTRIES_DIR, 'codes.json')) : [];
  const texts = {};
  const tdir = join(ENTRIES_DIR, 'texts');
  if (existsSync(tdir)) for (const f of readdirSync(tdir).filter((x) => x.endsWith('.json'))) texts[f.slice(0, -5)] = readJson(join(tdir, f));
  storeCache = { rows, texts };
  return storeCache;
};

// where an entry is used by a brand: null = not at all, '' = main list, otherwise the scope id
export const scopeIn = (applies, brand) => {
  for (const t of applies) {
    if (t === brand) return '';
    if (t.startsWith(`${brand}:`)) return t.slice(brand.length + 1);
  }
  return null;
};

export const loadBrand = (name) => {
  const dir = join(BRANDS_DIR, name);
  const brand = readJson(join(dir, 'brand.json'));
  const store = loadStore();
  const codes = [];
  for (const [id, code, add, cls, applies] of store.rows) {
    const scope = scopeIn(applies, name);
    if (scope === null) continue;
    codes.push(scope ? [id, code, add, cls, scope] : [id, code, add, cls]);
  }
  const texts = {};
  const tdir = join(dir, 'texts');
  if (existsSync(tdir)) {
    for (const f of readdirSync(tdir).filter((x) => x.endsWith('.json'))) {
      const lang = f.slice(0, -5);
      const bt = readJson(join(tdir, f));
      const t = { lang: bt.lang ?? lang, ...(bt.notice !== undefined ? { notice: bt.notice } : {}), classes: bt.classes ?? {}, codes: {} };
      for (const [id] of codes) {
        const x = store.texts[lang]?.codes?.[id];
        if (x) t.codes[id] = x;
      }
      texts[lang] = t;
    }
  }
  return { dir, brand, codes, texts };
};

// Takes the list of one brand (the shape loadBrand gives) and merges it into the entries and the brand's language files.
// brand.json is written by the caller (formatBrand).
export const saveBrand = (name, view) => {
  const store = loadStore(true);
  const rows = store.rows;
  const isMine = (t) => t === name || t.startsWith(`${name}:`);
  const withToken = (applies, scope) => {
    const tok = scope ? `${name}:${scope}` : name;
    const i = applies.findIndex(isMine);
    if (i >= 0) {
      const a = applies.slice();
      a[i] = tok;
      return a;
    }
    return [...applies, tok];
  };
  const keep = new Set();
  let anchor = -1;
  for (const [id, code, add, cls, scope] of view.codes) {
    keep.add(id);
    const at = rows.findIndex((r) => r[0] === id);
    if (at >= 0) {
      rows[at] = [id, code, add, cls, withToken(rows[at][4], scope)];
      anchor = at;
    } else {
      rows.splice(anchor + 1, 0, [id, code, add, cls, withToken([], scope)]);
      anchor += 1;
    }
  }
  const gone = new Set();
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (!r[4].some(isMine) || keep.has(r[0])) continue;
    const rest = r[4].filter((t) => !isMine(t));
    if (rest.length) rows[i] = [r[0], r[1], r[2], r[3], rest];
    else {
      rows.splice(i, 1);
      gone.add(r[0]);
    }
  }
  for (const [lang, t] of Object.entries(view.texts)) {
    store.texts[lang] ??= { lang, codes: {} };
    for (const [id] of view.codes) if (t.codes?.[id]) store.texts[lang].codes[id] = t.codes[id];
  }
  const order = new Map(rows.map((r, i) => [r[0], i]));
  writeText(join(ENTRIES_DIR, 'codes.json'), formatCodes(rows));
  for (const [lang, t] of Object.entries(store.texts)) {
    const ids = Object.keys(t.codes).filter((id) => order.has(id)).sort((a, b) => order.get(a) - order.get(b));
    writeText(join(ENTRIES_DIR, 'texts', `${lang}.json`), formatEntryTexts(lang, Object.fromEntries(ids.map((id) => [id, t.codes[id]]))));
  }
  for (const [lang, t] of Object.entries(view.texts)) writeText(join(BRANDS_DIR, name, 'texts', `${lang}.json`), formatBrandTexts(t));
  storeCache = null;
};
