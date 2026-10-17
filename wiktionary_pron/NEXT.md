# Next

_Updated 2026-10-17 — branch fix/accent-general (site) + fix/accent-general (engine), PRs not yet opened_

## State
Four general stress fixes built, tested and re-measured on the full corpus
(73,755 tokens, same scorer): books-match **99.69%** with *Accent capitals* off,
**99.07%** on (default), Accenteur 99.19% (was 99.12% / 99.19%). Names lexicon
(`StressNames.ts`, BrRoman/vulgate MIT), compounds stressed whole, capital-initial
option, Roman numerals, page shows the engine's aligned text (M-032, M-036 fixed).
Green: engine jest 81/81, parity EXACT, site e2e macronizer 5/5 + editing/popup 16/16
+ exports 2/2. Results: `_sessions/2026-10-11-prayer-test/FINDINGS.md` ("Fixes and re-measure").

## Open threads
- Open the two PRs (engine `fix/accent-general` 3 commits; site same branch name),
  wait for CodeRabbit AND Pullfrog, then merge engine first, then site; deploy with
  `gh workflow run jekyll-gh-pages.yml --ref main`; verify live.
- **User decision (M-038):** default of *Accent capitals* — ticked = documented
  convention (99.07%), unticked = the books' (99.69%).
- Latin SE 27176, answer 27340: moderator cmw's "2-3% difference" comment is still
  unanswered. Honest framing: on par on accent position (now ours 99.07-99.69 vs
  Accenteur 99.19), ours stronger on ambiguous/unknown words. User posts it.
- M-037: what is left (187 real misses) is reading choice and wordlist data — no rule.
- M-034 `filterAccents`, M-035; ISSUES H-002, H-003, M-023m still need owner decisions.
- SEO audit (Ahrefs + Bing CSV + breadcrumbs): findings in the 2026-10-12 chat only —
  app page served under 35 URLs, home page without title/description, visible
  breadcrumbs missing, `transcription/data.js` 404. Nothing changed yet.

## Running / unfinished
- `python -m http.server 8000 --bind 127.0.0.1` from the repo root (restarted 2026-10-17;
  the 10-11 server was gone). Before killing, confirm
  the PID still owns port 8000:
  `Get-NetTCPConnection -LocalPort 8000 -State Listen` → `OwningProcess`.
- Deploys are manual: `gh workflow run jekyll-gh-pages.yml --ref main`.
- Prayer harness + findings: `_sessions/2026-10-11-prayer-test/`; it reads the
  Accenteur copies from `F:/temp/lea/accenteur/` (re-fetch steps in FINDINGS.md).
- Not yet seen in a real browser: the stale-row clear on a RETURNING visit
  (only unit-tested). Check in your own Chrome: console line
  `stored Morpheus analyses are stale, clearing them`, then `effuget` → `effuget`.

## Don't redo
- **Bare-lemma Morpheus lines echo the typed word** (Python postags.py 426-436);
  `EXTRAS_VERSION` clears old rows. Pinned: `test/unit/morpheus.test.ts`, e2e.
- **Distinct-word gold (98.86%) can't see Morpheus words or wrong-word output** —
  it's a regression gate; accuracy claims come from the full-prayer test, strict.
- **Gentium Plus** + manual mark drawing in the PDF (pdf-lib ignores GPOS, M-030).
- **qu/gu counting**, **one stress mode** (no classical/ecclesiastical switch).
- **`seipsum` split** is Python-identical (dividenda on an OOV compound) — not a bug.
- `/adv`: `solar` times out on ~270K-char transcripts; `muse` works.
- Don't `git add -A` at the repo root (2,416 untracked scratch files).
- e2e: Playwright chromium was installed 2026-10-17 (`npx playwright install chromium`);
  the default config now works. `playwright.chrome.config.js` uses installed Chrome.
