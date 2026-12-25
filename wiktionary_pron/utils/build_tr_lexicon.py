#!/usr/bin/env python3
"""Build utils/tr_lexicon.zip (flat {word: "/ipa/"} JSON) from Kaikki Turkish JSONL.

Source: https://kaikki.org/dictionary/Turkish/kaikki.org-dictionary-Turkish.jsonl
        (462,889,173 bytes; cached outside the repo by default at
         F:/projects/wiktionary_pron/kaikki_cache/kaikki-tr.jsonl; override with
         --source or KAIKKI_TR_JSONL).

Format decisions (matching the Lithuanian/Czech standard loaded by
scripts/lexicon.js -> lexicon_loader_worker.js -> JSON.parse -> Map):

* Flat JSON object with one member `lexicon.json`, deflated inside the zip.
* **Phonemic only.** Values are slash-delimited broad IPAs (`/…/`). Narrow
  bracketed transcriptions (`[…]`) are DROPPED entirely: Wiktionary lists
  phonemic and phonetic side by side (`IPA: /ciˈtap/, [cʰiˈt̪ʰa̠p]`), and
  the site's Turkish form is Phonemic — mixing the two in one cycling list
  (the first build did this) shows dental diacritics as pseudo-variants.
  Words attested ONLY in brackets (`güzellik` `[ɟyzælːic]`) are omitted and
  fall back to the Lua rules (`/ɟy.zelˈlic/`). Counts below track both.
* Multiple distinct broad IPAs for the same word are comma-joined as
  "/a/,/b/" (the flat dict value is a string, as in lt_lexicon.zip),
  capped at 3 variants, ordered by descending frequency across senses,
  ties by first appearance.
* Keys are folded with Turkish-aware lowercasing (I -> ı, İ -> i, then
  lower). Plain lower() maps I -> i and İ -> i + U+0307, which poisoned the
  keys: "i" held the dotless-/ɯ/ value and "i̇stanbul" (with combining dot,
  71 keys) was unreachable from ASCII input. `lookupInLexicon`
  (scripts/utils.js) applies the identical fold for Turkish before lookup,
  so capitalized KIR / İSTANBUL resolve to kır / istanbul. The zip filename
  is the chunk-store version key, so rebuilding invalidates stale chunks.
* Word keys outside the Turkish alphabet + âîû and keys containing whitespace
  are dropped: sanitize() keeps letters/marks/hyphen/apostrophe and lookup is
  single-token, so multiword and non-Turkish-script keys are unreachable dead
  weight. Foreign-looking single words in Turkish spelling are deliberately
  KEPT — this is a lookup cache, not a vocabulary whitelist.
* IPA containing '<' or '>' (HTML tags) or empty after normalization is dropped.
"""

import argparse
import collections
import json
import os
import re
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_SOURCE = Path(
    os.environ.get(
        "KAIKKI_TR_JSONL",
        "F:/projects/wiktionary_pron/kaikki_cache/kaikki-tr.jsonl",
    )
)
DEFAULT_OUTPUT = HERE / "tr_lexicon.zip"

MAX_VARIANTS = 3

# Turkish alphabet (both cases) plus circumflexed vowels âîû / ÂÎÛ.
ALLOWED_WORD_CHARS = frozenset(
    "abcçdefgğhıijklmnoöprsştuüvyz"
    "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ"
    "âîûÂÎÛ"
)

# Slash-delimited (broad phonemic) spans only. Bracketed (narrow phonetic)
# spans are ignored: the site's Turkish form is Phonemic.
BROAD_SPAN = re.compile(r"/([^/\[\]]+)/")


def normalize_broad(raw):
    """Return cleaned broad-phonemic IPA strings from a raw IPA field."""
    if not isinstance(raw, str) or not raw.strip():
        return []
    out = []
    for m in BROAD_SPAN.finditer(raw):
        ipa = m.group(1).strip()
        if not ipa or "<" in ipa or ">" in ipa:
            continue
        out.append(ipa)
    return out


def word_ok(word):
    if not word or any(ch.isspace() for ch in word):
        return False
    return all(ch in ALLOWED_WORD_CHARS for ch in word)


def build(source, output):
    counts = collections.Counter()
    # key -> ipa -> [count, first_seen_index]
    per_word = collections.defaultdict(lambda: collections.defaultdict(list))
    all_words = set()
    order = 0

    with open(source, "r", encoding="utf-8") as fh:
        for line in fh:
            counts["sense_lines"] += 1
            line = line.strip()
            if not line:
                counts["blank_lines"] += 1
                continue
            try:
                sense = json.loads(line)
            except json.JSONDecodeError:
                counts["bad_json"] += 1
                continue

            word = sense.get("word")
            if isinstance(word, str) and word:
                all_words.add(word)

            sounds = sense.get("sounds")
            if not sounds:
                counts["no_sounds"] += 1
                continue

            word = sense.get("word")
            if not isinstance(word, str) or not word:
                counts["bad_word"] += 1
                continue
            if not word_ok(word):
                counts["dropped_word_chars_or_spaces"] += 1
                continue

            key = word.replace("I", "ı").replace("İ", "i").lower()
            ipa_count = 0
            for sound in sounds:
                if not isinstance(sound, dict):
                    continue
                raw = sound.get("ipa")
                if not isinstance(raw, str) or not raw.strip():
                    continue
                for ipa in normalize_broad(raw):
                    slot = per_word[key][ipa]
                    if not slot:
                        slot.extend([0, order])
                    slot[0] += 1
                    order += 1
                    ipa_count += 1
            if ipa_count == 0:
                counts["no_broad_ipa"] += 1
            else:
                counts["senses_with_broad_ipa"] += 1

    counts["distinct_words_total"] = len(all_words)
    counts["words_with_broad_ipa_before_collapse"] = len(per_word)

    lexicon = {}
    for key, variants in per_word.items():
        ranked = sorted(
            variants.items(),
            key=lambda item: (-item[1][0], item[1][1]),
        )
        chosen = [ipa for ipa, _ in ranked[:MAX_VARIANTS]]
        chosen = ["/" + ipa + "/" for ipa in chosen if ipa]
        if not chosen:
            counts["dropped_empty_ipa"] += 1
            continue
        lexicon[key] = ",".join(chosen)

    payload = json.dumps(lexicon, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        info = zipfile.ZipInfo("lexicon.json", date_time=(1980, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        zf.writestr(info, payload, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

    counts["distinct_words_kept"] = len(lexicon)
    counts["multi_variant_words"] = sum(1 for v in lexicon.values() if "," in v)
    print(f"source: {source}")
    print(f"output: {output}")
    for k, v in counts.items():
        print(f"  {k}: {v}")
    print(f"  zip_size_bytes: {output.stat().st_size}")
    print(f"  lexicon_json_bytes: {len(payload)}")
    return lexicon, counts


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    ap.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = ap.parse_args()
    build(args.source, args.output)


if __name__ == "__main__":
    main()
