import { readFile, readDir } from "@tauri-apps/plugin-fs";
import { parseSlpBytes, parseSlpBytesMultiCode, type ParsedGameRow } from "./slp_parser";
import { getScannedFilenames, markFilesScanned, insertGame, type GameRow } from "./db";
import type Database from "@tauri-apps/plugin-sql";

// ── Lookup tables ──────────────────────────────────────────────────────────
// .slp metadata uses Melee's INTERNAL character IDs (CSS selection order).
// These differ from slippi-js's external enum — verified empirically via v1 Python.
// Key difference: Falco=22, Young Link=20 (internal) vs Falco=20 (external).

export const CHARACTERS: Record<number, string> = {
  0:  "Mario",             1:  "Fox",        2:  "Captain Falcon", 3:  "Donkey Kong",
  4:  "Kirby",             5:  "Bowser",     6:  "Link",           7:  "Sheik",
  8:  "Ness",              9:  "Peach",      10: "Ice Climbers",   12: "Pikachu",
  13: "Samus",             14: "Yoshi",      15: "Jigglypuff",     16: "Mewtwo",
  17: "Luigi",             18: "Marth",      19: "Zelda",          20: "Young Link",
  21: "Dr. Mario",         22: "Falco",      23: "Pichu",          24: "Mr. Game & Watch",
  25: "Ganondorf",         26: "Roy",
};

// Stage IDs from the Game Start event (0x36), matching v1 empirical values.
// External stage IDs, matching @slippi/slippi-js's `Stage` enum (pinned by a test in
// parser.test.ts so the two can't drift).
//
// Only the six tournament-legal stages (2, 3, 8, 28, 31, 32) were previously correct here —
// every other entry was shifted onto the wrong name. It went unnoticed for as long as it did
// because ranked and unranked only ever produce those six; direct connect lets players pick
// anything, so once direct replays started being ingested (v1.8.12/v1.8.13) the wrong names
// became reachable.
export const STAGES: Record<number, string> = {
  2:  "Fountain of Dreams", 3:  "Pokémon Stadium",    4:  "Peach's Castle",
  5:  "Kongo Jungle",       6:  "Brinstar",           7:  "Corneria",
  8:  "Yoshi's Story",      9:  "Onett",              10: "Mute City",
  11: "Rainbow Cruise",     12: "Jungle Japes",       13: "Great Bay",
  14: "Hyrule Temple",      15: "Brinstar Depths",    16: "Yoshi's Island",
  17: "Green Greens",       18: "Fourside",           19: "Mushroom Kingdom",
  20: "Mushroom Kingdom II", 22: "Venom",             23: "Poké Floats",
  24: "Big Blue",           25: "Icicle Mountain",    26: "Icetop",
  27: "Flat Zone",          28: "Dream Land N64",     29: "Yoshi's Island N64",
  30: "Kongo Jungle N64",   31: "Battlefield",        32: "Final Destination",
};

// The six tournament-legal stages — the only ones Slippi's ranked queue ever picks, and the
// only ones the grading benchmarks were built from.
//
// Direct connect lets players choose anything, and Slippi's April Fools events have put
// non-legal stages in front of everyone. Those games are real, but their stats aren't
// comparable: Big Blue or Hyrule Temple wreck damage-per-opening, stage control, kill percent
// and openings-per-kill in ways that say nothing about how you play. They're kept in the
// database (nothing is discarded at parse time) and excluded from aggregate statistics and
// from grading.
export const LEGAL_STAGES = new Set([
  2,  // Fountain of Dreams
  3,  // Pokémon Stadium
  8,  // Yoshi's Story
  28, // Dream Land N64
  31, // Battlefield
  32, // Final Destination
]);

export function isLegalStage(stageId: number): boolean {
  return LEGAL_STAGES.has(stageId);
}

// ── Rank tiers ─────────────────────────────────────────────────────────────

// Rating thresholds match Slippi Launcher's calculate_rank.ts (the source of truth for
// slippi.gg ranks). Grandmaster is NOT a rating threshold — it's Master 1+ AND holding a
// global leaderboard placement (see getRankTier) — so it is not in this list.
const RANK_TIERS = [
  { name: "Master III",  min: 2350,    color: "#b44fff" },
  { name: "Master II",   min: 2275,    color: "#b44fff" },
  { name: "Master I",    min: 2191.75, color: "#b44fff" },
  { name: "Diamond III", min: 2136.28, color: "#a78bfa" },
  { name: "Diamond II",  min: 2073.67, color: "#a78bfa" },
  { name: "Diamond I",   min: 2003.92, color: "#a78bfa" },
  { name: "Platinum III",min: 1927.03, color: "#22d3ee" },
  { name: "Platinum II", min: 1843.00, color: "#22d3ee" },
  { name: "Platinum I",  min: 1751.83, color: "#22d3ee" },
  { name: "Gold III",    min: 1653.52, color: "#fbbf24" },
  { name: "Gold II",     min: 1548.07, color: "#fbbf24" },
  { name: "Gold I",      min: 1435.48, color: "#fbbf24" },
  { name: "Silver III",  min: 1315.75, color: "#94a3b8" },
  { name: "Silver II",   min: 1188.88, color: "#94a3b8" },
  { name: "Silver I",    min: 1054.87, color: "#94a3b8" },
  { name: "Bronze III",  min: 913.72,  color: "#cd7f32" },
  { name: "Bronze II",   min: 765.43,  color: "#cd7f32" },
  { name: "Bronze I",    min: 0,       color: "#cd7f32" },
] as const;

const MASTER_1_MIN = 2191.75;

// Sets a player must complete in a season before Slippi gives them a rank. Until then they're
// Unranked no matter what their rating says.
//
// ⚠ The Slippi API does NOT expose a rank or a "placed" flag — slippi.gg derives the tier
// client-side just like we do (GraphQL introspection is disabled and there is no `rank`,
// `isPlaced` or `placementsRequired` field on NetplayProfile), so this threshold is our own
// reimplementation of Slippi's documented 5-placement-set requirement rather than something
// read back from them. If it ever needs adjusting, this constant is the only place to change.
export const PLACEMENT_SETS_REQUIRED = 5;

// Grandmaster = Master 1+ rating AND a global leaderboard placement, exactly as Slippi
// determines it (a Master-range rating without a placement stays Master 1/2/3). Pass
// `hasPlacement` (the player holds a daily global placement) to enable it.
//
// `setsPlayed` is that player's season W+L (equivalently the API's `ratingUpdateCount` — the two
// were confirmed identical on a real profile: 77+16 == 93). Pass it wherever it's known so an
// unplaced player isn't labelled with whatever tier their placeholder rating happens to land in:
// Slippi starts everyone at **1100**, which sits inside Silver I, so a player who has never
// queued this season used to be displayed as a genuine Silver I. Verified against 18 real
// zero-set profiles, every one of them sitting at exactly 1100.
//
// Leave it null when the count isn't available (e.g. a stored snapshot from before this
// mattered) — the rule is then skipped rather than guessed at.
export function getRankTier(
  rating: number,
  hasPlacement = false,
  setsPlayed: number | null = null
): { name: string; color: string } {
  if (setsPlayed !== null && setsPlayed < PLACEMENT_SETS_REQUIRED) {
    return { name: "Unranked", color: "#9aa0a6" };
  }
  if (hasPlacement && rating >= MASTER_1_MIN) return { name: "Grandmaster", color: "#ff4444" };
  return RANK_TIERS.find((t) => rating >= t.min) ?? { name: "Unranked", color: "#9aa0a6" };
}

// ── Types ──────────────────────────────────────────────────────────────────

export interface ParsedGame {
  filename: string;
  filepath: string;
  timestamp: string;
  match_type: string;
  player_port: number;
  player_char_id: number;
  opponent_code: string;
  opponent_char_id: number;
  stage_id: number;
  result: string; // "win" | "loss" | "lras_win" | "lras_loss"
  duration_frames: number;
  match_id: string;
}

export interface ScanProgress {
  scanned: number;
  total: number;
  alreadyProcessed: number;
}

// ── Main scan ──────────────────────────────────────────────────────────────

export interface ScanResult {
  filesScanned: number;
  gamesInserted: number;
  totalSlpFound: number;
  debugPath: string;
  firstError: string | null;
}

// Bump whenever the parser starts accepting a match type it previously discarded. Files that
// parsed to nothing were still marked scanned, so they need a one-time re-scan to be picked
// up (see pruneUnproductiveScannedFiles in db.ts and the backfill in App.svelte).
//   1 — ranked + unranked
//   2 — v1.8.12: direct-connect added
export const PARSER_CAPABILITY_VERSION = 2;

// Generation of the parser's STAT MATH, for stored per-game stats (`game_stats.stats_version`).
// Bump this ONLY when a change alters the stat NUMBERS a replay produces — then every stored row
// is wrong and has to be re-read (~75 min, ~50 GB for a 15k corpus).
//
// This is deliberately separate from GRADING_LOGIC_VERSION / BENCHMARKS_VERSION, which describe
// how stats are SCORED. A benchmark rebuild or a weight tweak re-scores stored rows in ~0.1s
// without touching a replay; conflating the two is what made every grading release a full
// re-parse. See docs/plans/per-game-grade-persistence.md.
//
// ⚠ Getting this wrong is SILENT — stale stats score cleanly and look right. When in doubt,
// bump it: the cost is time, the cost of not bumping it is wrong grades nobody can see are
// wrong. `scripts/test_parity.py` is the existing guard on parser stat changes; keep it green.
//   1 — GRADING_LOGIC_VERSION 8 era: parser-parity fixes (pre-GO frame sentinel,
//       respawn-defense window, Nana final death)
//   2 — GRADING_LOGIC_VERSION 9: edgeguard/recovery trips (no 8 s timeout, <=5-frame trips
//       excluded)
export const PARSER_STATS_VERSION = 2;

let _scanCancelled = false;
export function cancelScan() { _scanCancelled = true; }

export async function scanDirectory(
  dirPaths: string | string[],
  codes: string[],
  dbsByCode: Record<string, Database>,
  onProgress?: (p: ScanProgress) => void
): Promise<ScanResult> {
  _scanCancelled = false;

  const dirs = Array.isArray(dirPaths) ? dirPaths : [dirPaths];
  const fileArrays = await Promise.all(dirs.map((d) => collectSlpFiles(d)));
  const seen = new Set<string>();
  const slpFiles: FileEntry[] = [];
  for (const arr of fileArrays) {
    for (const f of arr) {
      if (!seen.has(f.path)) { seen.add(f.path); slpFiles.push(f); }
    }
  }

  // Load already-scanned sets per code, then find files needing work for any code.
  // Check both full path (new records) and basename (legacy records pre-multi-folder).
  const alreadyByCode: Record<string, Set<string>> = {};
  for (const c of codes) alreadyByCode[c] = await getScannedFilenames(c);
  const isScanned = (f: FileEntry, c: string) => alreadyByCode[c].has(f.path) || alreadyByCode[c].has(f.name);
  const toProcess = slpFiles.filter((f) => codes.some((c) => !isScanned(f, c)));
  const alreadyCount = slpFiles.length - toProcess.length;

  let scanned = 0;
  let gamesInserted = 0;
  const newlyScannedByCode: Record<string, string[]> = {};
  for (const c of codes) newlyScannedByCode[c] = [];
  const debugPath = dirs.join(", ");
  let firstError: string | null = null;

  // Process in batches — keep concurrency low to avoid flooding the Rust IPC
  // layer with simultaneous readFile calls (causes heap corruption at 50+).
  // DB writes are serialized after each batch so tauri-plugin-sql isn't hit
  // concurrently from multiple tasks.
  const CONCURRENCY = 8;

  for (let i = 0; i < toProcess.length; i += CONCURRENCY) {
    if (_scanCancelled) break;
    const batch = toProcess.slice(i, i + CONCURRENCY);

    // Parse files concurrently (bounded by CONCURRENCY), trying only codes
    // that haven't seen each file yet.
    const results = await Promise.all(
      batch.map(async (entry) => {
        const pendingCodes = codes.filter((c) => !isScanned(entry, c));
        try {
          const parsed = await parseSlpFileMulti(entry.path, pendingCodes);
          return { name: entry.name, path: entry.path, pendingCodes, parsed, error: null };
        } catch (e: any) {
          return { name: entry.name, path: entry.path, pendingCodes, parsed: [] as { code: string; game: ParsedGameRow }[], error: String(e?.message ?? e) };
        }
      })
    );

    // Write to DB serially — tauri-plugin-sql doesn't support concurrent writes
    for (const r of results) {
      if (r.error) {
        if (!firstError) firstError = r.error;
        // do NOT mark as scanned so they can be retried
        continue;
      }
      for (const { code, game } of r.parsed) {
        await insertGame(dbsByCode[code], game);
        gamesInserted++;
      }
      for (const code of r.pendingCodes) {
        newlyScannedByCode[code].push(r.path);
        alreadyByCode[code].add(r.path);
      }
    }

    scanned += batch.length;
    onProgress?.({ scanned, total: toProcess.length, alreadyProcessed: alreadyCount });
  }

  for (const code of codes) {
    await markFilesScanned(newlyScannedByCode[code], code);
  }

  const totalNewFiles = new Set(Object.values(newlyScannedByCode).flat()).size;
  return { filesScanned: totalNewFiles, gamesInserted, totalSlpFound: slpFiles.length, debugPath, firstError };
}

// ── File collection ────────────────────────────────────────────────────────

interface FileEntry {
  name: string;
  path: string;
}

async function walkDir(dirPath: string, results: FileEntry[], isRoot = false): Promise<void> {
  try {
    const entries = await readDir(dirPath);
    for (const entry of entries) {
      if (entry.isDirectory) {
        await walkDir(`${dirPath}/${entry.name}`, results);
      } else if (entry.name?.endsWith(".slp")) {
        results.push({ name: entry.name, path: `${dirPath}/${entry.name}` });
      }
    }
  } catch (e) {
    if (isRoot) throw e; // surface errors on the root dir so the caller can report them
    // Skip unreadable subdirectories silently
  }
}

export async function collectSlpFiles(dirPath: string): Promise<FileEntry[]> {
  const results: FileEntry[] = [];
  await walkDir(dirPath, results, true);
  return results;
}

// ── Single file parse ──────────────────────────────────────────────────────

export async function parseSlpFile(
  filepath: string,
  connectCode: string
): Promise<ParsedGameRow[]> {
  const bytes = await readFile(filepath);
  return parseSlpBytes(bytes, filepath, connectCode);
}

export async function parseSlpFileMulti(
  filepath: string,
  codes: string[]
): Promise<{ code: string; game: ParsedGameRow }[]> {
  const bytes = await readFile(filepath);
  return parseSlpBytesMultiCode(bytes, filepath, codes);
}

export type { ParsedGameRow };
