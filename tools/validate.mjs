// Checks the packs in packs/ against the format in FORMAT.md. Usage: node tools/validate.mjs [file ...]
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

const SEVERITIES = ['info', 'service', 'warn', 'error', 'unknown'];
const NAME = /^[a-z0-9-]{1,24}$/;
const VERSION = /^[A-Za-z0-9._-]{1,32}$/;
const MAX_BYTES = 2_000_000;

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

const check = (file) => {
  const problems = [];
  const text = readFileSync(file, 'utf8');
  if (text.length > MAX_BYTES) problems.push('file larger than 2 MB');
  let p;
  try {
    p = JSON.parse(text);
  } catch (e) {
    return [`not valid JSON: ${e.message}`];
  }
  if (!isObject(p)) return ['not an object'];
  if (p.format !== 1) problems.push('format must be 1');
  if (typeof p.brand !== 'string' || !NAME.test(p.brand)) problems.push('brand: a-z, 0-9, -');
  if (typeof p.lang !== 'string' || !NAME.test(p.lang)) problems.push('lang: a-z, 0-9, -');
  if (typeof p.version !== 'string' || !VERSION.test(p.version)) problems.push('version: A-Z, a-z, 0-9, . _ -');
  if (typeof p.source !== 'string' || p.source === '') problems.push('source is required');
  if (typeof p.license !== 'string' || p.license === '') problems.push('license is required');
  if (p.notice !== undefined && typeof p.notice !== 'string') problems.push('notice must be text');
  if (!isObject(p.classes)) problems.push('classes must be an object');
  else {
    for (const [id, c] of Object.entries(p.classes)) {
      if (!isObject(c) || typeof c.title !== 'string' || typeof c.meaning !== 'string' || !SEVERITIES.includes(c.severity)) {
        problems.push(`class ${id}: title, meaning and a severity of ${SEVERITIES.join('/')}`);
      }
    }
  }
  if (!Array.isArray(p.codes)) problems.push('codes must be a list');
  else {
    const seen = new Set();
    p.codes.forEach((r, i) => {
      const ok = Array.isArray(r) && r.length === 6 && typeof r[0] === 'string' && (r[1] === null || typeof r[1] === 'number') && [2, 3, 4, 5].every((k) => typeof r[k] === 'string');
      if (!ok) return problems.push(`codes[${i}]: [code, additional code or null, class, title, cause, remedy]`);
      if (isObject(p.classes) && !(r[2] in p.classes)) problems.push(`codes[${i}] (${r[0]}): unknown class ${r[2]}`);
      // the same code can have several entries (variants of a product); an identical entry twice is a mistake
      const key = JSON.stringify(r);
      if (seen.has(key)) problems.push(`codes[${i}]: identical entry twice: ${r[0]} (${r[1]})`);
      seen.add(key);
    });
  }
  const base = basename(file);
  if (typeof p.brand === 'string' && typeof p.lang === 'string' && base !== `${p.brand}.${p.lang}.json`) {
    problems.push(`file name should be ${p.brand}.${p.lang}.json`);
  }
  return problems;
};

const files = process.argv.length > 2 ? process.argv.slice(2) : readdirSync('packs').filter((f) => f.endsWith('.json')).map((f) => join('packs', f));
let failed = false;
for (const f of files) {
  const problems = check(f);
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${f}`);
  problems.slice(0, 20).forEach((m) => console.log(`     ${m}`));
  if (problems.length) failed = true;
}
process.exit(failed ? 1 : 0);
