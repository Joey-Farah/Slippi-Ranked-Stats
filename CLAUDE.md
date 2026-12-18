# Claude Code Instructions — Slippi Ranked Stats

Read `docs/dev_notes.md` at the start of each session; it's the cross-session handoff document. Per-release detail is in `docs/release-history.md`.

## Commits

Don't add Co-Authored-By, Signed-off-by, or any line naming Claude or an Anthropic address to a commit. It puts Claude in the GitHub contributor list, and removing it means recreating the branch and waiting a day for GitHub's cache to clear.

## Cloudflare D1: don't burn the shared read budget

The account is on the free plan: 5,000,000 D1 rows read per day, shared by every database (`srs-telemetry`, `srs-billing`, `srs-billing-staging`), reset 00:00 UTC. Past the cap every D1 request errors, which takes down live card billing (Premium sign-in and renewals). On 2026-10-15 one ad-hoc self-join over ~27k telemetry rows read 4.9M rows, 98% of the day.

- Don't run analysis queries against remote D1. Pull the data once (`SELECT * FROM events`, or `wrangler d1 export`), then analyse it locally in SQLite.
- Against remote D1, run only single-table, filtered queries with `LIMIT`: no self-joins, no `IN (SELECT …)` or correlated subqueries, no CTEs that rescan a table.
- If unsure of a cost, check `npx wrangler d1 insights <db> --timePeriod 1d --sort-by reads` afterwards and stop if reads are climbing.

## Product decisions (don't re-litigate)

- Set Grading and the OBS Live Stats Overlay are Premium (`$isPremium`), not dev-only.
- The Notes tab is free for everyone (decided 2026-08-04); `Notes.svelte` gets no `PremiumGate`. Notes are never on the OBS overlay.
- No ranked/unranked mode indicator on the overlay or live card; Joey rejected it. The unranked session timer stays off the overlay for the same reason.
- The overlay is a Local-file OBS Browser Source on purpose; Joey rejected a localhost-URL source.
- Dev builds talk to the staging billing worker, release builds to production (`BILLING_URL`, `PASS_PUBLIC_KEY` switch on `import.meta.env.DEV`).
- Release notes: short and plain, say what changed, nothing alarming. Benchmark releases must credit "Data from Lunar Melee (lunarmelee.com)".
- Discuss the approach before building anything that touches grade-history persistence or Premium gating.

## Traps that have bitten before

- Never release a stat-definition change without running `scripts/run_rescan.py` first; new stats against old benchmarks skew every grade. `scripts/test_parity.py` is the contract between the two parsers; keep it green on any stat-logic change.
- Read replays for stats with `read_game()`, never `peppi.read_slippi()` (it keeps netplay rollback frames).
- An unranked/direct `match_id` is the whole connection (up to 62 games), a ranked one is one set. Never sum sets with games.
- Never derive losses as `total - wins`; quit-outs aren't losses. Use `src/lib/outcome.ts`.
- Always pass `delayMs` to `watch()` from `@tauri-apps/plugin-fs`; the default is a 2 s debounce.
- Never put CSS `zoom` on an ancestor of an ECharts chart; the pointer mis-maps.
- Never pass `AbortSignal.timeout` to plugin-http's `fetch`; it blanks the app.
- The overlay page's JS lives in a TypeScript template literal, so `tsc` and `vite build` never check it. Cover it with `overlay-inputs-dom.test.ts`.
- `activeTab` is a persisted integer index: append new tabs, don't reorder.

## Working across machines

Git is the only thing that syncs. Claude's auto-memory, the app's local SQLite DBs and `.venv/` don't travel, so don't treat memory as shared truth.

- Start of session: `git pull`, read `docs/dev_notes.md` (handoff banner + NEXT UP), then `git status`.
- End of session: commit and push. If a feature's status or gating changed, update this file in the same commit.
- Full checklist: `docs/dev_notes.md` → "Cross-machine workflow".
