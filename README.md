# SleepWell

A mindful sleep awareness and reflection prototype: an aquarium that grows with reflection, a sea otter for bedtime and morning check-ins, a sleep journal and dashboard built on your own Apple Watch or Galaxy Watch sleep data, synthesised water ambience, and Marina the mermaid sleep guide.

## What's here

| Path | What it is |
|---|---|
| `app/index.html` | The whole app in one page (vanilla HTML/CSS/JS). Built from `app/parts/` by `build.py`. |
| `build.py` | Rebuilds `app/index.html` from `app/parts/`. |
| `app/sample_sleep_data.json` | 14 synthetic sample nights, built into the page so the dashboard works before you load your own. |
| `scripts/wearable_pipeline.py` | Turns your Apple Health or Samsung Health export into `sleep_data.json`. |
| `scripts/adapters/` | One adapter per export format; each wraps an open-source parser. |
| `scripts/sleep_model.py` | Groups sleep into nights and writes the plain-language insights. |
| `scripts/make_sample_exports.py` | Makes synthetic Apple and Samsung exports for demos and tests. |
| `scripts/fetch_knowledge.py` | Fetches draft sleep-education cards from MedlinePlus and PubMed for review. |
| `app/knowledge_cards.json` | Fetched cards and their review status (created by the script). Only approved cards are built into the app. |
| `tests/` | Pipeline tests (synthetic data generated inside the tests only). |

## Run it locally

Open `app/index.html` in a browser (double-click works), or serve it:

```bash
cd app
python -m http.server 8000      # open http://localhost:8000
```
In VS Code, the **Live Server** extension also works: right-click `app/index.html` → *Open with Live Server*.

Marina answers from pre-written content when run locally. In the published Claude artifact she uses live Claude (each viewer is asked once).

If the fish and otter don't move, your device is asking for reduced motion (on Windows: *Settings → Accessibility → Visual effects → Animation effects*). Tap **Turn on** in the banner, or choose *Full motion* in SleepWell's Settings. Water sounds start with the **Sound** button at the top.

## Editing the app

Edit the files in `app/parts/`, then rebuild the page:

```bash
python build.py
```
This writes `app/index.html`, a single self-contained page. Don't edit `index.html` by hand, as the next build overwrites it.

## Use your own sleep data

SleepWell reads the sleep your watch already tracks. You export it from your phone, convert it on your computer, and load the result in the app. Nothing is uploaded anywhere.

**1. Export from your phone**

| Watch | How to export | You get |
|---|---|---|
| Apple Watch | iPhone **Health** app → your profile picture → **Export All Health Data** | `export.zip` |
| Galaxy Watch | **Samsung Health** → Settings → **Download personal data** | a folder of CSV files |

**2. Convert it**

```bash
pip install -r requirements.txt
python scripts/wearable_pipeline.py process --apple path/to/export.zip -o sleep_data.json
# or
python scripts/wearable_pipeline.py process --samsung path/to/samsunghealth_folder -o sleep_data.json
```
Run `inspect` instead of `process` to see what's in the export first. Useful options: `--last 30` (keep the latest 30 nights), `--long-wake-min 10` (only list wake-ups of 10+ minutes), `--samsung-clock utc|local` (if Samsung times look shifted by your time-zone offset).

**3. Load it**

In SleepWell → **Sleep Journal** → **Load your own sleep data**, pick `sleep_data.json`. It stays in your browser. If you serve the app, you can also put `sleep_data.json` next to `index.html` and it loads automatically.

**No watch?** The app shows synthetic sample nights until you load your own. To make your own sample exports:
```bash
python scripts/make_sample_exports.py -o sample_exports --nights 14
python scripts/wearable_pipeline.py process --apple sample_exports/apple/export.zip --synthetic -o app/sample_sleep_data.json
python build.py
```

## How the data is processed

Parsing is done by two existing open-source libraries, installed from PyPI (both MIT licence):

| Export | Library |
|---|---|
| Apple Health | [parse-apple-health-data](https://github.com/soomelauri/parse_apple_health_data) by Lauri Soome |
| Samsung Health | [samsung-health-sdk](https://pypi.org/project/samsung-health-sdk/) (unofficial, not made by Samsung) |

**SleepWell never analyses raw sensor signals.** Whether you were asleep, awake or in bed comes only from the labels your watch already wrote (Apple HealthKit `HKCategoryValueSleepAnalysis`; Samsung Health sleep stages: awake, light, deep, REM). SleepWell groups and displays those labels.

SleepWell's own code (`scripts/adapters/`, `scripts/sleep_model.py`) turns their output into nights. Every rule is listed, with its basis, in `RULES` in `sleep_model.py`, in each `sleep_data.json`, and in the app under *Where these numbers come from*. Rules marked as SleepWell display choices are not clinical definitions.

- **Stages are shown as labelled, never interpreted.** The Journal's stage chart shows the watch's own core/light, deep and REM labels, like the Apple Health and Samsung Health charts. Every total and insight counts them all as *asleep*, and the chart says that wrist devices estimate stages much less reliably than a lab sleep study.
- **One night per evening.** Sleep that starts before noon belongs to the previous evening. The longest sleep is the night; other sleep that day (e.g. a nap) is noted but not merged.
- **One source per night.** If several apps recorded the same sleep, the one with the most asleep time is used (watches win ties). Time in bed can come from another source, such as the iPhone's bedtime schedule.
- **Wake-ups.** Awake periods of 5+ minutes inside the night are listed; shorter ones are counted together. The 5 minutes is a display choice, not a clinical cut-off. The one sleep-science statement the app makes about them ("brief awakenings are a normal part of sleep") cites Bonnet & Arand, *EEG Arousal Norms by Age*, J Clin Sleep Med 2007.
- **Gaps are not sleep.** Minutes inside the night with no watch data are shown as *No data*.
- **Samsung clock times.** Samsung CSVs store a date-time plus a `time_offset`. Exports differ on whether that date-time is UTC or local, so the pipeline checks which reading puts sleep in the evening and records its choice in the output.

Output: `sleep_data.json` (schema 2.0) with one entry per night (times, segments, the watch's stage labels, metrics, insights, caveats) and a summary across nights. No file names or paths are stored, and the owner's name that iOS adds to device names ("Ahmad's Apple Watch") is removed, so the file is safe to show in a demo. It still contains sleep times, so only share it with the person's permission.

### Tested with
Synthetic exports only so far (`tests/`). If you try it with a real export and something looks off, please open an issue with the `inspect` output (it contains no health values).

## Marina's knowledge cards (MedlinePlus and PubMed)

Marina only answers from lesson cards. Besides the hand-written ones, you can pull new material from two free, official sources:

- **MedlinePlus** health topics (US National Library of Medicine): free, no key, up to 85 requests per minute.
- **PubMed** via NCBI E-utilities: free, up to 3 requests per second without a key (10 with a free NCBI API key).

```bash
python scripts/fetch_knowledge.py fetch          # saves DRAFT cards to app/knowledge_cards.json
python scripts/fetch_knowledge.py list           # see each card's id and status
# open app/knowledge_cards.json and rewrite "title", "summary" and "answer" in plain, calm language
python scripts/fetch_knowledge.py approve mp-healthysleep pm-25454674
python build.py                                  # approved cards appear in the app and Marina can cite them
```

Drafts never reach the app. Fetching again never overwrites cards you've edited. Run the script on your own computer: the Claude artifact can't call outside websites, so the cards are built into the page instead.

## Integrity rules built in

- No sleep score, stage interpretation or emotion inference anywhere. Watch stages appear only in the Journal's stage chart, exactly as the watch labelled them.
- Every value carries `source_type` (`wearable_export`, `synthetic_sample`, `user_input`, `ai_generated`), and the UI labels each.
- Fish food is awarded idempotently (keyed per action and day/entry/week) and never for mood or sleep length. No streaks, no lost progress.
- Mermaid: self-harm, medication, diagnosis and rule-breaking requests are handled by fixed app responses, never left to the model. Live answers are retrieved from the curated sources, schema-validated and checked for banned claims before display; failures fall back to pre-written answers.

## Known limitations

- The knowledge-base links and summaries need a final review by the team (marked "review pending").
- Data stays in the browser (localStorage); there are no accounts or server.
- There's no live connection to the watch: you re-export to see new nights. A phone app using HealthKit or Health Connect could do this later.
- The pipeline hasn't been checked against real Apple or Samsung exports yet, only synthetic ones.
- Very large Apple exports (several GB) are read fully into memory by the parser and can be slow.

## Acknowledgements

- [parse-apple-health-data](https://github.com/soomelauri/parse_apple_health_data), MIT licence
- [samsung-health-sdk](https://pypi.org/project/samsung-health-sdk/), MIT licence
- No chatbot evaluation set beyond the PRD's safety prompts has been run.
