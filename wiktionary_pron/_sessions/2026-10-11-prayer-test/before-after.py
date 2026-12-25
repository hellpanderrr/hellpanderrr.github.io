"""Token-by-token comparison of two corpus runs (before / after a change).

Correctness uses the corpus scorer's criteria (corpus-analyze.py judge):
an output is correct only when it is present, its normalized base word
matches the gold's, and its acute positions match the gold's. Two earlier
versions compared acute position alone, which credited a wrong-word output
(e.g. page "Mádia" for gold "Mádian") as correct when its acute coincided,
understating the gain by 11 tokens (413 claimed vs 421 scorer-correct,
capitals off). Base-word normalization follows corpus-analyze.base():
strip acutes, expand ligatures, j->i. Outputs missing on either side are
never correct.

Examples are kept in separate worse/better maps: gold seen in both
directions (one token improved, another regressed) would otherwise
overwrite the regression example with the improvement one (PR #15 review).

Usage: python -I before-after.py BEFORE_DIR AFTER_DIR
"""
import glob
import json
import os
import re
import sys
import unicodedata as U
from collections import Counter

sys.stdout.reconfigure(encoding='utf-8')
ACUTE, LIG = '\u0301', ('\u00e6', '\u0153')
ROMAN = re.compile(r'^(?=[MDCLXVI])M*(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$')


def idx(s):
    out, i, last = [], 0, None
    for ch in U.normalize('NFD', (s or '').lower()):
        if U.combining(ch):
            if ch == ACUTE and last is not None:
                out.append(last)
            continue
        last = i
        i += 2 if ch in LIG else 1
    return tuple(out)


def base(s):
    s = U.normalize('NFC', U.normalize('NFD', s or '').replace(ACUTE, ''))
    return s.lower().replace(LIG[0], 'ae').replace(LIG[1], 'oe').replace('j', 'i')


def correct(out, gold):
    return out is not None and base(out) == base(gold) and idx(out) == idx(gold)


before_dir, after_dir = sys.argv[1], sys.argv[2]
worse, better = Counter(), Counter()
worse_example, better_example = {}, {}
total = 0
for f in sorted(glob.glob(os.path.join(before_dir, '*.json'))):
    a = json.load(open(f, encoding='utf-8'))
    b = json.load(open(os.path.join(after_dir, os.path.basename(f)), encoding='utf-8'))
    assert len(a['records']) == len(b['records']), f
    for ra, rb in zip(a['records'], b['records']):
        g = ra['gold']
        assert g == rb['gold']
        if g in {'V', 'R', 'N'} or ROMAN.match(g):
            continue
        total += 1
        ok_a, ok_b = correct(ra['ours'], g), correct(rb['ours'], g)
        if ok_a and not ok_b:
            worse[g] += 1
            worse_example[g] = (ra['ours'], rb['ours'])
        elif ok_b and not ok_a:
            better[g] += 1
            better_example[g] = (ra['ours'], rb['ours'])
print(f'tokens {total}: got worse {sum(worse.values())} ({len(worse)} words), got better {sum(better.values())} ({len(better)} words)')
print('\nGOT WORSE (gold: before -> after)')
for w, n in worse.most_common(60):
    print(f'  {n:4d}  {w}: {worse_example[w][0]} -> {worse_example[w][1]}')
print('\nGOT BETTER, top 25')
for w, n in better.most_common(25):
    print(f'  {n:4d}  {w}: {better_example[w][0]} -> {better_example[w][1]}')
