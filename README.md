# SleepWell 🐟

**Understand your nights, reflect on your days.**

SleepWell is a mindful sleep awareness app. It pairs the sleep your Apple Watch or Galaxy Watch already tracks with how *you* say you felt in the morning, and helps you notice patterns gently, with no sleep scores and no pressure. A small aquarium grows as you reflect, a sea otter keeps you company at bedtime and in the morning, and Marina the mermaid answers sleep questions from cited sources.

> SleepWell is a student prototype made for the *Mindfulness & Technology* course at Hanyang University (Fall 2026). It is **not a medical device**. It does not diagnose, treat or score sleep. If sleep problems keep affecting your days, please talk to a healthcare professional.

**Try it:** [httpsb.github.io/SleepWell](https://httpsb.github.io/SleepWell/) *(after GitHub Pages is switched on, see [Publish your own copy](#publish-your-own-copy))*. It opens with 14 synthetic sample nights, so you can explore it without a watch.

---

## Why SleepWell

Sleep trackers are good at numbers: duration, stages, scores and trends. But people still wonder: *Why am I still tired? What changed? What should I notice?* You can spend seven hours in bed and still wake up exhausted. A number can describe how long you slept; it cannot explain how the night felt.

SleepWell shifts the question from **"Why?"** to **"What can I learn and improve?"** It builds awareness, not performance: no sleep scores, just your watch's sleep data next to how you felt that morning.

## Project objectives: awareness before optimisation

| | Question | What SleepWell does |
|---|---|---|
| **Observe** | What happened? | Makes nightly patterns visible without turning sleep into a performance score. |
| **Reflect** | How do I feel? | Pairs wearable data with gentle morning and evening check-ins, in your own words. |
| **Learn** | What patterns emerge? | Supports personal meaning-making through trends, prompts and honest explanations, with sleep education from reliable sources. |

## Features

- **Morning check-in.** Tired · Okay · Good · Refreshed, or your own words, plus optional context tags (exams or deadlines, caffeine, late screens, exercise…).
- **Evening wind-down.** A bedtime note, a breathing bubble and four calming water sounds (synthesised in code) with a sleep timer. Dark mode switches on automatically in the evening.
- **Sleep Journal.** Last night's sleep from your watch, a sleep-stage chart in the Apple/Samsung Health style, a calendar to browse past nights, and plain-language patterns across up to 14 nights. Watch data and your own check-in are always shown side by side, never mixed.
- **Marina the mermaid.** A sleep guide who answers only from reviewed knowledge cards and shows her source. Works offline with pre-written answers, or live with a free AI model on Cloudflare Workers AI (see [Marina's live AI mode](#marinas-live-ai-mode)).
- **Your own data.** Load your Apple Watch or Galaxy Watch export, converted on your own computer. Nothing is uploaded.
- **Demo personas.** Two fictional people, Hana and Mark, with simulated nights and check-ins, clearly labelled as simulated.
- **Accessible and calm.** Mobile-first layout, text labels on every mood, reduced-motion support and sound controls.

## Gamification: an aquarium that rewards care, not performance

- Earn **fish food** for checking in, writing a reflection and reviewing your nights.
- Feed your fish, meet new **sea friends** and unlock **decorations** as your aquarium grows through landscape stages.
- **No penalties, no pressure, just steady progress.** No streaks, no dying fish, no lost progress, no leaderboards.
- Rewards are the same whether you feel tired or refreshed, and are never tied to sleep length.

## Honest by design

- **SleepWell never interprets raw sensor signals.** It shows the sleep and stage labels your watch already wrote.
- **No sleep score, no diagnosis, no emotion read from data.** Patterns are described, not explained as causes.
- **Everything is labelled:** *Sample data*, *From the watch*, *You reported*, *Computed*.
- **Marina has safety rules** handled by the app itself: no diagnosis, no medication advice, crisis lines when someone may be in danger.
- Every processing rule is listed with its source, or marked as a display choice. See [docs/HOW_THE_DATA_IS_PROCESSED.md](docs/HOW_THE_DATA_IS_PROCESSED.md).

## Expected outcomes

SleepWell is designed to help people:

- **understand** their own sleep patterns and routines, without a score to chase;
- **reflect** on how they feel in their own words;
- **learn** about sleep health from reliable sources;
- **feel calmer** about sleep, through a design that rewards care rather than performance.

These are design goals, not measured results. The app has not been evaluated with real users yet; usability testing is planned (see [Roadmap](#roadmap)).

---

## Use it on your phone

SleepWell is a web app: open it in your phone's browser and add it to your home screen, and it opens full screen like an app.

1. Open **[httpsb.github.io/SleepWell](https://httpsb.github.io/SleepWell/)** in **Safari** (iPhone) or **Chrome** (Android).
2. Install it:
   - **iPhone:** tap **Share** → **Add to Home Screen** → **Add**.
   - **Android:** tap **⋮** → **Install app** (or **Add to Home screen**).
3. Open **SleepWell** from your home screen. It opens full screen with its own fish icon, works offline, and starts with sample nights.

SleepWell is an installable web app (PWA): `app/manifest.webmanifest` describes it, and `app/sw.js` saves it for offline use.

To see **your own** sleep, you export it from your phone, convert it once on a computer, and load the small result file back on your phone. Step-by-step guide: **[docs/USING_ON_YOUR_PHONE.md](docs/USING_ON_YOUR_PHONE.md)**.

> Your check-ins, aquarium and settings are saved only in that browser on that phone. There are no accounts. Clearing the browser's data resets SleepWell.

## Run it on your computer

Open `app/index.html` in a browser (double-click works), or serve it:

```bash
cd app
python -m http.server 8000      # then open http://localhost:8000
```

In VS Code, the **Live Server** extension also works: right-click `app/index.html` → *Open with Live Server*.

If the fish don't move, your device is asking for reduced motion. Choose *Full motion* in SleepWell's **Settings**. Water sounds start with the **Sound** button at the top.

## Use your own sleep data

| Watch | Export on your phone | You get |
|---|---|---|
| Apple Watch | iPhone **Health** app → your profile picture → **Export All Health Data** | `export.zip` |
| Galaxy Watch | **Samsung Health** → Settings → **Download personal data** | a folder of CSV files |

Convert it on a computer with Python 3:

```bash
pip install -r requirements.txt
python scripts/wearable_pipeline.py process --apple path/to/export.zip -o sleep_data.json
# or
python scripts/wearable_pipeline.py process --samsung path/to/samsunghealth_folder -o sleep_data.json
```

Then in SleepWell: **Settings** → **Your sleep data** → *How to load your own Apple Watch or Galaxy Watch data* → **Load sleep_data.json**. Run `inspect` instead of `process` to see what's in an export first. More options and every processing rule: [docs/HOW_THE_DATA_IS_PROCESSED.md](docs/HOW_THE_DATA_IS_PROCESSED.md).

> **Privacy:** health exports contain far more than sleep (heart rate, workouts, sometimes locations). Keep only `sleep_data.json`, delete the raw export when you're done, and never commit either. `.gitignore` already blocks them.

## Marina's live AI mode

Out of the box, Marina uses **pre-written answers** from her knowledge cards. That works everywhere, costs nothing and needs no key.

For live AI answers, deploy the ready-made Cloudflare Worker in `server/marina-proxy/` and paste its address into `MARINA_ENDPOINT` in `app/parts/8-init.js`. It uses **Cloudflare Workers AI's free daily allowance**, with no API key in the page or the repo. Step-by-step guide: **[docs/MARINA_AI_SETUP.md](docs/MARINA_AI_SETUP.md)**.

Whichever mode is on, the app's safety rules run first: medication, diagnosis, self-harm and rule-breaking requests always get fixed, pre-written responses, and live answers are checked before they are shown.

## Marina's knowledge cards

Marina answers only from reviewed lesson cards built on **MedlinePlus** (US National Library of Medicine), **SleepEducation.org** (American Academy of Sleep Medicine), **Harvard Medical School's Division of Sleep Medicine**, the **CDC**, **NIH NCCIH** and peer-reviewed research on **PubMed**. Each card shows its source in the app.

To add cards from MedlinePlus and PubMed:

```bash
python scripts/fetch_knowledge.py fetch          # saves DRAFT cards to app/knowledge_cards.json
python scripts/fetch_knowledge.py list           # see each card's id and status
# rewrite "title", "summary" and "answer" in plain, calm language
python scripts/fetch_knowledge.py approve mp-healthysleep pm-25454674
python build.py                                  # approved cards appear in the app
```

Drafts never reach the app, and fetching again never overwrites cards you've edited.

---

## Project structure

| Path | What it is |
|---|---|
| `app/index.html` | The whole app in one self-contained page (vanilla HTML/CSS/JS). **Built** from `app/parts/` by `build.py`; don't edit by hand. |
| `app/parts/` | The source: styles, markup and scripts, numbered in build order. |
| `app/assets/` | Illustrations (see `app/assets/CREDITS.md`), embedded into the page at build time. |
| `app/manifest.webmanifest`, `app/sw.js`, `app/icons/` | What makes SleepWell installable and usable offline (PWA). |
| `app/sample_sleep_data.json` | 14 synthetic sample nights, built into the page. |
| `app/personas/` | Simulated nights and check-ins for the demo personas Hana and Mark. |
| `app/knowledge_cards.json` | Marina's fetched cards and their review status. |
| `build.py` | Rebuilds `app/index.html`. |
| `scripts/wearable_pipeline.py` | Turns an Apple Health or Samsung Health export into `sleep_data.json`. |
| `scripts/adapters/` | One adapter per export format, each wrapping an open-source parser. |
| `scripts/sleep_model.py` | Groups sleep into nights and writes the plain-language insights. All rules are in `RULES`. |
| `scripts/make_sample_exports.py` | Makes synthetic Apple and Samsung exports for demos and tests. |
| `scripts/make_persona_data.py` | Makes the demo personas' simulated data. |
| `scripts/fetch_knowledge.py` | Fetches draft knowledge cards from MedlinePlus and PubMed. |
| `server/marina-proxy/` | Optional Cloudflare Worker for Marina's live AI mode. |
| `tests/` | Pipeline and knowledge-card tests (synthetic data only). |
| `docs/` | Phone guide, data-processing rules and Marina AI setup. |

## Development

```bash
pip install -r requirements.txt
python build.py          # after editing anything in app/parts/
python -m pytest         # run the tests
```

## Publish your own copy

1. Fork this repo.
2. In your fork: **Settings** → **Pages** → **Source: GitHub Actions**.
3. Push to `main`. The workflow in `.github/workflows/pages.yml` publishes the `app/` folder to `https://<your-username>.github.io/SleepWell/`.

## Roadmap

- **Real user testing** with students and working adults, to measure usability and actual impact.
- **Aquarium as a resting-mode display** when the phone is charging on its side at night (like iPhone StandBy).
- **Live sync** with Apple HealthKit and Android Health Connect, so nobody has to export and convert files by hand.
- Converting exports in the browser, so phone-only users don't need a computer.
- A native app shell (for example Capacitor) with HealthKit and Health Connect, so last night's sleep arrives automatically.
- Better offline matching for Marina, and more reviewed cards, including Korean and Malay.

## Known limitations

- **Sleep data must be exported by hand.** Web apps can't read Apple Health or Health Connect, so users export their data and load it into SleepWell. The data is only as recent as the last export: check-ins are daily, but sleep nights arrive when the user next exports (for example once a week). Only a native app could read last night's sleep automatically.
- Wearable sleep stages are estimates, and exports differ by device.
- The pipeline has only been tested with synthetic exports so far. If a real export looks wrong, please open an issue with the `inspect` output (it contains no health values).
- Data stays in one browser on one device; there are no accounts, no backend and no sync.
- Marina's offline mode matches keywords, so a few questions get a less relevant card.
- The knowledge cards need regular review to stay reliable.
- Very large Apple exports (several GB) can be slow to convert.

## Contributing

Issues and pull requests are welcome. Please keep SleepWell's principles: no sleep scores, no diagnosis, no rewards for "good" sleep or moods, and a cited source for every sleep fact. Never include anyone's real health data in an issue, a test or a commit.

## Credits and licence

- SleepWell's code is released under the [MIT Licence](LICENSE).
- Illustrations come from [SVG Repo](https://www.svgrepo.com) and keep their own licences (Apache 2.0, CC BY 4.0 and others). See [`app/assets/CREDITS.md`](app/assets/CREDITS.md).
- Export parsing: [parse-apple-health-data](https://github.com/soomelauri/parse_apple_health_data) by Lauri Soome and [samsung-health-sdk](https://pypi.org/project/samsung-health-sdk/) (unofficial, not made by Samsung), both MIT licence.
- SleepWell is not affiliated with Apple, Samsung or any of the organisations whose sleep-education material it cites.

Made by Balqis, Hanyang University, Mindfulness & Technology, Fall 2026.
