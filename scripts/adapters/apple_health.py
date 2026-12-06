"""
Apple Health adapter (Apple Watch sleep)
========================================

Reads the file you get from the iPhone Health app
(profile picture → Export All Health Data → export.zip) and returns SleepWell
sleep samples.

Parsing is done by the open-source `parse-apple-health-data` package
(MIT licence, https://github.com/soomelauri/parse_apple_health_data). This adapter
only converts its output into SleepWell's own format.

Apple sleep values and how SleepWell reads them:
  HKCategoryValueSleepAnalysisInBed              -> in_bed
  HKCategoryValueSleepAnalysisAwake              -> awake
  HKCategoryValueSleepAnalysisAsleepCore / Deep / REM / Unspecified, and the
  older HKCategoryValueSleepAnalysisAsleep       -> asleep (stage kept for the chart)
"""
from __future__ import annotations

import re
import tempfile
import zipfile
from pathlib import Path

from sleep_model import SleepSample

SLEEP_TYPE = "HKCategoryTypeIdentifierSleepAnalysis"
KIND = {
    "HKCategoryValueSleepAnalysisInBed": "in_bed",
    "HKCategoryValueSleepAnalysisAwake": "awake",
    "HKCategoryValueSleepAnalysisAsleep": "asleep",
    "HKCategoryValueSleepAnalysisAsleepUnspecified": "asleep",
    "HKCategoryValueSleepAnalysisAsleepCore": "asleep",
    "HKCategoryValueSleepAnalysisAsleepDeep": "asleep",
    "HKCategoryValueSleepAnalysisAsleepREM": "asleep",
    # very old exports stored numbers: 0 in bed, 1 asleep, 2 awake
    "0": "in_bed", "1": "asleep", "2": "awake",
}


STAGE = {
    "HKCategoryValueSleepAnalysisAsleepCore": "light",
    "HKCategoryValueSleepAnalysisAsleepDeep": "deep",
    "HKCategoryValueSleepAnalysisAsleepREM": "rem",
}


class AppleHealthError(ValueError):
    pass


def _find_xml(path: Path, workdir: Path) -> Path:
    """Accept export.zip, the unzipped folder, or export.xml itself."""
    if path.is_dir():
        for cand in (path / "export.xml", path / "apple_health_export" / "export.xml"):
            if cand.exists():
                return cand
        raise AppleHealthError(f"No export.xml found in {path}")
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as z:
            names = [n for n in z.namelist() if n.endswith("/export.xml") or n == "export.xml"]
            if not names:
                raise AppleHealthError(f"{path.name} doesn't contain export.xml. Is it an Apple Health export?")
            z.extract(names[0], workdir)
            return workdir / names[0]
    if path.suffix.lower() == ".xml":
        return path
    raise AppleHealthError(f"Expected export.zip, export.xml or the unzipped export folder, got {path.name}")


_POSSESSIVE = re.compile(r"^.{1,60}?['\u2019]s\s+(?=\S)")


def anonymise(name: str | None) -> str | None:
    """Drop the owner's name that iOS puts in device and source names.

    "Ahmad's Apple Watch" -> "Apple Watch", "Balqis’s iPhone" -> "iPhone".
    App names without a possessive (e.g. "AutoSleep") are kept as they are.
    """
    if not name:
        return name
    return _POSSESSIVE.sub("", name.strip()) or name


def _device_name(device: str | None) -> str | None:
    if not device or device == "unknown":
        return None
    m = re.search(r"name:([^,>]+)", device)
    return anonymise(m.group(1).strip()) if m else None


def load(path: str | Path) -> tuple[list[SleepSample], list[str]]:
    try:
        from parse_apple_health_data import load_health_data
    except ImportError as e:  # pragma: no cover
        raise AppleHealthError("Install the Apple Health parser first: pip install parse-apple-health-data") from e

    path = Path(path)
    if not path.exists():
        raise AppleHealthError(f"File not found: {path}")
    notes = []
    with tempfile.TemporaryDirectory() as tmp:
        xml = _find_xml(path, Path(tmp))
        frames = load_health_data(str(xml)).to_dataframes()
    df = frames.get(SLEEP_TYPE)
    if df is None or df.empty:
        raise AppleHealthError("This export has no sleep records. Sleep tracking needs an Apple Watch "
                               "(or another app that writes sleep to Apple Health).")

    samples, skipped = [], 0
    for r in df.itertuples(index=False):
        kind = KIND.get(str(r.value))
        if kind is None or r.end_date <= r.start_date:
            skipped += 1
            continue
        samples.append(SleepSample(
            start=r.start_date, end=r.end_date, kind=kind,
            source=anonymise(str(r.source_name)), platform="apple_health",
            utc_offset_min=int(r.start_date.utcoffset().total_seconds() // 60),
            device=_device_name(r.device), raw=str(r.value), stage=STAGE.get(str(r.value))))
    sources = sorted({s.source for s in samples})
    notes.append(f"Apple Health: {len(samples)} sleep records from {', '.join(sources) or 'no source'}.")
    if skipped:
        notes.append(f"Skipped {skipped} sleep records with an unknown value or zero length.")
    return samples, notes
