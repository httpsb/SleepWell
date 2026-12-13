# Using SleepWell on your phone

SleepWell runs in your phone's browser. You can add it to your home screen so it opens full screen like an app. Everything you enter stays on that phone.

## 1. Open it and add it to your home screen

**iPhone (Safari)**

1. Open [httpsb.github.io/SleepWell](https://httpsb.github.io/SleepWell/) in **Safari**.
2. Tap **Share** (the square with an arrow) → **Add to Home Screen** → **Add**.
3. Open **SleepWell** from your home screen.

**Android (Chrome)**

1. Open [httpsb.github.io/SleepWell](https://httpsb.github.io/SleepWell/) in **Chrome**.
2. Tap **⋮** → **Install app** (on some phones, **Add to Home screen**).
3. Open **SleepWell** from your home screen.

SleepWell opens full screen with its own fish icon and keeps working without internet. It starts with **14 synthetic sample nights** (labelled *Sample data*), so you can try every screen straight away.

> **Where your data lives.** Check-ins, the aquarium and settings are saved in the browser storage of the app you opened SleepWell in. On iPhone, the home-screen app and Safari keep **separate** storage, so pick one and stick with it. Clearing your browser's website data resets SleepWell. There are no accounts and nothing is sent to a server.

## 2. A daily rhythm

| When | What to do |
|---|---|
| **Morning** | On **Home**, tell the otter how you feel: *Tired · Okay · Good · Refreshed*, or in your own words. Add context tags if you like. You earn fish food for checking in, whatever you feel. |
| **Any time** | Open **Journal** to see last night from your watch next to your check-in, and patterns across nights. |
| **Any time** | Visit **Aquarium**: tap the food jar and drop a pinch into the water. Meet new sea friends as it grows. |
| **Questions** | Ask **Marina** (the Mermaid tab) about sleep. She shows the source of every answer. |
| **Bedtime** | Tap the **moon** at the top for night view: write a bedtime note, play water sounds with a sleep timer, or follow the breathing bubble. |

Skipping a day never costs you anything. No streaks, no lost progress.

## 3. See your own sleep (Apple Watch or Galaxy Watch)

Converting a health export needs Python, so this part uses a computer **once per update**. The phone only ever receives a small `sleep_data.json` file with sleep times.

### Step 1: Export on your phone

**Apple Watch (iPhone)**

1. Open the **Health** app.
2. Tap your **profile picture** (top right) → **Export All Health Data** → **Export**.
3. Send `export.zip` to your computer (AirDrop, cable, or a cloud drive you trust).

**Galaxy Watch (Android)**

1. Open **Samsung Health** → **⋮** → **Settings**.
2. Tap **Download personal data** → **Download**.
3. Copy the `samsunghealth_...` folder from `Download/Samsung Health` to your computer.

### Step 2: Convert it on your computer

```bash
pip install -r requirements.txt
# Apple Watch
python scripts/wearable_pipeline.py process --apple path/to/export.zip --last 30 -o sleep_data.json
# Galaxy Watch
python scripts/wearable_pipeline.py process --samsung path/to/samsunghealth_folder --last 30 -o sleep_data.json
```

`--last 30` keeps your latest 30 nights. The output has only sleep times and the watch's own labels: no heart rate, no file names, and device owner names are removed.

**Then delete the raw export.** It holds far more than sleep (heart rate, workouts, sometimes locations).

### Step 3: Send `sleep_data.json` to your phone

- **iPhone:** AirDrop it, or save it to **Files** (iCloud Drive or On My iPhone).
- **Android:** copy it to **Downloads**, or save it from Google Drive.

### Step 4: Load it in SleepWell

1. Open SleepWell → **Settings**.
2. Under **Your sleep data**, open **How to load your own Apple Watch or Galaxy Watch data**.
3. Tap **Load sleep_data.json** and choose the file.

Your nights now appear in the **Journal**, labelled *From the watch*. To see newer nights later, repeat steps 1 to 4.

## Tips and troubleshooting

| Problem | Fix |
|---|---|
| The fish don't move | Your phone has *Reduce Motion* on. In SleepWell **Settings**, set *Calmer motion* to **Full motion**, or leave it, as it's gentler. |
| No sound | Tap the **Sound** button at the top. Phones block sound until you tap. On iPhone, check the silent switch. |
| My check-ins disappeared | You may have opened SleepWell in a different browser, or cleared website data. Storage is per browser. |
| Times look shifted (Galaxy Watch) | Convert again with `--samsung-clock local` or `--samsung-clock utc`. |
| Marina says *Offline guide* | That's normal on the public site: she uses pre-written answers. Live AI needs your own setup, see [MARINA_AI_SETUP.md](MARINA_AI_SETUP.md). |

SleepWell is not a medical device and does not diagnose or score sleep. If sleep problems keep affecting your days, please talk to a healthcare professional.
