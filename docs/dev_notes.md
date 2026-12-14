## ⚠ SESSION HANDOFF — 2026-12-13 (SECURITY REVIEW: WORKERS UPDATED + DEPLOYED; 3 FOLLOW-UPS)

The Worker changes from the security review (PR #8) are merged and **already deployed**:
billing (staging, then production), telemetry and feedback. D1 migration 0004 is applied.
Nothing there needs redeploying. The desktop app's dependency updates (PR #8 for npm,
PR #9 for Rust) are merged but **not released**.

**NEXT UP:**
1. **Cut a release** so players get the dependency updates. npm: devalue, lodash and svelte.
   Rust: the rustls/webpki TLS stack plus 22 more crates.
2. **Check the telemetry dashboard token** (`DASHBOARD_TOKEN` on srs-telemetry) is long and
   random. If it isn't: `cd workers/telemetry && npx wrangler secret put DASHBOARD_TOKEN`
   with a new random value of 32+ characters, then sign in to /stats with it.
3. **When upstream ships fixes:**
   - Upgrade echarts to 6. It's a major version, so check the charts by eye.
   - Re-run `cargo audit` in `src-tauri/` (cargo-audit is installed via Homebrew). 8 advisories
     wait on upstream: zip inside tauri-plugin-updater, and libsqlite3-sys inside
     tauri-plugin-sql's sqlx 0.8.

## ⚠ SESSION HANDOFF — 2026-12-09 (EDGEGUARD/RECOVERY FIX + BENCHMARK ROLLBACK FIX — BANKED, NEEDS RESCAN)

> **⚠ BEFORE ANY RESCAN: log in to HuggingFace with a token** (`.venv/Scripts/hf.exe auth whoami`;
> if "Not logged in", get a read token from Joey and run `hf.exe auth login --token …`). Tokens do
> NOT travel between machines. On 2026-12-10 the v4 scan ran anonymously for ~18 h and HF throttled
> it to ~2 MB/s (6-day ETA); with a token it ran at ~112 MB/s.
>
> **v4 rescan status (2026-12-13):** ranked + v3.7 DONE. Lunar ingest ~75% (3.16M Lunar rows); the
> 12-13 run was killed ~1.2 h from the end when the Claude session ran out of usage (it was a
> session background task). Next link ~14:11 CST 2026-12-14. **Launch it DETACHED** so it survives the
> session: `Start-Process -WindowStyle Hidden .venv\Scripts\python.exe -ArgumentList
> '-u','scripts/lunar_ingest.py','--workers','16','--connections','16' -RedirectStandardOutput
> scripts\logs\lunar_ingest_v4.out.log -RedirectStandardError scripts\logs\lunar_ingest_v4.err.log`,
> then `run_rescan.py --build`, then the regrade comparison. Lunar rebuilt its snapshot since October
> (3.42M entries); the index cache now revalidates by zip size (`027dea4`).

Joey's report: 0% edgeguard in a set he won vs RYBT#0 (Falco vs Peach, 2026-12-08). 9 of his
10 kills were genuinely on-stage kills (correctly excluded), but one real edgeguard was lost to
the **8 s trip timeout** (Peach floated 9 s, got hit, fell to the bottom blastzone; a trip only
re-opens on an on→off transition, so nothing was open at the death). Measured over 1,486 of his
ranked games: that bug drops only 0.45% of edgeguards — not worth a release alone. But **38% of
all edgeguard "situations" were fake**: 1–5-frame trips opened while horizontally over the stage
(a fall lands one frame below y = 0 before snapping to the floor, reading as y < −5), each a
free miss for the edgeguarder and a free success for the recoverer.

**Fixed in both parsers** (`slp_parser.ts` + `parse_hf_replays.py`, follower/Nana paths too):
no timeout (trip stays open until death or escape); a trip counts only once offstage for
**> `MIN_TRIP_FRAMES` (5)** frames, or on a death. Effect on Joey's games: edgeguard mean
10.1% → 19.1%, recovery 89.5% → 80.2%. `GRADING_LOGIC_VERSION` 8→9, `PARSER_STATS_VERSION` 1→2.

**Found while verifying — bigger than the original bug: the benchmark scanner never deduped
rollback frames.** peppi returns netplay replays' raw stream (rollback re-sends repeat frame
numbers and run backwards — one 13.5k-frame game had 17.5k records), and every stat walked it as
the timeline. 62% of Joey's ranked games have them; before the fix the parsers disagreed on 10
of 12 benchmarked stats (avg_stock_duration 21% of player-games, neutral_win_ratio 15%, OPK /
D/O / conversion ~8%). **So every netplay game in the current benchmark (ranked dataset + Lunar,
most of the 2.9M) was scored on polluted frames.** New `read_game()` in `parse_hf_replays.py`
keeps the last copy of each frame (= the app / slippi-js), used by `process_both_ports` and
`test_parity.py`. After: edgeguard + recovery agree on 600/600 player-games over 300 real games.

⚠ **DO NOT RELEASE until `scripts/run_rescan.py` has rebuilt the benchmarks** — the app's new
edgeguard/recovery numbers scored against the old distribution would skew every grade.
The 8 parity fixtures are public v3.7 replays with no rollback frames, so `test_parity.py` can't
catch a regression of the dedup — a netplay fixture (public, no connect codes) is worth adding.
**Later the same day — both leftover disagreements fixed (app side):** the app banked a stock's
damage twice when a rollback replayed the death (raw-stream accumulation; now derived from the
deduped frames), and scored an opponent's SD inside the respawn window as a failed respawn
defense. App vs benchmark now agree on all 12 stats over 600 real player-games (8 one-frame
edge cases in a further 2,302). New `rollback_resend.slp` parity fixture (public v3.7 replay with
re-sent frame ranges, `scripts/make_rollback_fixture.py`) pins the dedup in both parsers.

**v4 rescan in progress (Windows machine):** `run_rescan.py` now writes `raw_stats_v4.sqlite`
(ranked → v3.7 → row dedup, then STOPS for Lunar). Pilot (196 small tarballs, 10k games) vs v3 on
the same games: edgeguard 8.7→13.7%, recovery 90.7→85.8%, avg_stock_duration −7%, smaller moves
elsewhere. Full ranked + v3.7 started 2026-12-09 evening. **Next:** Joey supplies a fresh Lunar
signed link → `lunar_ingest.py` (now defaults to v4; run overnight, XMP/RGB tools off) →
`run_rescan.py --build` (carries v3's non-legal exclusions by filename, builds, regens) →
regrade Joey's sets in `tauri dev` → release.

**Grade-impact harness (Windows, local-only):** `src/lib/__regradecmp.test.ts` (in
`.git/info/exclude`) re-parses each stored ranked set's replays with the CURRENT parser and grades
against the INSTALLED benchmarks, mirroring `GradeHistory.svelte`; skips unless `REGRADECMP_DIR`
holds a `sets.json` (exported from `JOEY_870.db`: set_grades + game filepaths). Validated: the
pre-change code reproduces **1,074/1,074** stored grades exactly. **New parser + OLD benchmarks**
(i.e. releasing without the rescan): overall 69.67 → 68.49, **Defense −11.0** (recovery score
−31.6), Punish +2.5 (edgeguard +17.9), 93 letters down / 9 up — that's the blocker, measured.
Rerun with the v4 benchmarks after `--build` to get the real release numbers.
⚠ Don't junction `node_modules` into a scratch worktree: `git worktree remove --force` deleted
through it on 2026-12-09 (restored with `npm ci`).

## ⚠ SESSION HANDOFF — 2026-12-01 (v1.16.1: INPUT VIEWER SHOWED THE OPPONENT — RELEASED)

**Released as v1.16.1 without the live Windows netplay test** (Joey's call: ship on the logic +
unit tests). If a user still reports the opponent's inputs, the plugged-port assumption below is
the first suspect — run `live_dolphin_diagnostic` during a netplay game where you're port 2, and
read `stats-state.js` (`playerPort`) + `inputs-state.js` (each port's `plugged`) in
`%APPDATA%\com.slippi.rankedstats\stream-overlay\`.


User report: on the 20XX skin the input viewer sometimes showed the opponent's inputs. Cause: in
netplay both players' controllers are in Melee's memory and both read as plugged in, and the
page drew the first plugged port, which is the opponent whenever they had port 1. Fix on
`fix/input-viewer-own-port`: the user's port comes from the replay's Game Start block
(`livePlayerPort` → `overlayPlayerPort` → payload `playerPort`) and the page prefers it,
falling back to the old rule when unknown, stale or unplugged. Detail in the CLAUDE.md bullet.
Also fixed on the branch: game 2+ of an unranked/direct run now restarts the 15-min idle
clear at game start, so a long menu break can't clear the run (and the port) mid-game.
**Still needed: Joey to test on Windows** in netplay while in port 2 (direct connect with a
friend who takes port 1 is the quickest way). The Mac can't read Dolphin memory, and the repo's
parity fixtures have no connect codes, so nothing here has exercised a real port-2 game. If the
viewer still shows the opponent, run `live_dolphin_diagnostic` (`dolphin.rs`) during that game:
the page only uses the user's port when its pad reads plugged, which is assumed, not observed.

## ⚠ SESSION HANDOFF — 2026-11-19 (v1.16.0: CONNECT-CODE PICKER)

Joey's ask: switch between his ranked connect codes for stats + Live Session without deleting
and re-adding them (the old "multi-connect-code profiles" idea from 2026-04-19 had planned a
selector but v1.4.0 only shipped the union). With 2+ codes the sidebar list is now a picker
(All codes + each code). Picked code scopes `filteredGames` (by `sourceCode`) and becomes
`activeCode` for rating/snapshots/watcher; All codes follows the code played most recently.
"Primary" removed from the UI at Joey's request — `connectCode` is still the double-write target
for grades (untouched). Also fixed: the watcher reloaded only its own DB after each live game,
dropping linked codes' games from the store. Tested by Joey with gameplay in `tauri dev`;
released as v1.16.0. Detail in the CLAUDE.md v1.16.0 bullet.
Open idea: watcher auto-follows whichever of your codes is in the replay.

## ⚠ SESSION HANDOFF — 2026-11-11 (v1.15.1: OPPONENT CARD HOLDS AFTER THE MATCH)

Joey's ask: the Live Session opponent card vanished the moment a set ended (`activeSet` is
nulled when someone reaches 2; unranked/direct after the 15-min idle clear). New `lastActiveSet`
store in `store.ts` remembers the last non-null `activeSet`; the card renders
`$activeSet ?? $lastActiveSet` and reads **LAST PLAYED** / caption **Final** (ranked) when not
live, with the run clock hidden. Dropped when `liveGameStats` empties while nothing is live (same
rule as `liveNoteSubject`). Display-only — the overlay and the watcher still read `activeSet`.
Verified by Joey in `tauri dev`; released as v1.15.1.

## ⚠ SESSION HANDOFF — 2026-11-09 (v1.15.0: LIVE SESSION READABLE AT A GLANCE)

Joey's ask: the NOW PLAYING card was too small to read from a second monitor at game start
(connect code was 11px grey, rank/Rating 12px). Rebuilt the card with container-query sizing
(`cqi` against the card, not `vw`), a medal | who | how-good identity row, and a centred score
row; bigger scouting-note text on the live tab only; a persisted "Move notes to the left/right"
column swap. Iterated with Joey over four screenshots in `tauri dev` (one-row layout squeezed the
tag; left-aligned and single-column versions left dead space) — approved, released as v1.15.0.
Dev sim: **Load ranked set (mid-set)** + it now fetches the opponent profile and reports errors.
Note: `src/lib/__gradecmp.test.ts` is a local, `.git/info/exclude`d harness that fails (reads an
old session's scratchpad) — not a real failure; the 287 tracked tests pass.
Still planned, not started: `docs/plans/remove-lunar-mentions.md`.

**To analyse later — installer "Error opening file for writing" on update (first seen 2026-11-09).**
Updating Joey's Windows install 1.14.1 → 1.15.0 through the in-app updater, the NSIS installer
popped "Error opening file for writing: …\AppData\Local\Slippi Ranked Stats\slippi-ranked-stats.exe"
(Abort/Retry/Ignore). Retry went through; the exe then reported 1.15.0, and no app/installer process
was left running. First time ever seen. Not the `tauri dev` build — that runs
`src-tauri\target\debug\slippi-ranked-stats.exe`, a different file, and had already exited.
Leading theory: the old app was still shutting down when the installer reached the exe (a race).
If it recurs or a user reports it, check what keeps the process alive after quit — first
suspects are the `dolphin.rs` / `boxx.rs` input-reader threads and the localhost SSE server —
and the updater's Windows `installMode` / how the app exits before the installer runs.

## ⚠ SESSION HANDOFF — 2026-10-26 (v1.14.1: INPUT VIEWER BLANK IN NEW OBS — FIXED)

OBS's browser (CEF/Chromium 150) refuses a **Local file** Browser Source (origin `http://absolute`)
any connection to `127.0.0.1`. The OBS log says it outright: "The request client is not a secure
context and the resource is in more-private address space `loopback`". No response header lifts
that, so the SSE input stream was dead in OBS while the in-app preview (not an insecure context)
kept working. Fix keeps the Local-file setup (Joey rejected pointing OBS at a localhost URL):
`dolphin.rs` mirrors every frame to `stream-overlay/inputs-state.js` (write-then-rename, retried
on a failed rename so a release is never stranded, 1 s heartbeat timestamp), and the page
switches to polling that file (~60 Hz, one script-tag chain) when the stream errors before its
first frame. A file older than 3 s draws an idle controller (app closed). Older OBS + the preview
stay on SSE. Pinned in `overlay-inputs-dom.test.ts`. Verified by Joey in OBS via `tauri dev`.
⚠ When an overlay feature "works in the preview but not OBS", read the OBS log first
(`%APPDATA%/obs-studio/logs/`, lines `[obs-browser: '<source>']`) — page console errors land there.
Planned, not started: remove every Lunar Melee mention from the repo — `docs/plans/remove-lunar-mentions.md`.

## ⚠ SESSION HANDOFF — 2026-10-21 (v1.14.0 RELEASED: LUNAR BENCHMARKS + QUIT-OUT RULE + CHART HOVER FIX)

The Lunar ingest finished 10-21 (18/18 chunks, no crash with XMP off, XTU at defaults, RGB tools
closed). Benchmarks rebuilt from 2,895,376 games with non-legal stages and non-playable characters
excluded (`benchmark_excluded` + `pool` view). Joey tested in `tauri dev`: his 1,028 graded sets
went 70.2 → 69.6. The 538 stale-version rows left in `JOEY_870.db` `set_grades` are double-written
FUN#941 grades from when that code was linked — hidden by design, not a bug. Released as v1.14.0
with the banked quit-out rule and chart hover fix. Site HUD: 5,755,828 samples, 676 matchups.
~~Still open: chancesdm's `discord_debug` re-pull before 10-29 (`fix/discord-check-debug`).~~ **CLOSED 2026-12-04:** no word from the patron, so closed without a diagnosis; the worker was redeployed from `main` (no diagnostics), the `discord_debug` table dropped and `fix/discord-check-debug` deleted (last commit `069294d`).

## ⚠ SESSION HANDOFF — 2026-10-19 (LUNAR INGEST ~796k LEFT; PC BLUE-SCREENS UNDER THE LOAD)

**Lunar ingest** (`feat/lunar-benchmarks`) resumed 10-19 13:35 and got ~870k replays in before
the Windows machine blue-screened twice (~15:05, ~15:16). The DB checked clean both times; ~796k
netplay entries are left. Both of the day's Lunar links are spent, so the next frees ~13:35 on
10-20. Four crash dumps were analysed with `cdb !analyze -v`: all kernel memory corruption
(0x13A ×2, 0x139, 0x18), each in a different process, so it's the machine's stability under full
load, not the script and not the network driver. Before the next run Joey is setting Intel XTU
to defaults, the RAM (4 DIMMs, two kits, 3600 XMP) to default speed, and quitting the RGB tools
(SignalRGB, Armoury Crate). Resume lighter: `--workers 8 --connections 6`. Full detail and the
command: `docs/plans/lunar-benchmarks.md` on that branch. The banked quit-out rule and chart
hover fix below still wait on this ingest + regrade before release.

## SESSION HANDOFF — 2026-10-16 evening (QUIT-OUT RULE BANKED; LUNAR INGEST PAUSED)

1. **Unranked/direct quit-outs now count after 30 s** (banked on `main`, NOT released). Outside
   ranked, a quit in the first 30 s (`QUIT_OUT_COUNTS_AFTER_FRAMES`, `src/lib/outcome.ts`) is still
   no result; after that it counts against whoever quit. Joey's call: people play a whole game and
   leave just before losing. Real case: 20 direct games vs GISE#163 read 3–9, now 10–9 (8 opponent
   quits, 7 of them 2:21–3:45 in). ⚠ This reverses part of v1.11.0's "every non-ranked quit is no
   result"; mutual quit-to-CSS games now count against the quitter too. `gameOutcome` takes a
   REQUIRED duration arg (unknown duration = no result), so every caller passes `duration_frames`.
   Not yet checked in `tauri dev`. Ship with a version bump.
2. **Lunar ingest paused** (`feat/lunar-benchmarks`). The 10-16 run hung at 18:45 after ~193k
   replays: a worker died, and an untimed `item.get()` waited forever. Fixed in `750f172`
   (`WORKER_TIMEOUT_S` = 120). Both of the day's links are spent; the next frees ~17:23 on
   2026-10-17. ~1.68M entries left (~3–3.5 h). Same resume command as `docs/plans/lunar-benchmarks.md`.
3. **Chart hover offset fixed** (banked on `main`, NOT released; Joey verified in `tauri dev` on
   Windows). Hovering the Rating / Rolling Win Rate charts highlighted a point well left of the
   cursor whenever Ctrl +/- zoom wasn't 100%: CSS `zoom` on `#app` (v1.9.0) breaks ECharts' pointer
   mapping. Ctrl +/- now uses Tauri's native page zoom (`getCurrentWebview().setZoom`, needs
   `core:webview:allow-set-webview-zoom`), CSS `zoom` kept only as a fallback. Not yet checked on
   macOS. Joey wants to release AFTER the Lunar ingest + regrade.

## ⚠ SESSION HANDOFF — 2026-10-15 night (v1.13.1 RELEASED: DISCORD REFRESH-TOKEN FIX; LAUNCH-DELAY DIAGNOSIS)

**v1.13.1 released 2026-10-16 00:36 UTC** (PR #5; all assets + `latest.json` for every platform).
`release-notes.md` carries v1.13.0's notes inside the v1.13.1 section, since the two shipped hours
apart, and the updater notes include both. Three fixes in `src/lib/discord.ts`,
pinned by the new `src/lib/discord.test.ts` (a fake Discord token endpoint that rotates refresh
tokens like the real one, plus a fake check worker, both with a few ms of latency so concurrent
checks interleave as they do in the app):
1. **One refresh at a time.** The launch check and a Re-check click could renew an expired login
   with the same refresh token; Discord rotates it on use and refuses the second, and the loser
   wiped the login the winner had just renewed. Callers now share the in-flight refresh.
2. **Only OAuth `invalid_grant` (or no refresh token at all) ends a login.** It used to end on ANY
   4xx (a 429, or our own `invalid_client` setup error like June's), and one level up on ANY
   failed refresh, so a network blip or Discord 5xx at the weekly expiry logged the patron out and
   turned Premium off. Now the refresh returns `ok | dead | none | retry`; `retry` keeps the login
   and Premium and the launch loop tries again. Verified live 2026-10-15: a bogus refresh token gets
   `400 {"error": "invalid_grant"}`.
3. **A refresh answer only applies to the login it was made for**: a Connect Discord that finished
   meanwhile survives a refusal, and a Disconnect clicked meanwhile isn't undone by a success.
4. From the fresh-context review: the refresh **gives up after 15 s** (own timer, ⚠ never
   `AbortSignal.timeout` with plugin-http), since every caller now waits on the one request; a
   `null` reply is a retry, not a thrown error. Known and accepted: the early (near-expiry) renewal
   ignores its result, so a dead refresh token is retried each launch until the access token really
   expires, and an expired token under a 429 costs two refresh requests per attempt.
⚠ More failures now mean "keep Premium": the same unbounded grace the Discord route already gives
when the check worker is unreachable (card billing caps its grace at 7 days). Healthy logins are
unaffected (guard tests), and no stored keys changed, so the update logs nobody out.
**Live-verified in `tauri dev` on macOS (2026-10-15) against real Discord:** connect, Re-check,
early renewal (expiry moved to exactly +7 days), renewal after a planted rejected token (token
replaced, still Premium), Disconnect then reconnect.

**Launch-delay diagnosis (the patron getting Premium 22–30 s after launch):** `discord_debug` has
caught ONE launch of theirs so far (10-15 19:36 UTC). The worker answered `premium` at +1 s on the
first try, but the app's `premium` ping landed at +19 s, in the same second as `watcher_start`, so
that delay was inside the app, not Discord. Across all 52 launches of that install (`df5c1b34…`):
usually `watcher_start` +0.1 s and `premium` +22–30 s; sometimes both together at +15–20 s; 12
launches got `premium` only minutes later (a manual verify). `srs_isPremium` persists, so a slow
check costs nothing; only a definitive "no" takes Premium away. Whether those 12 were real lockouts
or habitual Re-check clicks is unknown. **NEXT:** re-pull `discord_debug` around 10-20 (`SELECT *
FROM discord_debug ORDER BY id LIMIT 5000`, a tiny table; the CLAUDE.md D1 rule still applies) to
catch a failing launch. **Re-pulled 10-18: nothing new.** The patron hasn't opened the app since
10-15 19:36 UTC (no telemetry, no worker check), and is still on 1.12.3, so their next launch is
also their first on 1.13.1. Patron events pull: `WHERE install_id >= 'df5c1b34' AND install_id <
'df5c1b35'` (uses `idx_events_install`, ~950 rows read). Re-pull again before 10-29; if they still
haven't launched, extend `DEBUG_UNTIL`. Side note: 134 `no_role` checks came in ~1/s bursts
(10-16 to 10-18), mostly from install `0cec4eeb…` right after it updated to 1.13.1, i.e. someone
mashing Re-check without the Discord role; anonymous by design, so it can't be traced from here.
The diagnostics self-disable 10-29; then delete the block. ⚠ That deployed
worker code lives only on branch `fix/discord-check-debug`, not on `main`.
**CLOSED 2026-12-04:** no word from the patron, so closed without a diagnosis; the worker was redeployed from `main` (no diagnostics), the `discord_debug` table dropped and `fix/discord-check-debug` deleted (last commit `069294d`).

## ⚠ SESSION HANDOFF — 2026-10-15 evening (v1.13.0 PREPARED: CARD BILLING LIVE ON PRODUCTION)

`feat/card-billing` is merged into `main` and the version is **1.13.0** (release notes written).
**Released:** `v1.13.0` was pushed and the release published 2026-10-15 22:52 UTC (all assets + `latest.json`).

- **Production is live and verified:** worker `https://srs-billing.joeyfarah.workers.dev`, D1
  `srs-billing`, all four secrets set, live webhook `we_1UQwoJFKmBCOtBry0tTqVhQp`. The hourly
  self-test passes (first OK run 17:17 CDT, "recovered" email received). A real production sign-in
  (code by email) and a live Checkout page were checked; no payment made.
- **Release builds talk to production, dev builds to staging** (`import.meta.env.DEV` in
  `card-premium.ts` + `pass-key.ts`). Verified in the built bundle: production URL + key only.
- Stripe live: public business name = Joey's LLC, statement descriptor matched to the website
  slippirankedstats.com, support email `hello@joeyfarah.dev` (Cloudflare Email Routing → Gmail).
- ⚠ **D1 read budget:** see the "Cloudflare D1" rule in CLAUDE.md (an analysis query burned 98%
  of the account's daily 5M reads on 2026-10-15).
- Still open (not this release): chancesdm Discord diagnostics (self-disable 2026-10-29; closed 2026-12-04), the
  Discord Re-check/launch-refresh token race, Lunar ingest (resumes 2026-10-16 11:32), the
  banked app-rename idea.

## ⚠ SESSION HANDOFF — 2026-10-15 (CARD BILLING SLICE 3 DONE; LUNAR BENCHMARK INGEST RUNNING)

**Card billing slice 3 done** (this branch, `e365ac2`): `/portal` → Stripe Customer Portal
(cancel / change card; under Managed Payments it's the only way to change a subscription's card)
and a "Manage subscription" button; a declined renewal (past_due/unpaid) comes back as
`not_paid` + `paymentFailed`, the panel says "Your last payment didn't go through" with "Update
card", and `/checkout` refuses a second subscription beside it. A cached `active` is trusted only
until `current_period_end`, so a lost webhook can't keep a non-payer Premium forever. 55 worker /
262 app tests. Live-checked: the portal opens for the real test subscription. ⚠ **Joey's rule
(2026-10-15): don't spend time live-testing what is Stripe's own machinery** (renewals, declines,
retries, the portal's forms); unit-test our reaction to Stripe's statuses, and live-check only the
join between us and Stripe. Next: **slice 4** (one device, newest wins: the worker already answers
`device_replaced`; slice 4 is the app side + UI).

**Two folders now:** this branch is checked out in a git worktree at
`C:\Users\joeyf\Documents\GitHub\Slippi-Ranked-Stats-billing` (deps installed there), while the
main folder is on `feat/lunar-benchmarks`, running the multi-hour Lunar replay ingest
(`docs/plans/lunar-benchmarks.md` on that branch). Don't switch the main folder's branch while
that ingest runs. `tauri dev` leaves CRLF-only churn in `src-tauri/Cargo.toml` + `gen/schemas`;
don't commit it.

## SESSION HANDOFF — 2026-10-14 evening (CARD BILLING SLICE 1 DONE: STAGING LIVE, REAL EMAIL)

Slice 1 is **demoed end to end on Windows** against the live staging worker, with real email:
Joey signed in through the dev app with a code that arrived in his Gmail inbox (not spam).

- **Staging is deployed:** `https://srs-billing-staging.joeyfarah.workers.dev`, D1
  `srs-billing-staging` (id now committed in `wrangler.toml`), migration `0001_sign_in.sql` applied.
- **Resend is live on staging:** domain `mail.slippirankedstats.com` verified (added via Resend's
  Cloudflare auto-configure, so only `send.mail` + `resend._domainkey.mail` records were created;
  no DMARC yet, optional). `RESEND_API_KEY` is set on the staging worker, so codes are **emailed,
  no longer logged**. Test address that delivers nowhere: `delivered@resend.dev`.
- ⚠ **`wrangler secret put` through Claude Code's `!` prompt saves an EMPTY secret** — there's no
  TTY, so wrangler never prompts and reads nothing. On staging a blank key silently falls back to
  logging codes (`ALLOW_LOGGED_CODES`) and still answers `ok`, so it LOOKS like it worked. Set
  secrets from a real terminal, or pipe them: `(Get-Clipboard -Raw).Trim() | npx wrangler secret put
  NAME --env staging`. Verify a send by the ABSENCE of the `[staging] sign-in code` log line.
- **Bug found in the demo, fixed (`d227cf6`):** any successful sign-in step blanked the whole app
  15 s later ("App failed to start: The resource id … is invalid"). Tauri's plugin-http `fetch`
  never removes its abort listener, so `AbortSignal.timeout` firing after the reply cancelled a
  request Rust had already freed; the rejection is unhandled and `main.ts` replaces the app on any
  unhandled rejection. `call()` now uses its own timer, cleared in `finally`. ⚠ **Never pass
  `AbortSignal.timeout` to plugin-http's fetch.** The regression test puts `AbortSignal.timeout`
  on the fake clock (Node's runs on internal timers vitest can't advance), else it passes on the
  broken code.
- Minor, for slice 7: on launch the panel shows the email box for ~1 s before account.db loads.
- The in-app check can be driven headlessly: launch `npm run tauri dev` with
  `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` and talk CDP to the page.

**Slice 2 (Subscribe → Premium) DONE and DEMOED end to end the same night (21:27):** dev app →
Subscribe → test-mode Managed Payments Checkout (4242 card) → app flipped to "✓ Premium" by
polling, `/checkout/done` page shown, and the signed webhook recorded the subscription as
`active` in staging D1. That also proves PASS_SIGNING_KEY matches `src/lib/pass-key.ts`.
Stripe test setup that exists now: Managed Payments activated; test product "SRS Premium Access"
(tax code SaaS – personal use) with price `price_1UQeJ3FKmBCOtBrybTSdtSvc` (in wrangler.toml);
webhook `we_1UQeHJFKmBCOtBrymOOvppke`; both Stripe secrets on staging. ⚠ A LIVE product + price
`price_1UQe5uFKmBCOtBry5x6TwzDo` also got created by accident ("Include tax in price: No") — noted
in wrangler.toml for slice 8; decide the tax choice there. ⚠ **Every Stripe product needs a tax
code under Managed Payments**, in test mode too, or Checkout 400s ("product tax code is missing").

⚠ **Incident, contained:** the first `sk_test_` key was stored with a BOM (Windows PowerShell
prepends U+FEFF when piping to a program), Stripe rejected it, and the Workers runtime logged the
WHOLE Authorization header as a non-ASCII warning — key in the `wrangler tail` output. Test key,
no money at risk; Joey ROLLED it (expire now). Fixed twice: every worker secret goes through
`secret()` (src/http.ts, trims incl. U+FEFF, with a test that fails without it), and
`workers/billing/scripts/setup-stripe.ps1` sets BOTH `[Console]::InputEncoding` and
`$OutputEncoding` to BOM-less UTF-8 (`$OutputEncoding` alone still emits the BOM — measured).
The script waits for an `sk_test_`/`sk_live_` key to appear on the clipboard, creates the webhook
via the API, stores both secrets unprinted, clears the clipboard; `-Replace` recreates an
existing webhook, `-Production` targets the live worker. Also: paths in `!` commands must use
forward slashes — the `!` prompt is bash and eats backslashes.

Original slice-2 build notes: Worker: `/pass/renew`, `/checkout`, `/stripe/webhook`,
`GET /checkout/done|cancelled`, migration `0002_subscriptions.sql` (applied remotely). Stripe is
called over plain fetch (no SDK), API version pinned `2025-03-31.basil`, Checkout uses
`managed_payments[enabled]=true` + the account's own Stripe customer (both confirmed in Stripe's
docs). App: Pass verified with WebCrypto against `src/lib/pass-key.ts` (⚠ the STAGING public key;
slice 8 needs its own production pair), `isPremium = discordPremium || cardPremium`
(`discordPremium` keeps `srs_isPremium`). `PASS_SIGNING_KEY` is set on staging (generated and
piped straight in, never printed). Grace needs no "unreachable" flag: definite answers delete the
Pass, so an expired Pass still on disk already means "no answer since".

**To demo slice 2, Joey needs to (Stripe dashboard, TEST mode):**
1. Settings → Managed Payments: activate it and accept the terms.
2. Product catalog → create "Slippi Ranked Stats Premium", $5.00 USD monthly, with a tax code
   labelled "Eligible for Managed Payments". Copy the **price id** (`price_…`) into
   `STRIPE_PRICE_ID` under `[env.staging.vars]` in `workers/billing/wrangler.toml`.
3. Developers → Webhooks → add endpoint
   `https://srs-billing-staging.joeyfarah.workers.dev/stripe/webhook` with the five
   `customer.subscription.*` events (created/updated/deleted/paused/resumed).
4. Secrets (from a real terminal, or piped from the clipboard): `STRIPE_SECRET_KEY` (the test
   `sk_test_…`) and `STRIPE_WEBHOOK_SECRET` (the endpoint's `whsec_…`), both `--env staging`.
Then redeploy, and in `npm run tauri dev`: sign in → Subscribe → pay with 4242 4242 4242 4242 →
the panel flips to "✓ Premium" and the Premium tabs unlock.

## SESSION HANDOFF — 2026-10-14 (CARD BILLING SLICE 1: SIGN-IN — CODE DONE; superseded by the evening banner above)

Branch **`feat/card-billing`** (`main` merged in, so it also carries the untested overlay work
from 10-13). Slice 1 of `docs/plans/direct-billing.md` is built: email → emailed code → "Signed in
as x", surviving a restart. Worker 23 tests (`cd workers/billing && npm test`), app suite green,
`tsc` clean, verified end to end against `wrangler dev`. **Dev builds only**: the sidebar panel
(`CardAccountPanel.svelte`) and the launch load are behind `import.meta.env.DEV`, verified absent
from a production `vite build`. Nothing touches `isPremium` yet (slice 2).

⚠ **The verify contract changed from the plan after a fresh-context review:** `/auth/start`
returns a random `challenge`, and `/auth/verify` takes `{challenge, code, deviceId}`, not the
email. Without it, anyone who knew a player's email could burn that code's 5 tries or retire it
by asking for a new one. Other review fixes: rate limits are checked *inside* the INSERT (100
parallel requests used to send 15 codes against a limit of 5), a 10/day per-email cap, IPv6
limited per /64, display-name/multi-recipient addresses refused, and **`sessions` replaced
`devices`**, so a new sign-in marks the old session `replaced_at` instead of overwriting it.
Slice 4 needs that to answer `device_replaced` rather than `signed_out`.

**To demo it (Windows, needs Joey's Cloudflare login; no Resend needed yet):**
1. `cd workers\billing` → `npm install --legacy-peer-deps` → `npx wrangler login` if needed.
2. `npx wrangler d1 create srs-billing-staging` → paste the printed id over the zeros under
   `[[env.staging.d1_databases]]` in `wrangler.toml` and commit it (D1 ids aren't secrets).
3. `npx wrangler d1 migrations apply srs-billing-staging --remote --env staging`
4. `npm run deploy:staging` → must land on `https://srs-billing-staging.joeyfarah.workers.dev`
   (`BILLING_URL` in `card-premium.ts`).
5. Leave `npx wrangler tail --env staging` running: staging has no `RESEND_API_KEY`, so codes
   are logged as `[staging] sign-in code for <email>: 123456` (`ALLOW_LOGGED_CODES`, staging only;
   a test pins that production's config doesn't set it).
6. Repo root: `npm run tauri dev` → sidebar → **DEV · CARD PREMIUM** → email → code from the
   tail → "Signed in as …". Quit and relaunch → still signed in. Sign out → relaunch → signed out.

**Open / deferred, none blocking:**
- `login_codes` rows are never deleted; purge old ones from the slice-6 cron.
- Sign-out is local only: the server-side session stays live until the next sign-in replaces
  it. Harmless now; revisit with renewals (slice 2/4).
- Resend's free tier (100 emails/day) is a shared bottleneck: the per-IP limit slows a flood but
  can't stop a distributed one from exhausting it and blocking sign-in for everyone that day.
- The plan's pure `decide()` reducer isn't built: slice 1 has no renew/grace logic to put in it.
  It arrives with renewals.
- The production `[[d1_databases]]` id is also still zeros (slice 8).

## ⚠ SESSION HANDOFF — 2026-10-13 (OVERLAY FIT + PERSISTENT PER-GAME GRADES — BANKED, UNTESTED LIVE)

Code done, 222/222 tests pass, **not yet tested in OBS / a real game**. Details in the CLAUDE.md "Banked on `main`" bullet dated 2026-10-13. Next: Joey tests live (stacked + side, each skin/size, a ranked set and an unranked run), then fold into a release with a version bump + release notes.

## ⚠ SESSION HANDOFF — 2026-10-11 (v1.12.3 — INPUT VIEWER WORKS ON ANY MELEE BUILD — READ FIRST)

### Input viewer was blank on every non-vanilla ISO (FIXED, v1.12.3)

Reported live: the viewer never appeared, and swapping the ISO in Dolphin turned it off and back
on. **Two defects stacked, and either alone was enough to blank it.**

1. **The page threw the box controller's data away.** `drawInputs` opened with
   `if (!c) { hidden = true; return; }`, `c` being a port from Dolphin's memory. But `digOn()`
   takes the box's USB states in preference to anything inferred, and **all 19 digital buttons
   have a `dk` key**, so the digital skin needs *nothing* from Dolphin. The gate ran before the
   skin was even consulted, which is why the analog skin vanished too. Now
   `pickPort(snap.controllers) || NEUTRAL`.
2. **`dolphin.rs` refused any disc but GALE01.** Right instinct (the table is NTSC 1.02 only),
   wrong remedy — Melee mods are built on 1.02 and keep the layout. Vanilla is still trusted
   outright; any other disc must pass `looks_like_melee()`: both sticks within the unit circle,
   both triggers in [0,1], no button bits above `0x1000`.

⚠ **Verified against the real mod, not argued from first principles.** Joey's build reports
**`GTME01`**. Before: 0 ports. After: 4 ports, and `live_watch_for_movement` recorded **81
distinct port-0 states over 250 samples** while inputs were given — movement is the only thing
that separates "correct address" from "plausible-looking zeros". Vanilla re-checked, unchanged.

**Two ignored diagnostics now exist for this** (read-only, safe beside the running app):
`cargo test --manifest-path src-tauri/Cargo.toml -- --ignored --nocapture live_dolphin`
`cargo test --manifest-path src-tauri/Cargo.toml -- --ignored --nocapture live_watch`

### The overlay page's JavaScript is now actually tested

⚠ The long-standing trap — the page is a **TypeScript template literal**, so `tsc` and
`vite build` never read a line of it — is what let this ship. Two files close it:

- `src/lib/overlay-inputs.test.ts` — pulls the real shipped functions back out of the rendered
  page, and **compiles the whole inline script with `new Function`** (compiles without running =
  a syntax check). Confirmed to fail on an injected stray quote.
- `src/lib/overlay-inputs-dom.test.ts` — mounts the real page in **happy-dom** (new
  devDependency), stubs `EventSource`, and pushes frames shaped exactly as `dolphin.rs`
  serialises them. Pins the actual promise: **the viewer appears whatever disc is booted.**
  Covers GALE01, GTME01, an unknown disc, no disc, the analog skin, a lone modifier, a real
  controller from memory, and the toggle off. **Reverting the fix fails 8 of its 10.**

⚠ Prefer the DOM test for anything about *rendering*. The source-text assertions in the first
file are brittle by nature and only pin that a line still exists.

### The box no longer needs a game booted (same release)

`spawn_poller` used to do `Ok(None) => set_latest(None)` whenever Dolphin was closed or sitting
at the game list, so the page got `"null"` and the box's live data was discarded — the viewer
appeared but sat dead, in exactly the solo-practice case the USB path was built for. It now
falls back to `box_only_frame()`: the box's states with `controllers: []` and an empty
`game_id`.

⚠ **No stale-frame risk, and that is load-bearing.** `boxx` sets its state to `None` on port
drop or read error (three call sites), so this goes quiet by itself when the controller is
unplugged rather than freezing on the last input. If that ever changes, this needs its own
timeout.

⚠ The page does **not** gate on `game_id`, which is what makes the empty string safe — pinned
by the `"(none)"` disc case in `overlay-inputs-dom.test.ts`.

## ⚠ SESSION HANDOFF — 2026-10-09 (WEBSITE TEXT PASS + PREMIUM-PERSISTENCE REPORT BANKED — READ FIRST)

### 1. Website — text pass shipped, screenshots still owed

Shipped to `site/index.html` (auto-deploys from `main`):
- Hero HUD numbers now match the v1.10.0 benchmark: **2,128,194** samples (`replay_count` in
  `grade_baselines.json`, the same field the old 2,129,888 came from) and **567** matchups
  (`by_matchup` entries in `grade-benchmarks.ts`). ⚠ Re-check both after any benchmark rebuild.
- Copy covers friendlies: the headline is now "...your Slippi *Ranked* sets — and your
  friendlies.", and the sub and HUD heading say "every ranked set and friendly".
- A new middle row of feature cards: **Friendlies graded too**, **Live opponent scouting**
  (Premium) and **Stream overlay** (Premium). The overlay card exists to fill the 3-column grid, since
  two cards would leave an empty cell.

⚠ **Still owed: two screenshots, which must be taken on the Windows machine** (this MacBook has no
`.slp` replays):
- **Grading → Unranked & Direct**, post-parity layout (see section 3 of the 2026-10-07 banner).
- **Live Session tab**: `npm run tauri dev` → Live Session → `[dev] Load last session` fills it
  without playing.
Replace opponent connect codes with fake ones by editing pixels, not blurring. Pair the shots by
**aspect ratio** in the showcase (wide with wide, portrait with portrait, `.shot-row.triple` for 3-up).

### 2. Premium not persisting across launches — reported, NOT reproduced, still OPEN

Joey relayed that a couple of users must re-check or re-link Discord **every time they open the
app** to get Premium. Waiting on details from the user. Findings so far:
- **The Discord refresh grant works.** A bogus `refresh_token` returns `400 invalid_grant`, not
  `401 invalid_client`, so the 2026-06-16 Public Client fix is live. ⚠ That rules out the June
  weekly re-link cause.
- **The deployed `srs-discord-check` worker matches `workers/discord-check/index.js`**
  (`{"premium":false,"reason":"auth_invalid"}` for a bogus token).
- **App code only clears Premium on a definitive worker answer** (`auth_invalid` after a failed
  refresh, `no_role`, `not_in_guild`). All state is in small localStorage keys, so there is
  nothing to throttle localStorage commits.
- **The question that splits it:** on reopen, does the sidebar show **Connect Discord** (token
  wiped — if the connect code and replay folder ALSO reset, the webview's localStorage isn't
  persisting, and Discord isn't the cause) or **"\<name\> — Not a patron"** that Re-check fixes
  (the worker is returning a wrong answer)? Also ask for their OS and app version.
- ~~Minor, real: `refreshDiscordToken` clears the refresh token on ANY 4xx~~ **FIXED 2026-10-15 on
  branch `fix/discord-refresh-token`** (see the 2026-10-15 night banner). Turned out worse than noted:
  any failed refresh at the weekly expiry (network, 5xx) logged the patron out.

### 3. Card billing: grill DONE, plan APPROVED, build STARTED on branch `feat/card-billing`

**Pick up here on the other machine.** Everything is in **`docs/plans/direct-billing.md`**:
decisions #1–10 from the grill, the facts from Stripe's Managed Payments docs, and the approved
build plan (premises, architecture, 8 slices). Terms are in `CONTEXT.md` (**Premium, Subscription,
Device, Pass**). In one line: $5/month through Stripe **Managed Payments**, sign in with an emailed
code first, one Device (newest wins), a 3-day Pass that renews itself, 7 days of grace when our
server can't be reached, and a declined card ends Premium. **The Discord/Patreon/Ko-fi route is
untouched and out of scope** (Joey: keep it separate).

**Where the build stands:** `git switch feat/card-billing`. The only commit there is the
`workers/billing/` package scaffold (test tooling, no worker code). **NEXT: Slice 1, the sign-in
round trip.** Write the worker's `/auth/start` + `/auth/verify` tests first (Miniflare + D1).
- ⚠ `npm install` in `workers/billing` needs **`--legacy-peer-deps`**. Without it, npm 10.9.8
  fails with "Cannot read properties of null (reading 'edgesOut')".
- `@cloudflare/vitest-pool-workers` is pinned to **0.22.0**, the last release older than two
  weeks at the time; it bundles wrangler 4.124.0, which is also what the package pins.
- ⚠ **Keep the card UI behind a dev-only flag until slice 8.** `main` gets released from, so a
  half-built purchase flow must not be able to reach users.
- **Not releasing yet** (Joey, 2026-10-09). No version bump, no tag.

**Joey's setup tasks** (needed before slice 1 can be demoed end to end; Claude never handles the
secrets, Joey runs `! npx wrangler secret put …`): activate Managed Payments + accept its terms in the
Stripe dashboard; create the $5/month product with an eligible software tax code (test mode is
enough to start); make a Resend account and verify a sending subdomain of slippirankedstats.com
(⚠ leave the grey-cloud `@`/`www` DNS records alone); and a private Discord channel webhook for the
hourly alert.

Stripe docs feedback was offered and NOT approved, so it wasn't sent.

---

## ⚠ SESSION HANDOFF — 2026-10-07 (v1.12.0 — UNRANKED GRADING + OBS INPUT VIEWER — READ FIRST)

> **Shipped as v1.12.0.** 199 JS tests / 19 files green, 4 Rust tests green, `tsc` clean,
> `vite build` clean, `cargo` clean with no warnings.
>
> ⚠ Three things in here were built but never exercised in real play, so treat them as unverified:
> **Mod X alone over USB serial** (the field flows; the pad lighting was never watched),
> the **Lightshield / Midshield analog bands** (`0.15-0.55` / `0.55-0.97` are an ESTIMATE — unlike
> the mod band, they were never measured on hardware, and measuring the mod band changed the
> answer), and the **20XX skin**, which was never looked at.

### 1. Unranked & Direct grading — BUILT, in the working tree

The Grading tab now has **Ranked / Unranked & Direct** sub-tabs, and the unranked side shows real
per-game grades. Ranked is byte-identical (the sub-tab wrapper is a pure insertion).

**The structural fix: `game_stats` stores the parser's STATS, not the rendered grade.** One row
per game, keyed on `filename` (the basename — ⚠ never `filepath`, which is absolute and moves).
The grade is derived in memory on every read.

That choice is the whole point, and the numbers are why:

| | cost |
|---|---|
| re-score the whole corpus from stored rows | **~0.1 s** |
| re-parse the corpus from replays | **~75 min, ~50 GB of reads** |
| storage, 15,061 rows | **6.7 MB** (vs ~31.5 MB storing rendered breakdowns) |

**⚠ The version token is now SPLIT, and this is the decision that makes grading releases cheap
(Joey, 2026-10-07):**

| stored column | compared against | on mismatch |
|---|---|---|
| `stats_version` | **`PARSER_STATS_VERSION`** (new, in `parser.ts`) | re-parse the replay — 75 min |
| scoring | `GRADE_VERSION` (= `BENCHMARKS_VERSION` + `GRADING_LOGIC_VERSION`) | re-score in memory — 0.1 s |

`PARSER_STATS_VERSION` is currently **1**. **Bump it ONLY when a change alters the stat numbers a
replay produces.** ⚠ **Getting this wrong is silent** — stale stats score cleanly and look right.
When in doubt, bump it: the cost is time, the cost of not bumping is wrong grades nobody can see
are wrong. `scripts/test_parity.py` remains the guard on parser stat changes.

Note `GRADING_LOGIC_VERSION` was deliberately **left alone at 8** so `GRADE_VERSION` is
byte-identical and no existing ranked grade invalidates.

**Scope decisions taken:** unranked + direct only (ranked per-game backfill deferred — it would
retire the 20-min ranked regrade, but widens the blast radius of a first release); gating
inherited unchanged from the Ranked side.

**Files:** `src/lib/game-grading.ts` (batch job, scoring, stores), `src/lib/grade-queue.ts`
(metadata gates), `game_stats` schema + CRUD in `db.ts`, `PARSER_STATS_VERSION` in `parser.ts`,
sub-tabs + the unranked view in `GradeHistory.svelte`. Design doc:
`docs/plans/per-game-grade-persistence.md`.

**Batch-job traps already handled — don't undo them:**
- ⚠ **The queue is built from the DATABASE, never from `filteredGames`.** Those stores apply the
  sidebar Date Range, so a user on "Last 30 Days" would grade 30 days and be told they were done.
  `countGameStatsQueue` exists for exactly this reason, and the button's count comes from it.
- ⚠ Paths resolve through `replay-index.ts`, and the directory walk is **not** in a bare
  `catch {}` — that is why the equivalent ranked fix repaired nothing the first time.
- Resumable with no checkpoint: the queue *is* "no row at the current `stats_version`".
- Never run it on launch or tab open — the v1.8.8 startup auto-scan already reads replays over
  the same IPC channel.
- A frameless replay (`avg_stock_duration === null`) is **stored anyway** and filtered at grade
  time, so the job never re-reads it hunting for stats it does not have.

### 2. Three corrections to things previously written down here

1. **Joey has 15,585 non-ranked games, not ~4,900.** Verified directly in `JOEY_870.db`: 17,832
   total = 10,666 unranked + 4,919 direct + 2,247 ranked. The old figure was the *direct* half
   only (the v1.8.13 backfill number). Any estimate built on ~4,900 is 3× too small.
2. **Parse + grade is ~9 ms/game, not 0.3 s.** Measured over 240 real replays through the app's
   own `parseSlpBytes` + `gradeGame` (3.1 ms read / 5.6 parse / 0.06 grade). The ~0.3 s is what
   the *in-app* loop pays, so there is a **~30× gap sitting between the WebView and
   `plugin-fs`/`plugin-sql`** — not in the parser and not in the scorer. ⚠ Nobody has
   instrumented which layer eats it. Put `console.time` around read / parse / DB write in the
   real loop before optimising anything.
3. **The Grading tab is NOT fully Premium**, despite what `CLAUDE.md` implies. `GradeHistory.svelte`
   has no `PremiumGate` at all: free users already see letter grades, scores and the distribution
   bar; `$isPremium` gates only the per-stat breakdown and the By Matchup view. Fix that line in
   `CLAUDE.md` when convenient.

### 3. OBS input viewer — BUILT (memory source), USB source designed and proven, not yet coded

**Shipped shape:** a new `inputs` element on the stats overlay (default OFF — it is the only
element needing a second process), with **three skins** and a **size** picker:

| skin id | label | notes |
|---|---|---|
| `controller` | Analog | GameCube shape; arrangement + colours from m-overlay's default skin |
| `digital` | Digital | box / B0XX; layout measured from a reference image |
| `20xx` | 20XX | flat blocks, ported from m-overlay's `20xx.lua` |

⚠ **The skin ids are persisted (`srs_inputSkin`); only labels/order are cosmetic.** Renaming an id
silently resets everyone's choice.

**Data source today: Dolphin's memory** (`src-tauri/src/dolphin.rs`, Windows only — macOS needs
`task_for_pid`, ~1% of users, deliberately unsupported). Technique is m-overlay's (MIT,
© 2020 Bkacjios):
`CreateToolhelp32Snapshot` → `OpenProcess(VM_READ)` (**no admin needed**) → `VirtualQueryEx` scan
→ `ReadProcessMemory`, mapping guest `0x80000000`+.

⚠ **Find the arena by the GameCube DISC MAGIC** (`C2 33 9F 3D` at offset `0x1C`), not by
m-overlay's size/type test and not by the string "GALE01". Measured on a real Slippi Dolphin: its
largest `MEM_MAPPED` region is 28.5 MB, which is *not* a multiple of 32 MB and that test rejects;
and "GALE01" appears 6 times in Dolphin's own game-list cache with no game booted. There are
**four aliased arenas** and all are live — an early "only one is live" reading was an artifact of
sampling 4 MB for 150 ms.
Validated live: frame counter `0x80479D60` ticks **+30 in 0.5 s = exactly 60 fps**.
Melee NTSC 1.02 controller block: base **`0x804C1FAC`**, stride **`0x44`**; `+0x00` buttons (u32,
low half), `+0x20/+0x24` stick, `+0x28/+0x2C` c-stick, `+0x30/+0x34` analog L/R, `+0x41` plugged.
⚠ Memory is **big-endian**; native-order reads give plausible-looking garbage, not an obvious
failure. ⚠ `plugged` is 0 on a connected port and 255 on an empty one — backwards from its name,
so it is exposed raw and the page treats `!= 255` as present.

**Transport: Server-Sent Events on 127.0.0.1**, port 14524 upward (14523 is the Discord OAuth
callback). SSE over WebSockets because it needs no new dependency. ⚠ This is a deliberate, scoped
exception to the overlay's server-less design: everything else still goes through
`stats-state.js`, and **the port is advertised through that file**, so the socket stays a detail
of one panel. Started on demand by the toggle, never at launch.
⚠ **Prime the first frame on connect.** "Send only on change" alone means a client connecting
while the state is unchanged receives *nothing* and cannot tell "connected, idle" from "not
connected". This shipped broken once.

**Layout traps, all paid for once:**
- ⚠ `#root` was `position: fixed; inset: 0`, so anything added as a sibling landed *under* it at
  the top-left. A `#stage` wrapper now owns the viewport and both stack inside it.
- ⚠ The viewer is **pinned to the bottom of the stage, out of flow**. In normal flow, transient
  panel content (opponent line, post-set grade, rating change) pushed it down and let it spring
  back — a visible jump every set. Because it is out of flow, the preview's height measurement
  must **add** its height, not `max()` it.
- ⚠ The preview box measures itself (`postMessage` → `__srsOverlayHeight`) but that measurement
  **supplements** the aspect-ratio, never replaces it. Replacing it let one early short
  measurement become the whole box height, and `overflow:hidden` clipped everything below.
  Grow-only: root font-size is `4vmin`, so shrinking height under width oscillates.
- ⚠ The in-app preview boots via `render()` and **never calls `apply()`**, so anything `apply()`
  drives must be started in the preview boot too (`syncInputStream`). Otherwise a feature works
  in OBS and is invisible in the only place it can be checked without playing.
- ⚠ Overlay JS lives inside a **TypeScript template literal** — a backtick anywhere in it
  (including comments) terminates the literal. Broke the build twice.
- ⚠ Sizing is in **em** off one container font-size, never `transform: scale()` (which softens
  text — same reason Ctrl +/− uses Chromium zoom). Width/height in em on an element with its own
  `font-size` resolve against *that* size, so button labels live on a child.

**Mod X / Mod Y inference (memory source only) — measured, not guessed.** 30 s capture of a real
box: every MODIFIED input landed at vector magnitude **≤ 0.796**; every full one at **≥ 0.99**
(cardinals 1.00, full diagonals 0.9906–0.9914). Band is **0.15–0.90**, sitting in that gap.
⚠ **Judge the vector magnitude, never the individual axes.** A full diagonal is ~(0.70, 0.70):
each axis looks "intermediate" while the magnitude is 0.99. Per-axis testing lit a mod on every
plain diagonal.
⚠⚠ **A modifier pressed ALONE is undetectable from memory, at any threshold** — it leaves the
stick at neutral, byte-identical to touching nothing. This is the whole reason for the USB source.

**USB source — BUILT and working (`src-tauri/src/boxx.rs`).**
The controller (a Pico box running **HayBox**) is a composite device exposing the game controller
*and* a CDC serial port **simultaneously** — no mode switching, contrary to the initial worry that
HayBox's "B0XX input viewer" backend was exclusive with XInput.

| | |
|---|---|
| discovery | VID/PID `0738:4726` (B0XX identity; Windows mis-attaches an Xbox 360 driver, so go by the **bus-reported** name `TinyUSB Serial`) |
| start streaming | **assert RTS** — silent without it, this was the missing piece |
| framing | 25 bytes: 24 ASCII `'0'`/`'1'` + `\n`, ~167/s (firmware sends 1 report per 5 clocks) |
| button order | indices **0–19**: start, y, x, b, a, l, r, z, up, down, right, left, modX, modY, cLeft, cRight, cUp, cDown, LS, MS |
| index 23 | **constant `1`** — `_report[23] = ASCII_BIT(true)` in HayBox's `B0XXInputViewer.cpp`; a useful fingerprint |
| Mod X alone | **visible** — confirmed as a single-index press |

⚠ **Serial is exclusive**: the user's existing B0XX Input Viewer holds the port, confirmed by an
"Access denied" open. Using ours means closing theirs.
⚠ **Does not replace the memory source** — it is B0XX/HayBox only, so GameCube and keyboard users
still need memory. It is a second path, not a migration.
⚠ **BOTH DTR and RTS must be asserted.** b0xx-viewer-rs only documents RTS, so that is all the
first implementation set — and the port then opens cleanly while every single read times out,
which is indistinguishable from the feature not working. DTR is the USB-CDC "host is listening"
signal. This cost an hour.
⚠ **A read timeout is NOT fatal.** It just means no report arrived in the window. Returning on it
(the first version did) kills the connection on the first quiet moment and the source never
produces anything. Do not clear the line buffer on a timeout either — one can land mid-report.
⚠ **Idle captures prove nothing.** Three separate "all zeros over serial" readings were nearly
called a failure; checking Dolphin's memory over the same window showed **zero presses there
too**, i.e. nobody was at the controller. Always corroborate an idle result against a second
channel before concluding.

**How the two sources combine:** `boxx.rs` runs its own thread and publishes an optional
`digital` field on the existing snapshot. The Digital skin prefers it when present and falls back
to analog inference otherwise, so no box (or another viewer holding the port) simply means the
field is absent and nothing regresses. ⚠ `BoxState::parse` requires the firmware's constant
terminator at index 23, so an unrelated device on the same VID/PID can never be decoded as
"all buttons released".

**Reference art:** the replaced viewer's PNGs were used briefly to measure layout and then
**deleted** — they are not ours to ship. Nothing third-party is bundled; all shapes are CSS/SVG.
### 3b. Per-game grade on the OBS overlay (v1.12.1)

v1.11.0 gave unranked/direct a per-game grade **in the app**, but the overlay never showed one:
everything that drives the post-set bridge sits inside `isComplete`, which is
`isRanked && ...` in `watcher.ts`. That gate predates per-game grading and was simply never
revisited. Streaming friendlies showed rank and inputs but never a grade.

Fixed by publishing a **per-game** `lastOverlaySet` entry after every non-ranked game.
⚠ Deliberately NOT routed through `isComplete`: that path is set-shaped — it refetches Rating
(which friendlies never move, and a phantom refetch writes junk snapshots), writes `set_grades`,
and assumes a win or a loss.

⚠⚠ **The watcher change alone did nothing, and the real bug was in the overlay page:**

```js
if (s && s.opponent) { if (postSet) endPostSet(); }   // ran FIRST
```

In unranked the opponent card stays up for the entire run, so `s.opponent` is always truthy —
that branch matched every time and dismissed the bridge before the branch that displays it could
run. Correct for ranked (where `activeSet` is cleared on completion), fatal for per-game.
`apply()` now checks for a NEW `setId` first, and only drops a bridge on opponent-present when the
entry is a set.

Other per-game differences: `OverlaySetResult.result` gained `"none"` (a quit-out outside ranked
is neither), a `perGame` flag switches the wording to GAME / "GAME GRADE", `ratingBefore` is null,
and the hold is **20 s** (`PERGAME_MS`) not 3 min — `contextHtml` renders the bridge INSTEAD of the
opponent line, and you are still playing that person.

### 3c. View parity + affordances (v1.12.2)

**Released in v1.12.2.**

- **Ranked and Unranked Grading views now match.** Same header shape, same History / By Matchup
  split, same distribution and filters. ⚠ The ONLY intentional difference is the unit: Ranked
  counts **sets**, Unranked counts **games**. Never sum or swap them — one unranked `match_id` is
  an entire connection, not a best-of-three.
- **Shared, not copied:** `src/lib/matchup-summary.ts` (pure, 7 tests) + `MatchupTable.svelte` +
  `GradeDistribution.svelte` + `GradeFilterBar.svelte` are all used by both views.
- ⚠ **Never derive losses by subtraction.** The old ranked matchup code did
  `losses = entries.length - wins`, fine when every entry is a win or a loss. Outside ranked a
  quit-out is neither, so that would file every friendly quit-out as a loss. Counted explicitly
  now, pinned by a test.
- **Row expansion was undiscoverable** — a small grey chevron reads as decoration, so the
  per-stat breakdown was effectively hidden. Now a 26px accent disc + an explicit "Click any
  set/game/matchup for its full stat breakdown" line. ⚠ Its grid column had to widen 20px → 30px
  or the larger control overflows and shifts the row.
- Overlay: L/R labels live in `<u>` (underlined by default — `text-decoration: none` was missed),
  and the Z pill was 0.44em tall against a 0.4em glyph.

**Released 2026-10-07** as v1.12.2 (tag `v1.12.2`, commit `a0d7ef4`). v1.12.1 published cleanly on
both platforms first, so v1.12.2's release notes are its own section only — they do NOT fold
v1.12.1's forward, unlike v1.12.1 which folded in v1.12.0.

⚠ **[2026-10-09: card + copy SHIPPED; screenshots still owed — see the 2026-10-09 banner]** **STILL OWED TO THE WEBSITE — not done, despite appearances.** `b5c6aa5` refreshed
`site/screenshots/overlay-preview.png` and dropped the ranked-only framing, which makes the live
site *look* updated. It is not: there is still **no Grading → Unranked & Direct screenshot and no
feature card** for it in `site/index.html` (grep it for "unranked" — the only hit is the word
"friendly" in the scan blurb). Needed:
- A fresh capture of the **post-parity** Unranked & Direct view. ⚠ The screenshots Joey pasted
  during the session show the **pre-parity** layout (the separate "GRADED" card, no History / By
  Matchup split) — they were the complaint, not the deliverable, so they cannot be reused.
- Opponent connect codes replaced with **fake** ones. Joey's call: edit the pixels, do not blur —
  short high-contrast text often survives a blur. Pillow is installed in `.venv`.

💡 **Pasted screenshots survive a `/compact` in the transcript, even though they leave context.**
`~/.claude/projects/<project-slug>/<session-id>.jsonl` keeps every pasted image as a base64
`{"type":"image"}` block alongside the message text. Filter lines containing `"type":"image"`,
`json.loads` each, and `base64.b64decode` `message.content[].source.data`. Recovered 10 images
this way after the compact. Worth remembering — this project reviews UI by screenshot constantly.

### 4. Still open

- **Tie-aware scoring** — undecided. ⚠ Needs `scripts/raw_stats_v2.sqlite` (0.87 GB, gitignored,
  Windows-machine only); deleting it turns a minutes-long query into another ~20-hour rescan.
- **Quit-out games are still averaged into SET grades** (12/1506 sets, mean +3.94, 4 letter
  changes). Should ride along with whatever regrade comes next rather than cause its own.
- **Ranked per-game backfill** — would make the 20-min ranked regrade sub-second.
- **Session timer** still never validated in a real unranked session.

---

## ⚠ SESSION HANDOFF — 2026-10-06 (v1.11.0 — PER-GAME GRADES, QUIT-OUT = NO RESULT — READ FIRST)

> **v1.11.0 shipped the same evening as v1.10.0.** Everything below about v1.10.0 still applies;
> its release-notes section was FOLDED INTO the v1.11.0 section (the workflow publishes only the
> newest one) and **rewritten** — Joey: the original opener was "way too dramatic and you're gonna
> scare people". **Release notes should say what changed in short, plain terms and skip the
> sweeping analysis.** Keep that style.
>
> **What v1.11.0 adds:**
> - **Per-game grades** (`gradeGame` in `grading.ts`, Grade column + reveal card on the Live
>   Session tab). Grading per GAME is what unblocked unranked/direct after two stalled attempts:
>   one unranked `match_id` is the whole connection (up to 62 games), so "what is a set?" has no
>   answer, while a game is well defined in every mode and the stat math was never set-specific.
> - **Quit-outs are "no result" outside ranked** (`src/lib/outcome.ts`: `gameOutcome` /
>   `tallyOutcomes`). Quitting friendlies is how people get back to character select, not a
>   forfeit — it made a real 2–2 session read 4–2. Ranked keeps forfeit semantics.
>   ⚠ Two traps found while wiring it: `UnrankedStats` derived `losses = total - wins` (which
>   would file every quit-out as a loss) and the watcher's NOW PLAYING scoreboard did the same,
>   so the card showed 4–2 against the strip's 2–2. **Never derive losses by subtraction.**
> - **Win bonus is RANKED-ONLY** for per-game grades. Joey's call: friendlies are practice.
> - **A quit-out is still graded if it ran ≥ 45 s** (`QUIT_OUT_MIN_FRAMES`). Measured: two real
>   quit-outs ran 2.70/2.72 min against a 2.47-min median for full games, and they are frequent
>   (2 of 6 in one session) — excluding them all gutted the feature in the mode it is for.
> - **Chart drag-to-zoom + `dateFilteredSnapshots`** (see the v1.10.0 notes below for the gotchas).
> - **`[dev] Load last session`** (`src/lib/dev-session-sim.ts`, `import.meta.env.DEV` only,
>   verified absent from production bundles): replays a stored match through the live stores so
>   the live card can be tested without playing. This is why the session timer sat unreleased for
>   two months — there was no way to see it at a desk.
>
> **⏸ NEXT: Ranked / Unranked tabs in the Grading tab.** Agreed with Joey for the NEXT release,
> deliberately not rushed into this one. ⚠ **The blocker is structural: `games` stores metadata
> only (13 columns, no stats)** — per-game stats are re-derived from the `.slp` on every regrade,
> which is why a regrade takes ~20 min. Ranked works because finished grades persist in
> `set_grades`. An unranked view over ~4,900 games therefore needs **per-game grade persistence +
> a batch job with progress**, i.e. the thing CLAUDE.md says to discuss before building. Do not
> compute on tab open (~0.3 s/game = minutes of spinner).
>
> **Also still open:** tie-aware scoring (below), and quit-out games are still averaged into
> SET grades (measured: 12/1506 sets, mean +3.94 pts, 4 letter changes — fold into the next
> grading change rather than forcing its own regrade).


> **State: v1.10.0 prepared this session — version bumped in `package.json`,
> `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (+ both lockfiles), `release-notes.md`
> written. NOT tagged or pushed yet.** Joey tested the whole thing in `tauri dev` on the Windows
> machine and approved. 162 tests, `tsc` clean, `vite build` clean.
>
> **Two defects found by that testing — both would have shipped silently:**
> 1. **Moving replays destroyed grade history.** `games.filepath` is an absolute path captured at
>    scan time, and a regrade re-parses the `.slp` to pick up parser fixes. Joey had reorganised
>    `C:\Slippi Replays\` into subfolders, so 1,976 rows pointed at nothing while every file sat
>    one directory over — the `GRADING_LOGIC_VERSION` 7→8 bump then dropped **211 graded sets, 16%
>    of his history**, showing "No parseable files". Fixed by `src/lib/replay-index.ts`: the
>    regrade falls back to locating the replay by BASENAME across `replayDirs` and writes the
>    corrected path back (`updateGameFilepath`), so the repair is permanent and also unbreaks
>    "Show in folder". Index built lazily, at most once per regrade, only after a path actually
>    fails. ⚠ **The first attempt at this fix ran and repaired nothing**, because the dir-walk was
>    wrapped in a bare `catch {}` — the per-set error now names the index size and the folder
>    problem instead of a generic message. Don't re-silence it.
> 2. **The sidebar Date Range never reached the rating chart.** `snapshots` is a plain writable
>    fed from the API, NOT derived from `games`, so it never came along via `filteredGames`. The
>    rating line drew all of history while the rolling win rate and set annotations beside it
>    (both from `sets`) honoured the filter — two series on one chart on different windows, with
>    nothing saying so. New `dateFilteredSnapshots`; window arithmetic factored into
>    `rangeCutoff()` so the two stores can't drift.
>
> **Also shipped: drag-to-zoom on the rating chart** (`zoom` prop on `LineChart`). A slider under
> the plot was built first and **rejected by Joey as clunky** — permanent chrome for an occasional
> action; don't reintroduce it. ⚠ **The toolbox must be RENDERED for its `dataZoom` feature to
> register the drag handler that `takeGlobalCursor` arms** — with `show: false` ECharts skips it
> entirely and dragging does nothing (shipped dead once, caught by Joey). It is rendered with
> `itemSize: 0` + `showTitle: false` instead. The cursor mode is re-armed after every drag (a
> completed drag drops it) and after every `notMerge` re-render. Zoom start/end live in PLAIN
> variables, not `$state` — reactive ones retrigger the `$effect` mid-gesture — and exist so the
> window survives a data change. The y axis releases its fixed bounds while zoomed, because the
> caller's `max(50, range*0.15)` padding is sized for the whole history and renders a 20-point
> span flat.
>
> **✅ RESCAN COMPLETE 2026-10-06 15:12 (Windows machine, ~20.5 h).** `scripts/grade_baselines.json`
> + `src/lib/grade-benchmarks.ts` regenerated and committed. `BENCHMARKS_VERSION` is now
> `2026-10-06T20:12:46`, so every stored grade reads stale and regrades.
>
> **Completeness — the check that matters, because v1.8.9 shipped a silently incomplete scan:**
> | | July | New |
> |---|---|---|
> | replays | 2,129,888 | 2,128,194 (−0.08%) |
> | ranked / v37 | 1,699,122 / 430,766 | 1,698,082 / 430,112 |
> | player chars | 26 | 26 |
> | matchup combos (≥20) | 636 | 636 |
> | matchup entries in the TS (≥50) | 569 | 567 |
> Same volume, same coverage, no character thin or missing — so the ONLY variable is the fixes.
>
> **Grade impact, measured against Joey's 1,346 stored sets** (harness held the per-game stat
> values fixed and swapped only the benchmarks, so this isolates the benchmark change; the harness
> reproduced all 16,456 stored per-stat scores and all 968 category scores exactly before being
> trusted, and **0 sets changed benchmark bucket**, so nothing is a fallback artifact):
> | | mean | median | predicted |
> |---|---|---|---|
> | overall | +1.48 | +1.60 | — |
> | neutral | −0.02 | +0.00 | flat ✅ |
> | punish | **+3.76** | +4.10 | UP ✅ |
> | defense | −0.08 | −0.10 | DOWN ❌ (see below) |
>
> **159 of 1,346 sets gained a letter; 0 lost one.** S 410→495, A 530→490, B 204→183, C 161→142.
>
> **It is one stat doing all of it: `damage_per_opening` +12.57 mean score.** That is the
> double-counting fix, and the arithmetic closes exactly — 12.57 × its 0.30 Punish weight = +3.77,
> i.e. the whole +3.76 Punish gain. Everything else moved <1 point.
>
> **⚠ The "Defense down" prediction was WRONG and should not be repeated.**
> `avg_stock_duration` did fall as expected (−0.61 score, from including never-died games), but at
> 0.20 of Defense × 0.20 of overall the category moved −0.08 — not noticeable. Don't expect the
> never-died decision to show up in a user's Defense grade.
>
> **⚠ The Falco-vs-Jigglypuff complaint that started this is IMPROVED, NOT SOLVED — and that was
> predictable before the scan.** The audit itself listed Falco-vs-Puff kill% under "NOT bugs
> (verified)". Punish mean 57.04→60.43; D-or-F fell from 58% to 44% of those 106 sets; 28 are
> still F. Checked against the matchup's own 16,751-sample benchmark rather than the global pool,
> those 28 are genuinely Joey's worst sets: `openings_per_kill` 8.12 vs matchup p50 6.67 (worse
> than ~70% of Falcos in the matchup) and `avg_kill_percent` 130.03 vs p50 115.86 (~79%) —
> together half the Punish weight. Across all 106 sets he is ABOVE the matchup median on OPK
> (6.07 vs 6.67), D/O (23.12 vs 19.59) and edgeguard (0.07 vs 0.06); the one real weakness is
> **kill percent** (121.94 vs 115.86, worse than ~63% of Falcos). **So the remaining F grades are
> a real measurement, not a defect — don't go hunting for one.** Moving them would be a scoring
> philosophy change (see the tie-aware scoring decision, still open).
>
> **⚠ Joey's replays ARE on the Windows machine** — `C:\Slippi Replays\`, 20,086 files, 63 GB
> (NOT under the user folder, which is why a `~`-rooted search missed them). So a full in-app
> regrade, which re-parses replays and therefore exercises the 3 app-parser fixes too, can be
> tested there. `JOEY_870.db` holds 17,832 games / 1,346 grades.
>
> **State: MERGED into `main` 2026-10-05 (branch `fix/grading-parity` kept), NO version bump, NO
> tag.** The 3 app-side fixes are live on merge. The 5 benchmark-side fixes do nothing until the
> rescan finishes — `grade-benchmarks.ts` is still July's (buggy) data until then.
>
> **Independently re-verified before the rescan was started (2026-10-05, Windows machine).** All 8
> defects reproduced, and the fixes checked two ways the original audit did not:
> - **Old vs new parser, both sides, on the 8 fixtures:** the old benchmark disagreed with the app
>   on **49 of 192** (fixture, port, stat) values; the new one on **0**.
> - **An UNBIASED corpus** — 210 fresh v3.7 games across 10 characters, 420 player-games, because
>   the 8 fixtures are selection-biased (each was chosen *because* it exposed a known bug, so they
>   can prove the found defects but not the absence of others). Compared **all 18** benchmarked
>   stats, not just the 12 in `PARITY_STATS`. The 12 benchmark-scored stats agree **419/420**, the
>   single miss being the already-known IC ordering residual.
> - **The peppi packing claim confirmed directly:** for `ice_climbers_vs_fox.slp` the follower
>   array is the right LENGTH (11963 = leader frames), which is why this hid — but all 7513
>   non-nulls sit at the front, Nana died 3× (gaps at frames 2670/5193/8363), so values drift
>   after her first death and are **4450 frames adrift** by game end. peppi's non-null count
>   equals the `.slp` post-frame event count exactly, which is what makes
>   `follower_frame_numbers()` a valid realignment source.
>
> **The 6 stats NOT in `PARITY_STATS` all disagree, and all 6 are harmless — don't "fix" them:**
> `PARITY_STATS` is not a hand-picked subset with a blind spot; it is **exactly** the set of
> benchmark-scored, user-visible stats. `CATEGORY_DEFS` (what `SetGradeDisplay.svelte` renders) is
> 14 stats, of which `lead_maintenance_rate` + `comeback_rate` are `ABSOLUTE_STATS` — scored from
> the parser's continuous degree on an absolute curve, the `ABSOLUTE_STATS` branch in `grading.ts`
> short-circuiting **before** the thresholds lookup — leaving the other 12 = `PARITY_STATS`.
> - `lead_maintenance_rate` / `comeback_rate` (61% disagree): rendered AND weighted (0.15 / 0.10),
>   but never benchmarked, so the crude win/loss binary the scan stores for them is written and
>   never read. This is also why the v1.9.0 rewrite of both needed no rescan.
> - `l_cancel_ratio` (99.8%), `inputs_per_minute` (72.6%), `wavedash_miss_rate`, and
>   `hit_advantage_rate` (19.3%): **computed and stored but rendered NOWHERE** — none of them
>   appear in `CATEGORY_DEFS`, so the `DISPLAY_ONLY_STATS` dimming code in `SetGradeDisplay.svelte`
>   is dead for them. `l_cancel_ratio`'s baseline is genuinely broken (sample_size 43,556 of
>   2,129,888 = 2.0%, p5–p75 all 0.0, p90/p95 = 1.0) because the scan samples the frame the player
>   ENTERS states 65–74 — the aerial attack, where `l_cancel` is still unset — instead of the
>   landing-lag frame (70–74) where it is written; the app's guard fires on each state change
>   *within* the range so it catches 65→70. Already known and parked: see `grading.ts:12-14`.
>   **Joey's call 2026-10-05: not worth fixing — nothing the user can see.**
>
> **Also checked and clean:** the benchmark has **no stage filter** (only `n_frames < 60`) while
> the app has excluded non-legal stages since v1.8.14 — measured **0 of 210** non-legal in the
> v3.7 slice, and the ranked dataset is legal-only by construction, so this is a latent
> inconsistency rather than a live skew. LRAS / no-contest games are included by both sides.
>
> **Why:** Joey's Falco-vs-Jigglypuff Punish sub-grades were near-always F although he wins the
> matchup. For the first time, ran the benchmark parser (`scripts/parse_hf_replays.py`) and the
> app parser (`slp_parser.ts`) **on the same replays** (140 public v3.7 games, 280 player-games).
> Every earlier check compared the app with itself (v1.8.11's "891/891" was a recompute) or with
> slippi-js, which is how these survived since April. **The app was right (it matches slippi-js);
> the benchmarks were measuring different quantities.**
>
> **Defects found + fixed (all reproduced on real replays):**
>
> | Side | Defect | Effect |
> |---|---|---|
> | Bench | `damage_per_opening` re-added `o_pct[-1]` when the opponent ended on 0 stocks → last stock counted twice | baseline +~4.4 in EVERY won game, all matchups → winners under-scored on Punish (30% weight) |
> | Bench | `last_hit_by` (a PORT) compared to the 0/1 player-list INDEX | games not on P1+P2 lost kill%/death%/OPK for one side. Ranked = P1/P2 (3/3 sampled), so mostly the ~20% v3.7 slice |
> | Bench | **peppi-py 0.8.6 packs follower (Nana) frames at the front, nulls at the end** — even its raw Arrow struct has no per-frame position | every IC benchmark stat (playing IC AND vs IC) read the wrong frames after Nana's first death. Fix: `follower_frame_numbers()` reads her real frames from the .slp post-frame events; `_follower_lists` scatters them back. `peppi-py==0.8.6` now pinned |
> | Bench | never-died games excluded from `avg_stock_duration` | app's best games compared against a pool with none of them. **Joey's call: include them** (never losing a stock IS great defense) |
> | Bench | tech-chase window stopped at +44 frames vs the app's 45 | missed hits on the 45th frame |
> | App | frame trackers used `-1` as "none", but frames run −123…−1 before GO | a trip opened in the countdown (drifting off Yoshi's Story's ledge from spawn) never resolved → scored a failed recovery. Now `NO_FRAME` (−∞) for all 7 trackers |
> | App | respawn defense checked damage before window-over; window cut by game end never resolved | both read as failures |
> | App | Nana's death undetected when she never respawns (frames just stop) | missed IC edgeguards |
>
> `GRADING_LOGIC_VERSION` 7→8 (regrades re-parse replays, so app fixes reach stored grades).
> Known residual: 1 of 3,360 compared values (a neutral exchange in one IC game — ordering on the
> frame Popo loses a stock while Nana is in hitstun). Not chased.
>
> **Permanent guard:** `scripts/test_parity.py` holds `compute_game_stats` to the app's numbers on
> 8 fixture replays in `scripts/parity_fixtures/` (each picked because it exposed one of the
> above). `expected.json` is generated by `node scripts/gen_parity_expected.ts`;
> `src/lib/parity.test.ts` fails if it drifts from the parser. **Any change to stat logic on
> either side must keep this green.**
>
> **NOT bugs (verified):** Falco-vs-Puff **kill %** — both parsers agree exactly; F there = bottom
> ~28% of the pool. Also sound: neutral win, opening conversion, stage control, attribution
> direction, inverted-stat directions, matchup orientation, filters, percentile math.
>
> **⏸ DEFERRED — tie-aware scoring. Joey's call 2026-10-06: "it's fine for now", revisit for the
> release AFTER v1.10.0.** Not a defect; a scoring-philosophy question.
>
> **The problem:** discrete stats pile up on exact values, and `percentileScore` scores a tied
> value at the BOTTOM of the tied group rather than the middle of it. Measured on the NEW
> (v1.10.0) benchmarks, over 636 matchup buckets:
> | | buckets | share |
> |---|---|---|
> | `tech_chase_rate` p25 == 0 | 516 | 81% |
> | `respawn_defense_rate` p50 == 1.0 | 567 | 89% |
> | `edgeguard_success_rate` p25 == 0 | 77 | 12% |
>
> So in 81% of matchups at least a quarter of the pool tech-chased 0 times in the set; scoring 0
> there is scored as worse than all of them rather than equal to them.
>
> **Why it is not obviously worth doing — both still true against the new pool:**
> - A 0 shared by 35% of the pool mid-ranks to ~17, still an F. It would NOT have rescued the
>   Falco-vs-Puff case (which turned out not to be a scoring problem at all — see above).
> - Applied at the ceiling it reverses v1.8.9's "flawless ⇒ 100": with `respawn_defense_rate`
>   p50 = 1.0 in 89% of matchups, a perfect set mid-ranks to ~70.
>
> **Three options, recommendation first:**
> 1. **Mid-rank at the floor only, keep the saturated-ceiling rule.** Asymmetric but preserves
>    both intuitions — ties at 0 stop being scored as dead last, flawless still scores 100.
> 2. Leave it (where it stands now).
> 3. Full mid-rank — statistically consistent, but deliberately undoes flawless ⇒ 100.
>
> **⚠ Cost depends on a file that is NOT in git.** It needs tie fractions (what share of each
> bucket sits exactly at the floor / ceiling) stored in the benchmarks, which is a **query over
> `scripts/raw_stats_v2.sqlite` — minutes, NO rescan**. That sidecar is multi-GB, gitignored and
> lives only on the Windows machine. **Delete it and this becomes another ~20-hour rescan.**
>
> **How to test on the replay machine:** `git fetch && git checkout fix/grading-parity`,
> `npm install`, `npm test`, `npm run tauri dev` → Grade History shows every grade stale (v8) →
> regrade. Python side: install `scripts/requirements.txt` into the venv, then
> `python -m pytest scripts/test_parity.py`. Expect Punish-heavy shifts only AFTER the rescan.
>
> **⏭ OVERNIGHT RESCAN — run on the ethernet machine.** Tried on the MacBook 2026-10-03: ~5 MB/s
> on WiFi = ~80 h projected, stopped at 53/934 tarballs (partial, discardable data left there). One
> command runs the whole pipeline, and it's safe to re-run after any interruption:
> ```
> git fetch && git checkout fix/grading-parity && git pull
> # venv on Python 3.12 — peppi-py does NOT build on 3.14 (pyarrow wheel missing)
> py -3.12 -m venv .venv            # macOS: python3.12 -m venv .venv
> .venv\Scripts\pip install -r scripts/requirements.txt      # macOS: .venv/bin/pip
> .venv\Scripts\hf auth login        # read token; answer n to the git-credential question
> .venv\Scripts\python scripts/run_rescan.py --check         # preflight: branch, peppi 0.8.6, HF login, parity green, disk
> .venv\Scripts\python scripts/run_rescan.py                 # ranked -> v3.7 -> baselines -> grade-benchmarks.ts
> ```
> `run_rescan.py` writes a NEW `scripts/raw_stats_v2.sqlite` (July's `raw_stats.sqlite` is never
> touched), moves any pre-existing scan checkpoints into `scripts/logs/` on its first run (July's
> would mark every tarball done and make the scan skip everything), keeps the machine awake, and
> logs to `scripts/logs/rescan_*.log`. It does NOT commit — the output is a modified
> `scripts/grade_baselines.json` + `src/lib/grade-benchmarks.ts`.
>
> **Two pre-rescan changes made on merge (not defect fixes — pipeline hygiene):**
> 1. **`--character` now defaults to `ALL`, was `FALCO`.** This is the exact trap that made the
>    v1.8.9 rebuild silently drop matchup buckets for 22 characters. `run_rescan.py` always passed
>    `ALL` explicitly and `--dataset ranked` returns before the character logic entirely, so the
>    pipeline was never at risk — but a manual spot-check run was, and that is how it happened
>    last time.
> 2. **`pytest` added to `scripts/requirements.txt`.** `run_rescan.py --check` shells out to
>    `pytest test_parity.py`, so a venv without it reports "parity test is red" when nothing is
>    actually wrong. ⚠ Keep `peppi-py==0.8.6` pinned when installing — the Nana realignment is
>    written against that exact version.
>
> **NEXT UP:** (1) Overnight rescan (command above). (2) Commit the regenerated benchmarks +
> validate old-vs-new on Joey's sets (Falco-vs-Puff first). (3) Tie-scoring decision. (4) Release
> together with the banked session timer + the longer date-range presets (both below).
>
> **⚠ Expected direction of the rescan's grade shift, so a surprise is distinguishable from a bug:**
> - **Punish UP** — the damage-per-opening fix removes ~4–6.6 from the baseline in every won game,
>   so players' D/O percentile rises. Biggest single mover (30% of Punish).
> - **Defense DOWN slightly** — including never-died games adds the longest possible stock
>   durations to the pool, so everyone else's percentile falls. Joey's deliberate call ("never
>   losing a stock IS great defense"); the rescan locks it in.
> - **More samples in kill%/death%/OPK** — the port-vs-index fix means non-P1P2 games now
>   contribute a side they used to drop, so this changes pool COMPOSITION, not just values.
> - **All IC matchups move, both directions.** Tech chase moves negligibly (5% of Punish).
>
> **Also banked from this session's grill (not started):** per-game grades for unranked/direct +
> a session grade (open question: show in Grade History behind a Ranked/Unranked/Direct filter,
> or Live Session only); Grade History date-range trim (e.g. last week).

---

## ⚠ SESSION HANDOFF — 2026-08-05 (UNRANKED/DIRECT SESSION TIMER + session-strip restyle — BANKED, AWAITING JOEY'S TESTING — READ FIRST)

> **State: committed to `main`, NO version bump, NO tag, NOT released.** Joey wants to use it in a
> real session before it goes out — **"i dont want to do a release until i've gotten the
> opportunity to actually test the new changes" (2026-08-05).** Version stays **1.9.0**, which is
> the version already public, so `release-notes.md` is untouched too. Fold this into the next
> release and bump then. `tsc --noEmit` clean, `vite build` clean, **140/140 tests** (124 + 16 new
> in `session-timer.test.ts`).
>
> **What it is:** a live clock on the Live Session tab showing how long the current
> unranked/direct run against one opponent has been going. **Ranked deliberately has none** — a
> ranked set is a bounded best-of-3 that ends by itself; an unranked/direct `match_id` is the
> ENTIRE connection with no end event, which is the whole reason the question has no answer on
> screen today. Renders in the NOW PLAYING card under the running score.
>
> **⚠ Scope decisions Joey made — don't "fix" these later:**
> - **Live Session tab only, NOT the OBS overlay.** The overlay would need its own
>   `OverlayVisibility` toggle and its own `setInterval` (state writes are event-driven and can't
>   tick), and a clock that appears only in unranked/direct is effectively the mode indicator he
>   rejected back in v1.8.13 — acceptable on the card, where the scoreboard caption already
>   differs, but not on stream.
> - **A resumed run keeps counting from the original start**, rather than restarting or freezing
>   during the gap. Same `match_id` means the players never actually parted; they were sitting in
>   the menu.
>
> **⚠ `started_at` on `ActiveSet` is NOT a run start and must not be used as one.** Three paths
> construct an `ActiveSet` and they disagree about what it means:
> - `showOpponentEarly` → `Date.now()` at the game-start peek ✅
> - `recoverActiveSet` → `gs[0].timestamp`, first game **in the 15-minute recovery window** ⚠
> - the `handleLiveGame` rebuild → `g.timestamp` of the game that just **ENDED** ❌
>
> So a new `run_started_at` field carries the clock's start instead, resolved through
> `runStartFor()` in `watcher.ts` against a `_runStarts` Map keyed by `match_id` (unbounded, same
> as the existing `_completedMatchIds` / `_knownMatchIds` Sets). First path to see a run defines
> its start; every later rebuild reuses it. **That memo is also the mechanism that survives
> `IDLE_CLEAR_MS`** — the 15-minute quiet timeout nulls `activeSet`, but the map outlives it, so a
> run picking back up under the same id keeps its total. Ranked short-circuits and never enters
> the map.
>
> **⚠ The 15-minute recovery window would have lied at launch.** `recoverActiveSet` only queries
> games from the last 15 min, so opening the app into a two-hour run would start the clock from
> whatever fell inside that window. New `getMatchStartTime()` (`db.ts`) does a `MIN(timestamp)`
> over the whole table for that `match_id` — deliberately **not** `getGamesByMatchId`, which would
> load all 60-odd rows of a long run to read one field. Ranked skips the query entirely.
> `games.match_id` has no index, but `getGamesByMatchId` already scans on it and this runs once at
> startup.
>
> **Also: the session strip was restyled** (Joey: "the set count just jammed up against each other
> and the numbers and text are just floating"). The run-on was structural — a 7px label→value gap
> against a 22px item gap meant nothing marked where one figure ended and the next began, so
> "SETS 0–0 WIN RATE — RATING +0.0" read as one sentence. Labels now sit **above** their values
> with hairline dividers between items. ⚠ Two load-bearing details: the divider is an
> `inset box-shadow`, not a `border` (a border costs layout width and shifts every figure 1px as
> items appear and vanish), and `.s-item` has **no `border-radius`** on purpose — rounding clips
> that shadow into a curved tick instead of a clean full-height rule. `tabular-nums` on `.s-value`
> and `.run-clock` stops live numbers twitching the row sideways.
>
> **NEXT UP:** Joey tests a real unranked/direct session. Then bump + release.
>
> **Riding along with it:** the suggestion-box request for **longer date ranges** is now
> **built** (2026-10-05) — 180-day / 1-year / 2-year presets, see the DONE section below. Also
> unreleased, also at 1.9.0, so it goes out in the same bump.

---

## ⚠ SESSION HANDOFF — 2026-08-03 (v1.9.0 — NOTES + LEAD-MAINTENANCE FIX + LIVE TAB REWORK — READ FIRST)

> **State: ✅ RELEASED (2026-08-05).** `v1.9.0` is tagged on `17cf0eb` and pushed; the GitHub
> release published at 2026-08-05T00:27:24Z with the Windows `.exe`, the universal `.dmg` + sigs,
> and `latest.json`, so auto-update has gone out to users. `tsc --noEmit` clean, `vite build`
> clean, **124/124 tests**.
>
> ⚠ This banner previously said "prepared but deliberately not tagged" (Joey had held the release
> on 2026-08-03) and was **not updated when the tag actually went out** — which sent a later
> session the wrong way. **Check `git tag` / `gh release view`, not just this banner.**
>
> **Post-review fix (2026-08-04, `a51bf10`): the tab strip scrolls instead of clipping.** Found
> testing the 1.9.0 build on a normal MacBook window — eight tabs overflowed a plain flex row and
> cut off **Notes**, which is last and can't be moved (persisted index). Joey picked scrolling over
> wrapping. Affordance details and the two load-bearing CSS rules are in CLAUDE.md's v1.9.0 bullet
> (7); the epsilon in `tab-scroll.ts` exists because `zoom` yields fractional widths.
>
> **✅ THE OPEN GATING DECISION IS CLOSED (2026-08-04): the Notes tab ships FREE.** Joey decided
> the standalone tab stays ungated — no `PremiumGate` in `Notes.svelte`, and nobody should "fix"
> its absence later. The live-session panel remains Premium only because it lives inside Live
> Session's `$isPremium` gate. This shipped that way in v1.9.0.
>
> **⚠ LEAD MAINTENANCE WAS BADLY BROKEN — FIXED HERE (`GRADING_LOGIC_VERSION` 6→7).** Joey
> reported winning a set without dropping a stock and getting a B. Confirmed against his real
> database (`raw=0.58`), then derived: **0.58 was the stat's mathematical ceiling for every
> player.** Two compounding defects:
> - The size nudge docked by the PEAK lead (`marginMax`), not by what was given back — so
>   dominating was punished.
> - `troughAfterUp` is structurally pinned at **+1**: stocks are lost one at a time, so the moment
>   you first go ahead the margin is exactly +1 and the running minimum records it. `leadCbPos`'s
>   `m >= 2 → 1.0` branch was therefore **dead code** for lead maintenance.
> - They compound: not dipping requires never losing a stock, which forces `marginMax` to 4, which
>   triggers the maximum penalty. `0.70 − 0.04×3 = 0.58`.
>
> Now measured as the worst **drawdown from the running peak** (`maxGivenBack` / `lowAtGiveBack`).
> Surrender nothing → 1.0, whatever the lead's size.
>
> ⚠ **My FIRST attempt at this fix was also wrong, and Joey caught the second one in the app.**
> Both failures were the same mistake as the original bug — feeding the formula a quantity that
> didn't mean what its name suggested:
> - Attempt 1 used `marginMax − troughAfterUp` as "given back". That measures how much the lead
>   **grew**, since the trough is pinned at the entry point. Caught by a unit test.
> - Attempt 2 forgot that **every won game ends with you ahead**. A game trailed the whole way and
>   then closed out registered as "went ahead and never gave any back" → a free 100. Joey found a
>   real 1–2 **SET LOSS** vs `PZPR#0` scoring **100** on lead maintenance, because its two losses
>   were null and the one win was this trivial case, so the average was exactly 1.0.
> - Fix: **a margin only counts as a lead while `opp.stocks > 0`.** Taking someone's last stock is
>   winning, not going ahead. Mirrored as `playerAlive` for comeback.
>
> **`leadMaintenanceDegree` / `comebackDegree` are now exported from `slp_parser.ts`** and unit
> tested in `lead-comeback.test.ts` — deliberately over **stock-count paths** (`[[4,4],[4,3],…]`)
> rather than margins, because the `oppAlive` rule cannot be expressed in margins at all. Don't
> "simplify" those fixtures back to margins.
>
> **No rescan needed:** `lead_maintenance_rate` is in `ABSOLUTE_STATS` (never benchmarked), and
> `parse_hf_replays.py` only stores a crude win/loss binary for it, so the Python side is
> irrelevant to scoring. This is a TypeScript-only change.
>
> **Also in this release:** the Live Session tab was reworked (session figures → a compact strip at
> the top; two-column grid, live match left / notes right; the Rolling 20-Set Win Rate chart moved
> to Rating History). Ctrl +/− now uses Chromium's **`zoom`** instead of `transform: scale()` —
> `transform` scaled rendered output without reflowing, which is why text went soft, why it needed
> a `100/zoom vw/vh` counter-hack, and why charts never re-fitted (ResizeObserver saw the
> untransformed size). Chart resizes are coalesced to one per animation frame (they were running a
> full ECharts re-layout on every observer callback during a window drag). Zoom persists as
> `srs_uiZoom`; the 20-snap average toggle persists as `srs_showRatingAvg`.
>
> ⚠ The 20-snap toggle was **first built as a clickable legend entry** and Joey couldn't find it —
> it rendered identically to the static label it replaced. Controls belong in the control row;
> legends describe. Don't move it back.
>
> **The notes feature itself** (built earlier this session) is described in full below. The DDL and
> every CRUD statement were executed against real SQLite (`node:sqlite`) including index-usage
> query plans, and `notes.db` was confirmed created by the real app with the right schema.
>
> **What it is (Joey's ask):** when you run into an opponent, the app pulls up any notes you've
> previously left for yourself about that person — quick bullets, on screen before the match
> starts. Extended mid-request to **matchups as well as people**.
>
> **Two kinds of note, one table:**
> - **opponent** — keyed by connect code. "Always techs in place off the top platform."
> - **matchup** — keyed by (**your** character → **their** character), *directional*, because
>   Fox-vs-Marth and Marth-vs-Fox are not the same problem. `player_char = ''` is a deliberate
>   wildcard meaning "any character I play", for facts about the opposing character rather than
>   about the pairing.
>
> **Storage: a NEW `notes.db`, deliberately NOT the per-connect-code DB.** Same pattern as
> `scanned.db` (`getNotesDb()` in `db.ts`). A note is about a *person*, not about which of your
> accounts you happened to face them on: linked codes must all see the same notes, and switching
> your primary connect code must not strand them in a file the app stops opening. Absent keys are
> `''` rather than `NULL` throughout, so every lookup is plain equality instead of the
> NULL-never-equals-NULL footgun on an indexed column. Two indexes, both confirmed used by
> `EXPLAIN QUERY PLAN`.
>
> **One row = one bullet**, not one blob per subject. Bullets are what actually gets written
> mid-session (one field, hit Enter), and individually addressable rows are what make pinning,
> deleting the one that stopped being true, and capping the live list possible.
>
> **The whole table is resident in memory** (`notes` store in `notes.ts`, loaded once in
> `App.svelte`'s `onMount` — *not* lazily when the Notes tab is first opened). A note list is
> hundreds of rows at the very most, and keeping it resident means the live panel renders
> synchronously off the same store update that puts the opponent on screen. That's the one moment
> the feature has to be instant, and it must work whether or not the Notes tab was ever visited.
>
> **Why the timing works at all:** v1.8.13/v1.8.14 already put the opponent's code AND both
> characters on screen at game *start* (the `.slp` header peek, ~100ms). So the notes panel is
> populated before the match loads. Nothing new was needed in the watcher for this.
>
> **Files:**
> - `src/lib/notes.ts` — pure matching/sorting/grouping (unit-tested) + the `notes` writable,
>   the `activeSetNotes` derived, and the async actions. Imports `store.ts`, never the reverse —
>   putting the writable in `store.ts` would have made the derived's dependency on
>   `notesForContext` a cycle.
> - `src/lib/db.ts` — `getNotesDb()` + `NoteRow` + CRUD.
> - `src/components/NoteList.svelte` — one bullet per row: click to edit, Enter saves,
>   Escape cancels, blur saves, ★ pins, ✕ is **two-step** (turns into "Delete?", auto-disarms
>   after 4s). There's no undo, so a single stray click must not destroy a note written weeks ago.
> - `src/components/NoteComposer.svelte` — the write box. Enter submits, Shift+Enter newlines.
> - `src/components/OpponentNotes.svelte` — the live panel, rendered under NOW PLAYING in
>   `LiveRankedSession.svelte`. Shows both lists plus a composer with a **This player /
>   This matchup** target toggle (defaults to player; a note jotted mid-set is nearly always
>   about the person). The matchup half hides and the toggle disables when either character
>   isn't known yet — a recovered session has no header read at all.
>
> ⚠ **The panel is NOT gated on `activeSet`, and that's the point.** A ranked set clears
> `activeSet` the instant someone reaches 2 — and the moment you actually want to write a note is
> *right after* playing someone, not during. So `liveNoteSubject` (in `notes.ts`) falls back to
> the last game of `liveGameStats` when nothing is live, the panel stays put until the next game
> starts, and it gets a small **"last opponent"** chip so it's clear NOW PLAYING is gone.
> `liveGameStats` already resets on a session gap, so this can't resurrect somebody you played
> last night. Per-game rows carry no display name, so `preferredTag()` recovers one from their
> own notes — which also means a player you have notes on is named on screen even if the profile
> fetch fails outright.
> - `src/components/tabs/Notes.svelte` — new tab (index 7). Browse/search/filter every note, and
>   write notes **ahead of time** for someone you aren't playing: the connect-code field is an
>   input backed by a `<datalist>` of everyone you've actually played (most-played first), so a
>   code you've never faced is still typable.
>
> ⚠ **`activeTab` is persisted as an integer index, so the Notes tab was APPENDED (7), not
> slotted next to Live Session where it belongs conceptually.** Inserting mid-list would silently
> move every existing user to a different tab on update.
>
> ⚠ **Notes are deliberately NOT on the OBS overlay, and shouldn't be.** The panel is a scouting
> report on the person you are playing; putting it on stream hands it straight to them. This is a
> different call from the v1.8.14 last-season strip (which was "out of scope, easy to add later")
> — this one is "don't".
>
> **`syncOpponentTag()`** is called from `applyOpponentProfile()` in `watcher.ts` (one line) so a
> player who renames themselves doesn't sit in the Notes tab under a tag they haven't used in a
> year. Guarded twice — no-ops unless they actually have notes and the name actually changed —
> so it isn't a write per set.
>
> **✅ COMEBACK HAD THE EXACT MIRROR BUG — ALSO FIXED HERE.** Found while answering "does the
> grading cover every outcome". `highAfterDown` was a running MAXIMUM seeded at the −1 entry point,
> so the comeback base could never fall below `leadCbPos(-1) = 0.30` — the floor unreachable
> exactly as the lead's ceiling was — and the depth nudge then *added* credit for how deep the hole
> was even when none of it had been climbed out of. Measured: **being 4-stocked scored 31.5 while
> going down one and never recovering scored 22.5** — a blowout beat a close loss.
> - Now the mirror of the lead measure: best **run-up from the running trough**
>   (`maxClawedBack` / `highAtClawBack`), gated on `playerAlive` so being taken to zero doesn't
>   count as falling further behind. Recovering nothing = 0.
> - Folded into the **same** `GRADING_LOGIC_VERSION` 7 bump, so it cost no extra regrade. Doing it
>   after the release would have needed a v8 and a second full regrade.
> - ⚠ **Getting four-stocked is the only path that recovers nothing** — taking any of their stocks
>   is a recovery — so a "shallow no-recovery" test case cannot be constructed. Don't try.
>
> **DECISION FOR JOEY (deliberately left as-is, one-line change):**
> 1. **Premium gating.** The live panel inherits the Live Session tab's existing `$isPremium`
>    gate for free. **The new Notes tab is currently ungated.** CLAUDE.md says to discuss gating
>    before building it in, so it wasn't guessed at. If it should be Premium it's a `PremiumGate`
>    wrapper in `Notes.svelte`, same as `LiveRankedSession.svelte`.
> 2. **Not eyeballed against a live game** — same limitation as v1.8.14. What to watch: that
>    notes for a known opponent are already up when the match loads, and that the matchup line
>    names the right pairing.
>
> **What WAS verified beyond the test suite:**
> - A real `tauri dev` run booted clean and sat there for ~3 min taking HMR updates with **no
>   runtime errors** — so the new tab registers and the components mount.
> - **`notes.db` was created by the actual app** (via the Tauri SQL plugin, not a simulation) and
>   its schema read back out of `%APPDATA%\com.slippi.rankedstats\…\data\notes.db`: table plus
>   both indexes, exactly as written. `refreshNotes()` at mount works end to end.
> - The DDL and every CRUD statement were separately executed against real SQLite via
>   `node:sqlite`, including `EXPLAIN QUERY PLAN` confirming both indexes are actually used and
>   that the `updateOpponentTag` `<>` guard makes a repeat call a genuine no-op.
> - ⚠ **The dev run was killed early on purpose: Joey was mid-session in Slippi at the time** and
>   `tauri dev` shares the production app's identifier, hence its app-data dir, DBs and overlay
>   files. **Don't leave a dev instance running alongside the installed app while playing.**

---

## ✅ DONE — Longer date-range presets (user suggestion 2026-08-09, built 2026-10-05, BANKED on `main`)

A user asked via the suggestion box for **either a custom date range picker, or simply more preset
options (6mo, 1yr, 2yr, …)** — the sidebar offered only All Time / Last 90 Days / Last 30 Days.
**Shipped the presets**, which was the 80% of the value; a custom start/end picker is still open
(two date inputs, validation, a different persisted shape) and can follow if anyone asks.

**What landed:** `DATE_RANGES` — a single `{ id, label, days }` table in `store.ts`, now
**All Time / 2 Years / Last Year / 180 Days / 90 Days / 30 Days** — plus `rangeDays(id)` and a
`DateRange` type derived from the table. `filteredGames` replaced its
`days = $range === "30d" ? 30 : 90` ternary with `rangeDays($range)`, and `Sidebar.svelte` now
`{#each}`es the table instead of hard-coding three `<option>`s — so a future preset is one row.
5 tests in `src/lib/date-range.test.ts` (145 total). **No version bump** — joins the banked session
timer awaiting Joey's test.

**⚠ Why `rangeDays` returns `null` for an id it doesn't know.** The selection is persisted as a
bare string under `srs_dateRange` and `persisted()` does not validate what it reads back, so a
value written by a newer build (or hand-edited) reaches the filter verbatim. `null` = no cutoff =
show everything, which is the safe degradation; **the old ternary silently meant 90 days** for any
unrecognised id, and that is exactly the trap renaming a preset would have sprung. The three
original ids (`"all"` / `"90d"` / `"30d"`) are spelled exactly as before and a test pins them —
adding presets is forward-safe, renaming or removing one strands existing installs.

**⚠ `filteredGames` is still the only consumer of these ids.** Every statistic in the app derives
from it, which is why widening the range needed no per-tab work at all; a `=== "90d"` check
anywhere else is the bug the table exists to prevent.

The windows are plain day counts (`1y` = 365, `2y` = 730), matching how `30d`/`90d` already worked
— not calendar-month arithmetic, so "Last Year" is 365 days rather than the same date last year.

---

## ▶ BANKED IDEA — Rename the app, e.g. "Slippi Companion App" (2026-10-15, NOT started)

Joey wants this on file — **no action planned yet.** The app has grown well past ranked stats
(live session, overlay, input viewer, notes, unranked/direct grading), so the name may no longer
fit. Things a rename touches, for when it's picked up: the display name (window title, header,
release notes) is cheap; the Tauri **bundle identifier** is NOT — it decides `appDataDir`, so
changing it strands every install's DBs, settings, card sign-in and Discord tokens unless the
app migrates the old folder. Also: the GitHub repo + updater endpoint URL, the
slippirankedstats.com domain and `mail.` sending domain, the Stripe public business name /
statement descriptor (live billing, v1.13.0), Discord/Patreon/Ko-fi copy, and the OBS overlay
file paths users already have set up (`<appDataDir>/stream-overlay/`).

---

## ▶ BANKED IDEA — "Session Wrapped" shareable card (2026-10-12, NOT started)

Joey wants this on file — **no action planned yet.** After a ranked session, offer a button to
download/copy a small Spotify-Wrapped-style image of the session's high-level stats, built to be
dropped into a Discord or posted on social media.

Open questions for when it's picked up: which stats make the cut (set record, net Rating, best
grade, most-played matchup?), where the button lives (Ranked Sessions tab / end of Live Session),
whether it's Premium, and how to render the image (offscreen canvas vs. DOM-to-PNG). Net Rating
is only available for ~16/137 sessions (`sessionRatingDelta()` validation, v1.8.14), so the card
must look complete without it.

---

## ▶ BANKED IDEA — Opponent-adjusted grading, à la Lucky Stats OPK+/DEF+/NEU+ (2026-09-25, NOT started)

Joey wants this on file to think about later — **no action planned.** Source: Lucky 7s announced
[OPK+, DEF+, NEU+ & OVR+](https://x.com/Lucky7sMelee/status/2103513904571650204) with a full
methodology write-up at <https://luckystats.gg/opk/paper> (leaderboards at `/opk`).

**Their method (OPS+ for Melee — 100 = average):**
- **OPK+ / DEF+:** multiplicative Poisson attack/defense model (football-style). Expected kills =
  openings × league rate × OFF[player] × CHAR_OFF × DEF[opponent] × CHAR_DEF × STAGE × MISMATCH[Elo
  gap]. Fit by alternating updates across the whole dataset, so your punish is judged against your
  actual opponents' durability.
- **NEU+:** Bradley-Terry on each game's opening split, with player + character strengths.
- **OVR+ = NEU+ × OPK+ × DEF+ / 10,000** = stocks taken per stock lost vs an average player.
- **Shrinkage toward the player's Elo** (prior worth 150 openings), not toward league average —
  shrinking to average made beating weak low-sample players over-credited.
- **Mismatch bands** by pre-set Elo gap (favourite converts ×1.07–1.12, underdog ×0.94–0.86).
- ~115k start.gg-identified tournament games; OVR+ alone predicts next-month sets at AUC 0.89 and
  adds a small, significant gain over Elo.

**Why it matters for us:** `gradeSet` scores raw stats as percentiles of the pooled ranked
distribution, conditioned on matchup — **it never accounts for how good the opponent was.** A
4-OPK set vs a Master and vs a Silver grade the same. Their Neutral / Punish / Defense split already
mirrors our three grade categories.

**Two routes if picked up:**
- **Cheap:** opponent-strength adjustment from the opponent's Slippi rating (we already fetch it
  per set), shaped like their mismatch multipliers. Needs the opponent's rating stored per set
  historically — check what's persisted before assuming.
- **Full model:** needs repeated player identities across many games. Unclear whether the
  HuggingFace ranked datasets expose stable player ids — verify before designing. Pairs naturally
  with the banked rank-stratified benchmarks idea.

Their roadmap (Recovery+/Edgeguard+, neutral-opening classification, DMG+/KILL+ splitting punish)
is also worth a skim for future grade categories.

---

## ⚠ SESSION HANDOFF — 2026-08-01 (v1.8.14 — opponent season history + the REAL opponent-delay fix — READ FIRST)

> **State: ✅ RELEASED. `v1.8.14` tagged and pushed 2026-08-02; both CI jobs green (Windows +
> macOS), release live and not a draft, `latest.json` carries all 4 platform keys, all signed —
> so auto-update is live on both platforms.** `tsc --noEmit` clean, `vite build` clean,
> **70/70 tests** (21 new). **Still NOT eyeballed in a live game** — Joey is testing against the
> shipped build; see VERIFY below for the two things to watch.
>
> **1. Opponent's season W/L + last-season rank on the Live Session tab** (Joey's request).
> Both come from the `fetchRatingSnapshot(opponentCode)` call the live card **already makes** —
> `rankedNetplayProfileHistory` was being returned and thrown away, exactly like the characters
> were before v1.8.8. **Zero extra API calls.**
> - `SeasonData` gained `global_rank` (from `dailyGlobalPlacement`); new **`previousSeason()`**
>   in `api.ts` returns the most recently *completed* season.
> - ⚠ **The API omits seasons a player didn't play.** So this is "their last season", NOT
>   necessarily the one immediately before the current one. Verified live against real
>   profiles: 3 of 15 sampled opponents pointed at Season 2 or Season 3 while Season 4 was the
>   most recent season overall. **That's why the UI prints the season NAME** instead of a
>   "Last season" label — the label would be a lie for a returning player. Don't "simplify" it.
> - ⚠ **`dailyGlobalPlacement` IS populated for past seasons**, and still only for roughly the
>   top 300 (every historical value observed across the sample was ≤ 288; everyone outside it
>   returned none at all). So it doubles as the Grandmaster flag for a past season exactly as
>   it does for the current one — `getRankTier(rating, global_rank > 0)`. This was checked
>   before relying on it, because if the API had returned a placement for *everyone* it would
>   have promoted every past Master to Grandmaster.
> - New `PrevSeasonInfo` type + `opponent_prev_season` on `ActiveSet` (`store.ts`). Rendered as
>   a **full-width footer strip** under the NOW PLAYING grid (with a 20px rank medal), not as
>   another line in the identity column — that column is already the tallest of the three and
>   the season name needs the horizontal room.
> - The season W/L line special-cases a 0–0 record as "No ranked games this season" — the raw
>   `0W–0L (—)` reads like a failed fetch rather than a fact about the player.
> - **The three duplicated opponent-profile `.then()` blocks in `watcher.ts` are now one
>   `applyOpponentProfile()`** (peek / game-end parse / watcher-start recovery). They had
>   already drifted: only the peek's copy avoided downgrading a header-derived tag to null.
> - **Deliberately NOT on the OBS overlay.** Joey asked for the Live Session tab; putting it on
>   the overlay means another `OverlayVisibility` toggle and layout work in `stats-overlay.ts`.
>   Easy to add later — `opponent_prev_season` is already on `ActiveSet`.
> - **Why this is worth having (real capture):** an opponent reading `Gold I · 1536, 4W–1L this
>   season` who finished last season at `Grandmaster · 2323`. That's smurf/placement detection
>   you can see *before* the set instead of working it out afterwards.
>
> **2. The remaining opponent-detection delay was the FS WATCHER, not the parser.** v1.8.13
> moved opponent detection to game start via `parseSlpHeader`, but a stubborn ~2s remained.
> Root cause: **`watch()` from `@tauri-apps/plugin-fs` passes `delayMs: 2000` when you omit the
> option** — it is not "no debounce". The Rust side (`tauri-plugin-fs` 2.4.5, verified in the
> crate source) feeds that straight into `notify-debouncer-full` with `tick_rate: None`
> (= timeout/4), and **that debouncer holds every event for the full timeout before releasing
> it**. So the `create` event that fires the game-start peek arrived **2.0–2.5s late**. The peek
> was working perfectly; it just wasn't being told a game had started.
> - Now `watch(dir, handler, { recursive: true, delayMs: WATCH_DEBOUNCE_MS })` with
>   `WATCH_DEBOUNCE_MS = 100` → create delivered in ~100–125ms.
> - **A short delay is still much better than `watchImmediate`**: the debouncer collapses
>   same-kind events per path, so 100ms caps us at ~10 modify events/sec/file during a match
>   instead of one IPC message per frame at 60fps. `watchImmediate` would have removed the
>   debouncer entirely and flooded the webview for the whole game.
> - ⚠ **Never omit `delayMs` on `watch()` in this codebase.** Same trap for anything else that
>   ever starts watching files.
> - `HEADER_PEEK_DELAYS_MS` retuned `[120,400,1200,3000]` → `[50,100,200,400,800,1500,3000]`:
>   with a 100ms debounce we now frequently beat Slippi to the Game Start block, so the ladder
>   has to start tight. Also **fixed an off-by-one** — it indexed `HEADER_PEEK_DELAYS_MS[attempt
>   + 1]`, silently skipping the shortest delay and making the first retry the slow one.
> - `FILE_SETTLE_MS` (800ms) deliberately unchanged. Net effect: the game-end full parse also
>   lands ~2s sooner, since it no longer waits out the 2s debounce first.
>
> **3. Folds in the three banked post-v1.8.13 changes** (stage-id table, non-legal-stage
> exclusion from stats/grading, scrollable Live Session game list) — they needed nothing but a
> version bump and are covered in the v1.8.14 release notes.
>
> **Tests added (21, suite now 70):** `season-history.test.ts` — `previousSeason` ordering/
> independence from API order, in-progress and malformed-date rejection, the lapsed-player gap
> case, the past-season Grandmaster-vs-Master placement rule, and the placement/Unranked rule
> (incl. that placements outrank the Grandmaster check, and that an omitted set count leaves
> behaviour unchanged). `session-rating.test.ts` — the bracketed happy path plus every reason it
> returns null: no baseline, no closing snapshot, no coverage at all, a stale multi-session
> bracket, an off-by-one bracket, and a snapshot past the grace window. Fixtures mirror real
> captured API responses and real rows from the app's own database.
>
> **VERIFY NEXT SESSION (needs a live game — could not be done from this machine):**
> 1. **The latency fix in a real match.** Everything above is derived from the plugin's JS
>    default plus the debouncer's documented behaviour and its crate source, and it's solid —
>    but it has not been watched happen. Start a ranked game and confirm the opponent appears
>    essentially immediately rather than after a beat.
> 2. **Watch for a modify-event flood.** 100ms should be comfortable, but if the app feels busy
>    during a long match, raise `WATCH_DEBOUNCE_MS` (250ms would still be ~8× better than the
>    2000ms default) rather than reverting it.
> 3. **The last-season strip against a real opponent**, ideally someone who didn't play last
>    season, to confirm the season name reads sensibly.
>
> **4. The 1100-rating "Silver I" mislabel — RAISED AND FIXED THIS SESSION** (Joey: "if they
> haven't received a rank, doing the slippi default is fine"). Slippi starts everyone at **1100**,
> which sits inside Silver I (floor 1054.87), so a player who had never queued that season was
> displayed as a genuine Silver I with a medal. `getRankTier` gained an optional third arg
> `setsPlayed` (season W+L); below `PLACEMENT_SETS_REQUIRED` it returns Unranked. **Left `null`
> by default so the rule is skipped, not guessed, when the count isn't known** — that keeps every
> historical/stored-snapshot path working unchanged.
> - Wired in everywhere the count IS available: `applyOpponentProfile` + `opponentPrevSeason`
>   (watcher), the overlay payload (`store.ts`), `Header.svelte`, `Sidebar.svelte`. The live card
>   also **hides the rating number** when Unranked — 1100 is a placeholder, and a mid-placement
>   rating is provisional, so printing it presents a non-number as fact.
> - ⚠ **`PLACEMENT_SETS_REQUIRED = 5` is our own reimplementation, not something read back from
>   Slippi.** Verified this session: GraphQL **introspection is disabled** on internal.slippi.gg,
>   and `NetplayProfile` has no `rank`, `isPlaced` or `placementsRequired` field — slippi.gg
>   derives the tier client-side exactly as we do. So the threshold can't be confirmed against
>   the API; it's Slippi's documented 5-placement-set rule. It's a single named constant if it
>   ever needs changing.
> - What the data DID confirm: **18/18 sampled zero-set profiles sit at exactly 1100**, but a
>   player with 3 sets was at **1095.6** — so Slippi *does* publish a moving rating during
>   placements. That means "rating == 1100" is NOT a usable placed/unplaced test; the set count
>   is. Don't switch it back to a rating check.
> - `ratingUpdateCount` exists on the API and equals season W+L (93 == 77+16 on a real profile),
>   so W+L is used instead — it needs no new field and works for already-stored snapshots.
>
> **5. Net Rating per session on the Ranked Sessions tab** (Joey's request, mid-session). New
> `sessionRatingDelta(session, snaps)` in `store.ts` → a stat card in `SessionView.svelte` (the
> summary grid widens 8→9 columns when present) and a small coloured delta in the
> `RankedSessions.svelte` list rail.
> - **Sparse by nature — "no data" is the normal case.** Snapshots only start 2026-03-20 while
>   ranked games go back to 2024-04, so on Joey's real DB only **19 of 137 sessions** have any
>   coverage at all. The UI drops the card entirely rather than showing a placeholder.
> - The delta brackets the session: last snapshot at/before the first set → last snapshot within
>   15 min of the last set. **The bracket is then validated against the snapshots' season W/L**:
>   the number of sets between the two snapshots must equal the session's set count. Without
>   that, a baseline left over from days earlier would silently absorb another session's results.
>   On the real DB the check passes for **16 of the 19**; the 3 it rejects are each off by one
>   set. Deliberate call: a rating delta reads as authoritative, so showing nothing beats showing
>   approximately-right.
> - The TS was cross-checked against a Python analysis of the real database — both produce the
>   same 16 sessions.
> - ⚠ `{@const}` in Svelte 5 must be an **immediate** child of a block (`{#each}`/`{#if}`/…), not
>   nested inside an element within it. Caught at build time here; the fix is to hoist it.
>
> **Dead code noted, not touched:** `src/components/tabs/LiveSession.svelte` is **not imported by
> `App.svelte`** (only `LiveRankedSession.svelte` is routed). It still has the old
> `getRankTier(rating)`-for-colour bug that was fixed in the live tab. Unreachable, so left alone
> — but don't resurrect it without fixing that line.

---

## ⚠ SESSION HANDOFF — 2026-07-28 (v1.8.13 — UNRANKED/DIRECT LIVE SESSIONS + game-start opponent + direct backfill — READ FIRST)

> **State: all code committed; version bumped to v1.8.13. NOT YET TAGGED/PUSHED as a release** —
> tagging is what triggers CI, so it was left as an explicit decision. Tested live on Windows in a
> `tauri dev` instance against real games; 43 tests pass, build clean.
>
> **What shipped this session:**
>
> **1. Live session tracking now covers unranked + direct (the headline feature).** Previously the
> Live Session tab and the OBS overlay went dead outside ranked. The gate was literally one line in
> `watcher.ts` (`g.match_type === "ranked"`) plus a SQL filter in `recoverActiveSet`.
>
> **The thing to understand before touching this again: `match_id` means something different per
> mode.** Ranked = one best-of-3 set (2–3 games). Unranked/direct = the ENTIRE connection with that
> opponent, until someone leaves. Measured against Joey's own data: **53 games** under one unranked
> `match_id`, **62** under one direct one (2,151 unranked and 340 direct `match_id`s scanned). So
> "first to 2" is meaningless there, and anything that assumed it had to be gated:
> - `handleRankedGame` → `handleLiveGame`; `isComplete` is now `isRanked && (…)`, so **only ranked
>   can complete**. That single fact gates grading, `setResultFlash`, the overlay post-set bridge
>   and — most importantly — `scheduleSnapshotFetch`. An unranked game tripping a rating refetch
>   would insert **phantom snapshots into the rating history**, corrupting the Rating chart and
>   session delta. This is the one thing to re-check if this code is ever refactored.
> - `liveSetRecord` filters to ranked; new `liveUnrankedRecord` counts unranked/direct in **games**.
>   The two are deliberately never summed — different units.
> - `computeAllTimeRecord` / `getGamesVsOpponent` are mode-aware (sets vs games, `all_time_unit`).
> - **No end event exists** for unranked/direct, so `armIdleClear` (15 min of quiet) clears the
>   card, and a resumed run with the same `match_id` rebuilds it (`rebuild` flag in `handleLiveGame`).
>
> **Design decision — NO mode indicator.** A RANKED/UNRANKED/DIRECT chip was built (overlay + card,
> with its own visibility toggle) and then **removed at Joey's request**: unranked should look
> identical to ranked. The only visible difference is the scoreboard caption, `Set Count:` vs
> `Games:`, which stays because calling a running game tally a "set count" would be false. Don't
> re-add the chip without asking.
>
> **2. Opponent now appears at game START (was: only after game 1 ended).** Root cause was two
> things stacked: the parser reads connect codes from the `metadata` block, which sits at the END
> of the file (~byte 3,000,000 of a 3 MB replay) and isn't written until the game finishes; and
> `scheduleFileParse` debounces 800ms after the last write, which never happens mid-game because
> Slippi writes frames at 60fps. New `parseSlpHeader()` reads the **Game Start (0x36) block only**:
> - Connect codes at **payload offset 544 + 10×port** (10-byte fields), char ids at `0x64 + 0x24×port`.
> - **Codes are Shift-JIS with a FULL-WIDTH `＃` (bytes 0x81 0x94), not ASCII `#`.** This is the
>   trap — a normal `#` search over the header finds nothing and makes it look like the codes aren't
>   there. Cost an entire wrong conclusion earlier in the session.
> - Offsets verified empirically against **299 real replays: 297 exact matches** vs metadata codes
>   (the 2 "misses" were noise in the verification regex, not real).
> - `peekHeader()` fires on the fs `create` event with a 120/400/1200/3000ms retry backoff (the file
>   can exist before the header is flushed) and **fails closed** — returns `null` rather than guessing.
> - `handleLiveGame` **carries over** the peek's already-fetched profile instead of resetting to
>   `null`, or the card would visibly blank and repopulate when game 1 ends; it also skips the now
>   redundant second `fetchRatingSnapshot`.
> - **Tag and character also come straight from the header** (no API round-trip): netplay display
>   names are 31-byte Shift-JIS fields at **payload offset 420 + 31×port** (present for every
>   player across 200 real replays), and external char ids at `0x64 + 0x24×port`. So the tag shows
>   even if the Slippi API is slow or down. `char-icons.ts` gained `externalToInternal()` — the
>   mirror of `internalToExternal()`, matched by character NAME so they can't drift; there's a
>   round-trip test over all 26 characters. ⚠ **The conversion deliberately lives in `watcher.ts`,
>   not `slp_parser.ts`**: that module has no imports on purpose, and importing char-icons there
>   would form a cycle (`slp_parser → char-icons → parser → slp_parser`) whose eagerly-built
>   lookup tables would initialise EMPTY. `parseSlpHeader` therefore returns
>   `*_char_external` and callers convert.
> - The profile fetch no longer overwrites the tag/characters with null when the API returns an
>   empty display name or lists no characters.
> - ⚠ Minor: header char ≠ full-parse char for a **Zelda who plays the game as Sheik** — the full
>   parse takes the most-played character, Game Start records the selected one. The test counts
>   agreement (>80%) rather than asserting per-file.
>
> **3. v1.8.12's direct-connect fix could not reach existing replays — fixed.** `scanDirectory`
> marks a file scanned even when the parse returns `[]` (only a *thrown* error skips the mark).
> That's deliberate — otherwise every local/CPU/teams replay re-parses on every scan forever — but
> it means widening the supported mode set can't reach files already on disk. So Bruno's v1.8.12 fix
> only ever caught direct games played *after* updating. `PARSER_CAPABILITY_VERSION` (`parser.ts`,
> now **2**) vs persisted `srs_parserCapabilityVersion` triggers a one-time
> `pruneUnproductiveScannedFiles()` (`db.ts`) that drops scan marks for files that yielded no game
> row; the normal startup scan then re-parses them. **Bump PARSER_CAPABILITY_VERSION whenever the
> parser starts accepting a match type it used to discard.** Verified on Joey's machine: 6,450 files
> re-scanned, **4,878 direct games ingested** (predicted 4,902 from an independent disk scan).
>
> **4. Pre-existing overlay bug found + fixed (since v1.8.7).** `simulateSet()` snapshots the payload
> into `statsOverlayPreview`; `layout` was re-applied from the live store but `show` never was — so
> **all 12 "Show on overlay" toggles were inert for the 38s a simulation ran**, on the real OBS
> overlay as well as the in-app preview. Fixed in `App.svelte` and `LiveRankedSession.svelte`.
>
> **5. Live Session tab layout pass** (Joey flagged the proportions): opponent **rank medal**
> (reuses `RANK_MEDAL_SVGS`, same art as the overlay) + **tag** alongside the connect code; the card
> moved off `justify-content: space-between` (which shoved blocks to the far edges of a wide window)
> onto a `1.5fr / auto / 1fr` grid; the per-game table's `1fr` stage column was eating ~600px while
> stats crammed right, now fully proportional; rows compacted (8px→5px padding) since unranked runs
> stack up to 10. Tier colour now uses `opponent_tier_color` — it was recomputed via
> `getRankTier(rating)` without the placement flag, showing Grandmaster in a Master colour.
>
> **6. `vite.config.ts`: node polyfills disabled under vitest** (`process.env.VITEST`). They stub
> `node:fs`, which blocked tests from reading real `.slp` files off disk. Node provides
> Buffer/global/process natively, so nothing is lost; the production bundle still gets them.
>
> **Tests added:** `live-record.test.ts` (ranked-sets vs unranked-games split, incl. a regression
> test that a 12-game unranked run does NOT register as a set), `stats-overlay.test.ts` (scoreboard
> unit per mode + opponent identity present in all modes), `slp-header.test.ts` (parses the newest
> 60 real replays from `C:/Slippi Replays/Recent`, first 4 KB only, and cross-checks opponent code /
> match_id / match_type / stage_id against the full parser). **Note: `slp-header.test.ts` self-skips
> when that replay directory doesn't exist**, so it is effectively Windows-machine-only — it will
> silently skip on the Mac.
>
> **⚠ Update 2026-07-31 — that test went red on a purely data-dependent change and was fixed.**
> Two of its assertions ("≥80% of the newest 60 replays parse") failed at 44/60. Nothing was wrong
> with `parseSlpHeader`: 16 of those 60 files were games **Joey isn't in** — Slippi writes
> SPECTATED replays into the same folder (a 2026-07-30 batch, e.g. `POIR#851` vs `FUN#941`), and
> returning `null` there is the correct behaviour. `recentReplays()` now pre-filters the sample to
> files whose header contains the own connect code, found by raw byte search (Shift-JIS, full-width
> `＃` = `0x81 0x94`) so the filter never leans on the parser it's testing. Result: 44/44 of Joey's
> own replays parse. **If this test ever fails again, check the sample before suspecting the
> parser** — and note that the two `files[0]` tests at the bottom were passing vacuously whenever
> the newest replay happened to be a spectated one.
>
> **⚠ ~~`main` IS AHEAD OF THE `v1.8.13` TAG — three BANKED changes are pushed but deliberately
> unreleased~~ — RESOLVED 2026-08-01: all three shipped in v1.8.14** (see the newest handoff at
> the top). Kept below for the context on *why* each change was made.
>
> ~~three BANKED changes are pushed but deliberately unreleased~~ (Joey's call: too minor to
> justify an update prompt on their own). **Fold them into whatever ships next; they need no
> further work, just a version bump.**
> - `d97e64d` **stage id table was wrong for every non-legal stage.** Only the six legal ones
>   (2/3/8/28/31/32) were right; id 24 read "Mushroom Kingdom II" when it's Big Blue, id 7 read
>   "Hyrule Temple" when it's Corneria, ~12 wrong and ~13 missing entirely. Invisible for years
>   because ranked/unranked only produce the six legal stages — **ingesting direct replays in
>   v1.8.12/v1.8.13 is what made the broken half reachable.** Table now mirrors slippi-js's `Stage`
>   enum, pinned by `parser.test.ts` so it can't drift. Display-only; `stage_id` is what's stored.
> - `1291921` **non-legal stages are now excluded from all statistics + grading.** Filtered in
>   `filteredGames` (every statistic derives from it) and separately in both grading paths
>   (`watcher.ts` live, `GradeHistory.svelte` regrade) since the benchmarks are entirely
>   legal-stage ranked play. `LEGAL_STAGES` / `isLegalStage()` live in `parser.ts`. **Games are
>   still parsed and stored — aggregates only, so it's reversible.** Real impact locally: 8 games
>   of 18,534 (0.04%), 7 of them one **unranked April Fools session** (Corneria, Mute City,
>   Rainbow Cruise, Jungle Japes, Green Greens, Poké Floats, Kongo Jungle N64) — so this was
>   already skewing unranked stats before direct games existed.
> - ⚠ Deliberately NOT filtered: the NOW PLAYING running scoreboard still counts non-legal games
>   (it reads the DB by `match_id`, not `filteredGames`). It's a scoreboard of what you played,
>   not a statistic. Revisit if that feels wrong.
> - **The Live Session per-game list is no longer truncated to the latest 10** (2026-07-31,
>   Joey's request). An unranked/direct run shares one `match_id` for the whole connection, so
>   v1.8.13 capped the list at `allGames.slice(-10)` and labelled it "(latest 10 of N)". It now
>   renders every game inside a `.game-list` scroll container capped at `clamp(140px, 48vh,
>   620px)`: a tall window stretches to show more rows, a short one gets a scrollbar. Column
>   headers are `position: sticky` **inside** that container — deliberately, so they shrink with
>   the rows when the scrollbar appears instead of drifting out of alignment (a header outside
>   the scroll box would). The list **follows the newest game** (it's at the bottom) via a small
>   `$effect`, unless the user has scrolled up more than 24px, and re-pins when the opponent
>   changes; `followLatest`/`followedMatch` are plain `let`s, not `$state`, since nothing in the
>   markup reads them. The row grid moved from repeated inline styles to `.game-grid` /
>   `.game-row` classes so the header and rows can't drift apart. Ranked sets are 2–3 games and
>   never reach the cap. Caption is now "(N games)" on unranked/direct only.
>   **Explicitly NOT worth a release on its own (Joey, 2026-07-31)** — like the two stage fixes
>   above, it rides along with whatever ships next.
>
> **NEXT UP:**
> 1. ✅ `v1.8.13` tagged, built and published (both platforms, `latest.json` has all 4 platform
>    keys signed). Release verified live.
> 2. The header peek is the newest code on the watcher's hot path (runs on every new `.slp`). It
>    fails closed, but deserves more real-play soak time before it's considered settled.
> 3. Still open from 07-18/19: the removed Ko-fi/Patreon links on the landing page, and the
>    UI-rework-vs-leave-as-is fork.

---

## ⚠ SESSION HANDOFF — 2026-07-18/19 (MARKETING LANDING PAGE — iteration pass, UI-rework fork still open — READ FIRST)

> **State: LIVE at `https://slippirankedstats.com`, all changes pushed to `main`.** This session
> was a fast back-and-forth polish pass on top of 2026-07-17's initial content pass (still below,
> unchanged in substance — hosting/DNS/naming context there still applies). No architecture
> changes, all `site/index.html` + `site/screenshots/*` edits, one commit per round-trip with Joey.
>
> **What changed, in order:**
> - **macOS download button fixed** — the Apple logo `<path>` was a corrupted/malformed SVG,
>   silently clipping the left edge of the icon. Replaced with a known-good Apple glyph path.
> - **Hero copy de-marketed** — headline/subhead rewritten to plainly describe the app (lifted
>   phrasing from `README.md`'s opening line) instead of the "Your rank says where you stand..."
>   hook copy from the 07-17 pass. Same treatment applied to the hero HUD's bottom row: replaced
>   a hand-styled fake grade badge with an actual **cropped screenshot** of a real grade card
>   (`site/screenshots/hero-grade-card.png`, cropped from `grading-detail.png`) — Joey's read was
>   that a stylized recreation didn't make it obvious the app *actually* grades your sets; a real
>   screenshot does. A short heading was added above the whole HUD panel ("Every set you play
>   gets graded by our stats engine:") to frame the stat counters before you reach the screenshot.
> - **Nav cleanup** — logo bumped 26px→38px; dropped a redundant second "view on GitHub" text
>   link that sat right next to the nav's GitHub button (same destination, felt duplicated).
> - **HUD stat swapped** — "3 categories: Neutral/Punish/Defense" → "15 stats scored across
>   Neutral, Punish & Defense" (the 15-stat count comes from `docs/grading_methodology.md`; more
>   impressive and more specific than just naming the 3 categories).
> - **Showcase layout fixed twice.** First pass (side-by-side pairs) had a real bug: flexbox rows
>   were stretching to their tallest child's height, leaving dead space under shorter screenshots
>   — fixed with `align-items: flex-start` + re-pairing images by aspect ratio instead of by
>   content logic. Final layout: `session-breakdown` + `grading-distribution` (both wide) in one
>   row; `matchup-stats` + `grading-detail` + `overlay-preview` (all portrait-ish) in a 3-up
>   `.shot-row.triple` row; `rating-history` standalone full-width. Two new screenshots
>   (`matchup-stats.png`, `rating-history.png`) landed from a git pull mid-session.
> - **Premium section removed entirely** (was a standalone box before the footer, with a
>   screenshot + Ko-fi/Patreon buttons). Joey didn't want it — its two facts (overlay is Premium,
>   full per-stat breakdown is Premium) now live as parenthetical notes on the matching showcase
>   captions instead, so the gating info isn't lost, it's just not a dedicated section anymore.
>   **Note: this also removed the only Ko-fi/Patreon links on the whole page** — nothing was put
>   back in their place (footer only has GitHub links). Flagged to Joey, not yet resolved either
>   way — if support links should live somewhere, that's still open.
> - **OBS overlay screenshot churned twice.** Briefly swapped to a wider horizontal crop
>   (`overlay-live.png`, from a screenshot pulled mid-session) thinking it'd pair better, but Joey
>   asked to revert to the original narrow vertical `overlay-preview.png` — that's what's live now,
>   grouped with the other portrait screenshots in the triple row. `overlay-live.png` was removed
>   from the repo again.
> - Confirmed via direct curl + headless Playwright render of the **live production URL** (not a
>   local file) that the overlay screenshot was in fact deployed and loading (200) when Joey
>   twice reported not seeing it after a hard browser restart — likely a stale disk cache on his
>   end (survives restarts, unlike memory cache); flagged Cmd+Shift+R / private window as the fix.
>   Worth checking this again next session if it recurs — haven't fully ruled out a real bug.
>
> **⚠ STILL OPEN — UI REWORK vs LEAVE THE APP AS-IS.** Unchanged from 07-17, still undecided,
> still worth surfacing before more screenshot work (see full writeup a few lines down — kept
> verbatim since nothing about the tradeoff changed this session).
>
> **Also still open:** the removed Ko-fi/Patreon links (see above); no setup/how-it-works story;
> no trust-question copy (bannable? needs Slippi Launcher?); general copy polish.

---

## ⚠ SESSION HANDOFF — 2026-07-17 (MARKETING LANDING PAGE — content pass done, UI-rework fork still open)

> **State: LIVE at `https://slippirankedstats.com`, hosted on Vercel.** The site
> (`site/index.html`) moved off GitHub Pages this session. Deploy mechanism: a root-level
> `vercel.json` (`{"outputDirectory": "site"}`) tells Vercel to serve `site/` without needing
> the dashboard's Root Directory field (that field wasn't showing up for Joey — this sidesteps
> it entirely). The Vercel project (`slippi-ranked-stats`, team `joey-farahs-projects`) is
> git-connected to this repo via the Vercel GitHub App (needed to be manually granted access at
> github.com/settings/installations — wasn't authorized for this repo by default) so every push
> to `main` auto-deploys, same trigger condition as the old Pages workflow. **The old GitHub
> Pages path is retired**: `.github/workflows/pages.yml` and `site/CNAME` were deleted this
> session (Vercel doesn't use a CNAME file — the domain is attached via the dashboard's Domains
> tab instead). Motivation: Joey wanted something more shareable/marketable than a raw GitHub
> Releases link, without giving up the GitHub-based release pipeline (the landing page sits in
> front of it, doesn't replace it).
>
> **Domain: `slippirankedstats.com`, bought and DNS'd through Cloudflare.** Two DNS records
> needed, **both must be DNS-only (grey cloud)**, not proxied — same reason as the GitHub Pages
> saga (Cloudflare's proxy terminates TLS itself, breaking Vercel's own cert/serving):
> - `@` (apex) → Vercel gave a CNAME-style target; Cloudflare auto-flattens an apex CNAME to A
>   records when resolved externally, so this works even though apex records can't normally be
>   a CNAME. Resolves to Vercel edge IPs (`64.29.17.65` / `216.198.79.65` at time of writing —
>   Vercel rotates these, don't hardcode).
> - `www` → CNAME to the Vercel-provided target (a generated `*.vercel-dns-*.com` hostname, not
>   a plain IP — this is correct/expected, not a mistake). **This was the actual bug this
>   session**: `www` got left proxied (orange cloud) while `@` was already fixed, so it resolved
>   to Cloudflare's own proxy IPs instead of Vercel's — apex correctly redirects to `www`, so
>   the whole site 404'd until this was caught. If the domain ever seems broken again, check
>   BOTH records' proxy toggle individually — don't assume fixing one fixes both.
> - Apex redirects to `www` (Vercel's default when both are added) — `https://slippirankedstats.com` →
>   `https://www.slippirankedstats.com`, both work.
>
> **Why `slippirankedstats.com` and not a `thelombardiproject.com` subdomain (the previous
> plan) or `slprankedstats.com` (briefly considered):** Joey wants the URL to match the app name
> exactly (it's called "Slippi Ranked Stats" everywhere — README, in-app title, repo) rather
> than a shortened/de-Slippi'd string, and decided the trademark exposure is low/symbolic once
> paired with a disclaimer (added to the footer this session: "independent, fan-made tool... not
> affiliated with, endorsed by, or sponsored by Nintendo or Project Slippi"). Domain-only
> avoidance of the word "Slippi" was considered and rejected as mostly theater — if the name
> itself were a real problem, the URL wording wouldn't fix that; the disclaimer is what's
> actually doing the legal work here, not the domain string.
>
> **Why Vercel over GitHub Pages:** apex-domain DNS on GitHub Pages needs either 4 hardcoded A
> records or Cloudflare's proxied-only CNAME flattening (a paid-tier-adjacent quirk that kept
> rejecting DNS-only apex CNAMEs as "invalid content"). Vercel handles apex domains natively
> with one flattened record and auto-issues/renews its own cert — Joey already had this working
> painlessly for `thelombardiproject.com` on Vercel, so the landing page was migrated to match.
> No payment method is on file for the Vercel account (confirmed this session) — Hobby-tier
> usage limits are far above what a single static page needs, and without a card on file
> overages would prompt an upgrade rather than silently bill.
>
> **What's there:** download buttons that fetch `releases/latest` from the GitHub API
> client-side and point at the exact `.exe`/`.dmg` asset (falls back to the releases page if
> the API call fails/rate-limits) — no hardcoded version/filename to maintain. Design pass
> grounded in Melee's own visual language rather than generic dark-gradient SaaS-template
> looks: a HUD-scoreboard hero (count-up animated, shows real benchmark numbers — 2.13M
> samples / 569 matchups / 3 categories), the three grading categories tagged with Melee's
> port colors (red/blue/green), and the actual Platinum/Diamond/Master rank medal SVGs pulled
> from `src/assets/ranks/` to back the "real ranked data" claim. Fonts: Chakra Petch (display)
> + Inter (body) + JetBrains Mono (stat readouts) via Google Fonts.
>
> **2026-07-17 CONTENT PASS — screenshots + premium section + hero, all shipped.** Joey supplied
> real in-app screenshots this session (stitched two overlapping captures into one with Python/PIL
> where a single laptop screenshot couldn't fit the whole grading detail view — no ImageMagick on
> this machine, PIL was already available). Landed:
> - `site/screenshots/session-breakdown.png`, `grading-distribution.png`, `grading-detail.png` —
>   showcase section now tells a breadth→depth story (session analytics → grade distribution
>   across all sets → one set's full Neutral/Punish/Defense stat-by-stat breakdown). Dropped the
>   fake browser-chrome dots (`.shot-frame .chrome` removed) and the old `grades.png`/
>   `last-session.png` (bad crops, no longer referenced).
> - `site/screenshots/overlay-preview.png` (a tight crop of just the live-preview card, not the
>   whole settings screen) — the premium box now **shows** the OBS overlay instead of only
>   describing live tracking in text; this was previously the single biggest gap (flagship
>   Premium feature, never mentioned on the page at all).
> - Hero HUD panel got a 4th "payoff" row: real dataset stats (2.13M samples / 569 matchups) used
>   to just sit there proving the benchmark was real without showing what it *produces* — now it
>   closes the loop with a real example (`Falco vs Fox · Win 2–0` → `S · 76`, same numbers as the
>   showcase's detail screenshot, not invented for marketing). Rank-medal trust badge upgraded
>   from small plain text to a bordered pill with bigger medals + glow. Added a second, subtler
>   ambient background gradient to soften the flat black void Joey flagged around the hero.
>
> **⚠ STILL OPEN — UI REWORK vs LEAVE THE APP AS-IS. Joey has NOT decided; ask before doing either.**
> Diagnosed 2026-07-16, untouched since: `src/styles/global.css` sets `--accent: #2ecc71` /
> `--loss: #e74c3c` — Emerald and Alizarin from the **2013 Flat UI Colors palette**; `--font: 'Segoe
> UI'` (Windows system default); `App.svelte:226-231` labels every tab with an **emoji** (`⚡ Ranked
> Sessions`, `🎮 Matchup Stats`, …) — the loudest "hobby project" tell in the app. Tile soup too: the
> session view stacks ~14 equal-weight stat cards before any content, so nothing is emphasized.
> **THE THESIS (Claude's, Joey hasn't signed off): this is NOT a blind redesign — the new design
> system already exists on the landing page** (`#0a0b0f` near-black, `#8b7bf7` brand violet, Melee's
> port colors, Chakra Petch/Inter/JetBrains Mono) and Joey already likes it, so the rework would be
> a token swap + font swap + emoji→SVG-icon swap + a hierarchy pass, not inventing a new look. Since
> the landing page now has real screenshots wired in, this fork just got **more expensive to defer**
> — any UI rework after this point means re-shooting all three showcase screenshots + the overlay
> preview. Worth surfacing that tradeoff explicitly next session before doing more screenshot work
> elsewhere.
>
> **Also still open, lower priority:** no setup/how-it-works story on the page (nobody learns it's
> ~3 clicks: point at replay folder, scan, done), and no answer to the trust questions a
> replay-touching tool raises (does this get me banned? does it need Slippi Launcher running?).
> General copy polish pass hasn't happened yet either.

---

## ⚠ SESSION HANDOFF — 2026-07-14 (MERGED BASELINES — ranked+v3.7, 2.13M samples — TESTED & APPROVED, shipping as v1.8.11 — READ FIRST)

> **State: TESTED & APPROVED — shipping as v1.8.11.** Joey reviewed grade behavior in a dev
> build (2026-07-14) and signed off. Version bumped 1.8.10→1.8.11 across package.json /
> tauri.conf.json / Cargo.toml / Cargo.lock + a release-notes.md entry. Ready to tag `v1.8.11`
> (check `git tag` — may already be pushed).
>
> **Test findings (old 2026-06-21 baselines → new 2026-07-14).** Re-scored all 891 regraded
> JOEY#870 sets under both benchmark sets; the recompute matched the app's stored grades on
> 891/891 (high confidence). Mean overall change **−0.7 pts**, median −0.8, **89% kept their
> letter** (all single-step moves, no cliffs). The drift is entirely the **Defense** category
> (−3.9 pts avg): the ranked pool's `avg_stock_duration` p50 rose ~10% (2262→2464 frames),
> recovery/death nudged up; Neutral/Punish flat. Matchup outliers were thin-sample corrections:
> Falco vs Ice Climbers **−7.1** (old IC bucket was small/soft), Falco vs Pikachu **+5.8**.
> **Matchup self-comparison verified character-agnostic:** 891/891 of Joey's sets used a
> dedicated `by_matchup[player][opp]` bucket (zero fallbacks); all 26 chars have buckets
> (569/676 combos; Fox/Falco/Marth/Sheik/Peach/Captain Falcon = full cast; low-pop chars like
> Pichu/Kirby partial → graceful fallback to the char baseline by design). The v1.8.9
> `--character FALCO` matchup-drop bug is confirmed NOT present.
>
> **What landed:** `scripts/grade_baselines.json` + `src/lib/grade-benchmarks.ts` regenerated
> from the new **StatsDB sidecar** (`scripts/raw_stats.sqlite`, multi-GB, gitignored, THIS Mac only):
> - **2,129,888 rows** total: 1,699,122 from `erickfm/melee-ranked-replays` (848,061 unique
>   replays, ALL 934 tarballs of the 1.43TB dataset, plat+ ranked, anonymized) + 430,766 from
>   the v3.7 tournament rescan (221,380 games). Sample pool grew ~5×.
> - **569 matchup entries** in grade-benchmarks.ts (was 283); baselines JSON keeps 636 (≥20).
> - **`by_rank` sections captured** (platinum 493k / master 202k / diamond 117k samples) —
>   fuel for the banked rank-stratified grading upgrade; re-pooling = a query, no rescan.
> - `BENCHMARKS_VERSION` = generation timestamp (auto-bumped) → all stored grades regrade on update.
> - **Shift vs old baselines is MILD** (p50s moved ≤3% on most stats) — the v3.7 tournament pool
>   was already ~plat+ skill. Exception: `l_cancel_ratio` p90 went 0.0 → 1.0 (top-end grading
>   for that stat is meaningfully tougher). Release notes should still mention grades may shift.
> - Pipeline code: `--dataset ranked` scan mode + StatsDB (`scripts/stats_db.py`) + progress
>   watchdog/supervisor self-healing + `--dataset db` baseline builder (commits 77bf6f9,
>   33027a1, watchdog fixes). 11 pytest + 61 vitest green.
> - Ops notes: HF blocked the legacy download path for the ranked repo mid-scan (repo-wide,
>   confirmed from multiple IPs); the hf_xet library path kept working. Joey duplicated the
>   dataset to his own HF account as plan B (can delete it). Ethernet ≈ 15-25MB/s vs WiFi ~6.
>
> **NEXT UP:** (1) ✅ Tested & approved → **v1.8.11 release prepared this session** (version bump +
> release-notes + this handoff). Remaining: tag/push `v1.8.11` to trigger the Windows+macOS CI build.
> (2) LONG-TERM (Joey, 2026-07-14): find/build a dataset covering EVERY ranked skill tier
> (bronze→GM) for truly representative grading — no public source exists today; options are
> the v3.7 connect-code skill-inference idea (banked below) or collecting community replays.

---

## ⚠ SESSION HANDOFF — 2026-06-16 (Discord weekly re-auth — REAL ROOT CAUSE found + fixed via Discord portal — READ FIRST)

> **The v1.8.4 "silent refresh" fix was correct in code but could NEVER work — the Discord app was missing the `PUBLIC_OAUTH2_CLIENT` flag.** This supersedes the v1.8.4 TO-DO claim below ("renew seamlessly forever after"), which was never live-verified and was **false**.
>
> **Root cause:** Discord requires a `client_secret` on the `refresh_token` grant **unless** the application has the `PUBLIC_OAUTH2_CLIENT` flag. We're a public/PKCE client and send no secret. So: **linking works** (PKCE `code_verifier` satisfies the authorization_code grant → a `refresh_token` is returned + stored), but the weekly `refreshDiscordToken()` (`discord.ts:74-82`) gets **`401 invalid_client`** → our 4xx branch clears the refresh token (`discord.ts:90`) → forced re-link, **recurring every ~7 days forever.** Confirmed via Discord docs + discord-api-docs#5531.
>
> **Fix (done 2026-06-16 — NO code change, NO release):** owner enabled the **"Public Client" toggle** on the SRS app's **OAuth2 tab** in the Discord Developer Portal (client ID `1489690383171719188`), which sets `PUBLIC_OAUTH2_CLIENT`. Once on: installs with a stored refresh token renew silently on next launch; any whose token was already wiped re-link **once** to repopulate, then never again. **Not yet live-verified against a real 7-day expiry** — verify next time an access token rolls over (no re-link prompt = fixed).
>
> **Banked follow-up (optional):** add a distinct console.warn in `refreshDiscordToken()` when Discord returns `invalid_client`, so a future regression of this exact class is obvious instead of looking like a normal expiry. The 4xx-clears-refresh-token behavior is correct now that the flag is set.

---

## ⚠ SESSION HANDOFF — 2026-06-11 (telemetry owner-exclusion — WORKERS DEPLOYED, client pending release — READ FIRST)

> **Stop telemetry over-counting the owner's own test installs as premium users / installs.**
> The dashboard's "Premium users" = `COUNT(DISTINCT install_id WHERE event='premium')`, and the
> `premium` ping (`discord.ts`) fires on every premium-role verify — i.e. the owner, on every test
> machine. `install_id` is a per-machine localStorage random (`store.ts`). So each dev/test install
> counted as a premium user + an install + DAU/MAU. Fix = client kill-switch + server-side exclusion.
>
> **✅ ALREADY DEPLOYED to Cloudflare this session (both workers live):**
> 1. **discord-check worker** now returns `userId` (was computed, discarded). Deployed.
> 2. **telemetry worker** — `OWNER_INSTALL_IDS` exclusion applied to **every** count (totals,
>    premium, DAU/WAU/MAU, version, OS, retention, features, all-events) + a new token-gated
>    **`/installs`** admin page (per-install list to spot owner machines). Deployed with 3 ids seeded
>    → live counts went **premium 30→27, installs 354→351**.
>    - Seeded (confident): `307770c8…` (this Mac, PROVEN — localStorage username "Joey Donuts"),
>      `b3d76c88…` (25 distinct versions), `d1922e36…` (23 versions). The big version counts are the
>      tell — no normal user runs ~24 builds.
>    - **BORDERLINE, left IN the counts pending owner yes/no:** `749f8a75…` (12 ver),
>      `28147e53…/84e21c00…/e198c5fa…/c3c18e55…` (8–9 ver). `db7823a8…` (other macOS) is likely a
>      REAL Mac supporter (owner only has this one Mac). To exclude more: add ids to
>      `OWNER_INSTALL_IDS` and `cd workers/telemetry && npx wrangler deploy`.
>    - ⚠ **Redeploying the telemetry worker from a clean checkout will KEEP the seeded ids only
>      because they're now committed** — but if you ever edit/clear that array, re-seed from above.
>      Find owner ids without the dashboard token via `npx wrangler d1 execute srs-telemetry --remote`.
> 3. **Client kill-switch (NOT yet active — ships with next release):** `pingTelemetry()` no-ops when
>    `import.meta.env.DEV`, `isOwner` (new persisted store, set in `discord.ts` when the verified
>    Discord id === `OWNER_DISCORD_ID` = `101538614428602368`), or a manual `srs_telemetryOff=1`
>    localStorage flag. Until a release ships this, owner machines keep pinging — but the exclusion
>    list keeps the dashboard correct meanwhile. Once shipped, the list stops needing new ids.
>
> **Validated:** `vite build` clean, 61/61 tests, both workers `node --check` clean, exclusion
> verified against the live D1 DB. **NOT version-bumped, NOT tagged** — the owner is building the
> release from the other machine. **REMAINING TO RELEASE:** bump 1.8.9→1.8.10 (package.json,
> tauri.conf.json, Cargo.toml, Cargo.lock), add release-notes.md entry, tag `v1.8.10`, push → CI.
> (Owner may also bundle other in-progress ideas into the same bump.)
---

## ▶ BANKED IDEA — Rank-stratified grading benchmarks (dataset found 2026-07-11, worth pursuing, NOT started)

Found a HuggingFace dataset that could turn the grader into a **rank-aware** system — grade each
player against their **own tier** instead of the current pooled-across-all-skill baselines. Banked for
a future session; discuss the design before touching the pipeline.

**The dataset:** `erickfm/melee-ranked-replays` (https://huggingface.co/datasets/erickfm/melee-ranked-replays).
- **Rank labels baked in** — files are tarballs bucketed by **rank PAIR**: `diamond-diamond`,
  `diamond-platinum`, `master-diamond`, `master-master`, `master-platinum`, `platinum-platinum`
  (higher rank first in mixed pairs). Per-replay metadata JSON: `{filename, p1(char), p2(char),
  rank(pair), archive}`. **No Slippi-API scraping needed** — the skill label is handed to you.
- **Ranked-only**, MIT license, 25 chars, **~1.19M replays / 1.43 TB**.

**Why it matters:** today `scripts/grade_baselines.json` pools every skill level, so a Platinum is
graded against a distribution that secretly includes Masters. Per-rank baselines → grade a Diamond vs
Diamonds. Real fairness/accuracy upgrade to the premium grading feature.

**Catches to design around (grill first):**
- **Plat / Diamond / Master ONLY** — no Bronze/Silver/Gold, no Grandmaster. Great for high-level
  benchmarks; does NOT give a full-ladder skill census.
- **Labels are per-PAIR, not per-player** — same-rank tarballs are unambiguous; for mixed pairs you
  must confirm which port is the higher-ranked one before attributing stats (verify vs the metadata).
- **1.43 TB** (~6.5× the ~222 GB v3.7; the v3.7 rescan took ~10.6h throttled). Tarballs are
  per-character-and-rank → **selectively download** (same-rank pairs only / capped sample per tier);
  do NOT pull the whole thing.
- **Anonymized — no connect codes** (the author scrubbed `names.code`/`names.netplay` before
  publishing, for PII reasons). Fine here — the rank bracket replaces per-player linkage.
- Integration: `parse_hf_replays.py` buckets by rank → a new per-rank baseline tier in the benchmark
  schema + `BENCHMARKS_VERSION` bump + the existing stale-grade regrade machinery.
- **⚠ our HF parser does NOT filter by match type** — it parses whatever `.slp` are in the char dirs.
  (So the current v3.7 benchmark composition is "whatever v3.7 contains"; match-type of v3.7 is
  unconfirmed. The new set is ranked-only by construction, which sidesteps that.)

**Recommended first step:** feasibility probe — pull 1–2 tarballs, confirm the rank→port mapping and a
clean per-bracket parse, before committing to any big scan.

**Related banked idea (for UNLABELED sets like v3.7):** derive skill without a million API pings via
*label-a-sample-then-infer* — look up current rating for a few thousand unique connect codes (v3.7
retains codes), fit a gameplay-stats→tier model (IPM / L-cancel% / wavedash / neutral-win are
rank-correlated), infer the rest with zero further calls (average per-player). Zero-API fallback = an
unsupervised execution index (relative spread, not absolute tiers). Ceiling: rating at record-time
isn't in the file, so current-rating labels add irreducible noise. Needs a parser change to emit
`(connect_code, stats)` per game (currently discarded). The labeled dataset above avoids all of this.

---

## ⚠ SESSION HANDOFF — 2026-06-10 (v1.8.9 — matchup coverage RESTORED + flawless=100 + overlay toggles — READ FIRST)

> **✅ v1.8.9 prepared overnight and STAGED ON MAIN LOCALLY — NOT released.** Owner gives final say + tests, then tags/pushes. Version bumped 1.8.8→1.8.9 (package.json, tauri.conf.json, Cargo.toml, Cargo.lock); release-notes.md + CLAUDE.md updated. Validated: 33/33 tests, `vite build` clean. **Do NOT tag/push without the owner's go-ahead.**
>
> 1. **Matchup baseline coverage was silently REGRESSED and is now restored (all users).** Root cause: commit `b7bb93a` ("rescan baselines with all stat fixes", 2026-05-21) re-ran `scripts/parse_hf_replays.py` with the **default `--character FALCO`** instead of `--character ALL`, so only Fox/Falco/Marth folders were parsed. `gradeSet` (`grading.ts`) looks up `by_matchup[player][opp] → by_player_char[player] → _overall`; with FFM-only data, every matchup NOT involving Fox/Falco/Marth fell back to the player-char baseline (e.g. a Sheik-vs-Pikachu set graded vs "Sheik vs everyone"). Proof of the regression: for all 22 non-FFM chars, their total game count exactly equalled the sum of FFM-vs-them. **Fix:** full `--character ALL` rescan from HuggingFace `erickfm/slippi-public-dataset-v3.7` (~192k games) + `regen_benchmarks.py`. Result: 21/24 player chars now have broad matchup coverage (≥50-sample matchups land in `grade-benchmarks.ts`; `grade_baselines.json` keeps ≥20 → 258 combos of 676). Sheik-vs-Pikachu / Peach-vs-Jigglypuff back. ⚠ **TRAP: the `--character` default is `FALCO` — ALWAYS pass `--character ALL` for a full rebuild.**
> 2. **Flawless rate ⇒ score 100 (all users).** `percentileScore` (`grading.ts`) gained a saturated-ceiling remap: new `max` param + `BOUNDED_RATE_STATS` set ([0,1] rate stats). When a stat's p95 == the 1.0 ceiling (e.g. recovery — a perfect rate is only the 95th percentile, so it used to cap at 95), the top band is remapped p90→ceiling onto 90→100, and any value ≥ max returns 100. Non-saturated stats (edgeguard, p95 ≪ 1.0) untouched. `GRADING_LOGIC_VERSION` 4→5 → grades flag stale (regrade refreshes).
> 3. **Overlay (Premium): two new independent toggles** — `setResult` (the SET WON/LOST · score · vs line) and `setRating` (per-set Rating change, decoupled from the `mmr` toggle). Added to `OverlayVisibility` + `OVERLAY_VISIBILITY_DEFAULT` (store.ts), gated by `vis()` in `stats-overlay.ts`, and in `VIS_OPTS` (LiveRankedSession.svelte).
> 4. **Overlay (Premium): stacked-layout reorder** — `buildStacked` keeps the Today's block with the persistent identity at the top and pushes transient `contextHtml` (opponent line / post-set) to the bottom (side layout already did this). Owner-requested.
> 5. **Overlay (Premium): "THIS SET" → "LAST SET:"** label on the post-set rating change.
>
> **STILL BANKED — Ice Climbers / Nana raw-stat fix.** Both parsers (`slp_parser.ts` + `parse_hf_replays.py`) discard the follower (Nana): the leader-only frame stream means hits/openings/edgeguards on Nana are invisible, so correct anti-IC play (split pressure between climbers) inflates openings-per-kill / deflates conversion rate. The v1.8.9 coverage fix makes IC grades **fair vs the same-matchup baseline** (the baseline shares the Nana-blindness → it cancels) but NOT **accurate to actual performance**. Real fix = merge Nana's frames into the opponent entity in BOTH parsers (lockstep) + another full rescan + regrade; **discuss the conversion/opening/kill/edgeguard semantics first.**
>
> **HF token:** the rescan used a HuggingFace read token (owner-provided, set as a process env var only — never written to the repo); owner is rotating it. HF throttled the big folders hard (~2 files/sec on Fox), so the rescan took ~10.6h.
>
> **Remaining to release:** owner tests the staged commit (regrade stale grades, eyeball overlay), then tags `v1.8.9` + pushes → signed CI release.

---

## ⚠ SESSION HANDOFF — 2026-06-05 (v1.8.8 — overlay opponent-char icons + Rating clarity + auto-scan — READ FIRST)

> **✅ v1.8.8: overlay polish (Premium) + an all-users auto-scan fix.** Version bumped 1.8.7→1.8.8
> (package.json, tauri.conf.json, Cargo.toml, Cargo.lock); release-notes.md + CLAUDE.md updated.
> Validated: `vite build` clean, `tsc --noEmit` clean, 33/33 tests, and the overlay's inline render
> logic exercised in a stub-DOM sandbox across ~20 scenarios (opponent icons, text fallback, post-set
> THIS SET delta, toggle gating, layout placement, self-reload). **Live-verified by the owner in the
> dev app** across several iterative tweaks (medal sizes, Set Count, wording). Tag **`v1.8.8`** to
> trigger the signed CI release.
>
> 1. **Opponent characters from their Slippi profile (Premium overlay).** `fetchRatingSnapshot`
>    (`api.ts`) now returns the profile's `characters` (`{character, gameCount}[]`, sorted desc) — it
>    was already in `PROFILE_QUERY`, just discarded. The API returns the char as a **string enum**
>    (e.g. `"FOX"`, `"CAPTAIN_FALCON"`; verified live), mapped via `API_CHAR_TO_EXTERNAL` in the new
>    `src/lib/char-icons.ts`. The watcher computes top mains (`topOpponentChars`: always #1, plus any
>    ≥15% of season games, cap 3) → `ActiveSet.opponent_chars` (external ids). The overlay renders
>    them as **character stock icons**, not the lagging per-game char; falls back to the live char
>    (converted via `internalToExternal`) when the profile lists none (season reset / new player).
>    Icons = project-slippi **GPL-3.0** stock heads (`characters/<extId>/0/stock.png`) in
>    `src/assets/characters/char_<extId>.png` (+ NOTICE), inlined as base64 data URIs by
>    `char-icons.ts` (`?inline` glob; same approach as rank-medals). ⚠ **The Slippi API char field is
>    EXTERNAL ids/enums**, NOT the internal `CHARACTERS` table in parser.ts — `char-icons.ts` has both
>    maps + the `internalToExternal` bridge.
> 2. **Rating display split for clarity (Premium overlay).** Current Rating moved to the identity
>    column (below season W/L) in both layouts; the "Today's stats" block shows the **session** change;
>    the post-set bridge shows a separate **"THIS SET"** Rating change (from `OverlaySetResult.ratingBefore`
>    vs the refetched rating — `ratingBefore` was captured but previously unused). New
>    `OverlaySetResult.opponentCharId` + `StatsOverlayOpponent.charIds` thread the icons through.
> 3. **"MMR" → "Rating"** in all user-facing overlay/UI copy (slippi.gg's term). Internal code
>    comments/CSS class names left as-is.
> 4. **Live "Set Count:" scoreboard** row during a set (white text), replacing the cramped `(w–l)`
>    that was tacked onto the opponent stat line.
> 5. **Overlay self-reloads after an app update (Premium).** No more manual OBS Browser-Source
>    "Refresh" to pick up a new overlay build. `OVERLAY_VERSION` (djb2 hash of the rendered page,
>    excluding the boot/version stamp) is written into each state file as `htmlVersion` and baked into
>    the live page as `PAGE_VERSION`; on mismatch the page cache-bust-reloads itself
>    (`location.replace(href+"?v="+version)`). `App.svelte` re-writes `stats.html` whenever
>    `OVERLAY_VERSION` changes (BEFORE announcing the new version in state) so disk is always current
>    first → **no reload loop**. The in-app preview omits `PAGE_VERSION`, so the check is a no-op there.
>    ⚠ Existing OBS sources still have the pre-v1.8.8 page loaded (no self-reload code) → they need
>    **one** last manual Refresh to load the self-reloading page; automatic forever after.
> 6. **Auto-scan on launch (all users, not premium).** `App.svelte` startup effect now fires an
>    incremental background `scanDirectory` (skips already-scanned files) so ranked sets played while
>    the app was **closed** get ingested without a manual scan — fixes a user-reported bug (the watcher
>    only catches files created while it's running; `recoverActiveSet` only looks back 15 min for an
>    in-progress set). Safe alongside the watcher: `insertGame` is `INSERT OR IGNORE` on a UNIQUE
>    filename.

---

## ⚠ SESSION HANDOFF — 2026-06-01 (v1.8.7 — overlay element toggles + grade opp-code filter — READ FIRST)

> **✅ SHIPPED in v1.8.7 (2026-06-01): two small features.** Version bumped 1.8.6→1.8.7
> (package.json, tauri.conf.json, Cargo.toml, Cargo.lock); release-notes.md updated; tagged
> **`v1.8.7`** → triggers the signed CI release. svelte-check 0 errors, 33/33 tests; verified
> live in the dev app (overlay toggles in both layouts + the grade opp-code filter).
>
> 1. **Per-element overlay visibility toggles (Premium).** Every data piece on the Live Stats OBS
>    panel can now be hidden independently (the user asked for this — previously it was all-or-nothing).
>    Ten toggles: tag, rank medal, rank name, MMR, session MMR change, global placement, season W/L,
>    today's W/L, opponent line, post-set grade. New `OverlayVisibility` type + `OVERLAY_VISIBILITY_DEFAULT`
>    (all true) + `statsOverlayVisibility` store (persisted `srs_statsOverlayVisibility`, via a new
>    `persistedMerged()` helper that merges stored-over-defaults so a future new toggle defaults to
>    *visible*, not hidden). Threaded as `show` on `StatsOverlayPayload` (added to the
>    `statsOverlayPayload` derived's deps). In `stats-overlay.ts` a `vis(s,k)` helper (missing show/key →
>    visible, so old state files never blank the overlay) gates every `*Html` render fn; `buildStacked`/
>    `buildSide` rewritten to drop empty containers + dividers when elements are hidden. UI = a "Show on
>    overlay" chip-toggle row in the setup card (`LiveRankedSession.svelte`, after Layout), bound via
>    `toggleVis()`. The in-app preview runs the same render code, so toggles reflect live there.
>    - `grade` toggle hides only the **grade letter + standout stat**; the "SET WON/LOST · score · vs"
>      post-set callout still shows (verified). `sessionDelta` gates the +/- both beside the MMR and in
>      the today's row. In the side layout the MMR lives in the today block, so `mmr` and `today` (session
>      W/L) gate independently and the block/vdivider collapse when both are off.
>    - ✅ Verified: svelte-check 0 errors (1 pre-existing Tooltip a11y warning, unrelated), 33/33 tests,
>      and the inline overlay script was extracted + run in a stub-DOM sandbox across toggle combos in
>      both layouts (all-on shows everything; minimal hides medal/season/global/delta but keeps tag+mmr;
>      opponent + grade toggles behave). NOT yet eyeballed in a live OBS source — the preview path covers it.
>
> 2. **Opponent connect-code filter in the Grading tab (came from a user suggestion: "search direct
>    code sets and grade them").** Added a free-text **OPPONENT CODE** search box to the grading filter
>    card (`GradeHistory.svelte`), case-insensitive substring on `opponentCode`, with a `<datalist>` of
>    known codes for autocomplete. Wired into `sortedHistory`, `anyFilterActive`, and Clear filters.
>    ⚠ **Scope note:** the suggester literally meant grading **Direct-connect (unranked) sets**, which the
>    grading tab does NOT do today (`sets` derives from `rankedGames` only — ranked Bo3 ft2). Owner chose
>    to ship just the opp-code filter now and **bank** the grade-direct-sets idea (see NEXT UP below).
>
> Released as v1.8.7 — release-notes.md has the user-facing copy for both features.

---

## ▶ BANKED IDEA — Grade Direct / Unranked sets (deferred 2026-06-01)

A user suggested being able to **grade Direct-connect (and unranked) sets**, not just ranked. Today the
Grading tab only ever sees ranked sets: `sets` (store.ts) derives from `rankedGames`, and a "set" is
defined as ranked **Bo3, first-to-2** (`completedSets` in `GradeHistory.svelte`). Direct/unranked games
exist in the DB (`unrankedGames`) but are never grouped into sets or graded.

**Why it's non-trivial (discuss before building — touches the grading pipeline + premium gating):**
- **No fixed set length for direct play.** Friendlies aren't ft2 — they can be ftX of anything or endless.
  "What is a set?" needs a definition (e.g. group consecutive games vs. the same opponent code split by a
  session time-gap, or let the user pick ftX). This is the core design decision.
- **Premium vs free.** Grading is a Premium feature; need to decide whether direct grading is in/out of
  the same gate, and how the tab presents ranked vs direct (separate sub-views? a match-type filter?).
- The grade math itself is match-type-agnostic (per-game stats from the parser), so the *grading* part is
  reusable — it's the **set boundary + UX + gating** that's the work.

The opp-code filter shipped this session is complementary: it's most useful once direct sets are gradeable
(you'd search for a specific friend's code). Building this later wastes nothing already done.

---

## ⚠ SESSION HANDOFF — 2026-05-31 (v1.8.6 — "forbidden path" REPLAY-SCAN FIX — READ FIRST)

> **v1.8.6 released this session — fixes a regression that SHIPPED in v1.8.4.** The security
> hardening (commit 2e5e597, in the v1.8.4 tag) narrowed the `fs` read/read-dir/watch capability
> from whole-disk (`**`) to `$HOME/**`. Any user whose Slippi replay folder lives **outside their
> user folder** — another drive, or a drive root like `C:\Slippi Replays` (the owner's own setup) —
> hit **`Scan error: "forbidden path: C:\Slippi Replays"`**. The prior handoff banner had explicitly
> predicted this ("revert to `**` if that report ever comes in") — the report came in.
>
> **FIX:** reverted `fs:allow-read-file` / `fs:allow-read-dir` / `fs:allow-watch` back to `**` in
> `src-tauri/capabilities/default.json` **and** its generated mirror `src-tauri/gen/schemas/capabilities.json`.
> Write stays scoped to `$APPDATA/**` (unchanged). The replay folder is user-configurable to any path
> on any drive, so there is **no static narrowing that won't eventually break someone** — `**` is the
> only correct scope for reads. The original exfiltration concern that motivated `$HOME` is still
> covered by the **CSP** (`script-src 'self'`, enabled the same hardening pass) — injected JS can't run,
> so whole-disk *read* capability doesn't reopen that hole. ⚠ Capabilities are **compiled into the Rust
> binary** — a JS HMR reload does NOT pick this up; a dev restart / rebuild is required (verified live
> this session: scan works again).
>
> **Bundled in the same v1.8.6 release** (were sitting unreleased on `main` from prior commits):
> tab-memory restore (app reopens on last tab) + expanded anonymous telemetry (scan / live-session /
> grade / overlay-toggle counts). Version bumped 1.8.5→1.8.6 (package.json, tauri.conf.json, Cargo.toml,
> Cargo.lock); release-notes.md updated. Tagged **`v1.8.6`** → triggers signed CI release.

---

## ⚠ SESSION HANDOFF — 2026-05-29 (v1.8.5 — OVERLAY PREVIEW REGRESSION FIX — READ FIRST)

> **v1.8.5 released this session — fixes a regression that SHIPPED in v1.8.4.** The CSP
> hardening (commit 2e5e597, contained in the v1.8.4 tag) set `script-src 'self'`, which blocked
> the in-app OBS overlay **Live preview** iframe: it rendered from an inline `<script>` inside a
> `srcdoc` iframe, and a srcdoc iframe inherits the parent's CSP → inline script blocked → blank
> box. OBS was unaffected (its CEF loads `stats.html` off disk, no app CSP). Premium overlay
> users on v1.8.4 saw a blank preview.
>
> **FIX (asset-protocol baked preview):** the preview iframe no longer uses `srcdoc`. It loads a
> baked `preview.html` (payload inlined, no polling) via the **asset protocol** (`convertFileSrc`).
> A real-URL frame does NOT inherit the app CSP, so its inline script runs; baking the payload in
> also avoids the live page's relative `stats-state.js` fetch, which the asset protocol's encoded
> single-segment path can't resolve (that was a failed first attempt — pointing the iframe at the
> live `stats.html` loaded but 404'd its state file → still blank). Changes:
> - `tauri.conf.json`: added `frame-src 'self' asset: http://asset.localhost` to CSP +
>   `assetProtocol { enable: true, scope: ["$APPDATA/stream-overlay/*"] }`.
> - `Cargo.toml`: `tauri` features now include `protocol-asset` (CLI auto-added on build) → `http-range` in Cargo.lock.
> - `stats-overlay.ts`: restored `overlayPreviewHtml`, added `writeStatsOverlayPreviewFile` + `statsOverlayPreviewPath` (writes `preview.html`, separate from the OBS `stats.html`).
> - `LiveRankedSession.svelte`: preview writes `preview.html` on payload change + points the iframe at `convertFileSrc(previewPath)+"?v="+ver` (ver cache-busts so it reloads).
> - ✅ Verified live in dev: preview renders + Simulate works. svelte-check clean, 33/33 tests.
> - ⚠ Note for future: Svelte HMR did NOT apply the new `$effect` mid-session — a dev RESTART was
>   needed before `preview.html` got written. If preview is blank after a preview-code change, restart.
>
> **The TO-DO list below predates this fix — the manual/owner items (telemetry deploy, feedback
> rate-limit, 2FA, npm audit) are still open.**

---

## ⚠ PRIOR HANDOFF — 2026-05-29 (SECURITY HARDENING)

> **Security review of the whole app this session. Worst-case (malicious auto-update) is
> already well-defended — the updater signing key is NOT in the repo (never has been; checked
> all branches) and unsigned updates are rejected client-side. The Rust backend is tiny + safe
> (2 commands, no shell injection), and all SQL is parameterized. Found + fixed several
> defense-in-depth gaps. Changes are committed to `main` but NOT released — they only reach
> users when bundled into the next version bump (see TO-DO).**
>
> **✅ APPLIED + TESTED this session (svelte-check clean, 33/33 tests, dev app launches clean
> under all changes):**
> 1. **CSP enabled** — `tauri.conf.json` was `"csp": null`; now a real policy with
>    `script-src 'self'` (no inline/remote JS can run → a poisoned dep or future XSS can't
>    steal Discord tokens / call privileged APIs). `style-src-attr 'unsafe-inline'` kept so the
>    app's many inline `style=` attrs still work. Network calls are unaffected (they go through
>    plugin-http / the Rust updater, which bypass webview CSP). Verified the app renders.
> 2. **fs read scope narrowed** — `capabilities/default.json` read/read-dir/watch were `**`
>    + `/**` (whole disk); now `$HOME/**`. Write was already correctly scoped to `$APPDATA/**`.
>    Folder-picker dialog is unaffected (OS dialog isn't capability-gated). ⚠ If a user keeps
>    replays on a non-home drive (e.g. `D:\`), this would block them — revert to `**` if that
>    report ever comes in. `gen/schemas/capabilities.json` auto-regenerated.
> 3. **CI uses `npm ci`** (was `npm install`) in both release.yml jobs — lockfile-exact builds
>    on the signing machine.
> 4. **Telemetry worker `/stats` + `/init` gated** behind `?key=<DASHBOARD_TOKEN>` (a Worker
>    secret) — install/DAU/premium numbers were public to anyone with the URL. Returns 404
>    without the key. ⚠ NOT LIVE until redeployed + secret set (see TO-DO).
> 5. **Overlay `<script>` injection hardened** — `stats-overlay.ts` now routes all 3 inlined-
>    payload sites through `jsonForScript()` (escapes `<` → `<`) so an opponent's Slippi
>    display name (attacker-controlled) containing `</script>` can't break out.
>
> **📋 TO-DO NEXT SESSION (owner is away from the computer — these need the owner's machine /
> accounts; nothing here is done yet):**
> - **[manual, owner] Deploy + secret the telemetry worker** so fix #4 takes effect:
>   in `workers/telemetry/`: `npx wrangler secret put DASHBOARD_TOKEN` (pick a long random
>   string), then `npx wrangler deploy`. After that the dashboard is at `…/stats?key=<token>`.
>   Until done, `/stats` 404s for everyone incl. owner.
> - **[manual, owner] Feedback worker spam guard (#5 from review):** anyone can currently POST
>   to the feedback worker and spam Discord #bug-reports / #suggestion-box. Best fix is a
>   Cloudflare **Rate Limiting rule** (dashboard, not code — e.g. 5 req/min per IP on the
>   feedback route). ~5 clicks. No code change needed.
> - **[manual, owner] Account security:** enable 2FA / hardware key on the **GitHub** account
>   (holds the updater signing secret `TAURI_SIGNING_PRIVATE_KEY`) and the **Cloudflare**
>   account (holds `DISCORD_BOT_TOKEN`). With the code hardened, these accounts are now the only
>   realistic path to a malicious release. Consider branch protection on `main`.
> - **[code] `npm audit fix`:** 4 advisories (svelte moderate, lodash/lodash-es high). ALL are
>   SSR / `_.template` issues — **not exploitable here** (no SSR, no `_.template`), but worth
>   clearing. Do as its own commit so it's easy to revert if a bump misbehaves.
> - **[✅ BUILT 2026-05-29 — pending live test + release] Discord premium re-auth bug**
>   (owner-reported: "need to re-link Discord for premium after some updates"). **ROOT CAUSE:**
>   Discord OAuth access tokens expire after **7 days**; `discord.ts` stored ONLY
>   `data.access_token` and discarded the `refresh_token`. On launch, an expired token →
>   worker `auth_invalid` → token cleared → re-link. It *correlated* with updates only because
>   updates relaunch+recheck; the real trigger is time (~weekly), so multiple users saw it.
>   **FIX SHIPPED IN CODE (reactive + proactive, owner-approved):** new persisted stores
>   `srs_discordRefreshToken` + `srs_discordTokenExpiresAt`; `storeTokenResponse()` captures
>   both on auth + on refresh (Discord rotates refresh tokens — latest always saved).
>   `refreshDiscordToken()` does a silent `grant_type=refresh_token` exchange. `verifyPatronRole`
>   now: (proactive) refreshes when the stored token is within `REFRESH_SKEW_MS` (1 day) of its
>   expiry on the no-explicit-token launch check; (reactive) on `auth_invalid`, tries ONE silent
>   refresh + re-verify before clearing (guarded by `_afterRefresh` against recursion). 4xx on
>   refresh clears the dead refresh token (→ re-link); 5xx/network keeps it for next launch.
>   `disconnectDiscord` clears the new stores. `App.svelte` launch check now calls
>   `verifyPatronRoleWithRetry()` with NO token arg so proactive engages. svelte-check 0/0,
>   33/33 tests. **Worst case is no-regression:** if Discord doesn't return a refresh_token,
>   `refreshDiscordToken` returns null → same re-link as before. ⚠ **NOT live-verified** — needs
>   a real link-and-wait (or a forced-expiry) test on the owner's machine; can't repro on mobile.
>   ⚠ **Existing installs linked before this** have no stored refresh token → they re-link ONCE
>   more, which populates it, then renew seamlessly forever after. Ship in **v1.8.4**.
> - **[release] Version bump → `v1.8.4`:** the app-level fixes (#1, #2, #5) only protect users
>   once shipped. Bundle them + the Discord refresh fix into one `v1.8.4` release next session
>   (package.json, tauri.conf.json, Cargo.toml, Cargo.lock, release-notes.md; tag `v1.8.4`).
>   The hardening commit already on `main` is NOT yet released.

---

## ⚠ SESSION HANDOFF — 2026-05-28 (v1.8.3, READ FIRST)

> **✅ SHIPPED in v1.8.3 (2026-05-28): overlay post-set grade no longer lingers into the next set.**
>
> - **Symptom (owner-reported):** after a ranked set, the overlay's post-set grade stayed up through
>   matchmaking AND the entire first game of the *next* set, instead of clearing when the next set began.
> - **Root cause:** `stats-overlay.ts` `apply()` only dismissed the post-set bridge when `s.opponent`
>   appeared or `POSTSET_MS` (3 min) elapsed. `opponent` is derived from `activeSet`, which the watcher
>   only populates in `handleRankedGame` — i.e. *after the next set's game 1 finishes parsing*. So the
>   dismiss signal didn't exist until that game ended (or the 3-min cap fired mid-game).
> - **Fix (2 parts, no persistence/gating change):**
>   1. `watcher.ts` file-watch handler: on a `.slp` **`create`** event, if `activeSet === null &&
>      lastOverlaySet !== null` (the exact "between sets, grade still showing" window), clear
>      `lastOverlaySet`. A new replay file while no set is live = the next set is starting. The guard
>      pins it to set boundaries, so it never fires for games 2/3 of an ongoing set.
>   2. `stats-overlay.ts` `apply()`: new branch dismisses the bridge when the bridge is showing and the
>      incoming payload no longer carries a completed set (`!s.lastSet`) — the receiving end of the clear.
> - **Behavior:** the 3-min hold stays as the default; a newly-started set now **preempts** it. Caveat:
>   from next-game-start until that game parses, the overlay shows the plain always-on panel (no opponent
>   line yet — opponent scouting still needs the parsed `.slp`); the stale grade is just gone immediately.
> - **Not fully live-verified:** the in-app "Simulate set result" button writes the payload directly and
>   does NOT fire a filesystem `create` event, so it can't reproduce this transition — eyeball on a real
>   ranked session when convenient. Logic + full store→payload→write→poll→apply wiring traced; the in-app
>   preview clears its grade too (consistent). svelte-check 0 errors, 33/33 tests.
>
> Version bumped 1.8.2→1.8.3 (package.json, tauri.conf.json, Cargo.toml, Cargo.lock); release notes updated.
> Released: commit `v1.8.3: …` on main, tagged **`v1.8.3`** → triggers signed CI release.

---

## ⚠ SESSION HANDOFF — 2026-05-28 (v1.8.2)

> **✅ SHIPPED in v1.8.2 (2026-05-28): "Filter by Your Character" + overlay opponent scouting + set-grade polish.**
>
> - **Filter by Your Character (free, all stats tabs):** new tab-level **single-select** control at the top of
>   `MatchupStats.svelte`, `AllTimeStats.svelte`, and `UnrankedStats.svelte`. Default "All Characters"; picking
>   one scopes the **entire tab** (every chart, opponent spotlight, history tables, summary cards) to sets/games
>   you played as that character — for dual mains. Implemented as a `playerCharFilter` rune feeding a `baseSets`
>   (Matchup/AllTime) / `baseGames` (Unranked) derived that all downstream stats read from. The chip row only
>   renders when `myPlayedCharIds.length > 1`. (First attempt was a chart-only hide-toggle — owner clarified they
>   wanted whole-tab single-select; the chart-only version was replaced.)
> - **Overlay opponent line — pre-set scouting (Premium):** the live opponent line now shows the opponent's
>   **tag, rank medal + tier-colored name, MMR, and season W–L (W green / L red)** in addition to the live set
>   score. **No new API call** — `fetchRatingSnapshot(opponentCode)` was already fired on set start; it returns
>   `displayName` / `wins` / `losses` / rating, which the watcher previously discarded. Now captured into new
>   `ActiveSet` fields (`opponent_tag`, `opponent_tier_color`, `opponent_season_wins/losses`) → `StatsOverlayOpponent`
>   → rendered in `stats-overlay.ts` `contextHtml`. Medal lookup reuses `MEDALS[o.tier]` (tier name = medal key).
> - **Set-grade layout (Premium):** the standout stat moved from *under* the grade letter to its **own column to
>   the right** (`gradeEl` + `subEl` are now siblings in `.setblock`), reading `BEST` / `Openings / Kill: S`
>   (colon added per owner). Fills the wide post-set area instead of leaving side gaps.
> - **In-app preview box fix:** the preview iframe (`LiveRankedSession.svelte`) used a fixed `aspect-ratio: 2`
>   tuned for the persistent panel, so transient content (opponent line / post-set grade) was **clipped** by
>   `overflow:hidden`. Now `previewHasTransient` picks a taller ratio (side 1.3 / stacked 1/1.5) when opponent or
>   lastSet is present. **This was the reason opponent info "wasn't showing" — it was rendering but clipped.**
>
> Validated live in the dev app via the **Simulate set result** button + the character filter on real data.
> svelte-check clean, 33/33 tests. Version bumped 1.8.1→1.8.2 (package.json, tauri.conf.json, Cargo.toml,
> Cargo.lock); release notes + CLAUDE.md updated. **Release steps remaining: tag `v1.8.2` + push** (triggers CI).

---

## ⚠ SESSION HANDOFF — 2026-05-27 (v1.8.1, READ FIRST)

> **✅ SHIPPED in v1.8.1 (2026-05-27): overlay fixes + comeback/lead grading redesign.**
>
> - **Overlay set-grade latency fixed:** `watcher.ts handleRankedGame` set `lastOverlaySet` (the
>   overlay payload) *after* `await saveSetGrade(...)`, so the overlay lagged the in-app grade by the
>   DB-write time (~seconds). Now `lastSetGrade` / `lastOverlaySet` / `activeSet` all update
>   synchronously and the DB save runs last.
> - **Overlay MMR delta** is now signed (+/−) via `fmtDelta` in `stats-overlay.ts` (was arrow + abs).
> - **Standout stat under the set grade:** new `featuredCategory(grade, won)` in `grading.ts` →
>   `{label, letter, stat}`; threaded through `OverlaySetResult` (`subStatLabel/subStatLetter`) and
>   rendered in `stats-overlay.ts`. Owner chose to show **only the stat** (`BEST/WORST <stat> <letter>`),
>   not the category name.
> - **Overlay PREVIEW post-set fix:** `overlayPreviewHtml` baked a single `apply()` whose first-call
>   guard marked the set "already shown", so the post-set block never rendered in the in-app preview.
>   It now sets `postSet` directly. ⚠ **OBS caches `stats.html`** — changing the overlay's look needs an
>   OBS Browser-Source refresh; only the state JS is polled.
> - **Forfeit/quit-out grading:** an opponent LRAS now completes + grades the set when ≥1 full game was
>   played (`watcher.ts` completion check + `GradeHistory` `completedSets` filter + `LiveRankedSession`
>   helpers). New shared `setResultFromGames()` in `store.ts`: a forfeit is a win if the opponent quit /
>   loss if you quit, regardless of game count (fixes a 1-1 forfeit mislabeled a loss). The set-comeback
>   **+4 bonus is suppressed on a forfeit win** via `gradeSet(..., forfeitWin)`.
> - **Comeback & Lead Maintenance REDESIGNED** (`slp_parser.ts`): dropped the max-drawdown/climb
>   `*_FULL_STOCKS` model for an **end-position** model. lead = `leadCbPos(troughAfterUp)`, comeback =
>   `leadCbPos(highAfterDown)` — shared mirrored curve `leadCbPos` (margin → 0–1: ≥+2→1.0, +1→.70,
>   0→.45, −1→.30, −2→.13, ≤−3→0) × win/loss mult, ± `LEAD_CB_NUDGE=0.04`/stock size nudge (bigger lead
>   blown docks lead; deeper deficit overcome lifts comeback). Still **absolute — no rescan.** Tuning
>   visualizer kept at `scripts/lead_grade_matrix.py`. `GRADING_LOGIC_VERSION` bumped **2→4** → all grades
>   flag stale (Regrade refreshes). `STAT_DESCRIPTIONS` for both rewritten.
>
> Validated the lead/comeback math on a real set (mono, FUN#941): lead F→C, set comeback D. Released:
> branch → main, tagged **`v1.8.1`** → signed CI release. svelte-check clean, 33/33 tests.

---

## ⚠ SESSION HANDOFF — 2026-05-27 (v1.8.0)

> **✅ SHIPPED in v1.8.0 (2026-05-27): Live Stats Overlay — the unified OBS overlay.** The v1.7.0 standalone
> set-grade overlay is **retired and folded into this one** — `src/lib/overlay.ts` deleted, its card +
> `overlayEnabled`/`overlayExpanded` stores + the watcher's `writeOverlayState` call all removed. New
> `src/lib/stats-overlay.ts` writes `stats.html` + `stats-state.js` to `<appDataDir>/stream-overlay/`;
> `stats.html` polls the state file (500ms) and renders an **always-on panel**. **Side-by-side** (default):
> left = medal + a **centered** identity column (tag, rank, global placement `#rank [REGION]`, season W/L);
> right = a **Today's stats** block holding the **MMR + persistent session delta (▲/▼) + today's (live-session)
> W/L**. **Stacked** layout also available (toggle persisted as `statsOverlayLayout`). During a set the panel
> shows the **opponent line**; on completion a **post-set area** holds the set result + grade (spins in,
> labelled "SET GRADE") **until the next ranked set starts or 3 min** (`POSTSET_MS`) — the MMR climb shows live
> in the Today's block as the rating refetches. The in-app **preview is the real overlay in an iframe**
> (`overlayPreviewHtml` — baked payload, no poll) so it can't drift; a **Simulate set result** button drives a
> fake set via `statsOverlayPreview` (app-level write override in `App.svelte`). Premium-gated (`isPremium &&
> statsOverlayEnabled`). `displayName` now captured from the Slippi API (`api.ts`). Watcher `FILE_SETTLE_MS`
> trimmed 1500→800ms to cut set-end→grade latency.
>
> **Rank fix (app-wide, same release):** `getRankTier` in `parser.ts` now uses Slippi Launcher's current
> rating thresholds (ours were stale by 30–50 pts in Plat/Diamond/Master) AND implements **Grandmaster =
> Master 1+ rating AND a global leaderboard placement** (was rating-only, so GM never showed). Signature is
> `getRankTier(rating, hasPlacement)`; callers (overlay payload, Header, Sidebar, watcher opponents) pass
> `global_rank > 0`. Region codes shortened for the overlay (NORTH_AMERICA → NA, etc.; `regionLabel` in store.ts).
>
> **Rank medals:** 20 official Slippi rank SVGs from project-slippi/slippi-launcher (**GPL-3.0**) in
> `src/assets/ranks/` (+ `NOTICE`), inlined into `stats.html` via a `?raw` glob (`src/lib/rank-medals.ts`).
> Owner **accepted the IP risk** of using Slippi's medal art in this closed-source app. A `.gitignore`
> `assets/` rule was negated (`!src/assets/`) so they're tracked (else they wouldn't sync to other machines/CI).
>
> **Version bumped 1.7.0→1.8.0** (package.json, tauri.conf.json, Cargo.toml, Cargo.lock); v1.8.0 release notes
> + CLAUDE.md updated. svelte-check clean, 23/23 tests, build OK. **Validated live** (real ranked set +
> Simulate tool). Released: developed on branch `live-stats-overlay`, merged to `main`, tagged **`v1.8.0`** →
> triggers the signed CI release (Windows + macOS auto-update).

---

## ⚠ SESSION HANDOFF — 2026-05-26 (READ FIRST)

> **✅ SHIPPED in v1.6.2 (2026-05-25): Comeback & Lead Maintenance redesign.** Both stats
> were rebuilt from binary (were-you-behind/ahead → did-you-win = 1/0, percentile-scored
> against a degenerate distribution) to a **continuous stock-margin "degree" on an absolute
> curve** — no benchmark, no HF rescan (see `docs/adr/0001`). Comeback = stocks climbed back
> from the deepest sub-zero trough; Lead = stocks held vs. given back from the peak; both ×
> a win multiplier. Added a **set-level modifier** layered on the unchanged +5 win bonus,
> keyed on (Game 1 result × set result): lost-G1→won-set **+4** (comeback), won-G1→won-set
> **+2** (closeout), won-G1→lost-set **−4** (blown lead). New `GRADING_LOGIC_VERSION` is
> folded into the stored stale token (`GRADE_VERSION = <bench>+L<n>`) so logic-only changes
> force a regrade with **no DB migration**. Tuning constants — `COMEBACK_FULL_STOCKS` /
> `LEAD_FULL_STOCKS` = 2 and `CB_LOSS_MULT` = 0.75 (slp_parser.ts), `SET_*` bonuses
> (grading.ts) — are first-guesses, accepted as-is; revisit if grades feel off. Files:
> slp_parser.ts, grading.ts, watcher.ts, GradeHistory.svelte, SetGradeDisplay.svelte,
> grading.test.ts (23/23 pass, svelte-check clean).
>
> **Still durable from v1.6.1:** the prod app and `npm run tauri dev` **share one SQLite DB**
> (`com.slippi.rankedstats`) — a regrade in one overwrites the other; never trust a
> prod-vs-dev side-by-side. **Known gap:** the set modifier is NOT persisted (only its effect
> on `overall_score` is), so a reloaded-from-DB grade can't show the comeback/closeout/blown-lead
> chip until it's regraded in-session. Persisting it would need a new DB column (persistence
> change → discuss first).
>
> **✅ SHIPPING in v1.7.0 (2026-05-26): OBS stream overlay.** Server-less local-file transport:
> `src/lib/overlay.ts` writes `overlay.html` + `state.js` to `<appDataDir>/stream-overlay/` (created
> via `mkdir` on enable; fs capability scoped `$APPDATA/**` so it works for installed users, not just
> dev — verified this session). `watcher.ts` fires `writeOverlayState(grade.letter)` on completed ranked
> sets when `isPremium && overlayEnabled`. Premium "Stream Overlay" card in `LiveRankedSession.svelte`
> (toggle, dynamic path + copy, Test button, grade-chip preview); state persisted in `store.ts`. Animation:
> **spin-in / spin-out**, **25 s hold** (`HOLD_MS`), letter **62vh** + caption **6vh** so the 1.1× scale +
> rotation stays inside `overflow:hidden`. **Auto-trigger validated** earlier via replay-injection of a real
> completed set (CHAB#749, lost-G1 2–1 comeback → graded A → fired → animated in OBS). The owner **opted to
> skip a fresh live ranked-set test** (2026-05-26) and release on the validated state. Version **bumped
> 1.6.2→1.7.0** (package.json, tauri.conf.json, Cargo.toml, Cargo.lock), **v1.7.0 release notes written**,
> svelte-check clean, 23/23 tests pass. Overlay recorded as a shipped Premium feature in `CLAUDE.md`.
> **Release steps remaining: merge `obs-overlay`→main, push, tag `v1.7.0`** (triggers the signed CI release).

This file is the cross-machine handoff doc. The banner above records the last shipped
state; everything below is durable reference — active backlog (see NEXT UP),
shipped-feature architecture, the baseline pipeline, the release process, and the
cross-machine workflow.

---

## ✅ DONE — Comeback Rate & Lead Maintenance redesign (shipped v1.6.2, 2026-05-25)

> **Built, tested, and shipped 2026-05-25.** The remaining open questions were resolved this
> session (see RESOLVED at the bottom of this section) and the redesign went out in v1.6.2 —
> the SESSION HANDOFF banner above has the as-shipped summary. The LOCKED design rationale
> below is retained as reference.

**Why:** Both stats are binary per game (were-behind→won=1/lost=0; were-ahead→won=1/lost=0)
and percentile-scored against a degenerate binary population. Result: a real set (Falco vs
Jigglypuff, L 0–2) graded **0% comeback as S (75)** while **0% lead maintenance scored F (25)**
— identical raw values, opposite grades, because the matchup populations lean opposite ways
(comeback p75=0.0, lead p50=1.0). The grade contradicts the number printed next to it.

**Approach:** redefine both as a CONTINUOUS "degree" measured from stock margin, scored on an
ABSOLUTE curve (no benchmark/rescan). See `docs/adr/0001-absolute-scoring-for-comeback-lead.md`
and the new root `CONTEXT.md` glossary (Set, Stock margin, Comeback, Lead Maintenance).

**LOCKED so far:**
- Comeback stays a graded stat on the 0–100 spectrum (not a separate additive modifier);
  its value becomes continuous.
- Per-game comeback credit = **stocks of margin climbed back from your worst point**
  (depth-weighted, so down-2→even beats down-1→even), with **winning the game as a
  multiplier** on top. (Does not distinguish down-3→down-1 from down-2→even — both "climbed
  2"; accepted as a rare tie.)
- **Lead Maintenance = the mirror** (recovery/edgeguard precedent): degree of margin *held*
  from your best point; closing out in a win multiplies; blowing a lead scores low.
- **Absolute curve, not percentile** → no HF rescan, no `parse_hf_replays.py` changes;
  comeback/lead drop out of `grade-benchmarks.ts`. (ADR 0001.)
- **Stock-only**; percent never factors in.
- Set format confirmed **best-of-3, first-to-2** (`watcher.ts:267`) — so the only set-comeback
  path is lose-G1 → win 2–1.
- **Set-level comeback/lead = a separate composite modifier, NOT folded into the per-game stat
  row** (Q3, agreed 2026-05-24). Bo3 is first-to-2, so the set level has *no degree* — it's
  **binary**: you either came back from a game down (lost G1, won 2–1) or you didn't. Concretely:
  - **Comeback stat** stays the per-game continuous degree (in Neutral, gets a letter), averaged
    across the set's games — exactly as above.
  - **Set Comeback** is a fixed composite-level bump (like the existing +5 win bonus), applied
    when you win 2–1 after dropping game 1 — not crammed into the per-game row.
  - **Mirror for lead:** closing out a 1–0 lead → small closeout credit; **blowing** a 1–0 lead
    (losing 1–2) → a composite penalty. Symmetric to set-comeback.

**RESOLVED (all shipped in v1.6.2):**
- **Set Comeback / closeout / blown-lead bonus** = **+4 / +2 / −4**, keyed on (Game 1 result ×
  set result), layered on top of the unchanged +5 win bonus (a difficulty premium on the win,
  not a re-payment for it). Clean mirror: comeback +4 ↔ blown-lead −4. `SET_*` consts in
  grading.ts; the composite is now floored at 0 as well as capped at 100.
- **Absolute curve (per-game degree):** the parser emits a 0–1 degree =
  `min(stocks / FULL_STOCKS, 1) × (win ? 1 : CB_LOSS_MULT)`; grading maps degree × 100 with no
  benchmark lookup. `COMEBACK_FULL_STOCKS`/`LEAD_FULL_STOCKS` = 2, `CB_LOSS_MULT` = 0.75
  (first-guess constants, accepted as-is — easy to retune in slp_parser.ts).
- **Blowing a lead — penalize or just fail to reward?** Per-game = **fail to reward** (degree
  floors at 0, can't drag the category negative); the active **penalty** lives at the *set*
  level (−4 blown lead). No double-dip.
- **Display:** comeback/lead show a 0–100 **degree** (no % sign), the letter, and a set-modifier
  chip on the overall card; tooltip notes the score is absolute, not benchmarked.
- **Stale handling:** `GRADING_LOGIC_VERSION` is folded into `GRADE_VERSION` (the token stored
  per grade and compared at the 5 stale sites). Bumping it flags every existing grade stale →
  the existing "Regrade stale (N)" flow refreshes them. No benchmark-version change, no DB
  migration. **Known gap:** the set modifier itself isn't persisted (see handoff banner).

**Future enhancement (banked):** matchup-aware comeback/lead — score the continuous degree by
percentile per matchup. Deferred per ADR 0001 (needs the rescan + Python parser parity).
Additive later; nothing built now is wasted.

Shipped in v1.6.2. The OBS / stream overlay below is the next focus again.

---

## ▶ NEXT UP — OBS / Stream Overlay (BUILT + animated on `obs-overlay`; final cross-machine test → v1.7.0 — 2026-05-25)

> **AS BUILT (branch `obs-overlay`, not on main, target v1.7.0 — version bumped + notes written):**
> server-less local file, exactly as designed below. New `src/lib/overlay.ts` writes `overlay.html`
> + `state.js` to `<appDataDir>/stream-overlay/` via `@tauri-apps/plugin-fs` (`fs:allow-write-text-file`
> added to capabilities, scoped `$APPDATA/**`). `watcher.ts` calls `writeOverlayState(grade.letter)`
> on completed ranked sets when `isPremium && overlayEnabled`. Premium "Stream Overlay" card
> in `LiveRankedSession.svelte` (toggle, collapsible, dynamic path + copy, **Test button**,
> grade-chip preview); `overlayEnabled`/`overlayExpanded` persisted in `store.ts`. **Animation
> (finalized):** `spin-in` keyframes (720ms, rotate-and-scale from 0) → hold `HOLD_MS = 25000` →
> `spin-out` (620ms); `#letter` is `62vh` and `#caption` `6vh` so the entrance's 1.1× scale +
> rotation stays inside the viewport (at 72vh the rotated diagonal clipped against `overflow:hidden`).
> `overlay.ts` is the single source of truth (no committed `overlay-prototype/`). **Auto-trigger
> validated** this session via replay-injection of a real completed set (method in the SESSION HANDOFF
> banner) — watcher graded + fired + animated in OBS. svelte-check clean, 23/23 tests pass.
> **Remaining before release: one final real ranked-set test on the second machine, then merge
> `obs-overlay`→main, push, tag `v1.7.0`** (and record the shipped overlay in `CLAUDE.md`).

**v1 scope (DECIDED 2026-05-25): the set's overall LETTER GRADE only, in its grade
color, revealed with a short entrance animation the moment a ranked set completes.**
Score, category grades, and opponent/W–L are **deferred** — the fuller multi-element
card stays banked below under "Streamer Overlay" / "Set-grade overlay widget".
Deliberately minimal: one animated colored letter, nothing else.

**Usage model (user, 2026-05-25):** the streamer has SRS running (watcher active) on a
second monitor or behind Melee; they finish a ranked set mid-stream; the OBS Browser
Source pops the just-earned letter onto the stream with a little animation.

**Transport: DECIDED — server-less local FILE → OBS Browser Source** (revised 2026-05-25;
the local-HTTP-server idea was dropped). Rationale: a listening server adds a socket, a
port, and a likely Windows Firewall / AV prompt — unwanted friction while gaming +
streaming (its actual CPU cost would've been ~nil, but the surface area isn't worth it).
The plain OBS Text-source option was also rejected: static color (a pink S and a red F
look identical) and manual-refresh only. So: the app **writes a small local state file**
on ranked-set completion, and OBS loads a local **`overlay.html`** as a **Browser Source**
(Browser Sources support transparency natively → clear background).

**How it updates without a server:** the app writes `{ letter, setId }` to a state file in
its app-data folder each time a ranked set completes; `overlay.html` watches that file
client-side and, when `setId` changes, animates the colored letter in, holds, then fades.
The letter is **transient**, so between sets the page is empty/transparent — nothing to
flicker. ⚠ **Risk to validate FIRST (prototype before anything else):** OBS's embedded
browser (CEF) restricts `file://` pages from cleanly re-reading sibling files, so the
file-watch mechanism — timed full reload + a `localStorage` setId-guard, vs. a re-injected
`<script src>`, vs. `fetch` with the right flags — needs a real OBS test to confirm a
written change reliably re-triggers the animation. This is the make-or-break unknown.

**The page (v1):** one centered letter on a transparent background, colored via the SAME
palette as the app — `GRADE_COLORS` / `gradeColor()` in `grading.ts` (S = `#FF1493` hot
pink, etc.). CSS entrance animation on a new `setId`. Source = the watcher's
`lastSetGrade.letter`, already computed on ranked-set completion (expose a per-set id so
the page can tell sets apart). (Verified 2026-05-25: no overlay code exists yet — clean
rebuild; the earlier prototype was never committed.)

**In-app:** a premium-only "Stream Overlay" card in `LiveRankedSession.svelte` — single
on/off toggle, collapsible-when-on, an in-app **preview** of the colored letter, and the
local file path + instructions for adding it as an OBS Browser Source. Persist
`overlayEnabled` (+ `overlayExpanded`) in `store.ts`. **Premium-gated; fires ONLY on
completed ranked sets** (not single games, not unranked/direct).

**Build order:** (1) prototype the file-watch → OBS reliability in isolation on the dev
machine; (2) only then wire the watcher to write the state file + build the in-app card.
**Test fully in a dev instance before any push** (user, 2026-05-25).

**Still to decide (sub-details, not blockers):**
- After the entrance animation: auto-hide (fade out after ~10–20 s) or hold until the next
  set? (Leaning: hold briefly, then fade — keeps the stream uncluttered.)
- Exact file location + format, and whether `overlay.html` ships as a bundled asset or is
  written by the app alongside the state file.
- Whether toggling the overlay off stops the app from writing the state file.

**Documented-but-not-fixed:** `CLAUDE.md` still says "the grading feature is dev-only …
do not ship/un-gate without explicit instruction." That's stale as of v1.6.0 — grading
shipped as a **Premium** feature (gated by `$isPremium`, tab always rendered). The
matching comment in `grade-benchmarks.ts` was corrected; the `CLAUDE.md` line was left
for the owner to update.

---

## Unranked & Direct Stats Tab (shipped v1.5.0)

Premium-gated tab at the end of the tab bar. Reads `match_type = 'unranked'` games already stored in the DB — no parser changes needed.

**What's in it:**
- Summary cards: Games Played, Win %, Record
- Win % vs Opponent Character chart (with A-Z/Best/Worst sort + per-character filter chips scoped to that chart)
- Your Characters win % chart
- Opponent Spotlight (Most Played, Best Record, Worst Record — same as Matchup Stats)
- Stage Win % chart
- Opponent History table (searchable)

**Key implementation notes:**
- `getGames()` in `db.ts` now returns all match types (ranked + unranked). `rankedGames` derived store still filters downstream — all ranked tabs unaffected.
- `unrankedGames` derived store added to `store.ts` (same date-range filter as ranked).
- Character filter chips are scoped to the opponent char chart only (not a global page filter).
- `BarChart` horizontal grids now use `containLabel: true` instead of hardcoded `left: 140` — fixes Fountain of Dreams label clipping on all tabs.

**Also shipped in v1.5.0 (from v1.4.12/v1.4.13, rebased in):**
- Premium check now routes through a Cloudflare Worker using a bot token (`workers/discord-check/`) — more reliable than calling Discord directly.
- `verifyPatronRoleWithRetry` with exponential backoff added to `discord.ts`. Transient 5xx/429 errors no longer flip `isPremium` to false.
- macOS auto-updater fix: release workflow now produces `.app.tar.gz` correctly.

---

## Streamer Overlay (idea, not started)

Streamers playing ranked on Twitch want to show live ranked stats in their OBS overlay — e.g. current rating, last set result, win/loss streak, opponent info.

**Most likely approach:** spin up a local HTTP server (via Tauri's `tauri-plugin-localhost` or a small Axum server in the Rust backend) that serves a minimal auto-updating HTML page. Streamers add it as a Browser Source in OBS at `localhost:PORT`. The page polls or uses SSE to reflect the latest watcher state.

**Alternative:** write a JSON/text file to disk after each game that OBS reads with a Text source — simpler but less flexible for custom styling.

**Open questions before building:**
- What data goes on the overlay? (rating, delta, current streak, last set W/L, opponent code/char, stage?)
- Should the layout be fixed or user-customizable (colors, font size)?
- Does it only update during a live watcher session, or show historical stats too?
- Premium feature or free?

### Set-grade overlay widget (idea — banked 2026-05-23)

Show the set grade the moment it lands: when a ranked set completes mid-stream,
pop the just-earned grade onto the OBS overlay — overall letter + score, the three
category grades (Neutral / Punish / Defense), opponent char, and W/L — as a
transient card that animates in and auto-hides after ~15–20 s.

- **The data already exists.** The watcher computes `lastSetGrade` on set
  completion (`src/lib/watcher.ts` `handleRankedGame` → `gradeSet`) and the Live
  Session tab renders it. The overlay just surfaces that same store — no new stat
  or grading work, so this is a display/transport feature.
- **Transport: same infra as the live-stats overlay above.** Event-driven
  (SSE/WebSocket) so the card appears exactly when the grade lands — the local
  server pushes `lastSetGrade` to an OBS Browser Source. Disk-file fallback for a
  plain Text source.
- **It's one widget in a broader overlay system.** Build the local-server +
  Browser-Source plumbing once; the grade card and the live-stats panel
  (rating/streak/opponent) are widgets on top of it. Design them together.
- **Premium-gated** — grades are a premium feature, so tie to `$isPremium` /
  the Discord role check.
- **New open questions:**
  - Show after *every* set, or only at/above a chosen grade? (A streamer may not
    want a D broadcast.) Make it opt-in / threshold-configurable.
  - Transient per-set card vs. an always-on session summary (record + avg grade)
    vs. both?
  - Auto-hide duration + reveal animation; streamer-configurable position / size /
    theme.
  - Hide opponent identity (code/name) by default to avoid putting it on stream?
  - In-app "Streaming / Overlay" settings panel that generates the OBS URL +
    options.

**Do not build without discussing the approach first.**

---

## Set Grading System

Wired end-to-end, gated behind `$isPremium`. Visible to all premium users in production.

### What's built

- **`src/lib/grading.ts`** — `gradeSet(games, playerChar, opponentChar, setResult, wins, losses)` returns a `SetGrade` with overall letter/score, three category grades (Neutral, Punish, Defense), and per-stat breakdowns.
- **`src/lib/grade-benchmarks.ts`** — Generated from `scripts/grade_baselines.json`. Three-tier benchmark structure: `by_matchup[playerChar][oppChar]` → `by_player_char[playerChar]` → `by_player_char["_overall"]`. Characters with fewer than 20 samples fall back to the next tier.
- **`src/components/SetGradeDisplay.svelte`** — Renders the overall grade card + category rows. Shows "matchup baseline" / "overall baseline" annotation when applicable.
- **Watcher integration** (`src/lib/watcher.ts`, `handleRankedGame`) — When a set completes during a live watcher session, calls `gradeSet` and writes the result to `lastSetGrade`. Shown in Live Session tab for premium users.
- **Grading tab** (`src/components/tabs/GradeHistory.svelte`) — "Grade New Sets" button re-parses ungraded completed sets. Filters: grade letter, W/L result, player char, opponent char. Sort: date or score. Grades persisted to DB, hydrated on mount without eager clear (no tab-switch flash). Stale grades show an orange ⟳ indicator and a "Regrade stale (N)" button.

### How grading works

For each stat, `percentileScore(value, thresholds, inverted)` linearly interpolates between bench percentiles to produce a 0–100 score. Letter grade thresholds: S ≥ 75, A ≥ 63, B ≥ 52, C ≥ 40, D ≥ 28, F < 28.

**Algorithm details:**
- `INVERTED_STATS`: `openings_per_kill`, `avg_kill_percent`, `wavedash_miss_rate` (lower = better)
- `avg_kill_percent` and `avg_death_percent` skipped when `baselineSource === "overall"` (symmetric pooling makes scores misleading)
- **Win bonus**: +5 to composite score for a set win (capped at 100)
- **Benchmark lookup**: matchup (player × opp) → player char → `_overall`
- **Category weights**: Neutral 40%, Punish 40%, Defense 20% (execution stats are display-only, not scored — no category weight)
- **Per-stat weights (Neutral)**: NWR 30%, OCR 30%, Stage Control 15%, Lead Maintenance 15%, Comeback 10%
- **Per-stat weights (Punish)**: D/O 30%, OPK 35%, Edgeguard 15%, Kill% 15%, Tech Chase 5% (hit_advantage_rate cut 2026-05-22 — see TODO below)
- **Per-stat weights (Defense)**: Recovery 35%, Death% 30%, Stock Duration 20%, Respawn Defense 15%

**Stats by category (17 scored/displayed):**
| Category  | Stats |
|-----------|-------|
| Neutral   | `neutral_win_ratio`, `opening_conversion_rate`, `stage_control_ratio`, `lead_maintenance_rate`, `comeback_rate` |
| Punish    | `damage_per_opening`, `openings_per_kill`, `avg_kill_percent`, `edgeguard_success_rate`, `tech_chase_rate` |
| Defense   | `avg_death_percent`, `recovery_success_rate`, `avg_stock_duration`, `respawn_defense_rate` |
| Execution | `l_cancel_ratio`, `inputs_per_minute`, `wavedash_miss_rate` (display-only) |

**Baselines (as of 2026-05-21):** Full HuggingFace rescan completed — 128,851 replays, 250,048 samples, 26 characters, 127 matchup entries (≥50 samples). Includes all stat fixes: OCR phantom guard, respawn_defense_rate window, avg_stock_duration last-stock, tech_chase_rate threshold unification, lead/comeback stock-only definition. Authenticated via HF token (no rate limiting).

~~**Baselines (as of 2026-04-18):** Full HuggingFace rescan completed — 177,538 replays, 345,012 samples, 26 characters, 183 matchup entries. Uses `lastHitBy` kill attribution and both OCR fixes. Validated against slippi-js on 256 games: OPK/Kill%/L-cancel 99%+ exact, D/O 96% ≤1 dmg, NWR 88% ≤3pp, OCR 81% ≤3pp.~~

### Premium gating

- Ko-fi (`ko-fi.com/joeydonuts`) and Patreon (`patreon.com/joeydonuts`) both supported, Patreon listed first everywhere
- Discord role verified via OAuth (`src/lib/discord.ts`)
- Sidebar, PremiumGate, GradeHistory, LiveRankedSession all updated with consistent Ko-fi + Patreon buttons and Discord help links

### Stat fixes applied (match slippi-js exactly)

All fixes are committed. Live parser (`slp_parser.ts`) and Python pipeline (`parse_hf_replays.py`) are in sync.

| Stat | Bug | Fix |
|------|-----|-----|
| L-cancel | Counted every frame in aerial state (inflated) | Now counts once per new aerial-action transition (states 65–74), matching slippi-js `isNewAction` guard |
| IPM | Counted button state-changes (`diff != 0`) | Now Hamming weight of rising edges on 12 digital buttons (`(~prev & cur) & 0xfff`), matching `buttonInputCount` |
| IPM (rollback) | Rollback frames caused duplicate pre-frame events, inflating count | `maxPreFrame` guard: skip pre-frame events for already-seen frame numbers |
| NWR | Used `oppConvActive` state flag (approximate) | Now tracks `playerNeutralWins/oppNeutralWins` — neutral-win iff opponent wasn't actively converting when conversion started |
| OPK | Dying state (0–10) is neither stun nor control; conversion lingered through respawn, causing next conversion to be missed | Terminate conversion immediately on stock loss (detects `opp.stocks < prev`), matching slippi-js |
| Conversion data | Rollback post-frame duplicates in `frameData` inflated conversion counts | Deduplicate `frameData` per port by keeping last occurrence of each frame number |
| OCR (first fix) | Used ≥20% damage threshold to define "successful conversion" | Changed to `convHitCount >= 2` (re-entries into hitstun), matching slippi-js `moves.length > 1` |
| OCR (second fix) | Multi-hit moves (Falco dair, shine repeats) appear as continuous hitstun in frame data — re-entry check missed them | Added percent-increase check: if `opp.percent > convLastOppPercent + 0.5` while already in stun, count as new hit |
| OCR (phantom conversion) | Kill frame terminates active conversion, then `oppInStun` fires on the same frame (prevOppStocks not yet updated) opening a phantom conversion | Added `oppStockLostThisFrame` guard — block opening new conversion when opponent stock drops this frame |
| `respawn_defense_rate` | RESPAWN_WINDOW started at the death animation frame (~150 frames before respawn). Opponent had no agency during death, so the window expired before they could act — nearly always scored as "safe" (showed ~100%). Second bug (introduced same session): fix used states {10,11} (slippi-js doc IDs for Rebirth/RebirthWait) but those states **never appear** in peppi-py post-frame data — stat silently returned null for every game. | Window now starts when opponent exits **state 12 (Entry/spawn platform)** and transitions to state > 12 (actionable). Real respawn sequence in .slp files: state 0 (DeadDown) → state 12 (invincible platform) → control. Both `slp_parser.ts` and `parse_hf_replays.py` updated to `SPAWN_STATES = {0, 12}`. |
| `avg_stock_duration` | Last stock never added to durations list (loop exits after last death). Also Python used attribution-filtered `death_frames` (missed self-destructs), causing "never died" games to inflate p50 to ~111 seconds | TS: append `playerFrames.at(-1).frame - stockStart` after loop. Python: use `raw_death_frames` (unfiltered) and include last surviving stock. "Never died" games still excluded from the benchmark to prevent inflation. |
| `tech_chase_rate` (Python only) | Damage threshold was 2.0% vs TS 3.0%. Also had an early-exit on opponent regaining control before the hit, causing systematic undercount in benchmark data | Threshold unified to 3.0%. Control early-exit removed. |
| `lead_maintenance_rate` / `comeback_rate` (Python only) | Python defined "player ahead/behind" using same-stock percent differential (+15% threshold) that the TS parser doesn't have — broader definition caused benchmark mismatch | Removed percent-differential condition from Python. Both scripts now use stock count only for lead/behind. |

**Comeback rate null handling (2026-05-21):** `comeback_rate === null` (player was never behind in stocks) is now **excluded from scoring** — no bonus, no penalty. The UI shows *"never behind in stocks"* in italics. Previously null scored as 100 (perfect), which incorrectly rewarded dominant players with comeback credit they didn't demonstrate. The `NULL_CONTEXT` note for both `comeback_rate` and `lead_maintenance_rate` was already in `SetGradeDisplay.svelte`.

~~**Benchmarks status:** Rescan with all fixes above is **pending** — `peppi-py` and `huggingface_hub` need to be installed first.~~

~~**Pending: full benchmark rescan**~~ **Resolved 2026-04-18.** Rescan completed with `lastHitBy` kill attribution and both OCR fixes reflected in benchmarks.

~~**Rescan required for 2026-05-20 fixes**~~ **Resolved 2026-05-21.** Rescan completed with all fixes above (128,851 replays, 250,048 samples). Run command was:
```bash
HF_TOKEN="..." .venv/Scripts/python.exe -u scripts/parse_hf_replays.py --character ALL --batch-size 500 --dl-workers 8
.venv/Scripts/python.exe scripts/regen_benchmarks.py
```

~~**⚠ respawn_defense_rate baselines still missing (2026-05-21)**~~ **Resolved 2026-05-22.** Targeted rescan completed on the **macOS machine**: **197/197 entries populated** (was all `sample_size: 0`), 418,846 samples over 221,943 replays, ~7.9 hrs. Used corrected `SPAWN_STATES = {0, 12}` (matches `slp_parser.ts`). `grade_baselines.json` + `grade-benchmarks.ts` regenerated. (The targeted rescan + supervisor scripts used here have since been removed — recoverable from git history.)

**Operational notes from this run (read before the next big rescan):**
- **peppi-py 0.8.x renamed `post.damage` → `post.percent`** — handle both; older venvs still expose `.damage`.
- **The Xet backend wedges:** individual download threads hang indefinitely (the per-batch `as_completed(timeout=300)` does not reliably fire), freezing a batch with no error. A supervisor that detects log silence > 300 s, kills, and resumes from the checkpoint avoids data loss. Disabling Xet (`HF_HUB_DISABLE_XET=1` + `HF_HUB_DOWNLOAD_TIMEOUT=30`) is reliable but ~5× slower.
- **Download is bandwidth-bound**, not parse-bound. Throughput plateaus ~75 Mbps on this connection; `DL_WORKERS` raised 8 → 32 (sweet spot; 64 barely helps). A faster connection is the only real speed lever.

### Recovery & edgeguard redefinition (2026-05-22) — ✅ RESCAN COMPLETE (2026-05-23)

**Plain English:** Recovery % and Edgeguard % were measuring the wrong things, so
they were rewritten to be two views of the same event — *did the player who got
knocked off the stage make it back, or not.* If you got knocked offstage and made
it back (landed on stage or grabbed the ledge), that's a **successful recovery**
for you and a **dropped edgeguard** for your opponent. If you didn't make it back
(you died offstage), that's a **failed recovery** for you and a **successful
edgeguard** for your opponent. The one exception: getting hit on-stage and flying
*straight to the blast zone* doesn't count for either — there was no recovery to
attempt and no edgeguard to perform.

**Status: DONE.** Code shipped 2026-05-22; the benchmark rescan completed
2026-05-23 on the Windows wired-Ethernet machine (Xet on, supervised) —
**221,577 files, 429,292 samples each stat, 252 min (~4.2 hr)**, 197/197
matchup/char entries populated for both stats. `grade_baselines.json` patched
(only these two stats touched; the other 15 baselines unchanged) and
`grade-benchmarks.ts` regenerated. Sanity at scale: recovery avg 0.850 / p50
0.867, edgeguard avg 0.068 / p50 0.056 — matches the local pre-run estimates.

**Why we had to change them (the bugs):**
- **Recovery** used to require getting back *above* the stage (`y > 5`). But
  standing on stage is `y ≈ 0`, so a sweetspot ledge grab / low getup never got
  there → it timed out and scored as a **failure**. It rewarded recovering *high*
  and punished the safest recoveries.
- **Edgeguard** used to count *any* opponent death within 3 s of going offstage —
  including their SDs and on-stage kills that flew off the side — and the Python
  benchmark even credited deaths after a full recovery. It wasn't measuring
  edgeguarding.

**The final definitions (live `slp_parser.ts` + benchmark `parse_hf_replays.py`
are byte-for-byte in sync):**

A single **offstage trip** is scored from both sides:
- **Offstage** = `|x|` past the stage's ledge **OR** `y < -5`. (New: horizontal —
  you don't have to be below the ledge, just off the side. Needs the per-stage
  ledge-X table below.)
- **Made it back** = you return over the stage (no longer offstage) **or** reach a
  ledge state (CliffCatch family 252–263). → recovery success / edgeguard dropped.
- **Died offstage** → recovery failure / edgeguard success.
- **Blast kill (excluded from both)** = death from one continuous knockback
  (states 75–91) that *began on-stage* — the launching hit carried them to the
  blast zone. Tracked forward in the live parser (`*Ko*` vars), traced backward in
  Python (`_blast_kill`). ~23 % of offstage deaths in local replays.
- 3 s timeout closes the trip without a success.

Recovery and edgeguard are now exact mirrors (one's success = the other's
failure), so they share the offstage detection, the "made it back" check, and the
blast-kill exclusion. The old `RETURN_Y = 5` and the short-lived hit-based
edgeguard are both gone.

**Data-driven choices (measured from ~700 local replays, scripts in `/tmp` were
throwaway):**
- **Ledge-X per stage** measured from the ledge-grab (CliffCatch) position:
  FoD 67.4, PStadium 91.8, YStory 60.1, DreamLand 81.3, Battlefield 72.5, FD 89.6
  (`STAGE_LEDGE_X`, keyed by Slippi stage id; others fall back to 90).
- **Blast-kill rule** ("knockback began on-stage") cleanly separates launch-kills
  (trip p50 ≈ 50 frames) from real failed recoveries (p50 ≈ 150 frames).
- **"Made it back over the stage"** (not just landing) was needed because the new
  horizontal trigger otherwise left ~12 % of trips timing out (knocked off the
  side, drifted back over the stage, never cleanly landed within 3 s). With it,
  timeouts drop to ~6 %.
- Sanity check on local replays: recovery mean ≈ 0.86 (p50 0.88), edgeguard mean
  ≈ 0.07 (p50 0.06). Edgeguard is low because the denominator is *every* offstage
  trip and most are recovered — that's expected and matches the chosen definition.

**Files changed:** `src/lib/slp_parser.ts` (live parser, `stageId` now threaded into
`computeAdvancedStats`), `scripts/parse_hf_replays.py` (benchmark parser), `scripts/our_stats.cjs` (audit port; **its respawn logic
is still stale**, predates the `SPAWN_STATES={0,12}` fix), `src/lib/grading.ts`
(`STAT_DESCRIPTIONS`). Typecheck clean, 14/14 tests pass (grading.test.ts), all parsers parity-checked.

**The rescan** patched only recovery + edgeguard in `grade_baselines.json` (the other 15 baselines untouched), ran ~4.2 hr on the Windows wired box, and `grade-benchmarks.ts` was regenerated. The one-off targeted-rescan + supervisor scripts used for it have since been removed — recoverable from git; for any future stat rescan use the primary `parse_hf_replays.py` pipeline (see **Baseline pipeline** / `PIPELINE_RUN.md`).

### TODO: revisit `hit_advantage_rate` (cut from scoring 2026-05-22)

Removed from the **grade scoring + UI** because it overlapped `opening_conversion_rate`:
both reward landing follow-ups after the opponent becomes vulnerable, and OCR does it
more rigorously (requires the follow-up to actually land; guards against double-counting
mid-combo). Hit advantage only checked whether the player *entered an attacking state*
within 0.5 s of any vulnerability onset (incl. grabs, knockdowns, techs, and the dying
state), so it was the noisier proxy. Its 5% Punish weight was given entirely to
openings_per_kill (now 0.35).

**Still computed** by both parsers (`slp_parser.ts`, `parse_hf_replays.py`) and still
present in `grade_baselines.json` / `grade-benchmarks.ts` — only `grading.ts` + the
methodology UI changed, so no rescan was needed. To revisit next session:

- **Keep as-is:** re-add to the `breakdown` interface, `STAT_WEIGHTS`,
  `CATEGORY_DEFS.punish`, `STAT_DESCRIPTIONS`, `STAT_LABELS`, and the `formatStatValue`
  percent set in `grading.ts` (plus the local label map in `GradingMethodology.svelte`),
  then re-balance the Punish weights.
- **Redefine** (e.g. true frame/tempo advantage, follow-up *accuracy*, or surfacing the
  dormant `counter_hit_rate` field that's already computed in the Python pipeline but
  null/unused in the live grade): change the computation in both parsers and **run a full
  baseline rescan** before shipping.

### Stat descriptions and in-app methodology panel

Added `STAT_DESCRIPTIONS` export to `grading.ts` — precise one-sentence descriptions of exactly what each stat measures (window sizes, thresholds, conditions). These appear as `(i)` tooltips next to each stat label in `SetGradeDisplay.svelte`.

Added `GradingMethodology.svelte` — expandable in-app panel in the Grading tab (toggled by "How Grading Works" button). Shows:
- How percentile scoring works + benchmark source
- Grade letter thresholds (S≥75, A≥63, B≥52, C≥40, D≥28, F<28)
- Per-category breakdown: each stat's weight within the category and its precise description
- Execution stats explanation (why they're display-only)

`STAT_WEIGHTS` and `CATEGORY_WEIGHTS` are now exported from `grading.ts` so the methodology component can import them directly instead of duplicating values.

### Onboarding screen

Added `OnboardingView.svelte` — shown when `$games.length === 0` (no replays scanned yet). Replaces the empty tab content with:
- 3-step setup checklist (connect code → replay folder → scan), each step shows green checkmark when done
- Feature highlight cards: Live Session, Set Grades (Premium), Matchup Stats, All-Time Stats

Wired into `App.svelte`: `{#if $games.length === 0}` check placed before the tab content switch — the tab bar remains visible so users can navigate once data loads.

---

## Premium verification (Discord role check)

As of v1.4.12, the role check no longer hits Discord's user-context endpoint
directly — it goes through a Cloudflare Worker that uses the bot token.

### Why we moved off the user endpoint

`/users/@me/guilds/{guild.id}/member` (user OAuth context) returned widespread
500s on 2026-05-08 — Cloudflare confirmed the request reached Discord's origin
(`cf-ray` + `cf-cache-status: BYPASS`), Discord's backend returned HTML error
pages instead of JSON. Curl from a clean shell reproduced it identically. The
endpoint has been historically flaky and isn't part of any major Discord
incident reports — it just quietly breaks.

The bot-context endpoint `/guilds/{id}/members/{user_id}` is a different code
path on Discord's side (heavily exercised by every Discord bot in existence)
and is much more reliable.

### Current architecture

- **App** (`src/lib/discord.ts`): OAuth flow unchanged (PKCE, scope
  `identify guilds.members.read`, redirect to `localhost:14523`). The role
  check `verifyPatronRole` POSTs the user's OAuth token to the worker and
  translates the `{premium, reason, username}` response into a `VerifyResult`.
- **Worker** (`workers/discord-check/index.js`): receives `{token}`, verifies
  it against `/users/@me` to extract the user_id, then bot-context lookups
  `/guilds/{GUILD_ID}/members/{user_id}` with the bot token. Returns the
  premium decision. `GUILD_ID` and `PREMIUM_ROLE_IDS` live here, not in the
  client.
- **Resilience layer** (`verifyPatronRoleWithRetry`): app-mount verify uses
  exponential backoff (8 attempts, ~86s total) on transient errors so a
  downgraded patron auto-recovers when Discord returns 200 again. The
  `verifyPatronRole` call itself only flips `isPremium=false` on definitive
  responses — never on 5xx/429/network errors.

### Operational requirements

- The SRS bot user (`Slippi Ranked Stats`, app ID `1489690383171719188`) must
  remain in the SRS Discord guild (`703857185570029628`) with **Server Members
  Intent** enabled in the Discord Developer Portal → Bot tab → Privileged
  Gateway Intents.
- The bot token is stored as a Cloudflare Worker secret named
  `DISCORD_BOT_TOKEN`. Never commit it. Set/rotate via
  `wrangler secret put DISCORD_BOT_TOKEN` from `workers/discord-check/`.
- Worker URL: `https://srs-discord-check.joeyfarah.workers.dev/check-premium`.
  If you redeploy under a different account/subdomain, update
  `PREMIUM_CHECK_URL` in `src/lib/discord.ts`.

### Deploying changes to the worker

```bash
cd workers/discord-check
npx wrangler deploy
```

No build step — single `index.js`. Logs visible in Cloudflare dashboard or
`npx wrangler tail`.

---

## Baseline pipeline (`scripts/`)

The grading benchmarks are built from the HuggingFace dataset. **Runbook: [`scripts/PIPELINE_RUN.md`](../scripts/PIPELINE_RUN.md).**

- **`scripts/parse_hf_replays.py`** (primary) — parses the HuggingFace `erickfm/slippi-public-dataset-v3.7` dataset with peppi-py (~170 parses/sec) and writes `scripts/grade_baselines.json`. Use `.venv/Scripts/python.exe`; needs `HF_TOKEN`. `--character ALL` loops all characters with shared accumulators + per-character checkpoints. peppi-py uses EXTERNAL character IDs (CSS order). Manage the download ThreadPoolExecutor manually (`shutdown(wait=False, cancel_futures=True)`) to avoid the HF 429-retry hang.
- **`scripts/regen_benchmarks.py`** — reads `grade_baselines.json`, emits `src/lib/grade-benchmarks.ts`. Run after every parse. `BENCHMARKS_VERSION` = the JSON's top-level `generated_at`, which drives stale-grade detection — any targeted rescan MUST bump it.
- **Ground-truth comparison:** `scripts/compare_stats.cjs` (what slippi-js computes) vs `scripts/our_stats.cjs` (a Node port of our TS parser). Edit the `SETS` array in both with matching local replay paths, run both, diff. Only meaningful on a machine where those paths exist.

---

## Release pages (GitHub)

The release workflow (`.github/workflows/release.yml`) publishes **only the latest version's `release-notes.md` section** as the GitHub release body (written to `release-body.md`), not the entire changelog — so the download assets aren't buried under the history. It also prepends a standing "already installed? no need to reinstall — just reopen the app for the update prompt" banner.

**Keep this layout for every release.** `latest.json` (the in-app updater notes) is unaffected — it already shows only the version-specific notes. The full changelog history stays in `release-notes.md` in the repo.

---

## Cross-machine workflow

**Git is the ONLY channel between machines.** Per-machine state that does NOT travel — never treat it as shared truth:
- **Claude Code's auto-memory** (`~/.claude/...`, gitignored). Each machine has its own; *this file* is the real handoff. (This is why "context discrepancies" happen across machines.)
- **App data / SQLite DBs** (`%APPDATA%\\com.slippi.rankedstats\\...` on Windows; `~/Library/Application Support/Slippi Ranked Stats/...` on macOS).
- `scripts/logs/`, `.venv/`, build output (all gitignored).

**Session start (every machine, every time):**
1. `git pull`
2. Read this file — the SESSION HANDOFF banner + NEXT UP (CLAUDE.md enforces this).
3. `git status` — and write any leftover uncommitted work into the SESSION HANDOFF banner.

**Session end:**
1. Commit + push everything. If work must stay uncommitted, note it in the SESSION HANDOFF banner and push that note.
2. If a feature's status/gating changed, update `CLAUDE.md` **in the same commit** — the stale "grading is dev-only" line happened because this wasn't done.

Source of truth on a new machine: this file + `git log --oneline` + `release-notes.md`.
