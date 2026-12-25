// For every word we got wrong in the full-corpus run: does the wordlist hold a
// reading that, stressed by our own rule, gives the corpus accent?
//   choice    — yes: the engine picked the wrong one of its readings
//   no-reading— no reading gives it: wordlist length data or the rule itself
//   oov       — not in the wordlist (Morpheus / ending guess on the page)
//   split     — the tokenizer splits the word, each part too short to accent
// Runs the engine in Node like cli.mjs (no Morpheus, fallback tagger): only
// the candidate SET matters here, not the ranking.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const ROOT = 'F:/projects/latin-macronizer-wasm';
const require = createRequire(path.join(ROOT, 'package.json'));
require('fake-indexeddb/auto');
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
const { Macronizer } = await imp('dist/core/Macronizer.js');
const { applyStress } = await imp('dist/core/Stress.js');

const errors = JSON.parse(fs.readFileSync('F:/temp/lea/review/our-errors.json', 'utf8'));

function idx(s) { // acute positions, ligatures = 2 letters, combining acute -> preceding letter
  const out = []; let i = 0, last = null;
  for (const ch of (s || '').toLowerCase().normalize('NFD')) {
    if (/\p{M}/u.test(ch)) { if (ch === '\u0301' && last !== null) out.push(last); continue; }
    last = i; i += (ch === 'æ' || ch === 'œ') ? 2 : 1;
  }
  return out.join(',');
}
const deaccent = (s) => s.normalize('NFD').replace(/\u0301/g, '').normalize('NFC');

const m = new Macronizer({ useWasm: false, enableCache: false });
m.morpheusAnalyzer = null;
m.wordlistEngine.setMorpheusAnalyzer({ isInitialized: () => true,
  analyzeBatch: (ws) => ws.map((w) => ({ word: w, success: false, analyses: [] })) });
const data = path.join(ROOT, 'dist', 'data');
await m.initialize(() => {});
await m.wordlistEngine.loadFromText(fs.readFileSync(path.join(ROOT, 'public/macrons.txt'), 'utf8'));

const out = [];
for (const e of errors) {
  if (e.cls !== 'real' && e.cls !== 'unknown') { out.push({ ...e, kind: e.cls }); continue; }
  const plain = deaccent(e.gold);
  const res = await m.macronize(plain, { accent: true, macronize: false });
  const words = res.taggedTokens.filter((t) => t.isWord && !t.isenclitic);
  const encl = res.taggedTokens.find((t) => t.isenclitic);
  let kind, cands = [];
  if (words.length > 1) kind = 'split';
  else {
    const t = words[0];
    cands = [...new Set(t.accented || [])];
    if (!cands.length || t.isUnknown) kind = 'oov';
    else {
      const gold = idx(e.gold);
      const ok = cands.some((c) => idx(applyStress(plain, encl ? c + encl.text : c, !!encl)) === gold);
      kind = ok ? 'choice' : 'no-reading';
    }
  }
  out.push({ ...e, kind, cands: cands.slice(0, 6) });
}
fs.writeFileSync('F:/temp/lea/review/our-errors-classified.json', JSON.stringify(out, null, 1));
const tally = {};
for (const o of out) tally[o.kind] = (tally[o.kind] || 0) + o.n;
console.log(JSON.stringify(tally));
