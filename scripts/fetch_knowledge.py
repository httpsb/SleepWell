#!/usr/bin/env python3
"""
SleepWell knowledge fetcher
===========================

Pulls sleep-education material from two free, official sources and saves it as
DRAFT lesson cards for a person to review. Nothing reaches Marina until it is
approved, so she never repeats unreviewed medical text.

Sources
  * MedlinePlus Health Topics web service (US National Library of Medicine)
    https://medlineplus.gov/about/developers/webservices/
    Free, no key. Limit: 85 requests per minute per IP. NLM asks for results to be cached.
  * PubMed E-utilities (NCBI)
    https://www.ncbi.nlm.nih.gov/books/NBK25497/
    Free. Up to 3 requests per second without an API key (10 with a free key).

Usage (run from the repository root, on your own computer)
  python scripts/fetch_knowledge.py fetch                  # get drafts from both sources
  python scripts/fetch_knowledge.py fetch --source medlineplus --query "healthy sleep"
  python scripts/fetch_knowledge.py list                   # show every card and its status
  python scripts/fetch_knowledge.py approve mp-healthysleep pm-25454674
  python scripts/fetch_knowledge.py reject pm-12345678
  python build.py                                          # approved cards go into the app

Cards live in app/knowledge_cards.json. Before approving, open that file and
rewrite `summary` and `answer` in plain, calm language (PubMed abstracts are
technical). `answer` is what Marina says when she can't reach Claude.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CARDS = ROOT / "app" / "knowledge_cards.json"
TOOL = "SleepWell"  # NLM asks apps to identify themselves
USER_AGENT = "SleepWell/1.0 (student sleep-awareness prototype)"

MEDLINEPLUS_URL = "https://wsearch.nlm.nih.gov/ws/query"
EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"

DEFAULT_MEDLINEPLUS = ["healthy sleep", "insomnia", "sleep disorders", "circadian rhythm"]
DEFAULT_PUBMED = [
    'sleep hygiene[tiab] AND review[pt]',
    'sleep regularity[tiab] AND health[tiab] AND review[pt]',
    'caffeine[tiab] AND sleep[tiab] AND systematic review[pt]',
]
STOP = set("a an and are as at be by for from has have in is it its of on or that the this to was were with your you how what why can do does not".split())


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #
def get(url: str, params: dict) -> bytes:
    req = urllib.request.Request(f"{url}?{urllib.parse.urlencode(params)}", headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def plain(text: str) -> str:
    """HTML or marked-up text -> plain text on one line."""
    text = re.sub(r"<[^>]+>", " ", html.unescape(text or ""))
    return re.sub(r"\s+", " ", text).strip()


def first_sentences(text: str, n: int = 3, limit: int = 480) -> str:
    parts = re.split(r"(?<=[.!?])\s+", text)
    out = " ".join(parts[:n]).strip()
    return out if len(out) <= limit else out[:limit].rsplit(" ", 1)[0] + "…"


def tags_for(*texts: str) -> list[str]:
    words = re.findall(r"[a-z]+", " ".join(texts).lower())
    seen = []
    for w in words:
        if len(w) > 2 and w not in STOP and w not in seen:
            seen.append(w)
    return seen[:14]


def load() -> list[dict]:
    if not CARDS.exists():
        return []
    return json.loads(CARDS.read_text(encoding="utf-8"))


def save(cards: list[dict]) -> None:
    CARDS.write_text(json.dumps(cards, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def merge(cards: list[dict], new: list[dict]) -> int:
    """Add cards that aren't there yet. Existing cards (and your edits) are never overwritten."""
    have = {c["id"] for c in cards}
    added = [c for c in new if c["id"] not in have]
    cards.extend(added)
    return len(added)


# --------------------------------------------------------------------------- #
# MedlinePlus
# --------------------------------------------------------------------------- #
def parse_medlineplus(xml_bytes: bytes, query: str) -> list[dict]:
    root = ET.fromstring(xml_bytes)
    out = []
    for doc in root.iter("document"):
        url = doc.get("url", "")
        fields = {c.get("name", "").lower(): c.text or "" for c in doc.findall("content")}
        title = plain(fields.get("title", ""))
        summary = plain(fields.get("fullsummary", "")) or plain(fields.get("snippet", ""))
        if not (url and title and summary):
            continue
        slug = re.sub(r"[^a-z0-9]+", "", url.rsplit("/", 1)[-1].replace(".html", "").lower()) or re.sub(r"[^a-z0-9]+", "", title.lower())
        out.append({
            "id": f"mp-{slug}", "status": "draft", "site": "MedlinePlus",
            "title": title,
            "source": f"MedlinePlus (US National Library of Medicine), \"{title}\"",
            "url": url, "date": str(date.today().year),
            "summary": first_sentences(summary, 3),
            "answer": "",
            "tags": tags_for(title, query, plain(fields.get("alttitle", ""))),
            "fetched": date.today().isoformat(), "query": query,
            "review_note": "Check the summary is accurate and calm, then write `answer` in plain language.",
        })
    return out


def fetch_medlineplus(query: str, n: int) -> list[dict]:
    data = get(MEDLINEPLUS_URL, {"db": "healthTopics", "term": query, "retmax": n, "tool": TOOL})
    return parse_medlineplus(data, query)


# --------------------------------------------------------------------------- #
# PubMed
# --------------------------------------------------------------------------- #
def parse_pubmed(xml_bytes: bytes, query: str) -> list[dict]:
    root = ET.fromstring(xml_bytes)
    out = []
    for art in root.iter("PubmedArticle"):
        pmid = (art.findtext(".//PMID") or "").strip()
        a = art.find(".//Article")
        if not pmid or a is None:
            continue
        title = plain("".join(a.find("ArticleTitle").itertext()) if a.find("ArticleTitle") is not None else "").rstrip(".")
        parts = a.findall(".//Abstract/AbstractText")
        if not (title and parts):
            continue
        # prefer the conclusion: it is the part closest to a take-home message
        concl = [p for p in parts if (p.get("Label") or "").upper().startswith("CONCLUSION")]
        body = plain(" ".join("".join(p.itertext()) for p in (concl or parts)))
        summary = first_sentences(body, 2 if concl else 3)
        journal = plain(a.findtext(".//Journal/Title") or a.findtext(".//Journal/ISOAbbreviation") or "")
        year = (a.findtext(".//JournalIssue/PubDate/Year") or a.findtext(".//JournalIssue/PubDate/MedlineDate") or "")[:4]
        first = a.find(".//AuthorList/Author")
        author = (first.findtext("LastName") or first.findtext("CollectiveName") or "") if first is not None else ""
        many = len(a.findall(".//AuthorList/Author")) > 1
        who = f"{author} et al." if author and many else author or "PubMed"
        out.append({
            "id": f"pm-{pmid}", "status": "draft", "site": "PubMed",
            "title": title,
            "source": f"{who}, \"{title}\", {journal} ({year}), PubMed {pmid}",
            "url": f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/", "date": year,
            "summary": summary,
            "answer": "",
            "tags": tags_for(title, query),
            "fetched": date.today().isoformat(), "query": query,
            "review_note": "Research abstract: rewrite `title`, `summary` and `answer` in plain, cautious language. Say 'is linked to', not 'causes', unless the study shows it.",
        })
    return out


def fetch_pubmed(query: str, n: int, api_key: str | None = None) -> list[dict]:
    base = {"db": "pubmed", "tool": TOOL}
    if api_key:
        base["api_key"] = api_key
    found = json.loads(get(f"{EUTILS}/esearch.fcgi", {**base, "term": f"({query}) AND hasabstract AND english[lang]",
                                                       "retmode": "json", "retmax": n, "sort": "relevance"}))
    ids = found.get("esearchresult", {}).get("idlist", [])
    if not ids:
        return []
    time.sleep(0.4)  # stay under 3 requests per second
    return parse_pubmed(get(f"{EUTILS}/efetch.fcgi", {**base, "id": ",".join(ids), "retmode": "xml"}), query)


# --------------------------------------------------------------------------- #
# Commands
# --------------------------------------------------------------------------- #
def cmd_fetch(args) -> None:
    cards, added = load(), 0
    if args.source in ("all", "medlineplus"):
        for q in args.query or DEFAULT_MEDLINEPLUS:
            try:
                got = fetch_medlineplus(q, args.max)
                added += merge(cards, got)
                print(f"MedlinePlus  '{q}': {len(got)} topics")
            except Exception as e:  # keep going: one failed query shouldn't lose the rest
                print(f"MedlinePlus  '{q}': failed ({e})", file=sys.stderr)
            time.sleep(1)
    if args.source in ("all", "pubmed"):
        for q in args.query or DEFAULT_PUBMED:
            try:
                got = fetch_pubmed(q, args.max, args.api_key)
                added += merge(cards, got)
                print(f"PubMed       '{q}': {len(got)} articles")
            except Exception as e:
                print(f"PubMed       '{q}': failed ({e})", file=sys.stderr)
            time.sleep(0.5)
    save(cards)
    print(f"\n{added} new draft card(s) saved to {CARDS.relative_to(ROOT)}. Review them, then run: python scripts/fetch_knowledge.py approve <id> ...")


def cmd_list(args) -> None:
    cards = load()
    if not cards:
        print("No cards yet. Run: python scripts/fetch_knowledge.py fetch")
        return
    for c in cards:
        print(f"[{c['status']:>8}] {c['id']:<28} {c['site']:<12} {c['title'][:60]}")


def cmd_set(args, status: str) -> None:
    cards, ids, changed = load(), set(args.ids), 0
    for c in cards:
        if c["id"] in ids:
            if status == "approved" and not c.get("answer"):
                c["answer"] = c["summary"]  # Marina's offline reply falls back to the reviewed summary
            c["status"] = status
            c["reviewed"] = date.today().isoformat()
            changed += 1
    missing = ids - {c["id"] for c in cards}
    save(cards)
    print(f"{changed} card(s) marked {status}." + (f" Not found: {', '.join(sorted(missing))}" if missing else ""))
    if status == "approved":
        print("Run `python build.py` to add them to the app.")


def main(argv=None) -> None:
    p = argparse.ArgumentParser(description="Fetch sleep-education drafts from MedlinePlus and PubMed for review.")
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch", help="fetch new draft cards")
    f.add_argument("--source", choices=["all", "medlineplus", "pubmed"], default="all")
    f.add_argument("--query", action="append", help="search term (repeat for several); defaults to SleepWell's sleep topics")
    f.add_argument("--max", type=int, default=3, help="results per query (default 3)")
    f.add_argument("--api-key", help="optional free NCBI API key for faster PubMed access")
    sub.add_parser("list", help="list cards and their status")
    a = sub.add_parser("approve", help="approve reviewed cards"); a.add_argument("ids", nargs="+")
    r = sub.add_parser("reject", help="reject cards (kept so they aren't fetched again)"); r.add_argument("ids", nargs="+")
    args = p.parse_args(argv)
    if args.cmd == "fetch":
        cmd_fetch(args)
    elif args.cmd == "list":
        cmd_list(args)
    else:
        cmd_set(args, "approved" if args.cmd == "approve" else "rejected")


if __name__ == "__main__":
    main()
