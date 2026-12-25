# Full-prayer token test — macronizer page vs Accenteur (2026-10-11)

**Question.** The SE answer (latin.SE 27176, answer 27340) quoted "97-98% agreement"
from a distinct-word list filtered to our wordlist; a moderator questioned the
gap. What do the tools score on whole prayers, as a user runs them?

**Files.** `prayer-v4.mjs` is here; the records JSONs and Accenteur copies are
not committed. To re-run, re-fetch Accenteur's `static/js/data.js` +
`accenteur_core.js` at `91823fe07b269189e8c0dd87a39caefdc1052c7d` (saved as
`data_pinned.js`/`core_pinned.js`) and at master (`data.js`/`accenteur_core.js`)
into `F:/temp/lea/accenteur/`, the path the script reads (edit it if moved); the
Preface comes from the gregorio corpus (`corpus/missal/prefaces/`).

**Method.** `prayer-v4.mjs` (run from `F:/projects/wiktionary_pron/wiktionary_pron`
so Playwright resolves; `PRAYER_URL` = live or local page, `PRAYER_OUT` = records file).
- Texts: the 13 Ordo Missae gold files (`latin-macronizer-wasm/test/data/accent-corpus`)
  + the Preface "De Christo universorum Rege" (gregorio corpus). Input = the gold
  text with acutes removed. Lines with no acute are rubrics and are skipped
  (same rule as `test:accent`); 3152 gold-line tokens.
- Ours: the real page in Chrome, "Mark long vowels" off, "Stress accents" on;
  spans read per result row, aligned per line (merge-aware).
- Accenteur: `accentify()` run in a Node VM at `91823fe` (README link,
  `data_pinned.js`/`core_pinned.js`) and master (`data.js`/`accenteur_core.js`,
  byte-identical to the live demo). Files in `F:/temp/lea/accenteur/`.
- Scoring per token: accent position must equal gold; bare gold needs bare
  output; unknown = miss. **Strict** also requires the same word (æ≡ae, j≡i).

**Results** (`records.json` = live before fix, `records-local-fix.json` = local after M-031):

| | before (live) | after fix (local) |
|---|---|---|
| ours, strict | 3125/3152 = 99.14% | 3136/3152 = 99.49% |
| ours, raw (position only) | 99.37% | 99.49% |
| wrong-word tokens | 12 | 0 |
| Accenteur 91823fe, first / any | 98.79% / 99.43% | same |
| Accenteur master, first / any | 98.22% / 99.33% | same |
| same output as Accenteur 91823fe | 98.83% | 98.95% |
| both-cover subset (3111): ours / Acc 91823fe | 99.39% / 99.13% | 99.52% / 99.13% |

**Hand-verified:** the 12 wrong-word tokens (Morpheus bare-lemma lines, raw
cruncher output captured from the page); the fix (unit tests on those lines,
e2e on `effuget Adae`); the stale-render and alignment harness bugs (see LESSONS
2026-10-11). **Not verified:** whether each remaining shared miss is a corpus
error vs a quantity error (classified only for the 1140-word set, M-024/M-027).

**Caveats.** Per-token and distinct-word figures have different denominators —
never quote them together. The page expands æ/œ to ae/oe (M-032); strict scoring
treats them as the same word.

**Every miss, live after the fix** (3152 tokens; corpus-wide counts from all 871 files):

Ours — 16 tokens:
- Books contradict their own majority (our form = the majority) — 6: `Filii`
  (vs `Fílii` 116×), `Omnipotens` (vs 101×), `igitur` (vs 14×), `pariter` (vs 22×),
  `perséveret` (vs `persevéret` 2×), `indignátionem` (vs `indignatiónem` 6×).
- Convention — 3: `Angelo`, `Alitur`, `Angelis`. The corpus never writes an acute
  on a capitalized initial (Solesmes Option 2; 2 cases in 871 files); we do, by design.
- Real errors — 7 tokens / 6 words: `effúget→éffuget` (Morpheus gives no vowel
  length), `Parácliti→Paraclíti`, `líberet→libéret`, `agámus→ágamus` ×2,
  `pervénit→pérvenit` (wordlist reading choice), `seípsum→seipsum` (split
  into se+ipsum, Python-identical).

Accenteur 91823fe — 38 tokens: the same 6 book contradictions; 11 unknown
(`Kýrie` ×6, `Concedátque`, `vobismetípsis`, `astántes`, `misercórdiam` — a corpus
typo for misericórdiam, `seípsum`); 21 wrong placements (`totíus→tótius` ×5,
`ubíque→úbique` ×3, `véteris→vetéris` ×2, `mæstis→máestis` ×2 (two syllables, no
accent), `María`/`Maríæ→Mária`/`Máriæ`, `eádem→éadem`, `cónditus→condítus`,
`látere→latére`, `líberet→libéret`, `Parácliti→Paraclíti`, `effúget→éffuget`,
`pervénit→pérvenit`). It follows Option 2, so the 3 capital cases are right for it.

Accenteur master (live demo) — 56: gets `Kýrie`, `astántes`, `mæstis`, `pervénit`
right, but loses `perveníre` ×4, `transíre` ×2, `servíre`, `Eiúsque`,
`cælestiúmque` (unknown) and moves the accent onto the penult of `-ere`
infinitives and similar (`redímere→redimére`, `ágere→agére`, `géneri→genéri`, …).

## Full corpus (2026-10-11): 73,961 tokens, 345 files

`corpus-run.mjs` (live page + Accenteur, resumable) → `corpus-analyze.py` →
`corpus-analysis.txt`. Prose with independent accents only: Ordo, Prefaces,
Solesmes psalms (`psalms/special`), antiphons, responsories, Regula (one copy),
Rogationes. Excluded: hymns (metrical), `psalms/vatican` (accents generated
with Collatinus = Accenteur's own data, circular), Breviarium O.P. (all hymns),
duplicate Regula/Gloria. 0 lines unaligned.

| | correct | capital* | books-inconsistent | unknown | real | unknown+real |
|---|---|---|---|---|---|---|
| ours, page | 99.12% | 264 | 33 | 15 | 335 | 0.47% |
| ours, engine output | 99.14% | 264 | 33 | 0 | 339 | 0.46% |
| Accenteur 91823fe | 99.19% | 0 | 33 | 127 | 441 | 0.77% |
| Accenteur master (live) | 98.52% | 0 | 31 | 255 | 807 | 1.44% |

73,755 tokens after excluding 206 non-words (2026-10-12, the user spotted
`XXXVIII → Xxxviíi`): Roman numerals 72 (Regula chapter numbers etc.), the
versicle/response markers `V.` 107 / `R.` 20, the name placeholder `N.` 7.
`O`, `A`, `E` stay (interjection, prepositions). Before the exclusion:
99.10 / 99.12 / 99.17 / 98.50%. The review's confidence intervals were computed
on the unfiltered set; the shift is ~0.02 pp for every tool.

"books-inconsistent" is per tool: the corpus has 41 places where the book
writes a minority form of the same word (compared within the same initial
case); a tool is counted there only if it wrote the majority form. At those 41:
ours 33 majority / 2 matched the book (`décore`, `ínvenit`) / 6 other
(`Mariam→Máriam`); Accenteur 91823fe 33 / 1 / 7. Two earlier classifier
versions were wrong: lowercasing all votes let the capital convention ('Omnia'
bare) outvote 'ómnia'; lowercase-only voting let 'mária' (seas) outvote the
name 'María'.

\* capitalized word the corpus leaves bare, accented on its first letter — the
corpus applies Solesmes Option 2 with 2 exceptions in 871 files; we deliberately don't.
With Option 2 ours would score 99.48-99.50% (Accenteur unchanged, it follows it).

Per section ours leads in Ordo, Prefaces, antiphons; Accenteur leads in the
Solesmes psalms (99.50 vs 99.15), Regula, responsories — the psalm lead is the
capital convention (124 tokens): on substance, psalms ours-wrong/Acc-right 75,
Acc-wrong/ours-right 94.

Our largest fixable error groups (tokens): capital convention 265 (a decision);
`Ierúsalem→Ierusálem` 56 (exception); compounds the tokenizer splits and so
leaves unaccented — `Verúmtamen`, `semetípsum`, `idípsum`, `seípsum`,
`unusquísque`, `semetípsis` ~36 (engine: stress the rejoined word); `Maríam`
15 (extend the María exception); `Iesse→Iésse` 7 (2 syllables); `Basan→Basa`,
`Hermon→Hermo` 9 (page display drops letters the engine keeps — M-032 family);
`-ere` imperatives read as other forms (`Convértere→Convertére`, …), proper
names (`Míchael`, `Ráphael`, `Andréas`), `érue` (missing from the wordlist).
Scorer note: an œ+acute bug in an earlier analyzer version cost us 18 tokens;
fixed (combining marks attach to the preceding letter).

## Independent review of the full-corpus numbers (2026-10-11)

A cold reviewer (separate agent, own code, `F:/temp/lea/review/`) recomputed
everything from the raw records: all four accuracy figures, the class counts,
agreement 98.63%, Accenteur any-candidate 99.72%, per-section numbers and the
Option-2 counterfactual reproduce exactly (one token differs in class:
`áëris`, a gold diaeresis). Gold token sequence matches the corpus text for
all 73,961 tokens; no alignment shift. Exclusions verified. Corrections to how
the numbers were described above:

- **Raw is a statistical tie, not a lead either way.** Engine - Accenteur
  91823fe = -0.05 pp; 95% bootstrap CI by file [-0.18, +0.13], by word type
  [-0.44, +0.40].
- **About 9% of tokens are repeated lines** (antiphon books overlap, Exsultet
  brevior/longior). De-duplicated: Accenteur 91823fe 99.26% vs ours 99.10%
  (99.43% with Option 2) — a small Accenteur lead raw.
- **"0.48% vs 0.79% real+unknown errors" is Option-2-adjusted for ours only.**
  Counting the capital-initial tokens as errors: ours 0.84% vs Accenteur 0.79%.
- **The Option-2 lead (+0.32 pp) is likely real in direction but not
  established**: CI by file [+0.18, +0.54], by word type [-0.03, +0.75]. It is
  concentrated in a few frequent words (Accenteur: `ubíque` 88, `María` 80,
  `Maríæ` 37 of its 583 misses; ours: `Ierúsalem` 56).
- **"Option 2 without exception" was wrong**: 2 counterexamples in 871 files,
  one scored (`Ángelum`, antiphons/Adventus.txt) — Option 2 is worth +264, not +265.
- **Where ours is clearly ahead**: on the 1,771 tokens where Accenteur has 2+
  candidates, its first choice is right 76.5%, ours 94%. Ours also guesses
  unknown words (619 flagged, 76% right) where Accenteur abstains (142).
  On tokens Accenteur knows: ours engine 99.17% raw (99.53% Option 2),
  Accenteur 99.36%.
- **Development overlap**: the Ordo files are the engine's gold test
  (`test:accent`), and ours leads exactly in Ordo and Prefaces — in-sample.
- Required wording: "accent-position accuracy on a Solesmes/Vatican prose
  subset, with ae/oe respelling ignored".

**Live after deploy** (`records-live-fix.json`, 2026-10-11, merges `831cf70`/`81595ad`):
identical to the local run — strict 3136/3152 = 99.49%, 0 wrong-word tokens,
16 misses, 11 of them shared with Accenteur 91823fe.

## Fixes and re-measure (2026-10-17)

**Question.** Can the 647 misses be fixed? Four general fixes were made in the
engine (`latin-macronizer-wasm` `c828181`, `d39452f` and the follow-up) and the page:
(1) *Accent capitals* option — leave the acute off a capital FIRST LETTER, as
the books do; (2) a proper-name lexicon (`StressNames.ts`, 3,178 Vulgate
names from BrRoman/vulgate, MIT; a bare row = accent on the capital first
vowel; 26 spelled two ways with different accents dropped); (3) split
compounds (verum|tamen, semet|ipsum, huius|modi, unus|quisque) stressed as one
word, the acute handed to whichever half holds it; (4) the page displays the
engine's aligned text (`alignMacronized`) instead of the wordlist candidate,
which keeps the typed letters (Basan, XXXVIII, æ/œ). Also: capital Roman
numerals take no accent; `Maríam` and `unicuíque` join the exceptions.
No per-word overrides for `agámus`, `érue`, … — that would tune on the test set.

**Method.** Same 345 files, same 73,755 tokens, same scorer
(`corpus-analyze.py`, unchanged), run against the local build
(`python -m http.server` on the repo root) twice: *Accent capitals* on (the
page default) and off. `corpus-run.mjs` got one switch (`ACCENT_CAPITALS=0`).
Token-by-token comparison with the pre-fix run: `before-after.py`.

| | correct | capital | inconsistent | real |
|---|---:|---:|---:|---:|
| before (2026-10-12) | 99.12% | 264 | 33 | 335 |
| after, *Accent capitals* **on** (default) | **99.34%** | 263 | 39 | 186 |
| after, *Accent capitals* **off** (books' convention) | **99.69%** | 0 | 39 | 187 |
| Accenteur 91823fe | 99.19% | 0 | 33 | 441 |

- *On* vs before: 150 tokens (39 words) better, 2 worse. *Off* vs before: 421
  tokens better, 3 worse by the scorer's correctness criteria (the committed
  txt files say 413: `before-after.py` originally compared acute position
  alone and credited wrong-word output `Mádia` for gold `Mádian` as correct;
  fixed 2026-12-24, PR #15 review — the raw corpus JSONs are no longer on
  disk, so the txt files were not regenerated). Two are names where the
  Collatinus-made list disagrees with the books (`Mádian`, `Cáipham`); the
  third, `Ángelum`, is one of the books' two capital exceptions, lost to the
  option (`after/before-after-capitals-{on,off}.txt`).
- **A first build scored *on* at 99.07%, below the old 99.12%.** The
  before/after diff showed why: 190 tokens `Israel/Iacob/Ioseph/Iuda → Ísrael/Íacob/…`.
  The name list marks a name with no acute when the accent is on the capital
  first letter, but 123 of its 379 bare rows begin with a consonantal *I*
  (`Iacob`, `Iudas`, `Iesse`: two syllables, no accent) and `Israel` is two
  syllables to the engine (the diphthong *ae*). Fixed in the generator
  (bare I+vowel rows store "no accent") and with a three-syllable guard on
  bare rows; unit-tested.
- The 187 remaining real misses are the reading-choice and wordlist-data
  classes (ISSUES M-037). `after/errors.md` lists every one.
- "inconsistent" 33 → 39 is the scorer's majority vote shifting with the
  larger set of names; both numbers are the books contradicting themselves.

**Hand-verified vs not.** Hand-checked: the compound splits (5 words), the
name examples, the three regressions. Not independent: the name list is
Collatinus-made (as is `psalms/vatican`, excluded for that reason), so its
agreement with the Solesmes prose is evidence, not proof; the earlier review's
caveats (in-sample Ordo, 9% duplicated lines, CI by file) still apply to the
absolute numbers. Wording to use: "accent-position accuracy on a
Solesmes/Vatican prose subset, ae/oe respelling ignored".

Files: `after/corpus-analysis-capitals-{on,off}.txt`, `after/before-after-capitals-{on,off}.txt`,
`after/errors.{md,csv}`, `after/divergences.{md,csv}` (capitals off).

## Would a corpus-mined exceptions list generalize? (2026-10-24)

**Question.** Can more exceptions (word -> accent) be collected from the corpus
to fix the remaining misses? **Method.** `mine-exceptions.py`: leave-one-section-out
over the 7 sections (antiphons, missal/ordo, missal/prefaces, psalms/special,
responsories, Regula, Rogationes) — mine from six, score on the seventh, so a
text duplicated across files stays on one side. Mining rule: the books give the
same accent in >= 90% of the word's train occurrences and we missed it
>= `min_miss` times. An exception also overrides tokens we had right; those
count as losses. Run on the capitals-off run (`corpus-run-v3-off`).

| min misses in train | exceptions per fold | held-out fixed | broken | net |
|---:|---:|---:|---:|---:|
| 1 | 117 | 22 | 3 | **+19 (+0.026 points)** |
| 2 | 24 | 4 | 0 | +4 (+0.005) |
| 3 | 11 | 1 | 0 | +1 (+0.001) |

**Result.** Almost none. The remaining misses are words that occur once or twice
in the whole corpus (the 187 real misses are 142 distinct words), so an
exception mined from other books almost never meets the word again. The same
list scored on its own corpus would look like +100 tokens — the gap is
exactly the overfit the split exists to expose. Not added to the engine.
Full-corpus candidates at min 2: 29 words (not committed).
**What would help instead:** rules for families (e.g. *circum-* + *do*, whose
wordlist length data the books do not follow), or a bigger/different accented
text so the held-out words are not rare; neither is a word list.
