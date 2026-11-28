// One-time conversion of a pack file (packs/<brand>/<brand>.<lang>.json) into the source files of a brand:
//   brands/<brand>/brand.json, codes.json and texts/<lang>.json
// Usage: node tools/migrate.mjs packs/buderus/buderus.de.json
// The entries get the ids <p>-0001, <p>-0002, ... in the order of the pack. An id is never used twice
// and never changes, so a text of another language always stays attached to its entry.
import { join } from 'node:path';

import { BRANDS_DIR, formatBrand, formatCodes, formatTexts, readJson, writeText } from './lib.mjs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node tools/migrate.mjs packs/<brand>/<brand>.<lang>.json');
  process.exit(1);
}
const pack = readJson(file);
const prefix = pack.brand.slice(0, 1);
const idOf = (i) => `${prefix}-${String(i + 1).padStart(4, '0')}`;

const brand = {
  brand: pack.brand,
  version: pack.version,
  default: pack.lang,
  source: pack.source,
  license: pack.license,
  ...(pack.applies ? { applies: pack.applies } : {}),
  classes: Object.fromEntries(Object.entries(pack.classes).map(([k, c]) => [k, { severity: c.severity }]))
};

const codes = pack.codes.map((r, i) => [idOf(i), r[0], r[1], r[2]]);

const texts = {
  lang: pack.lang,
  ...(pack.notice !== undefined ? { notice: pack.notice } : {}),
  classes: Object.fromEntries(Object.entries(pack.classes).map(([k, c]) => [k, { title: c.title, meaning: c.meaning }])),
  codes: Object.fromEntries(pack.codes.map((r, i) => [idOf(i), { title: r[3], cause: r[4], fix: r[5] }]))
};

const dir = join(BRANDS_DIR, pack.brand);
writeText(join(dir, 'brand.json'), formatBrand(brand));
writeText(join(dir, 'codes.json'), formatCodes(codes));
writeText(join(dir, 'texts', `${pack.lang}.json`), formatTexts(texts));
console.log(`${pack.brand}: ${codes.length} entries, ${Object.keys(brand.classes).length} classes -> ${dir}`);
