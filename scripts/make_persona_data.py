#!/usr/bin/env python3
"""
Make the SIMULATED demo data for SleepWell's two fictional personas.

    Hana: university student, Apple Watch. Exam season, late and changing bedtimes,
          sometimes wakes in the middle of the night and struggles to fall back asleep.
    Mark: office worker and dad of a toddler, Galaxy Watch. Steady bedtime, fixed early
          wake-up, nights broken up by the toddler; often wakes up tired anyway.

Nobody slept these nights. Each night is written out by hand below (bedtime, how long
it took to fall asleep, wake-up time, any long wake-up), and the sleep stages inside
are filled in with simple ~90-minute cycles. The nights are written as real Apple Health
and Samsung Health exports and then run through SleepWell's normal pipeline, so the app
treats them exactly like a watch file. Every night is then labelled
source_type = "simulated_persona".

The check-ins, bedtime notes and aquarium progress for each persona live in
app/personas/personas.json (hand-written, also simulated).

Usage:
    python scripts/make_persona_data.py                     # last morning = today
    python scripts/make_persona_data.py --last-morning 2026-12-07
"""
from __future__ import annotations

import argparse
import json
import random
import shutil
import subprocess
import sys
import tempfile
from datetime import date, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from make_sample_exports import TZ, Night, write_apple, write_samsung  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "personas"

# One row per night, oldest first; the last row is the night before the last morning.
# (bedtime "HH:MM", minutes to fall asleep, wake-up "HH:MM", [(long wake-up at "HH:MM", minutes), ...])
HANA = [
    ("23:40", 18, "07:30", []),                      # Sun
    ("00:50", 25, "07:40", [("03:40", 25)]),         # Mon, exam week starts
    ("01:30", 30, "07:45", []),                      # Tue
    ("02:10", 15, "08:00", []),                      # Wed, very late study night
    ("00:20", 35, "07:30", [("04:10", 30)]),         # Thu, exam morning
    ("01:00", 20, "10:00", []),                      # Fri, sleeps in
    ("00:30", 15, "09:30", []),                      # Sat
    ("23:50", 40, "07:30", [("03:20", 20)]),         # Sun
    ("00:40", 20, "07:40", []),                      # Mon
    ("01:50", 25, "07:45", [("04:30", 15)]),         # Tue
    ("23:30", 12, "07:30", []),                      # Wed, last exam done
    ("00:10", 15, "07:40", []),                      # Thu
    ("01:20", 20, "09:45", []),                      # Fri
    ("00:45", 35, "07:50", [("03:30", 28)]),         # Sat, presentation prep
]
MARK = [
    ("22:50", 10, "06:15", [("02:10", 35)]),          # Sun, toddler teething
    ("23:05", 8, "06:15", [("01:40", 20)]),          # Mon
    ("23:50", 20, "06:15", []),                      # Tue, late work emails
    ("22:55", 8, "06:15", [("03:05", 40)]),          # Wed
    ("23:10", 10, "06:15", []),                      # Thu
    ("23:40", 12, "06:40", [("02:30", 25)]),         # Fri
    ("22:45", 9, "06:30", []),                       # Sat
    ("22:50", 10, "06:15", [("01:55", 30)]),         # Sun
    ("23:00", 9, "06:15", []),                       # Mon
    ("00:05", 25, "06:15", []),                      # Tue, deadline, late screen
    ("23:00", 8, "06:15", [("02:45", 45)]),          # Wed
    ("23:15", 10, "06:15", []),                      # Thu
    ("23:30", 12, "06:45", [("03:15", 20)]),         # Fri
    ("22:55", 10, "06:30", [("02:40", 40)]),         # Sat
]


def _at(evening: date, hhmm: str) -> datetime:
    h, m = map(int, hhmm.split(":"))
    d = evening if h >= 12 else evening + timedelta(days=1)
    return datetime(d.year, d.month, d.day, h, m, tzinfo=TZ)


def build_nights(spec, last_morning: date, seed: int) -> list[Night]:
    rng = random.Random(seed)
    nights = []
    for k, (bed_s, latency, wake_s, wakes) in enumerate(spec):
        evening = last_morning - timedelta(days=len(spec) - k)
        bed, wake = _at(evening, bed_s), _at(evening, wake_s)
        long_wakes = sorted((_at(evening, t), d) for t, d in wakes)
        t = bed + timedelta(minutes=latency)
        stages, cycle = [], 0
        while t < wake:
            cycle += 1
            plan = [("core", rng.uniform(15, 30)),
                    ("deep", rng.uniform(15, 35) if cycle <= 3 else rng.uniform(0, 8)),
                    ("core", rng.uniform(10, 25)),
                    ("rem", rng.uniform(8, 15) + 4 * cycle)]
            if rng.random() < 0.4:
                plan.append(("awake", rng.uniform(0.5, 3)))
            for kind, mins in plan:
                if mins < 0.5 or t >= wake:
                    continue
                end = min(wake, t + timedelta(minutes=mins))
                stages.append((t, end, kind))
                t = end
                if long_wakes and t >= long_wakes[0][0]:
                    _, dur = long_wakes.pop(0)
                    end = min(wake, t + timedelta(minutes=dur))
                    stages.append((t, end, "awake"))
                    t = end
        nights.append(Night(bed=bed, up=wake + timedelta(minutes=rng.uniform(4, 15)), stages=stages))
    return nights


def run_pipeline(flag: str, path: Path, out: Path):
    subprocess.run([sys.executable, str(ROOT / "scripts" / "wearable_pipeline.py"), "process", flag, str(path), "-o", str(out)],
                   check=True, stdout=subprocess.DEVNULL)


def label(path: Path, persona: str, name: str):
    d = json.loads(path.read_text(encoding="utf-8"))
    d["persona"] = persona
    d["simulated"] = True
    d.setdefault("notes", []).insert(0, f"SIMULATED demo data for the fictional persona {name}. Nobody slept these nights.")
    # Samsung exports don't name the watch model; Mark wears a Galaxy Watch
    for n in d["nights"]:
        if persona == "mark":
            n["source"] = {**n["source"], "name": "Galaxy Watch", "devices": ["Galaxy Watch"]}
        n["provenance"] = {**n.get("provenance", {}), "source_type": "simulated_persona", "persona": persona}
    path.write_text(json.dumps(d, indent=1), encoding="utf-8")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--last-morning", help="date of the last morning, YYYY-MM-DD (default today)")
    a = ap.parse_args(argv)
    lm = date.fromisoformat(a.last_morning) if a.last_morning else date.today()
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        write_apple(build_nights(HANA, lm, 11), tmp / "hana")
        run_pipeline("--apple", tmp / "hana" / "export.zip", OUT / "hana_sleep.json")
        write_samsung(build_nights(MARK, lm, 23), tmp / "mark")
        run_pipeline("--samsung", tmp / "mark", OUT / "mark_sleep.json")
    label(OUT / "hana_sleep.json", "hana", "Hana")
    label(OUT / "mark_sleep.json", "mark", "Mark")
    print("wrote", OUT / "hana_sleep.json", "and", OUT / "mark_sleep.json")


if __name__ == "__main__":
    main()
