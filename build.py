#!/usr/bin/env python3
"""Build app/index.html from the source files in app/parts/.

Usage:  python build.py

The result is one self-contained page (HTML, CSS and JavaScript inline) that
works opened directly, through a local server, on GitHub Pages, or as a
Claude artifact.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PARTS = ROOT / "app" / "parts"
OUT = ROOT / "app" / "index.html"
SAMPLE = ROOT / "app" / "sample_sleep_data.json"

HEAD = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#EAFBFA">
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
    sample = ""
    if SAMPLE.exists():  # synthetic demo nights, so the dashboard works opened straight from disk
        data = json.dumps(json.loads(SAMPLE.read_text(encoding="utf-8")), separators=(",", ":"))
        sample = "<script>\nconst SAMPLE_SLEEP = " + data.replace("</", "<\\/") + ";\n</script>\n"
    html = (HEAD + style + "\n</head>\n<body>\n" + markup
            + "\n" + sample + "<script>\n" + "\n".join(scripts) + "\n</script>\n</body>\n</html>\n")
    OUT.write_text(html, encoding="utf-8", newline="\n")
    print(f"Built {OUT.relative_to(ROOT)} ({len(html.encode('utf-8')) // 1024} KB) from {2 + len(scripts)} parts")


if __name__ == "__main__":
    main()
