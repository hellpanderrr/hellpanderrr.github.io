# Turkish Phase-2 Kaikki lexicon — build & validation (2026-12-24)

**Question.** Can a flat {word: "/ipa/"} lexicon built from Kaikki Turkish data
be loaded through the standard `scripts/lexicon.js` path and replace rules for
words Wiktionary has attested, without breaking rules fallback for the rest?

**Source / scratch.** Downloaded in full to
`F:/projects/wiktionary_pron/kaikki_cache/kaikki-tr.jsonl` (462,889,173 bytes,
HTTP 200, ETag `"6ae521d5-1b9720d5"`). This is **outside both git repos** so
the 463 MB raw JSONL is never committed; `_sessions/` is not gitignored.
Build script: `utils/build_tr_lexicon.py` (tracked, deterministic zip).
Validator harness: `validate_phase2.mjs` in this directory (reads
`utils/tr_lexicon.zip` via local-file-header + `inflateRawSync`, then
`JSON.parse` -> `Map`, matching `lexicon_loader_worker.js` and `loadLexicon()`).

## Build counts

| item | count |
|---|---|
| total sense lines | 46,254 (42,452 distinct word strings; 462,889,173 bytes) |
| sense lines with no `sounds` | 26,521 |
| sense lines with `sounds` but no non-empty `ipa` | 663 |
| sense lines dropped: word has spaces or chars outside Turkish alphabet + âîû | 2,388 |
| sense lines with `bad_json` / `bad_word` | 0 / 0 |
| distinct word strings with ≥1 usable IPA (before lowercase collision) | 14,550 |
| **distinct words kept (lowercase keys)** | **14,356** (194 case-fold collisions) |
| multi-variant words (comma-joined, max 3) | 2,278 (15.9%) |
| empty/disallowed-IPA drops after normalization | 0 (`<`/`>`: 0 in this dump) |
| `lexicon.json` / `tr_lexicon.zip` size | 437,391 B / **163,911 B** (160 KB, deflated, single member) |

**Normalization & key decisions.** Surrounding `[]` or `//` stripped and
re-wrapped in `/.../`; stress `ˈ`/`ˌ`, syllable `.` and length `ː` preserved.
Multiple distinct IPAs per word are comma-joined (`/a/,/b/`, max 3), ordered
by descending frequency across senses with ties preferring slash (broad)
over bracket (narrow) forms, then first appearance. Keys are `word.lower()`,
never Title-case: `lookupInLexicon` tries exact then `.toLowerCase()` only.
Python `str.lower()` and JS `toLowerCase()` agree on `İ` -> `i` + U+0307, so
capitalized `İstanbul` resolves to key `i̇stanbul`. Multiword and
apostrophe-containing keys (e.g. `Kur'an`) are dropped as unreachable or
outside the allowed alphabet. Narrow bracketed `[...]` transcriptions are
kept as secondary variants (they carry real Wiktionary data and match the
lt_lexicon.zip standard of retaining fine phonetic marks). Foreign-looking
single words in Turkish spelling are **deliberately NOT filtered out** — the
lexicon is a lookup cache, not a vocabulary whitelist, so an attested
foreign word's IPA is preferable to rules guessing on it.

## Engine comparison (re-run of `validate.mjs`, 937 sampled words)

Ran `get_ipa_no_cache(word, "Turkish;Default;Phonemic")` with
`globalThis.lexicon.Turkish` populated from the zip, and compared against
`kaikki_sample.json` / `validation_raw.json` (rules-only).

| metric | value |
|---|---|
| sampled words found in lexicon | **860/937 (91.8%)** |
| sampled words falling back to rules | **77/937 (8.2%)** |
| found words where engine returned the `dictRecord` verbatim | **860/860 (100%)** |
| exact match, first variant vs Kaikki sample (incl. stress / ignoring stress & dots) | **856/860 (99.5%)** / **857/860 (99.7%)** |
| exact match, **any** comma-joined variant vs Kaikki sample (incl. stress / ignoring stress & dots) | **859/860 (99.9%)** / **860/860 (100%)** |
| exact match, full engine output string vs Kaikki first value | 732/860 (85.1%) — 128 found words have comma-joined variants, so the string intentionally includes alternatives |
| rules fallback output identical to rules-only run | **77/77 (100%)** |
| throws / status != success | 0 / 0 |

**Divergence classes (hand-verified).** The 4 first-variant differences
(`bir`, `Yeter`, `Çakır`, and `he` under stress) are all multi-variant entries
where frequency ranking promoted another attested variant ahead of the one
`kaikki_sample.json` took (first `sounds[].ipa`); the sample's value is still
present in the comma-joined string for all 4. The 77 fallback words are
mostly suffix entries (`-kun`, `-er`, `-a`), proper names and foreign words
without a valid lexicon key — their output is byte-identical to the rules-only
validation, confirming rules fallback is intact.

**Not hand-verified.** No full-corpus IPA accuracy audit was performed; the
937-word sample is the same range sample used in `FINDINGS.md`, so its
91.8% coverage is sample-specific, not a claim about the whole 42k-word
dictionary. Kaikki's `[...]` narrow transcriptions are included as variants
and may differ from broad phonemic rules on stress/length/vowel quality.

## Spot-check (unzipped `lexicon.json`, lookup semantics)

| word | lookup key | value |
|---|---|---|
| kitap | `kitap` | `/ciˈtap/,/cʰiˈt̪ʰa̠p/` |
| ev | `ev` | `/ˈev/` |
| güzel | `güzel` | `/ɟyˈzel/,/ɟyˈz̪æl̠̊ʲ/` |
| dağ | `dağ` | `/ˈdaː/,/ˈd̪ɑː/` |
| kâr | `kâr` | `/ˈcaːɾ/` |
| araba | `araba` | `/ɑ.ɾɑ.ˈbɑ/` |
| okul | `okul` | `/oˈkuɫ/,/o̞ˈkuɫ̪/` |
| İstanbul | `i̇stanbul` (`i` + U+0307) | `/isˈtan.buɫ/,/isˈtam.buɫ/,/ɯsˈtan.buɫ/` |
| hâl (circumflex) | `hâl` | `/ˈhal/,/haːˈli/` |
| günahkâr (ğ + circumflex) | `günahkâr` | `/ɟy.nahˈcaɾ/,/ɟy.nah.caːˈɾɯ/` |

**Caveats to flag.** (1) Values include slashes (`/…/`), matching
lt_lexicon.zip; callers expecting a bare IPA string must strip them or cycle
comma-joined variants via `all_values`. (2) `İstanbul` matches only from the
dotted capital `İ`; typed lowercase `istanbul` (plain ASCII `i`) does not
match key `i̇stanbul` and falls back to rules, because Kaikki has no IPA for
the ASCII-`I` headword `Istanbul`. (3) 14,356 keys is ~33.8% of the 42,452
distinct words reported for this dump by the earlier FINDINGS.md sampling —
the difference is words whose Kaikki senses have no `sounds[].ipa` plus
dropped multiword/non-Turkish keys; the 91.8% sample hit rate is on the
IPA-bearing sample, not on arbitrary Turkish vocabulary.
