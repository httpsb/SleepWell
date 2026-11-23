#!/usr/bin/env python3
"""
SleepWell BCG processing pipeline
=================================

Turns one or more overnight BCG CSV files from the Beijing Sport University
dataset (Scientific Data, 2024, doi:10.1038/s41597-024-03950-5;
figshare article 26013157) into a small JSON file the SleepWell app can load.

Scientific-integrity rules this script follows (PRD sections 8, 15):
  * It never invents values. Every number in the output is computed from the
    input file, and every feature records its method and parameters.
  * Movement-related activity is detected with a simple, documented amplitude
    method. It is EXPLORATORY: it has not been validated against reference
    actigraphy or PSG, so episodes are never called "awakenings" and stable
    periods are never called "deep sleep".
  * No mood, emotion, sleep-quality score or sleep stage is produced.

Usage
-----
    python scripts/bcg_pipeline.py inspect  path/to/file.csv
    python scripts/bcg_pipeline.py process  path/to/*.csv -o data/processed/features.json \
        [--signal-col BCG] [--time-col timestamp] [--fs 125] [--plot-dir data/processed/plots]

Run `inspect` first: it prints the columns, dtypes, inferred sampling rate and
duration so you can confirm which column holds the BCG signal before processing.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from dataclasses import dataclass, asdict, field
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import signal as sps

from night_insights import NightParams, analyse_night

SCHEMA_VERSION = "1.0"
DATASET_ID = "bsu-bcg-2024"
DATASET_CITATION = (
    "A ballistocardiogram dataset with reference sensor signals in long-term natural "
    "sleep environments. Scientific Data (2024). doi:10.1038/s41597-024-03950-5. "
    "Data: figshare article 26013157."
)


# --------------------------------------------------------------------------- #
# Configuration (every parameter is exported with the results)
# --------------------------------------------------------------------------- #
@dataclass
class Params:
    highpass_hz: float = 0.5          # removes slow baseline drift before windowing
    filter_order: int = 2             # Butterworth, applied forward-backward (zero phase)
    window_s: float = 2.0             # analysis window for amplitude (std) estimates
    mad_k: float = 6.0                # movement threshold = median + k * 1.4826 * MAD
    low_signal_ratio: float = 0.05    # window std below ratio * median std => low signal
    merge_gap_s: float = 10.0         # movement windows closer than this merge into one episode
    min_stable_min: float = 10.0      # shortest run counted as a "period of stable signal"
    max_interp_gap_s: float = 1.0     # NaN runs up to this long are interpolated; longer = gap
    timeline_bin_s: int = 60          # resolution of the timeline exported to the app


class PipelineError(ValueError):
    """Raised for files that cannot be processed honestly."""


# --------------------------------------------------------------------------- #
# Loading and validation
# --------------------------------------------------------------------------- #
TIME_NAME = re.compile(r"(time|timestamp|date|^t$|^ts$)", re.I)
BCG_NAME = re.compile(r"bcg|piezo|signal|raw", re.I)


def _parse_time(col: pd.Series) -> tuple[np.ndarray, str]:
    """Return seconds-from-epoch (float) or seconds-from-start and a note on how it was read."""
    if pd.api.types.is_numeric_dtype(col):
        v = col.to_numpy(dtype="float64")
        med = np.nanmedian(np.abs(v))
        if med > 1e17:
            return v / 1e9, "numeric epoch nanoseconds"
        if med > 1e14:
            return v / 1e6, "numeric epoch microseconds"
        if med > 1e11:
            return v / 1e3, "numeric epoch milliseconds"
        if med > 1e8:
            return v, "numeric epoch seconds"
        return v, "numeric seconds (relative, no calendar date)"
    parsed = pd.to_datetime(col, errors="coerce", utc=True)
    if parsed.isna().mean() > 0.01:
        raise PipelineError(f"Could not parse timestamps in column '{col.name}'")
    sample = str(col.dropna().iloc[0])
    if re.search(r"(Z|[+-]\d{2}:?\d{2})$", sample.strip()):
        return parsed.astype("int64").to_numpy() / 1e9, "datetime strings with time zone"
    return parsed.astype("int64").to_numpy() / 1e9, "datetime strings without zone (read as local wall-clock time)"


def load_recording(path: Path, signal_col: str | None, time_col: str | None,
                   fs: float | None) -> dict:
    if not path.exists():
        raise PipelineError(f"File not found: {path}")
    df = pd.read_csv(path, low_memory=False)
    if df.empty:
        raise PipelineError(f"{path.name} has no rows")

    cols = list(df.columns)
    if time_col is None:
        time_col = next((c for c in cols if TIME_NAME.search(str(c))), None)
    elif time_col not in cols:
        raise PipelineError(f"time column '{time_col}' not in {cols}")

    if signal_col is None:
        numeric = [c for c in cols if c != time_col and pd.api.types.is_numeric_dtype(df[c])]
        named = [c for c in numeric if BCG_NAME.search(str(c))]
        if len(named) == 1:
            signal_col = named[0]
        elif len(numeric) == 1:
            signal_col = numeric[0]
        else:
            raise PipelineError(
                f"Cannot tell which column is the BCG signal in {cols}. "
                "Run `inspect` and pass --signal-col.")
    elif signal_col not in cols:
        raise PipelineError(f"signal column '{signal_col}' not in {cols}")

    x = pd.to_numeric(df[signal_col], errors="coerce").to_numpy(dtype="float64")
    notes = []
    t = None
    if time_col is not None:
        t, how = _parse_time(df[time_col])
        notes.append(f"timestamps read from '{time_col}' as {how}")
        if np.any(np.diff(t[np.isfinite(t)]) < 0):
            raise PipelineError("timestamps are not monotonically increasing")
        dt = np.diff(t[np.isfinite(t)])
        dt = dt[dt > 0]
        fs_est = 1.0 / float(np.median(dt)) if dt.size else None
        if fs is None:
            if fs_est is None:
                raise PipelineError("cannot infer sampling rate; pass --fs")
            fs = fs_est
            notes.append(f"sampling rate inferred from median timestamp step: {fs:.3f} Hz")
        elif fs_est and abs(fs_est - fs) / fs > 0.02:
            notes.append(f"WARNING: --fs {fs} differs from timestamp-implied {fs_est:.3f} Hz")
    elif fs is None:
        raise PipelineError("no timestamp column found; pass --fs (sampling rate in Hz)")
    else:
        notes.append("no timestamp column; times are relative to the first sample")

    return {"path": path, "x": x, "t": t, "fs": float(fs),
            "signal_col": signal_col, "time_col": time_col, "notes": notes,
            "time_is_epoch": bool(t is not None and np.nanmedian(np.abs(t)) > 1e8),
            "naive_local": any("without zone" in n for n in notes)}


# --------------------------------------------------------------------------- #
# Processing
# --------------------------------------------------------------------------- #
def _runs(mask: np.ndarray) -> list[tuple[int, int]]:
    """Start/end (exclusive) index pairs of True runs."""
    if mask.size == 0:
        return []
    m = np.concatenate([[False], mask, [False]]).astype(int)
    d = np.diff(m)
    return list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1)))


def quality_and_clean(x: np.ndarray, t: np.ndarray | None, fs: float, p: Params):
    n = x.size
    finite = np.isfinite(x)
    q = {"n_samples": int(n), "non_finite_samples": int((~finite).sum()),
         "completeness_pct": round(100 * finite.mean(), 2)}

    gap_mask = np.zeros(n, bool)
    max_short = int(round(p.max_interp_gap_s * fs))
    xc = x.copy()
    for s, e in _runs(~finite):
        if e - s > max_short:
            gap_mask[s:e] = True
    idx = np.arange(n)
    good = finite
    if good.sum() < 2:
        raise PipelineError("fewer than two finite samples")
    xc[~good] = np.interp(idx[~good], idx[good], x[good])

    # timestamp gaps (missing samples between rows)
    ts_gaps = []
    if t is not None:
        dt = np.diff(t)
        expected = 1.0 / fs
        big = np.flatnonzero(dt > max(3 * expected, p.max_interp_gap_s))
        for i in big:
            ts_gaps.append({"start_s": float(t[i] - t[0]), "end_s": float(t[i + 1] - t[0])})
    q["timestamp_gaps"] = len(ts_gaps)
    q["timestamp_gap_seconds"] = round(sum(g["end_s"] - g["start_s"] for g in ts_gaps), 1)
    return xc, gap_mask, ts_gaps, q


def window_stats(x: np.ndarray, gap_mask: np.ndarray, fs: float, p: Params):
    sos = sps.butter(p.filter_order, p.highpass_hz, btype="highpass", fs=fs, output="sos")
    y = sps.sosfiltfilt(sos, x)
    w = max(1, int(round(p.window_s * fs)))
    nwin = y.size // w
    if nwin < 10:
        raise PipelineError("recording too short to analyse (fewer than 10 windows)")
    yw = y[: nwin * w].reshape(nwin, w)
    std = yw.std(axis=1)
    gapw = gap_mask[: nwin * w].reshape(nwin, w).mean(axis=1) > 0.5
    return std, gapw


def detect(std: np.ndarray, gapw: np.ndarray, p: Params):
    valid = ~gapw
    med_all = np.median(std[valid])
    low = valid & (std < p.low_signal_ratio * med_all)
    base = valid & ~low
    med = np.median(std[base])
    mad = np.median(np.abs(std[base] - med)) * 1.4826
    thr = med + p.mad_k * mad
    move = base & (std > thr)

    # merge movement windows separated by short gaps into episodes
    episodes = []
    merge_w = int(round(p.merge_gap_s / p.window_s))
    for s, e in _runs(move):
        if episodes and s - episodes[-1][1] <= merge_w:
            episodes[-1][1] = e
        else:
            episodes.append([s, e])

    # stable runs: valid, not low-signal, not movement
    calm = base & ~move
    min_w = int(round(p.min_stable_min * 60 / p.window_s))
    stable = [(s, e) for s, e in _runs(calm) if e - s >= min_w]
    return {"threshold": float(thr), "median_std": float(med), "mad": float(mad),
            "move": move, "low": low, "episodes": episodes, "stable": stable}


def build_timeline(d: dict, gapw: np.ndarray, p: Params) -> dict:
    per = int(round(p.timeline_bin_s / p.window_s))
    n = d["move"].size
    nb = math.ceil(n / per)
    act, low, gap = [], [], []
    for b in range(nb):
        sl = slice(b * per, min((b + 1) * per, n))
        act.append(round(float(d["move"][sl].mean()), 3))
        low.append(round(float(d["low"][sl].mean()), 3))
        gap.append(round(float(gapw[sl].mean()), 3))
    return {"bin_seconds": p.timeline_bin_s, "movement_fraction": act,
            "low_signal_fraction": low, "gap_fraction": gap}


def observations(feat: dict, q: dict, thirds: list[int], n_ep: int, longest_min: float) -> list[str]:
    """Plain-language, descriptive statements only. No causal or evaluative language."""
    obs = []
    if n_ep >= 6:
        names = ["first", "middle", "final"]
        i = int(np.argmax(thirds))
        if thirds[i] / n_ep >= 0.5:
            obs.append(f"Movement-related activity was more concentrated in the {names[i]} "
                       f"third of this recording ({thirds[i]} of {n_ep} detected episodes).")
        else:
            obs.append(f"Movement-related activity was spread fairly evenly across the recording "
                       f"({' / '.join(map(str, thirds))} episodes by thirds).")
    elif n_ep > 0:
        obs.append(f"A small number of movement-related episodes ({n_ep}) were detected.")
    else:
        obs.append("No movement-related episodes passed the detection threshold.")
    if longest_min >= 10:
        obs.append(f"The longest period of relatively stable signal lasted about "
                   f"{int(round(longest_min))} minutes.")
    if q["completeness_pct"] < 95 or q["timestamp_gap_seconds"] > 300:
        obs.append("Parts of this recording are missing or incomplete, so these observations "
                   "describe only the available signal.")
    return obs


def process(rec: dict, p: Params, participant: str | None = None, tz: str | None = None,
            np_params: NightParams | None = None) -> dict:
    x, t, fs = rec["x"], rec["t"], rec["fs"]
    xc, gap_mask, ts_gaps, q = quality_and_clean(x, t, fs, p)
    std, gapw = window_stats(xc, gap_mask, fs, p)
    d = detect(std, gapw, p)

    duration_s = (t[-1] - t[0]) if t is not None else x.size / fs
    hours = duration_s / 3600
    ep_s = [((s * p.window_s), (e * p.window_s)) for s, e in d["episodes"]]
    st_s = [((s * p.window_s), (e * p.window_s)) for s, e in d["stable"]]
    n_ep = len(ep_s)
    span = d["move"].size * p.window_s
    thirds = [0, 0, 0]
    for s, _ in ep_s:
        thirds[min(2, int(3 * s / span))] += 1
    longest = max([(e - s) / 60 for s, e in st_s], default=0.0)
    low_pct = 100 * d["low"].mean()
    q["low_signal_pct"] = round(float(low_pct), 2)

    status = "good"
    if q["completeness_pct"] < 95 or low_pct > 20 or q["timestamp_gap_seconds"] > 600:
        status = "partial"
    if q["completeness_pct"] < 60 or hours < 2:
        status = "poor"

    method_move = (f"High-pass {p.highpass_hz} Hz Butterworth (order {p.filter_order}, zero-phase); "
                   f"std in {p.window_s:g}s windows; window flagged when std > median + "
                   f"{p.mad_k:g}*1.4826*MAD of non-low-signal windows; flagged windows within "
                   f"{p.merge_gap_s:g}s merged into one episode.")

    def F(name, value, unit, method, qs="exploratory"):
        return {"feature_name": name, "feature_value": value, "unit": unit, "method": method,
                "quality_status": qs, "provenance": {"source_type": "computed_feature"}}

    features = [
        F("recording_duration", round(hours, 2), "hours",
          "last minus first timestamp" if t is not None else "samples / sampling rate", "measured"),
        F("data_completeness", q["completeness_pct"], "% finite samples", "count of finite values / total", "measured"),
        F("low_signal_time", round(float(low_pct), 1), "% of windows",
          f"windows with std < {p.low_signal_ratio:g} x median std (e.g. bed empty or weak contact)"),
        F("movement_episode_count", n_ep, "episodes", method_move),
        F("movement_episodes_per_hour", round(n_ep / hours, 2) if hours else None, "episodes/hour", method_move),
        F("movement_time", round(100 * float(d["move"].mean()), 2), "% of windows", method_move),
        F("longest_stable_period", round(longest, 1), "minutes",
          f"longest run of non-movement, non-low-signal windows (min {p.min_stable_min:g} min)"),
        F("movement_by_thirds", thirds, "episodes (first/middle/final third)", method_move),
    ]

    start_iso = end_iso = None
    if rec["time_is_epoch"]:
        start_iso = datetime.fromtimestamp(t[0], tz=timezone.utc).isoformat()
        end_iso = datetime.fromtimestamp(t[-1], tz=timezone.utc).isoformat()

    timeline = build_timeline(d, gapw, p)
    night = None
    if p.timeline_bin_s == 60:
        night = analyse_night(timeline, t[0] if rec["time_is_epoch"] else None, tz,
                              rec.get("naive_local", False), np_params)

    stem = rec["path"].stem
    return {
        "id": f"{DATASET_ID}:{stem}",
        "dataset_id": DATASET_ID,
        "participant_id": participant or stem,
        "source_file": rec["path"].name,
        "signal_column": rec["signal_col"],
        "sampling_frequency_hz": round(fs, 3),
        "start_timestamp": start_iso,
        "end_timestamp": end_iso,
        "recording_duration_seconds": round(float(duration_s), 1),
        "data_quality_status": status,
        "quality": q,
        "loading_notes": rec["notes"],
        "provenance": {"source_type": "research_dataset"},
        "features": features,
        "movement_episodes": [{"start_s": round(s, 1), "end_s": round(e, 1)} for s, e in ep_s],
        "stable_periods": [{"start_s": round(s, 1), "end_s": round(e, 1)} for s, e in st_s],
        "gaps": ts_gaps,
        "timeline": timeline,
        "night": night,
        "detection": {"threshold": d["threshold"], "median_window_std": d["median_std"], "mad": d["mad"]},
        "observations": observations({}, q, thirds, n_ep, longest),
        "limitations": [
            "Movement detection is an exploratory amplitude method and has not been validated "
            "against reference sensors for this purpose.",
            "Movement episodes are not awakenings, and stable periods are not sleep stages.",
            "BCG does not measure emotions or how rested someone feels.",
        ],
    }


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #
def cmd_inspect(a):
    path = Path(a.file)
    df = pd.read_csv(path, nrows=200_000, low_memory=False)
    print(f"File: {path.name}")
    print(f"Columns ({len(df.columns)}):")
    for c in df.columns:
        s = df[c]
        print(f"  - {c!s:30} dtype={s.dtype!s:10} sample={s.iloc[:3].tolist()}")
    try:
        rec = load_recording(path, a.signal_col, a.time_col, a.fs)
        n = rec["x"].size
        print(f"Chosen signal column: {rec['signal_col']}  time column: {rec['time_col']}")
        print(f"Sampling rate: {rec['fs']:.3f} Hz   samples: {n}   duration: {n / rec['fs'] / 3600:.2f} h")
        for note in rec["notes"]:
            print("  note:", note)
    except PipelineError as e:
        print("Could not auto-configure:", e)


def cmd_process(a):
    p = Params(mad_k=a.mad_k, window_s=a.window_s)
    out = {"schema_version": SCHEMA_VERSION,
           "generated_at": datetime.now(timezone.utc).isoformat(),
           "dataset": {"id": DATASET_ID, "citation": DATASET_CITATION,
                       "url": "https://figshare.com/articles/dataset/26013157",
                       "paper": "https://doi.org/10.1038/s41597-024-03950-5"},
           "parameters": asdict(p), "recordings": [], "errors": []}
    for f in a.files:
        path = Path(f)
        try:
            rec = load_recording(path, a.signal_col, a.time_col, a.fs)
            r = process(rec, p, participant=a.participant, tz=a.tz)
            out["recordings"].append(r)
            print(f"ok   {path.name}: {r['recording_duration_seconds'] / 3600:.2f} h, "
                  f"{len(r['movement_episodes'])} movement episodes, quality={r['data_quality_status']}")
            if a.plot_dir:
                plot(rec, r, Path(a.plot_dir))
        except PipelineError as e:
            out["errors"].append({"file": path.name, "error": str(e)})
            print(f"FAIL {path.name}: {e}", file=sys.stderr)
    Path(a.output).parent.mkdir(parents=True, exist_ok=True)
    Path(a.output).write_text(json.dumps(out, indent=1))
    print(f"wrote {a.output}")


def plot(rec, r, outdir: Path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    outdir.mkdir(parents=True, exist_ok=True)
    x, fs = rec["x"], rec["fs"]
    step = max(1, int(fs))  # ~1 sample/second for the overview
    tt = np.arange(0, x.size, step) / fs / 3600
    fig, ax = plt.subplots(2, 1, figsize=(12, 5), sharex=True)
    ax[0].plot(tt, x[::step], lw=0.3, color="#2B8FB0")
    ax[0].set_ylabel("raw BCG")
    tl = r["timeline"]
    tb = np.arange(len(tl["movement_fraction"])) * tl["bin_seconds"] / 3600
    ax[1].bar(tb, tl["movement_fraction"], width=tl["bin_seconds"] / 3600, color="#FF9F8A")
    ax[1].set_ylabel("movement-flagged\nfraction")
    ax[1].set_xlabel("hours from start")
    fig.suptitle(f"{r['source_file']} (exploratory movement detection)")
    fig.tight_layout()
    fig.savefig(outdir / f"{Path(r['source_file']).stem}.png", dpi=110)
    plt.close(fig)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("inspect", "process"):
        s = sub.add_parser(name)
        s.add_argument("--signal-col")
        s.add_argument("--time-col")
        s.add_argument("--fs", type=float, help="sampling rate in Hz (needed if no timestamp column)")
    sub.choices["inspect"].add_argument("file")
    pp = sub.choices["process"]
    pp.add_argument("files", nargs="+")
    pp.add_argument("-o", "--output", default="data/processed/features.json")
    pp.add_argument("--participant", help="pseudonymous participant id, if not in the filename")
    pp.add_argument("--mad-k", type=float, default=Params.mad_k)
    pp.add_argument("--window-s", type=float, default=Params.window_s)
    pp.add_argument("--plot-dir")
    pp.add_argument("--tz", default="Asia/Shanghai",
                    help="time zone for epoch timestamps (default Asia/Shanghai, where the BSU "
                         "dataset was recorded; ignored for wall-clock strings)")
    a = ap.parse_args(argv)
    {"inspect": cmd_inspect, "process": cmd_process}[a.cmd](a)


if __name__ == "__main__":
    main()
