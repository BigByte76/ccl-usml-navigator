#!/usr/bin/env python3
"""
Build site/data/rfc.{json,js}: the reference data behind the "Reason for Control checklist" on CCL pages.

Source (eCFR Versioner API):
  https://www.ecfr.gov/api/versioner/v1/full/<date>/title-15.xml?part=738
    § 738.2   Commerce Control List (CCL) structure (reason for control codes)
    § 738.3   Commerce Country Chart structure
    § 738.4   Determining whether a license is required
    Supp. 1   Commerce Country Chart

The checklist questions are written in site/app.js; they cite paragraphs by label, e.g. "738.4(a)(2)(ii)(A)",
and the page quotes the text stored here for each citation.

Output:
  meta     date, sources, section titles
  columns  ["CB 1", "CB 2", ..., "AT 2"], the Country Chart column identifiers in chart order
  chart    {country: "X.XX..."}, one character per column, "X" = license required, "." = no X; for embargoed
           destinations whose row is one merged cell, that cell's text instead (e.g. "See part 746 ...")
  cnotes   {country: [footnote number, ...]} for countries with footnote markers
  notes    {footnote number: text}
  reasons  {code: name} from § 738.2(d)(2)(ii)(A)
  text     {"738.2": [[label, html], ...], "738.3": [...], "738.4": [...]}, as in ecfr_text.py

The build checks that every "738.*" citation in app.js resolves, and stops if a Country Chart footnote names other
ECCNs than FOOTNOTE_CODES pins (the license exceptions panel was checked against those).

The default --date is ecfr_text.CHART_DATE, the chart build_part740.py reads for its country names. A different
--date can rename a country against that chart; the panel then shows its country-name note. To move both builds,
change CHART_DATE.

Usage:
  python3 scripts/build_rfc.py                    # date CHART_DATE (2026-11-25), use cache
  python3 scripts/build_rfc.py --date YYYY-MM-DD --refresh
"""
import argparse
import html
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_data import API, OUT, RAW, fetch, text_of  # noqa: E402
from ecfr_text import CHART_DATE, check_cites, country_chart, section_text  # noqa: E402

SECTIONS = ("738.2", "738.3", "738.4")
ECCN_RE = re.compile(r"\b\d[A-E]\d{3}(?:\.[0-9a-z]+)*")
# The codes each Country Chart footnote names (2026-11-25 chart; footnotes naming none are absent). Rules in the
# license exceptions panel were checked against these: a change needs a person to decide whether a rule is needed.
FOOTNOTE_CODES = {
    "3": ["0A919"],
    "6": ["0A998", "1C992", "3A229", "3A231", "3A232", "6A991", "8A992", "8D999"],
    "7": ["6A003.b.4.b", "9A515.e"],
    "8": ["5D992.c"],
    "9": ["5D992.c"],
    "10": ["0A501", "0A501.y", "0A502", "0A504.i", "0A505.a", "0A506", "0A507", "0A508", "0A509", "0B501", "0B505",
           "0B505.a", "0D501", "0D505", "0E501", "0E504", "0E505"],
}


def reason_codes(paras):
    """§ 738.2(d)(2)(ii)(A) lists the codes in an extract, one per line: "AT Anti-Terrorism"."""
    h = next(h for l, h in paras if l == "(d)(2)(ii)(A)~extract")
    txt = html.unescape(re.sub(r"<br>", "\n", re.sub(r"</p>", "\n", h)))
    txt = re.sub(r"<[^>]+>", "", txt)
    return dict(re.findall(r"^\s*([A-Z]{2})\s+(.+?)\s*$", txt, re.M))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default=CHART_DATE)
    ap.add_argument("--refresh", action="store_true", help="re-download even if cached")
    a = ap.parse_args()
    d = a.date
    url = f"{API}/full/{d}/title-15.xml?part=738"
    path = os.path.join(RAW, f"part738-{d}.xml")
    fetch(url, path, a.refresh)
    root = ET.parse(path).getroot()

    text, titles = {}, {}
    for sec in SECTIONS:
        div = next(e for e in root.iter("DIV8") if e.get("N") == sec)
        titles[sec] = html.unescape(text_of(div.find("HEAD")))
        text[sec] = section_text(div)
    supp = next(e for e in root.iter("DIV9") if e.get("N") == "Supplement No. 1 to Part 738")
    columns, chart, cnotes, notes = country_chart(supp)
    reasons = reason_codes(text["738.2"])

    problems = []
    n_cites, bad = check_cites(text, "738.")
    print(f"app.js: {n_cites} citations (738.*)")
    problems += [f"app.js citation does not resolve: {b}" for b in bad]
    for n in sorted(set(notes) | set(FOOTNOTE_CODES), key=int):
        codes = sorted(set(ECCN_RE.findall(notes.get(n, ""))))
        if codes != FOOTNOTE_CODES.get(n, []):
            problems.append(f"Country Chart footnote {n} now names {', '.join(codes) or 'no ECCN'}; check whether "
                            "the panel needs a footnote rule, then update FOOTNOTE_CODES")
    if len(reasons) != 14:
        problems.append(f"expected 14 reason for control codes, found {sorted(reasons)}")
    if problems:
        raise SystemExit("Build checks failed:\n  " + "\n  ".join(problems))

    data = {"meta": {"date": d, "sources": [url], "titles": titles}, "columns": columns, "chart": chart,
            "cnotes": cnotes, "notes": notes, "reasons": reasons, "text": text}
    os.makedirs(OUT, exist_ok=True)
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "rfc.json"), "w") as f:
        f.write(blob)
    with open(os.path.join(OUT, "rfc.js"), "w") as f:
        f.write(f"window.__DATA__=window.__DATA__||{{}};window.__DATA__.rfc={blob};\n")
    print(json.dumps({"date": d, "countries": len(chart), "columns": len(columns), "footnotes": len(notes),
                      "reasons": len(reasons), "paragraphs": {s: len(t) for s, t in text.items()}}, indent=1))


if __name__ == "__main__":
    main()
