"""Offline tests for scripts/fetch_knowledge.py: parsing uses saved sample responses, no network."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import fetch_knowledge as fk  # noqa: E402

MEDLINEPLUS_XML = b"""<?xml version="1.0" encoding="UTF-8"?>
<nlmSearchResult><term>healthy sleep</term><file>viv_x</file><server>pvlbsrch</server><count>1</count><retstart>0</retstart><retmax>3</retmax>
<list num="1" start="0" per="3">
<document rank="0" url="https://medlineplus.gov/healthysleep.html">
<content name="title">&lt;span class="qt0"&gt;Healthy&lt;/span&gt; &lt;span class="qt1"&gt;Sleep&lt;/span&gt;</content>
<content name="organizationName">National Library of Medicine</content>
<content name="altTitle">Sleep Hygiene</content>
<content name="FullSummary">&lt;p&gt;Sleep is a complex process. Your body needs it to work well. Most adults need 7 or more hours. A fourth sentence here.&lt;/p&gt;</content>
<content name="snippet">Sleep is a complex process</content>
</document>
</list></nlmSearchResult>"""

PUBMED_XML = b"""<?xml version="1.0"?>
<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID>25454674</PMID>
<Article><Journal><JournalIssue><PubDate><Year>2015</Year></PubDate></JournalIssue><Title>Sleep medicine reviews</Title></Journal>
<ArticleTitle>The role of sleep hygiene in promoting public health: A review of empirical evidence.</ArticleTitle>
<Abstract><AbstractText Label="BACKGROUND">Background text.</AbstractText>
<AbstractText Label="CONCLUSIONS">Sleep hygiene education may be useful. More research is needed. Extra.</AbstractText></Abstract>
<AuthorList><Author><LastName>Irish</LastName></Author><Author><LastName>Kline</LastName></Author></AuthorList>
</Article></MedlineCitation></PubmedArticle>
<PubmedArticle><MedlineCitation><PMID>1</PMID><Article><ArticleTitle>No abstract</ArticleTitle></Article></MedlineCitation></PubmedArticle>
</PubmedArticleSet>"""


def test_medlineplus_parse():
    [c] = fk.parse_medlineplus(MEDLINEPLUS_XML, "healthy sleep")
    assert c["id"] == "mp-healthysleep" and c["title"] == "Healthy Sleep" and c["status"] == "draft"
    assert c["url"] == "https://medlineplus.gov/healthysleep.html"
    assert c["summary"].startswith("Sleep is a complex process.") and "fourth" not in c["summary"]
    assert "<" not in c["summary"] and "sleep" in c["tags"]


def test_pubmed_parse_prefers_conclusion_and_skips_no_abstract():
    cards = fk.parse_pubmed(PUBMED_XML, "sleep hygiene")
    assert len(cards) == 1
    c = cards[0]
    assert c["id"] == "pm-25454674" and c["url"] == "https://pubmed.ncbi.nlm.nih.gov/25454674/"
    assert c["summary"] == "Sleep hygiene education may be useful. More research is needed."
    assert c["source"].startswith("Irish et al.") and "(2015)" in c["source"]


def test_merge_never_overwrites_edits(tmp_path, monkeypatch):
    monkeypatch.setattr(fk, "CARDS", tmp_path / "cards.json")
    edited = fk.parse_medlineplus(MEDLINEPLUS_XML, "q")[0] | {"summary": "My reviewed words", "status": "approved"}
    fk.save([edited])
    cards = fk.load()
    assert fk.merge(cards, fk.parse_medlineplus(MEDLINEPLUS_XML, "q")) == 0
    assert cards[0]["summary"] == "My reviewed words"


def test_approve_fills_answer_and_build_includes_only_approved(tmp_path, monkeypatch):
    monkeypatch.setattr(fk, "CARDS", tmp_path / "cards.json")
    fk.save(fk.parse_medlineplus(MEDLINEPLUS_XML, "q") + fk.parse_pubmed(PUBMED_XML, "q"))
    fk.main(["approve", "mp-healthysleep"])
    cards = {c["id"]: c for c in fk.load()}
    assert cards["mp-healthysleep"]["status"] == "approved" and cards["mp-healthysleep"]["answer"]
    assert cards["pm-25454674"]["status"] == "draft"
    approved = [c for c in json.loads((tmp_path / "cards.json").read_text()) if c.get("status") == "approved"]
    assert [c["id"] for c in approved] == ["mp-healthysleep"]
