# Lessons

Date-stamped, append-only notes of non-obvious gotchas that cost real debugging
time. The one-line versions live in `CLAUDE.md` (loaded every session); this
file keeps the detail.

## 2026-12-29 — TTS farm: 1010 is UA-signature BIC (not rate), retries need backoff+jitter+cooldown, edits land in the wrong worktree three times

- **Cloudflare error 1010 on `*.workers.dev` is Browser Integrity Check keying on the User-Agent signature — it is NOT rate limiting** (that's 1015), fires *before* worker code runs (invisible in Worker logs, unfixable from inside the worker), and cannot be disabled on `workers.dev` hostnames at all. A/B measured: urllib default UA → instant 403/1010, one request at a time; browser UA → 200, even 4-way concurrent. My first diagnosis ("burst ban that recovers after a quiet gap") was confounded — the "recovery" probe had switched to curl (browser UA). The real fix for 1010 is a descriptive client UA or custom domains + a BIC-skip rule; neither is needed for real browsers, which pass BIC by definition. ✅ enforced by `e2e/tts-browser.spec.js` (browser path) — the 1010 class itself has no in-browser test (non-browser clients only).
- **The browser timeouts were a different failure (worker→Microsoft leg), amplified by the client:** the rotation loop retried 7× with zero delay, re-hammering a struggling farm, and `#getBestWorker()` ignored `lastUsed` (random+1). Fixed in PR #17: exponential backoff with full jitter + `Retry-After`, 60s per-worker cooldown after 403 with Vercel promoted next, 3-attempt budget (~30s worst case, was ~2min), true LRU picker. ✅ enforced by `scripts/tests/unit/tts_speak.test.js` (backoff/Retry-After/promotion tests) + `e2e/tts-browser.spec.js` (real click → `playing` event).
- **Counting `play()` calls proves nothing:** a rejected autoplay still increments the counter (CodeRabbit probe). Listen for the element's own `playing` event and fail on `error` instead. Also: don't assert an empty failure console in a backoff e2e — recovered failures are by design; assert playback + per-click request bodies instead (Pullfrog).
- **Worker constants were NOT stale:** live workers synthesized fine (200, valid MP3) on `speech.platform.bing.com` + `2-143.0.3650.75`, matching upstream master — the feared "sync to 7.4.3" would have changed nothing. The one real delta: the CF worker lacked the random MUID `Cookie` upstream sends every handshake (present in the Node/Vercel copy); added + handshake test in `edge-tts-vercel` (`tests 14/14`), deployed to all six workers, probe 7/7. Whether CF forwards arbitrary headers on the fetch-upgrade hop remains **unverified** — the deployed code sends them; Microsoft accepts the result today.
- **Same wrong-worktree edit bug, third recurrence this session:** edits reported success but landed in `wiktionary_pron_tr` while tests ran in `tts_pr` (and vice versa). `git status` showing clean after an edit is the tell — always `git diff --stat` in the worktree you think you edited before trusting a green test that ran elsewhere. Class-probe sweep pending in NEXT.md (grep all worktrees for the pattern).

## 2026-10-06 — Help-page links; Pullfrog on free Cline models

- **Help pages contained invented reference links**, not just dead ones:
  `Template:IPA/Irish` and `Module:pl-pron` never existed, and the "Polish
  Pronouncing Dictionary (Rhapsody)" site has no trace on the web. Run
  `node scripts/tests/check_help_links.mjs` after any help edit; the one standing
  false positive is internationalphoneticassociation.org (429 captcha to bots).
  Polish's upstream is now `Module:zlw-lch-IPA` (`{{pl-pr}}` invokes it).
- **Pullfrog (`.github/workflows/pullfrog.yml`) cannot run on free Cline models
  as of 2026-10-06.** Probed with a real account: the current free models
  (`cline-free/mimo-v2.6-flash`, `…/muse-spark-1.3-contributor`) return 403 "only
  available via Cline product surfaces" to a plain OpenAI-style request — they
  answer only with the VS Code extension headers that `notebooks/test_cline.py`
  sends — and `stealth/space-bunny-alpha` (which reviewed YTSubExtract until
  2026-10-05) left the free list and now returns 402 insufficient credits. A
  Pullfrog failure is diagnosed from the run log (`gh run view <id> --log`), not
  from the workflow file. Don't claim a provider can't work before probing it:
  the free model *had* worked days earlier.

## 2026-10-05 — Help pages: engine-verified rewrite of all 17 language pages

- **Help-page IPA drifts from the engine silently.** The old pages (Polish, Spanish,
  Latin, Irish, Armenian, German) were written in a notation the tool does not
  emit (Polish without syllable dots and with ʲ before i; Spanish `po.ˈe.ma` vs the
  engine's `poˈe.ma`), and German's known-issues table had 8 of 10 rows whose
  "System Output" no longer matched the engine (one, Animation, was already
  fixed). Any page edit must re-run `scripts/tests/verify_help_page.mjs` (word +
  IPA pairs) AND `scripts/tests/verify_issue_tables.mjs` (table rows). Generate
  examples with `scripts/tests/ipa_cli.mjs`, never from memory.
- **The checkers have known blind spots — verify the instrument before quoting a
  count.** `verify_help_page.mjs` mis-pairs: English labels before symbol spans
  ("as /p/"), comma lists ("ласка, ліс | /ɫaska/, /lʲis/"), letters split by
  inline emphasis (`<strong>b</strong>ok`; now stripped), precomposed vs
  combining accents (now NFC), `word → /ipa/` arrows (now supported). Latin-script
  pages always keep English-label noise; triage by reading the word column.
  `verify_issue_tables.mjs` flags letter-mapping rows (b | /p/) — ignore those.
- **A "sync to engine" must not override correct pages.** Closest-variant sync
  across multiple styles picked the wrong form for Latin (phonemic where the table
  illustrated phonetic tense/lax) and mangled hyphenated syllable examples. Sync
  only notation-level differences, exclude hyphenated teaching forms, and read
  every substantive diff by hand — several turned out to be page errors
  (inmigración, cantan, correr stress/trill) and some engine errors (Polish
  past-tense -śmy stress), which belong in Known Issues instead.
- **App-layer filters defeat module features.** `sanitize()` stripped the
  Armenian stress mark ՛ (U+055B) that hy-pron reads; the ru/uk handlers stressed
  every vowel of already-stressed input (double stress); the Russian
  single-vowel regex lacked lowercase ы. ✅ fixed in `scripts/utils.js`, enforced
  by `scripts/tests/unit/sanitize.test.js` and golden.json. pt-pron failed on
  Brazilian -io (rio, tio) and Portuguese -le because wasmoon's Lua 5.4 has no
  global `unpack`; ✅ fixed with `local unpack = unpack or table.unpack`
  (hy/grc define their own local unpack; it-pron uses table.unpack).
- **`golden/generate.js` silently drops Irish** (not in its PLAN) — regenerating
  golden.json deleted the hand-added Irish block. ✅ fixed: Irish added to PLAN;
  regeneration verified to change nothing but the added Czech block.
- **"Czech doesn't run under Node" was a test-shim bug, not a Czech problem.**
  `cs-pron_wasm.lua` began with a UTF-8 BOM; Lua's `load()` rejects it, and the
  shim's `load(resp)()` turned the compile error into "attempt to call a nil
  value". The browser never saw it because `fetch().text()` strips a leading BOM.
  ✅ fixed: BOM removed from the file, and `scripts/tests/init.js` now decodes
  like the browser (strips U+FEFF). Czech is in golden.json (7 words) and its
  help page was machine-verified for the first time — which immediately found
  page errors (vzorek, trh, podzim). Lesson: never accept "X can't be tested" —
  get the actual error (`load()` returns nil + message) before excluding anything.
- **Playwright's bundled browser may be missing on this machine** ("Executable
  doesn't exist … chrome-headless-shell"). Run `npx playwright test -c playwright.chrome.config.js` (system Chrome) rather than downloading browsers.
- **Help-page prose standard (user ruling):** reference-grammar register; no
  "overview"/snippet-bait sections (removed by request); "Using the Tool:
  Practical Notes" (`id="faq"`) and "Related Pronunciation Guides"
  (`id="related"`) on every language page; agents ignored a heading retitle once
  — grep the headings after delegated edits.

## 2026-09-21 — M-023m scansion blocker triage (gold mark ≠ lexical quantity)

- **A blocker `FIX:` candidate is a hypothesis, not a bug.** The scan-based
  blocker brute-forces ANY `_`/`^` change that makes a failing line scan — so
  metrical licenses (iambic short tŭ, anceps-lengthened ǐnepte/ǐnusta,
  ictus-lengthened ǎbice/pĕnetrales) and editor quirks (negenborn's
  archaizing tŏtĭŭs diaeresis, all-breve `esses`) surface as FIXes. The triage
  test is LEXICAL: does the correction match the dictionary/morphological
  quantity in EVERY context, or only this verse? If only here → reject.
- **Verify every candidate fix against the L&S HEADWORD (quantity marks),
  not against morphology guesses.** First-pass triage applied 5 fixes on
  grammatical reasoning (Enmann's law, 3rd-decl -ō, reduplication short ĭ);
  dictionary check then REVERTED 3 of them and APPLIED one it first dropped:
  L&S prints rĪdĕo (long ī, so `ridete` short-i was wrong — and a
  hendecasyllable's first syllable is FIXED-long, not anceps), vĒsānus (long
  ē, `vesaniente` wrong), rĕnīdĒo 2nd-conj (long dē, `renidere` wrong). But
  the L&S headword vŏrāgo actually CONFIRMS the gold's short final ŏ (wordlist
  `vo^ra_go_` marks it long) → `vorago` was a genuine bug that a first-pass
  misreading had dropped, and got RE-APPLIED. `hoc` stayed because it fixes
  the homograph SELECTION (nom hŏc vs abl hōc), contradicting no dictionary
  quantity. Net 2 applied. Perseus L&S page titles carry the headword marks
  (`…entry=vorago` → "vŏrāgo") — cheap authoritative check. Two traps: L&S
  macrons are authoritative but WIKTIONARY's are orthographic (treat with
  care); and re-read the wordlist accent string before concluding a fix is
  redundant (`_`=long, `^`=short — `vo^ra_go_` is vŏrāGŌ, so it did NOT
  already carry the short ŏ).
- **A gold word at line-end or line-initial anceps is the least reliable
  evidence of quantity** — first-position and last-position marks are exactly
  where the meter is free.
- **Verify the blocker's METER BIN before trusting a single count from it.**
  `catullus-blocker.mjs` keys each poem off its directory in
  `gold/catullus/<meter>/`, but 7 of the 13 files in `iambic/` are actually
  hendecasyllables (VIII, XVII, XXII, XXV, XXXI, XXXVII, XXXIX) — scanning an
  11-syllable hendecasyllable with iambic 6/4-foot templates never completes,
  so every "iambic poem" blocker was meter noise, not wordlist bugs. A/B probe
  `test/catullus-meter-ab.mjs` shows those poems scan 0-fail as hendecasyllable
  but 13–26-fail as iambic.
- **Accent-notation gotchas:** `^` = SHORT (breve), `_` = long, `_^` = an
  ambiguous pair. A candidate whose markers sit on a CONSONANT (e.g.
  `vo_ra_go` after the proposed `vora_go^`) silently changes nothing — always
  verify the fix actually produces the gold pattern before believing the
  blocker said "FIX". Similarly `ri_de_te` "fixes" nothing over the wordlist's
  own form — the marker has to MOVE to the right vowel (`ri^de_te`).
- **Corpus scansion harness OOMs end-to-end on this machine** (even the
  per-file-macronizer regen + 6-8GB heap; ~13 large Aeneid books is the wall).
  Functional gate for Catullus-scale changes = `test/catullus-blocker.mjs`
  re-run (blocker line count drops, fixed words vanish from BLOCKER lines).
  Monotonicity argument makes regression safe: overrides only ADD candidates
  and the Viterbi takes the min.

## 2026-08-07 — M-005 dictionary-gloss pipeline

- **`fetchAsset(path)` always appends `.gz`.** Calling `fetchAsset('macronizer/glosses')`
  fetches `macronizer/glosses.gz` (nonexistent) then falls back to a plain
  fetch of `macronizer/glosses` (also nonexistent). The file is
  `glosses.tsv.gz`, so the argument must be the **`.tsv` base name**:
  `fetchAsset('macronizer/glosses.tsv')`. Caught only by the e2e test showing
  all-glosses-as-`—`. (`macronizer.html` gloss loader.)
- **The popup gloss lookup must be EXACT-KEY-FIRST.** Stripping the homograph
  number before lookup makes `populus2`→"the people" (should be "poplar"),
  silently defeating the whole feature. Exact key (`populus2`) first, bare key
  only as fallback. (`glossFor` in `macronizer.html`.)
- **Case-collision: wordlist "Alius" = the pronoun "other", capitalized.**
  It collides with L&S's proper-noun `Alius1` ("native of Elis"), so `resolve`
  returned "a native of Elis" for *aliam/alii*. Guard: when a capitalized
  wordlist lemma's L&S homograph-1 is itself a capitalized proper noun AND a
  numbered sibling exists, resolve the sibling. (`numberedSibling` in
  `build_glosses.cjs`.)
- **Quantifier/interrogative openers need word-boundary, not `\s`.** "All,
  every" is `all\b` — `all\s` fails because the comma intervenes. STRONG_OPEN
  uses `\b` for `all/every/each/another/who/which/what/...`.
- **Usage notes score as definitions unless penalized.** "The rel. freq. agrees
  with the foll. word" and "the neutr. plur. omnia is often closely connected"
  open with "the" (+3). Penalize grammar-abbrev density (neutr/plur/rel/foll/
  subst/interrog...) by −4, and a bare author name glued to a clause end by −4.
- **Era preference on the RAW clause, not the cleaned one.** `cleanOne` strips
  "(late Lat.)", so the era check must run on the pre-clean clause: `(class)` +1,
  `(late|post-Aug|ante-class|arch)` −1. This is why `incolo`→"to cultivate"
  (late Lat.) was beating "to inhabit" (class.).
- **Primary-first needs both a strong-score pass and a terse pass.** A deep
  translated example ("a te, qui nobis omnia summa tribuis") can out-score the
  primary "All, every" on verb-bonus. Fix: among the first 3 flattened senses,
  prefer a short (≤80 chars) clean gloss scoring ≥3; else fall back to the full
  argmax. Raising the terse threshold from ≥2 to ≥3 fixed `venio` regressing to
  a 37-char example.
- **"Engl. else], another, other" — definitions follow a closing bracket.** The
  clause-splitter needs a bracket-close split (`]\s*,?\s+(?=a|an|the|one|who|
  which|what|to|another|other)`) to reach `alius2`'s real gloss, buried after
  the etymology bracket.
- **`.replace()` without `/g` only replaces the FIRST match.** The probe/harness
  strip of `const (fs|path|zlib|engine) = require(...)` lines silently left
  later ones, causing "Identifier already declared" — until `/gm` was added.

## 2026-08-08 — M-005 gate-then-rank restructure + Aeneid stress test

- **The "99.1% usable" holdout could not see `terra`→"the sea".** It measured
  *fragment-ness* (well-formed English) on an unstratified 120-row sample; "the
  sea" is perfect English. The Aeneid 1.1–11 stress test (a different register
  than Caesar prose) found 11 wrong common-word glosses. Lesson: audit
  correctness (does the gloss MEAN the lemma?) not well-formedness, and sample
  by frequency — the top-1000 words are what users actually hover.
- **Whack-a-mole ⇒ decouple detection from selection.** Fusing "is this a
  usable gloss?" and "which is primary?" into one score + surface tiebreaks
  (comma-count, shorter, runTokens) traded one failure class for another ~30
  times this session. The fix: hard per-clause REJECTION gates (fragments,
  citations, usage-notes, pure-Latin) that remove candidates before ranking,
  then rank by score → latinCount → sense-order → runTokens → shorter.
  Rejection is monotone (only removes candidates); position is fixed. The
  golden suite (`utils/gloss_golden.json`, 75 rows) is the anti-whack-a-mole:
  grow it per-fix, same commit.
- **`latToks` lowercased proper nouns before the capitalization check.**
  `Senones`/`Euryalus`/`Venus` became `senones`/`euryalus`/`venus`, matched
  Latin inflections (-es/-us), and tripped the pure-Latin reject — nulling
  ~171 proper-noun glosses. This directly contradicted `latinCount` (which
  skips capitalized words). Fix: check capitalization BEFORE lowercasing.
  Cost a whole council round to diagnose.
- **The Latin-tail truncation cut gloss SYNONYMS, not just examples.** The
  strip fired on any Latin-looking word followed by more text, so "Easily
  broken, or crumbled to pieces, friable" → "Easily broken, or crumbled to"
  and "One who flees or runs away" → "One who". Fix: only truncate when a
  LATIN word (not more English gloss) follows the Latin-looking one.
- **"perh." is a frequency hedge, NOT a late/rare marker.** The era penalty
  `(late|post-Aug|ante-class|arch|very rare|perh.)` −3 demoted the classical
  primary of `dignitas` — "(so, rarely, and perh. only in Cic.)" — below a
  marginal clause. Remove `perh.` from the era regex.
- **The gloss build was 17× redundant.** 673k `(lemma|tag)` rows over ~40k
  unique lemmas, and `resolve()` is pure per lemma. Memoize by the EXACT lemma
  string (case-sensitive — the collision guard keys `Gallia` ≠ `gallia`):
  841s → 50s, byte-identical artifact. WORDS `parseWord` is cheap (0.6ms); the
  L&S resolve was the cost.
- **The gloss "top-1000 common words" was ranked by WORDFORM COUNT — the wrong
  proxy.** 2026-08-08: a hand-curated 79-word top-frequency check exposed the
  function-word/closed-class stratum as ~40% WRONG (`autem`→"the parent of all
  evil", `et`→"used for et ... et", `sum`→"to pass, elapse"), while every prior
  audit claimed "99.1% usable." Root cause of the blind spot: wordform count is
  ANTI-correlated with text frequency — `et`/`in`/`cum` carry 1–6 wordforms and
  rank ~30k of 40k lemmas, so "top-1000 most-attested" samples were all content
  words. Measure by corpus frequency (exposure), not morphological richness. The
  fix added `utils/gloss_census.cjs` (241 frequency-stratified rows, wired into
  `npm test` + CI) so this stratum can never hide again.
- **L&S numbers the RARE homograph as `-1` for many common words.** `caelum1`=
  chisel (sky is caelum2), `lego1`=bequeath (read is lego2), `dico1`=dedicate
  (say is dico2), `frons1`=leaf (brow is frons2). The extractor's base1 fallback
  therefore picks the wrong word. This generalizes the `appello` problem: the
  closed class + homograph-inverted words are INHERENTLY a curated-table problem
  — no scoring rule deduces "and"/"but"/"to be"/"sky" from data that never says
  it. Fix: `utils/core_gloss.json` (262 hand-curated entries) applied pre-resolve.
- **"Curate vs rule" line for gloss fixes:** fixable-by-rule = the gloss EXISTS in
  L&S and only loses on score/floor/steering (cum, in, autem, mons — EN_WORDS gap
  or steering); must-curate = the gloss does NOT exist in L&S (et, sed, sum, deus,
  mare — usage-notes/etymology only). Whitaker's WORDS first-result (frequency-
  ordered) is a pre-curated fallback that covers most of the closed class; a small
  core table covers where WORDS itself is imperfect (enim→"for", cis→"this side").
- **The `class.` era bonus (+1) and enCount suffix expansion look safe but are
  NOT — they regressed golden content words.** `curro` ("to move quickly, to
  hasten" beat "To run" after `-ly` counted as English) and `impedio` (era=0
  removed the tie that let the earlier "To entangle, embarrass (class.)" win).
  The golden suite caught both in seconds. Lesson: gate-then-rank's scoring
  function is tightly tuned; don't touch it to fix a stratum a curated table
  handles more safely.
- **The 2026-08-08 M-005 fix is precedent that a bounded curated override IS
  principled, not whack-a-mole:** the closed class is finite (~262 entries covers
  it), it's exactly where curated knowledge is irreplaceable, and it's the same
  decision already made for `appello`. Every core entry gets a golden row in the
  same commit (monotone rule).
- **A script inside `utils/` that `require`s a data file must use a path relative
  to the script, not the repo root — and a node -e heredoc with apostrophes breaks
  silently.** 2026-08-08: `_add_weather.cjs` (in `utils/`) did `require("./utils/
  core_gloss.json")` (wrong, module-relative) but `fs.writeFileSync("core_gloss.json")`
  (cwd-relative) — the fixes landed in a stray REPO-ROOT `core_gloss.json`, the
  real `utils/core_gloss.json` never changed, and a later script overwrote the
  stray. Cost an entire curation round before a count-mismatch exposed it. Fix:
  absolute paths in throwaway scripts, and ALWAYS verify a fix reached the artifact
  (rebuild + grep the lemma), not just that core_gloss.json changed.
- **The golden suite's `evalExpect` normalized `got` (stripped trailing punctuation)
  but compared against the RAW `contains` string.** Proper-noun glosses ending
  "B.C." always failed: norm("...b.c.")→"b.c" vs raw "b.c.". Fix: norm BOTH sides.
  This is why "contains" and "startsWith" must go through the same normalization.
- **Curation at scale is bounded and monotone.** 14 rounds (2026-08-08) grew
  core_gloss 262 → 1587 entries and the golden suite 75 → 1651 rows, all green,
  artifact size FIXED at ~464 KB (curated entries replace verbose L&S narratives).
  The class is finite — each semantic area (function words, homographs, verbs,
  nouns, adjectives, proper nouns, buildings, body parts, weather, abstract,
  legal, military) adds a bounded batch; the golden+census gates lock every fix.
  This is the "principled not whack-a-mole" precedent, scaled.
- **L&S `main_notes` cross-refs leak the base verb's INFINITIVE onto ADJ/ADV lemmas.**
  Cold audit (2026-08-08): L&S stores adverbs/participles as main_notes pointing
  at the base verb ("amanter, adv., v. amo", "potens, v. possum", "mortuus, v.
  morior"); resolve()'s cross-ref recursion then returns the verb gloss, so
  cito→"to put in motion" (should be "quickly"), mortuus→"to die" ("dead"),
  potens→"to be able" ("powerful"), malus→"an evil" (the wordlist is 192/197
  ADJ-tagged → "bad"). Fixed with a SCOPED build rule: an ADV/ADJ-dominant lemma
  whose L&S result is a verb-infinitive ("to X") prefers WORDS POS-filtered
  (wGloss). Scoping matters — a blanket WORDS-first regresses memor/superus/
  saevus/certo (real adjective glosses, golden-locked). ✅ enforced by the golden
  suite (malus/cito/potens/mortuus rows) + the "to X" guard in build_glosses.cjs.
- **4 cold-audit subagents: 3 produced EMPTY transcripts and silently did nothing.**
  2026-08-08: launched a 4-lens panel (classicist/measurement/bug-hunter/architect)
  in background; an hour later 3 of 4 were 0 bytes (stalled at launch, no error),
  only the bug-hunter ran (69 probes, then went quiet mid-report). Lesson: a
  background subagent panel is not reliable — verify each transcript grew, and
  treat the run as best-effort. The useful cold audit was done INLINE (direct
  node probes by the parent) which found MORE than the one surviving subagent.
  The bug-hunter's half-written transcript was still recoverable (parse its
  .output JSONL for tool_use results + assistant text) and gave the systemic class.

## Corpus read-through beats grep-hunting for systematic errors (2026-08-08, M-018)
The 4-lens cold audit of 2026-08-08 stalled (3/4 empty transcripts) and only
surfaced ONE pattern (the cross-ref verb-leak). The follow-up that actually
worked was a **single subagent told to READ the L&S corpus in bulk and let
patterns emerge** — no grep for suspected patterns. It read 6,716 entries (dense
D+M + stride-all-26) and found **8 systematic classes** my grep probes missed:
the `de Or` mid-word truncation (my own in-progress fix was BROKEN and it caught
it), abstract-run primary scoring, Latin-quote rescue, text-critical notes,
proper-noun collisions, citation residue, etymology fragments, and missing
common verbs.
- **Prompt it with a coverage strategy and a file-deliverable**: "dense pass
  over 2 full letter files + stride every Nth across all 26; write the report to
  disk BEFORE finishing (a stalled agent must not lose it)". The report landed
  even though prior agents went silent.
- **Tell it what's already fixed** so it doesn't re-confirm the known classes
  (it still flagged residuals, which were the highest-signal items).
- **The artifact-vs-raw `lemma|raw|artifact` TSV is the key data shape** — the
  agent can spot the divergence pattern in bulk without knowing each lemma.
- **Re-measure after every fix**: the capital-first-token accept I added was
  DEAD CODE (toks were lowercased before the /^[A-Z]/ test), and once enabled it
  over-fired on etymology fragments ("Erse, aile") — a rebuild + golden + census
  per change caught both immediately.

## A broken in-progress fix can be the highest-value audit find (2026-08-08)
The corpus agent's #1 finding was that my OWN uncommitted `de Or` strip
(added hours earlier, artifact already rebuilt) was mangling `declino`→"to turn
asi" — the `/i` + optional-punctuation regex matched "de or" inside English
words. A bare `\bde` + required separator fixed it. Lesson: get in-progress
changes audited before trusting them; an audit that only finds bugs in committed
code misses the freshly-broken working tree.

## The 4-expert audit panel beat the cold audit — here's the recipe (2026-08-08, M-019)
The 2026-08-08 4-expert panel (classicist, product, adversarial architect, data
expert) returned 3 FAIL + 1 conditional-pass and found real defects the cold
audit missed (39 homograph conflations, 6 missing common words, 8 architect
bugs). Why it worked when the earlier cold audit (M-017) stalled:
- **Give each agent a concrete method + a file deliverable**: "sample 120 random
  + 80 frequency + 40 homograph; write the report to DISK before finishing."
  All 4 completed with reports on disk (the cold audit's 3/4 produced empty
  transcripts).
- **The adversarial architect actually RAN the pipeline** — extracted the helper
  block and exercised resolve()/lsExtract() over all 51k L&S keys + 812k
  wordlist rows. Every bug had a concrete `lemma → wrong gloss → should be`.
  A static-read-only reviewer would have missed them.
- **Split by lens, not by file**: classicist (correctness), product (coverage/
  UI copy), architect (break the code), data (honest numbers + test integrity).
  The overlap (data's homograph count == classicist's homograph sample ==
  architect's Bug 6) cross-validated the finding.
- **The data audit checked the TEST SUITES' honesty** — it found golden/census
  were blind to homograph conflation (0 of 34 misfire lemmas tested). Test
  gates that pass 100% while data is wrong are a data-integrity problem, not a
  code-quality one.
- **Verify every claim before fixing** — I confirmed each wrong gloss against
  the L&S raw + wordlist accent before curating. Some audit values were wrong
  (anathema2 "accursed" was actually L&S "an offering"; the classicist's
  dico2/caelum2/lego2/frons2 were already correct as-is). The accent signature
  was the ground truth that separated true homographs (levo2≠levo) from
  wordlist duplicates (paro2==paro).

## Stalled-agent work is recoverable from its transcript JSONL (2026-08-08, M-019)
Two subagents this session wrote a report to disk (good) but TWO more ran 35-50
min with a 0-byte `.output` file and no report. Both had done substantive work
before stalling:
- The **architect re-audit** discovered a REGRESSION in my own H1 fix (accent-
  signature isSpurious wrongly collapsed testis2 "testicle" to "witness" —
  identical-accent distinct homographs) and verified it through resolve(). Its
  last live message ("v.infra in main_notes would make the cross-ref regex
  recurse into infra") pointed at a real low-impact bug. All recoverable.
- The **data verifier** confirmed all 90 homographs are byte-identical
  paradigm duplicates — the fact that validated the advisory panel's approach.
Recovery path: the agent's full conversation is at
`C:\Users\<user>\.claude\projects\<project>\...\subagents\agent-<id>.jsonl`
(the `.output` file stays 0 bytes!). Extract the `type=="assistant"` message
texts (skip tool calls) — the reasoning is there even if no final report.
`python -c` + `tmp/` write beats printing (Unicode arrows crash cp1251 console).
Lesson: the transcript is the record of a stalled agent's work — recover it
before re-running or assuming nothing happened.

## Form+accent ALONE regresses homograph detection — use BOTH signatures (2026-08-08)
The H1 accent-signature fix separated levo2 "smooth" (distinct accent) from
levo "lift", but REGRESSED testis2 "testicle" (identical accent AND forms to
testis "witness" — only the TAG set differs). Neither single signature wins:
form+tag separates testis2, form+accent separates levo2. The correct predicate:
a numbered lemma is spuriously duplicated ONLY when BOTH form+accent AND
form+tag match the bare twin (paro2==paro, acceptor2==acceptor). Also: the
~90 remaining "unresolvable" homographs are byte-identical on ALL signatures
AND row count (Perseus duplicates the whole paradigm per page-split), so no
automatic signal exists — L&S numbers the primary -1 and rarer -2, meaning the
COMMON sense is often the numbered entry (osculo2 "to kiss"). Curate by
dictionary judgement, never by row count. Full panel reasoning:
`tmp/_panel_homograph.md` + `tmp/_panel_product.md`.

## LLM offline batch generation/audit via the poolside rotator (2026-08-09)
The free local rotator (`POST http://127.0.0.1:5000/cline/v1/chat/completions`,
model `poolside/laguna-s-2.1:free`, recipe in `F:\projects\fohlio\...\POOLSIDE_RECIPE.md`)
reliably generates everyday glosses at **concurrency 10** — the earlier ~80%
ECONNREFUSED at concurrency 8 was transient spread-account exhaustion, not a
hard limit (verified: 10/10 ok). Write the checkpoint JSON **after every call**
so a kill loses at most one row and resume is exact; 0 errors at c10 + 3×retry.

**The LLM is the only source that reliably gives the everyday primary** where
L&S opens literal (neco→"kill" not "drown", impetro→"obtain" not "accomplish").
Measured: Lewis Elementary 5.8% on golden vs our L&S 91.5%; WORDS-first-V
~25-30% worse (homograph collisions); kaikki net-negative. The LLM preserves
homographs (levo2→"smooth") where WORDS fails.

**Audit-as-filter, not verdict:** a second LLM pass (`"OK"` / `"BAD: reason :
correct"`) flags ~12% of glosses, but ~half are FALSE positives (it prefers a
synonym; even gets facts wrong — rejects pareo=obey). Apply only objective
fixes (conjugated slips video→"to see", broken strings); review the rest by hand.

**Conjugated-slip catch:** verb lemma + gloss not starting with "to " = flag.
Real cases: video→"I see", scio→"I know", nosco→"learn". Fix to infinitive.

**Golden-gate brittleness:** the gate checks exact L&S substrings, so correct
LLM glosses "fail" ~168 of 193 golden-covered lemmas. Keep golden-covered
lemmas on L&S (hand-audited) rather than re-baselining; a semantic synonym-
bucket re-key is deferred (must not be a rubber stamp). Adding a core key
(e.g. nolo) requires a golden row in the SAME commit (golden-runner enforces).

## Scansion failure triage: the method that worked (2026-08-10, M-013)

The M-013 scansion failures went 150 → 113 (25% cut) this session. The
non-obvious method lessons, in the order they bit:

- **The gold-quantity experiment splits causes in one shot.** Feed the gold
  per-word quantities (hypotactic.com's macronized Aeneid) into `scanVerse`.
  If the line still fails with correct quantities, it's a PROSODY-MODEL gap,
  not a wordlist gap. Only ~1/4 of the corpus failures fixed with gold.
- **Judge fixes by the whole-file corpus gate, NEVER per-line.** RFTagger
  assigns different POS per-line vs whole-file, so a line that scans alone
  may still fail in the file. My per-line reconstruction "fixed" 21 lines;
  only 10 survived the real gate. `test/e2e/test-scansion-corpus.mjs` is
  the truth; the snapshot delta is the number to report.
- **A scansion "fix" that corrupts quantity is worse than no fix.** A
  word-final `ui`-diphthong merge turned obstupuī into a 3-syllable LSL
  (genuinely 4: ob-sti-pu-ī) and caused a 44-line corpus regression
  (sanguine/anguis — `gu` makes the u consonantal). The automaton found A
  path, not THE correct one. Always print the CHOSEN accented forms and
  check the quantities against the edition before accepting a fix.
- **`scannedFeet` alignment breaks on empty verses.** `scanVerses` emitted a
  foot only for non-empty verses, so the `* * * * * * * *` divider lines in
  catullus-LXII/LXIV shifted every subsequent line's feet index — creating
  spurious failures AND hiding 8 real LXIV ones. Fix: empty verses emit
  empty-foot placeholders; the gate + snapshot-regenerator skip non-verse
  (normalized-empty) lines. Generalizable: any index-aligned output must
  handle empty inputs, or every row after the gap misreads.
  ✅ enforced by `Scansion.ts` `scanVerses` (empty-verse placeholder) AND the
  hypermeter dual-candidate fix `2ee8322` (kept alignment by offering both
  readings rather than splicing lines — see the new hypermeter lesson).
- **est-prodelision ("puero est" → "puerō 'st") is already handled** by the
  existing `'V'`-elision branch — a 1-syllable "est" after a vowel-final word
  gets the final vowel elided, which is metrically identical. Tested and
  rejected: only 2 failing lines contain est, neither on the death path.
- **Corpus text errors belong in the corpus, not the engine.** 4 lines in
  catullus-II/LXIV had typos/editorial markers (solacium→solaciolum,
  [est/es]→est, ligitam→ligatam, misera→a misera). Verify against Latin
  Library / wikisource / negenborn scanned Catullus before editing.
- **ACCENT_OVERRIDES append candidates; prose keeps accented[0]** — so an
  override changes scansion-mode readings without touching prose macrons.
  Verify each override against the gold word before adding.
- **A "documented cause" fix can leave the headline line broken for a
  different reason — re-run the gold experiment after fixing.** The y-synizesis
  gap was logged as THE cause of Aen 5.337 `emicat Euryalus...`. Implementing
  consonantal-y (gate 113 → 111, fixed 5.322 `tertius Euryalus` + 5.334
  `non tamen Euryali...`) did NOT fix 5.337: even with Eu-rya-lus the gold
  quantities give `lŭs et` (S-S), which cannot open a foot, and no
  gold-consistent reading fits the automaton at all. The cause was real but
  not the blocker. Lesson: after applying the fix named in the issue, re-derive
  the line's failure from scratch before writing "still open".
- **Brute-force the meter automaton with candidate L/S readings** to enumerate
  exactly which quantity readings fit a line. Feed each word's plausible L/S
  strings through `meters.json['dactylichexameter']` (state 0 start/accept) and
  print the accepted combinations. If NO gold-consistent reading is accepted,
  the line is genuinely unfittable (prosody/transmission gap), not a wordlist
  or synizesis gap — and you skip the quantity-corruption trap. Faster and more
  decisive than reading scansion marks off a rendered PDF.

- **Gold SURFACE text ≠ gold PER-SYLLABLE data — trust the latter.** The
  hypotactic macronized Aeneid surface shows `rēligiō` with short re, but the
  per-syllable JSON (`vergil.json`/`catullus.json`, `syllables[].length`) shows
  `re:long` — L&S double quantity, Vergil scans long re. Brute-forcing `_`/`^`
  forms against the per-syllable L/S pattern (not the surface macrons) was the
  decisive method for ~80 overrides. Surface macrons can mislead on exactly the
  ambiguous quantities that matter.

- **`git restore dist/` after tsc silently loses NEW src overrides from dist.**
  The CRLF-churn cleanup (`git restore dist/...` after every rebuild) also
  reverted freshly-added `ACCENT_OVERRIDES` entries from `dist/core/Tokenization.js`,
  so a gate run kept showing the OLD failure and looked like the override "didn't
  work." Symptom: src has the override, `grep dist` doesn't. Fix: rebuild AFTER
  the restore, or restore only the whitespace-only files (`git diff
  --ignore-all-space` first). Cost a whole debugging cycle on `dehiscent`.

- **Rejected — h-position as a universal rule.** `videt hominesne` needs `det`
  long (Aen 1.308, gold S-L), but `venit Hic` keeps `nit` short (Aen 1.52, gold
  S-S) — the gold is INCONSISTENT on "word-final C + h makes position." A global
  `C + h → position` rule caused 283 regressions. The safe form is a per-word
  override (videt → `vi_det`). Verify the RULE against multiple gold lines
  before implementing it as code.

- **Hypermeter: offer BOTH readings, never splice lines.** A verse-final `-que`
  that elides into the next line's initial vowel is the hypermeter. The working
  fix: give verse-end `-que` both the `#` (final-anceps) and `V` (eliding)
  candidate sets and let the automaton choose. Splicing the two lines into one
  verse (my first attempt) broke `scannedFeet` index alignment and caused a
  283-line regression — an index-aligned output array must keep one slot per
  source line no matter what.

## LLM batch-audit instability (2026-08-09, M-021d/e)

- **Two independent audit runs of the SAME artifact flagged 2794 vs 3084 words; only 1106 overlapped.** The auditor is a filter with ~60-75% recall that is *not stable run-to-run* — it catches different words each pass. Comparing flag COUNTS between runs is meaningless; the reliable signal is the **intersection** (both runs independently flagged it = definitely defective). Never conclude "regression" from a higher second-pass count.
- **Auto-applying audit corrections to `core_gloss.json` is dangerous for mythological/proper-noun entries.** The auditor is confidently wrong on obscure names: it claimed `pituinus`="of phlegm" (L&S: pines), `flaminia`="Via Flaminia" (WORDS: priestess of a flamen), `maera`/`hypseus`/`menalippus` (wrong mythological figures), `lacrima` gum-drop "anachronistic" (L&S sense[2] is exactly gum-drop). Of 22 core flags, only **4** were real fixes (deflagro, aspalathus, phlegraeus, naubolides); 18 reverted. **Verify every core suggestion against L&S before applying.**
- **Audit corrections for LLM-layer words are much safer** (same-source refinement): applied 149 wrong-POS + 170 wrong-meaning with zero golden breakage. The LLM layer is the right place to auto-apply; core is not.
- **LLM generation for L&S-flagged words can pick the wrong homograph** (utriculus2→"pouch" should be "belly" = utriculus1's sense). The `lemma2`/`lemma3` numbered keys need exact-key protection; a generated gloss for a numbered lemma must not conflate its twin.
- **Parser gates that DID work** (zero golden regressions): (1) `fr.`/`from` in ETYMOLOGY notes ("orig. fr. aceo") no longer recurses into the base verb → acetum→"vinegar"; (2) noun-dominant lemma whose L&S cross-ref yields a verb-infinitive prefers WORDS-noun → actum→"act, deed". Both scoped narrowly (the ADV/ADJ verb-leak guard already existed; extended to N).
- **Golden lock catches auditor truth**: when golden + L&S agreed but the auditor disagreed, golden was right 18/22 times. The 4 auditor-wins (deflagro "to go out" not in L&S, aspalathus=thorny shrub, phlegraeus=of Phlegra, naubolides=patronymic) each needed a golden row update to match.

## Gemini lite as the batch-audit engine + the LLM-layer corruption discovery (2026-08-10, M-022)

- **Gemini 3.5/3.1 flash-lite audits the FULL 34k-lemma artifact in ~8 min** (859 batches, batch 40, concurrency 16, 8 keys round-robin via the fohlio LLMProcessor, checkpoint-per-call). No dropped rows at batch 40 — stepfun dropped rows >20. It also finds defects stepfun missed entirely (both stepfun runs + Gemini = 3-family agreement is the gold standard, but Gemini-only still surfaces ~50% real).
- **The M-021c "hand-verified everyday-gloss" LLM layer itself carried 174 gross errors** — geographic adjectives hallucinated into verbs (canusinus→"to sing loudly", dictaeus→"to speak or say", caecubus→"to hinder or obstruct"), conversational filler in-gloss (curetis→"Could you verify the spelling?", cecropius→"...let me think..."), cross-root confusion (anguis→"tight situation" from angustus). Root cause: generation WITHOUT L&S context. Fix: context-grounded generation (lemma + current gloss + audit finding).
- **Numbered homographs: the auditor structurally cross-suggests the bare twin's sense.** esurio2 "hungry person"→verb, cancellarius2 "living behind bars"→chancellor, scopa2 "speculation"→broom, junctus2 "joining"→joined were ALL auditor FPs — L&S numbered key is authoritative. **Never auto-apply fixes to numbered lemmas; remove them from the LLM layer and let L&S's numbered key win.**
- **Systemic fix beats point fixes: the POS guard.** The auditor systematically returns wrong-POS "to X" verb glosses for ADJ/ADV-dominant lemmas (aptus→"to be fit or proper", carus→"to care for", bidens→"to bite", intestatus→"to castrate", arabicus→"to Arabia relating to Arabia"). Added a POS guard in resolve(): an ADJ/ADV-dominant lemma never gets a verb-infinitive gloss from the llm layer → falls through to POS-aware L&S/WORDS. Fixed 104 artifact-wide wrong-POS glosses in one shot. Also exposes a/d lemmas whose ONLY gloss was the wrong verb (geographic/ethnic adjectives) — regenerate those. ✅ enforced by `build_glosses.cjs` resolve() POS guard (M-022b, fc8aa81)
- **Generation fixes carry a ~5% inversion/garbage rate** that only a closing re-audit exposes: inopinor→"unexpected" (L&S: suppose), stellatura→"stars" (L&S: soldiers' ration deduction), tabulinum→"chest" (L&S: balcony), salax→"sharp-witted" (L&S: lustful), largus→"large dare", reliquus→"the correct read. is". **Every fix wave needs a full re-audit of the FIXED artifact** (M-022d: 1723 flags vs 3145, -45%; 2086/2286 fixes clean, 11 confirmed regressions reverted).
- **The auditor is noisy even when two runs agree** — generation inherits its confidence and can produce the OPPOSITE of L&S (immunitus fix was "fortified" when L&S says "unfortified"). The L&S primary cross-check (senses[0] first clause) is the mandatory gate on every applied fix.

## The hypermeter elision-completion guard — and two ways it can regress (2026-08-10, M-013c)

- **`scanVerse` was rejecting genuine hypermeters.** Its guard killed ANY word that
  completed the hexameter (returned to state 0) when later words followed —
  even fully-elided ones. A verse-final `-que` that elides into the next line's
  initial vowel (deorumqu' aut, nexaequ' aere) completes the meter at the
  penultimate word with a trailing 0-syllable `que`. The dual-candidate fix
  (2ee8322) couldn't reach it because the automaton was never offered the path
  where the meter finishes before the last word. Fix: allow a completed meter
  when every trailing word is fully elided, + prefer the COMPLETE reading over
  a partial one at equal penalty (an elided verse-final -que at penalty 0
  otherwise beats a real final syllable at penalty 0 — the Cymodoce 5-foot
  scan). 10 lines fixed in one commit.
- **The min-penalty hypermeter merge must be verse-final ONLY.** The dual-candidate
  code runs for EVERY `-que` word (mid-line atque/namque too, to preserve the
  pre-existing candidate set). Switching its dedup to "keep lowest penalty" leaked
  the # reading's cheap penalty into mid-line contexts and flipped 27 lines'
  chosen quantities (hīc→hĭc, vāgīnā→vāgina) — gold said those were regressions.
  Scoping the min-penalty merge to verse-final `-que` (detected by "next content
  token is a newline") restored byte-identical candidates for mid-line words.
  Lesson: a candidate-set optimization that changes *penalties* (not just adds
  candidates) silently re-ranks every line that word appears in — scope it by
  the exact structural condition it's meant for.
- **Overrides must suppress the allVowelsAmbiguous fallback.** A word with an
  authoritative ACCENT_OVERRIDE that is also marked `isUnknown` gets the engine's
  "guess every vowel length" form on top — and the cheapest (often wrong) combo
  wins (Cymodoce all-long L-L-L-L beating the gold LSSL). The override injection
  now clears `isUnknown`, so the ambiguity fallback isn't layered on. Check this
  whenever an override for an unknown/named word doesn't take effect.
- **A "passing" line can be a false positive that masks a bug.** Aen 5.826
  (Cymodoceque) reported `SSDDD` — an INCOMPLETE 5-foot hexameter — as "scanned."
  The gate only checks non-empty feet, so it never noticed the partial scan.
  After the M-013c fixes, the tie-break turned it into a complete `SSDDDT`. When
  chasing scansion bugs, verify every line ends at state 0, not just that feet
  are non-empty.
  - ⚠️ **RECURRED + quantified 2026-08-10:** a full-corpus audit (all 5,478
    verse lines, `feet.length < 6` for hexameter) found **32 hidden 5-foot
    partials** the gate reports as passing — the true error count was 12
    snapshot + 13 remaining partials = 25/5,478 (0.46%), not 0.22%. ~19 of
    them were caused by a `verseFinalQue` punctuation bug (see below) and are
    now complete. ✅ **FIXED 2026-08-11 (M-013e):** the gate now treats
    `feet.length === 5` (hexameter) as a failure — 5-foot partials are no
    longer masked. Of the 13, six more were a mid-line `-que` elision leak (see
    the next lesson) and three were corpus transcription errors; 16 lines
    remain (0.29%).
- **Heredocs in Git Bash eat backslashes** — a `ROOT.replace(/\/g, '/')` in a
  `<<'EOF'` heredoc became `/\/g` and broke the script. Use the Write tool for
  any JS with regexes.
- **Verse-final -que detection must skip punctuation, not just spaces** (2026-08-10,
  `05f87e3`). The `verseFinalQue` scan in `scanVerses` stopped at the FIRST
  content token: for a line ending `-que.` or `-que,` the `.`/`,` is neither
  space nor newline, so the loop broke with `verseFinalQue=false`. That
  misclassified verse-final -que lines ending in punctuation as mid-line,
  dropping the cheap `#` (final-anceps) reading and silently reverting ~19
  lines to 5-foot partial scans — including Aen 5.826 Cymodoceque (`SSDDD`),
  which the gate masked as passing. Fix: skip spaces AND punctuation, stop only
  at a word (mid-line) or newline/end (verse-final). **This is exactly why the
  gate needs a foot-completeness check** — a `-que.` regression is invisible
  to `feet === ''`.
- **Mid-line -que before a consonant must NOT offer the eliding (V) reading**
  (2026-08-11, M-013e, `47b7e5f`). The hypermeter branch offered
  `possibleScans(cands, 'V')` as an extra candidate for ANY `-que` — but that
  reading is only meaningful when the following sound is a VOWEL (hypermeter
  into the next line, or `atque`/`namque` before a vowel). A mid-line `-que`
  before a consonant (`pictaeque volucres`, `campique Geloi`) cannot elide, so
  the extra `que[]` empty-scansion candidate was spurious. Its cheap penalty
  (0) let the DP skip the syllable and pick an INCOMPLETE 5-foot scan over the
  correct complete hexameter, because the `complete` tie-break only fires on
  EQUAL penalty: `que[S]+volucres[SLL]` = 6ft pen1 loses to `que[]+volucres[SSL]`
  = 5ft pen0. Fix: only compute the extra reading when `followingSegment ===
  'V'`. **Resolved 6 lines** the M-013d audit misclassified — including
  `rursum ex diverso` and `sive deae`, which it called "structural/no 6-foot
  solution" but are genuine complete hexameters the leak was masking. Lesson:
  an elision/optional-syllable candidate that is phonologically impossible in a
  context silently wins on cheap penalty; gate candidate *generation* by the
  same phonological condition the meter assumes.
- **A flat "prefer completion" bonus corrupts; a bounded one is safe** (2026-08-11,
  M-013f, `17a7049`). The DP treats "stop early" as free, so a complete 6-foot
  hexameter whose real quantities cost 3-6 penalty loses to a 5-foot partial.
  But a LARGE completion bonus (6) forces WRONG completions: Nereidum matri
  completed as a corrupt 12-syllable all-spondee `SSSSSS` using short forms
  (`ma_tri_` as L, `neptu_no_` as LL) instead of the gold 13-syllable
  `DSSSSS` (nē-rē-i-dum 4-syll). Bounding the bonus at 3 (one HIATUS/SYNEZIS
  penalty) fixed Tune ille + victor Simoenta (complete paths within 3 penalty)
  while Nereidum correctly stayed a 5-foot partial (its gold path is pen6
  above — completing would corrupt). Lesson: a "prefer X" heuristic must be
  bounded below the cost of a corrupt alternative, and every fixed line must
  be verified to use GOLD forms, not just any 6-foot path. A "fix" that makes
  a line scan by corrupting quantities is worse than leaving it failing.
- **Wordlist quantity errors vs segmenter limitations.** Many remaining
  empty-foot lines are NOT override-fixable: the segmenter can't produce the
  gold pattern (malesuāda SSLS — `sua` always splits; Dryopes SSLS — `y` always
  consonantizes; alveo LL — `veo` always 3-syll). Diagnose by checking whether
  ANY `_`/`^` marking of the word gives the gold L/S pattern via
  `possibleScans`; if none does, it's a segmenter limitation, not an override.
  ✅ **enforced by `test/gold-blocker.mjs`** (2026-08-11) — automates exactly
  this diagnosis per failing line and reports the first blocked word.

## A "low scansion error rate" is only as meaningful as corpus breadth (2026-08-11, M-013g expansion)

- **A corpus of Aeneid 1-6 under-reports the error rate by ~10x.** The old
  5,478-line corpus (books 1-6 + 7 Catullus poems) measured 0.24% failures.
  Expanding to Aeneid 7-12 + Georgics + Eclogues + 47 Catullus elegies
  (16,690 lines, extracted from hypotactic gold via `test/extract-gold-corpus.mjs`)
  surfaced a **2.2% true baseline** — later books hit systematic
  wordlist-quantity errors books 1-6 never did (Greek proper names like
  Euander/Arcades, `bijugis` clusters, common 2-syll verbs like sinit/dabat).
  Lesson: sample breadth matters more than polish; a headline "0.24% error"
  claim is only as good as the texts it was measured on. Every metric needs
  the corpus composition attached.
- **Gold lacunae desync alternating-meter automata** (`fba0aab`). An empty
  verse position with a line number (Catullus 68 lines 47/142/143 — 3 lacunae)
  broke the hex/pent alternation of elegiac distichs: the gate FILTERED empty
  lines, and `scanVerses` did NOT advance the automaton on empty verses, so
  every subsequent pentameter was scanned against the hexameter automaton —
  ~112 of Catullus 68's failures were that single desync. Fix: advance the
  automaton on empty verses (harmless for single-meter corpora where the index
  wraps) AND preserve interior empty lines in the gate/regen (drop only the
  trailing file-final newline). **When a gold-extracted corpus file has fewer
  lines than gold, suspect lacunae before suspecting the engine.**
- **The hypotactic gold data lives in the OS temp dir — back it up.** It was
  purged mid-session by a disk-full cleanup; recovered from
  `hypotactic_data.zip` (the original download). The gold JSONs are the
  verification substrate for all of M-013; losing them means re-downloading
  100MB+ per work. Keep a copy outside temp.

## Closing the two-family audit loop (2026-08-10, M-022 closure)

- **The intersection of TWO audit families is still ~80% false-positive.** stepfun∩Gemini on the fixed artifact = 460 lemmas; after the L&S-primary cross-check only ~90 were real defects. Both models share the same systematic errors (wrong-POS on adjectives, numbered-homograph twin-sense, truncated-tail FP on clean glosses), so agreement between them is NOT independent confirmation. The ONLY reliable gate is the L&S primary cross-check. "Both families agree" is a necessary filter, never a verdict.
- **adverb-POS is a whole defect class invisible to word-overlap L&S filters.** 32 remaining intersection lemmas were ADVERBS glossed as adjectives (velociter "swift"→"swiftly", crudeliter "cruel"→"cruelly", mendaciter "a liar"→"mendaciously"). The L&S primary for adverbs opens with "Fin." (grammar cross-ref), so the word-overlap test sees no shared words and skips them. Detect via the WORDLIST POS: an adverb-dominant lemma (all d-tags, or d-majority with no n/v/a) whose gloss has no adverb form (-ly / "in a ... manner"). Fix with an adverb-specific generation prompt.
- **Fix waves carry a ~2.5% L&S-contradiction rate that only a post-apply check catches.** Of 268 generated fixes, 7 contradicted a clearly-correct L&S primary (arater "plough"→"ploughman", inodoro "to scent"→"to make odorless" — the OPPOSITE, latrina "bath"→"toilet"). Always re-run the applied-fixes-vs-L&S-primary conflict scan after any generation batch; revert the contradictions.
- **The M-022 line of work reached its plateau.** Full artifact: 34,338 lemmas / 448 KB gz, L&S 89.8%. Three-family audit (2× stepfun + Gemini) + closure re-audit of the FIXED artifact + 432/432 of the final two-family intersection processed. Remaining intersection lemmas were either numbered homographs (L&S authoritative) or FP both models shared. The gloss track is done; further passes would be chasing model noise.

## Numbered-homograph hole in the LLM layer (2026-08-11, M-023)

- **The LLM layer held 236 numbered-homograph entries, and they were systematically corrupt.** `resolve()` returns the llm gloss for a numbered lemma BEFORE the L&S/WORDS path, so `manlius2`→"to manage affairs competently" (proper-noun pollution), `araneus2`→"to be spider-like", `cujus2`→"of whom or whose", `pilus2`→"a new word, primipilus... was formed)" (citation fragment) all shipped. The memory rule was already "numbered → L&S authoritative, never generate" — the layer violated it silently. Fix: strip ALL numbered keys from `llm_glosses.tsv` (236 removed). The llm layer now carries only bare lemmas, where it's grounded.
- **Numbered wordlist homographs differ from numbered L&S homographs.** `porus2` (wordlist, "a pore") = L&S `porus1` — the wordlist and L&S number homographs independently, so a numbered L&S key is NOT the wordlist's numbered sense. When a numbered wordlist lemma misses on the exact key, L&S's NUMBERED key is often the wrong (rarer/etymological) sense; the numbered lemma needs a hand-curated core override, not the numbered L&S fallback.
- **~93 numbered wordlist lemmas are unassimilated compound verbs with no L&S/WORDS sense** (abcedo2, adfrigo2, conpario2, inmoror2...). No gloss is better than a hallucinated one — they fall to "—" (skipped). Hand-curate the real, attestable ones (porus2 "a pore", praes2 "at hand", varicus2 "straddling") as core overrides.
- **The wordlist-vs-L&S numbering mismatch is exactly what the isSpurious dual-signature check is FOR** — a numbered key that matches the bare twin on BOTH signatures is a duplicate and resolves to the bare sense (safe). The failures are the ones where the signatures DIFFER (cupa2 vs cupa: formSets sizes differ) but the numbered key is still the *wordlist's* intended common sense — there the bare twin is a *different* L&S entry entirely and WORDS fills the gap with noise. These need core overrides, not a parse-rule change.
- **Result:** 18 numbered core overrides + 6 restored-numbered (porus2/praes2/varicus2/tropa2/disvulgo2/inmoror2) + 236 llm numbered stripped. Artifact 34,342 lemmas / 448 KB / L&S 89.7%. Golden 2016 / census 348, all green.

## Caesar stress test re-run (2026-08-11, M-023)

- **The popup lemma path is the WORDLIST lemma, not the treebank lemma.** A
  LemmaEngine (treebank-corpus) lemmatizer gives `quod`→lemma "quod" (freq 103)
  and `incolunt`→(missing) — but the popup uses `glossFor(p.lemma)` where
  p.lemma comes from the wordlist (macrons.txt) entry, which maps `quod`→`qui`
  and `longissime`→`longus`. The right stress-test harness is
  form→wordlist-lemma→artifact-gloss, not the treebank path.
- **Proper-noun L&S entries can die on a leading gender+author fragment.**
  `Garumna` (the Garonne, a river of Gaul — L&S has it) was MISSING from the
  artifact because senses[0] opens `"Fem., Aus. Mos. 483), = ... Strab., a
  river of Gaul, the Garonne"` — the gender+author+book prefix masks the gloss
  and the gates reject the clause. Only 1 such entry is in the wordlist
  (garumna), so a core override beats a parser change. `Amisia` (the Ems) has
  the same shape but isn't in the wordlist.
- **Adverb forms can be lemmatized under the adjective.** `longe`/`longissime`
  ("far") are wordlist forms of lemma `longus` (adverb d-tag under the
  adjective). A core override on `longus` ("long, tall; far, at a distance")
  covers all three; a core key on `longe` is dead because no such lemma exists.
- **differunt ("they differ") resolves to L&S's literal disfero** ("carry
  away, spread abroad") — the everyday sense is WORDS's "differ, disagree".
  Core override `disfero` = "to differ, be different, disagree; to spread
  abroad".
- **Remaining stress-test gaps are lemmatization, not glosses**: `quod`→qui
  (conjunction "because" vs pronoun), `matrona`→"married woman" (the river
  Matrona vs the common noun), `minimeque`/`proximique` (enclitic -que forms
  out of the wordlist; Morpheus rescues them to minime/proximus). Fixing those
  means changing the wordlist/Morpheus pipeline, not the gloss artifact.
- **Artifact after M-023 stress fixes:** 34,343 lemmas / 448 KB / L&S 89.7%.
  Golden 2020 / census 348, all green.

## Full Bellum Gallicum I stress test (2026-08-11, M-023b)

- **The proper-noun case fallback was the big structural win.** The wordlist
  keys proper nouns lowercase (`harudes`, `leuci`) while L&S keys them
  Capitalized (`Harudes`, `Leuci`). `lsByKey` lowercases every key at load, so
  a naive `lsByKey.get("Harudes")` always misses. Fix: keep an
  original-case map (`lsByOrig`) and add `lsByCapitalized(word)` — fires only
  when the lowercase key misses, so it can't override a common-word gloss.
  +20 proper-noun lemmas recovered (harudes, leuci, leucus, hermandica,
  querquedula, ostrya...).
- **`perh.` (perhaps) is a frequency hedge, not a grammar abbreviation — but
  it was in GRAMMAR_ABBR (−4).** A proper-noun gloss "A Germanic tribe in the
  army of Ariovistus, perh. the same as the Charudes..." scored STRONG_OPEN +3
  − GRAMMAR_ABBR −4 = −1, and the citation tail "1, 51, 2 Monum" (score 0)
  won by tiebreak. Removing `perh` from GRAMMAR_ABBR fixed harudes and ~20
  other proper nouns/words, at the cost of 2 regressions (laquearius,
  olivarius — both now core overrides). Re-run the applied-vs-L&S scan after
  any score-table change.
- **The build's lemma set is the WORDLIST (macrons.txt), not the corpus.** A
  full-text stress test must resolve form→wordlist-lemma→artifact-gloss. The
  LemmaEngine treebank lemmatizes differently (`quod`→quod vs wordlist
  `quod`→qui) and misses verb forms the wordlist has.
- **Unassimilated compound table needs the de-/inter-/prae- set.** `deesset`
  → wordlist lemma `deedo`, which needs `deedo→desum`, `interedo→intersum`,
  `praeedo→praesum` in the TABLE (WORDS has neither the lemma nor the forms).
  After adding: deedo "to fail, be wanting", interedo "to be between",
  praeedo "to superintend".
- **Adverb/particle lemmas that ARE the wordform need core overrides.**
  `commode` (adv "conveniently"), `necne` "or not", `neve` "and not, nor",
  `tanto` "by so much", `dubium` "doubtfully", `stipendiarius` "tributary" —
  L&S opens them with usage-notes (adverb-POS class) or empty senses, and the
  wordlist lemma = the wordform itself, so a core key on the lemma works.
  (plerumque's lemma is plerusque, so a core key on plerumque is dead.)
- **Full BG 1 result: 1926/1929 lemmas glossed (99.8%).** The last 3 were
  CORRECTED in M-023j (2026-08-12): `ide` was a true false-positive (`idem`
  resolves via the glossed `idem` lemma, not its Mt.-Ida proper-noun homograph
  `Ide`), but `iamque` and `plerumque` were REAL popup gaps — the analysis lemma
  for `iamque` is `jamque` (not `jam`) and for `plerumque` is `pleraque` (not
  `plerusque`), and neither was in the artifact. Fixed with core overrides
  `jamque`→"and now, and already" + `pleraque`→"the greater part..." (each with a
  golden row). The form→lemma→gloss path is NOT visible to the data suite —
  verify it in the browser (e2e/popup-check.spec.js Caesar-stragglers test).
  Artifact 34,413 lemmas / 450 KB / L&S 89.8%. Golden 2069 / census 348.

## Cross-author stress tests (2026-08-11, M-023d)

Ran 4 full books through the popup lemma path: Caesar BG 1, Cicero In
Catilinam I, Vergil Aeneid I, Ovid Metamorphoses I.

| Text | tokens | lemmas | glossed | % | missing |
|------|--------|--------|---------|---|---------|
| Caesar BG 1 | 8186 | 1929 | 1926 | 99.8% | 3 |
| Cicero Cat. 1 | ~3600 | 1299 | 1291 | 99.4% | 8 |
| Vergil Aen. 1 | ~4400 | 2322 | 2289 | 98.6% | 33 |
| Ovid Met. 1 | ~5900 | 2391 | 2376 | 99.4% | 15 |

- **The remaining misses are LEXICOGRAPHIC coverage, not gloss bugs.** The
  bulk of each text's missing lemmas are (a) mythological patronymics/geographical
  epithets L&S keys under a DIFFERENT lemma (Helena not helene, Idalium not
  idalia, Teucer not teucrus, Mycenae not mycene, Pyrrha not pyrrhe), (b)
  Morpheus-rescued forms whose lemma IS glossed (ide→idem — but note jamque
  and pleraque were NOT: those were real gaps fixed in M-023j), and
  (c) rare unassimilated compound forms. A core override fixes the common ones;
  the patronymic tail is not recoverable without a dedicated proper-noun lexicon.
- **Unassimilated TABLE grows per-author.** Cicero: adsedeo→assideo, confor→
  confero, exlapso→elabor, quaestiono→quaestio, nemen→nemo, exduco→educo,
  extulo→effero. Ovid: distulo→differo, obstupeo→stupeo, subcubo→subcumbo,
  transsum→transeo. Vergil: adforo→affor, inrego→irrigo, introgradior→
  introgredior, perfor→perfero, baco→bacatus. Each is a hand-verified
  wordlist-form→assimilated-lemma mapping; the entry in the artifact must exist.
- **The adverb/particle class (wordform = lemma) recurs across authors.** Each
  text surfaced a few: commode/necne/neve/tanto/dubium/stipendiarius (Cicero),
  dehinc/venatrix/miserabile (Vergil), semideus/priores (Ovid). Same fix:
  core override where the wordlist lemma = the wordform.
- **Prose (Cicero/Caesar) has a distinct miss profile from verse (Vergil/Ovid).**
  Prose misses are verb forms + unassimilated compounds; verse misses are
  mytho-geographical proper nouns. Both are ~1-2% of lemmas and hand-curatable
  via core overrides, but the verse tail (patronymics) has no L&S entry at all.
- **Golden now 2051 rows; artifact 34,412 lemmas / 450 KB / L&S 89.8%.**

## Full-artifact defect scan (2026-08-11, M-023e)

- **The offline LLM layer shipped `</think>` / `<tool_call>` tokens INSIDE gloss values.** 10 entries in `utils/llm_glosses.tsv` (acte, adjaceo, concupisco, condico, fuco, futurus, piger, quintus, torquatus, unctus) had the LLM's reasoning leaked into the gloss ("to paint or dye</think>To color, paint, dye.", "fifth</think>*(Note: ..."). The generator didn't strip thinking-token output. All 10 have a clean gloss prefix before the artifact marker; strip everything after `</think>`/`<tool_call>`/`Note:` at the data layer. A whole-artifact scan for `</think>` etc. is the only way to catch these — the cross-author stress tests can't (they sample by lemma, and these words didn't appear).
- **L&S parenthetical Latin examples survive extraction.** "The hair of the head (hence barba comaeque, Ov. M. 7, 288)" — the "(hence LATIN, Author. book)" is a worked example, not a gloss, and the parser keeps it. Only 2 in the artifact (coma, sphaera) — core override, not a parser rule.
- **L&S senses[1+] can beat senses[0] on score and carry a fragment tail.** altanus: senses[0] "A south-southwest wind, between the Africus and Libonotus" lost to senses[1] "the sea winds were so called quod ab alto spirant)" (Latin quote + unclosed paren). statarius: senses[0] "stationary, standing firm" lost to senses[1] "a kind of comedy... Heaut. prol. 36 sq." (citation tail). Both need core overrides.
- **Heuristic scans of the whole artifact are mostly false-positive.** "First token ends in -is/-it/-am" flags 1707 glosses but they're English verbs ("drive", "made", "cattle"). "relative-clause openers" flags proper nouns whose L&S gloss genuinely starts "who...". The reliable scans were: LLM-artifact tokens (zero false positives), parenthetical-Latin-citation (2 real), dangling-comma-tail (1 real, armus). Measure the class before fixing it.
- **WORDS `[~ X => Y]` is a legitimate metaphor notation** ("pessum → to the lowest part, [~ dare => destroy, ruin]"), not LLM junk — don't strip it.
- **Artifact after M-023e: 34,412 lemmas / 449 KB / L&S 89.8%. Golden 2056 / census 348, all green.**

## The isSpurious homograph guard (2026-08-11, M-023f) — biggest gloss fix in weeks

- **isSpurious() was too aggressive: it collapsed real L&S numbered homographs
  to their bare twin.** The dual-signature test (form+accent AND form+tag both
  match the bare twin) correctly catches wordlist DUPLICATES (paro2 = paro), but
  it ALSO fires for genuine homographs whose inflections are identical — mora2
  "the echeneis fish" vs mora "a delay", labes2 "a stain" vs labes "a fall",
  munificus2 "on duty" vs munificus "bountiful", olor2 "a smell" vs olor "a swan".
  These identical-form homographs passed BOTH signatures and got collapsed to
  the bare sense. 94 such lemmas had their own L&S numbered key with distinct
  senses, and 327 artifact glosses changed once the guard was added.
- **The fix is a guard BEFORE the dual-signature test: if the L&S NUMBERED key
  (mora2) has its own senses, the wordlist lemma X2 is a real homograph, never
  spurious.** Falls through to the dual-signature test only when L&S has no
  numbered key (true duplicates like paro2). This preserves every regression
  case (testis2 "testicle", levo2 "smooth", populus2 "poplar") while fixing
  mora2/labes2/olor2/munificus2/carmen2/etc.
- **The numbered pairs are now correct across the board**: carmen "a prophecy"/
  carmen2 "a card"; mora "delay"/mora2 "fish"; labes "fall"/labes2 "stain";
  populus "people"/populus2 "poplar"; levo "lift"/levo2 "smooth"; testis
  "witness"/testis2 "testicle"; hostio "to make even"/hostio2 "to strike".
- **Two old core keys were themselves wrong**: core['acer']="sharp, keen,
  piercing (adj.); the maple tree" mixed both homographs (acer1 maple, acer2
  sharp) — fixed to "sharp, keen, piercing". Added core['altus']="high, deep,
  lofty" (WORDS had given "a polar word meaning both high and deep").
- **Post-guard check for fragment regressions caught 2**: aenus3 "a bronze
  vessel" (L&S primary is "of copper or bronze"; parser picked the Lit. tail),
  fabrefacio "perh. to be written separately fabre facio)" (L&S senses[0] tail).
  Both core-fixed.
- **Artifact after M-023f: 34,411 lemmas / 450 KB / L&S 89.8%. Golden 2066 /
  census 348, all green.** ~310 numbered homographs now carry their own sense
  instead of the bare twin's.

## Popup gloss race: stale "—" for every word hovered before the download finished (2026-08-12)

- **Symptom.** Full sentences showed glosses for the FIRST word(s) only; all
  others rendered "—" even after the glosses.tsv.gz download completed. Single
  words ("Gallia est") worked. The user could close+reopen and still get "—".
- **Root cause.** `span.__popupHtml` is built ONCE when the result renders
  (`macronizer.html` `buildPopupHtml(token, ...)` at span creation). If
  glossCache was still null (download in flight), the html captured "—" permanently.
  `ensureGlosses().then()` rebuilt ONLY the popup that happened to be open when
  the download resolved — every other span kept its stale html, and hovers just
  re-rendered it. Clicking a reading row rebuilt it (`__cycle`), but a plain
  hover never did.
- **Fix.** After `glossCache` is populated, iterate `#resultText tr.line td .ipa`
  and rebuild every span's `__popupHtml` from the now-populated cache. Idempotent
  and cheap (~a few hundred spans). Also covers spans whose popup was never opened.
- **Test.** `e2e/popup-check.spec.js` "glosses land in every reading row even
  when popups open before the download finishes" — hovers every word of
  "Gallia est omnis divisa in partes tres" with only 120ms between, waits for the
  download, re-hovers, asserts zero "—". This is browser-only (Playwright); the
  Node gloss suite can't see it because there's no async download.
- **Lesson.** Any lazy-loaded glossary/asset that a building step snapshots into
  per-element HTML creates this class of bug: snapshot-then-render must be
  invalidated on load, not just the "currently visible" instance.

## Popup overflow: <details> toggle isn't captured by the position clamp (2026-08-12)

- **Symptom.** Expanding "Analysis details" in the popup made it overflow the
  viewport bottom (bottom ~934 vs 900 viewport) — the expanded content was
  unreachable and overflowed visibly.
- **Root cause.** positionPopup measures `popupEl.offsetHeight` and sets a fixed
  `maxHeight` + `overflowY` — but only runs when the popup OPENS. Expanding the
  <details> after that grows the popup past the clamp, and `overflowY:visible`
  (set because the pre-expansion height was under maxHeight) lets it spill.
- **The trap:** the `toggle` event does NOT bubble, so a delegated listener on
  the popup container never fires. It must attach directly to the `<details>` —
  AND the popup HTML is replaced (innerHTML) both on open and by the gloss-
  rebuild, which drops the listener. So the listener must be re-attached after
  every rebuild. Wrapped in `wirePopupDetails()` called from both sites.
- **Fix.** `wirePopupDetails()` attaches a direct `toggle` listener that calls
  `positionPopup(popupSpan)` when not docked; called from `showPopupFor` and the
  `ensureGlosses().then()` rebuild. Verified at 1600x900 and 800x600 with
  details open — popup stays inside the viewport.
- **Lesson.** Any non-bubbling structural event on dynamically-rebuilt DOM needs
  a "wire after every rebuild" helper, not a one-time delegated listener.

## The golden gloss suite never ran in CI — it needed the gitignored 30MB L&S dump (2026-08-12)

- **Symptom.** CI `node-tests` failing only on `test:gloss`: `2000 passed, 67 failed`, every `got: null`. Locally green. `e2e`, `unit`, `ipa`, `census` all fine.
- **Root cause.** `test_gloss_regression.cjs` evals the head of `build_glosses.cjs` and resolves golden rows through the extractor's **live defs**. Those defs populate `lsByKey` from `utils/ext_tmp/ls_*.json` — the 30MB Lewis & Short dump, **gitignored** ("build input, not shipped"). A fresh CI checkout has no `ext_tmp`, so every L&S-dependent lemma (`terra`, `qui`, `venio`, the numbered homographs…) resolved to `null`. The suite was added 2026-08-08 and **both** CI runs since failed — it had simply never been green. Nothing caught it because `npm test` is green locally, where the 30MB sits on disk.
- **Lesson.** A test that evals production build code inherits every file dependency that code has. If any of those files are gitignored, the test can only ever be green on the author's machine. CI is the truth-teller: check what a fresh checkout actually has.
- **Fix.** `utils/build_ls_fixture.cjs` extracts the ~95 Lewis & Short entries the 2067 golden rows can *reach* (fixpoint over the eval'd defs, growing by missed-key base-families → 253KB) into **committed** `utils/ls_golden_fixture.json`. The test always resolves through the fixture (`makeDefs(true)`), giving identical semantics in CI and locally; when `utils/ext_tmp/` IS present, a **drift guard** re-runs against the full dump and errors with "run `npm run build:gloss-fixture`" if the fixture stops reproducing it. Regenerate after golden edits: `npm run build:gloss-fixture`, commit the fixture in the same commit.
- **Lesson.** Two-source divergence is the failure mode to kill: making the committed fixture the *authoritative* source (not "full data locally, fixture in CI") is what prevents "passes locally, red in CI". The drift guard only exists to catch the fixture going stale locally, before it ships.

## The single-accented fast path skipped the case-aware ranking — Germanis read "full sister" (2026-08-12)

- **Symptom.** In the popup, `Germanis` (capitalized, "the Germans" in Caesar) showed
  reading #1 as `germana · noun · pl · fem · abl · full sister`.
- **Root cause.** The wordlist has FOUR lemmas for `germanis` — `germana` (full
  sister), `Germani` (the Germans), `Germanus`, `germanus` — but they ALL macronize
  to the same form `germa_ni_s`. `getAccents` in `dist/core/Tokenization.js` had a
  fast path for "every entry shares one accented form" that attached
  `entries[0]` — the first row in **macrons.txt file order**, which is `germana` —
  WITHOUT running the (casedist/tagdist/lemdist) ranking the multi-accented path
  uses. The token's own best lemma was `Germani`; the ranking would have picked it
  (casedist 0 for the title-case lemma vs 1 for germana); the fast path bypassed both.
- **Lesson.** Any per-form analysis with a "fast path when the answer looks
  unambiguous" must still run the disambiguation — the *macronization* was
  unambiguous (one spelling), but the *reading's identity* (lemma/tag) was not.
  "Same output spelling" ≠ "same reading".
- **Fix.** Rank every entry unconditionally; the single-accented case keeps
  `accented = [the one form]` but attaches the **best-ranked** candidate's
  lemma/tag. Text output unchanged (same spelling); only the popup's lemma/gloss
  column changes. Capitalized `Germanis` → `Germani · noun · pl · masc · abl ·
  "The Germans (people)"`. Mirrored in the upstream `latin-macronizer-wasm`
  `src/core/Tokenization.ts` so the next engine sync doesn't lose it.
- **Lesson.** `macronizer/dist/` is the compiled engine; the site copy can be AHEAD
  or BEHIND the upstream `latin-macronizer-wasm` repo. Before editing, diff the two
  to learn which is the source of truth — do NOT `npm run build` + sync blindly, or
  you'll clobber whichever side carries the newer fixes.
- ✅ enforced by the popup e2e `e2e/popup-check.spec.js` "capitalized proper noun
  Germanis reads the Germans" test + the engine-repo commit `f34735c`.

## A whole-corpus LLM audit is mostly noise for a good pipeline — but the real finds are worth it (2026-08-13)

- **Symptom.** Full Caesar BG-I gloss audit (1,968 lemmas, gemini-3.5-flash-lite
  batch audit) → 383 flags (19.5%).
- **Triage lesson.** ~300 of the 383 were **candidate-lemma collisions** — the
  wordlist maps a common form to a proper-noun/ghost lemma (`sine`→`Sinis`,
  `eos`→`Eos`, `more`→`morus`, `saepe`→`saepes`). The audit flags the *candidate
  universe* (my prep script collected ALL lemmas a form maps to), but the popup
  shows the *ranked reading*. A live browser probe of 16 high-frequency words
  proved the ranking suppresses every wrong candidate — **verify candidate-class
  flags in the browser, never trust lemma-universe counts.**
- **The real finds were gloss-quality defects invisible to lemma-level checks**:
  `impetus`→"a fit, paroxysm" (extractor picked rare sense[3] over sense[0]),
  `pagus`→"the country" (context-primary mismatch), `barba`→a WORDS narrative
  clause, `leucus`→truncated "whence, perh", `itis`→"Day" (L&S Tuscan ghost),
  `certioro`→trailing ", Gai 2".
- **Two build traps hit while fixing the truncation:**
  1. Removing `the\s` from the `bestClause` split lookahead changed **698 rows**
     (68 lost glosses) — the ", the X" split is load-bearing. The narrow fix is a
     **lookbehind before the comma** (`(?<!perh\.)(?<!whence)(?<!i\.e\.)(?<!viz\.)
     (?<!scil\.),`) — and a lookbehind placed AFTER `,\s+` checks the wrong
     position (past the whitespace), silently doing nothing.
  2. Adding "Gai" to the CIT author list stripped ", Gai" but left a bare
     number ("…Ulpian) 2"); and a case-INSENSITIVE `Gai(?:us)?` ate "gain" and
     "gait" in 7 real glosses (merito2 "To earn, gain"→"To earn"). The working
     form is a case-sensitive citation-tail strip: `[.,;:]\s*Gai(?:us)?[\s\S]*$`.
- **Lesson.** When a build change "fixes" a rare case, always diff the FULL
  artifact before/after (the 698-row and 7-row blow-ups only showed up there),
  and keep new citation strippers case-sensitive with a sentence-boundary anchor.

## Prose lexical quantity vs metrical gold — comparing them is the wrong layer (M-023m, 2026-08-13)

- **Goal:** use the negenborn full-Catullus scansion gold (every vowel marked
  long/short) to find macronizer bugs.
- **First attempt failed (advisor-flagged).** A per-vowel comparison of the
  engine's `accented[0]` (prose layer) against the gold gave ~70% "agreement"
  that is NOT a quality signal: ~30% of Latin syllables are long-by-position
  (lepidum→`le^pi^dum` is nature-short; the gold marks it long at -um/consonant),
  so the engine is right on almost all the "disagreements". Worse, `accented[0]`
  is the tagger's RANKED candidate — short-biased (`^` sorts before `_` in the
  candidate tiebreak) and context-flipping (tribus, patrona reorder with context).
- **The actionable method (M-013's gold-blocker, reused):** for each line that
  FAILS to scan, align engine words to gold words and report the FIRST word
  whose gold L/S pattern no engine candidate can produce, then brute-force the
  `_`/`^` form that unlocks it. That found 24 concrete wordlist-quantity bugs;
  8 were gold-confirmed and fixed via ACCENT_OVERRIDES (erechthei synizesis,
  aerea, lasarpiciferis, reiecta, sic, liquisse, deprensa, pegaseo). Overrides
  only ADD candidates, so they're monotonic — can't regress scan completion.
- **The rest of the "disagreements" are NOT bugs.** catullus-I scans 100% clean
  despite ~26 per-vowel mismatches (Cōrnēlī, nāmquĕ, iām all metrical). ~247
  remaining failing lines are dominated by iambic poems + final-syllable/elision
  cases the segmenter can't resolve.
- **Lesson:** "compare the macronizer against the gold" should be *scan-based*
  (gold disambiguates lines that FAIL to scan), never a per-vowel prose-vs-
  metrical diff. The full-Catullus gold now lives in the engine repo at
  `test/data/gold/catullus/` (decoupled from the harness corpus), with the
  blocker tool `test/catullus-blocker.mjs`.
- ✅ enforced by the engine-repo commit `0af77d6` (gold + blocker tool + the 8
  ACCENT_OVERRIDES, each verified to unblock its line).

## Liturgical accent notation is not the classical rule set (stress accents, 2026-10-08)

- **Goal:** add stress accents (the acute, `sanctificétur`) to the macronizer
  for Catholic prayer texts — the Latin SE 27176 use case. The top answer there
  is right: an LLM can't do this (quantity is lexicon + context, not
  generation), but our engine already has the quantities.
- **The rules are the liturgical books', not Allen & Greenough's.** Prototyped
  against gregorio-project/latin-ecclesiastic-accents (`corpus/missal/ordo/*`,
  CC0/public domain) and its `doc/accentuation-rules.md`:
  - words of ≤2 syllables take **no** written accent (A&G would accent dísyllables);
  - **muta cum liquida does NOT make position** in prose (`génitrix`,
    `ténebrae`; Option 3 of the doc, unlike the classical rule);
  - native `eu`/`ei` are **hiatus**, not diphthongs (`cé-re-us` → `céreus`,
    `fí-de-i` → `fídei`); only `ae au oe` are diphthongs;
  - the enclitic shift is automatic but grammatical: `-que`/`-ne`/`-ve` move the
    accent to the syllable before them (`rosáque`, `Filiúmque`) — and this is a
    **token-layer fact**, never guessed from letters, or `sanguine` would misfire.
- **Prototype-first paid off.** A throwaway Python prototype of the rules scored
  99.4% on the corpus before a line of TypeScript was written; it caught the
  coordinate pitfalls (æ-ligature expansion on both sides, `qu` glide) that
  would otherwise have been silent wrong accents in production.
- **What the gold revealed:** 1127/1140 = 98.86% agreement; all 13 remaining
  disagreements are documented classes — corpus self-inconsistencies (`Fílii`
  22× vs `Filii` 1×) and inherited wordlist reading-choice homographs
  (`pervénit` vs `pervĕnit`) that affect the macrons equally today. Pinned in
  `test/data/accent-failures-snapshot.json`, never silently tolerated.
- **Cross-cutting bug the feature forced out:** the tokenizer's word char class
  was ASCII `\w`, so `cælis` split into `c + æ + lis` and never hit the
  wordlist — invisible until now because the test corpus has no ligatures, but
  prayer texts are *set* with `æ`. Fixed to `\p{L}\p{M}` (Python parity), with
  the byte-identical parity test as the guard.
- **Marks combine:** stress is computed on the *displayed* form, so macrons +
  acute NFC-compose (`sānctificḗtur`) instead of the stress pass replacing the
  macronized text. An e2e test caught the first (wrong) version losing macrons.
- ✅ engine commits `42ffd27` + `d967a3d` + `f5f2dd0` + `c18fecf` (PR latin-macronizer-wasm#1);
  enforced by `npm run test:accent` (gold corpus, 98.86%, non-regression snapshot) and the
  engine jest suite (54). Site e2e in `e2e/macronizer.spec.js`.

## A double-marked vowel needs a font with mark-to-mark, not just text data (stress accents, 2026-10-08)

- **Symptom:** with stress accents on, `dīvī́sa` / `Aquītā́nī` showed the acute
  and macron **crossing into an X**. The output text was correct Unicode.
- **Root cause — the font, not the data.** Unicode has precomposed glyphs for
  macron+acute only on `e` and `o` (`ḗ ṓ`). On `a i u y` the sequence stays
  `ā`+U+0301, and whether the acute stacks *above* the macron or lands *on* it
  is a font feature (GPOS lookup type 6, MarkToMark). EB Garamond v1.001 — the
  macronizer's font — has only MarkToBase, so it draws the acute at the
  macron's height. Verified in the font tables (acute y 457–649 vs macron
  490–545, overlapping bands) and by rendering.
- **Fix:** the macronizer's Latin text (input, result, and the embedded PDF
  font) is now **Gentium Plus** (SIL OFL), which has MarkToMark and stacks the
  marks cleanly. Chosen over Charis SIL by the owner after a side-by-side
  preview of real output.
- **Method that made it decidable:** a throwaway preview page
  (`font_preview.html`) rendering the *same real engine output* in each
  candidate font at the actual result size (20px) plus high zoom, light and
  dark — the owner could see it rather than take a description on faith.
- ✅ site commit `ce987df` (PR #10); enforced by `e2e/macronizer.spec.js` — asserts the result element's
  computed family AND that the Gentium face actually loaded (`document.fonts.check`), so a
  404/fallback to a non-stacking font fails CI, not just a family-name regression.

## A grammar's rule needs corpus attestation — and the full corpus beats the gold set (stress accents, 2026-10-09)

- **The conformance check neither of us built:** the stress feature shipped
  with a 13-file Ordo Missae gold (98.86%) — which, it turns out, contains
  **no word** of the class that was broken. Feeding the engine A&G §§ 11–12's
  own examples (`denique`, `reliquus`, `aliquid`, `itaque`, `antequam`) caught
  it immediately: every one was accented on the wrong side of `qu`.
- **The bug:** `penultIsLong` counted the `u` of **qu** as a closing consonant,
  so dé-ni-que got the penult accent. A&G § 11 Note 3 says the opposite ("nor
  is the apparently consonantal u in qu, gu, su"), and the **full** Gregorio
  corpus (871 files — missal, antiphons, psalms, responsories, various,
  vulgate; not just the 13-file gold) is unambiguous: `dénique`, `réliqui` ×8,
  `áliquid` ×47, `útique` (Ps 54/57), `ítaque` (Adventus, Regula), `ántequam`,
  `úndique`. A second rule from the same page: a **consonantal i closes a
  syllable like x** (`alicúius`, `eiúsdem` ×6).
- **How it was verified without adding a flaky test:** a throwaway scanner over
  the full corpus (hymns excluded — the source says its own rule set can't do
  them; their accentuation is metrical): **97.74% → 97.93%, 27 fixed, 0
  regressions**. The scanner is a diagnostic, not a committed test; the
  counting rule is pinned by unit tests in `test/unit/stress.test.ts`.
- **Shadowed words are a recurring shape.** Where a whole-word wordlist row
  shadows a split (or the accent is lexical but the reading has no mark), the
  stress pass needs an explicit exception with a citation: added `cuique` →
  `cuíque` (the row has no length mark; Regula: "prout cuíque opus erat") and
  `tibine` → `tibíne` (tibi + -ne, A&G § 12 `tĭbĭ'ne`; the whole-word rows are
  unrelated tibinus forms, so the enclitic split never fires). Same pattern as
  `Iesus`/`Maria` — always with the corpus citation in the comment.
- **Testing hint:** the classic reference grammars are a free conformance
  battery — take every example in the relevant section and run it through. And
  when the tool's own gold corpus is small, diff the fix over the *upstream*
  corpus before believing "no regressions."
- ✅ engine commit `67feead` (PR latin-macronizer-wasm#1), site dist sync `8c18320` (PR #10);
  enforced by the new A&G §§ 11–12 describe block in `test/unit/stress.test.ts` (jest 54 → 58)
  plus the unchanged gold test (98.86%) and byte-identical parity test.

## A second-opinion review is a hypothesis generator, not an oracle (2026-10-09)

- **Context:** after the A&G § 11 fix, ran `/adv` (rotator second opinion) on
  the session. Two aliases (`DS`, `bunny`) were dead — Cline's free list had
  dropped them, the rotator silently substituted `upstage/solar-mini4`, and the
  served-model guard correctly refused both; `mimo`/`muse` timed out on the
  556K-char transcript, `muse` got through on retry. Alias table updated:
  `solar` added, `DS`/`bunny` removed, both files annotated with the dates.
- **The review made one wrong claim and one useful flag.** Wrong: "the `gu`
  carve-out in `penultIsLong` is a hack; glide u only when the next vowel isn't
  u" — tested literally, that rule makes `sequuntur` four nuclei and `equus`
  three (`[kw]` is a glide even before u). Not adopted. Useful: "same question
  for `argu-`; probe it." That probe found a real bug — `árguas`/`argúam`/
  `argúere` got no accent because the u in `arguō` is vocalic (the wordlist
  marks it: `argu^a_s`) while our syllabifier glided it unconditionally.
- **The method that worked:** treat each claim as a testable hypothesis. The
  wrong one cost one ten-line simulation to falsify; the right one surfaced a
  bug the 13k-word corpus scan had classified as "we placed none" without
  asking why. Corpus grep then confirmed: `árguas` ×7 / `árguam` ×2 / `argúet`
  ×2 / `argúere` ×2, and 0 `qu`-marked readings (the guard is safe).
- **Metrics a reviewer is right to ask for:** distinct-pair agreement (97.94%)
  understates real-world quality — token-weighted it is **99.24%**
  (125,041/125,999 occurrences), because the disagreements concentrate in
  low-frequency words. Report both; a high-frequency `angelis`-class miss
  counts 52× a hapax. And a real-pipeline run (tokenizer+tagger on 3 files:
  97.16%) sits between the harness and the committed gold — different numbers
  for different questions, never quote one as another.
- **A review that changes nothing is still worth the cost** — but only if each
  claim gets falsified or confirmed against the code BEFORE adopting it. This
  one changed a fix and cost one wrong-claim falsification.
- ✅ engine `fe3e23f` (+gu-marked-u fix, jest 59, scan 97.94%, token-weighted 99.24%);
  site dist `876b327`; M-029 in ISSUES.md.

## The right font is not enough for a PDF: pdf-lib never applies GPOS (2026-10-10)

- **Symptom:** after the Gentium switch, a user-reported export still showed
  `dīvī́sa` with the acute crossing the macron. The PDF **did** embed Gentium
  (verified by inflating its object streams — `GentiumPlus-<subset>`); so the
  assumption "embedded the stacking font → marks stack" was wrong.
- **Root cause:** pdf-lib draws text strictly left-to-right and **never applies
  the font's GPOS mark positioning**. NFC keeps U+0301 as a separate combining
  mark after a precomposed macron vowel on a/i/u/y, so it lands at the pen —
  `ī` ink tops at 1305 units (upm 2048), the acute spans 1047–1489 — and the
  ink bands overlap. `ḗ`/`ṓ` only look right because Unicode precomposes that
  whole stack into one glyph. Browsers stack via GPOS, which is why the screen
  was always fine and only the PDF broke.
- **Fix:** draw each combining mark as its own text object at the offsets
  fontkit lays out (`drawWord()` in `macronizer.html`; fontkit was already
  loaded for subsetting). Mark-free runs stay whole so ligatures (`f_i`) survive.
  The same-font-different-renderer gap also applies to any future canvas/server
  PDF path — check GPOS application whenever text rendering moves off the browser.
- **How it was proven:** content-stream inspection (the acute was inline in the
  word's `Tj` run vs a separate `Tm` raised ~2.5 pt), font metrics bands, and
  fontkit's layout output naming the required offset (ī + U+0301 → (+273,+360)).
- ✅ site `4b9ceaa`; enforced by the e2e "PDF export stacks the acute above the
  macron" (`e2e/macronizer.spec.js`) — inflates the exported PDF's content
  stream and requires a text object above the line baseline; replaying it
  against the user's broken PDF yields 0 raised marks (fails). M-030 in ISSUES.md.
- **Class sweep:** the IPA pages' PDF export (`scripts/pdf_export.js`, Voces
  font, same `page.drawText` approach) shares the root cause. Probed the worst
  stacked case in the goldens (Czech `ř` = r+U+031D+U+030A): the marks render
  legibly because their ink bands sit on opposite sides of the baseline (below
  + above) and don't collide — unlike macron+acute, which both live in the
  upper band. Left as-is; if an IPA case ever stacks TWO above-baseline marks,
  the same fontkit-offset treatment is needed there.

## A deduplicated word list filtered to your own lexicon cannot test the product (2026-10-11)

- **Symptom:** the stress gold test said 98.86% for weeks while the live page
  displayed the *lemma* in place of 12 prayer words (`effuget → effugo`, M-031).
  A moderator's "concerned about the 2-3%" comment forced a proper test.
- **Why the old test was blind:** it compared *distinct* words and skipped any
  word missing from macrons.txt — exactly the words that go to Morpheus, where
  the bug lived. It also called `applyStress` directly, so it never saw what the
  page renders. Parity was blind too (cruncher shimmed to 404 in Node).
- **Second blind spot:** position-only scoring passed 7 of the 12 wrong words —
  `irrádio` puts the acute on the same slot as `irrádiet`. Score **strict**:
  the displayed word must be the same word AND carry the accent in the right place.
- **Harness traps hit on the way, each faking a result:** reusing one page
  across texts read the previous text's stale render (61.7% fake score —
  clear `#resultText` before each run); aligning a whole text token-by-token
  drifts after one split word (align per line); scoring gold tokens taken
  from the de-accented line expects no accent anywhere (~52% for both tools).
  A result that makes two different tools score identically is a harness bug.
- **Rule:** an accuracy claim about the product needs the product path — the
  real page, every token of a real text in order, unknowns counted as misses —
  and the distinct-word harness stays a regression gate only. Fresh browser
  contexts also cannot see IndexedDB-persisted state; a parser fix needs a
  cache version bump (`EXTRAS_VERSION`) that such a test will never exercise.
- ✅ engine `45e7821` (unit `test/unit/morpheus.test.ts`) + site `793d5c8`
  (e2e smoke types `effuget Adae`). Prayer harness:
  `_sessions/2026-10-11-prayer-test/` (M-033).
- **Merging cancels Pullfrog's review.** PR #11 was merged while Pullfrog was
  still running (~17 min in, slow BYOK model); the app cancelled its run 8 s
  after the merge, so the PR shipped without its review. `gh pr checks` lists
  Pullfrog only as a pending check that later disappears — wait for every
  review bot to post (CodeRabbit AND Pullfrog), not just CI. Recovery:
  `gh run rerun <run-id>` reviews the merged PR (here: no new issues).

## 2026-11-20 — TTS: Microsoft's v2 handshake, `speak()` races, cache-key collisions

- **Edge TTS was down on every farm endpoint from about 2026-10-12.** Microsoft stopped
  accepting the old `Sec-MS-GEC` token (version prefix `1-`) at the synthesis WebSocket;
  `/voices` kept working, every `/tts` returned 500 ("WebSocket upgrade failed").
  Fixed SERVER-side: the Vercel proxy and the six Cloudflare workers now send the v2
  token (a port of rany2/edge-tts 7.3.1 `drm.py`, upstream PR #492), so nothing in
  `tts.js` had to change for that. The playbook, sources and a 60-second probe
  (`node e2e/tools/probe-tts.mjs`) live in the extension repo (`orthoepicus`,
  `docs/TTS.md`). When ALL endpoints fail identically while `/voices` works, suspect
  the upstream handshake before your own code, and search the rany2/edge-tts issues.
- **`StreamingTTS.speak()` had three client bugs** (found reviewing the extension's copy
  of this code, which forked from here; reproduced on this file by
  `scripts/tests/unit/tts_speak.test.js`, where 6 of the 7 tests fail on the old logic):
  1. The cache key kept only the ASCII letters of the first 50 characters, so for
     Russian / Ukrainian / Greek / ... the text part was empty and two different
     sentences of the same length shared one cached audio. `ttsCacheKey()` hashes the
     whole text (old entries are simply orphaned).
  2. `speak()` read `this.#currentAbortController` after awaits, and `stop()` nulls it.
     Here the abort controller is created BEFORE the 3-second request-spacing wait, so
     a `stop()` during that wait made the next line throw a TypeError; and a slow
     earlier speak could play over a newer one. Each call now holds a LOCAL controller
     and a per-call sequence number (`#speakSeq`) that `stop()` and every new speak bump.
  3. The 9 s per-worker timeout rejected but never aborted the request. Each request
     now runs on a child controller aborted by the timeout or by the parent speak.
- **Review caught a regression in my own timeout wrapper.** `#fetchWithTimeout` removed
  its parent-abort listener in `finally`, i.e. as soon as the response HEADERS arrived; but
  `speak()` reads the body (`response.blob()`) afterwards on the same child signal, so a
  `stop()` during the body download no longer aborted it, and a stalled body left `speak()`
  pending forever (the old shared signal did abort it). Found by CodeRabbit on PR #13 and
  confirmed by experiment (request not aborted, `speak()` pending). The listener now stays
  connected for the life of the call. The cancellation tests also synchronize on real
  checkpoints (`until(...)`, "body started") instead of fixed sleeps, and the
  spacing-delay test turns the cache off so a slow lookup cannot let it pass without
  exercising the wait. `fetch()` resolving does not mean the request is finished.
- **The extension's `scripts/tts_engine.js` is a fork, not a sync target**
  (`sync_from_site.cjs` does not copy it), so a fix to one copy has to be ported to the
  other by hand. Both now carry the same three fixes.
- Still open: the Vercel bearer token is hard-coded in `tts.js` (shared with the
  extension); its rotation is a coordinated change across three places and is tracked in
  the extension repo.
## 2026-10-17 — stress fixes (names, compounds, capitals)
- **Local `main` was stale; the branch was cut from it.** `git checkout -b x main`
  built the work on a commit four merges behind `origin/main`, and a patch
  written against the old `Stress.ts` silently did not apply (a `str.replace`
  that matched nothing — no error). `git fetch` and branch from `origin/main`;
  assert that every scripted replacement matched (`assert old in s`). The probe
  that exposed it: the new name lexicon changed nothing in `dist/`.
- **`git checkout -q -- .` in the site repo discarded the freshly synced
  `macronizer/dist`.** `sync-site.cjs` output is uncommitted until the end of the
  task; never "clean" the tree mid-task. Recovery: rerun `node sync-site.cjs`.
- **The engine's `dist/` is tracked and CRLF-normalised: `tsc` rewrites every file
  with LF, so `git status` shows ~25 `M dist/…` that changed nothing.** Stage only
  files with a real diff: `git diff --ignore-space-at-eol --numstat -- dist | awk
  '$1>0||$2>0{print $3}'`. (With an empty list `git checkout --` prints the
  status instead of restoring — harmless, but not a restore.)
- **A fix is judged by what it broke.** `_sessions/2026-10-11-prayer-test/before-after.py`
  diffs two corpus runs token by token; it found the one real regression of the
  compound pass (`unicuíque`, 3 tokens) that an accuracy percentage hid.
- **The name list's bare rows mean "accent on the capital first vowel" — or, for
  123 rows that start with a consonantal I (Iacob, Iudas, Iesse), nothing at all.**
  The first build wrote Íacob/Ísrael/Íoseph and the default mode scored 99.07%,
  BELOW the pre-fix 99.12%; the ON-mode before/after diff (190 tokens, 7 words)
  showed it in seconds. Run the diff for EVERY mode, not only the flattering one
  (the OFF diff looked clean). A list that looks like a lexicon can encode a
  typographic convention.
- **Wiring a lexicon into a rule engine: probe in the layer the user sees.** The
  Node probe (no Morpheus) gave `Ierúsalem` for the wrong reason; the page gave
  `Ierusálem` because Morpheus supplies a length mark. Test names in the browser.
- ✅ enforced by `test/unit/stress.test.ts` (engine) and the `stress accents` e2e.
