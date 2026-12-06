"""Tests for the wearable pipeline. All data here is SYNTHETIC and built inside the tests."""
import csv
import json
import sys
import zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import make_sample_exports as mse  # noqa: E402
import wearable_pipeline as wp  # noqa: E402
from adapters import apple_health, samsung_health  # noqa: E402
from sleep_model import NightParams, SleepSample, build_nights, summarise  # noqa: E402

KST = timezone(timedelta(hours=9))


def t(day, hh, mm):
    return datetime(2026, 11, day, hh, mm, tzinfo=KST)


def S(a, b, kind, source="Apple Watch"):
    return SleepSample(start=a, end=b, kind=kind, source=source, platform="apple_health", utc_offset_min=540)


def one_night():
    """In bed 23:00, asleep 23:20, brief wake 01:00-01:02, long wake 03:00-03:25, up at 07:00."""
    return [
        S(t(20, 23, 0), t(21, 7, 10), "in_bed", "iPhone"),
        S(t(20, 23, 20), t(21, 1, 0), "asleep"),
        S(t(21, 1, 0), t(21, 1, 2), "awake"),
        S(t(21, 1, 2), t(21, 3, 0), "asleep"),
        S(t(21, 3, 0), t(21, 3, 25), "awake"),
        S(t(21, 3, 25), t(21, 7, 0), "asleep"),
    ]


# --------------------------------------------------------------------------- #
# Night model
# --------------------------------------------------------------------------- #
def test_one_night_metrics_and_insights():
    [n] = build_nights(one_night())
    m = n["metrics"]
    assert n["night_of"] == "2026-11-20" and n["wake_date"] == "2026-11-21"
    assert n["clock"] == {"bed": "11:00 PM", "asleep": "11:20 PM", "woke": "7:00 AM", "up": "7:10 AM"}
    assert m["fell_asleep_min"] == 20
    assert m["time_in_bed_min"] == 8 * 60 + 10
    assert m["asleep_min"] == 460 - 27          # 23:20-07:00 minus 2 + 25 awake
    assert m["long_wakes"] == 1 and m["brief_wakes"] == 1
    assert n["wakes"][0]["at"] == "3:00 AM" and n["wakes"][0]["until"] == "3:25 AM"
    kinds = [i["kind"] for i in n["insights"]]
    assert kinds == ["sleep_window", "asleep", "fell_asleep", "wake", "brief_wakes"]
    assert n["since_noon"]["asleep"] == 11 * 60 + 20


def test_no_banned_language():
    [n] = build_nights(one_night())
    import re
    text = " ".join(i["text"] for i in n["insights"]).lower()
    for word in ("deep sleep", "rem", "score", "insomnia", "disorder", "poor sleep", "bad night", "good night",
                 "calm night", "slow", "quickly", "too", "should", "healthy", "quite a bit", "steady"):
        assert not re.search(rf"\b{word}\b", text), word


def test_watch_only_has_no_time_in_bed():
    [n] = build_nights([s for s in one_night() if s.kind != "in_bed"])
    assert n["has_in_bed"] is False
    assert n["metrics"]["time_in_bed_min"] is None and n["metrics"]["fell_asleep_min"] is None
    assert "fell_asleep" not in [i["kind"] for i in n["insights"]]


def test_after_midnight_start_belongs_to_previous_evening():
    [n] = build_nights([S(t(21, 1, 30), t(21, 8, 0), "asleep")])
    assert n["night_of"] == "2026-11-20"


def test_gap_inside_sleep_is_no_data_not_sleep():
    [n] = build_nights([S(t(20, 23, 0), t(21, 2, 0), "asleep"), S(t(21, 3, 0), t(21, 7, 0), "asleep")])
    assert n["metrics"]["no_data_min"] == 60
    assert n["metrics"]["asleep_min"] == 7 * 60
    assert "no_data" in [i["kind"] for i in n["insights"]]


def test_nap_is_noted_but_not_merged():
    nap = [S(t(21, 15, 0), t(21, 15, 40), "asleep")]   # afternoon of the 21st -> night of the 21st
    long_nap = [S(t(20, 14, 0), t(20, 14, 50), "asleep")]  # afternoon of the 20th -> same night as one_night
    nights = build_nights(one_night() + nap + long_nap)
    main = next(n for n in nights if n["night_of"] == "2026-11-20")
    assert main["metrics"]["other_sleep_min"] == 50
    assert "other_sleep" in [i["kind"] for i in main["insights"]]
    assert all(n["night_of"] != "2026-11-21" for n in nights)  # a 40-min nap alone isn't a night


def test_duplicate_sources_use_one_primary():
    phone_copy = [S(s.start, s.end, s.kind, "AutoSleep") for s in one_night() if s.kind == "asleep"][:1]
    [n] = build_nights(one_night() + phone_copy)
    assert n["source"]["name"] == "Apple Watch"
    assert n["metrics"]["asleep_min"] == 433


def test_summary_needs_three_nights():
    assert summarise(build_nights(one_night()))["available"] is False
    nights = build_nights(mse_samples(5))
    s = summarise(nights)
    assert s["available"] and s["nights"] == 5 and len(s["insights"]) >= 3


def mse_samples(k):
    out = []
    for i, night in enumerate(mse.make_nights(k, date(2026, 11, 27))):
        out.append(SleepSample(night.bed, night.up, "in_bed", "iPhone", "synthetic", 540))
        for a, b, kind in night.stages:
            out.append(SleepSample(a, b, "awake" if kind == "awake" else "asleep", "Apple Watch", "synthetic", 540))
    return out


# --------------------------------------------------------------------------- #
# Apple Health adapter (through parse-apple-health-data)
# --------------------------------------------------------------------------- #
def _apple_zip(tmp_path, records):
    body = '<?xml version="1.0" encoding="UTF-8"?>\n<HealthData locale="en_KR">\n' + "".join(records) + "</HealthData>\n"
    p = tmp_path / "export.zip"
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("apple_health_export/export.xml", body)
    return p


def _rec(value, start, end, source="Apple Watch", meta=True):
    m = '<MetadataEntry key="HKTimeZone" value="Asia/Seoul"/>' if meta else ""
    return (f'<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="{source}" sourceVersion="11" '
            f'device="&lt;&lt;HKDevice: 0x1&gt;, name:Apple Watch, model:Watch&gt;" creationDate="{end}" '
            f'startDate="{start}" endDate="{end}" value="HKCategoryValueSleepAnalysis{value}">{m}</Record>\n')


def test_apple_adapter_maps_values(tmp_path):
    z = _apple_zip(tmp_path, [
        _rec("InBed", "2026-11-20 23:00:00 +0900", "2026-11-21 07:00:00 +0900", "iPhone"),
        _rec("AsleepCore", "2026-11-20 23:10:00 +0900", "2026-11-21 01:00:00 +0900"),
        _rec("AsleepDeep", "2026-11-21 01:00:00 +0900", "2026-11-21 02:00:00 +0900", meta=False),
        _rec("Awake", "2026-11-21 02:00:00 +0900", "2026-11-21 02:10:00 +0900"),
        _rec("AsleepREM", "2026-11-21 02:10:00 +0900", "2026-11-21 04:00:00 +0900"),
        _rec("Asleep", "2026-11-21 04:00:00 +0900", "2026-11-21 06:50:00 +0900"),   # legacy value
        _rec("Mystery", "2026-11-21 06:50:00 +0900", "2026-11-21 06:55:00 +0900"),  # unknown -> skipped
    ])
    samples, notes = apple_health.load(z)
    assert [s.kind for s in samples] == ["in_bed", "asleep", "asleep", "awake", "asleep", "asleep"]
    assert samples[1].device == "Apple Watch" and samples[1].utc_offset_min == 540
    assert any("Skipped 1" in n for n in notes)
    [n] = build_nights(samples)
    assert n["metrics"]["asleep_min"] == 7 * 60 + 40 - 10 and n["metrics"]["long_wakes"] == 1


def test_apple_adapter_without_sleep_explains(tmp_path):
    z = _apple_zip(tmp_path, ['<Record type="HKQuantityTypeIdentifierStepCount" sourceName="iPhone" unit="count" '
                              'creationDate="2026-11-20 10:00:00 +0900" startDate="2026-11-20 10:00:00 +0900" '
                              'endDate="2026-11-20 10:01:00 +0900" value="5"/>\n'])
    with pytest.raises(apple_health.AppleHealthError, match="no sleep records"):
        apple_health.load(z)


# --------------------------------------------------------------------------- #
# Samsung Health adapter (through samsung-health-sdk)
# --------------------------------------------------------------------------- #
def _samsung_dir(tmp_path, rows, utc=True, sessions=None):
    d = tmp_path / "samsung"
    d.mkdir()
    fmt = lambda dt: (dt.astimezone(timezone.utc) if utc else dt).strftime("%Y-%m-%d %H:%M:%S.000")  # noqa: E731
    with open(d / "com.samsung.health.sleep_stage.20261127000000.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["com.samsung.health.sleep_stage", "1", "2"])
        w.writerow(["start_time", "end_time", "time_offset", "sleep_id", "datauuid", "stage"])
        for i, (a, b, stage) in enumerate(rows):
            w.writerow([fmt(a), fmt(b), "UTC+0900", "night1", f"u{i}", stage])
    if sessions:
        with open(d / "com.samsung.shealth.sleep.20261127000000.csv", "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["com.samsung.shealth.sleep", "1", "2"])
            w.writerow(["com.samsung.health.sleep.start_time", "com.samsung.health.sleep.end_time",
                        "com.samsung.health.sleep.time_offset", "com.samsung.health.sleep.datauuid"])
            for uid, a, b in sessions:
                w.writerow([fmt(a), fmt(b), "UTC+0900", uid])
    return d


STAGE_ROWS = [(t(20, 23, 30), t(21, 2, 0), 40002), (t(21, 2, 0), t(21, 2, 15), 40001), (t(21, 2, 15), t(21, 7, 0), 40004)]


@pytest.mark.parametrize("utc", [True, False])
def test_samsung_clock_auto_detect(tmp_path, utc):
    samples, notes = samsung_health.load(_samsung_dir(tmp_path, STAGE_ROWS, utc=utc))
    [n] = build_nights(samples)
    assert n["clock"]["asleep"] == "11:30 PM" and n["clock"]["woke"] == "7:00 AM"
    assert n["metrics"]["long_wakes"] == 1 and n["metrics"]["asleep_min"] == 450 - 15
    assert ("read as UTC" if utc else "read as local time") in notes[0]


def test_samsung_session_without_stages(tmp_path):
    d = _samsung_dir(tmp_path, STAGE_ROWS, sessions=[
        ("night1", t(20, 23, 30), t(21, 7, 0)),            # has stages -> not duplicated
        ("night2", t(21, 23, 0), t(22, 6, 30)),            # no stage detail
    ])
    samples, notes = samsung_health.load(d)
    nights = build_nights(samples)
    assert [n["night_of"] for n in nights] == ["2026-11-20", "2026-11-21"]
    assert nights[1]["metrics"]["asleep_min"] == 450 and nights[1]["metrics"]["long_wakes"] == 0
    assert any("no stage detail" in x for x in notes)


# --------------------------------------------------------------------------- #
# End to end
# --------------------------------------------------------------------------- #
def test_pipeline_end_to_end_both_platforms_agree(tmp_path):
    nights = mse.make_nights(7, date(2026, 11, 27))
    zp = mse.write_apple(nights, tmp_path / "apple")
    sd = mse.write_samsung(nights, tmp_path / "samsung")
    outs = {}
    for flag, path in (("--apple", zp), ("--samsung", sd)):
        out = tmp_path / f"{flag[2:]}.json"
        wp.main(["process", flag, str(path), "-o", str(out), "--synthetic"])
        outs[flag] = json.loads(out.read_text())
    a, s = outs["--apple"], outs["--samsung"]
    assert a["schema_version"] == "2.0" and a["kind"] == "sleepwell_nights" and a["synthetic"] is True
    assert len(a["nights"]) == len(s["nights"]) == 7
    for x, y in zip(a["nights"], s["nights"]):
        assert x["metrics"]["asleep_min"] == y["metrics"]["asleep_min"]
        assert x["clock"]["asleep"] == y["clock"]["asleep"] and x["clock"]["woke"] == y["clock"]["woke"]
        assert x["provenance"]["source_type"] == "synthetic_sample"
    assert a["summary"]["available"] and "file" not in a["sources"][0]  # no file names or paths stored


def test_long_wake_threshold_param():
    p = NightParams(long_wake_min=1)
    [n] = build_nights(one_night(), p)
    assert n["metrics"]["long_wakes"] == 2 and n["metrics"]["brief_wakes"] == 0


def test_every_non_watch_insight_has_a_source():
    nights = build_nights(one_night())
    for i in nights[0]["insights"]:
        assert i["basis"] == "watch" or i["basis"].startswith("kb-")
    assert all(i["tone"] in ("neutral", "notice") for i in nights[0]["insights"])


def test_rules_are_published():
    import sleep_model
    ids = {r["id"] for r in sleep_model.RULES}
    assert {"stages_as_labelled", "wake_5min", "night_noon"} <= ids


def test_owner_names_are_removed(tmp_path):
    assert apple_health.anonymise("Ahmad's Apple Watch") == "Apple Watch"
    assert apple_health.anonymise("Balqis\u2019s iPhone") == "iPhone"
    assert apple_health.anonymise("AutoSleep") == "AutoSleep"
    z = _apple_zip(tmp_path, [
        _rec("InBed", "2026-11-20 23:00:00 +0900", "2026-11-21 07:00:00 +0900", "Ahmad's iPhone"),
        _rec("AsleepCore", "2026-11-20 23:10:00 +0900", "2026-11-21 06:50:00 +0900", "Ahmad's Apple Watch"),
    ])
    out = tmp_path / "out.json"
    wp.main(["process", "--apple", str(z), "-o", str(out)])
    text = out.read_text()
    assert "Ahmad" not in text and "export.zip" not in text
    assert json.loads(text)["nights"][0]["source"]["name"] == "Apple Watch"


# --------------------------------------------------------------------------- #
# Sleep stages: passed through exactly as the watch labelled them
# --------------------------------------------------------------------------- #
def test_samsung_stages_passed_through(tmp_path):
    samples, _ = samsung_health.load(_samsung_dir(tmp_path, STAGE_ROWS))
    [n] = build_nights(samples)
    st = n["stages"]
    assert st["available"] and st["names"]["light"] == "Light"
    assert st["minutes"]["light"] == 150 and st["minutes"]["awake"] == 15 and st["minutes"]["rem"] == 285
    assert [g["stage"] for g in st["segments"]] == ["light", "awake", "rem"]
    assert st["segments"][0]["start_min"] == n["sleep_start_min"] and st["segments"][-1]["end_min"] == n["sleep_end_min"]
    # stages never change the asleep total
    assert n["metrics"]["asleep_min"] == st["minutes"]["light"] + st["minutes"]["rem"]


def test_unstaged_sleep_marks_stages_unavailable(tmp_path):
    d = _samsung_dir(tmp_path, STAGE_ROWS, sessions=[("night2", t(21, 23, 0), t(22, 6, 30))])
    samples, _ = samsung_health.load(d)
    n2 = build_nights(samples)[-1]
    assert not n2["stages"]["available"] and n2["stages"]["minutes"]["unspecified"] == 450
    assert any("didn't label sleep stages" in c for c in n2["caveats"])


def test_stage_requires_asleep_kind():
    with pytest.raises(ValueError):
        SleepSample(start=t(20, 23, 0), end=t(21, 0, 0), kind="awake", source="x", platform="synthetic", stage="rem")
