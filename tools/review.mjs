// Compares a suggestion (the list of a new manual) with ALL entries of ALL brands, lets you decide case by case in a
// page (old text next to new text), and applies the decisions. Nothing is copied that exists already.
//
//   node tools/review.mjs <suggestion.json>             open the comparison page (http://127.0.0.1:8765), decisions are saved in cache/
//   node tools/review.mjs <suggestion.json> --report    only print the comparison as text (for a pull request, no page, writes nothing)
//   node tools/review.mjs <suggestion.json> --apply     apply the saved decisions (cases without a decision take the proposal)
//   options: --port <n>
//
// The suggestion is the file that `import-pdf.mjs suggest` writes (format 1): brand, source, changes (op "add": code, add, type,
// devices, group, texts). Instead of devices/group the file can name the group of devices once:
//   "scope": { "id": "condens-8000if", "name": "Condens 8000iF", "products": [..] or "names": ["Condens 8000iF"] }
// What a case is:
//   same code and number exists, same kind of fault  -> the existing entry is used for the new devices too ("same fault")
//   title very different                              -> you decide: same fault, or a different one
//   class differs                                     -> proposal: a separate entry for these devices
//   existing entry misses cause or remedy             -> proposal: fill the gaps from the manual
//   the manual lists a code without number (operating messages) -> all numbered operating messages of that code are used
//   nothing with that code and number                 -> a new entry
import fs from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';

import { ROOT, entryKey, formatBrand, listBrands, loadBrand, loadStore, saveBrand } from './lib.mjs';

const args = process.argv.slice(2);
const portAt = args.indexOf('--port');
const file = args.find((a, i) => !a.startsWith('--') && (portAt < 0 || i !== portAt + 1));
const flag = (n) => args.includes(`--${n}`);
const die = (m) => { console.error(m); process.exit(1); };
if (!file || !fs.existsSync(file)) die('Usage: node tools/review.mjs <suggestion.json> [--report | --apply] [--port n]');

const NAME = /^[a-z0-9-]{1,24}$/;
const sug = JSON.parse(fs.readFileSync(file, 'utf8'));
if (sug.format !== 1 || !NAME.test(sug.brand ?? '') || !Array.isArray(sug.changes)) die('not a suggestion (format 1)');
if (!sug.source || typeof sug.source !== 'string') die('the suggestion needs a source');
if (!listBrands().includes(sug.brand)) die(`no brand ${sug.brand}`);
const DECISIONS = join(ROOT, 'cache', `review-${file.replace(/^.*[\\/]/, '').replace(/\.json$/, '')}.json`);

const view = loadBrand(sug.brand);
const lang = view.brand.default;
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'group';

// ---- the scope (group of devices) the entries are for ----
const scopeSpec = (() => {
  if (sug.scope) {
    if (!sug.scope.name || !(sug.scope.products?.length || sug.scope.names?.length)) die('scope: a name and products or names are needed');
    return { id: sug.scope.id ?? slug(sug.scope.name), name: sug.scope.name, ...(sug.scope.products ? { products: sug.scope.products } : {}), ...(sug.scope.names ? { names: sug.scope.names } : {}) };
  }
  const first = sug.changes.find((c) => c.op === 'add' && c.devices?.length);
  if (!first) return null; // the main list
  const products = [...new Set(sug.changes.filter((c) => c.op === 'add').flatMap((c) => c.devices ?? []))].sort((a, b) => a - b);
  const same = Object.entries(view.brand.scopes ?? {}).find(([, s]) => s.products && s.products.length === products.length && products.every((p) => s.products.includes(p)));
  return same ? { id: same[0], name: same[1].name, existing: true } : { id: slug(first.group ?? `devices-${products[0]}`), name: first.group ?? `Devices ${products.join(', ')}`, products };
})();
const SCOPE_TOKEN = scopeSpec ? `${sug.brand}:${scopeSpec.id}` : sug.brand;
const scopeProducts = scopeSpec?.products ?? view.brand.scopes?.[scopeSpec?.id]?.products ?? [];

// ---- the candidates ----
const cands = [];
const seen = new Map();
for (const c of sug.changes) {
  if (c.op !== 'add') { console.error(`ignored: ${c.op} ${c.code} (use apply-suggestion.mjs for edits and removals)`); continue; }
  const x = c.texts?.[lang];
  if (!x || typeof x.title !== 'string') die(`${c.code}: the text in ${lang} is required`);
  const key0 = `${c.code} ${c.add ?? '–'}`;
  const n = (seen.get(key0) ?? 0) + 1;
  seen.set(key0, n);
  cands.push({ key: n > 1 ? `${key0} #${n}` : key0, code: String(c.code), add: c.add ?? null, cls: c.type, title: x.title, cause: x.cause ?? '', fix: x.fix ?? '', texts: c.texts });
}
if (!cands.length) die('nothing to compare');

// ---- the comparison ----
const norm = (s) => (s ?? '').toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
const tri = (t) => { const x = `  ${norm(t)}  `; const m = new Map(); for (let i = 0; i < x.length - 2; i++) m.set(x.slice(i, i + 3), 1); return m; };
const dice = (p, q) => { const A = tri(p), B = tri(q); let n = 0; for (const k of A.keys()) if (B.has(k)) n++; return (2 * n) / (A.size + B.size || 1); };
// the numbers of the older lists and the letters of newer manuals mean the same
// "alias" of a class in brand.json: the older classes it replaces (V = 0, 2, 4, 6; B = 8, 10, 12)
const aliasOf = (k) => [...brands.values()].flatMap((b) => b.brand.classes[k]?.alias ?? []);
const classOk = (old, neu) => old === neu || aliasOf(neu).includes(old) || aliasOf(old).includes(neu);

const store = loadStore(true);
const old = store.texts[lang]?.codes ?? {};
const brands = new Map(listBrands().map((n) => [n, loadBrand(n)]));
const classTitle = (id) => {
  for (const b of [view, ...brands.values()]) { const t = b.texts[lang]?.classes?.[id]?.title; if (t) return t.replace(/\n/g, ' '); }
  return id;
};
// where an entry is used, as a pair (brand, scope products or null for the main list)
const overlapsDevices = (tok) => {
  const [b, s] = tok.split(':');
  if (s === undefined) return true; // a main list
  const sc = brands.get(b)?.brand.scopes?.[s];
  return Boolean(sc?.products && sc.products.some((p) => scopeProducts.includes(p)));
};
const rowsByKey = new Map();
for (const r of store.rows) rowsByKey.set(`${r[1]}|${r[2]}`, [...(rowsByKey.get(`${r[1]}|${r[2]}`) ?? []), r]);
const isMain = (r) => r[4].some((t) => !t.includes(':'));

const cases = [];
for (const c of cands) {
  const item = { key: c.key, code: c.code, add: c.add, new: { cls: c.cls, clsTitle: classTitle(c.cls), title: c.title, cause: c.cause, fix: c.fix } };
  if (c.add === null) {
    // a code without number (operating messages): the numbered entries of the older lists are the same messages
    const ids = c.cls === 'BC' ? (store.rows.filter((r) => r[1] === c.code && r[3] === 'BC' && isMain(r) && old[r[0]]).map((r) => r[0])) : [];
    Object.assign(item, { kind: 'attach', ids, proposal: 'attach', rows: ids.map((id) => ({ id, add: store.rows.find((r) => r[0] === id)[2], title: old[id].title })) });
    cases.push(item);
    continue;
  }
  const same = (rowsByKey.get(`${c.code}|${c.add}`) ?? []).filter((r) => old[r[0]] && !r[4].includes(SCOPE_TOKEN) && r[4].some(overlapsDevices));
  // already used by this group of devices (the manual was taken in before): nothing to do
  if (!same.length && (rowsByKey.get(`${c.code}|${c.add}`) ?? []).some((r) => old[r[0]] && r[4].includes(SCOPE_TOKEN))) { Object.assign(item, { kind: 'done', proposal: 'skip' }); cases.push(item); continue; }
  const ok = same.filter((r) => classOk(r[3], c.cls));
  const best = (ok.length ? ok : same).map((r) => ({ r, d: dice(old[r[0]].title, c.title) })).sort((x, y) => y.d - x.d)[0];
  if (!best) { Object.assign(item, { kind: 'new', proposal: 'variant' }); cases.push(item); continue; }
  const o = old[best.r[0]];
  item.id = best.r[0];
  item.old = { cls: best.r[3], clsTitle: classTitle(best.r[3]), title: o.title, cause: o.cause, fix: o.fix, applies: best.r[4] };
  item.sim = Number(best.d.toFixed(2));
  const fills = (!o.cause && c.cause) || (!o.fix && c.fix);
  if (!classOk(best.r[3], c.cls)) Object.assign(item, { kind: 'class', proposal: 'variant' });
  else if (best.d < 0.5) Object.assign(item, { kind: 'title', proposal: fills ? 'fill' : 'keep' });
  else if (fills) Object.assign(item, { kind: 'fill', proposal: 'fill' });
  else Object.assign(item, { kind: 'auto', proposal: 'keep' });
  cases.push(item);
}

const count = (k) => cases.filter((x) => x.kind === k).length;
const summary = () => `${cases.length} entries in the suggestion: ${count('auto')} the same fault as an existing entry (only the wording differs), ${count('title') + count('class') + count('fill')} to decide (title very different ${count('title')}, class differs ${count('class')}, existing entry has gaps ${count('fill')}), ${count('attach')} codes without number, ${count('new')} new, ${count('done')} already in the group.`;

if (flag('report')) {
  console.log(`# Comparison: ${file}\n\n${summary()}\n`);
  for (const k of ['title', 'class', 'fill']) {
    const list = cases.filter((x) => x.kind === k);
    if (!list.length) continue;
    console.log(`## ${{ title: 'Title very different', class: 'Class differs', fill: 'Existing entry has gaps' }[k]}\n`);
    for (const it of list) console.log(`- **${it.key}** (${it.id}, class ${it.old.cls} -> ${it.new.cls}): "${it.old.title}" / "${it.new.title}"`);
    console.log();
  }
  const att = cases.filter((x) => x.kind === 'attach');
  if (att.length) console.log(`## Codes without number\n\n${att.map((x) => `- **${x.code}**: ${x.ids.length ? `${x.ids.length} numbered entries (${x.rows.map((r) => r.add).join(', ')})` : 'no numbered entry to use, nothing is added'}`).join('\n')}\n`);
  const nw = cases.filter((x) => x.kind === 'new');
  if (nw.length) console.log(`## New\n\n${nw.map((x) => `- ${x.key}: ${x.new.title}`).join('\n')}\n`);
  process.exit(0);
}

const saved = () => (fs.existsSync(DECISIONS) ? JSON.parse(fs.readFileSync(DECISIONS, 'utf8')) : {});

// ---- apply ----
if (flag('apply')) {
  const dec = saved();
  const used = new Set();
  const stats = { shared: 0, replaced: 0, filled: 0, created: 0, attached: 0 };
  const taken = new Set(store.rows.map((r) => r[0]));
  const nextId = (c) => {
    const key = entryKey(c.code, c.add, taken, `${c.cls}|${c.title}`);
    taken.add(key);
    return key;
  };
  const scopeId = scopeSpec?.id ?? '';
  for (const it of cases) {
    const c = cands.find((x) => x.key === it.key);
    const d = dec[it.key] ?? it.proposal;
    if (it.kind === 'attach') {
      if (d === 'skip') continue;
      for (const id of it.ids) {
        const r = store.rows.find((x) => x[0] === id);
        view.codes.push([r[0], r[1], r[2], r[3], ...(scopeId ? [scopeId] : [])]);
        view.texts[lang].codes[id] = { ...old[id] };
        used.add(r[3]);
        stats.attached++;
      }
      continue;
    }
    if (it.kind === 'done' || d === 'skip') continue;
    if (d === 'variant' || !it.id) {
      const id = nextId(c);
      view.codes.push([id, c.code, c.add, c.cls, ...(scopeId ? [scopeId] : [])]);
      for (const [l, x] of Object.entries(c.texts)) { view.texts[l] ??= { lang: l, classes: {}, codes: {} }; view.texts[l].codes[id] = { title: x.title, cause: x.cause ?? '', fix: x.fix ?? '' }; }
      used.add(c.cls);
      stats.created++;
      continue;
    }
    const r = store.rows.find((x) => x[0] === it.id);
    const t = { ...old[r[0]] };
    if (d === 'new') { Object.assign(t, { title: c.title, cause: c.cause, fix: c.fix }); delete t.machine; stats.replaced++; }
    else if (d === 'fill') {
      if (!t.cause && c.cause) { t.cause = c.cause; stats.filled++; }
      if (!t.fix && c.fix) { t.fix = c.fix; stats.filled++; }
    }
    view.codes.push([r[0], r[1], r[2], r[3], ...(scopeId ? [scopeId] : [])]);
    view.texts[lang].codes[r[0]] = t;
    used.add(r[3]);
    stats.shared++;
  }
  const b = view.brand;
  b.version = new Date().toISOString().slice(0, 10);
  if (scopeSpec && !scopeSpec.existing) b.scopes = { ...(b.scopes ?? {}), [scopeSpec.id]: { name: scopeSpec.name, ...(scopeSpec.products ? { products: scopeSpec.products } : {}), ...(scopeSpec.names ? { names: scopeSpec.names } : {}), source: sug.source } };
  for (const k of used) {
    if (b.classes[k]) continue;
    const from = [...brands.values()].find((x) => x.brand.classes[k]);
    if (!from) die(`the class ${k} is not defined in any list; add it to brand.json first`);
    b.classes[k] = { severity: from.brand.classes[k].severity };
  }
  for (const [l, t] of Object.entries(view.texts)) {
    for (const k of used) {
      if (t.classes[k]) continue;
      const from = [...brands.values()].map((x) => x.texts[l]?.classes?.[k]).find(Boolean);
      if (from) t.classes[k] = from;
    }
  }
  fs.writeFileSync(join(view.dir, 'brand.json'), formatBrand(b), 'utf8');
  saveBrand(sug.brand, view);
  console.log(stats);
  console.log('written. Next: node tools/validate.mjs && node tools/build.mjs, then check with git diff (the README table and the version are yours to update).');
  process.exit(0);
}

// ---- the page ----
const page = () => `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Gegenüberstellung</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:0;background:#f4f5f7;color:#1c2330}
header{position:sticky;top:0;background:#fff;border-bottom:1px solid #d5d9e0;padding:10px 20px;display:flex;gap:16px;align-items:center;z-index:5}
header h1{font-size:16px;margin:0;flex:1}
button{font:inherit;padding:6px 14px;border-radius:6px;border:1px solid #2a5bd7;background:#2a5bd7;color:#fff;cursor:pointer}
button.sec{background:#fff;color:#2a5bd7}
main{max-width:1180px;margin:0 auto;padding:14px 20px 80px}
h2{margin:26px 0 6px;font-size:15px}
p.hint{margin:0 0 10px;color:#4a5568}
.card{background:#fff;border:1px solid #d5d9e0;border-radius:8px;margin:10px 0;overflow:hidden}
.card.open{border-color:#2a5bd7}
.top{display:flex;gap:10px;align-items:center;padding:8px 12px;background:#eef1f6;cursor:pointer}
.tag{font-size:12px;padding:1px 8px;border-radius:10px;background:#dde3ee}
.tag.warn{background:#ffe3b8}.tag.bad{background:#ffc9c9}
.cols{display:grid;grid-template-columns:1fr 1fr}
.col{padding:10px 12px;border-top:1px solid #e3e6ec}
.col+.col{border-left:1px solid #e3e6ec}
.col h4{margin:0 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#5b6577}
.f{margin:0 0 8px}.f small{display:block;color:#7a8499}.f div{white-space:pre-wrap}
ins{background:#c9f0d2;text-decoration:none}del{background:#ffd0d0}
.choice{padding:8px 12px;border-top:1px solid #e3e6ec;display:flex;flex-wrap:wrap;gap:6px 18px;background:#fafbfc}
.choice label{display:flex;gap:6px;align-items:center;cursor:pointer}
.choice label.dis{opacity:.4;cursor:not-allowed}
.body{display:none}.card.open .body{display:block}
#msg{color:#1b7a3a}
</style></head><body>
<header><h1>${JSON.stringify(file).slice(1, -1)} – Gegenüberstellung</h1><span id="msg"></span><button class="sec" onclick="allProposal()">Alle auf den Vorschlag</button><button onclick="save()">Speichern</button></header>
<main id="m"></main>
<script>
const review=${JSON.stringify(cases)};
const saved=${JSON.stringify(saved())};
const dec={};
const LABEL={keep:'Derselbe Fehler: Text aus dem Bestand lassen',fill:'Derselbe Fehler: Bestandstext lassen, leere Felder aus dem Handbuch ergänzen',new:'Derselbe Fehler: Text aus dem Handbuch nehmen (ersetzt den Bestandstext)',variant:'Nicht derselbe Fehler: eigener Eintrag für diese Geräte'};
const esc=s=>String(s??'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
function diff(a,b){const A=(a||'').split(/(\\s+)/),B=(b||'').split(/(\\s+)/);const n=A.length,m=B.length;const L=Array.from({length:n+1},()=>new Uint16Array(m+1));
for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)L[i][j]=A[i]===B[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
let i=0,j=0,ho='',hn='';while(i<n&&j<m){if(A[i]===B[j]){ho+=esc(A[i]);hn+=esc(B[j]);i++;j++}else if(L[i+1][j]>=L[i][j+1]){ho+='<del>'+esc(A[i])+'</del>';i++}else{hn+='<ins>'+esc(B[j])+'</ins>';j++}}
while(i<n){ho+='<del>'+esc(A[i++])+'</del>'}while(j<m){hn+='<ins>'+esc(B[j++])+'</ins>'}return[ho,hn]}
function field(name,o,n,side){if(side==='old'&&o===undefined)return'';const[ho,hn]=(o===undefined)?[null,esc(n)]:diff(o,n);const t=side==='old'?ho:hn;return'<div class="f"><small>'+name+'</small><div>'+(t||'<i style="color:#999">(leer)</i>')+'</div></div>'}
function card(it,i){
 if(it.kind==='attach'){const cur=dec[it.key];return '<div class="card'+(it.ids.length?' open':'')+'"><div class="top" onclick="this.parentNode.classList.toggle(\'open\')"><b>'+esc(it.key)+'</b><span class="tag">Code ohne Nummer</span><span style="color:#6b7488">'+(it.ids.length?it.rows.length+' nummerierte Einträge im Bestand':'kein nummerierter Eintrag vorhanden, es wird nichts angelegt')+'</span></div><div class="body"><div class="col"><h4>Neu: '+esc(it.new.title)+'</h4>'+it.rows.map(r=>'<div class="f"><small>'+esc(it.code)+' / '+esc(r.add)+'</small><div>'+esc(r.title)+'</div></div>').join('')+'</div>'+(it.ids.length?'<div class="choice"><b style="flex-basis:100%">Sind das dieselben Meldungen?</b><label><input type="radio" name="a'+i+'" '+(cur==='attach'?'checked':'')+' onchange="dec['+JSON.stringify(it.key).replace(/"/g,'&quot;')+']=\'attach\'"> Ja: diese Einträge gelten auch für die neuen Geräte <small>(Vorschlag)</small></label><label><input type="radio" name="a'+i+'" '+(cur==='skip'?'checked':'')+' onchange="dec['+JSON.stringify(it.key).replace(/"/g,'&quot;')+']=\'skip\'"> Nein: nichts übernehmen</label></div>':'')+'</div></div>'}
 const has=!!it.old;const kind={title:['Titel weicht stark ab','warn'],class:['Klasse weicht ab','bad'],fill:['Alter Eintrag hat leere Felder','warn'],auto:['automatisch zugeordnet',''],new:['kein Vorgänger – neuer Eintrag','']}[it.kind];const cur=dec[it.key];
 const opts=['keep','fill','new','variant'].filter(o=>has?true:o==='variant').map(o=>{const dis=(o==='fill'&&!(it.old&&((!it.old.cause&&it.new.cause)||(!it.old.fix&&it.new.fix))));
  return '<label class="'+(dis?'dis':'')+'"><input type="radio" name="r'+i+'" value="'+o+'" '+(cur===o?'checked':'')+(dis?' disabled':'')+' onchange="dec['+JSON.stringify(it.key).replace(/"/g,'&quot;')+']=\\''+o+'\\'">'+LABEL[o]+(o===it.proposal?' <small>(Vorschlag)</small>':'')+'</label>'}).join('');
 return '<div class="card'+(kind[1]?' open':'')+'"><div class="top" onclick="this.parentNode.classList.toggle(\\'open\\')"><b>'+esc(it.key)+'</b><span class="tag '+kind[1]+'">'+kind[0]+'</span><span style="color:#6b7488">'+(has?'Klasse alt '+esc(it.old.cls)+' / neu '+esc(it.new.cls)+' · Ähnlichkeit der Titel '+Math.round(it.sim*100)+' %':'Klasse '+esc(it.new.cls))+'</span></div>'
 +'<div class="body"><div class="cols"><div class="col">'+(has?'<h4>Bestand ('+esc(it.id)+') – '+esc(it.old.clsTitle)+'</h4>'+field('Titel',it.old.title,it.new.title,'old')+field('Ursache',it.old.cause,it.new.cause,'old')+field('Abhilfe',it.old.fix,it.new.fix,'old'):'<h4>Bestand</h4><i>noch kein Eintrag mit diesem Code und dieser Nummer</i>')+'</div>'
 +'<div class="col"><h4>Neu – '+esc(it.new.clsTitle)+'</h4>'+field('Titel',it.old?.title,it.new.title,'new')+field('Ursache',it.old?.cause,it.new.cause,'new')+field('Abhilfe',it.old?.fix,it.new.fix,'new')+'</div></div>'
 +'<div class="choice"><b style="flex-basis:100%">'+(has?'Ist das derselbe Fehler wie im Bestand?':'Neuer Eintrag')+'</b>'+opts+'</div></div></div>'}
function render(){const groups=[['Bitte entscheiden',['title','class','fill'],'Hier unterscheiden sich Bestand und neue Liste. Mein Vorschlag steht schon drin. Bei „Derselbe Fehler“ gibt es keinen zweiten Eintrag: der vorhandene gilt dann auch für die neuen Geräte.'],['Automatisch zugeordnet',['auto'],'Gleiche Fehlerart, nur die Wortwahl unterscheidet sich. Aufklappen und ändern geht.'],['Codes ohne Nummer',['attach'],'Die Liste nennt nur den Code. Die nummerierten Einträge des Bestands gelten auch für die neuen Geräte.'],['Neu',['new'],'Dazu gibt es noch nichts, sie werden als neue Einträge angelegt.']];
 let h='',i=0;for(const[t,kinds,hint]of groups){const list=review.filter(x=>kinds.includes(x.kind));if(!list.length)continue;h+='<h2>'+t+' ('+list.length+')</h2><p class="hint">'+hint+'</p>';for(const it of list){dec[it.key]??=saved[it.key]??it.proposal;h+=card(it,i++)}}document.getElementById('m').innerHTML=h}
function allProposal(){for(const it of review)dec[it.key]=it.proposal;render()}
async function save(){const r=await fetch('/save',{method:'POST',body:JSON.stringify(dec)});document.getElementById('msg').textContent=r.ok?'Gespeichert ✓':'Fehler beim Speichern'}
render();
</script></body></html>`;

const port = Number(args[args.indexOf('--port') + 1]) || 8765;
http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/save') {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      try {
        const o = JSON.parse(body);
        if (typeof o !== 'object' || o === null || !Object.values(o).every((v) => ['keep', 'fill', 'new', 'variant', 'attach', 'skip'].includes(v))) throw new Error('bad');
        fs.mkdirSync(join(ROOT, 'cache'), { recursive: true });
        fs.writeFileSync(DECISIONS, JSON.stringify(o, null, 1));
        res.writeHead(200); res.end('ok');
      } catch { res.writeHead(400); res.end('bad'); }
    });
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page());
}).listen(port, '127.0.0.1', () => {
  console.log(summary());
  console.log(`Comparison page: http://127.0.0.1:${port}   (stop with Ctrl+C; decisions go to ${DECISIONS})`);
  console.log(`Then: node tools/review.mjs ${file} --apply`);
});
