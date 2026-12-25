"""Held-out test for a corpus-mined exceptions list.

An exception 'word -> accent position' is mined from the TRAIN sections only
and scored on the held-out section (leave-one-section-out over the 7 sections:
a section is a different book, so a text duplicated across files stays on one
side of the split). Mining rule: in train, the word's books-accent is the same
in >= SHARE of its occurrences, and our output missed it >= MIN_MISS times.
Effect on the held-out section, per token of an exception word: it becomes
correct if the exception equals the books' accent, wrong otherwise (it also
overrides tokens we already had right).

Miss counting during mining uses TRAIN-side information only. Two earlier
versions judged train tokens with corpus-analyze.judge(), whose majority
vote (patterns) is computed over ALL records including the held-out section
— gold leakage into the mining step. judge() is still used below to score
the TEST section (that is measurement on held-out data, not training), but
`miss` here is a local strict check: output present, base word matches,
acute positions differ — no majority, no held-out data.

Usage: python -I mine-exceptions.py OUT_DIR   (a corpus-run.mjs output dir,
capitals off, so the capital convention does not mask word-level misses)
"""
import importlib.util
import os
import sys
from collections import Counter, defaultdict

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('ca', os.path.join(HERE, 'corpus-analyze.py'))
ca = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ca)
recs, idx, judge, base = ca.recs, ca.idx, ca.judge, ca.base

SHARE = 0.9


def key(r):
    return (base(r['gold']), r['gold'][:1].isupper())


def train_miss(r):
    """Strict train-only miss: present, same base word, acute differs."""
    out = r.get('ours')
    if out is None or base(out) != base(r['gold']):
        return False
    return idx(out) != idx(r['gold'])


def mine(train, min_miss):
    occ = defaultdict(Counter)
    miss = Counter()
    for r in train:
        occ[key(r)][idx(r['gold'])] += 1
        if train_miss(r):
            miss[key(r)] += 1
    out = {}
    for k, n in miss.items():
        if n < min_miss:
            continue
        (pos, c), = occ[k].most_common(1)
        if c / sum(occ[k].values()) >= SHARE:
            out[k] = pos
    return out


sections = sorted({r['section'] for r in recs})
for min_miss in (1, 2, 3):
    gained = lost = n_exc = tested = 0
    detail = []
    for held in sections:
        train = [r for r in recs if r['section'] != held]
        test = [r for r in recs if r['section'] == held]
        exc = mine(train, min_miss)
        n_exc += len(exc)
        tested += len(test)
        g = l = 0
        for r in test:
            k = key(r)
            if k not in exc:
                continue
            # An exception only moves the acute: it cannot create a missing
            # output or repair a different base word. Credit it only when
            # the output is present and its base matches the gold (PR #15
            # review: ours=None via the dropped-span path must not count
            # as "fixed").
            out = r.get('ours')
            eligible = out is not None and base(out) == base(r['gold'])
            old_ok = judge(r, 'ours') is None
            new_ok = eligible and idx(r['gold']) == exc[k]
            if new_ok and not old_ok:
                g += 1
            elif old_ok and not new_ok:
                l += 1
                detail.append((r['gold'], r['ours'], held))
        gained += g
        lost += l
    print(f'min_miss>={min_miss}: avg {n_exc / len(sections):.0f} exceptions per fold | held-out tokens {tested}: '
          f'+{gained} fixed, -{lost} broken, net {gained - lost:+d} = {100 * (gained - lost) / tested:+.3f} points')
    if min_miss == 2 and detail:
        print('   broken by an exception:', Counter(d[0] for d in detail).most_common(8))

# the list a full-corpus mine would give (min_miss=2): what to review by hand
final = mine(recs, 2)
print(f'\nfull-corpus candidates (min_miss=2): {len(final)} words')
