"""
Samsung Health adapter (Galaxy Watch sleep)
===========================================

Reads the folder you get from Samsung Health
(Settings → Download personal data) and returns SleepWell sleep samples.

Parsing is done by the open-source `samsung-health-sdk` package
(MIT licence, https://pypi.org/project/samsung-health-sdk/; unofficial, not made
by Samsung). This adapter only converts its output into SleepWell's own format.

Samsung sleep data and how SleepWell reads it:
  com.samsung.health.sleep_stage   40001 Awake -> awake
                                   40002 Light, 40003 Deep, 40004 REM -> asleep (stage kept for the chart)
  com.samsung.shealth.sleep        sessions without stage detail (older watches,
                                   phone-only tracking) -> asleep for the whole session

Clock times: Samsung CSVs store a date-time string plus a `time_offset` such as
"UTC+0900". The parser library reads the string as local time. Some exports store
UTC instead, which would shift every night by the offset. With --samsung-clock auto
(the default) SleepWell checks which reading puts most nights' sleep in the evening
or early morning, uses that, and records the choice in the output.
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from sleep_model import SleepSample

STAGES = {40001: "awake", 40002: "asleep", 40003: "asleep", 40004: "asleep"}
STAGE_NAMES = {40001: "Awake", 40002: "Light", 40003: "Deep", 40004: "REM"}
STAGE_KEY = {40002: "light", 40003: "deep", 40004: "rem"}
SESSION_METRIC = "com.samsung.shealth.sleep"
STAGE_METRIC = "com.samsung.health.sleep_stage"


class SamsungHealthError(ValueError):
    pass


def _offset_min(v) -> int:
    s = str(v).strip()
    if len(s) == 8 and s.startswith("UTC") and s[3] in "+-" and s[4:].isdigit():
        sign = 1 if s[3] == "+" else -1
        return sign * (int(s[4:6]) * 60 + int(s[6:8]))
    return 0


def _evening_share(starts_local: pd.Series) -> float:
    if starts_local.empty:
        return 0.0
    h = starts_local.dt.hour
    return float(((h >= 18) | (h < 4)).mean())


def _times(df: pd.DataFrame, mode: str) -> tuple[pd.DataFrame, str, str]:
    """Add UTC `start`/`end` and `offset_min` columns.

    Returns (df, mode actually used, human-readable note). The library has already
    turned the strings into UTC assuming they were local time; mode "utc" undoes that.
    """
    df = df.copy()
    df["offset_min"] = df["time_offset"].map(_offset_min).astype(int) if "time_offset" in df else 0
    off = pd.to_timedelta(df["offset_min"], unit="m")
    if pd.api.types.is_numeric_dtype(df["start_time"]):  # epoch milliseconds: unambiguous UTC
        df["start"] = pd.to_datetime(df["start_time"], unit="ms", utc=True)
        df["end"] = pd.to_datetime(df["end_time"], unit="ms", utc=True)
        return df, "epoch", "stored as epoch milliseconds (UTC)"
    how = f"(--samsung-clock {mode})"
    if mode == "auto":
        # judge by when each sleep STARTS: stage rows grouped by session, or long sessions
        if "sleep_id" in df and df["sleep_id"].notna().any():
            idx = df.groupby("sleep_id")["start_time"].idxmin().to_numpy()
        else:
            long = (df["end_time"] - df["start_time"]) >= pd.Timedelta(hours=2)
            idx = df.index[long] if long.any() else df.index
        sub, o = df.loc[idx], off.loc[idx]
        local_if_local = (sub["start_time"] + o).dt.tz_localize(None)
        local_if_utc = (sub["start_time"] + o + o).dt.tz_localize(None)
        mode = "utc" if _evening_share(local_if_utc) > _evening_share(local_if_local) else "local"
        how = "(auto-detected)"
    if mode == "utc":
        df["start"], df["end"] = df["start_time"] + off, df["end_time"] + off
    else:
        df["start"], df["end"] = df["start_time"], df["end_time"]
    return df, mode, f"date-time strings read as {'UTC' if mode == 'utc' else 'local time'} {how}"


def load(path: str | Path, clock_mode: str = "auto") -> tuple[list[SleepSample], list[str]]:
    try:
        from samsung_health_sdk import SamsungHealthParser
    except ImportError as e:  # pragma: no cover
        raise SamsungHealthError("Install the Samsung Health parser first: pip install samsung-health-sdk") from e

    path = Path(path)
    if not path.is_dir():
        raise SamsungHealthError(f"Expected the unzipped Samsung Health export folder, got {path}")
    p = SamsungHealthParser(path)
    notes = []

    stages = p.get_sleep() if p.has_metric(STAGE_METRIC) else pd.DataFrame()
    sessions = p.get_metric(SESSION_METRIC) if p.has_metric(SESSION_METRIC) else pd.DataFrame()
    if stages.empty and sessions.empty:
        raise SamsungHealthError("This export has no sleep data (no com.samsung.shealth.sleep or "
                                 "com.samsung.health.sleep_stage files).")

    samples: list[SleepSample] = []
    staged_ids: set[str] = set()
    how = None
    if not stages.empty:
        stages = stages.dropna(subset=["start_time", "end_time", "stage"])
        stages, used, how = _times(stages, clock_mode)
        if used != "epoch":
            clock_mode = used  # read sessions the same way as stages
        for r in stages.itertuples(index=False):
            kind = STAGES.get(int(r.stage))
            if kind is None or r.end <= r.start:
                continue
            samples.append(SleepSample(
                start=r.start.to_pydatetime(), end=r.end.to_pydatetime(), kind=kind,
                source="Samsung Health", platform="samsung_health", utc_offset_min=int(r.offset_min),
                device=None, raw=STAGE_NAMES.get(int(r.stage)), stage=STAGE_KEY.get(int(r.stage))))
            if getattr(r, "sleep_id", None) is not None and pd.notna(r.sleep_id):
                staged_ids.add(str(r.sleep_id))

    n_sessions_only = 0
    if not sessions.empty:
        sessions = sessions.dropna(subset=["start_time", "end_time"])
        sessions, _, how_s = _times(sessions, clock_mode)
        how = how or how_s
        for r in sessions.itertuples(index=False):
            if str(getattr(r, "datauuid", "")) in staged_ids or r.end <= r.start:
                continue
            n_sessions_only += 1
            samples.append(SleepSample(
                start=r.start.to_pydatetime(), end=r.end.to_pydatetime(), kind="asleep",
                source="Samsung Health", platform="samsung_health", utc_offset_min=int(r.offset_min),
                raw="session (no stage detail)"))

    notes.append(f"Samsung Health: {len(samples)} sleep records; clock times {how}.")
    if n_sessions_only:
        notes.append(f"{n_sessions_only} sleep sessions had no stage detail, so the whole session is shown "
                     f"as asleep and wake-ups inside it can't be seen.")
    return samples, notes
