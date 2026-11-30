#!/usr/bin/env python3
"""
SleepWell wearable pipeline
===========================

Turns your own Apple Watch or Galaxy Watch sleep export into the file the
SleepWell dashboard reads (sleep_data.json). Everything runs on your computer;
nothing is uploaded anywhere.

Get your export:
  Apple Watch  -> iPhone Health app -> profile picture -> Export All Health Data
                  (gives export.zip)
  Galaxy Watch -> Samsung Health -> Settings -> Download personal data
                  (gives a folder of CSV files)

Usage:
    python scripts/wearable_pipeline.py process --apple path/to/export.zip -o sleep_data.json
    python scripts/wearable_pipeline.py process --samsung path/to/samsunghealth_folder -o sleep_data.json
    python scripts/wearable_pipeline.py inspect --apple path/to/export.zip

Then open SleepWell -> Sleep Journal -> "Load your sleep file" and pick sleep_data.json.

Parsing is done by two open-source libraries (both MIT licence):
  parse-apple-health-data  https://github.com/soomelauri/parse_apple_health_data
  samsung-health-sdk       https://pypi.org/project/samsung-health-sdk/
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from adapters import apple_health, samsung_health  # noqa: E402
from sleep_model import RULES, NightParams, build_nights, params_dict, summarise  # noqa: E402

SCHEMA_VERSION = "2.0"


def collect(a) -> tuple[list, list, list]:
    samples, sources, errors = [], [], []
    jobs = []
    if a.apple:
        jobs.append(("apple_health", a.apple, lambda p: apple_health.load(p)))
    if a.samsung:
        jobs.append(("samsung_health", a.samsung, lambda p: samsung_health.load(p, a.samsung_clock)))
    for platform, path, fn in jobs:
        try:
            s, notes = fn(path)
            samples += s
            sources.append({"platform": platform, "notes": notes})  # no file names or paths: they can contain names
        except (apple_health.AppleHealthError, samsung_health.SamsungHealthError, OSError) as e:
            errors.append({"platform": platform, "file": Path(path).name, "error": str(e)})  # printed only
    return samples, sources, errors


def build(a) -> dict:
    p = NightParams(long_wake_min=a.long_wake_min)
    samples, sources, errors = collect(a)
    nights = build_nights(samples, p)
    if a.last:
        nights = nights[-a.last:]
    synthetic = a.synthetic
    if synthetic:
        for n in nights:
            n["provenance"] = {"source_type": "synthetic_sample"}
    return {
        "schema_version": SCHEMA_VERSION,
        "kind": "sleepwell_nights",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "synthetic": synthetic,
        "sources": sources,
        "parameters": params_dict(p),
        "rules": RULES,
        "nights": nights,
        "summary": summarise(nights),
        "errors": [{"platform": e["platform"], "error": e["error"]} for e in errors],
    }


def cmd_process(a):
    if not (a.apple or a.samsung):
        sys.exit("Pass --apple <export.zip> and/or --samsung <export folder>.")
    out = build(a)
    for e in out["errors"]:
        print(f"FAIL {e['platform']}: {e['error']}", file=sys.stderr)
    for s in out["sources"]:
        for note in s["notes"]:
            print("note:", note)
    for n in out["nights"]:
        m = n["metrics"]
        print(f"ok   night of {n['night_of']}: asleep {n['clock']['asleep']} to {n['clock']['woke']}, "
              f"{m['asleep_min']} min asleep, {m['long_wakes']} wake-ups, data {n['data_quality']}")
    if not out["nights"]:
        sys.exit("No nights with at least an hour of sleep were found, so nothing was written.")
    Path(a.output).parent.mkdir(parents=True, exist_ok=True)
    Path(a.output).write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"wrote {a.output} ({len(out['nights'])} nights)")


def cmd_inspect(a):
    samples, sources, errors = collect(a)
    for e in errors:
        print(f"FAIL {e['file']}: {e['error']}")
    for s in sources:
        print(s["platform"])
        for note in s["notes"]:
            print("  ", note)
    if samples:
        first, last = min(x.start for x in samples), max(x.end for x in samples)
        by = {}
        for x in samples:
            by.setdefault((x.source, x.kind), 0)
            by[(x.source, x.kind)] += 1
        print(f"  {len(samples)} samples from {first:%Y-%m-%d} to {last:%Y-%m-%d}")
        for (src, kind), k in sorted(by.items()):
            print(f"    {src:24} {kind:7} {k}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("process", "inspect"):
        s = sub.add_parser(name)
        s.add_argument("--apple", help="Apple Health export.zip, export.xml or unzipped folder")
        s.add_argument("--samsung", help="unzipped Samsung Health 'Download personal data' folder")
        s.add_argument("--samsung-clock", choices=["auto", "local", "utc"], default="auto",
                       help="how to read Samsung date-time strings (default: auto-detect)")
    pp = sub.choices["process"]
    pp.add_argument("-o", "--output", default="sleep_data.json")
    pp.add_argument("--last", type=int, help="keep only the most recent N nights")
    pp.add_argument("--long-wake-min", type=int, default=NightParams.long_wake_min,
                    help="shortest awake period listed as a wake-up (minutes, default 5)")
    pp.add_argument("--synthetic", action="store_true",
                    help="mark the output as synthetic sample data (for files from make_sample_exports.py)")
    a = ap.parse_args(argv)
    {"process": cmd_process, "inspect": cmd_inspect}[a.cmd](a)


if __name__ == "__main__":
    main()
