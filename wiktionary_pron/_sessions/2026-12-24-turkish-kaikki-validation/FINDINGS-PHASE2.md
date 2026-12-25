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

> **Amendment 2026-12-25 — phonemic only.** The first build kept narrow
> bracketed transcriptions `[…]` as cycling variants next to broad `/…/`
> forms (Wiktionary lists both: `IPA: /ciˈtap/, [cʰiˈt̪ʰa̠p]`). The site's
> Turkish form is Phonemic, so mixing levels in one click-cycle is wrong —
> the narrow forms also render as cramped pseudo-small text. The builder
> now keeps **broad `/…/` spans only**; bracket-only words (1,799 in the
> earlier count, e.g. `güzellik` `[ɟyzælːic]`) drop to rules fallback.
> Numbers below are the amended build; the original counts are preserved
> in the amendment note at the end.

## Build counts

| item | count |
|---|---|
| total sense lines | 46,254 (42,452 distinct word strings; 462,889,173 bytes) |
| sense lines with no `sounds` | 26,521 |
| sense lines with `sounds` but no **broad** `/…/` IPA | 2,358 (narrow-only or no IPA) |
| sense lines dropped: word has spaces or chars outside Turkish alphabet + âîû | 2,388 |
| sense lines with `bad_json` / `bad_word` | 0 / 0 |
| distinct keys with ≥1 broad IPA (before Turkish-fold collision) | 12,844 |
| **distinct words kept (Turkish-folded keys)** | **12,844** |
| multi-variant words (comma-joined broad forms, max 3) | 1,219 (9.5%) |
| empty/disallowed-IPA drops after normalization | 0 (`<`/`>`: 0 in this dump) |
| `lexicon.json` / `tr_lexicon.zip` size | 372,830 B / **139,126 B** (136 KB, deflated, single member) |

**Normalization & key decisions.** Only slash-delimited broad spans are kept
(`BROAD_SPAN = /([^/\[\]]+)/`); bracketed narrow spans are dropped. Stress
`ˈ`/`ˌ`, syllable `.` and length `ː` preserved. Multiple distinct broad IPAs
per word are comma-joined (`/a/,/b/`, max 3), ordered by descending frequency
across senses, ties by first appearance. Keys use Turkish-aware folding
(`I→ı`, `İ→i`, then lower; PR #16 review fix) in the builder and identically
in `lookupInLexicon` + chunk prefetch, so `KIR → kır`, `İSTANBUL → istanbul`.
Multiword/apostrophe keys are dropped as unreachable. Foreign-looking single
words in Turkish spelling are **deliberately NOT filtered out**.

## Engine comparison (re-run of `validate.mjs`, 937 sampled words)

Ran `get_ipa_no_cache(word, "Turkish;Default;Phonemic")` with
`globalThis.lexicon.Turkish` populated from the zip, and compared against
`kaikki_sample.json` / `validation_raw.json` (rules-only).

| metric | value |
|---|---|
| sampled words found in lexicon | **803/937 (85.7%)** |
| sampled words falling back to rules | **134/937 (14.3%)** |
| found words where engine returned the `dictRecord` verbatim | **803/803 (100%)** |
| exact match, first variant vs Kaikki sample (incl. stress / ignoring stress & dots) | **800/803 (99.6%)** / **801/803 (99.8%)** |
| exact match, **any** comma-joined broad variant vs Kaikki sample (incl. / ignoring stress) | **803/803 (100%)** / **803/803 (100%)** |
| exact match, full engine output string vs Kaikki first value | 733/803 (91.3%) — found words with comma-joined variants intentionally include alternatives |
| rules fallback output identical to rules-only run | **130/134 (97.0%)** — 4 narrow-only words now get rules output instead of their old narrow lexicon value |
| throws / status != success | 0 / 0 |

**Divergence classes (hand-verified).** The first-variant differences
(`bir`, `Yeter`, `Çakır`, and `he` under stress) are all multi-variant entries
where frequency ranking promoted another attested variant ahead of the one
`kaikki_sample.json` took (first `sounds[].ipa`); the sample's value is still
present in the comma-joined string for all 4. The 77 fallback words are
mostly suffix entries (`-kun`, `-er`, `-a`), proper names and foreign words
without a valid lexicon key — their output is byte-identical to the rules-only
validation, confirming rules fallback is intact.

**Not hand-verified.** No full-corpus IPA accuracy audit was performed; the
937-word sample is the same range sample used in `FINDINGS.md`, so its
85.7% coverage is sample-specific, not a claim about the whole 42k-word
dictionary. Narrow-only words (57 of the 134 fallbacks) now use rules
output, which may differ from their Wiktionary narrow form on detail.

## Spot-check (unzipped `lexicon.json`, lookup semantics)

| word | lookup key | value |
|---|---|---|
| kitap | `kitap` | `/ciˈtap/` |
| ev | `ev` | `/ˈev/` |
| güzel | `güzel` | `/ɟyˈzel/` |
| dağ | `dağ` | `/ˈdaː/` |
| kâr | `kâr` | `/ˈcaːɾ/` |
| araba | `araba` | `/ɑ.ɾɑ.ˈbɑ/` |
| okul | `okul` | `/oˈkuɫ/` |
| İstanbul | `istanbul` | `/isˈtan.buɫ/,/isˈtam.buɫ/,/ɯsˈtan.buɫ/` |
| hâl (circumflex) | `hâl` | `/hal/` |
| günahkâr (ğ + circumflex) | `günahkâr` | `/ɟy.nahˈcaɾ/` |
| güzellik (narrow-only `[ɟyzælːic]`) | — | *(absent → rules `/ɟy.zelˈlic/`)* |

**Caveats to flag.** (1) Values include slashes (`/…/`), matching
lt_lexicon.zip; the display layer strips them (`processGermanIpa`) and cycles
comma-joined variants via `all_values`. (2) Turkish-aware folding resolves
`İSTANBUL`/`istanbul`/`Istanbul`-style inputs to the same key (wave-1 fix).
(3) 12,844 keys is ~30.3% of the 42,452 distinct words in this dump — the
rest have no broad IPA (narrow-only or none) or were dropped as
multiword/non-Turkish keys; the hit rate is on the IPA-bearing sample.

**Original build (superseded).** 14,356 keys incl. narrow variants (2,278
multi-variant, 160 KB zip); sample hit 860/937; spot values included
`kitap → /ciˈtap/,/cʰiˈt̪ʰa̠p/`, `güzellik → [ɟyzælːic]` re-wrapped. Kept for
the audit trail; do not rebuild from it.
