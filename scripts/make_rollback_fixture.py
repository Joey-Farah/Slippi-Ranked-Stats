"""Build scripts/parity_fixtures/rollback_resend.slp: a public fixture with rollback re-sends.

Netplay replays repeat frames: when a remote input arrives late, Slippi rewinds and re-writes the
frames it had predicted, so the raw event stream runs backwards. The other fixtures are console
replays from erickfm/slippi-public-dataset-v3.7 with no rollbacks at all, so nothing caught the
benchmark scanner walking that raw stream as the timeline (fixed 2026-12-09, `read_game`), or the
app banking a stock's damage twice when a rollback replayed the death.

Real netplay replays carry connect codes, so instead this re-inserts copies of a few frame ranges
of a public v3.7 replay (Slippi 3.9 — peppi rejects rollbacks before 2.2, when rollback
netplay didn't exist yet), exactly where a rollback would put them, one of them straddling a
stock loss. The copies are byte-identical, so a parser that keeps one copy of each frame must
produce EXACTLY the source fixture's stats — `test_parity.py` pins that. Identical copies don't
test "last copy wins" (only that duplicates are dropped and the timeline is re-ordered); that
rule is the slippi-js / app semantics and `read_game` documents it.

    .venv/Scripts/python.exe scripts/make_rollback_fixture.py
"""
import os
import struct

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "parity_fixtures")
SOURCE = "rollback_source.slp"   # v3.7 "FALCO/21_55_18 Fox + Falco (FD).slp", Slippi 3.9.0
OUT = "rollback_resend.slp"

# (first, last) frame of each re-sent range. The first two straddle stock losses (first player at
# 2098, second at 4352); the third is mid-stock.
ROLLBACKS = [(2091, 2100), (4346, 4354), (5000, 5006)]

FRAME_CMDS = {0x37, 0x38, 0x3A, 0x3B, 0x3C}   # pre, post, frame start, item, bookend: frame at +0


def events(raw: bytes):
    """(offset, length, frame-or-None) for every event in the raw stream."""
    assert raw[0] == 0x35, "event stream must start with Event Payloads"
    sizes = {0x35: raw[1]}
    for i in range(2, 1 + raw[1], 3):
        sizes[raw[i]] = struct.unpack(">H", raw[i + 1:i + 3])[0]
    out, pos = [], 0
    while pos < len(raw):
        cmd = raw[pos]
        n = 1 + sizes[cmd]
        frame = struct.unpack(">i", raw[pos + 1:pos + 5])[0] if cmd in FRAME_CMDS else None
        out.append((pos, n, frame))
        pos += n
    return out


def main():
    data = open(os.path.join(DIR, SOURCE), "rb").read()
    assert data[:11] == b"{U\x03raw[$U#l", "unexpected .slp header"
    raw_len = struct.unpack(">I", data[11:15])[0]
    raw = data[15:15 + raw_len]
    evs = events(raw)

    # Latest range first, so earlier insertion points keep their offsets.
    for first, last in sorted(ROLLBACKS, reverse=True):
        idx = [i for i, (_, _, f) in enumerate(evs) if f is not None and first <= f <= last]
        assert idx == list(range(idx[0], idx[-1] + 1)), f"frames {first}-{last} aren't contiguous"
        start = evs[idx[0]][0]
        end = evs[idx[-1]][0] + evs[idx[-1]][1]
        raw = raw[:end] + raw[start:end] + raw[end:]
        evs = events(raw)

    out = data[:11] + struct.pack(">I", len(raw)) + raw + data[15 + raw_len:]
    with open(os.path.join(DIR, OUT), "wb") as fh:
        fh.write(out)
    print(f"wrote {OUT}: {len(ROLLBACKS)} re-sent ranges, +{len(raw) - raw_len} bytes")


if __name__ == "__main__":
    main()
