// Reads the body of a "Suggestion: ..." issue (the editor puts the data into a ```json block) and writes a comment that
// compares the suggestion with the existing entries of all brands (the same comparison as `review.mjs --report`).
// The body is only parsed as data; nothing from it is run. Used by .github/workflows/compare-suggestions.yml.
//   node tools/issue-compare.mjs <file with the issue body>
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ROOT } from './lib.mjs';

const body = readFileSync(process.argv[2] ?? '', 'utf8');
// no mentions or links to other issues from text of others
const safe = (t) => t.replace(/@(?=[A-Za-z0-9])/g, '@\u200b').replace(/(^|\s)#(?=\d)/g, '$1#\u200b');
const head = '### Comparison with the existing entries\n\nAutomatic, for the maintainers. Nothing was changed.\n\n';
const say = (t) => { console.log(`${head}${t}`); process.exit(0); };

const m = /```json\s*([\s\S]*?)```/.exec(body);
if (!m) say('No data block found in this issue, so there is nothing to compare.');
if (m[1].length > 400000) say('The data block is too large to compare automatically.');
let data;
try { data = JSON.parse(m[1]); } catch { say('The data block is not valid JSON.'); }
if (data?.format !== 1 || typeof data.brand !== 'string' || !Array.isArray(data.changes)) say('The data block is not a suggestion of the editor (format 1).');

const ops = {};
for (const c of data.changes) ops[c.op] = (ops[c.op] ?? 0) + 1;
const file = join(mkdtempSync(join(tmpdir(), 'sug-')), 'suggestion.json');
writeFileSync(file, JSON.stringify(data));
const r = spawnSync(process.execPath, [join(ROOT, 'tools', 'review.mjs'), file, '--report'], { encoding: 'utf8', timeout: 60000, cwd: ROOT });
const counts = Object.entries(ops).map(([k, v]) => `${v} ${k}`).join(', ');
if (r.status !== 0) say(`Brand **${safe(data.brand)}**: ${counts}.\n\nThe comparison could not be made: ${safe((r.stderr || r.stdout || 'unknown error').trim().split('\n').slice(0, 5).join(' '))}`);
const out = r.stdout.replace(/^# Comparison:[^\n]*\n\n/, '').trim();
const text = `Brand **${safe(data.brand)}**: ${counts}.\n\n${safe(out)}\n\nThe maintainer decides each case with \`node tools/review.mjs\` (it shows old and new text side by side).`;
console.log(`${head}${text.length > 60000 ? `${text.slice(0, 60000)}\n\n(cut)` : text}`);
