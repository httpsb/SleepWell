"""
Night structure and plain-language sleep insights
=================================================

Works on a per-minute movement timeline, so any source that can produce one
(the BCG pipeline today, wearable adapters later) gets the same insights.

What it estimates (all EXPLORATORY, from movement and bed presence only):
  * in-bed period: first to last minute someone is detected on the mattress
  * out-of-bed periods: the mattress looks empty for a few minutes mid-night
  * settling time: from getting into bed until the first long quiet stretch
  * settled time: minutes inside long quiet stretches
  * possibly-awake periods: sustained movement in the middle of the night
  * heavy-movement clusters, tagged as "while settling", "during the night"
    or "near morning"

What it deliberately does NOT do: sleep stages, deep sleep, sleep scores,
diagnoses (such as insomnia), or claims about how someone felt. Lying awake
without moving looks like sleep to a movement sensor, so wake time can be missed.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict
from datetime import datetime, timedelta, timezone as dt_timezone

import numpy as np

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None


@dataclass
class NightParams:
    smooth_min: int = 5            # rolling window (minutes) for the movement-intensity curve
    restless_frac: float = 0.10    # smoothed movement share at/above this = restless minute
    settle_quiet_min: int = 15     # a quiet stretch this long counts as "settled"
    awake_frac: float = 0.15       # sustained smoothed movement share for a possibly-awake period
    awake_min: int = 10            # ...lasting at least this many minutes
    awake_merge_min: int = 5       # possibly-awake periods closer than this merge
    heavy_frac: float = 0.25       # a minute with this share of movement windows = heavy movement
    heavy_merge_min: int = 5       # heavy minutes closer than this form one cluster
    out_of_bed_min: int = 3        # empty-bed run inside the night counted as out of bed
    near_morning_min: int = 90     # the last N minutes in bed count as "near morning"


def _runs(mask: np.ndarray) -> list[tuple[int, int]]:
    if mask.size == 0:
        return []
    m = np.concatenate([[False], mask, [False]]).astype(int)
    d = np.diff(m)
    return list(zip(np.flatnonzero(d == 1).tolist(), np.flatnonzero(d == -1).tolist()))


def _merge(runs, gap):
    out = []
    for s, e in runs:
        if out and s - out[-1][1] <= gap:
            out[-1][1] = e
        else:
            out.append([s, e])
    return [tuple(r) for r in out]


def dur(minutes: float) -> str:
    m = int(round(minutes))
    if m < 60:
        return f"{m} min"
    h, r = divmod(m, 60)
    return f"{h}h {r:02d}m" if r else f"{h}h"


class Clock:
    """Formats minute offsets as wall-clock times (or as offsets if no start time is known)."""

    def __init__(self, start_epoch: float | None, tz_name: str | None, naive_local: bool):
        self.start = None
        self.offset_min = 0
        self.tz_label = None
        if start_epoch is None:
            return
        if naive_local or not tz_name or ZoneInfo is None:
            self.start = datetime.fromtimestamp(start_epoch, tz=dt_timezone.utc)
            self.tz_label = "local time as recorded" if naive_local else "UTC"
        else:
            z = ZoneInfo(tz_name)
            self.start = datetime.fromtimestamp(start_epoch, tz=z)
            self.offset_min = int(self.start.utcoffset().total_seconds() // 60)
            self.tz_label = tz_name

    def at(self, minute: float) -> str:
        if self.start is None:
            return f"{dur(minute)} in" if minute else "the start"
        t = self.start + timedelta(minutes=float(minute))
        h, m = t.hour, t.minute
        return f"{h % 12 or 12}:{m:02d} {'AM' if h < 12 else 'PM'}"

    def span(self, a: float, b: float) -> str:
        if self.start is None:
            return f"between {dur(a)} and {dur(b)} into the recording"
        return f"from {self.at(a)} to {self.at(b)}"


def analyse_night(timeline: dict, start_epoch: float | None = None, tz_name: str | None = None,
                  naive_local: bool = False, p: NightParams | None = None) -> dict | None:
    p = p or NightParams()
    bin_s = timeline["bin_seconds"]
    if bin_s != 60:
        raise ValueError("analyse_night expects a 60-second timeline")
    mv = np.asarray(timeline["movement_fraction"], float)
    low = np.asarray(timeline["low_signal_fraction"], float)
    gap = np.asarray(timeline["gap_fraction"], float)
    n = mv.size
    clock = Clock(start_epoch, tz_name, naive_local)

    missing = gap >= 0.5
    present = (low < 0.5) & ~missing
    if present.sum() < 30:
        return {"available": False, "reason": "Someone was detected on the bed for less than 30 minutes, "
                                              "so there isn't enough to describe the night."}

    idx = np.flatnonzero(present)
    b0, b1 = int(idx[0]), int(idx[-1]) + 1

    k = max(1, p.smooth_min)
    smooth = np.convolve(np.where(present, mv, 0.0), np.ones(k) / k, mode="same")
    smooth[~present] = 0.0

    out_of_bed = [(s, e) for s, e in _runs(~present & ~missing) if s > b0 and e < b1 and e - s >= p.out_of_bed_min]

    quiet = present & (smooth < p.restless_frac)
    settled_runs = [(s, e) for s, e in _runs(quiet) if e - s >= p.settle_quiet_min]
    onset = settled_runs[0][0] if settled_runs else None
    last_settled_end = settled_runs[-1][1] if settled_runs else None

    awake = []
    if onset is not None:
        cand = [(s, e) for s, e in _runs(present & (smooth >= p.awake_frac)) if s >= onset and e <= last_settled_end]
        awake = [(s, e) for s, e in _merge(cand, p.awake_merge_min) if e - s >= p.awake_min]

    morning_from = max(b0, b1 - p.near_morning_min)
    if last_settled_end is not None:
        morning_from = min(morning_from, last_settled_end) if b1 - last_settled_end <= p.near_morning_min else morning_from

    heavy = []
    for s, e in _merge(_runs(present & (mv >= p.heavy_frac)), p.heavy_merge_min):
        if onset is not None and s < onset:
            phase = "settling"
        elif s >= morning_from:
            phase = "near_morning"
        else:
            phase = "night"
        heavy.append({"start_min": s, "end_min": e, "phase": phase, "at": clock.at(s),
                      "peak": round(float(mv[s:e].max()), 3)})

    # minute-by-minute segment labels for the graph
    lab = np.array(["not_in_bed"] * n, dtype=object)
    lab[b0:b1] = "restless"
    for s, e in settled_runs:
        lab[s:e] = "settled"
    if onset is not None:
        lab[b0:onset] = np.where(present[b0:onset], "settling", lab[b0:onset])
    for s, e in awake:
        lab[s:e] = "possibly_awake"
    for s, e in out_of_bed:
        lab[s:e] = "out_of_bed"
    lab[missing] = "missing"
    segments = []
    for i, v in enumerate(lab):
        if segments and segments[-1]["kind"] == v:
            segments[-1]["end_min"] = i + 1
        else:
            segments.append({"kind": v, "start_min": i, "end_min": i + 1})

    oob_total = sum(e - s for s, e in out_of_bed)
    in_bed_min = (b1 - b0) - oob_total
    settled_min = int(sum(e - s for s, e in settled_runs))
    awake_min = int(sum(e - s for s, e in awake))
    latency = (onset - b0) if onset is not None else None
    # Estimated sleep: from first settling to the end of the last quiet stretch, minus
    # possibly-awake and out-of-bed time inside that window. Movement-based, like actigraphy.
    est_sleep = None
    if onset is not None:
        inside_oob = sum(max(0, min(e, last_settled_end) - max(s, onset)) for s, e in out_of_bed)
        est_sleep = int((last_settled_end - onset) - awake_min - inside_oob)
    longest = max(settled_runs, key=lambda r: r[1] - r[0]) if settled_runs else None

    insights = []

    def add(kind, text, start=None, end=None, tone="neutral"):
        insights.append({"kind": kind, "text": text, "start_min": start, "end_min": end, "tone": tone,
                         "provenance": {"source_type": "computed_feature"}})

    when = "last night" if clock.start is not None else "during this recording"
    bed_txt = f"You were in bed for about {dur(in_bed_min)} {when}"
    if clock.start is not None:
        bed_txt += f", from {clock.at(b0)} to {clock.at(b1)}"
    if oob_total:
        bed_txt += f", not counting {dur(oob_total)} out of bed"
    add("time_in_bed", bed_txt + ".", b0, b1)

    if latency is None:
        add("settling", "Your movement didn't settle into a long quiet stretch during this recording.", b0, b1, "notice")
    elif latency <= 5:
        add("settling", "Your movement settled within a few minutes of getting into bed.", b0, onset, "calm")
    else:
        add("settling", f"It took about {dur(latency)} for your movement to settle after getting into bed "
                        f"({clock.span(b0, onset)}).", b0, onset, "notice" if latency >= 30 else "neutral")

    settle_heavy = [h for h in heavy if h["phase"] == "settling"]
    if settle_heavy:
        add("heavy_settling", f"Heavier movements were detected while you were trying to fall asleep, "
                              f"around {clock.at(settle_heavy[0]['start_min'])}.",
            settle_heavy[0]["start_min"], settle_heavy[-1]["end_min"], "notice")

    if settled_runs:
        t = f"Your body was settled for about {dur(settled_min)} in total."
        if longest and longest[1] - longest[0] >= 30:
            t += f" The longest quiet stretch lasted {dur(longest[1] - longest[0])}, {clock.span(*longest)}."
        add("settled", t, longest[0] if longest else None, longest[1] if longest else None, "calm")

    for s, e in awake:
        add("possibly_awake", f"There was sustained movement {clock.span(s, e)} ({dur(e - s)}), "
                              f"so you may have been awake during that time.", s, e, "notice")
    for s, e in out_of_bed:
        add("out_of_bed", f"No one was detected on the bed {clock.span(s, e)}, so you may have got up "
                          f"for about {dur(e - s)}.", s, e, "notice")
    if onset is not None and not awake and not out_of_bed:
        add("no_disruption", "No long restless periods were detected in the middle of the night.", None, None, "calm")

    night_heavy = [h for h in heavy if h["phase"] == "night" and not any(s <= h["start_min"] < e for s, e in awake)]
    if len(night_heavy) >= 3:
        add("heavy_night", f"{len(night_heavy)} shorter bursts of heavier movement happened during the night. "
                           f"Changing position a few times a night is normal.", None, None, "neutral")

    morning_heavy = [h for h in heavy if h["phase"] == "near_morning"]
    if morning_heavy:
        add("heavy_morning", f"Heavier movements were detected near morning, from about "
                             f"{clock.at(morning_heavy[0]['start_min'])}, before you got up.",
            morning_heavy[0]["start_min"], morning_heavy[-1]["end_min"], "neutral")

    return {
        "available": True,
        "method": "exploratory; movement and bed presence only",
        "parameters": asdict(p),
        "timezone": clock.tz_label,
        "utc_offset_minutes": clock.offset_min,
        "start_local": clock.start.isoformat() if clock.start else None,
        "bed_start_min": b0, "bed_end_min": b1,
        "settle_min": onset, "last_settled_end_min": last_settled_end,
        "clock": {"bed": clock.at(b0), "settled": None if onset is None else clock.at(onset),
                  "woke": None if last_settled_end is None else clock.at(last_settled_end), "up": clock.at(b1)},
        "metrics": {
            "time_in_bed_min": int(in_bed_min),
            "settling_time_min": None if latency is None else int(latency),
            "settled_time_min": settled_min,
            "estimated_sleep_min": est_sleep,
            "possibly_awake_min": awake_min,
            "out_of_bed_min": int(oob_total),
            "possibly_awake_periods": len(awake),
            "heavy_movement_clusters": len(heavy),
        },
        "segments": segments,
        "heavy_movements": heavy,
        "movement_smoothed": [round(float(v), 3) for v in smooth],
        "insights": insights,
        "caveats": [
            "These times are estimated from movement and bed presence only.",
            "Lying awake without moving looks like sleep to a movement sensor, so some wake time may be missed.",
            "Settled periods are not sleep stages, and restless periods are not a diagnosis.",
        ],
    }
