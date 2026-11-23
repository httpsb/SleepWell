"""Tests for the BCG pipeline.

These use SYNTHETIC test fixtures built inside the tests (a heartbeat-like
oscillation plus injected bursts at known times). They check that the code does
what it says; they are never shipped to the app or presented as research data.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import bcg_pipeline as bp  # noqa: E402

FS = 50.0


def synth(hours=3.0, bursts=(), nan_span=None, seed=0):
    rng = np.random.default_rng(seed)
    n = int(hours * 3600 * FS)
    t = np.arange(n) / FS
    x = 0.5 * np.sin(2 * np.pi * 1.1 * t) + 0.05 * rng.standard_normal(n)
    for start_s, dur_s in bursts:
        i, j = int(start_s * FS), int((start_s + dur_s) * FS)
        x[i:j] += 6 * rng.standard_normal(j - i)
    if nan_span:
        i, j = int(nan_span[0] * FS), int(nan_span[1] * FS)
        x[i:j] = np.nan
    return t, x


def write_csv(tmp_path, t, x, name="P01_night1.csv", epoch=True):
    ts = (1_700_000_000 + t) * 1000 if epoch else t
    p = tmp_path / name
    pd.DataFrame({"timestamp": ts, "BCG": x}).to_csv(p, index=False)
    return p


def run(path, **kw):
    rec = bp.load_recording(path, None, None, None)
    return bp.process(rec, bp.Params(**kw))


def test_detects_injected_bursts(tmp_path):
    bursts = [(1800, 8), (3600, 6), (7200, 10), (9000, 5)]
    t, x = synth(bursts=bursts)
    r = run(write_csv(tmp_path, t, x))
    eps = r["movement_episodes"]
    assert len(eps) == len(bursts)
    for (s, d), e in zip(bursts, eps):
        assert e["start_s"] <= s + 2 and e["end_s"] >= s + d - 2


def test_quiet_recording_has_no_episodes(tmp_path):
    t, x = synth()
    r = run(write_csv(tmp_path, t, x))
    assert r["movement_episodes"] == []
    assert r["observations"][0].startswith("No movement-related")


def test_sampling_rate_and_duration_inferred(tmp_path):
    t, x = synth(hours=2.5)
    r = run(write_csv(tmp_path, t, x))
    assert abs(r["sampling_frequency_hz"] - FS) < 0.01
    assert abs(r["recording_duration_seconds"] / 3600 - 2.5) < 0.01
    assert r["start_timestamp"].startswith("2023-11-14")


def test_nan_gap_reported_not_invented(tmp_path):
    t, x = synth(nan_span=(1000, 1600))
    r = run(write_csv(tmp_path, t, x))
    assert r["quality"]["non_finite_samples"] == int(600 * FS)
    assert r["quality"]["completeness_pct"] < 100
    # the long NaN run must not be counted as movement
    assert all(not (1000 <= e["start_s"] <= 1600) for e in r["movement_episodes"])
    assert max(r["timeline"]["gap_fraction"]) > 0.9


def test_concentration_observation(tmp_path):
    bursts = [(7600 + 400 * i, 6) for i in range(7)] + [(600, 6)]
    t, x = synth(bursts=bursts)
    r = run(write_csv(tmp_path, t, x))
    assert "final third" in r["observations"][0]


def test_no_forbidden_language(tmp_path):
    t, x = synth(bursts=[(1800, 8)])
    r = run(write_csv(tmp_path, t, x))
    text = " ".join(r["observations"]).lower()
    for word in ("deep sleep", " rem ", "awakening", "sleep score", "slept badly", "mood", "tired"):
        assert word not in text


def test_every_feature_has_method_and_provenance(tmp_path):
    t, x = synth(bursts=[(1800, 8)])
    r = run(write_csv(tmp_path, t, x))
    for f in r["features"]:
        assert f["method"] and f["unit"]
        assert f["provenance"]["source_type"] == "computed_feature"
    assert r["provenance"]["source_type"] == "research_dataset"


def test_ambiguous_columns_raise(tmp_path):
    p = tmp_path / "x.csv"
    pd.DataFrame({"a": [1.0] * 100, "b": [2.0] * 100}).to_csv(p, index=False)
    with pytest.raises(bp.PipelineError):
        bp.load_recording(p, None, None, None)


def test_requires_fs_without_timestamps(tmp_path):
    p = tmp_path / "x.csv"
    pd.DataFrame({"BCG": np.zeros(1000)}).to_csv(p, index=False)
    with pytest.raises(bp.PipelineError):
        bp.load_recording(p, None, None, None)


def test_cli_writes_json(tmp_path):
    t, x = synth(hours=2.2, bursts=[(1800, 8)])
    p = write_csv(tmp_path, t, x)
    out = tmp_path / "features.json"
    bp.main(["process", str(p), "-o", str(out)])
    data = json.loads(out.read_text())
    assert data["recordings"][0]["source_file"] == p.name
    assert data["errors"] == []
