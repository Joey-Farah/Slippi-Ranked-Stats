/**
 * Native binary .slp parser — no @slippi/slippi-js dependency.
 *
 * Ported directly from replay_parser.py. Reads the raw binary event stream
 * and UBJSON metadata block without any Buffer/Node.js polyfill dependencies.
 *
 * Key Slippi event command bytes (spec 3.x):
 *   0x35 = Event Payloads   0x36 = Game Start
 *   0x38 = Post-Frame       0x39 = Game End
 */

const dec = new TextDecoder("utf-8");

// ── UBJSON parser ──────────────────────────────────────────────────────────

function parseUbjson(data: Uint8Array, startPos: number): [unknown, number] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let pos = startPos;

  function readLength(): number {
    const m = String.fromCharCode(data[pos++]);
    if (m === "i") { const v = view.getInt8(pos);              pos += 1; return v; }
    if (m === "U") { return data[pos++]; }
    if (m === "I") { const v = view.getInt16(pos, false);      pos += 2; return v; }
    if (m === "l") { const v = view.getInt32(pos, false);      pos += 4; return v; }
    if (m === "L") { const v = Number(view.getBigInt64(pos, false)); pos += 8; return v; }
    throw new Error(`Unexpected UBJSON length marker: ${m}`);
  }

  function parse(): unknown {
    const m = String.fromCharCode(data[pos++]);
    if (m === "{") {
      const obj: Record<string, unknown> = {};
      while (String.fromCharCode(data[pos]) !== "}") {
        const keyLen = readLength();
        const key = dec.decode(data.subarray(pos, pos + keyLen));
        pos += keyLen;
        obj[key] = parse();
      }
      pos++; // consume '}'
      return obj;
    }
    if (m === "[") {
      const arr: unknown[] = [];
      while (String.fromCharCode(data[pos]) !== "]") {
        arr.push(parse());
      }
      pos++; // consume ']'
      return arr;
    }
    if (m === "S") {
      const len = readLength();
      const s = dec.decode(data.subarray(pos, pos + len));
      pos += len;
      return s;
    }
    if (m === "i") { const v = view.getInt8(pos);              pos += 1; return v; }
    if (m === "U") { return data[pos++]; }
    if (m === "I") { const v = view.getInt16(pos, false);      pos += 2; return v; }
    if (m === "l") { const v = view.getInt32(pos, false);      pos += 4; return v; }
    if (m === "L") { const v = Number(view.getBigInt64(pos, false)); pos += 8; return v; }
    if (m === "d") { const v = view.getFloat32(pos, false);    pos += 4; return v; }
    if (m === "D") { const v = view.getFloat64(pos, false);    pos += 8; return v; }
    if (m === "T") return true;
    if (m === "F") return false;
    if (m === "Z") return null;
    throw new Error(`Unknown UBJSON type marker: ${m}`);
  }

  const value = parse();
  return [value, pos];
}

// ── Event stream parser ────────────────────────────────────────────────────

interface FrameSnapshot {
  frame:     number;
  state:     number;
  x:         number;
  y:         number;
  percent:   number;
  stocks:    number;
  lastHitBy: number; // player_index of last attacker (0xFF = no one); matches slippi-js lastHitBy
}

interface StreamResult {
  matchId: string;
  stageId: number;
  gameEndMethod: number;
  lrasInitiator: number;
  finalStocks: Record<number, number>;
  // Total damage dealt TO each port, summed across stocks. Counts the peak
  // percent each life since percent resets on respawn. Replaces the old
  // "peak of final stock only" approach which undercounted across a full game.
  totalDamageTaken: Record<number, number>;
  durationFrames: number;
  // ordered action state per port: [frameNum, actionState][]
  actionFrames: Record<number, [number, number][]>;
  // Per-frame snapshots (state, x, y, percent, stocks) used for advanced stats
  frameData: Record<number, FrameSnapshot[]>;
  // Follower (Nana) per-frame snapshots, keyed by port. Only populated for Ice
  // Climbers ports; absent otherwise. A GAP in frame numbers means Nana was dead
  // that frame — peppi null-pads it, the raw stream simply omits the follower
  // post-frame event. That absence is the only reliable Nana-death signal (her
  // stocks field mirrors Popo's shared stock).
  followerFrameData: Record<number, FrameSnapshot[]>;
  // L-cancel tracking (replay spec v3.0.0+): offset 0x31 of post-frame payload
  lCancelSuccesses: Record<number, number>;
  lCancelAttempts: Record<number, number>;
  // Per-port percent at each stock loss (for avg kill/death percent)
  stockPercents: Record<number, number[]>;
  // Total button-state changes per port (for inputs/min)
  inputCounts: Record<number, number>;
  // Count of roll/spotdodge uses per port (defensive option rate)
  defensiveOptions: Record<number, number>;
}

// ── Action-state helpers (mirrors slippi-js common.ts) ─────────────────────

function isInControl(s: number): boolean {
  // Matches slippi-js isInControl exactly: grounded control (14–24), squat, ground attack (>44), grab
  return (s >= 14 && s <= 24)
      || (s >= 39 && s <= 41)
      || (s > 44 && s <= 64)    // note: 44 (jab1) excluded per slippi-js
      || s === 212;              // GRAB
}

/** Opponent is "in a conversion" — slippi-js isDamaged || isGrabbed || isCommandGrabbed. */
function isInStun(s: number): boolean {
  return (s >= 75 && s <= 91)                                                           // hitstun
      || s === 38 || s === 185 || s === 193                                              // DamageFall, JabReset states
      || (s >= 223 && s <= 232)                                                         // grabbed
      || (((s >= 266 && s <= 304) || (s >= 327 && s <= 338)) && s !== 293);            // command-grabbed
}

function isVulnerable(s: number): boolean {
  return (s >= 0  && s <= 10)   // dying
      || (s >= 75 && s <= 91)   // damaged
      || (s >= 183 && s <= 198) // down
      || (s >= 199 && s <= 204) // teching
      || (s >= 223 && s <= 232); // grabbed/command-grabbed
}

/** Attack states: opponent was mid-attack when we opened them (counter-hit detection). */
function isAttacking(s: number): boolean {
  return (s >= 44 && s <= 74)    // ground attacks (44–64) + aerial attacks (65–74)
      || (s === 0xB0 || s === 0xB1 || s === 0xB2); // special moves
}

/** Defensive option states: roll forward (233), roll backward (234), spot dodge (235). Matches slippi-js. */
const DEFENSIVE_STATES = new Set([233, 234, 235]);

/** Grounded-knockdown / tech states (0xB7–0xCC) where tech-chase opportunities arise. */
function isKnockdown(s: number): boolean {
  return (s >= 183 && s <= 204); // down-bound, down-wait, tech, get-up family
}

/** Player is standing on a surface (stage or platform): grounded control, squat,
 *  landing, ground attacks, grab. Excludes airborne (25–38) and ledge states. */
function isGrounded(s: number): boolean {
  return (s >= 14 && s <= 24)    // Wait..KneeBend (grounded control)
      || (s >= 39 && s <= 64)    // squat (39–41), landing (42–43), ground attacks (44–64)
      || s === 212;              // GRAB
}

/** Player is hanging on / acting from the ledge: CliffCatch (252) through the
 *  cliff getup/attack/escape/jump family (263). Counts as both a recovery and an
 *  edgeguard escape — reaching the ledge means you survived the offstage trip. */
function isOnLedge(s: number): boolean {
  return s >= 252 && s <= 263;
}

/** Made it back to safety after an offstage trip: standing on the stage OR on
 *  the ledge. Shared by recovery (your success) and edgeguard (opponent escaped). */
function madeItBack(s: number): boolean {
  return isGrounded(s) || isOnLedge(s);
}

/** In hitstun/knockback (damage states 75–91). Used to detect a "blast kill":
 *  a death from one continuous knockback that began on-stage — the launching hit
 *  carried them straight to the blast zone, so no edgeguard/recovery happened. */
function inKnockback(s: number): boolean {
  return s >= 75 && s <= 91;
}

/** Ground-edge X per stage, measured from the ledge-grab position in 700+ local
 *  replays (CliffCatch X). |x| beyond this = off the stage horizontally. Keyed by
 *  Slippi stage id. Only the six legal ranked stages are listed; others fall back. */
const STAGE_LEDGE_X: Record<number, number> = {
  2:  67.4,  // Fountain of Dreams
  3:  91.8,  // Pokémon Stadium
  8:  60.1,  // Yoshi's Story
  28: 81.3,  // Dream Land N64
  31: 72.5,  // Battlefield
  32: 89.6,  // Final Destination
};
const DEFAULT_LEDGE_X = 90;

/** An offstage trip only counts toward edgeguard / recovery once the player has been offstage
 *  for MORE than this many frames (or dies there). Shorter "trips" are not situations: 85% of
 *  the trips opened while horizontally over the stage last 1–5 frames and end in a landing — a
 *  fast fall or knockback lands one frame BELOW y = 0 before snapping to the floor, which reads
 *  as y < OFFSTAGE_Y — or in an instant ledge grab or a pop back above the cutoff. Measured over
 *  1,486 ranked games they were 38% of all edgeguard situations, each one a free miss for the
 *  edgeguarder and a free success for the recoverer. No real offstage death resolved this fast
 *  (every one took 21+ frames). Mirrored as MIN_TRIP_FRAMES in scripts/parse_hf_replays.py.
 *
 *  There is deliberately NO timeout: a trip stays open until they die or make it back. The old
 *  8 s window closed long Peach/Puff floats unresolved, and a trip can only re-open on an
 *  on→off transition, so the death that followed (a real edgeguard) was never counted. */
const MIN_TRIP_FRAMES = 5;

/** Hamming weight — counts set bits. Matches slippi-js countSetBits. */
function countSetBits(x: number): number {
  let bits = x;
  let count = 0;
  while (bits) { bits &= bits - 1; count++; }
  return count;
}

/**
 * Compute conversion-based stats using slippi-js's methodology.
 *
 * A "conversion" (opening) starts when opponent enters hitstun/grabbed/command-grabbed.
 * It ends when: opponent has been in isInControl state for >45 consecutive frames (reset),
 * or the game ends. This matches Slippi Launcher's OPK and neutral win ratio exactly.
 */
function computeConversionStats(
  playerPort: number,
  oppPort: number,
  frameData: Record<number, FrameSnapshot[]>,
  totalDamageTaken: Record<number, number>,
  followerFrameData: Record<number, FrameSnapshot[]>,
): {
  openings_per_kill: number | null;
  neutral_win_ratio: number | null;
  damage_per_opening: number | null;
  counter_hit_rate: number | null;
  opening_conversion_rate: number | null;
  attributedKillPercents:  number[];
  attributedDeathPercents: number[];
} {
  const playerFrames = frameData[playerPort] ?? [];
  const oppMap       = new Map<number, FrameSnapshot>();
  for (const snap of frameData[oppPort] ?? []) oppMap.set(snap.frame, snap);
  // Follower (Nana) frames, if either side is Ice Climbers. Empty maps otherwise.
  const oppFollMap    = new Map<number, FrameSnapshot>();
  for (const snap of followerFrameData[oppPort]    ?? []) oppFollMap.set(snap.frame, snap);
  const playerFollMap = new Map<number, FrameSnapshot>();
  for (const snap of followerFrameData[playerPort] ?? []) playerFollMap.set(snap.frame, snap);

  const NULL_RESULT = {
    openings_per_kill: null, neutral_win_ratio: null, damage_per_opening: null,
    counter_hit_rate: null, opening_conversion_rate: null,
    attributedKillPercents: [], attributedDeathPercents: [],
  };
  if (playerFrames.length === 0) return NULL_RESULT;

  const RESET_FRAMES = 45; // slippi-js PUNISH_RESET_FRAMES

  // Our conversion state (punishing opponent)
  let playerConvActive  = false;
  let playerResetCtr    = 0;
  let playerConvCount   = 0;
  let playerNeutralWins = 0;
  let openingConvCount  = 0;
  // convHitCount tracks distinct hits per conversion (re-entries into stun + percent
  // increases while already in stun). The percent-increase check catches multi-hit
  // moves (Falco dair, shine repeats) that appear as continuous hitstun in frame data
  // but produce multiple lastAttackLanded events in slippi-js. Threshold 0.5% avoids
  // float rounding noise. Successful = 2+ hits, matching slippi-js moves.length > 1.
  // Accuracy vs slippi-js successfulConversions.ratio: 10/12 exact, avg gap 0.7%.
  let convHitCount      = 0;
  let convLastOppPercent = -1;
  let convStartPct      = -1;
  let convStartStocks   = -1;

  // Opponent's conversion state (punishing us)
  let oppConvActive  = false;
  let oppResetCtr    = 0;
  let oppConvCount   = 0;
  let oppNeutralWins = 0;

  let prevOppStocks    = -1;
  let prevPlayerStocks = -1;
  let prevOppInStun    = false;

  // Kill/death attribution via lastHitBy (post-frame byte 31): a stock loss is attributed
  // to the player when the opponent's lastHitBy equals playerPort. This matches slippi-js
  // exactly, excluding self-destructs where the opponent ran off without being hit by us.
  const attributedKillPercents:  number[] = [];
  const attributedDeathPercents: number[] = [];

  for (const snap of playerFrames) {
    const opp = oppMap.get(snap.frame);
    if (!opp) continue;

    // Compute stun/control states. For Ice Climbers the entity is "in stun"/"in
    // control" if EITHER climber is, so hits on Nana register as openings. The
    // combined percent (Popo + Nana, Nana=0 when dead) drives conversion-start /
    // multi-hit tracking. Kill attribution below stays Popo-only (Nana ≠ a stock).
    const oppFoll    = oppFollMap.get(snap.frame);
    const playerFoll = playerFollMap.get(snap.frame);
    const oppInStun    = isInStun(opp.state)     || (oppFoll    !== undefined && isInStun(oppFoll.state));
    const oppInCtrl    = isInControl(opp.state)  || (oppFoll    !== undefined && isInControl(oppFoll.state));
    const playerInStun = isInStun(snap.state)    || (playerFoll !== undefined && isInStun(playerFoll.state));
    const playerInCtrl = isInControl(snap.state) || (playerFoll !== undefined && isInControl(playerFoll.state));
    const oppCombinedPercent = opp.percent + (oppFoll?.percent ?? 0);

    // Capture before prevOppStocks is updated — needed to guard the conversion
    // start block below (prevOppStocks is overwritten before that check runs).
    const oppStockLostThisFrame    = prevOppStocks    >= 0 && opp.stocks  < prevOppStocks;
    const playerStockLostThisFrame = prevPlayerStocks >= 0 && snap.stocks < prevPlayerStocks;

    if (oppStockLostThisFrame) {
      if (opp.lastHitBy === playerPort) attributedKillPercents.push(opp.percent);
    }
    if (playerStockLostThisFrame) {
      if (snap.lastHitBy === oppPort) attributedDeathPercents.push(snap.percent);
    }

    // Terminate conversions immediately on stock loss (matches slippi-js behavior).
    // Without this, the dying state (0-10) is neither stun nor control, so the
    // reset counter never starts and playerConvActive stays true through respawn,
    // causing the next conversion on the fresh stock to be missed.
    if (oppStockLostThisFrame && playerConvActive) {
      if (convHitCount >= 2) openingConvCount++;
      playerConvActive   = false;
      playerResetCtr     = 0;
      convStartPct       = -1;
      convStartStocks    = -1;
      convHitCount       = 0;
      convLastOppPercent = -1;
    }
    if (playerStockLostThisFrame && oppConvActive) {
      oppConvActive = false;
      oppResetCtr   = 0;
    }
    prevOppStocks    = opp.stocks;
    prevPlayerStocks = snap.stocks;

    // ── Our conversion on opponent ────────────────────────────────────────
    if (oppInStun) {
      if (!playerConvActive && !oppStockLostThisFrame) {
        playerConvActive   = true;
        playerConvCount++;
        convHitCount       = 1;
        convLastOppPercent = oppCombinedPercent;
        if (!oppConvActive) playerNeutralWins++;
        convStartPct    = oppCombinedPercent;
        convStartStocks = opp.stocks;
      } else if (!prevOppInStun) {
        convHitCount++;                    // re-entered stun = new hit
        convLastOppPercent = oppCombinedPercent;
      } else if (oppCombinedPercent > convLastOppPercent + 0.5) {
        convHitCount++;                    // damage while already in stun = multi-hit move
        convLastOppPercent = oppCombinedPercent;
      }
      playerResetCtr = 0;
    } else if (playerConvActive) {
      // Reset timer runs when opp is in control; once started, continues through other states
      if (oppInCtrl || playerResetCtr > 0) {
        playerResetCtr++;
        if (playerResetCtr > RESET_FRAMES) {
          if (convHitCount >= 2) openingConvCount++;
          playerConvActive   = false;
          playerResetCtr     = 0;
          convStartPct       = -1;
          convStartStocks    = -1;
          convHitCount       = 0;
          convLastOppPercent = -1;
        }
      }
    }

    // ── Opponent's conversion on us ───────────────────────────────────────
    if (playerInStun) {
      if (!oppConvActive) {
        oppConvActive = true;
        oppConvCount++;
        if (!playerConvActive) oppNeutralWins++; // neutral-win for opp if we weren't punishing
      }
      oppResetCtr = 0;
    } else if (oppConvActive) {
      if (playerInCtrl || oppResetCtr > 0) {
        oppResetCtr++;
        if (oppResetCtr > RESET_FRAMES) { oppConvActive = false; oppResetCtr = 0; }
      }
    }

    prevOppInStun = oppInStun;
  }

  // Finalize any active conversion at game end (typically the killing blow)
  if (playerConvActive && convHitCount >= 2) openingConvCount++;

  const kills    = attributedKillPercents.length;
  const nwTotal  = playerNeutralWins + oppNeutralWins;
  const dmgDealt = totalDamageTaken[oppPort] ?? 0;

  return {
    openings_per_kill:       kills > 0           ? playerConvCount   / kills           : null,
    neutral_win_ratio:       nwTotal > 0         ? playerNeutralWins / nwTotal         : null,
    damage_per_opening:      playerConvCount > 0 ? dmgDealt          / playerConvCount : null,
    counter_hit_rate:        null,
    opening_conversion_rate: playerConvCount > 0 ? openingConvCount  / playerConvCount : null,
    attributedKillPercents,
    attributedDeathPercents,
  };
}

/**
 * Count a follower's (Nana's) independent offstage trips, to FOLD INTO the
 * Popo-based edgeguard / recovery totals. Nana's death is detected by FRAME
 * ABSENCE: a gap in her frame numbers means she died (her stocks field mirrors
 * Popo's, so it can't be used). Her last present frame before a gap tells us
 * whether she died offstage. A death she never respawns from (Popo plays on alone) leaves no
 * gap to find — her frames simply stop before the game's last frame — so that end-of-frames
 * absence is a death too; missing it dropped a real edgeguard in IC games.
 *   isEdgeguard=true  (opponent is IC): a Nana death offstage = a success.
 *   isEdgeguard=false (player is IC):   a Nana death offstage = a counted failure
 *                                       (in sit, not success); making it back = success.
 * Blast kills (one on-stage-origin knockback to the blast zone) are excluded,
 * matching the Popo logic. A trip counts only past MIN_TRIP_FRAMES or on a death, and has no
 * timeout — both mirror computeAdvancedStats.
 */
function countFollowerTrips(
  follFrames: FrameSnapshot[],
  ledgeX: number,
  isEdgeguard: boolean,
  lastGameFrame: number,
): { sit: number; success: number } {
  const OFFSTAGE_Y = -5;
  const isOff = (s: FrameSnapshot) => Math.abs(s.x) > ledgeX || s.y < OFFSTAGE_Y;

  let sit = 0; let success = 0;
  let tripOpen = false; let tripStart = -1;
  let prev: FrameSnapshot | null = null;
  let koActive = false; let koStartedOn = false; let prevInKb = false;

  const died = (at: FrameSnapshot) => {
    if (tripOpen && isOff(at) && !(koActive && koStartedOn)) {  // blast kill → trip never counted
      sit++;
      if (isEdgeguard) success++;                 // died offstage = edgeguard success
      // recovery: died offstage = failed recovery (in sit, not success)
    }
    tripOpen = false;
    koActive = false; prevInKb = false;           // reset run tracking across the death gap
  };

  for (const snap of follFrames) {
    // Death-by-absence: a gap before this frame means Nana died at `prev`.
    if (prev !== null && snap.frame > prev.frame + 1) died(prev);

    const off = isOff(snap);
    if (!tripOpen && off && (prev === null || !isOff(prev))) {
      tripOpen = true; tripStart = snap.frame;
    }
    if (tripOpen && (!off || madeItBack(snap.state))) {
      if (snap.frame - tripStart > MIN_TRIP_FRAMES) {
        sit++;
        if (!isEdgeguard) success++;              // recovery: made it back = success
      }                                           // edgeguard: dropped (no success)
      tripOpen = false;
    }

    // Knockback-run tracking (feeds the blast-kill check on the next death gap).
    const inKb = inKnockback(snap.state);
    if (inKb && !prevInKb) { koActive = true; koStartedOn = !off; }
    else if (!inKb)        { koActive = false; }
    prevInKb = inKb;

    prev = snap;
  }
  if (prev !== null && prev.frame < lastGameFrame) died(prev);   // died and never came back
  // Still offstage when the game ended: a situation with no escape (edgeguard: no success;
  // recovery: a failure), if it lasted long enough to be one.
  else if (tripOpen && lastGameFrame - tripStart + 1 > MIN_TRIP_FRAMES) sit++;
  return { sit, success };
}

// ── Comeback / lead-maintenance degree ─────────────────────────────────────
//
// Both emit a 0–1 per-game degree that grading.ts maps straight to 0–100 with no benchmark
// lookup (they're in ABSOLUTE_STATS). Exported so the formulas can be unit-tested directly —
// they're pure arithmetic over four numbers, and reaching them through a synthesised frame
// stream would test the parser rather than the maths.

/** Multiplies the degree when the game was lost. */
const CB_LOSS_MULT = 0.75;
/** ≈ 1/3 of a grade-notch per extra stock of swing size. */
const LEAD_CB_NUDGE = 0.04;

/** Maps an end margin (yourStocks − oppStocks) to a 0–1 base. Shared by both directions. */
function leadCbPos(m: number): number {
  return m >= 2 ? 1.0 : m === 1 ? 0.70 : m === 0 ? 0.45 : m === -1 ? 0.30 : m === -2 ? 0.13 : 0.0;
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

/**
 * How much of a lead you kept, once you had one.
 *
 * Measured as the worst DRAWDOWN from your running peak lead — the most of a lead you ever
 * handed back — and where that drawdown bottomed out. Hand back nothing and it's a perfect 1.0
 * however big the lead was; otherwise it's graded on the margin you sank to (still ahead > even
 * > behind), docked further for each extra stock surrendered.
 *
 * @param givenBack  peak lead minus the low that followed it, in stocks. 0 = never shrank.
 * @param low        the margin at that low point (yourStocks − oppStocks).
 *
 * ⚠ Neither input may be derived from the *entry* point of the lead. Stocks are lost one at a
 * time, so the moment you first go ahead the margin is exactly +1 — meaning a running minimum
 * taken from that moment is pinned at 1 and a peak-minus-that-minimum measures how much the lead
 * GREW, not how much it shrank. Both mistakes were live at once before 2026-08-03
 * (GRADING_LOGIC_VERSION 6→7): the old formula docked you by the peak lead alone, so a flawless
 * game — which by definition drives the peak to 4 — took the maximum penalty and scored
 * 0.70 − 0.04×3 = 0.58. That was the stat's ceiling for every player, and it graded as a B.
 */
export function leadMaintenanceDegree(givenBack: number, low: number, won: boolean): number {
  const base = givenBack <= 0
    ? 1
    : clamp01(leadCbPos(low) - LEAD_CB_NUDGE * (givenBack - 1));
  return base * (won ? 1 : CB_LOSS_MULT);
}

/**
 * The exact mirror of lead maintenance: how much of a deficit you erased.
 *
 * Measured as the best RUN-UP from your running worst deficit — the most of a hole you ever
 * climbed out of — and the margin you reached doing it. Claw back nothing and it's 0, however
 * deep the hole was; otherwise it's graded on the margin you reached (ahead > even > still
 * behind), lifted for each extra stock recovered.
 *
 * @param clawedBack  the low point subtracted from the high that followed it, in stocks.
 *                    0 = you never recovered any of it.
 * @param high        the margin at that high point (yourStocks − oppStocks).
 *
 * ⚠ Fixed 2026-08-03 alongside lead maintenance (GRADING_LOGIC_VERSION 6→7), same root cause.
 * The old version graded `highAfterDown`, a running maximum seeded at the −1 entry point, so the
 * base could never drop below `leadCbPos(-1) = 0.30` — the floor was unreachable exactly as the
 * lead's ceiling was — and the depth nudge then ADDED credit for how deep the hole was even when
 * none of it had been climbed out of. Net effect: being 4-stocked scored 31.5 while going down
 * one and never recovering scored 22.5, so a blowout beat a close loss.
 */
export function comebackDegree(clawedBack: number, high: number, won: boolean): number {
  const base = clawedBack <= 0
    ? 0
    : clamp01(leadCbPos(high) + LEAD_CB_NUDGE * (clawedBack - 1));
  return base * (won ? 1 : CB_LOSS_MULT);
}

/** Compute position- and timing-based stats. */
/** "No window open" marker for the frame-valued trackers in computeAdvancedStats. NOT -1: frame
 *  numbers run negative before GO (-123…-1), so a -1 sentinel collided with real frames — a trip
 *  that opened during the countdown (e.g. drifting off Yoshi's Story's ledge from spawn) read as
 *  "no trip open" forever after and was scored as a failed recovery. */
const NO_FRAME = Number.NEGATIVE_INFINITY;

function computeAdvancedStats(
  playerPort: number,
  oppPort: number,
  frameData: Record<number, FrameSnapshot[]>,
  result: "win" | "loss",
  stageId: number,
  followerFrameData: Record<number, FrameSnapshot[]>,
): {
  stage_control_ratio:    number | null;
  tech_chase_rate:        number | null;
  edgeguard_success_rate: number | null;
  recovery_success_rate:  number | null;
  hit_advantage_rate:     number | null;
  avg_stock_duration:     number | null;
  respawn_defense_rate:   number | null;
  comeback_rate:          number | null;
  lead_maintenance_rate:  number | null;
  wavedash_miss_rate:     number | null;
} {
  const playerFrames = frameData[playerPort] ?? [];
  const oppByFrame   = new Map<number, FrameSnapshot>();
  for (const snap of frameData[oppPort] ?? []) oppByFrame.set(snap.frame, snap);

  const NULL_RESULT = {
    stage_control_ratio: null, tech_chase_rate: null, edgeguard_success_rate: null,
    recovery_success_rate: null, hit_advantage_rate: null, avg_stock_duration: null,
    respawn_defense_rate: null, comeback_rate: null, lead_maintenance_rate: null,
    wavedash_miss_rate: null,
  };
  if (playerFrames.length === 0) return NULL_RESULT;

  const OFFSTAGE_Y     = -5;
  const LEDGE_X        = STAGE_LEDGE_X[stageId] ?? DEFAULT_LEDGE_X;
  const TC_WINDOW      =  45; // 0.75 s
  const TC_HIT_DMG     =   3;
  const RESPAWN_WINDOW = 120; // 2 s after opponent becomes actionable
  const JUMP_STATES    = new Set([24, 25]); // JumpSquat (24), JumpF (25) — wavedash is input during jump squat
  const AIRDODGE       = 236; // EscapeAir (AIR_DODGE = 236 in slippi-js)
  const WD_LAND        = 43;  // LandingFallSpecial (state 43 in slippi-js)
  const WD_JUMP_Y      =   5;
  const WD_DODGE_F     =   4;
  const WD_LAND_F      =   4;

  // Comeback / lead-maintenance degree (continuous, absolute — see ADR 0001). Both emit a 0–1
  // per-game degree; grading.ts maps degree → 0–100 with no benchmark lookup. The formulas
  // themselves live at module scope — see leadMaintenanceDegree / comebackDegree, which carry
  // the full rationale — and this loop's only job is to feed them honest inputs:
  //   LEAD     = the worst DRAWDOWN from your running peak lead (maxGivenBack) and the margin it
  //              bottomed out at (lowAtGiveBack).
  //   COMEBACK = the best RUN-UP from your running worst deficit (maxClawedBack) and the margin
  //              you reached doing it (highAtClawBack).
  // Formulas live at module scope (see leadMaintenanceDegree / comebackDegree) so they can be
  // unit-tested without synthesising a whole frame stream.

  let centerFrames  = 0;
  let onStageFrames = 0;

  let techSit = 0; let techHit = 0;
  let tcFrame = NO_FRAME; let tcPct  = -1;
  let prevOppKD = false;

  // Edgeguard (opponent's offstage trips) and recovery (yours). An offstage trip
  // = |x| beyond the stage ledge OR y below it. A trip is EXCLUDED from both
  // stats if it ended in a "blast kill": one continuous knockback that began
  // on-stage (the launching hit carried them to the blast zone — no edgeguard
  // needed), or if it resolved within MIN_TRIP_FRAMES. Trips are only added to
  // the sit counts when they resolve, so an excluded one never touches them.
  // prevPOff/prevOppOff track on→off transitions; the *Ko* vars track the
  // current knockback run and whether it started on-stage.
  let egSit = 0; let egSuccess = 0;
  let egFrame = NO_FRAME; let egStocks = -1;
  let prevOppOff = false;
  let oKoActive = false; let oKoStartedOn = false; let prevOInKnockback = false;

  let recSit = 0; let recSuccess = 0;
  let recFrame = NO_FRAME; let recStocks = -1;
  let prevPOff = false;
  let pKoActive = false; let pKoStartedOn = false; let prevPInKnockback = false;

  let hitOpps      = 0;
  let hitFollowups = 0;
  let hitWindowEnd = NO_FRAME;
  let prevOppVuln  = false;

  const stockDurations: number[] = [];
  let stockStart    = playerFrames[0].frame;
  let prevPStocks   = playerFrames[0].stocks;

  // Respawn sequence in .slp files: DeadDown (0) → Entry/platform (12) → control.
  // slippi-js docs list Rebirth=10/RebirthWait=11 but those states don't appear
  // in post-frame data; the actual invincible-respawn state is 12 (Entry).
  const SPAWN_STATES = new Set([0, 12]);
  let respawnSit = 0; let respawnSuccess = 0;
  let respawnEnd = NO_FRAME; let respawnPct = -1;
  let respawnAwaitingSpawn = false;
  let prevOppStocksR = -1;
  let prevOppStateR  = -1;

  // Stock-margin (yourStocks − oppStocks) tracking for comeback / lead degree. The two are exact
  // mirrors: lead measures the worst DRAWDOWN from a running peak, comeback the best RUN-UP from
  // a running trough. Both are only meaningful while the game is still contested.
  let wasEverDown   = false;
  let wasEverUp     = false;
  // Lead drawdown: the running peak lead, the worst fall from it, and where that fall bottomed
  // out. Only tracked once you're actually ahead — a deficit before your first lead belongs to
  // comeback, not to lead maintenance. leadPeak starts at -Infinity so the first ahead-frame
  // seeds it with the true margin rather than an assumed 0.
  let leadPeak      = -Infinity;
  let maxGivenBack  = 0;
  let lowAtGiveBack = 0;
  // Comeback run-up: the mirror. Running worst deficit, the best climb out of it, and the margin
  // reached doing so. Only tracked once you're actually behind — a lead held before you first
  // fell behind belongs to lead maintenance.
  let deficitTrough  = Infinity;
  let maxClawedBack  = 0;
  let highAtClawBack = 0;

  let wdAttempts = 0; let wdSuccesses = 0;
  let jumpFrame  = NO_FRAME; let dodgeFrame  = NO_FRAME;
  let prevPState = -1;

  for (const snap of playerFrames) {
    const opp = oppByFrame.get(snap.frame);

    // ── Stage control: player closer to center than opponent, both on stage ──
    if (opp && snap.y > OFFSTAGE_Y && opp.y > OFFSTAGE_Y) {
      onStageFrames++;
      if (Math.abs(snap.x) < Math.abs(opp.x)) centerFrames++;
    }

    // ── Stock duration ─────────────────────────────────────────────────────
    if (snap.stocks < prevPStocks) {
      stockDurations.push(snap.frame - stockStart);
      stockStart = snap.frame;
    }
    prevPStocks = snap.stocks;

    if (opp) {
      // ── Comeback / lead maintenance (end-position model) ───────────────
      // Track the margin extremes (swing size) plus the end positions: lowest margin
      // once ahead (lead) and highest once behind (comeback). Degree formulas below.
      const margin = snap.stocks - opp.stocks;
      // ⚠ A margin only counts as a lead (or a deficit) while the other side still has stocks
      // to fight with. Taking an opponent's LAST stock is winning, not going ahead — and every
      // won game ends that way, so without this gate a game you trailed the whole way and then
      // closed out registered as "went ahead and never gave any of it back": a free 100 on lead
      // maintenance for a lead that never existed. Same in mirror for being taken to zero.
      const oppAlive    = opp.stocks  > 0;
      const playerAlive = snap.stocks > 0;
      if (margin < 0 && playerAlive) wasEverDown = true;
      if (margin > 0 && oppAlive)    wasEverUp   = true;
      if (wasEverDown && playerAlive) {
        if (margin < deficitTrough) deficitTrough = margin;
        const runUp = margin - deficitTrough;
        if (runUp > maxClawedBack) { maxClawedBack = runUp; highAtClawBack = margin; }
      }
      // Drawdown is likewise only meaningful while the game is still contested — the winning
      // stock would otherwise inflate the peak it's measured against.
      if (wasEverUp && oppAlive) {
        if (margin > leadPeak) leadPeak = margin;
        const drawdown = leadPeak - margin;
        if (drawdown > maxGivenBack) { maxGivenBack = drawdown; lowAtGiveBack = margin; }
      }

      // ── Hit advantage rate: did player attack within 30f of each hit? ────
      const oppVuln = isVulnerable(opp.state);
      if (!prevOppVuln && oppVuln) {
        hitOpps++;
        hitWindowEnd = snap.frame + 30;
      }
      if (hitWindowEnd !== NO_FRAME) {
        if (snap.frame <= hitWindowEnd && isAttacking(snap.state)) { hitFollowups++; hitWindowEnd = NO_FRAME; }
        else if (snap.frame > hitWindowEnd)                         {                 hitWindowEnd = NO_FRAME; }
      }
      prevOppVuln = oppVuln;

      // ── Tech chase ─────────────────────────────────────────────────────
      const oppKD = isKnockdown(opp.state);
      if (!prevOppKD && oppKD) { techSit++; tcFrame = snap.frame; tcPct = opp.percent; }
      if (tcFrame !== NO_FRAME) {
        if (snap.frame > tcFrame + TC_WINDOW)      { tcFrame = NO_FRAME; }
        else if (opp.percent > tcPct + TC_HIT_DMG) { techHit++; tcFrame = NO_FRAME; }
      }
      prevOppKD = oppKD;

      // ── Edgeguard ──────────────────────────────────────────────────────
      // Opens when the opponent goes offstage. Success = they die there.
      // Dropped = they make it back (grounded OR ledge — a ledge grab counts as
      // recovered). A blast kill (death from one on-stage-origin knockback) or a
      // trip of MIN_TRIP_FRAMES or less is excluded from the stat entirely. No
      // timeout (see MIN_TRIP_FRAMES).
      const oppOff = Math.abs(opp.x) > LEDGE_X || opp.y < OFFSTAGE_Y;
      if (egFrame === NO_FRAME && oppOff && !prevOppOff) { egFrame = snap.frame; egStocks = opp.stocks; }
      if (egFrame !== NO_FRAME) {
        if (opp.stocks < egStocks) {                                 // died offstage
          if (!(oKoActive && oKoStartedOn)) { egSit++; egSuccess++; } //   real edgeguard (blast kill → excluded)
          egFrame = NO_FRAME;
        }
        else if (!oppOff || madeItBack(opp.state)) {                 // dropped: back over stage / on ledge
          if (snap.frame - egFrame > MIN_TRIP_FRAMES) egSit++;
          egFrame = NO_FRAME;
        }
      }
      prevOppOff = oppOff;

      // Opponent knockback-run tracking (feeds the blast-kill check above).
      const oInKnockback = inKnockback(opp.state);
      if (oInKnockback && !prevOInKnockback) { oKoActive = true; oKoStartedOn = !oppOff; }
      else if (!oInKnockback)                { oKoActive = false; }
      prevOInKnockback = oInKnockback;

      // ── Respawn defense ────────────────────────────────────────────────
      // On death, wait for opponent to enter then exit spawn states (10/11)
      // before starting the window — that's when they're actually actionable.
      if (prevOppStocksR >= 0 && opp.stocks < prevOppStocksR) {
        // They died again inside the window without landing a hit: the window held. Dropping it
        // here (sit counted, no success) scored an opponent's quick SD as a FAILED respawn
        // defense; the benchmark judges the window on damage alone, which this matches.
        if (respawnEnd !== NO_FRAME) respawnSuccess++;
        respawnAwaitingSpawn = true;
        respawnEnd = NO_FRAME;
      }
      if (respawnAwaitingSpawn && prevOppStateR >= 0 &&
          SPAWN_STATES.has(prevOppStateR) && !SPAWN_STATES.has(opp.state) && opp.state > 12) {
        respawnSit++;
        respawnEnd = snap.frame + RESPAWN_WINDOW;
        respawnPct = snap.percent;
        respawnAwaitingSpawn = false;
      }
      // Window-over is checked BEFORE damage: a hit landing on the first frame after the window
      // isn't a respawn-defense failure (it was counted as one, ~1 respawn in 40).
      if (respawnEnd !== NO_FRAME) {
        if (snap.frame > respawnEnd)            { respawnSuccess++; respawnEnd = NO_FRAME; }
        else if (snap.percent > respawnPct + 5) { respawnEnd = NO_FRAME; }
      }
      prevOppStocksR = opp.stocks;
      prevOppStateR  = opp.state;
    }

    // ── Recovery ───────────────────────────────────────────────────────────
    // Mirror of edgeguard, from your side. Opens when you go offstage. Success =
    // you make it back (grounded OR ledge — a sweetspot ledge grab counts) before
    // losing the stock. Failure = you died there (or the game ended with you still
    // offstage). A blast kill (death from one on-stage-origin knockback) is excluded —
    // you never got the chance to recover — and so is a trip of MIN_TRIP_FRAMES or less.
    const pOff = Math.abs(snap.x) > LEDGE_X || snap.y < OFFSTAGE_Y;
    if (recFrame === NO_FRAME && pOff && !prevPOff) { recFrame = snap.frame; recStocks = snap.stocks; }
    if (recFrame !== NO_FRAME) {
      if (snap.stocks < recStocks) {                            // died offstage
        if (!(pKoActive && pKoStartedOn)) recSit++;             //   failed recovery (blast kill → excluded)
        recFrame = NO_FRAME;
      }
      else if (!pOff || madeItBack(snap.state)) {               // made it back over stage / on ledge
        if (snap.frame - recFrame > MIN_TRIP_FRAMES) { recSit++; recSuccess++; }
        recFrame = NO_FRAME;
      }
    }
    prevPOff = pOff;

    // Player knockback-run tracking (feeds the blast-kill check above).
    const pInKnockback = inKnockback(snap.state);
    if (pInKnockback && !prevPInKnockback) { pKoActive = true; pKoStartedOn = !pOff; }
    else if (!pInKnockback)                { pKoActive = false; }
    prevPInKnockback = pInKnockback;

    // ── Wavedash miss rate ─────────────────────────────────────────────────
    if (snap.state !== prevPState) {
      if (JUMP_STATES.has(snap.state) && snap.y < WD_JUMP_Y) {
        jumpFrame = snap.frame; dodgeFrame = NO_FRAME;
      } else if (snap.state === AIRDODGE && jumpFrame !== NO_FRAME && snap.frame <= jumpFrame + WD_DODGE_F) {
        wdAttempts++; dodgeFrame = snap.frame; jumpFrame = NO_FRAME;
      } else if (snap.state === WD_LAND && dodgeFrame !== NO_FRAME && snap.frame <= dodgeFrame + WD_LAND_F) {
        wdSuccesses++; dodgeFrame = NO_FRAME;
      }
    }
    if (jumpFrame  !== NO_FRAME && snap.frame > jumpFrame  + WD_DODGE_F + 1) jumpFrame  = NO_FRAME;
    if (dodgeFrame !== NO_FRAME && snap.frame > dodgeFrame + WD_LAND_F  + 1) dodgeFrame = NO_FRAME;
    prevPState = snap.state;
  }

  // A respawn window still open at game end took no qualifying hit in the frames that exist —
  // score it safe (as the benchmark does) rather than leaving it counted but never resolved,
  // which silently read as a failure.
  if (respawnEnd !== NO_FRAME) respawnSuccess++;

  // A trip still open at game end never resolved: it counts as a situation with no escape
  // (edgeguard: no success; recovery: a failure), if it lasted long enough to be one.
  const lastFrame = playerFrames.at(-1)!.frame;
  if (egFrame  !== NO_FRAME && lastFrame - egFrame  + 1 > MIN_TRIP_FRAMES) egSit++;
  if (recFrame !== NO_FRAME && lastFrame - recFrame + 1 > MIN_TRIP_FRAMES) recSit++;

  // Always push the final stock (from last death/game-start to last frame).
  // This handles both the "never died" case and the common case where the last
  // surviving stock was never recorded because no subsequent death triggered it.
  stockDurations.push(playerFrames.at(-1)!.frame - stockStart);

  // Ice Climbers: fold Nana's independent offstage trips into the Popo-based
  // edgeguard (opponent's Nana) and recovery (player's Nana) counters. Non-IC
  // ports have no follower frames → both calls are no-ops.
  const lastGameFrame    = playerFrames.at(-1)!.frame;
  const oppFollFrames    = followerFrameData[oppPort];
  const playerFollFrames = followerFrameData[playerPort];
  if (oppFollFrames && oppFollFrames.length > 0) {
    const t = countFollowerTrips(oppFollFrames, LEDGE_X, true, lastGameFrame);
    egSit += t.sit; egSuccess += t.success;
  }
  if (playerFollFrames && playerFollFrames.length > 0) {
    const t = countFollowerTrips(playerFollFrames, LEDGE_X, false, lastGameFrame);
    recSit += t.sit; recSuccess += t.success;
  }

  return {
    stage_control_ratio:    onStageFrames > 0 ? centerFrames / onStageFrames : null,
    tech_chase_rate:        techSit       > 0 ? techHit      / techSit       : null,
    edgeguard_success_rate: egSit         > 0 ? egSuccess    / egSit         : null,
    recovery_success_rate:  recSit        > 0 ? recSuccess   / recSit        : null,
    hit_advantage_rate:     hitOpps       > 0 ? hitFollowups / hitOpps       : null,
    avg_stock_duration:     stockDurations.reduce((a, b) => a + b, 0) / stockDurations.length,
    respawn_defense_rate:   respawnSit    > 0 ? respawnSuccess / respawnSit  : null,
    // End-position model (mirrored): comeback graded on how high you climbed back to,
    // lead on how low you fell to — each nudged by the swing size (deficit depth / peak height).
    comeback_rate:          wasEverDown
      ? comebackDegree(maxClawedBack, highAtClawBack, result === "win")
      : null,
    lead_maintenance_rate:  wasEverUp
      ? leadMaintenanceDegree(maxGivenBack, lowAtGiveBack, result === "win")
      : null,
    wavedash_miss_rate:     wdAttempts    > 0 ? (wdAttempts - wdSuccesses) / wdAttempts : null,
  };
}

function parseEventStream(data: Uint8Array): StreamResult {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  // raw event stream length: big-endian int32 at offset 11
  const rawLen = view.getInt32(11, false);
  const eventsStart = 15;
  const eventsEnd = eventsStart + rawLen;

  // First event must be Event Payloads (0x35)
  if (data[eventsStart] !== 0x35) {
    throw new Error(`Expected 0x35 at byte 15, got 0x${data[eventsStart].toString(16)}`);
  }

  // epSize is the payload size of the 0x35 event (including its own size byte)
  const epSize = data[eventsStart + 1];
  const pairCount = Math.floor((epSize - 1) / 3);
  const payloadSizes: Record<number, number> = {};
  for (let i = 0; i < pairCount; i++) {
    const off = eventsStart + 2 + i * 3;
    const cmd = data[off];
    const size = view.getUint16(off + 1, false);
    payloadSizes[cmd] = size;
  }

  // Start walking events after the 0x35 event (cmd=1 byte + epSize bytes)
  let pos = eventsStart + 1 + epSize;
  let matchId = "";
  let stageId = -1;
  let gameEndMethod = -1;
  let lrasInitiator = -1;
  const finalStocks: Record<number, number> = {};
  // Sum of peak damage reached on each stock before loss — matches the Python
  // baseline pipeline's total-damage-dealt accumulator.
  const totalDamageTaken: Record<number, number> = {};
  const actionFrames: Record<number, [number, number][]> = {};
  const lCancelSuccesses: Record<number, number> = {};
  const lCancelAttempts: Record<number, number> = {};
  const stockPercents: Record<number, number[]> = {};
  const inputCounts: Record<number, number> = {};
  const prevButtons: Record<number, number> = {};
  const maxPreFrame: Record<number, number> = {}; // rollback guard: skip already-seen frames
  const defensiveOptions: Record<number, number> = {};
  const prevActionState: Record<number, number> = {};
  const frameData: Record<number, FrameSnapshot[]> = {};
  // Follower (Nana) frames (her damage is summed from them after the rollback dedup).
  const followerFrameData: Record<number, FrameSnapshot[]> = {};
  let durationFrames = 0;

  while (pos < eventsEnd) {
    const cmd = data[pos];
    const size = payloadSizes[cmd];
    if (size === undefined) { pos++; continue; }

    const ps = pos + 1; // payload start

    if (cmd === 0x36) {
      // GAME_START: stage_id is a uint8 at payload byte 19
      if (size >= 20) {
        stageId = data[ps + 19];
      }
      // match_id: search for "mode." in payload
      for (let i = ps; i < ps + size - 4; i++) {
        if (data[i] === 109 && data[i+1] === 111 && data[i+2] === 100 && data[i+3] === 101 && data[i+4] === 46) {
          let end = i;
          while (end < i + 60 && end < ps + size && data[end] !== 0) end++;
          matchId = dec.decode(data.subarray(i, end));
          break;
        }
      }

    } else if (cmd === 0x38) {
      // POST_FRAME
      // Offsets: 0=frame_num(i32), 4=port, 5=is_follower, 7=action_state(u16),
      //          21=percent(f32), 32=stocks
      if (size >= 33) {
        const port = data[ps + 4];
        const isFollower = data[ps + 5];
        if (!isFollower && port <= 3) {
          const frameNum    = view.getInt32(ps, false);
          const actionState = view.getUint16(ps + 7, false);
          const stocks      = data[ps + 32];
          const percent     = view.getFloat32(ps + 21, false);
          const x           = view.getFloat32(ps + 9,  false);
          const y           = view.getFloat32(ps + 13, false);

          finalStocks[port] = stocks;
          if (frameNum > durationFrames) durationFrames = frameNum;
          if (!actionFrames[port]) actionFrames[port] = [];
          actionFrames[port].push([frameNum, actionState]);
          if (!frameData[port]) frameData[port] = [];
          frameData[port].push({ frame: frameNum, state: actionState, x, y, percent, stocks, lastHitBy: data[ps + 31] });

          // Defensive option: count each new entry into a roll/spotdodge state.
          if (DEFENSIVE_STATES.has(actionState) && !DEFENSIVE_STATES.has(prevActionState[port] ?? -1)) {
            defensiveOptions[port] = (defensiveOptions[port] ?? 0) + 1;
          }

          // L-cancel: count once per new aerial-attack action (matches slippi-js isNewAction guard).
          // States 65-74 = aerial attacks (65-69) + landing-lag states (70-74).
          // l_cancel_status is set on the first frame of the landing-lag transition.
          // slpReader: lCancelStatus = readUint8(view, 0x33); view[0]=cmd byte, so ps offset = 0x33-1 = 0x32 = 50.
          if (size >= 51 && actionState >= 65 && actionState <= 74
              && actionState !== (prevActionState[port] ?? -1)) {
            const lcStatus = data[ps + 50];
            if (lcStatus === 1) {
              lCancelSuccesses[port] = (lCancelSuccesses[port] ?? 0) + 1;
              lCancelAttempts[port]  = (lCancelAttempts[port]  ?? 0) + 1;
            } else if (lcStatus === 2) {
              lCancelAttempts[port] = (lCancelAttempts[port] ?? 0) + 1;
            }
          }
          prevActionState[port] = actionState;

        } else if (isFollower && port <= 3) {
          // Follower (Nana). Same payload layout as the leader; capture a snapshot
          // so conversion + edgeguard/recovery can see hits on Nana. Frames are
          // emitted only while she's alive, so the per-port frame map naturally
          // has gaps where she was dead (the death signal).
          const frameNum    = view.getInt32(ps, false);
          const actionState = view.getUint16(ps + 7, false);
          const stocks      = data[ps + 32];
          const percent     = view.getFloat32(ps + 21, false);
          const x           = view.getFloat32(ps + 9,  false);
          const y           = view.getFloat32(ps + 13, false);
          if (!followerFrameData[port]) followerFrameData[port] = [];
          followerFrameData[port].push({ frame: frameNum, state: actionState, x, y, percent, stocks, lastHitBy: data[ps + 31] });
        }
      }

    } else if (cmd === 0x37) {
      // PRE_FRAME: count new button presses via Hamming weight — matches slippi-js
      // digitalInputsPerMinute which uses buttonInputCount (new presses only, not joystick/triggers).
      // slpReader: physicalButtons = readUint16(view, 0x31); view[0]=cmd byte, so ps offset = 0x31-1 = 0x30 = 48.
      // Rollback guard: skip frames already processed (frame# <= max seen) to avoid double-counting.
      if (size >= 50) {
        const port = data[ps + 4];
        const isFollower = data[ps + 5];
        if (!isFollower && port <= 3) {
          const pf = view.getInt32(ps, false);
          if (pf > (maxPreFrame[port] ?? -Infinity)) {
            maxPreFrame[port] = pf;
            const btns = view.getUint16(ps + 48, false);
            if (prevButtons[port] !== undefined) {
              inputCounts[port] = (inputCounts[port] ?? 0) + countSetBits((~prevButtons[port] & btns) & 0xfff);
            }
            prevButtons[port] = btns;
          }
        }
      }

    } else if (cmd === 0x39) {
      // GAME_END
      if (size >= 2) {
        gameEndMethod = data[ps];
        lrasInitiator = view.getInt8(ps + 1);
      }
    }

    pos += 1 + size;
  }


  // De-duplicate frameData: keep last occurrence of each frame number (handles rollback).
  // slippi-js stores frames in a Map keyed by frame number so rollback events naturally
  // overwrite earlier ones — replicate that here to keep conversion tracking in sync.
  for (const port of Object.keys(frameData).map(Number)) {
    const seen = new Map<number, FrameSnapshot>();
    for (const snap of frameData[port]) seen.set(snap.frame, snap);
    frameData[port] = Array.from(seen.values()).sort((a, b) => a.frame - b.frame);
  }
  for (const port of Object.keys(followerFrameData).map(Number)) {
    const seen = new Map<number, FrameSnapshot>();
    for (const snap of followerFrameData[port]) seen.set(snap.frame, snap);
    followerFrameData[port] = Array.from(seen.values()).sort((a, b) => a.frame - b.frame);
  }

  // Damage + stock-loss percents, from the DEDUPED frames. ⚠ These were accumulated during the
  // raw walk above, which sees rollback re-sends: a rollback across a death replays the stock
  // loss, so that stock's damage was banked twice (damage_per_opening ran high in ~2% of netplay
  // player-games vs the benchmark). Derive anything stock- or percent-based from frameData.
  for (const port of Object.keys(frameData).map(Number)) {
    let total = 0; let thisStock = 0;
    let prevStocks: number | undefined; let prevPct: number | undefined;
    for (const snap of frameData[port]) {
      if (prevStocks !== undefined && snap.stocks < prevStocks) {
        (stockPercents[port] ??= []).push(prevPct ?? snap.percent);
        total += thisStock;            // peak damage this life = percent on its last frame
        thisStock = 0;
      } else {
        thisStock = snap.percent;
      }
      prevStocks = snap.stocks; prevPct = snap.percent;
    }
    totalDamageTaken[port] = total + thisStock;   // + the stock still alive at game end
  }
  // Nana damage: sum positive percent deltas (drops at respawn ignored) into the SAME total as
  // Popo, so damage_per_opening counts hits on Nana and a Nana kill shows up as a high-damage
  // opening (implicitly rewarded).
  for (const port of Object.keys(followerFrameData).map(Number)) {
    let prevP: number | undefined;
    for (const snap of followerFrameData[port]) {
      if (prevP !== undefined && snap.percent > prevP) {
        totalDamageTaken[port] = (totalDamageTaken[port] ?? 0) + (snap.percent - prevP);
      }
      prevP = snap.percent;
    }
  }

  return { matchId, stageId, gameEndMethod, lrasInitiator, finalStocks, totalDamageTaken, durationFrames, actionFrames, frameData, followerFrameData, lCancelSuccesses, lCancelAttempts, stockPercents, inputCounts, defensiveOptions };
}

// ── Metadata parser ────────────────────────────────────────────────────────

interface PlayerMeta {
  connectCode: string;
  charId: number | null;
}

interface MetadataResult {
  players: Record<number, PlayerMeta>;
  timestamp: string;
}

function parseMetadata(data: Uint8Array): MetadataResult {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const rawLen = view.getInt32(11, false);

  // .slp layout: 15 bytes header + rawLen event stream + 10 bytes UBJSON key "U\x08metadata"
  const metaStart = 15 + rawLen + 10;
  // Strip top-level closing '}' at end
  const metaSlice = data.subarray(metaStart, data.byteLength - 1);

  let meta: Record<string, unknown>;
  try {
    const [value] = parseUbjson(metaSlice, 0);
    meta = value as Record<string, unknown>;
  } catch {
    return { players: {}, timestamp: "" };
  }

  const players: Record<number, PlayerMeta> = {};
  const playersData = meta.players as Record<string, unknown> | undefined;
  if (playersData) {
    for (const [portStr, pdata] of Object.entries(playersData)) {
      const port = parseInt(portStr, 10);
      const pd = pdata as Record<string, unknown>;
      const chars = pd.characters as Record<string, number> | undefined;

      // Primary character = the one played for the most frames
      let charId: number | null = null;
      if (chars && Object.keys(chars).length > 0) {
        const best = Object.entries(chars).reduce((a, b) => (b[1] > a[1] ? b : a));
        charId = parseInt(best[0], 10);
      }

      const names = pd.names as Record<string, string> | undefined;
      players[port] = {
        connectCode: names?.code ?? "",
        charId,
      };
    }
  }

  return {
    players,
    timestamp: (meta.startAt as string) ?? "",
  };
}

// ── Public API ─────────────────────────────────────────────────────────────

export interface ParsedGameRow {
  filename: string;
  filepath: string;
  timestamp: string;
  match_type: string;
  player_port: number;
  player_char_id: number;
  opponent_code: string;
  opponent_char_id: number;
  stage_id: number;
  result: string;
  duration_frames: number;
  match_id: string;
  // Live stats — not stored in DB, used for in-session display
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
}

const METHOD_GAME = 2;
const METHOD_NO_CONTEST = 7;

// ── Game Start header peek ─────────────────────────────────────────────────
//
// Everything below reads ONLY the Game Start (0x36) block, which Slippi writes the instant a
// game begins. The normal parse path takes connect codes from the `metadata` block instead —
// but that block lives at the very END of the file (byte ~3,000,000 of a 3 MB replay) and isn't
// written until the game finishes, which is why the opponent card used to appear only after
// game 1. Game Start carries the same codes at a fixed offset, so the opponent can be
// identified seconds into the match.
//
// Offsets are relative to the payload start (the byte after the 0x36 command byte) and were
// verified against 299 of Joey's real replays — 297 exact matches vs the metadata codes, the
// other 2 being noise in the verification regex rather than real disagreements.
const GS_CODE_BASE = 544;   // player 0's connect code field
const GS_CODE_STRIDE = 10;  // one 10-byte field per port
const GS_NAME_BASE = 420;   // player 0's netplay display name (their Slippi tag)
const GS_NAME_STRIDE = 31;
const GS_CHAR_BASE = 0x64;  // player 0's EXTERNAL character id
const GS_CHAR_STRIDE = 0x24;

export interface SlpHeaderInfo {
  match_id: string;
  match_type: string;
  player_port: number;
  opponent_port: number;
  opponent_code: string;
  opponent_tag: string;        // netplay display name, straight from the file (no API call)
  // EXTERNAL character ids, as stored in the file. Deliberately NOT converted here: this
  // module has no imports, and pulling in char-icons would create a cycle
  // (slp_parser → char-icons → parser → slp_parser) whose eagerly-built lookup tables
  // would initialise empty. Callers convert with externalToInternal().
  player_char_external: number;
  opponent_char_external: number;
  stage_id: number;
}

/** Decode one 10-byte Shift-JIS connect-code field. Slippi stores the '#' as a FULL-WIDTH
 *  '＃' (U+FF03) here — an ASCII '#' search over the header finds nothing, which is what
 *  makes these codes easy to miss. */
function decodeConnectCode(field: Uint8Array): string {
  let end = 0;
  while (end < field.length && field[end] !== 0) end++;
  if (end === 0) return "";
  const text = new TextDecoder("shift-jis").decode(field.subarray(0, end));
  return text.replace(/＃/g, "#").trim();
}

/** Decode a null-terminated Shift-JIS display-name field. Tags can contain Japanese
 *  characters, which is why the whole block is Shift-JIS rather than ASCII. */
function decodeName(field: Uint8Array): string {
  let end = 0;
  while (end < field.length && field[end] !== 0) end++;
  if (end === 0) return "";
  return new TextDecoder("shift-jis").decode(field.subarray(0, end)).trim();
}

/**
 * Read just the Game Start block and work out who we're playing, without parsing the
 * (still-growing) frame data. Returns null when the file isn't yet long enough, isn't a
 * supported mode, or doesn't contain the given connect code.
 *
 * `bytes` only needs to cover the header — a few KB is plenty.
 */
export function parseSlpHeader(bytes: Uint8Array, codes: string[]): SlpHeaderInfo | null {
  if (bytes.length < 64) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const eventsStart = 15;
  if (bytes[eventsStart] !== 0x35) return null;

  const epSize = bytes[eventsStart + 1];
  const pairCount = Math.floor((epSize - 1) / 3);
  let gameStartSize = 0;
  for (let i = 0; i < pairCount; i++) {
    const off = eventsStart + 2 + i * 3;
    if (off + 2 >= bytes.length) return null;
    if (bytes[off] === 0x36) gameStartSize = view.getUint16(off + 1, false);
  }
  if (gameStartSize === 0) return null;

  const pos = eventsStart + 1 + epSize;
  if (bytes[pos] !== 0x36) return null;
  const ps = pos + 1;
  // The block must be fully on disk before any of the fixed offsets can be trusted.
  if (ps + gameStartSize > bytes.length) return null;
  if (gameStartSize < GS_CODE_BASE + 4 * GS_CODE_STRIDE) return null;

  const nameAt = (port: number) =>
    decodeName(bytes.subarray(ps + GS_NAME_BASE + port * GS_NAME_STRIDE,
                              ps + GS_NAME_BASE + port * GS_NAME_STRIDE + GS_NAME_STRIDE));
  const charAt = (port: number) => bytes[ps + GS_CHAR_BASE + port * GS_CHAR_STRIDE];

  const codeAt = (port: number) =>
    decodeConnectCode(bytes.subarray(ps + GS_CODE_BASE + port * GS_CODE_STRIDE,
                                     ps + GS_CODE_BASE + port * GS_CODE_STRIDE + GS_CODE_STRIDE));

  const present: number[] = [];
  const byPort: Record<number, string> = {};
  for (let port = 0; port < 4; port++) {
    const c = codeAt(port);
    if (c) { present.push(port); byPort[port] = c; }
  }
  // Only 1v1 netplay is supported, same as the full parse.
  if (present.length !== 2) return null;

  const wanted = codes.map((c) => c.toUpperCase());
  const playerPort = present.find((p) => wanted.includes(byPort[p].toUpperCase()));
  if (playerPort === undefined) return null;
  const opponentPort = present.find((p) => p !== playerPort)!;

  // match_id: the "mode.<type>-<timestamp>-<n>" string inside the same block.
  let matchId = "";
  const limit = Math.min(ps + gameStartSize, bytes.length) - 4;
  for (let i = ps; i < limit; i++) {
    if (bytes[i] === 109 && bytes[i+1] === 111 && bytes[i+2] === 100 && bytes[i+3] === 101 && bytes[i+4] === 46) {
      let end = i;
      while (end < i + 60 && end < ps + gameStartSize && bytes[end] !== 0) end++;
      matchId = new TextDecoder().decode(bytes.subarray(i, end));
      break;
    }
  }
  if (!matchId) return null;

  return {
    match_id: matchId,
    match_type: matchId.split("-")[0].replace("mode.", ""),
    player_port: playerPort,
    opponent_port: opponentPort,
    opponent_code: byPort[opponentPort],
    opponent_tag: nameAt(opponentPort),
    player_char_external: charAt(playerPort),
    opponent_char_external: charAt(opponentPort),
    stage_id: gameStartSize >= 20 ? bytes[ps + 19] : -1,
  };
}

/**
 * Parse a raw .slp file's bytes and return the game row for the given
 * connect code. Returns an empty array if the file is not a ranked/unranked
 * match, the connect code is not in the game, or the result is ambiguous.
 */
export function parseSlpBytes(
  bytes: Uint8Array,
  filepath: string,
  connectCode: string
): ParsedGameRow[] {
  // Quick filter: check for "mode." string before full parse
  let hasModeStr = false;
  for (let i = 0; i < bytes.length - 4; i++) {
    if (bytes[i] === 109 && bytes[i+1] === 111 && bytes[i+2] === 100 && bytes[i+3] === 101 && bytes[i+4] === 46) {
      hasModeStr = true;
      break;
    }
  }
  if (!hasModeStr) return [];

  let stream: StreamResult;
  try {
    stream = parseEventStream(bytes);
  } catch {
    return [];
  }
  if (!stream.matchId) return [];

  // Parse match type from matchId (e.g. "mode.ranked-...")
  const matchTypeRaw = stream.matchId.split("-")[0]; // "mode.ranked"
  const match_type = matchTypeRaw.replace("mode.", ""); // "ranked", "unranked", etc.

  if (match_type !== "ranked" && match_type !== "unranked" && match_type !== "direct" ) return [];

  let meta: MetadataResult;
  try {
    meta = parseMetadata(bytes);
  } catch {
    return [];
  }

  const ports = Object.keys(meta.players).map(Number);
  if (ports.length < 2) return [];

  const cc = connectCode.toUpperCase();
  const playerPort = ports.find((p) => meta.players[p].connectCode.toUpperCase() === cc);
  if (playerPort === undefined) return [];

  const oppPort = ports.find((p) => p !== playerPort);
  if (oppPort === undefined) return [];

  const { gameEndMethod, lrasInitiator, finalStocks, durationFrames } = stream;

  let result: string;
  if (gameEndMethod === METHOD_GAME) {
    const ps = finalStocks[playerPort] ?? -1;
    const os = finalStocks[oppPort] ?? -1;
    if (ps > os) result = "win";
    else if (ps < os) result = "loss";
    else return []; // tied stocks — ambiguous, skip
  } else if (gameEndMethod === METHOD_NO_CONTEST) {
    if (lrasInitiator === playerPort) result = "lras_loss";
    else if (lrasInitiator >= 0) result = "lras_win";
    else return [];
  } else {
    return [];
  }

  const filename = filepath.split(/[/\\]/).pop() ?? filepath;

  const kills  = 4 - (stream.finalStocks[oppPort]    ?? 0);
  const deaths = 4 - (stream.finalStocks[playerPort] ?? 0);

  const convStats = computeConversionStats(
    playerPort, oppPort, stream.frameData, stream.totalDamageTaken, stream.followerFrameData
  );
  const winLoss: "win" | "loss" = (result === "win" || result === "lras_win") ? "win" : "loss";
  const advStats = computeAdvancedStats(playerPort, oppPort, stream.frameData, winLoss, stream.stageId, stream.followerFrameData);

  return [{
    filename,
    filepath,
    timestamp: meta.timestamp,
    match_type,
    player_port: playerPort,
    player_char_id: meta.players[playerPort].charId ?? -1,
    opponent_code: meta.players[oppPort].connectCode,
    opponent_char_id: meta.players[oppPort].charId ?? -1,
    stage_id: stream.stageId,
    result,
    duration_frames: durationFrames,
    match_id: stream.matchId,
    kills,
    deaths,
    openings_per_kill:  convStats.openings_per_kill,
    damage_per_opening: convStats.damage_per_opening,
    neutral_win_ratio:  convStats.neutral_win_ratio,
    counter_hit_rate:   convStats.counter_hit_rate,
    opening_conversion_rate: convStats.opening_conversion_rate,
    inputs_per_minute: (() => {
      const inputs = stream.inputCounts[playerPort] ?? 0;
      const mins   = stream.durationFrames / 3600;
      return mins > 0 ? Math.round(inputs / mins) : null;
    })(),
    l_cancel_ratio: (() => {
      const attempts  = stream.lCancelAttempts[playerPort]  ?? 0;
      const successes = stream.lCancelSuccesses[playerPort] ?? 0;
      return attempts > 0 ? successes / attempts : null;
    })(),
    avg_kill_percent: (() => {
      const p = convStats.attributedKillPercents;
      return p.length > 0 ? p.reduce((a, b) => a + b, 0) / p.length : null;
    })(),
    avg_death_percent: (() => {
      const p = convStats.attributedDeathPercents;
      return p.length > 0 ? p.reduce((a, b) => a + b, 0) / p.length : null;
    })(),
    defensive_option_rate: (() => {
      const opts = stream.defensiveOptions[playerPort] ?? 0;
      const mins = stream.durationFrames / 3600;
      return mins > 0 ? opts / mins : null;
    })(),
    stage_control_ratio:    advStats.stage_control_ratio,
    lead_maintenance_rate:  advStats.lead_maintenance_rate,
    tech_chase_rate:        advStats.tech_chase_rate,
    edgeguard_success_rate: advStats.edgeguard_success_rate,
    hit_advantage_rate:     advStats.hit_advantage_rate,
    recovery_success_rate:  advStats.recovery_success_rate,
    avg_stock_duration:     advStats.avg_stock_duration,
    respawn_defense_rate:   advStats.respawn_defense_rate,
    comeback_rate:          advStats.comeback_rate,
    wavedash_miss_rate:     advStats.wavedash_miss_rate,
  }];
}

/**
 * Parse once, return one game row per matching code. Used for multi-code scans
 * so the event stream and metadata are not re-parsed for each linked code.
 */
export function parseSlpBytesMultiCode(
  bytes: Uint8Array,
  filepath: string,
  codes: string[]
): { code: string; game: ParsedGameRow }[] {
  let hasModeStr = false;
  for (let i = 0; i < bytes.length - 4; i++) {
    if (bytes[i] === 109 && bytes[i+1] === 111 && bytes[i+2] === 100 && bytes[i+3] === 101 && bytes[i+4] === 46) {
      hasModeStr = true;
      break;
    }
  }
  if (!hasModeStr) return [];

  let stream: StreamResult;
  try { stream = parseEventStream(bytes); } catch { return []; }
  if (!stream.matchId) return [];

  const matchTypeRaw = stream.matchId.split("-")[0];
  const match_type = matchTypeRaw.replace("mode.", "");
  if (match_type !== "ranked" && match_type !== "unranked" && match_type !== "direct" ) return [];

  let meta: MetadataResult;
  try { meta = parseMetadata(bytes); } catch { return []; }

  const ports = Object.keys(meta.players).map(Number);
  if (ports.length < 2) return [];

  const filename = filepath.split(/[/\\]/).pop() ?? filepath;
  const out: { code: string; game: ParsedGameRow }[] = [];

  for (const connectCode of codes) {
    const cc = connectCode.toUpperCase();
    const playerPort = ports.find((p) => meta.players[p].connectCode.toUpperCase() === cc);
    if (playerPort === undefined) continue;

    const oppPort = ports.find((p) => p !== playerPort);
    if (oppPort === undefined) continue;

    const { gameEndMethod, lrasInitiator, finalStocks, durationFrames } = stream;

    let result: string;
    if (gameEndMethod === METHOD_GAME) {
      const ps = finalStocks[playerPort] ?? -1;
      const os = finalStocks[oppPort] ?? -1;
      if (ps > os) result = "win";
      else if (ps < os) result = "loss";
      else continue;
    } else if (gameEndMethod === METHOD_NO_CONTEST) {
      if (lrasInitiator === playerPort) result = "lras_loss";
      else if (lrasInitiator >= 0) result = "lras_win";
      else continue;
    } else {
      continue;
    }

    const kills  = 4 - (finalStocks[oppPort]    ?? 0);
    const deaths = 4 - (finalStocks[playerPort] ?? 0);
    const convStats = computeConversionStats(playerPort, oppPort, stream.frameData, stream.totalDamageTaken, stream.followerFrameData);
    const winLoss: "win" | "loss" = (result === "win" || result === "lras_win") ? "win" : "loss";
    const advStats = computeAdvancedStats(playerPort, oppPort, stream.frameData, winLoss, stream.stageId, stream.followerFrameData);

    out.push({
      code: connectCode,
      game: {
        filename,
        filepath,
        timestamp: meta.timestamp,
        match_type,
        player_port: playerPort,
        player_char_id: meta.players[playerPort].charId ?? -1,
        opponent_code: meta.players[oppPort].connectCode,
        opponent_char_id: meta.players[oppPort].charId ?? -1,
        stage_id: stream.stageId,
        result,
        duration_frames: durationFrames,
        match_id: stream.matchId,
        kills,
        deaths,
        openings_per_kill:        convStats.openings_per_kill,
        damage_per_opening:       convStats.damage_per_opening,
        neutral_win_ratio:        convStats.neutral_win_ratio,
        counter_hit_rate:         convStats.counter_hit_rate,
        opening_conversion_rate:  convStats.opening_conversion_rate,
        inputs_per_minute: (() => {
          const inputs = stream.inputCounts[playerPort] ?? 0;
          const mins   = durationFrames / 3600;
          return mins > 0 ? Math.round(inputs / mins) : null;
        })(),
        l_cancel_ratio: (() => {
          const attempts  = stream.lCancelAttempts[playerPort]  ?? 0;
          const successes = stream.lCancelSuccesses[playerPort] ?? 0;
          return attempts > 0 ? successes / attempts : null;
        })(),
        avg_kill_percent: (() => {
          const p = convStats.attributedKillPercents;
          return p.length > 0 ? p.reduce((a, b) => a + b, 0) / p.length : null;
        })(),
        avg_death_percent: (() => {
          const p = convStats.attributedDeathPercents;
          return p.length > 0 ? p.reduce((a, b) => a + b, 0) / p.length : null;
        })(),
        defensive_option_rate: (() => {
          const opts = stream.defensiveOptions[playerPort] ?? 0;
          const mins = durationFrames / 3600;
          return mins > 0 ? opts / mins : null;
        })(),
        stage_control_ratio:    advStats.stage_control_ratio,
        lead_maintenance_rate:  advStats.lead_maintenance_rate,
        tech_chase_rate:        advStats.tech_chase_rate,
        edgeguard_success_rate: advStats.edgeguard_success_rate,
        hit_advantage_rate:     advStats.hit_advantage_rate,
        recovery_success_rate:  advStats.recovery_success_rate,
        avg_stock_duration:     advStats.avg_stock_duration,
        respawn_defense_rate:   advStats.respawn_defense_rate,
        comeback_rate:          advStats.comeback_rate,
        wavedash_miss_rate:     advStats.wavedash_miss_rate,
      },
    });
  }

  return out;
}

// ── Benchmark parity ───────────────────────────────────────────────────────

/** The benchmarked stats — what `scripts/parse_hf_replays.py` must compute identically, since a
 *  player's value is percentile-scored against the distribution that script produces. */
export const PARITY_STATS = [
  "neutral_win_ratio", "opening_conversion_rate", "stage_control_ratio",
  "openings_per_kill", "damage_per_opening", "avg_kill_percent",
  "edgeguard_success_rate", "tech_chase_rate",
  "avg_death_percent", "recovery_success_rate", "avg_stock_duration", "respawn_defense_rate",
] as const;

/**
 * Per-port benchmarked stats for any 1v1 replay, with none of the connect-code / match-mode
 * gating the app's ingest path applies — public tournament replays carry neither. Exists so the
 * parity test (`scripts/test_parity.py`) can hold the benchmark script to this parser's numbers.
 * Win/loss is by final stocks, which only feeds the absolute lead/comeback stats (not compared).
 */
export function computeParityStats(bytes: Uint8Array): { port: number; stats: Record<string, number | null> }[] {
  const stream = parseEventStream(bytes);
  const ports = Object.keys(stream.frameData).map(Number);
  if (ports.length !== 2) return [];
  return ports.map((port) => {
    const opp = ports.find((p) => p !== port)!;
    const conv = computeConversionStats(port, opp, stream.frameData, stream.totalDamageTaken, stream.followerFrameData);
    const won  = (stream.finalStocks[port] ?? 0) > (stream.finalStocks[opp] ?? 0) ? "win" : "loss";
    const adv  = computeAdvancedStats(port, opp, stream.frameData, won, stream.stageId, stream.followerFrameData);
    const mean = (xs: number[]) => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    const { attributedKillPercents, attributedDeathPercents, ...convRates } = conv;
    const all: Record<string, number | null> = {
      ...convRates, ...adv,
      avg_kill_percent:  mean(attributedKillPercents),
      avg_death_percent: mean(attributedDeathPercents),
    };
    return { port, stats: Object.fromEntries(PARITY_STATS.map((k) => [k, all[k] ?? null])) };
  });
}
