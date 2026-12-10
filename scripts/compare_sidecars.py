"""Compare per-stat distributions between two StatsDB sidecars on the SAME games.

    .venv/Scripts/python.exe scripts/compare_sidecars.py scripts/raw_stats_v3.sqlite scripts/raw_stats_v4.sqlite

Joins on (filename, port), so it only measures what the parser change did, not a different mix
of games. Read-only on both files. Written for the v4 rescan pilot (2026-12-09): v4 dedups
rollback frames and changes edgeguard/recovery trips, so those two stats should move a lot and
the rest by whatever the rollback pollution was worth.
"""
import sqlite3
import sys

import numpy as np

sys.path.insert(0, __import__("os").path.dirname(__file__))
from parse_hf_replays import STAT_KEYS  # noqa: E402


def main():
    old_path, new_path = sys.argv[1], sys.argv[2]
    con = sqlite3.connect(f"file:{new_path}?mode=ro", uri=True)
    con.execute(f"ATTACH 'file:{old_path}?mode=ro' AS old")
    cols = ", ".join(f'n."{k}", o."{k}"' for k in STAT_KEYS)
    rows = con.execute(f"""
        SELECT n.source, {cols} FROM games n
        JOIN old.games o ON o.filename = n.filename AND o.port = n.port
    """).fetchall()
    print(f"{len(rows):,} player-games in both  (sources: "
          f"{sorted(set(r[0] for r in rows))})\n")
    print(f"{'stat':26s} {'old mean':>9s} {'new mean':>9s} {'old p50':>8s} {'new p50':>8s} "
          f"{'changed':>8s}")
    for i, k in enumerate(STAT_KEYS):
        pairs = [(r[1 + 2 * i], r[2 + 2 * i]) for r in rows]
        both = np.array([(n, o) for n, o in pairs if n is not None and o is not None], float)
        if len(both) == 0:
            continue
        new, old = both[:, 0], both[:, 1]
        changed = np.mean(np.abs(new - old) > np.maximum(1e-3, 0.01 * np.abs(old)))
        print(f"{k:26s} {old.mean():9.3f} {new.mean():9.3f} {np.median(old):8.3f} "
              f"{np.median(new):8.3f} {100 * changed:7.1f}%")


if __name__ == "__main__":
    main()
