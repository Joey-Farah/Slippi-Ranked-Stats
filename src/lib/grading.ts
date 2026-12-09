/**
 * grading.ts — Set Grading System logic.
 *
 * Grades a completed set across three scored categories:
 *   Neutral   40% — neutral_win_ratio, opening_conversion_rate, stage_control_ratio,
 *                    lead_maintenance_rate, comeback_rate
 *   Punish    40% — damage_per_opening, openings_per_kill, avg_kill_percent*,
 *                    edgeguard_success_rate, tech_chase_rate
 *   Defense   20% — avg_death_percent*, recovery_success_rate, avg_stock_duration,
 *                    respawn_defense_rate
 *
 * Execution stats (l_cancel_ratio, inputs_per_minute, wavedash_miss_rate) are
 * parsed and stored but excluded from scoring and not displayed as a category:
 *   - l_cancel_ratio: HF dataset benchmark is degenerate (p50–p90 all 0.0)
 *   - inputs_per_minute: not a reliable skill indicator; low variance at top level
 *   - wavedash_miss_rate: kept as context; too situational to weight fairly
 *
 * counter_hit_rate and defensive_option_rate are also display-only — confounded
 * by opponent quality, not reliable measures of individual skill.
 *
 * * avg_kill_percent and avg_death_percent are only scored when a character-
 *   specific or matchup-specific baseline is available. The _overall bucket
 *   has identical values for both by construction (symmetric pooling), so
 *   scoring them against _overall would produce misleading results.
 *
 * Benchmark lookup priority:
 *   1. by_matchup[playerChar][oppChar]  — matchup-specific (most precise)
 *   2. by_player_char[playerChar]       — character only
 *   3. by_player_char["_overall"]       — cross-character fallback
 *
 * Each stat is scored 0–100 via percentile interpolation. Category score =
 * equal-weight average of its non-null scored stats. Overall score =
 * weighted average of three category scores, plus a +5 win bonus (capped at 100).
 */

import type { LiveGameStats } from "./store";
import { BENCHMARKS, BENCHMARKS_VERSION, type StatThresholds } from "./grade-benchmarks";
import { gameOutcome } from "./outcome";

// ── Types ──────────────────────────────────────────────────────────────────

export type GradeLetter = "S" | "A" | "B" | "C" | "D" | "F";
export type CategoryKey  = "neutral" | "punish" | "defense";

export interface StatGrade {
  value:     number | null;
  score:     number | null;   // 0–100 performance score
  grade:     GradeLetter | null;
  label:     string;
  formatted: string;
}

export interface CategoryGrade {
  label:  string;
  letter: GradeLetter | null;
  score:  number | null;
}

export interface SetGrade {
  letter:     GradeLetter;
  score:      number;           // 0–100 weighted composite
  categories: Record<CategoryKey, CategoryGrade>;
  breakdown: {
    neutral_win_ratio:       StatGrade;
    opening_conversion_rate: StatGrade;
    stage_control_ratio:     StatGrade;
    lead_maintenance_rate:   StatGrade;
    openings_per_kill:       StatGrade;
    damage_per_opening:      StatGrade;
    avg_kill_percent:        StatGrade;
    edgeguard_success_rate:  StatGrade;
    tech_chase_rate:         StatGrade;
    avg_death_percent:       StatGrade;
    recovery_success_rate:   StatGrade;
    avg_stock_duration:      StatGrade;
    respawn_defense_rate:    StatGrade;
    comeback_rate:           StatGrade;
    l_cancel_ratio:          StatGrade;
    inputs_per_minute:       StatGrade;
    wavedash_miss_rate:      StatGrade;
  };
  playerChar:     string;
  opponentChar:   string;
  baselineSource: "matchup" | "character" | "overall";
  setResult:      "win" | "loss";
  wins:           number;
  losses:         number;
  winBonus:       number;          // +5 for a set win, else 0
  setModifier:    number;          // +4 / +2 / −4 / 0 — see SET_* constants
  setModifierLabel: string | null; // "Set comeback" / "Closeout" / "Blown lead" / null
}

// ── Stat configuration ─────────────────────────────────────────────────────

/** Stats where LOWER raw value = BETTER performance. */
const INVERTED_STATS = new Set([
  "openings_per_kill",
  "avg_kill_percent",
  "wavedash_miss_rate",
]);

/** Stats scored on an absolute 0–1 → 0–100 curve, NOT by benchmark percentile.
 *  The parser emits these as a continuous per-game degree (see ADR 0001); we map
 *  degree → score directly with no benchmark lookup. */
const ABSOLUTE_STATS = new Set<keyof SetGrade["breakdown"]>([
  "comeback_rate",
  "lead_maintenance_rate",
]);

/** Scored stats that are a rate bounded on [0,1], so 1.0 (100%) is a flawless,
 *  achievable ceiling. percentileScore uses this to let a perfect rate reach a
 *  perfect score even when the benchmark's p95 is saturated at 1.0 (e.g.
 *  recovery, where a flawless game otherwise capped at 95). Excludes the
 *  absolute comeback/lead stats, the display-only execution stats, and the
 *  unbounded stats (kill%/death%, damage, openings-per-kill, stock duration). */
const BOUNDED_RATE_STATS = new Set<keyof SetGrade["breakdown"]>([
  "neutral_win_ratio",
  "opening_conversion_rate",
  "stage_control_ratio",
  "edgeguard_success_rate",
  "tech_chase_rate",
  "recovery_success_rate",
  "respawn_defense_rate",
]);

/** Stats shown in the breakdown display but not included in any category score. */
export const DISPLAY_ONLY_STATS = new Set<keyof SetGrade["breakdown"]>([
  "l_cancel_ratio",
  "inputs_per_minute",
  "wavedash_miss_rate",
]);

/** Per-stat scoring weights within a category. Unlisted stats default to 1.0. */
export const STAT_WEIGHTS: Partial<Record<keyof SetGrade["breakdown"], number>> = {
  // Neutral (sum = 1.00)
  neutral_win_ratio:       0.30,
  opening_conversion_rate: 0.30,
  stage_control_ratio:     0.15,
  lead_maintenance_rate:   0.15,
  comeback_rate:           0.10,
  // Punish (sum = 1.00) — the 0.05 freed by cutting hit_advantage_rate was given
  // to openings_per_kill (hit advantage overlapped opening_conversion_rate; see
  // docs/dev_notes.md).
  damage_per_opening:      0.30,
  openings_per_kill:       0.35,
  edgeguard_success_rate:  0.15,
  avg_kill_percent:        0.15,
  tech_chase_rate:         0.05,
  // Defense (sum = 1.00)
  recovery_success_rate:   0.35,
  avg_death_percent:       0.30,
  avg_stock_duration:      0.20,
  respawn_defense_rate:    0.15,
};

/** Overall score weights per category. */
export const CATEGORY_WEIGHTS: Record<CategoryKey, number> = {
  neutral: 0.40,
  punish:  0.40,
  defense: 0.20,
};

/** Set-level comeback / lead modifier, applied to the composite on top of the
 *  +5 win bonus. Determined by (Game 1 result × set result):
 *    lost G1 → won set   = set comeback  (+)
 *    won  G1 → won set   = closeout      (+)
 *    won  G1 → lost set  = blown lead    (−, the mirror of the comeback bonus)
 *    else                = 0
 *  Sized as a difficulty premium on the win, not a re-payment for winning. */
const SET_COMEBACK_BONUS     =  4;
const SET_CLOSEOUT_BONUS     =  2;
const SET_BLOWN_LEAD_PENALTY = -4;

/** Bumped whenever scoring LOGIC changes (independent of the benchmark data
 *  version). Folded into GRADE_VERSION so a logic-only change — which doesn't
 *  move BENCHMARKS_VERSION — still forces a regrade. Bump on any change to
 *  weights, curves, bonuses, or stat math. */
export const GRADING_LOGIC_VERSION = "9"; // 9: edgeguard/recovery — no 8 s timeout, trips of <=5 frames excluded (needs the matching benchmark rescan). 8: parser parity fixes — pre-GO frame sentinel (recovery etc.), respawn-defense window, Nana final death. 7: lead_maintenance_rate — nudge scales by lead GIVEN BACK, not peak lead

/** The version token stored with each grade and compared to detect stale grades.
 *  Combines the benchmark-data version with the scoring-logic version so EITHER
 *  changing flags existing grades stale. Replaces bare BENCHMARKS_VERSION at the
 *  persistence/stale-check sites. */
export const GRADE_VERSION = `${BENCHMARKS_VERSION}+L${GRADING_LOGIC_VERSION}`;

/** Category definitions — stats listed in display order within each category.
 *  Exported so the display component can iterate the same mapping.
 *  Execution stats (l_cancel_ratio, inputs_per_minute, wavedash_miss_rate) are
 *  in DISPLAY_ONLY_STATS and are not a scored category. */
export const CATEGORY_DEFS: Record<CategoryKey, { label: string; stats: (keyof SetGrade["breakdown"])[] }> = {
  neutral: { label: "Neutral", stats: ["neutral_win_ratio", "opening_conversion_rate", "stage_control_ratio", "lead_maintenance_rate", "comeback_rate"] },
  punish:  { label: "Punish",  stats: ["openings_per_kill", "damage_per_opening", "avg_kill_percent", "edgeguard_success_rate", "tech_chase_rate"] },
  defense: { label: "Defense", stats: ["avg_death_percent", "recovery_success_rate", "avg_stock_duration", "respawn_defense_rate"] },
};

export const STAT_DESCRIPTIONS: Partial<Record<string, string>> = {
  neutral_win_ratio:       "Fraction of neutral exchanges you won. A neutral win is counted when you started a conversion while the opponent wasn't already converting on you.",
  opening_conversion_rate: "Of your conversions (landing the opponent in hitstun or a grab), how often you landed at least one follow-up hit before they regained control.",
  stage_control_ratio:     "How often your position was closer to center stage than your opponent's, measured only while both players were on stage.",
  lead_maintenance_rate:   "How much of your lead you held: never giving any of it back scores 100, however big the lead was. Otherwise it's scored on the lowest stock-margin you fell to after first going ahead — still ahead scores high, giving the lead back to even is middling, falling behind scores low — and handing back a bigger lead is penalized more. The score is reduced if you lost the game. Absolute scale, not benchmarked. Null if you never led in stocks.",
  comeback_rate:           "How much of a deficit you erased: scored on the highest stock-margin you climbed to after first falling behind — retaking the lead scores high, clawing back to even is middling, still trailing scores low. A deeper deficit overcome scores higher, and the score is reduced if you lost the game. Absolute scale, not benchmarked. Null if you were never behind in stocks.",
  damage_per_opening:      "Average damage dealt per conversion, where a conversion ends when the opponent regains control for 45+ consecutive frames.",
  openings_per_kill:       "Average number of conversions required to take a stock. Lower is better.",
  avg_kill_percent:        "Average percent at which you killed the opponent. Lower means you're finishing stocks earlier.",
  edgeguard_success_rate:  "Of the times your opponent went offstage (past the ledge or below it), how often they failed to make it back and lost the stock. Excludes hits that launched them straight to the blast zone (no edgeguard needed).",
  tech_chase_rate:         "Of the times your opponent entered a knockdown state, how often you dealt 3+ damage within 45 frames (0.75 seconds).",  avg_death_percent:       "Average percent at which you died. Higher means you're surviving to higher damage before losing a stock.",
  recovery_success_rate:   "Of the times you went offstage (past the ledge or below it), how often you made it back to the stage or ledge without losing the stock. Excludes hits that launched you straight to the blast zone.",
  avg_stock_duration:      "Average duration of each of your stocks in seconds.",
  respawn_defense_rate:    "After your opponent becomes actionable following a respawn, how often you avoided taking 5%+ damage in the next 2 seconds.",
  l_cancel_ratio:          "Fraction of aerial landings where you L-cancelled (pressed L/R within 7 frames before landing). Display only — benchmark data is insufficient.",
  inputs_per_minute:       "Number of new digital button presses per minute (rising edges on the 12 digital buttons). Display only.",
  wavedash_miss_rate:      "Fraction of attempted wavedashes (jump squat → airdodge near the ground) that didn't produce a wavedash landing. Lower is better.",
};

const STAT_LABELS: Record<string, string> = {
  neutral_win_ratio:       "Neutral Win Rate",
  opening_conversion_rate: "Opening Conv. %",
  stage_control_ratio:     "Stage Control %",
  lead_maintenance_rate:   "Lead Maintenance %",
  openings_per_kill:       "Openings / Kill",
  damage_per_opening:      "Damage / Opening",
  avg_kill_percent:        "Avg Kill %",
  edgeguard_success_rate:  "Edgeguard %",
  tech_chase_rate:         "Tech Chase %",  avg_death_percent:       "Avg Death %",
  recovery_success_rate:   "Recovery %",
  avg_stock_duration:      "Avg Stock Duration",
  respawn_defense_rate:    "Respawn Defense %",
  comeback_rate:           "Comeback Rate",
  l_cancel_ratio:          "L-Cancel %",
  inputs_per_minute:       "Inputs / Min",
  wavedash_miss_rate:      "Missed WD Rate",
};

// ── Grade letter colors (single source of truth; imported by every grade UI) ──

export const GRADE_COLORS: Record<GradeLetter, string> = {
  S: "#FF1493", // hot pink (rendered with a glow on the S grade card)
  A: "#00C853", // rich green
  B: "#00B0FF", // sky blue
  C: "#FFC400", // yellow
  D: "#FF7300", // orange
  F: "#FF1744", // red
};

export function gradeColor(letter: string | null | undefined): string {
  return letter && letter in GRADE_COLORS
    ? GRADE_COLORS[letter as GradeLetter]
    : "var(--muted)";
}

export interface FeaturedGrade {
  label:  string;        // category label (Neutral / Punish / Defense)
  letter: GradeLetter;   // the category's grade
  stat: { label: string; letter: GradeLetter } | null; // standout individual stat within it
}

/** The category — and the standout stat within it — to feature alongside a set's overall
 *  grade: the player's strongest (highest-scored) category & stat when they won the set,
 *  their weakest when they lost. Stat scores are normalized so higher is always better
 *  (inverted stats already accounted for), so the same min/max logic works for every stat.
 *  Returns null when no category scored; `stat` is null when no stat in the chosen category
 *  scored. Ties resolve to definition order (Neutral → Punish → Defense; stats per CATEGORY_DEFS). */
export function featuredCategory(grade: SetGrade, won: boolean): FeaturedGrade | null {
  const better = (a: number, b: number) => (won ? a > b : a < b);

  const cats = (Object.keys(grade.categories) as CategoryKey[])
    .map((key) => ({ key, ...grade.categories[key] }))
    .filter((c): c is { key: CategoryKey; label: string; letter: GradeLetter; score: number } =>
      c.score !== null && c.letter !== null);
  if (cats.length === 0) return null;
  const cat = cats.reduce((best, c) => (better(c.score, best.score) ? c : best));

  const bd = grade.breakdown ?? ({} as SetGrade["breakdown"]);
  const stats = CATEGORY_DEFS[cat.key].stats
    .map((k) => bd[k])
    .filter((s): s is StatGrade & { score: number; grade: GradeLetter } =>
      s != null && s.score !== null && s.grade !== null);
  const stat = stats.length
    ? (() => {
        const st = stats.reduce((best, s) => (better(s.score, best.score) ? s : best));
        return { label: st.label, letter: st.grade };
      })()
    : null;

  return { label: cat.label, letter: cat.letter, stat };
}

// ── Percentile scoring ─────────────────────────────────────────────────────

/**
 * Map a raw stat value to a 0–100 score against benchmark percentiles.
 *
 * `max` (optional) is the stat's natural ceiling — 1.0 for a rate (see
 * BOUNDED_RATE_STATS). When the benchmark is *saturated* (p95 already sits at
 * that ceiling, so a flawless value has no room to extrapolate above p95 and
 * would otherwise cap at 95), the top band is remapped so p90→ceiling spans
 * 90→100. A value at or beyond `max` always scores 100. Unbounded stats pass
 * `max = null` and use the original curve, where 100 is earned by performing
 * well above p95.
 */
function percentileScore(value: number, t: StatThresholds, inverted: boolean, max: number | null = null): number {
  let score: number;

  if (!inverted) {
    if (max !== null && value >= max) return 100;            // flawless rate ⇒ perfect score
    if (max !== null && t.p95 >= max - 1e-9 && value >= t.p90) {
      // Saturated ceiling: no room above p95, so stretch p90→ceiling onto 90→100
      // (a flawless value would otherwise be stuck at 95). Non-saturated stats
      // skip this and keep the original curve, so elite-but-not-perfect play on
      // stats like edgeguard (p95 ≪ 1.0) is unaffected.
      score = 90 + (value - t.p90) / Math.max(max - t.p90, 1e-9) * 10;
    }
    else if (value >= t.p95) score = 95 + Math.min((value - t.p95) / Math.max(t.p95 - t.p90, 0.001) * 5, 5);
    else if (value >= t.p90) score = 90 + (value - t.p90) / Math.max(t.p95 - t.p90, 0.001) * 5;
    else if (value >= t.p75) score = 75 + (value - t.p75) / Math.max(t.p90 - t.p75, 0.001) * 15;
    else if (value >= t.p50) score = 50 + (value - t.p50) / Math.max(t.p75 - t.p50, 0.001) * 25;
    else if (value >= t.p25) score = 25 + (value - t.p25) / Math.max(t.p50 - t.p25, 0.001) * 25;
    else                     score = Math.max(0, (value / Math.max(t.p25, 0.001)) * 25);
  } else {
    if      (value <= t.p5)  score = 95 + Math.min((t.p5  - value) / Math.max(t.p5,        0.001) * 5, 5);
    else if (value <= t.p10) score = 90 + (t.p10 - value) / Math.max(t.p10 - t.p5,  0.001) * 5;
    else if (value <= t.p25) score = 75 + (t.p25 - value) / Math.max(t.p25 - t.p10, 0.001) * 15;
    else if (value <= t.p50) score = 50 + (t.p50 - value) / Math.max(t.p50 - t.p25, 0.001) * 25;
    else if (value <= t.p75) score = 25 + (t.p75 - value) / Math.max(t.p75 - t.p50, 0.001) * 25;
    else                     score = Math.max(0, 25 * (1 - (value - t.p75) / Math.max(t.p75, 0.001)));
  }

  return Math.min(100, Math.max(0, score));
}

export function scoreToGrade(score: number): GradeLetter {
  if (score >= 75) return "S";
  if (score >= 63) return "A";
  if (score >= 52) return "B";
  if (score >= 40) return "C";
  if (score >= 28) return "D";
  return "F";
}

export function formatStatValue(key: string, value: number | null): string {
  if (value === null) return "—";
  // Comeback / lead are an absolute 0–1 degree, not a rate — show as a 0–100
  // score (no % sign, since it isn't a fraction of anything observable).
  if (key === "comeback_rate" || key === "lead_maintenance_rate") return (value * 100).toFixed(0);
  const PCT_STATS = new Set([
    "neutral_win_ratio", "l_cancel_ratio",
    "opening_conversion_rate", "stage_control_ratio",
    "edgeguard_success_rate", "tech_chase_rate",
    "recovery_success_rate", "respawn_defense_rate", "wavedash_miss_rate",
  ]);
  if (PCT_STATS.has(key))                return (value * 100).toFixed(0) + "%";
  if (key === "damage_per_opening")      return value.toFixed(1);
  if (key === "openings_per_kill")       return value.toFixed(2);
  if (key === "avg_kill_percent" || key === "avg_death_percent") return value.toFixed(0) + "%";
  if (key === "inputs_per_minute")       return Math.round(value).toString();
  if (key === "avg_stock_duration")      return Math.round(value / 60).toString() + "s";
  return value.toFixed(2);
}

// ── Average stats across set games ────────────────────────────────────────

function averageSetStats(games: LiveGameStats[]): Record<string, number | null> {
  const allKeys = Object.keys(STAT_LABELS);
  const accum: Record<string, number[]> = {};
  for (const key of allKeys) accum[key] = [];

  for (const g of games) {
    for (const key of allKeys) {
      const val = (g as unknown as Record<string, unknown>)[key] as number | null;
      if (val !== null && val !== undefined && isFinite(val)) accum[key].push(val);
    }
  }

  const result: Record<string, number | null> = {};
  for (const key of allKeys) {
    const vals = accum[key];
    result[key] = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  }
  return result;
}

// ── Main grading function ──────────────────────────────────────────────────

/**
 * Grade a completed set.
 *
 * @param games        All LiveGameStats entries for this set's match_id
 * @param playerChar   Player's character name (used for benchmark lookup)
 * @param opponentChar Opponent's character name (used for matchup benchmark lookup)
 * @param setResult    Whether the player won or lost the set
 * @param wins         Number of games won
 * @param losses       Number of games lost
 * @param wonGame1     Result of the set's first game (by timestamp), used for the
 *                     set-level comeback/closeout/blown-lead modifier. Pass null
 *                     when undeterminable (e.g. Game 1 had no parseable frames) —
 *                     the modifier is then 0.
 * @param forfeitWin   True when the set was won only because the opponent quit out
 *                     (LRAS). Suppresses the set-comeback bonus — losing game 1 and
 *                     then having the opponent forfeit is not a comeback you earned.
 */
/**
 * Grade a SINGLE game, for the per-game column on the Live Session tab.
 *
 * A game is the one unit that is well defined in every mode. Unranked and direct play has no
 * set: one `match_id` is the entire connection with that opponent, verified at up to 62 games,
 * so "what counts as a set in friendlies?" has no answer and is what stalled grading those modes
 * twice. Grading per game sidesteps it entirely — the stat math was never set-specific, it runs
 * on per-game parser output.
 *
 * **The win bonus (+5) applies in RANKED only** — Joey's call 2026-10-06. In ranked, winning is
 * the point and a grade that ignores the result looks broken. In unranked and direct it is not:
 * people quit out mid-game constantly, so "did you win this one" is a much weaker signal there,
 * and the games are for practice rather than a result.
 *
 * The comeback/closeout/blown-lead modifier stays off: it is defined across the games of a set
 * and has no meaning for one game (`wonGame1 = null` switches it off).
 */
export function gradeGame(
  game: LiveGameStats,
  playerChar: string,
  opponentChar: string,
): SetGrade {
  const won = gameOutcome(game.result, game.match_type, game.duration_frames) === "win";
  const ranked = game.match_type === "ranked";
  return gradeSet([game], playerChar, opponentChar, won ? "win" : "loss",
                  won ? 1 : 0, won ? 0 : 1, null, false, ranked);
}

export function gradeSet(
  games: LiveGameStats[],
  playerChar: string,
  opponentChar: string,
  setResult: "win" | "loss",
  wins: number,
  losses: number,
  wonGame1: boolean | null = null,
  forfeitWin: boolean = false,
  applyWinBonus: boolean = true,
): SetGrade {
  // ── Three-tier benchmark lookup ────────────────────────────────────────────
  // matchup (player × opp) → player char → _overall
  const matchupBenchmarks = BENCHMARKS.by_matchup?.[playerChar]?.[opponentChar];
  const charBenchmarks    = BENCHMARKS.by_player_char[playerChar];
  const overallBenchmarks = BENCHMARKS.by_player_char["_overall"];

  const benchmarks = matchupBenchmarks ?? charBenchmarks ?? overallBenchmarks;
  const baselineSource: "matchup" | "character" | "overall" =
    matchupBenchmarks ? "matchup" :
    charBenchmarks    ? "character" : "overall";

  // avg_kill% and avg_death% are heavily character-dependent. The _overall bucket
  // has identical values for both by construction (symmetric 1v1 pooling), making
  // scores misleading. Only score them when we have character-specific data.
  const SKIP_ON_OVERALL = new Set(
    baselineSource === "overall" ? ["avg_kill_percent", "avg_death_percent"] : []
  );

  const averaged = averageSetStats(games);

  // ── Score each stat ──────────────────────────────────────────────────────
  const breakdown = {} as SetGrade["breakdown"];

  for (const key of Object.keys(STAT_LABELS) as (keyof SetGrade["breakdown"])[]) {
    const value      = averaged[key] ?? null;
    const thresholds = (benchmarks as unknown as Record<string, StatThresholds>)[key];
    const inverted   = INVERTED_STATS.has(key);
    const skip       = SKIP_ON_OVERALL.has(key);

    let score: number | null = null;
    let grade: GradeLetter | null = null;

    if (ABSOLUTE_STATS.has(key)) {
      // Continuous degree (0–1) → 0–100 on an absolute curve. No benchmark
      // lookup — these deliberately don't percentile-score (ADR 0001).
      if (value !== null) {
        score = Math.max(0, Math.min(100, value * 100));
        grade = scoreToGrade(score);
      }
    } else if (!skip && value !== null && thresholds) {
      const statMax = BOUNDED_RATE_STATS.has(key) ? 1 : null;
      score = percentileScore(value, thresholds, inverted, statMax);
      grade = scoreToGrade(score);
    }

    breakdown[key] = {
      value,
      score,
      grade,
      label:     STAT_LABELS[key] ?? key,
      formatted: formatStatValue(key, value),
    };
  }

  // ── Score each category (weighted average of non-null, non-display-only stats) ────
  const categories = {} as SetGrade["categories"];

  for (const [catKey, def] of Object.entries(CATEGORY_DEFS) as [CategoryKey, typeof CATEGORY_DEFS[CategoryKey]][]) {
    const weighted = def.stats
      .filter((s) => !DISPLAY_ONLY_STATS.has(s))
      .flatMap((s) => {
        const sc = breakdown[s].score;
        if (sc === null) return [];
        return [{ score: sc, weight: STAT_WEIGHTS[s] ?? 1.0 }];
      });

    if (weighted.length === 0) {
      categories[catKey] = { label: def.label, letter: null, score: null };
    } else {
      const totalWeight = weighted.reduce((a, w) => a + w.weight, 0);
      const catScore = weighted.reduce((a, w) => a + w.score * w.weight, 0) / totalWeight;
      categories[catKey] = { label: def.label, letter: scoreToGrade(catScore), score: Math.round(catScore * 10) / 10 };
    }
  }

  // ── Overall score: category-weighted average across non-null categories + win bonus ────
  const scoredCats = (Object.entries(categories) as [CategoryKey, CategoryGrade][])
    .filter(([, c]) => c.score !== null);

  const totalCatWeight = scoredCats.reduce((a, [k]) => a + CATEGORY_WEIGHTS[k], 0);
  const rawScore = scoredCats.length > 0
    ? scoredCats.reduce((a, [k, c]) => a + c.score! * CATEGORY_WEIGHTS[k], 0) / totalCatWeight
    : 0;

  // +5 for a win — winning a set demonstrates adaptability and reads even when
  // raw metrics don't fully capture it.
  const winBonus = applyWinBonus && setResult === "win" ? 5 : 0;

  // Set-level comeback / closeout / blown-lead modifier, keyed on (Game 1 result
  // × set result). Layered on top of the win bonus as a difficulty premium, not a
  // second payment for winning. The blown-lead penalty is the mirror of comeback.
  const wonSet = setResult === "win";
  let setModifier = 0;
  let setModifierLabel: string | null = null;
  if (wonGame1 !== null) {
    // A forfeit win (opponent quit) after dropping game 1 isn't a real comeback — skip the bonus.
    if      (!wonGame1 && wonSet && !forfeitWin) { setModifier = SET_COMEBACK_BONUS;     setModifierLabel = "Set comeback"; }
    else if (wonGame1 && wonSet)   { setModifier = SET_CLOSEOUT_BONUS;     setModifierLabel = "Closeout"; }
    else if (wonGame1 && !wonSet)  { setModifier = SET_BLOWN_LEAD_PENALTY; setModifierLabel = "Blown lead"; }
  }

  const overallScore = Math.max(0, Math.min(100, rawScore + winBonus + setModifier));

  return {
    letter:     scoreToGrade(overallScore),
    score:      Math.round(overallScore * 10) / 10,
    categories,
    breakdown,
    playerChar,
    opponentChar,
    baselineSource,
    setResult,
    wins,
    losses,
    winBonus,
    setModifier,
    setModifierLabel,
  };
}
