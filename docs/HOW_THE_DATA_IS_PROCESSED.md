# How SleepWell processes sleep data

SleepWell's pipeline turns a watch export into one `sleep_data.json` file that the app loads. It runs on your own computer; nothing is uploaded.

```
Watch export  →  wearable_pipeline.py  →  sleep_data.json  →  Sleep Journal
(export.zip or    (open-source parser +    (nights, labels,     (in your
 Samsung folder)   SleepWell's rules)        insights)            browser)
```

## Commands

```bash
pip install -r requirements.txt

# See what's in an export first (prints no health values)
python scripts/wearable_pipeline.py inspect --apple path/to/export.zip

# Convert
python scripts/wearable_pipeline.py process --apple path/to/export.zip -o sleep_data.json
python scripts/wearable_pipeline.py process --samsung path/to/samsunghealth_folder -o sleep_data.json
```

| Option | What it does |
|---|---|
| `--last 30` | Keep only the latest 30 nights. |
| `--long-wake-min 10` | List only wake-ups of 10+ minutes (default 5). |
| `--samsung-clock utc` / `local` | Use if Samsung times look shifted by your time-zone offset. |

If you serve the app (not double-click), you can also put `sleep_data.json` next to `app/index.html` and it loads automatically.

## Parsing: two open-source libraries

| Export | Library |
|---|---|
| Apple Health | [parse-apple-health-data](https://github.com/soomelauri/parse_apple_health_data) by Lauri Soome (MIT) |
| Samsung Health | [samsung-health-sdk](https://pypi.org/project/samsung-health-sdk/) (MIT; unofficial, not made by Samsung) |

## SleepWell never analyses raw sensor signals

Whether you were asleep, awake or in bed comes only from the labels your watch already wrote (Apple HealthKit `HKCategoryValueSleepAnalysis`; Samsung Health sleep stages: awake, light, deep, REM). SleepWell groups and displays those labels.

SleepWell's own code (`scripts/adapters/`, `scripts/sleep_model.py`) turns the parsers' output into nights. Every rule is listed, with its basis, in `RULES` in `sleep_model.py`, in each `sleep_data.json`, and in the app under *Where these numbers come from*. Rules marked as SleepWell display choices are not clinical definitions.

- **Stages are shown as labelled, never interpreted.** The Journal's stage chart shows the watch's own core/light, deep and REM labels, like the Apple Health and Samsung Health charts. Every total and insight counts them all as *asleep*, and the chart notes that wrist devices estimate stages much less reliably than a lab sleep study.
- **Short rests aren't nights.** Sleep periods under 60 minutes are not treated as a night, matching Apple's own behaviour.
- **One night per evening.** Sleep that starts before noon belongs to the previous evening. The longest sleep is the night; other sleep that day (a nap) is noted but not merged.
- **One source per night.** If several apps recorded the same sleep, the one with the most asleep time is used (watches win ties). Time in bed can come from another source, such as the iPhone's bedtime schedule.
- **Wake-ups.** Awake periods of 5+ minutes inside the night are listed; shorter ones are counted together. The 5 minutes is a display choice, not a clinical cut-off. The one sleep-science statement the app makes about them ("brief awakenings are a normal part of sleep") cites Bonnet & Arand, *EEG Arousal Norms by Age*, J Clin Sleep Med 2007.
- **Gaps are not sleep.** Minutes inside the night with no watch data are shown as *No data*.
- **Samsung clock times.** Samsung CSVs store a date-time plus a `time_offset`. Exports differ on whether that date-time is UTC or local, so the pipeline checks which reading puts sleep in the evening and records its choice in the output.

## The output file

`sleep_data.json` (schema 2.0) has one entry per night (times, segments, the watch's stage labels, metrics, insights, caveats) and a summary across nights.

- No file names or paths are stored.
- The owner's name that iOS adds to device names ("Ahmad's Apple Watch") is removed.
- It still contains sleep times, so only share it with the person's permission.

Every value carries a `source_type` (`wearable_export`, `synthetic_sample`, `simulated_persona`, `user_input`, `ai_generated`), and the app labels each.

## Sample data

The app ships with 14 synthetic nights. To make your own:

```bash
python scripts/make_sample_exports.py -o sample_exports --nights 14
python scripts/wearable_pipeline.py process --apple sample_exports/apple/export.zip --synthetic -o app/sample_sleep_data.json
python build.py
```

## Tested with

Synthetic exports only so far (`tests/`). If you try a real export and something looks off, please open an issue with the `inspect` output; it contains no health values. Never attach a real export.
