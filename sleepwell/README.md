# SleepWell

A mindful sleep awareness and reflection prototype: an aquarium that grows with reflection, a sea otter for bedtime and morning check-ins, a sleep journal built on real BCG recordings, synthesised water ambience, and Marina the mermaid sleep guide.

## What's here

| Path | What it is |
|---|---|
| `app/index.html` | The whole app in one page (vanilla HTML/CSS/JS, no build step). Source split in `app/parts/`. |
| `scripts/bcg_pipeline.py` | Turns BCG CSV files into the `features.json` the app reads. |
| `tests/test_pipeline.py` | Pipeline tests (synthetic fixtures generated inside the tests only). |

## Run it locally

```bash
cd app
python -m http.server 8000      # open http://localhost:8000
```
Marina answers from pre-written content when run locally. In the published Claude artifact she uses live Claude (each viewer is asked once).

## Add real BCG data

1. Download one or more nights from the Beijing Sport University dataset:
   https://figshare.com/articles/dataset/26013157 (paper: https://doi.org/10.1038/s41597-024-03950-5)
2. Inspect a file to confirm columns and sampling rate:
   ```bash
   pip install pandas numpy scipy matplotlib
   python scripts/bcg_pipeline.py inspect path/to/night.csv
   ```
3. Process (pass `--signal-col`, `--time-col` or `--fs` if `inspect` couldn't tell):
   ```bash
   python scripts/bcg_pipeline.py process path/to/*.csv -o app/features.json --plot-dir plots
   ```
4. Either place `features.json` next to `index.html` (loaded automatically), or use **Load features.json** in the Sleep Journal.

## Processing method (exploratory)

- Missing values: runs ≤1 s interpolated; longer runs marked as gaps and excluded.
- 0.5 Hz high-pass Butterworth (order 2, zero-phase) to remove baseline drift.
- Standard deviation in 2 s windows. Windows below 5% of the median are "low signal" (e.g. empty bed).
- A window is movement-related when its std > median + 6 × 1.4826 × MAD of normal windows; flagged windows within 10 s merge into one episode.
- Stable periods: runs of ≥10 min with no movement or low signal.

All parameters are exported with the results. The method has **not** been validated against the dataset's reference sensors; episodes are not awakenings and stable periods are not sleep stages.

## Integrity rules built in

- No sleep score, sleep stages or emotion inference anywhere.
- Every value carries `source_type` (`research_dataset`, `computed_feature`, `simulated_persona`, `user_input`, `ai_generated`), and the UI labels each.
- Hana and Mark are fictional; their diaries are simulated, kept separate, and never saved as user data.
- Fish food is awarded idempotently (keyed per action and day/entry/week) and never for mood or sleep length. No streaks, no lost progress.
- Mermaid: self-harm, medication, diagnosis and rule-breaking requests are handled by fixed app responses, never left to the model. Live answers are retrieved from the curated sources, schema-validated and checked for banned claims before display; failures fall back to pre-written answers.

## Known limitations

- The knowledge-base links and summaries need a final review by the team (marked "review pending").
- Data stays in the browser (localStorage); there are no accounts or server.
- No chatbot evaluation set beyond the PRD's safety prompts has been run.
