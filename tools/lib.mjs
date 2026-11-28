// Shared by migrate.mjs, build.mjs and validate.mjs: reading and writing the source files of a brand.
// The layout of a brand is described in FORMAT.md ("Source files").
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const BRANDS_DIR = join(ROOT, 'brands');
export const PACKS_DIR = join(ROOT, 'packs');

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

export const loadBrand = (name) => {
  const dir = join(BRANDS_DIR, name);
  const brand = readJson(join(dir, 'brand.json'));
  const codes = readJson(join(dir, 'codes.json'));
  const texts = {};
  const tdir = join(dir, 'texts');
  if (existsSync(tdir)) {
    for (const f of readdirSync(tdir).filter((x) => x.endsWith('.json'))) {
      texts[f.slice(0, -5)] = readJson(join(tdir, f));
    }
  }
  return { dir, brand, codes, texts };
};
