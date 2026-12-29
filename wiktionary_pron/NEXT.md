# Next

_Updated 2026-12-29 — branch fix/tts-backoff (site PR #17 open), main at 74c0f57 (PRs #14/#15/#16 merged + deployed)_

## State
PRs #14 (BG/BE/PT dictionaries), #15 (stress), #16 (Turkish: rules + phonemic-only Kaikki lexicon) merged and deployed live (verified assets 200). Workers synced: CF `workers/index.js` gained the MUID cookie, deployed to all six (canary-first), probe 7/7 (`12268f1` in edge-tts-vercel). PR #17 (TTS backoff/jitter/403-cooldown/Vercel-promotion/3-attempt budget + hardened browser e2e) is CI-green on `6e7af6c`, NOT merged.

## Open threads
- **Merge PR #17** (`fix/tts-backoff`), then deploy (`gh workflow run jekyll-gh-pages.yml --ref main`) and verify live TTS. Bots: Pullfrog clean on latest; CodeRabbit nitpick (extract shared lang set) skipped as pre-existing duplication.
- **Revoke the `edit_workers` Cloudflare token** after any further worker deploys (created for the Dec 29 rollout; Workers Scripts Edit scope).
- **User decision (M-038):** default of *Accent capitals* — ticked 99.34% / unticked 99.69%.
- Latin SE 27176, answer 27340: moderator cmw's "2-3% difference" comment still unanswered; user posts it.
- M-037 (187 real misses: reading choice/data, no rule), M-034, M-035, H-002/H-003/M-023m need owner decisions.
- SEO audit findings (2026-10-12 chat only): app under 35 URLs, home without title/description, missing breadcrumbs, `transcription/data.js` 404. Nothing changed yet.
- Custom domains + BIC-skip for the 6 TTS workers (panel fix #2): retires 1010 for non-browser clients; needs a domain on the CF account (~$0–10/yr). Not started.
- Extension fork `tts_engine.js` (orthoepicus): still pre-backoff client; port by hand if desired.

## Running / unfinished
- Local demo servers (ports 8993/8000) keep getting reaped under memory pressure — restart only on request: `python -m http.server 8993 --bind 127.0.0.1 --directory <worktree-root>`.
- Claude npm-global install is fragile: 7 locked running exes block updates; binary was repaired manually from a retained `.old` copy (2.1.354). Proper reinstall needs all sessions closed. Details in session chat 2026-12-25, not in repo.
- Prayer harness Accenteur copies: `F:/temp/lea/accenteur/`; raw corpus JSONs are GONE (dirs empty) — before/after txts cannot be regenerated.

## Don't redo
- **1010 ≠ rate limit, ≠ browser timeouts.** 1010 is UA-signature BIC (fix = descriptive client UA or custom domain + BIC skip; unfixable from inside a `workers.dev` worker). Browser timeouts were the worker→Microsoft leg + blind retries. See LESSONS 2026-12-29.
- **Worker constants were NOT stale** — `speech.platform.bing.com` + `2-143.0.3650.75` matches upstream master and synthesizes live. Don't chase a "7.4.3 sync" without evidence the host/pin changed.
- **Turkish lexicon is phonemic-only by design** (broad `/…/` spans only; narrow `[…]` dropped). Bracket-only words (e.g. `güzellik`) fall back to rules deliberately.
- **`güzellik` rules output is `/ɟy.zelˈlic/`**; the narrow `[ɟyzælːic]` is Wiktionary-only and intentionally not served.
- **`kâr`**: rules `/ˈcaɾ/` vs lexicon `/ˈcaːɾ/` — both correct at their layer; help page labels rules-only examples + `?dict=false`.
- Bare-lemma Morpheus lines echo typed word; distinct-word gold is a regression gate only; Gentium Plus for macron+acute stacking; one stress mode; `seipsum` split is Python-identical.
- `/adv`: `solar` times out on ~270K-char transcripts; `muse` works.
- Don't `git add -A` at the repo root (thousands of untracked scratch files).
- **Verify edits landed in the worktree you intend** (`git diff --stat` there) — this session's wrong-worktree edits passed green tests in the wrong tree three times.
