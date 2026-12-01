import { writable, derived } from "svelte/store";
import type { GameRow, SnapshotRow, SeasonRow } from "./db";
import type { SetGrade } from "./grading";
import { getRankTier, CHARACTERS, isLegalStage } from "./parser";
import { tallyOutcomes } from "./outcome";
import { internalToExternal } from "./char-icons";

// ── Persistent settings (auto-saved to localStorage) ───────────────────────

function persisted<T>(key: string, initial: T) {
  const stored = localStorage.getItem(key);
  const store = writable<T>(stored !== null ? JSON.parse(stored) : initial);
  store.subscribe((v) => localStorage.setItem(key, JSON.stringify(v)));
  return store;
}

// Like persisted(), but for object values: merges the stored value over the defaults so a
// newly-added key defaults to its initial value instead of undefined (forward-compatible
// when more fields are added to the shape later).
function persistedMerged<T extends object>(key: string, initial: T) {
  const stored = localStorage.getItem(key);
  const value: T = stored !== null ? { ...initial, ...JSON.parse(stored) } : initial;
  const store = writable<T>(value);
  store.subscribe((v) => localStorage.setItem(key, JSON.stringify(v)));
  return store;
}

function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

export const installId = persisted<string>("srs_installId", randomId());

// True when the linked Discord account is the project owner's (set by discord.ts when the
// verified Discord user id matches OWNER_DISCORD_ID). Persisted so it's known at next launch
// before the verify completes. Used only to suppress telemetry on the owner's own test
// machines so they don't pollute the install / premium / DAU counts (see telemetry.ts).
export const isOwner = persisted<boolean>("srs_isOwner", false);

// Which parser capability generation this install has already scanned with. When the parser
// starts accepting a match type it used to discard, previously-scanned files were marked as
// done and would never be revisited (see pruneUnproductiveScannedFiles in db.ts) — bumping
// PARSER_CAPABILITY_VERSION triggers a one-time re-scan of files that yielded no game row.
// Starts at 0 on existing installs so they all run the direct-connect backfill once.
export const parserCapabilityVersion = persisted<number>("srs_parserCapabilityVersion", 0);

export const connectCode = persisted<string>("srs_connectCode", "");

// Live Session tab: put the scouting notes column on the left and the match on the right.
export const liveNotesFirst = persisted<boolean>("srs_liveNotesFirst", false);

// The player's Slippi display tag (e.g. "Joey Dadnuts"). Fetched from the API
// alongside each rating snapshot for the primary connect code; persisted so the
// stream overlay can show it before the first fetch of a session.
export const displayName = persisted<string>("srs_displayName", "");

// Migrate single-folder key to multi-folder key (one-time, self-cleaning)
{
  const _old = localStorage.getItem("srs_replayDir");
  if (_old) {
    const _parsed: string = JSON.parse(_old);
    if (_parsed) localStorage.setItem("srs_replayDirs", JSON.stringify([_parsed]));
    localStorage.removeItem("srs_replayDir");
  }
}
export const replayDirs = persisted<string[]>("srs_replayDirs", []);

// ── Multi-code support ─────────────────────────────────────────────────────

// Additional codes linked to the primary connectCode.
// Stats, sessions, and grade history are unioned across all effective codes.
// Rating, snapshots, and live session watcher always use connectCode (primary).
export const linkedCodes = persisted<string[]>("srs_linkedCodes", []);

// All codes to load game data from
export const effectiveCodes = derived(
  [connectCode, linkedCodes],
  ([$code, $linked]) => ($code ? [$code, ...$linked.filter((c) => c !== $code)] : [])
);

// Alias used by App.svelte (always the primary connect code)
export const primaryCode = derived(connectCode, ($code) => $code);

// Code picker (sidebar). "" = All codes: the combined view above. Otherwise one code, which
// scopes every statistic (via filteredGames) and also becomes the code whose rating history,
// snapshots and live session are tracked — so you can swap accounts without deleting codes.
// Persisted as a bare string, so it can name a code that has since been removed: viewCode
// validates it against the list and falls back to All codes rather than to an empty view.
export const selectedCode = persisted<string>("srs_selectedCode", "");

/** The code the stats are scoped to, or null for All codes. */
export const viewCode = derived(
  [selectedCode, effectiveCodes],
  ([$sel, $codes]) => ($sel && $codes.includes($sel) ? $sel : null)
);


// Date-range presets for the sidebar filter, newest window last.
//
// Each `id` is persisted verbatim in localStorage under `srs_dateRange`, so these strings are
// a storage format and not just option values: ADDING a preset is forward-safe, but renaming
// or removing one leaves existing installs holding an id this table no longer knows. That is
// what rangeDays()'s fallback is for — an unrecognised id reads as "all" (show everything)
// rather than silently landing on whatever window an if/else happens to end on.
//
// `days: null` means no cutoff. Every statistic in the app derives from filteredGames, which
// is the ONLY consumer of these ids — keep it that way; a `=== "90d"` test anywhere else is
// the bug this table exists to prevent.
export const DATE_RANGES = [
  { id: "all",  label: "All Time",      days: null },
  { id: "2y",   label: "Last 2 Years",  days: 730 },
  { id: "1y",   label: "Last Year",     days: 365 },
  { id: "180d", label: "Last 180 Days", days: 180 },
  { id: "90d",  label: "Last 90 Days",  days: 90  },
  { id: "30d",  label: "Last 30 Days",  days: 30  },
] as const;

export type DateRange = (typeof DATE_RANGES)[number]["id"];

// Days in a range id, or null for "no cutoff" — including for an id we don't recognise,
// which is how a value persisted by a future (or hand-edited) build degrades safely.
export function rangeDays(id: string): number | null {
  return DATE_RANGES.find((r) => r.id === id)?.days ?? null;
}

/** The cutoff instant for a range id, or null for "no cutoff". The one place the window
 *  arithmetic lives — both filteredGames and dateFilteredSnapshots go through it, so the two
 *  can't drift into showing different windows on the same screen. */
export function rangeCutoff(id: string, now: number = Date.now()): Date | null {
  const days = rangeDays(id);
  return days === null ? null : new Date(now - days * 24 * 60 * 60 * 1000);
}

export const dateRange = persisted<DateRange>("srs_dateRange", "all");

// UI zoom (Ctrl +/−/0). Persisted — someone who scales the app down to fit more on screen
// means it, and having to redo it every launch is worse than not having the control.
export const uiZoom = persisted<number>("srs_uiZoom", 1);

// Rating History: draw the 20-snapshot rolling average over the rating line. On by default
// (the pre-toggle behaviour), but it runs right through the rating line and sometimes you just
// want to read the rating itself — so it's persisted rather than reset every launch.
export const showRatingAvg = persisted<boolean>("srs_showRatingAvg", true);
// Premium comes by either of two routes that never interact (docs/plans/direct-billing.md,
// decision 10): the Discord patron role, and a card subscription's Pass. `discordPremium` keeps
// the old `srs_isPremium` key, so existing patrons need no migration. Only discord.ts and
// App.svelte write it; only card-premium.ts writes `cardPremium` (never persisted: it's
// recomputed from account.db every launch). Everything else reads `isPremium`.
export const discordPremium = persisted<boolean>("srs_isPremium", false);
export const cardPremium = writable<boolean>(false);
export const isPremium = derived([discordPremium, cardPremium], ([d, c]) => d || c);

// Live Ranked Stats overlay (premium): the unified always-on OBS Browser Source showing
// tag / rank / MMR / global placement / season + today's record, plus a post-set bridge
// (result + grade + MMR change) when a set ends. statsOverlayEnabled gates the app-level
// write; statsOverlayExpanded is UI state for the setup panel.
export const statsOverlayEnabled  = persisted<boolean>("srs_statsOverlayEnabled", false);
export const statsOverlayExpanded = persisted<boolean>("srs_statsOverlayExpanded", false);
// Overlay layout: "stacked" (tall column) or "sidebyside" (square, medal beside identity).
export const statsOverlayLayout = persisted<"stacked" | "sidebyside">("srs_statsOverlayLayout", "sidebyside");

// Per-element overlay visibility: each data piece on the Live Stats panel can be hidden
// independently so a streamer only shows what they want. Defaults to everything on (the
// pre-toggle behavior). Stored as one object, merged over the defaults on load.
export interface OverlayVisibility {
  tag: boolean;          // player tag
  medal: boolean;        // rank medal art
  rank: boolean;         // rank tier name
  mmr: boolean;          // current MMR number
  sessionDelta: boolean; // +/- MMR change this session (beside the MMR and in today's row)
  global: boolean;       // global placement (#rank [region])
  season: boolean;       // season W/L
  today: boolean;        // today's session W/L record
  opponent: boolean;     // opponent scouting line during a set
  grade: boolean;        // post-set grade letter (+ standout stat) — RANKED
  gameGrade: boolean;    // post-GAME grade, every mode (ranked games 1–2 too). Its own toggle
                         // because it fires every ~2 min, not once per set.
  setResult: boolean;    // post-set result line (SET WON/LOST · score · vs opp)
  setRating: boolean;    // post-set "THIS SET" rating change (independent of the live Rating toggle)
  inputs: boolean;       // live controller input viewer (reads Dolphin's memory; Windows only)
}
export const OVERLAY_VISIBILITY_DEFAULT: OverlayVisibility = {
  tag: true, medal: true, rank: true, mmr: true, sessionDelta: true,
  global: true, season: true, today: true, opponent: true, grade: true,
  setResult: true, setRating: true, gameGrade: true,
  // Off by default, unlike every other element. It is the only one that needs a second process
  // (Dolphin) plus a localhost socket, so it should be a thing you turn on, not a thing that
  // silently fails for everyone who isn't running Melee.
  inputs: false,
};
export const statsOverlayVisibility = persistedMerged<OverlayVisibility>(
  "srs_statsOverlayVisibility", OVERLAY_VISIBILITY_DEFAULT
);

/** Which input-viewer layout to draw.
 *  - "controller": GameCube controller shape, modelled on m-overlay's default skin (arrangement
 *    and button colours taken from it; its own skin is a 3D perspective render, so this is a
 *    faithful 2D interpretation rather than a pixel copy).
 *  - "20xx": the flat block style from m-overlay's 20XX skin — square gates, square stick dots,
 *    pressed fills white. Widely used, so it looks familiar on stream.
 *  - "digital": box / B0XX style — every input is a lit pad and nothing moves.
 *    ⚠ Directions are thresholded from the analog stick and Mod X / Mod Y are inferred from an
 *    intermediate band, because the console never receives the box's individual buttons. */
export type InputSkin = "controller" | "20xx" | "digital";
// ⚠ The ids are persisted (srs_inputSkin); only labels and order are cosmetic. Renaming an id
// would silently reset everyone's choice back to the default.
export const INPUT_SKINS = [
  { id: "controller", label: "Analog" },
  { id: "digital",    label: "Digital" },
  { id: "20xx",       label: "20XX" },
] as const;
export const inputSkin = persisted<InputSkin>("srs_inputSkin", "controller");

/** Overall size of the input viewer, as the root font-size (in rem) of its container.
 *  Everything inside the viewer is sized in em, so this one number scales the whole thing. */
export const INPUT_SCALES = [
  { id: "s",  label: "Small",  rem: 1.2 },
  { id: "m",  label: "Medium", rem: 1.8 },
  { id: "l",  label: "Large",  rem: 2.6 },
  { id: "xl", label: "X-Large", rem: 3.6 },
] as const;
export type InputScaleId = (typeof INPUT_SCALES)[number]["id"];
export const inputScaleId = persisted<InputScaleId>("srs_inputScale", "l");
/** ⚠ Falls back to Large for an unknown stored id — persisted() does not validate, and the
 *  ids are a stored string that must keep working across releases. */
export function inputScaleRem(id: string): number {
  return INPUT_SCALES.find((x) => x.id === id)?.rem ?? 2.6;
}

/** Port the Rust input-push stream bound to, or 0 when not started. Deliberately NOT persisted:
 *  the port is chosen at bind time and a remembered one would be a lie after a restart. */
export const dolphinInputPort = writable<number>(0);

/** The user's own controller port (0-based) in the current netplay game, from the replay's Game
 *  Start block; null until a game of ours has started.
 *
 *  ⚠ Not a TCP port — `dolphinInputPort` / `inputPort` are the input stream's socket. This one
 *  picks which of Melee's four controllers the input viewer draws: in netplay BOTH players' pads
 *  are in memory and both read as plugged in, and Slippi gives either player either port, so
 *  without it the viewer drew the opponent whenever they had port 1.
 *
 *  Only meaningful while that match is live — read it through `overlayPlayerPort`. */
export const livePlayerPort = writable<number | null>(null);

// Transient test/preview override (not persisted): when non-null, the app writes this to
// the overlay instead of the live payload, so a streamer can study the overlay and
// simulate a set result from the Live Stats card without playing. See statsOverlayPreview
// usage in App.svelte. Type is StatsOverlayPayload (declared below — types hoist).
export const statsOverlayPreview = writable<StatsOverlayPayload | null>(null);
export const discordToken = persisted<string | null>("srs_discordToken", null);
export const discordUsername = persisted<string | null>("srs_discordUsername", null);

// Discord OAuth refresh token + access-token expiry (ms epoch). Discord access tokens expire
// after ~7 days; persisting the refresh token lets the app silently mint a fresh one instead
// of clearing premium and forcing a re-link. (Installs that linked BEFORE this shipped have no
// stored refresh token — they re-link once to populate it, then renew seamlessly forever.)
export const discordRefreshToken = persisted<string | null>("srs_discordRefreshToken", null);
export const discordTokenExpiresAt = persisted<number | null>("srs_discordTokenExpiresAt", null);

// ── Raw data ───────────────────────────────────────────────────────────────

export const games = writable<GameRow[]>([]);
export const snapshots = writable<SnapshotRow[]>([]);
export const seasons = writable<SeasonRow[]>([]);

// Declared here, not beside viewCode: it reads `games`, and a derived built before that const
// is initialised throws at module load.
/** The code whose rating, snapshots and live session are tracked: the picked code, or under
 *  All codes the one you played on most recently (ratings from different accounts can't be
 *  combined, so the combined view still has to follow one). Falls back to the first code
 *  before any games are loaded. A string, so it only notifies when the code actually changes —
 *  App.svelte restarts the watcher on every change. */
export const activeCode = derived(
  [viewCode, effectiveCodes, games],
  ([$view, $codes, $games]) => {
    if ($view) return $view;
    for (let i = $games.length - 1; i >= 0; i--) {
      const c = $games[i].sourceCode;
      if (c && $codes.includes(c)) return c;
    }
    return $codes[0] ?? "";
  }
);

// ── UI state ───────────────────────────────────────────────────────────────

export const activeTab = persisted<number>("srs_activeTab", 0);
export const sidebarOpen = writable<boolean>(true);
export const scanProgress = writable<{ scanned: number; total: number; alreadyProcessed: number } | null>(null);
export const isScanning = writable<boolean>(false);
export const isFetchingSnapshot = writable<boolean>(false);
export const watcherActive = writable<boolean>(false);
export const statusMessage = writable<string>("");

// ── Live session state (populated by watcher) ─────────────────────────────

// Match types the live session tracks. Ranked is the only one with real *sets* (a match_id is
// one best-of-3, first-to-2) and the only one that moves your Rating. In unranked and direct a
// match_id spans the entire connection with that opponent — one continuous run that ends only
// when somebody leaves — so there's no set to complete, no set score, and nothing to grade.
export type LiveMode = "ranked" | "unranked" | "direct";
export const LIVE_MODES: LiveMode[] = ["ranked", "unranked", "direct"];
export function isLiveMode(t: string): t is LiveMode {
  return (LIVE_MODES as string[]).includes(t);
}

// How a player finished a past ranked season: their final rank, rating and record. Comes free
// with the profile fetch the live card already makes — the season history was being returned
// and discarded. `name` is shown because the API skips seasons a player sat out, so this isn't
// always the season immediately before the current one (see previousSeason() in api.ts).
export interface PrevSeasonInfo {
  name: string;         // e.g. "Season 4"
  rating: number;
  tier: string;         // rank tier name, also selects the medal
  tier_color: string;
  wins: number;
  losses: number;
}

export interface ActiveSet {
  match_id: string;
  mode: LiveMode;
  opponent_code: string;
  opponent_char_id: number;
  player_char_id: number;
  // Ranked: the current set score (first-to-2). Unranked/direct: a running game tally for the
  // whole connection, which just keeps climbing for as long as you stay with that opponent.
  games_won: number;
  games_lost: number;
  started_at: string;
  // When THIS run began, as opposed to started_at, which the rebuild path rewrites to the
  // latest game's start. Only meaningful for unranked/direct, where one match_id is the whole
  // connection and there's a session clock to show; ranked just mirrors started_at.
  // Survives the idle clear (see _runStarts in watcher.ts) so a run that goes quiet and picks
  // back up under the same match_id keeps counting instead of restarting.
  run_started_at: string;
  opponent_rating: number | null;   // fetched from Slippi API, null while loading
  opponent_tier: string | null;         // rank tier name, also selects the medal
  opponent_tier_color: string | null;   // rank tier color (getRankTier().color)
  opponent_tag: string | null;          // opponent's Slippi display name, null while loading
  opponent_season_wins: number | null;  // opponent's current-season ranked W, null while loading
  opponent_season_losses: number | null;
  // How the opponent finished their last completed ranked season. null while loading, and also
  // null for anyone with no season history at all (a genuinely new account).
  opponent_prev_season: PrevSeasonInfo | null;
  // Opponent's top characters this season (external char ids, most-played first), from their
  // Slippi profile — not the lagging per-game char. null while loading; [] if their profile
  // lists none (season reset / new player), in which case the overlay falls back to the live char.
  opponent_chars: number[] | null;
  // All-time record vs this opponent in our DB, counted in the unit that mode actually has:
  // sets for ranked, individual games for unranked/direct (see all_time_unit).
  all_time_wins: number;
  all_time_losses: number;
  all_time_unit: "sets" | "games";
  session_already_faced: boolean;   // did we face them earlier this watcher session?
}

export const activeSet = writable<ActiveSet | null>(null);
/** The user's port for the overlay's input viewer: `livePlayerPort` while a match is live, null
 *  otherwise, so an offline or training session afterwards falls back to the first plugged-in
 *  controller instead of being stuck on a port from the last opponent's match. */
export const overlayPlayerPort = derived(
  [activeSet, livePlayerPort],
  ([$active, $port]) => ($active ? $port : null)
);
export const liveSessionStartRating = writable<number | null>(null);
export const liveSessionStartedAt = writable<string | null>(null); // ISO timestamp of when live session began

export interface LiveGameStats {
  match_id: string;
  match_type: LiveMode;
  result: string;
  kills: number;
  deaths: number;
  openings_per_kill: number | null;
  damage_per_opening: number | null;
  neutral_win_ratio: number | null;
  counter_hit_rate: number | null;
  inputs_per_minute: number | null;
  l_cancel_ratio: number | null;
  avg_kill_percent: number | null;
  avg_death_percent: number | null;
  defensive_option_rate: number | null;
  opening_conversion_rate: number | null;
  stage_control_ratio:     number | null;
  lead_maintenance_rate:   number | null;
  tech_chase_rate:         number | null;
  edgeguard_success_rate:  number | null;
  hit_advantage_rate:      number | null;
  recovery_success_rate:   number | null;
  avg_stock_duration:      number | null;
  respawn_defense_rate:    number | null;
  comeback_rate:           number | null;
  wavedash_miss_rate:      number | null;
  duration_frames: number;
  stage_id: number;
  player_char_id: number;
  opponent_char_id: number;
  opponent_code: string;
  timestamp: string;
}

export const liveGameStats = writable<LiveGameStats[]>([]);

/** The last opponent shown on the Live Session card, kept after `activeSet` clears.
 *
 *  `activeSet` is nulled the instant a ranked set reaches 2 (and after the 15-min idle timeout
 *  for unranked/direct), which made the NOW PLAYING card vanish right when you'd want to read
 *  it. The card falls back to this until the next match replaces it. Display-only: the overlay
 *  and every other consumer keep reading `activeSet`, so "nothing live" still means nothing live.
 *
 *  Dropped when `liveGameStats` empties (session gap, watcher stop, dev clear) — the same rule
 *  `liveNoteSubject` uses — so it can't resurrect someone you played last night. Kept by a
 *  module-level subscription rather than a derived, so it tracks even while the tab is closed. */
export const lastActiveSet = writable<ActiveSet | null>(null);
activeSet.subscribe((s) => { if (s) lastActiveSet.set(s); });
liveGameStats.subscribe((g) => {
  if (g.length === 0) {
    let live: ActiveSet | null = null;
    activeSet.subscribe((s) => (live = s))();
    if (!live) lastActiveSet.set(null);
  }
});

export interface SetResultFlash {
  result: "win" | "loss";
  opponent_code: string;
  wins: number;
  losses: number;
}
export const setResultFlash = writable<SetResultFlash | null>(null);

// Most recently completed ranked set, for the stats overlay's post-set "bridge"
// (hold the result while the MMR refetch lands, then show the per-set delta).
// setId (Date.now at completion) lets the overlay detect a genuinely new set;
// ratingBefore is the MMR at completion so the client can compute the per-set delta
// once the refetched rating differs. Not persisted — null on a fresh launch.
export interface OverlaySetResult {
  setId: number;
  /** ⚠ "none" is reachable only outside ranked, where a quit-out counts as neither a win nor a
   *  loss (see outcome.ts). The overlay must not claim a result in that case. */
  result: "win" | "loss" | "none";
  /** True when this entry is one GAME (unranked/direct) rather than a completed set. Drives the
   *  wording and suppresses the Rating line, since friendlies don't move Rating. */
  perGame?: boolean;
  wins: number;
  losses: number;
  opponentCode: string;
  opponentChar: string;
  opponentCharId: number | null; // external char id for the post-set icon; null → text fallback
  ratingBefore: number | null;
  gradeLetter: string | null;  // null when the set couldn't be graded (bad/partial stats)
  // Featured category to show under the overall grade: best category on a win, worst on a
  // loss. Both null when ungraded (or no category scored). See featuredCategory() in grading.ts.
  subLabel: string | null;
  subLetter: string | null;
  // The standout individual stat within that category (best on a win, worst on a loss),
  // shown beneath the category line. Null when no stat in the category scored.
  subStatLabel: string | null;
  subStatLetter: string | null;
}
export const lastOverlaySet = writable<OverlaySetResult | null>(null);

// ── Dev-only: set grading (not shipped until personally vetted) ───────────
export const lastSetGrade = writable<SetGrade | null>(null);

// ── Grade history (persists for the app session, reset on reload) ──────────

export interface GradeHistoryEntry {
  matchId:         string;
  timestamp:       string;   // ISO string from the set, used for sort order
  date:            string;
  opponentCode:    string;
  opponentChar:    string;
  playerChar:      string;
  result:          "win" | "loss";
  wins:            number;
  losses:          number;
  grade:           SetGrade | null;
  error:           string | null;
  baselineVersion: string | null;  // null = not yet persisted or loaded from old DB
}

export const gradeHistory         = writable<GradeHistoryEntry[]>([]);
export const gradeHistoryBusy     = writable<boolean>(false);
export const gradeHistoryProgress = writable<{ current: number; total: number }>({ current: 0, total: 0 });

// ── Derived: filtered games by date range ─────────────────────────────────

// Non-legal stages are dropped here rather than at parse time, so the games stay in the
// database and this stays reversible. Every statistic in the app derives from this store, so
// one filter covers all of them. See LEGAL_STAGES for why they're excluded at all.
export const filteredGames = derived([games, dateRange, viewCode], ([$games, $range, $view]) => {
  const legal = $games.filter(
    (g) => isLegalStage(g.stage_id) && ($view === null || g.sourceCode === $view)
  );
  const cutoff = rangeCutoff($range);
  if (cutoff === null) return legal;
  return legal.filter((g) => new Date(g.timestamp) >= cutoff);
});

// Rating snapshots within the sidebar's Date Range.
//
// `snapshots` is a plain writable fed from the Slippi API, NOT derived from `games`, so it never
// came along with filteredGames the way every other statistic does. The result was two series on
// one chart disagreeing: the Rating History line drew all of history while the rolling win rate
// and per-set annotations beside it (both from `sets`, hence filteredGames) honoured the filter.
// Season filtering stays in the component on top of this — that is a different axis.
export const dateFilteredSnapshots = derived([snapshots, dateRange], ([$snaps, $range]) => {
  const cutoff = rangeCutoff($range);
  if (cutoff === null) return $snaps;
  return $snaps.filter((s) => new Date(s.timestamp) >= cutoff);
});

// ── Derived: ranked games only ─────────────────────────────────────────────

export const rankedGames = derived(filteredGames, ($games) =>
  $games.filter((g) => g.match_type === "ranked")
);

// ── Derived: unranked games only ───────────────────────────────────────────

export const unrankedGames = derived(filteredGames, ($games) =>
  $games.filter((g) => g.match_type === "unranked")
);

// ── Derived: direct games only ─────────────────────────────────────────────

export const directGames = derived(filteredGames, ($games) =>
  $games.filter((g) => g.match_type === "direct")
);

// ── Derived: sets (groups of games by match_id, min 2 games) ──────────────

export interface SetResult {
  match_id: string;
  timestamp: string;
  opponent_code: string;
  opponent_char_ids: number[];
  player_char_ids: number[];
  stage_ids: number[];
  games: GameRow[];
  wins: number;
  losses: number;
  result: "win" | "loss";
  hasLras: boolean; // true if any game ended via disconnect/quit
  sourceCode?: string; // in-memory only: connect code this set's games belong to
}

/** A set's win/loss, accounting for quit-outs. When a set ends because someone left
 *  (LRAS / no-contest), Slippi ranked scores it as a forfeit regardless of the game count:
 *  a WIN when the OPPONENT quit (lras_win) and a LOSS when the player quit (lras_loss).
 *  This matters at e.g. 1-1, where the raw game count is even but the forfeit decides it.
 *  Without an LRAS it's simply who won more (full) games. */
export function setResultFromGames(games: { result: string }[]): "win" | "loss" {
  if (games.some((g) => g.result === "lras_win")) return "win";
  if (games.some((g) => g.result === "lras_loss")) return "loss";
  const fullWins = games.filter((g) => g.result === "win").length;
  return fullWins > games.length - fullWins ? "win" : "loss";
}

export const sets = derived(rankedGames, ($games): SetResult[] => {
  const byMatchId = new Map<string, GameRow[]>();
  for (const g of $games) {
    if (!g.match_id) continue;
    const arr = byMatchId.get(g.match_id) ?? [];
    arr.push(g);
    byMatchId.set(g.match_id, arr);
  }

  const results: SetResult[] = [];
  for (const [match_id, gs] of byMatchId) {
    if (gs.length < 2) continue; // incomplete sets
    gs.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    const wins = gs.filter((g) => g.result === "win" || g.result === "lras_win").length;
    const losses = gs.length - wins;
    const hasLras = gs.some((g) => g.result === "lras_win" || g.result === "lras_loss");

    results.push({
      match_id,
      timestamp: gs[0].timestamp,
      opponent_code: gs[0].opponent_code,
      opponent_char_ids: [...new Set(gs.map((g) => g.opponent_char_id))],
      player_char_ids: [...new Set(gs.map((g) => g.player_char_id))],
      stage_ids: [...new Set(gs.map((g) => g.stage_id))],
      games: gs,
      wins,
      losses,
      result: setResultFromGames(gs),
      hasLras,
      sourceCode: gs[0].sourceCode,
    });
  }

  results.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return results;
});

// ── Derived: clean sets (excludes LRAS/disconnect-tainted sets) ───────────

export const cleanSets = derived(sets, ($sets) =>
  $sets.filter((s) => !s.hasLras && Math.max(s.wins, s.losses) >= 2)
);

// ── Derived: header stats ──────────────────────────────────────────────────

export const headerStats = derived([cleanSets, snapshots], ([$sets, $snaps]) => {
  const totalSets = $sets.length;
  const setWins = $sets.filter((s) => s.result === "win").length;
  const setLosses = totalSets - setWins;
  const setWinPct = totalSets > 0 ? (setWins / totalSets) * 100 : 0;

  const latestSnap = $snaps.at(-1);
  const firstSnap = $snaps.at(0);
  const ratingDelta =
    latestSnap && firstSnap ? latestSnap.rating - firstSnap.rating : 0;

  // Streak
  let streak = 0;
  let bestStreak = 0;
  let cur = 0;
  for (const s of [...$sets].reverse()) {
    if (streak === 0) streak = s.result === "win" ? 1 : -1;
    else if (s.result === "win" && streak > 0) streak++;
    else if (s.result === "loss" && streak < 0) streak--;
    else break;
  }
  for (const s of $sets) {
    if (s.result === "win") {
      cur++;
      bestStreak = Math.max(bestStreak, cur);
    } else {
      cur = 0;
    }
  }

  return {
    rating: latestSnap?.rating ?? 0,
    ratingDelta,
    setWinPct,
    setWins,
    setLosses,
    globalRank: latestSnap?.global_rank ?? 0,
    streak,
    bestStreak,
  };
});

// ── Derived: sessions (2-hour gap = new session) ──────────────────────────

export interface Session {
  sets: SetResult[];
  start: string;
  end: string;
  durationMin: number;
  setWins: number;
  setLosses: number;
}

export const sessions = derived(cleanSets, ($sets): Session[] => {
  if ($sets.length === 0) return [];
  const GAP_MS = 1 * 60 * 60 * 1000;
  const result: Session[] = [];
  let current: SetResult[] = [$sets[0]];

  for (let i = 1; i < $sets.length; i++) {
    const prev = new Date(current.at(-1)!.timestamp).getTime();
    const next = new Date($sets[i].timestamp).getTime();
    if (next - prev > GAP_MS) {
      result.push(buildSession(current));
      current = [];
    }
    current.push($sets[i]);
  }
  result.push(buildSession(current));
  return result;
});

function buildSession(sets: SetResult[]): Session {
  const start = sets[0].timestamp;
  const end = sets.at(-1)!.timestamp;
  const durationMin = Math.round(
    (new Date(end).getTime() - new Date(start).getTime()) / 60000
  );
  return {
    sets,
    start,
    end,
    durationMin,
    setWins: sets.filter((s) => s.result === "win").length,
    setLosses: sets.filter((s) => s.result === "loss").length,
  };
}

// ── Net Rating change over a past session ──────────────────────────────────

export interface SessionRating {
  delta: number;
  from: number;
  to: number;
}

// The watcher fetches a fresh rating ~10s after a set completes (with a 30s retry), and a
// session's `end` is its last set's *first* game, so the closing snapshot lands a few minutes
// after `end`. This window is generous enough for that but far short of the 1-hour gap that
// separates two sessions, so it can never reach into the next one.
const SESSION_SNAPSHOT_GRACE_MS = 15 * 60 * 1000;

// Net Rating gained or lost across a completed session, or null when it can't be established
// exactly.
//
// Snapshots are sparse: they only started being recorded partway through this app's life, and
// most historical sessions predate them entirely (on a real 137-session database only 19 had
// any snapshot coverage at all). So "no data" is the normal case, not an error, and the caller
// simply shows nothing.
//
// The delta is the rating from the last snapshot before the session's first set to the last
// snapshot after its final set. That bracket is only trustworthy if nothing ELSE happened
// inside it — a baseline left over from days ago would silently absorb another session's
// results. Slippi's snapshots carry season W/L, so we can verify: the number of sets the two
// snapshots are apart must equal the number of sets in this session. When it doesn't, the
// bracket is measuring something other than exactly this session and we return null rather
// than show a number that looks authoritative and isn't. On the same real database that check
// held for 16 of the 19 sessions with coverage; the 3 it rejected were each off by a set.
export function sessionRatingDelta(
  session: Session,
  snaps: SnapshotRow[]
): SessionRating | null {
  if (session.sets.length === 0 || snaps.length === 0) return null;

  const startMs = new Date(session.start).getTime();
  const endMs = new Date(session.end).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;

  const ordered = [...snaps].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  let before: SnapshotRow | null = null;
  let after: SnapshotRow | null = null;
  for (const s of ordered) {
    const t = new Date(s.timestamp).getTime();
    if (!Number.isFinite(t)) continue;
    if (t <= startMs) before = s;
    if (t <= endMs + SESSION_SNAPSHOT_GRACE_MS) after = s;
  }
  if (!before || !after) return null;
  if (new Date(after.timestamp).getTime() <= new Date(before.timestamp).getTime()) return null;

  // Season W/L are set counts, so this is how many ranked sets Slippi saw between the two.
  const setsBetween = after.wins + after.losses - (before.wins + before.losses);
  if (setsBetween !== session.sets.length) return null;

  return { delta: after.rating - before.rating, from: before.rating, to: after.rating };
}

// ── Derived: live session set record (today's W/L) ─────────────────────────
// Set W/L for the current watcher session, derived straight from liveGameStats so
// it always reflects the games tracked this run. Shared by the Live Session tab and
// the stats overlay. "Complete set" = a side reached 2 (best-of-3, first-to-2).

// Ranked only — a "set" is a ranked concept. Unranked/direct games share one match_id for the
// whole connection (up to 50+ games), so counting them here would read them as one giant
// "set" and wreck the tally. Their record is tracked in games by liveUnrankedRecord instead.
export const liveSetRecord = derived(liveGameStats, ($stats) => {
  const byMatch = new Map<string, LiveGameStats[]>();
  for (const g of $stats) {
    if (g.match_type !== "ranked") continue;
    const arr = byMatch.get(g.match_id) ?? [];
    arr.push(g);
    byMatch.set(g.match_id, arr);
  }
  let wins = 0, losses = 0;
  for (const [, gs] of byMatch) {
    const w = gs.filter((g) => g.result === "win" || g.result === "lras_win").length;
    const l = gs.length - w;
    if (Math.max(w, l) < 2) continue; // set not complete yet
    if (w >= 2) wins++; else losses++;
  }
  return { wins, losses, total: wins + losses };
});

// Unranked + direct record for this watcher session, counted in games (the only honest unit —
// these modes have no sets). Kept separate from liveSetRecord so the two are never summed.
export const liveUnrankedRecord = derived(liveGameStats, ($stats) => {
  // Quit-outs follow gameOutcome: outside ranked, one in the first 30 s is no result; after that
  // it counts against whoever quit.
  const t = tallyOutcomes($stats.filter((g) => g.match_type !== "ranked"));
  return { wins: t.wins, losses: t.losses, total: t.total, noResult: t.noResult };
});

// ── Derived: stream-overlay live-stats payload ─────────────────────────────
// Everything the always-on "Live Ranked Stats" OBS panel renders. Recomputed when
// any underlying store changes; the app-level subscription writes it to the overlay
// state file (diff-guarded). See src/lib/stats-overlay.ts.

export interface StatsOverlayOpponent {
  code: string;
  mode: LiveMode;              // drives the scoreboard label: a set score only exists in ranked
  char: string;                // live in-game char name (text fallback when no icons resolve)
  charIds: number[];           // external char ids to icon-ify: profile mains, else the live char
  tier: string | null;         // rank tier name, also selects the medal
  tierColor: string | null;    // rank tier color
  rating: number | null;
  tag: string | null;          // opponent's Slippi display name, null while loading
  seasonWins: number | null;   // opponent's current-season ranked record, null while loading
  seasonLosses: number | null;
  gamesWon: number;            // ranked: set score. unranked/direct: running games this connection
  gamesLost: number;
}

export interface StatsOverlayPayload {
  tag: string;
  rankName: string;            // getRankTier().name — also selects the medal
  rankColor: string;
  rating: number | null;       // current MMR
  globalRank: number | null;   // null when unplaced
  region: string;              // continent code, e.g. "NA"
  seasonWins: number | null;
  seasonLosses: number | null;
  sessionStartRating: number | null;
  sessionDelta: number | null; // current rating − session start
  sessionWins: number;         // today's set record
  sessionLosses: number;
  opponent: StatsOverlayOpponent | null; // present only during an active set
  lastSet: OverlaySetResult | null;      // most recent completed set (post-set bridge)
  layout: "stacked" | "sidebyside";
  show: OverlayVisibility;               // per-element visibility toggles
  /** Port of the local input-push stream, or 0 when it isn't running.
   *
   *  ⚠ The port travels in the state FILE on purpose. The overlay page has to be able to find
   *  the socket, and the file is the one channel it is guaranteed to have — so the socket stays
   *  a detail of one panel rather than something the page needs before it can start. */
  inputPort: number;
  inputSkin: InputSkin;
  inputScale: number;
  /** The user's own controller port (0-based) for the input viewer, or null when unknown.
   *  See `livePlayerPort`. */
  playerPort: number | null;
}

// Slippi `continent` enum → short region code for the overlay (e.g. NORTH_AMERICA → NA).
// Unknown values fall back to the raw value with underscores replaced by spaces.
const REGION_LABELS: Record<string, string> = {
  NORTH_AMERICA: "NA", SOUTH_AMERICA: "SA", EUROPE: "EU", ASIA: "AS", OCEANIA: "OCE", AFRICA: "AF",
};
function regionLabel(continent: string | null | undefined): string {
  if (!continent) return "";
  return REGION_LABELS[continent] ?? continent.replace(/_/g, " ");
}

export const statsOverlayPayload = derived(
  [displayName, connectCode, snapshots, liveSessionStartRating, liveSetRecord, activeSet, lastOverlaySet, statsOverlayLayout, statsOverlayVisibility, dolphinInputPort, inputSkin, inputScaleId, overlayPlayerPort],
  ([$tag, $code, $snaps, $startRating, $record, $active, $lastSet, $layout, $show, $inputPort, $inputSkin, $inputScaleId, $playerPort]): StatsOverlayPayload => {
    const snap = $snaps.at(-1);
    const rating = snap?.rating ?? null;
    const tier = rating !== null
      ? getRankTier(rating, (snap?.global_rank ?? 0) > 0, (snap?.wins ?? 0) + (snap?.losses ?? 0))
      : { name: "Unranked", color: "#9aa0a6" };
    const sessionDelta =
      rating !== null && $startRating !== null ? rating - $startRating : null;

    // Prefer the opponent's profile mains (don't lag a mid-set char swap); fall back to the
    // live in-game char (converted to an external id) until the profile lands or if it's empty.
    const liveExternal = internalToExternal($active?.opponent_char_id ?? -1);
    const charIds = ($active?.opponent_chars && $active.opponent_chars.length > 0)
      ? $active.opponent_chars
      : (liveExternal != null ? [liveExternal] : []);

    const opponent: StatsOverlayOpponent | null = $active
      ? {
          code: $active.opponent_code,
          mode: $active.mode,
          char: CHARACTERS[$active.opponent_char_id] ?? "Unknown",
          charIds,
          tier: $active.opponent_tier,
          tierColor: $active.opponent_tier_color,
          rating: $active.opponent_rating,
          tag: $active.opponent_tag,
          seasonWins: $active.opponent_season_wins,
          seasonLosses: $active.opponent_season_losses,
          gamesWon: $active.games_won,
          gamesLost: $active.games_lost,
        }
      : null;

    return {
      tag: $tag || $code || "",
      rankName: tier.name,
      rankColor: tier.color,
      rating,
      globalRank: snap?.global_rank ? snap.global_rank : null,
      region: regionLabel(snap?.continent),
      seasonWins: snap?.wins ?? null,
      seasonLosses: snap?.losses ?? null,
      sessionStartRating: $startRating,
      sessionDelta,
      sessionWins: $record.wins,
      sessionLosses: $record.losses,
      opponent,
      lastSet: $lastSet,
      layout: $layout,
      show: $show,
      inputPort: $inputPort,
      inputSkin: $inputSkin,
      inputScale: inputScaleRem($inputScaleId),
      playerPort: $playerPort,
    };
  }
);
