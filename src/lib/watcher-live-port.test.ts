import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { get } from "svelte/store";

/**
 * The watcher's game-start path, driven through a real `startWatcher` with Tauri's fs watcher
 * and the header parser mocked out.
 *
 * Why: the overlay's input viewer draws the controller in the USER's port, learned from the
 * replay's Game Start block. In netplay both players' pads are in Melee's memory and both read
 * as plugged in, so losing that port mid-game silently puts the OPPONENT's inputs back on
 * stream - the exact bug a user reported. These pin that the port arrives at game start and
 * survives for as long as the run is live.
 */

beforeAll(() => {
  if (typeof globalThis.localStorage === "undefined") {
    const mem = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
    };
  }
});

// The fs watcher's callback, captured so the test can play Slippi creating a replay.
let fsHandler: ((event: any) => void) | null = null;
// What the next Game Start block "says".
let nextHead: any = null;

vi.mock("@tauri-apps/plugin-fs", () => ({
  watch: vi.fn(async (_dir: string, cb: (e: any) => void) => {
    fsHandler = cb;
    return () => {};
  }),
  readFile: vi.fn(async () => new Uint8Array(0)),
}));
vi.mock("./slp_parser", async (orig) => ({
  ...(await orig<typeof import("./slp_parser")>()),
  parseSlpHeader: vi.fn(() => nextHead),
}));
// Games still in progress: the game-end parse has nothing to say yet.
vi.mock("./parser", async (orig) => ({
  ...(await orig<typeof import("./parser")>()),
  parseSlpFile: vi.fn(async () => []),
}));
vi.mock("./api", async (orig) => ({
  ...(await orig<typeof import("./api")>()),
  fetchRatingSnapshot: vi.fn(() => Promise.reject(new Error("offline in tests"))),
}));
vi.mock("./telemetry", () => ({ pingTelemetry: vi.fn() }));
vi.mock("./db", async (orig) => ({
  ...(await orig<typeof import("./db")>()),
  getGamesVsOpponent: vi.fn(async () => []),
  getMatchStartTime: vi.fn(async () => null),
  insertSnapshot: vi.fn(async () => {}),
  insertSeason: vi.fn(async () => {}),
  getSnapshots: vi.fn(async () => []),
  getSeasons: vi.fn(async () => []),
}));

const fakeDb = { select: vi.fn(async () => []), execute: vi.fn(async () => ({})) } as any;

const RUN = "mode.unranked-2026-12-01T20:00:00.00-0";

function header(matchId: string, playerPort: number) {
  return {
    match_id: matchId,
    match_type: matchId.split("-")[0].replace("mode.", ""),
    player_port: playerPort,
    opponent_port: playerPort === 0 ? 1 : 0,
    opponent_code: "FUDG#228",
    opponent_tag: "Fudgesicle",
    player_char_external: 2,
    opponent_char_external: 20,
    stage_id: 31,
  };
}

/** Slippi creates a new replay file: a game just started. */
async function gameStarts(head: ReturnType<typeof header>, n: number) {
  nextHead = head;
  fsHandler!({ type: { create: { kind: "file" } }, paths: [`C:/Slippi/Game_${n}.slp`] });
  // Let the peek's async read + opponent lookup settle without moving the clock much.
  await vi.advanceTimersByTimeAsync(10);
}

describe("watcher — the user's port for the input viewer", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    const { activeSet, livePlayerPort } = await import("./store");
    activeSet.set(null);
    livePlayerPort.set(null);
    const { startWatcher } = await import("./watcher");
    await startWatcher("C:/Slippi", "JOEY#870", fakeDb);
  });

  afterEach(async () => {
    const { stopWatcher } = await import("./watcher");
    await stopWatcher();
    vi.useRealTimers();
  });

  it("records the user's port the moment a game starts", async () => {
    const { overlayPlayerPort } = await import("./store");
    await gameStarts(header(RUN, 1), 1);
    expect(get(overlayPlayerPort)).toBe(1);
  });

  it("keeps it through a later game of a long unranked run", async () => {
    // Game 1 starts. Players then sit in menus long enough that game 2 STARTS ten minutes on
    // and runs past the 15-minute mark. A new game is activity: the run must still be live,
    // or the viewer falls back to the first plugged port - the opponent's.
    const { overlayPlayerPort, activeSet } = await import("./store");
    await gameStarts(header(RUN, 1), 1);
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    await gameStarts(header(RUN, 1), 2);
    await vi.advanceTimersByTimeAsync(8 * 60 * 1000);

    expect(get(activeSet)?.match_id).toBe(RUN);
    expect(get(overlayPlayerPort)).toBe(1);
  });
});
