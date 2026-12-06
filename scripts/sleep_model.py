"""
SleepWell night model
=====================

Turns sleep samples from any wearable (Apple Watch via Apple Health, Galaxy Watch
via Samsung Health) into the nights the SleepWell dashboard shows.

Every adapter produces the same thing: a list of ``SleepSample`` records, each a
stretch of time labelled ``in_bed``, ``asleep`` or ``awake``. Asleep samples also
keep the watch's own stage label (core/light, deep or REM) when it has one. All
totals and insights use asleep vs awake; the stages are only passed through for the
Journal's stage chart, exactly as the watch labelled them, with a note that wrist
devices estimate stages less reliably than a lab sleep study. No sleep scores.

What this module does:
  * groups samples into nights (a night belongs to the evening it started on)
  * keeps the main sleep of each night and notes any other sleep (e.g. naps)
  * picks one source per night when several devices recorded the same sleep
  * builds a minute-by-minute picture and plain-language, descriptive insights

What it deliberately does NOT do: interpret stages, scores, diagnoses, or claims about
how someone felt. All times come from the watch's own sleep tracking.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from statistics import median

KINDS = ("in_bed", "asleep", "awake")
STAGES = ("light", "deep", "rem")   # Apple calls "light" Core; Samsung calls it Light
STAGE_NAMES = {"apple_health": {"light": "Core", "deep": "Deep", "rem": "REM"},
               "samsung_health": {"light": "Light", "deep": "Deep", "rem": "REM"}}

# SleepWell never interprets raw sensor signals. Sleep/wake labels come from the watch
# (Apple HealthKit HKCategoryValueSleepAnalysis; Samsung Health sleep stages). The rules
# below are SleepWell's own ways of grouping and displaying those labels. They are listed
# in every output file and in the app so nobody mistakes them for clinical definitions.
RULES = [
    {"id": "stages_as_labelled", "rule": "Sleep stages (core/light, deep, REM) are shown exactly as the watch labelled "
     "them, in the Journal's stage chart only. Every total and insight counts them all as \"asleep\".",
     "basis": "Wrist devices agree with lab sleep studies far less on individual stages than on sleep vs wake "
              "(\"A Validation of Six Wearable Devices for Estimating Sleep, Heart Rate and Heart Rate Variability "
              "in Healthy Adults\", 2022, https://pmc.ncbi.nlm.nih.gov/articles/PMC9412437).", "official": True},
    {"id": "min_sleep", "rule": "Sleep periods under 60 minutes are not treated as a night.",
     "basis": "Matches Apple's own behaviour: HealthKit doesn't create sleep analysis for rest shorter than an hour "
              "(Apple Developer Forums, Worldwide Developer Relations: https://developer.apple.com/forums/thread/762318).",
     "official": True},
    {"id": "wake_5min", "rule": "Awake periods of 5+ minutes are listed one by one; shorter ones are counted together.",
     "basis": "SleepWell display choice to keep the list readable. Not a clinical cut-off.", "official": False},
    {"id": "night_noon", "rule": "Sleep that starts before noon belongs to the previous evening's night.",
     "basis": "SleepWell display choice. Not a clinical definition.", "official": False},
    {"id": "one_source", "rule": "If several apps recorded the same sleep, the one with the most asleep time is used.",
     "basis": "SleepWell data-handling choice, to avoid counting the same sleep twice.", "official": False},
    {"id": "no_data", "rule": "Gaps inside the night with no watch data are shown as \"No data\", never as sleep.",
     "basis": "SleepWell data-handling choice: nothing is filled in that the watch didn't record.", "official": False},
]


@dataclass
class SleepSample:
    start: datetime            # timezone-aware
    end: datetime              # timezone-aware
    kind: str                  # "in_bed" | "asleep" | "awake"
    source: str                # e.g. "Apple Watch", "Samsung Health"
    platform: str              # "apple_health" | "samsung_health" | "synthetic"
    utc_offset_min: int = 0    # local offset when the sample was recorded
    device: str | None = None
    raw: str | None = None     # original label, e.g. HKCategoryValueSleepAnalysisAsleepREM
    stage: str | None = None   # asleep samples only: "light" | "deep" | "rem", as the watch labelled it

    def __post_init__(self):
        if self.kind not in KINDS:
            raise ValueError(f"unknown sample kind {self.kind!r}")
        if self.stage is not None and (self.kind != "asleep" or self.stage not in STAGES):
            raise ValueError(f"stage {self.stage!r} needs kind 'asleep' and one of {STAGES}")
        if self.start.tzinfo is None or self.end.tzinfo is None:
            raise ValueError("sample times must be timezone-aware")

    @property
    def minutes(self) -> float:
        return (self.end - self.start).total_seconds() / 60


@dataclass
class NightParams:
    episode_gap_min: int = 90       # samples closer than this belong to the same sleep episode
    long_wake_min: int = 5          # an awake run this long counts as a wake-up worth listing
    wake_merge_min: int = 2         # awake runs separated by less than this merge
    min_main_sleep_min: int = 60    # shorter episodes are never treated as the main sleep
    night_boundary_hour: int = 12   # sleep starting before this hour belongs to the previous evening


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #
def dur(minutes: float | None) -> str:
    if minutes is None:
        return "–"
    m = int(round(minutes))
    if m < 60:
        return f"{m} min"
    h, r = divmod(m, 60)
    return f"{h}h {r:02d}m" if r else f"{h}h"


def clock(dt: datetime) -> str:
    return f"{dt.hour % 12 or 12}:{dt.minute:02d} {'AM' if dt.hour < 12 else 'PM'}"


def _runs(labels: list[str], kind: str) -> list[tuple[int, int]]:
    out, start = [], None
    for i, v in enumerate(labels + [None]):
        if v == kind and start is None:
            start = i
        elif v != kind and start is not None:
            out.append((start, i))
            start = None
    return out


def _merge(runs, gap):
    out = []
    for s, e in runs:
        if out and s - out[-1][1] < gap:
            out[-1][1] = e
        else:
            out.append([s, e])
    return [tuple(r) for r in out]


def _overlap_min(a0, a1, b0, b1) -> float:
    return max(0.0, (min(a1, b1) - max(a0, b0)).total_seconds() / 60)


# --------------------------------------------------------------------------- #
# Grouping samples into nights
# --------------------------------------------------------------------------- #
def _episodes(samples: list[SleepSample], gap_min: int) -> list[list[SleepSample]]:
    out: list[list[SleepSample]] = []
    end = None
    for s in sorted(samples, key=lambda x: x.start):
        if out and s.start <= end + timedelta(minutes=gap_min):
            out[-1].append(s)
            end = max(end, s.end)
        else:
            out.append([s])
            end = s.end
    return out


def _asleep_by_source(ep: list[SleepSample]) -> dict[str, float]:
    tot: dict[str, float] = defaultdict(float)
    for s in ep:
        if s.kind == "asleep":
            tot[s.source] += s.minutes
    return tot


def _primary_source(ep: list[SleepSample]) -> str | None:
    """The source with the most asleep time; watches win ties (they record stages and wake)."""
    tot = _asleep_by_source(ep)
    if not tot:
        return None
    return max(tot, key=lambda src: (round(tot[src]), "watch" in src.lower()))


def _local(dt: datetime, offset_min: int) -> datetime:
    return dt.astimezone(timezone(timedelta(minutes=offset_min)))


def _night_of(ep: list[SleepSample], p: NightParams) -> str:
    first = min(ep, key=lambda s: s.start)
    loc = _local(first.start, first.utc_offset_min)
    return (loc - timedelta(hours=p.night_boundary_hour)).date().isoformat()


# --------------------------------------------------------------------------- #
# One night
# --------------------------------------------------------------------------- #
def analyse_episode(ep: list[SleepSample], p: NightParams | None = None,
                    other_sleep_min: float = 0.0, other_sleep_count: int = 0) -> dict | None:
    p = p or NightParams()
    primary = _primary_source(ep)
    if primary is None:
        return None
    stages = [s for s in ep if s.source == primary and s.kind in ("asleep", "awake")]
    s0 = min(s.start for s in stages)
    s1 = max(s.end for s in stages)
    # in-bed samples from any source that overlap this sleep (e.g. iPhone bedtime schedule)
    in_bed = [s for s in ep if s.kind == "in_bed" and s.end > s0 - timedelta(hours=3) and s.start < s1 + timedelta(hours=3)]
    used = stages + in_bed

    offset = next((s.utc_offset_min for s in stages), 0)
    w0 = min(s.start for s in used).replace(second=0, microsecond=0)
    w1 = max(s.end for s in used)
    n = int(-(-(w1 - w0).total_seconds() // 60))  # ceil to whole minutes
    minute = lambda dt: int((dt - w0).total_seconds() // 60)  # noqa: E731

    lab = ["none"] * n
    def paint(samples, kind):
        for s in samples:
            a, b = max(0, minute(s.start)), min(n, max(minute(s.start) + 1, minute(s.end)))
            for i in range(a, b):
                lab[i] = kind
    paint(in_bed, "in_bed")
    paint([s for s in stages if s.kind == "asleep"], "asleep")
    paint([s for s in stages if s.kind == "awake"], "awake")
    stage_lab = [None] * n
    for s in stages:
        if s.kind == "asleep" and s.stage:
            for i in range(max(0, minute(s.start)), min(n, max(minute(s.start) + 1, minute(s.end)))):
                stage_lab[i] = s.stage

    asleep_idx = [i for i, v in enumerate(lab) if v == "asleep"]
    if not asleep_idx:
        return None
    sleep_start, sleep_end = asleep_idx[0], asleep_idx[-1] + 1
    # gaps inside the sleep period that no sample covers: the watch has no data there
    for i in range(sleep_start, sleep_end):
        if lab[i] in ("none", "in_bed"):
            lab[i] = "no_data"
    occupied = [i for i, v in enumerate(lab) if v != "none"]
    bed_start, bed_end = occupied[0], occupied[-1] + 1
    has_in_bed = bool(in_bed)

    wake_runs = _merge([(s, e) for s, e in _runs(lab, "awake") if s >= sleep_start and e <= sleep_end], p.wake_merge_min)
    long_wakes = [(s, e) for s, e in wake_runs if e - s >= p.long_wake_min]
    brief_wakes = [(s, e) for s, e in wake_runs if e - s < p.long_wake_min]

    asleep_min = len(asleep_idx)
    awake_in_sleep = sum(1 for i in range(sleep_start, sleep_end) if lab[i] == "awake")
    no_data_min = lab.count("no_data")
    latency = (sleep_start - bed_start) if has_in_bed else None
    time_in_bed = (bed_end - bed_start) if has_in_bed else None

    loc0 = _local(w0, offset)
    at = lambda m: clock(loc0 + timedelta(minutes=m))  # noqa: E731
    night_of = _night_of(ep, p)
    noon = datetime.fromisoformat(night_of).replace(hour=12, tzinfo=loc0.tzinfo)
    since_noon = lambda m: int(round(((loc0 + timedelta(minutes=m)) - noon).total_seconds() / 60))  # noqa: E731

    segments = []
    for i, v in enumerate(lab):
        if segments and segments[-1]["kind"] == v:
            segments[-1]["end_min"] = i + 1
        else:
            segments.append({"kind": v, "start_min": i, "end_min": i + 1})
    segments = [g for g in segments if g["kind"] != "none"]

    insights = []
    def add(kind, text, start=None, end=None, tone="neutral", basis="watch"):
        # basis: "watch" = restates the watch's own labels; otherwise a KB source id
        insights.append({"kind": kind, "text": text, "start_min": start, "end_min": end, "tone": tone, "basis": basis})

    t = f"You fell asleep around {at(sleep_start)} and woke up around {at(sleep_end)}."
    if has_in_bed:
        t += f" You got into bed at {at(bed_start)}."
    add("sleep_window", t, sleep_start, sleep_end)
    add("asleep", f"Your watch recorded about {dur(asleep_min)} asleep"
                  + (f", out of {dur(time_in_bed)} in bed." if time_in_bed else "."), sleep_start, sleep_end)
    if latency is not None:
        add("fell_asleep", f"The watch recorded about {dur(max(latency, 1))} between getting into bed and falling "
                           f"asleep (from {at(bed_start)} to {at(sleep_start)}).", bed_start, sleep_start)
    for s, e in long_wakes:
        add("wake", f"You were awake from {at(s)} to {at(e)} ({dur(e - s)}), then fell back asleep.", s, e, "notice")
    if not long_wakes:
        add("no_long_wake", f"No awake periods of {p.long_wake_min} minutes or more were recorded during the night.")
    if brief_wakes:
        k = len(brief_wakes)
        add("brief_wakes", f"The watch also recorded {k} shorter awake period{'' if k == 1 else 's'} (under "
                           f"{p.long_wake_min} minutes). Brief awakenings are a normal part of sleep.",
            basis="kb-wakeups")
    if no_data_min >= 15:
        add("no_data", f"The watch has no data for {dur(no_data_min)} of the night, so this picture may be incomplete.",
            None, None, "notice")
    if other_sleep_count:
        add("other_sleep", f"{'Another' if other_sleep_count == 1 else str(other_sleep_count) + ' other'} "
                           f"sleep period{'' if other_sleep_count == 1 else 's'} ({dur(other_sleep_min)} in total, "
                           f"for example a nap) {'was' if other_sleep_count == 1 else 'were'} recorded that day and "
                           f"{'isn' if other_sleep_count == 1 else 'aren'}'t included here.")

    window = sleep_end - sleep_start
    quality = "complete"
    if no_data_min > 0.1 * max(1, window):
        quality = "partial"
    if asleep_min < p.min_main_sleep_min:
        quality = "short"

    platform = stages[0].platform
    stage_block = _stage_block(lab, stage_lab, sleep_start, sleep_end, platform)
    wake_local = (loc0 + timedelta(minutes=sleep_end)).date().isoformat()
    devices = sorted({s.device for s in stages if s.device})
    return {
        "id": f"{platform}:{night_of}",
        "night_of": night_of,
        "wake_date": wake_local,
        "source": {"platform": platform, "name": primary, "devices": devices,
                   "in_bed_from": sorted({s.source for s in in_bed})},
        "provenance": {"source_type": "synthetic_sample" if platform == "synthetic" else "wearable_export"},
        "start_utc": w0.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
        "utc_offset_minutes": offset,
        "window_minutes": n,
        "data_quality": quality,
        "bed_start_min": bed_start, "bed_end_min": bed_end,
        "sleep_start_min": sleep_start, "sleep_end_min": sleep_end,
        "has_in_bed": has_in_bed,
        "clock": {"bed": at(bed_start), "asleep": at(sleep_start), "woke": at(sleep_end), "up": at(bed_end)},
        "since_noon": {"bed": since_noon(bed_start), "asleep": since_noon(sleep_start),
                       "woke": since_noon(sleep_end), "up": since_noon(bed_end)},
        "metrics": {
            "asleep_min": asleep_min,
            "time_in_bed_min": time_in_bed,
            "fell_asleep_min": latency,
            "sleep_window_min": window,
            "awake_during_sleep_min": awake_in_sleep,
            "long_wakes": len(long_wakes),
            "brief_wakes": len(brief_wakes),
            "no_data_min": no_data_min,
            "other_sleep_min": int(round(other_sleep_min)),
        },
        "segments": segments,
        "stages": stage_block,
        "wakes": [{"start_min": s, "end_min": e, "at": at(s), "until": at(e)} for s, e in long_wakes],
        "insights": insights,
        "caveats": [
            f"These times come from your watch's own sleep tracking ({primary}).",
            "Wearables are good at telling sleep from wake overall, but they can miss short wake-ups "
            "or count lying still as sleep.",
            ("Sleep stages are shown as your watch labelled them. Wrist devices estimate stages much less "
             "reliably than a lab sleep study, so read them as a rough picture." if stage_block["available"] else
             "Your watch didn't label sleep stages for this night, so only asleep and awake are shown."),
            "This is not a sleep score or a diagnosis.",
        ],
    }


def _stage_block(lab, stage_lab, sleep_start, sleep_end, platform) -> dict:
    """The watch's own stage labels between falling asleep and waking, for the stage chart.
    Asleep minutes the watch gave no stage are "unspecified"; gaps stay "no_data"."""
    names = dict(STAGE_NAMES.get(platform, {"light": "Light", "deep": "Deep", "rem": "REM"}))
    names.update({"awake": "Awake", "unspecified": "Asleep (no stage)", "no_data": "No data"})
    row = []
    for i in range(sleep_start, sleep_end):
        v = lab[i]
        row.append(v if v in ("awake", "no_data") else (stage_lab[i] or "unspecified") if v == "asleep" else "no_data")
    segs = []
    for j, v in enumerate(row):
        if segs and segs[-1]["stage"] == v:
            segs[-1]["end_min"] = sleep_start + j + 1
        else:
            segs.append({"stage": v, "start_min": sleep_start + j, "end_min": sleep_start + j + 1})
    minutes = {k: row.count(k) for k in ("awake", "rem", "light", "deep", "unspecified", "no_data")}
    staged = minutes["rem"] + minutes["light"] + minutes["deep"]
    asleep = staged + minutes["unspecified"]
    return {"available": asleep > 0 and staged >= 0.5 * asleep, "names": names,
            "minutes": minutes, "segments": segs}


def build_nights(samples: list[SleepSample], p: NightParams | None = None) -> list[dict]:
    """Group samples into nights and analyse the main sleep of each one."""
    p = p or NightParams()
    by_night: dict[str, list[list[SleepSample]]] = defaultdict(list)
    for ep in _episodes(samples, p.episode_gap_min):
        if _primary_source(ep) is None:
            continue  # in-bed only, no sleep recorded
        by_night[_night_of(ep, p)].append(ep)

    nights = []
    for night_of in sorted(by_night):
        eps = by_night[night_of]
        size = lambda ep: _asleep_by_source(ep).get(_primary_source(ep), 0.0)  # noqa: E731
        main = max(eps, key=size)
        if size(main) < p.min_main_sleep_min:
            continue
        others = [ep for ep in eps if ep is not main]
        n = analyse_episode(main, p, sum(size(e) for e in others), len(others))
        if n:
            nights.append(n)
    return nights


# --------------------------------------------------------------------------- #
# Across nights
# --------------------------------------------------------------------------- #
def _quantile(v: list[float], q: float) -> float:
    s = sorted(v)
    k = (len(s) - 1) * q
    lo, hi = int(k), min(int(k) + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (k - lo)


def _clock_from_noon(m: float) -> str:
    base = datetime(2000, 1, 1, 12) + timedelta(minutes=round(m))
    return clock(base)


def summarise(nights: list[dict]) -> dict:
    """Descriptive summary across nights. Needs at least 3 nights to say anything."""
    out = {"nights": len(nights), "available": len(nights) >= 3}
    if not out["available"]:
        out["insights"] = []
        return out
    asleep = [n["metrics"]["asleep_min"] for n in nights]
    start = [n["since_noon"]["asleep"] for n in nights]
    wake = [n["since_noon"]["woke"] for n in nights]
    with_wakes = sum(1 for n in nights if n["metrics"]["long_wakes"])
    out.update({
        "avg_asleep_min": int(round(sum(asleep) / len(asleep))),
        "min_asleep_min": min(asleep), "max_asleep_min": max(asleep),
        "typical_asleep_clock": _clock_from_noon(median(start)),
        "typical_woke_clock": _clock_from_noon(median(wake)),
        "asleep_iqr": [_clock_from_noon(_quantile(start, .25)), _clock_from_noon(_quantile(start, .75))],
        "asleep_spread_min": int(round(_quantile(start, .75) - _quantile(start, .25))),
        "asleep_range_min": int(max(start) - min(start)),
        "nights_with_long_wakes": with_wakes,
    })
    ins = [
        f"Across {len(nights)} nights, your watch recorded an average of {dur(out['avg_asleep_min'])} asleep "
        f"(from {dur(out['min_asleep_min'])} to {dur(out['max_asleep_min'])}).",
        f"You usually fell asleep around {out['typical_asleep_clock']} and woke up around {out['typical_woke_clock']}.",
    ]
    ins.append(f"On half of these nights you fell asleep between {out['asleep_iqr'][0]} and {out['asleep_iqr'][1]}.")
    if with_wakes:
        ins.append(f"On {with_wakes} of {len(nights)} nights the watch recorded at least one awake period of 5 minutes or more.")
    if len(nights) < 7:
        ins.append("That's only a few nights, so treat these as a snapshot rather than a pattern.")
    out["insights"] = ins
    return out


def params_dict(p: NightParams) -> dict:
    return asdict(p)
