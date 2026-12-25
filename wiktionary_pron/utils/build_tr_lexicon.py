#!/usr/bin/env python3
"""Build utils/tr_lexicon.zip (flat {word: "/ipa/"} JSON) from Kaikki Turkish JSONL.

Source: https://kaikki.org/dictionary/Turkish/kaikki.org-dictionary-Turkish.jsonl
        (462,889,173 bytes; cached outside the repo by default at
         F:/projects/wiktionary_pron/kaikki_cache/kaikki-tr.jsonl; override with
         --source or KAIKKI_TR_JSONL).

Format decisions (matching the Lithuanian/Czech standard loaded by
scripts/lexicon.js -> lexicon_loader_worker.js -> JSON.parse -> Map):

* Flat JSON object with one member `lexicon.json`, deflated inside the zip.
* Values are slash-delimited IPA strings, e.g. "/ciˈtap/". Surrounding `[]` or
  `//` are stripped and re-wrapped in slashes; stress (ˈ, ˌ), syllable dots (.)
  and length (ː) are kept as-is. A sound string containing several delimited
  IPA spans (e.g. "/a/ [a]") yields one normalized IPA per span.
* Multiple distinct IPAs for the same word are comma-joined as "/a/,/b/" in
  the same string (the flat dict value is a string, as in lt_lexicon.zip),
  capped at 3 variants. Order: descending frequency across all senses; ties
  broken by preferring slash-delimited (broad phonemic) transcriptions over
  bracketed (narrow phonetic) ones, then by first appearance. Using frequency
  first keeps the most-attested pronunciation primary while the tie-break
  avoids leading with narrow allophones when a broad form is equally common.
* Keys are folded with Turkish-aware lowercasing (I -> ı, İ -> i, then
  lower). Plain lower() maps I -> i and İ -> i + U+0307, which poisoned the
  keys: "i" held the dotless-/ɯ/ value and "i̇stanbul" (with combining dot,
  71 keys) was unreachable from ASCII input. `lookupInLexicon`
  (scripts/utils.js) applies the identical fold for Turkish before lookup,
  so capitalized KIR / İSTANBUL resolve to kır / istanbul.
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

# Either /.../ or [...]; allow multiple delimited spans in one sounds[].ipa.
IPA_SPAN = re.compile(r"[/\[]([^/\[\]]+)[/\]]")


def normalize_ipa(raw):
    """Return [(ipa, is_broad)] from a raw IPA field. is_broad = slash-delimited."""
    if not isinstance(raw, str) or not raw.strip():
        return []
    raw = raw.strip()
    out = []
    for m in IPA_SPAN.finditer(raw):
        ipa = m.group(1).strip().strip("/[]").strip()
        if not ipa or "<" in ipa or ">" in ipa:
            continue
        out.append((ipa, raw[m.start()] == "/"))
    if not out:
        # Unbalanced or undelimited: strip outer delimiters if paired.
        body = raw
        broad = body.startswith("/")
        if len(body) >= 2 and body[0] in "/[" and body[-1] in "/]":
            body = body[1:-1]
        ipa = body.strip().strip("/[]").strip()
        if ipa and "<" not in ipa and ">" not in ipa:
            out.append((ipa, broad))
    return out


def word_ok(word):
    if not word or any(ch.isspace() for ch in word):
        return False
    return all(ch in ALLOWED_WORD_CHARS for ch in word)


def build(source, output):
    counts = collections.Counter()
    # word -> ipa -> [count, first_seen_index, is_broad]
    per_word = collections.defaultdict(lambda: collections.defaultdict(list))
    all_words = set()
    ipa_words = set()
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
            # Collect broad/narrow flag alongside frequency, keeping sound order.
            ipa_count = 0
            for sound in sounds:
                if not isinstance(sound, dict):
                    continue
                raw = sound.get("ipa")
                if not isinstance(raw, str) or not raw.strip():
                    continue
                for ipa, is_broad in normalize_ipa(raw):
                    slot = per_word[key][ipa]
                    if not slot:
                        slot.extend([0, order, 1 if is_broad else 0])
                    slot[0] += 1
                    order += 1
                    ipa_count += 1
            if ipa_count == 0:
                counts["no_ipa"] += 1
            else:
                ipa_words.add(word)

    counts["distinct_words_total"] = len(all_words)
    counts["distinct_words_with_ipa"] = len(ipa_words)
    counts["words_with_ipa_before_ipa_filter"] = len(per_word)

    lexicon = {}
    for key, variants in per_word.items():
        ranked = sorted(
            variants.items(),
            key=lambda item: (-item[1][0], -item[1][2], item[1][1]),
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
