#!/usr/bin/env python3
"""Build app/index.html from the source files in app/parts/.

Usage:  python build.py

The result is one self-contained page (HTML, CSS and JavaScript inline) that
works opened directly, through a local server, on GitHub Pages, or as a
Claude artifact.
"""
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PARTS = ROOT / "app" / "parts"
OUT = ROOT / "app" / "index.html"
SAMPLE = ROOT / "app" / "sample_sleep_data.json"
ASSETS = ROOT / "app" / "assets"
PERSONAS = ROOT / "app" / "personas"           # simulated demo personas (scripts/make_persona_data.py + personas.json)
KNOWLEDGE = ROOT / "app" / "knowledge_cards.json"  # from scripts/fetch_knowledge.py; only approved cards are built in

HEAD = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#EAFBFA">
<!-- Installable web app (PWA): app/manifest.webmanifest, app/sw.js, app/icons/ -->
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" type="image/png" sizes="32x32" href="icons/favicon-32.png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="SleepWell">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<style>
:root { color-scheme: light; padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }
body { margin: 0; }
img { max-width: 100%; }
[hidden] { display: none !important; }
</style>
"""

def main():
    style = (PARTS / "1-style.html").read_text(encoding="utf-8")
    markup = (PARTS / "2-markup.html").read_text(encoding="utf-8")
    scripts = [p.read_text(encoding="utf-8") for p in sorted(PARTS.glob("*.js"))]
    # illustrations: every SVG in app/assets, embedded so the page stays one self-contained file
    assets = {f.relative_to(ASSETS).as_posix(): "data:image/svg+xml;base64," + base64.b64encode(f.read_bytes()).decode()
              for f in sorted(ASSETS.rglob("*.svg"))} if ASSETS.exists() else {}
    art = "<script>\nconst SW_ASSETS = " + json.dumps(assets) + ";\n</script>\n" if assets else ""
    sample = ""
    if SAMPLE.exists():  # synthetic demo nights, so the dashboard works opened straight from disk
        data = json.dumps(json.loads(SAMPLE.read_text(encoding="utf-8")), separators=(",", ":"))
        sample = "<script>\nconst SAMPLE_SLEEP = " + data.replace("</", "<\\/") + ";\n</script>\n"
    personas = ""
    if (PERSONAS / "personas.json").exists():
        prof = json.loads((PERSONAS / "personas.json").read_text(encoding="utf-8"))
        bundle = {k: {**v, "sleep": json.loads((PERSONAS / f"{k}_sleep.json").read_text(encoding="utf-8"))}
                  for k, v in prof.items() if not k.startswith("_") and (PERSONAS / f"{k}_sleep.json").exists()}
        personas = "<script>\nconst SW_PERSONAS = " + json.dumps(bundle, separators=(",", ":"), ensure_ascii=False).replace("</", "<\\/") + ";\n</script>\n"
    extra, n_extra = "", 0
    if KNOWLEDGE.exists():
        keep = ("id", "site", "title", "source", "url", "date", "summary", "answer", "tags", "reviewed")
        approved = [{k: c[k] for k in keep if k in c} for c in json.loads(KNOWLEDGE.read_text(encoding="utf-8")) if c.get("status") == "approved"]
        n_extra = len(approved)
        extra = "<script>\nconst SW_EXTRA_KB = " + json.dumps(approved, ensure_ascii=False).replace("</", "<\\/") + ";\n</script>\n"
    html = (HEAD + style + "\n</head>\n<body>\n" + markup
            + "\n" + art + sample + personas + extra + "<script>\n" + "\n".join(scripts) + "\n</script>\n</body>\n</html>\n")
    OUT.write_text(html, encoding="utf-8", newline="\n")
    print(f"Built {OUT.relative_to(ROOT)} ({len(html.encode('utf-8')) // 1024} KB) from {2 + len(scripts)} parts and {len(assets)} illustrations, plus {n_extra} approved knowledge card(s)")


if __name__ == "__main__":
    main()
