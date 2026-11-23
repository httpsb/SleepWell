"""Tests for night-structure insights, using SYNTHETIC fixtures built here only."""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import bcg_pipeline as bp  # noqa: E402
from night_insights import analyse_night, dur  # noqa: E402

FS = 25.0
START = 1_761_922_800  # 2025-10-31 15:00 UTC = 23:00 in Asia/Shanghai


def make_night(seed=0, awake=True, oob=True):
    """Empty bed 20 min, 30 min restless settling, calm night with a few position changes,
    an optional 30-min restless bout at ~2:30, an optional 10-min empty bed at ~4:00,
    restless final 40 min, then empty bed 15 min. Total 8 h."""
    rng = np.random.default_rng(seed)
    n = int(8 * 3600 * FS)
    t = np.arange(n) / FS
    x = 0.5 * np.sin(2 * np.pi * 1.1 * t) + 0.05 * rng.standard_normal(n)

    def burst(s, d):
        i, j = int(s * FS), int((s + d) * FS)
        x[i:j] += 6 * rng.standard_normal(j - i)

    def empty(a, b):
        i, j = int(a * FS), int(b * FS)
        x[i:j] = 0.002 * rng.standard_normal(j - i)

    for s in range(20 * 60, 50 * 60, 45):          # settling: frequent movement
        burst(s, 10)
    for s in range(80 * 60, 7 * 3600, 40 * 60):    # occasional position changes
        burst(s, 6)
    if awake:
        for s in range(150 * 60, 180 * 60, 30):    # 2:30 into the night, 30 min restless
            burst(s, 12)
    for s in range(int(7.1 * 3600), int(7.75 * 3600), 50):  # restless near morning
        burst(s, 10)
    empty(0, 20 * 60)
    if oob:
        empty(240 * 60, 250 * 60)
    empty(int(7.75 * 3600), n / FS)
    return t, x


def run(tmp_path, **kw):
    t, x = make_night(**kw)
    p = tmp_path / "night.csv"
    pd.DataFrame({"timestamp": (START + t) * 1000, "BCG": x}).to_csv(p, index=False)
    rec = bp.load_recording(p, None, None, None)
    return bp.process(rec, bp.Params(), tz="Asia/Shanghai")["night"]


def kinds(n):
    return [i["kind"] for i in n["insights"]]


def test_full_night_structure(tmp_path):
    n = run(tmp_path)
    assert n["available"]
    assert abs(n["bed_start_min"] - 20) <= 1
    assert abs(n["bed_end_min"] - 465) <= 1
    m = n["metrics"]
    assert 20 <= m["settling_time_min"] <= 40
    assert m["out_of_bed_min"] == 10
    # settles ~50 min in, last quiet stretch ends ~425; minus ~32 awake and 10 out of bed
    assert 320 <= m["estimated_sleep_min"] <= 350
    assert n["clock"]["bed"] == "11:20 PM" and n["clock"]["up"] == "6:45 AM"
    assert m["possibly_awake_periods"] == 1
    a = next(i for i in n["insights"] if i["kind"] == "possibly_awake")
    assert 145 <= a["start_min"] <= 156 and 176 <= a["end_min"] <= 186
    assert "may have been awake" in a["text"]
    assert {"time_in_bed", "settling", "settled", "out_of_bed", "heavy_morning"} <= set(kinds(n))
    assert "no_disruption" not in kinds(n)


def test_clock_times_use_time_zone(tmp_path):
    n = run(tmp_path)
    first = n["insights"][0]["text"]
    assert "11:20 PM" in first and "6:45 AM" in first, first
    assert n["utc_offset_minutes"] == 480


def test_calm_night_says_no_disruption(tmp_path):
    n = run(tmp_path, awake=False, oob=False)
    assert n["metrics"]["possibly_awake_periods"] == 0
    assert "no_disruption" in kinds(n)


def test_language_stays_cautious(tmp_path):
    text = " ".join(i["text"] for i in run(tmp_path)["insights"]).lower()
    for banned in ("deep sleep", "rem", "insomnia", "score", "disorder", "you slept badly", "light sleep"):
        assert banned not in text.replace("remain", ""), banned


def test_not_enough_presence():
    tl = {"bin_seconds": 60, "movement_fraction": [0] * 100, "low_signal_fraction": [1] * 100, "gap_fraction": [0] * 100}
    assert analyse_night(tl)["available"] is False


def test_relative_times_without_timestamps():
    mv = [0.0] * 300
    tl = {"bin_seconds": 60, "movement_fraction": mv, "low_signal_fraction": [0] * 300, "gap_fraction": [0] * 300}
    n = analyse_night(tl)
    assert "during this recording" in n["insights"][0]["text"]


def test_dur():
    assert dur(25) == "25 min" and dur(60) == "1h" and dur(445) == "7h 25m"
