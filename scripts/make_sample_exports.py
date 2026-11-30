#!/usr/bin/env python3
"""
Make SYNTHETIC Apple Health and Samsung Health exports for demos and tests.

Nobody slept these nights: the data is generated from simple rules (bedtime around
11:30 PM, about 90-minute sleep cycles, an occasional wake-up in the night). It lets
you try SleepWell without owning a watch, and it's what the app shows as
"Sample data" until you load your own.

Usage:
    python scripts/make_sample_exports.py -o sample_exports --nights 14
    # writes sample_exports/apple/export.zip and sample_exports/samsung/<files>
"""
from __future__ import annotations

import argparse
import csv
import random
import uuid
import zipfile
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from xml.sax.saxutils import quoteattr

TZ = timezone(timedelta(hours=9), "Asia/Seoul")
APPLE_STAGE = {"core": "AsleepCore", "deep": "AsleepDeep", "rem": "AsleepREM", "awake": "Awake"}
SAMSUNG_STAGE = {"awake": 40001, "core": 40002, "deep": 40003, "rem": 40004}


@dataclass
class Night:
    bed: datetime          # got into bed (local)
    up: datetime           # got out of bed (local)
    stages: list           # [(start, end, "core"|"deep"|"rem"|"awake"), ...]


def make_nights(n: int = 14, last_morning: date | None = None, seed: int = 7) -> list[Night]:
    rng = random.Random(seed)
    last_morning = last_morning or date.today()
    nights = []
    for k in range(n):
        evening = last_morning - timedelta(days=n - k)
        weekend = evening.weekday() >= 4
        bed = datetime(evening.year, evening.month, evening.day, 23, 15, tzinfo=TZ) + timedelta(
            minutes=rng.gauss(50 if weekend else 15, 35))
        t = bed + timedelta(minutes=max(3, rng.gauss(18, 10)))       # time to fall asleep
        wake = bed + timedelta(minutes=rng.gauss(470 if weekend else 430, 30))
        stages = []
        long_wake_at = t + timedelta(minutes=rng.uniform(120, 260)) if rng.random() < 0.35 else None
        cycle = 0
        while t < wake:
            cycle += 1
            plan = [("core", rng.uniform(15, 30)),
                    ("deep", rng.uniform(15, 35) if cycle <= 3 else rng.uniform(0, 8)),
                    ("core", rng.uniform(10, 25)),
                    ("rem", rng.uniform(8, 15) + 4 * cycle)]
            if rng.random() < 0.45:
                plan.append(("awake", rng.uniform(0.5, 3)))          # brief wake-up
            for kind, mins in plan:
                if mins < 0.5 or t >= wake:
                    continue
                end = min(wake, t + timedelta(minutes=mins))
                stages.append((t, end, kind))
                t = end
                if long_wake_at and t >= long_wake_at:
                    end = t + timedelta(minutes=rng.uniform(8, 30))
                    stages.append((t, end, "awake"))
                    t, long_wake_at = end, None
        up = wake + timedelta(minutes=max(2, rng.gauss(12, 6)))
        nights.append(Night(bed=bed, up=up, stages=stages))
    return nights


# --------------------------------------------------------------------------- #
# Apple Health
# --------------------------------------------------------------------------- #
def _apple_time(dt: datetime) -> str:
    return dt.astimezone(TZ).strftime("%Y-%m-%d %H:%M:%S %z")


def _apple_record(kind_value: str, source: str, start: datetime, end: datetime, device: str | None) -> str:
    dev = f" device={quoteattr(device)}" if device else ""
    return (f' <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName={quoteattr(source)} '
            f'sourceVersion="11.1"{dev} creationDate="{_apple_time(end)}" startDate="{_apple_time(start)}" '
            f'endDate="{_apple_time(end)}" value="HKCategoryValueSleepAnalysis{kind_value}">\n'
            f'  <MetadataEntry key="HKTimeZone" value="Asia/Seoul"/>\n </Record>\n')


def write_apple(nights: list[Night], out_dir: Path) -> Path:
    watch = "<<HKDevice: 0x0>, name:Apple Watch, manufacturer:Apple Inc., model:Watch, hardware:Watch7,1, software:11.1>"
    body = ['<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE HealthData>\n<HealthData locale="en_KR">\n',
            f' <ExportDate value="{_apple_time(datetime.now(TZ))}"/>\n',
            ' <Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" '
            f'creationDate="{_apple_time(nights[0].bed)}" startDate="{_apple_time(nights[0].bed)}" '
            f'endDate="{_apple_time(nights[0].bed)}" value="12"/>\n']
    for n in nights:
        body.append(_apple_record("InBed", "iPhone", n.bed, n.up, None))
        for s, e, k in n.stages:
            body.append(_apple_record(APPLE_STAGE[k], "Apple Watch", s, e, watch))
    body.append("</HealthData>\n")
    out_dir.mkdir(parents=True, exist_ok=True)
    zpath = out_dir / "export.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("apple_health_export/export.xml", "".join(body))
    return zpath


# --------------------------------------------------------------------------- #
# Samsung Health
# --------------------------------------------------------------------------- #
def _samsung_time(dt: datetime) -> str:
    # Written in UTC with a separate local offset, like the Samsung Health data model.
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.000")


def write_samsung(nights: list[Night], out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = "20261127120000"
    dev = uuid.uuid5(uuid.NAMESPACE_DNS, "galaxy-watch-sample").hex[:10]
    sess_rows, stage_rows = [], []
    for n in nights:
        sid = str(uuid.uuid5(uuid.NAMESPACE_URL, n.bed.isoformat()))
        s0, s1 = n.stages[0][0], n.stages[-1][1]
        sess_rows.append([_samsung_time(s0), _samsung_time(s1), "UTC+0900", sid, dev, int((s1 - s0).total_seconds() // 60)])
        for s, e, k in n.stages:
            stage_rows.append([_samsung_time(s), _samsung_time(e), "UTC+0900", sid,
                               str(uuid.uuid4()), dev, SAMSUNG_STAGE[k]])
    with open(out_dir / f"com.samsung.shealth.sleep.{stamp}.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["com.samsung.shealth.sleep", "1", "2"])  # metadata row, as in real exports
        w.writerow(["com.samsung.health.sleep.start_time", "com.samsung.health.sleep.end_time",
                    "com.samsung.health.sleep.time_offset", "com.samsung.health.sleep.datauuid",
                    "com.samsung.health.sleep.deviceuuid", "sleep_duration"])
        w.writerows(sess_rows)
    with open(out_dir / f"com.samsung.health.sleep_stage.{stamp}.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["com.samsung.health.sleep_stage", "1", "2"])
        w.writerow(["start_time", "end_time", "time_offset", "sleep_id", "datauuid", "deviceuuid", "stage"])
        w.writerows(stage_rows)
    return out_dir


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("-o", "--out", default="sample_exports")
    ap.add_argument("--nights", type=int, default=14)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--last-morning", help="date of the last morning, YYYY-MM-DD (default today)")
    a = ap.parse_args(argv)
    lm = date.fromisoformat(a.last_morning) if a.last_morning else None
    nights = make_nights(a.nights, lm, a.seed)
    out = Path(a.out)
    print("wrote", write_apple(nights, out / "apple"))
    print("wrote", write_samsung(nights, out / "samsung"))


if __name__ == "__main__":
    main()
