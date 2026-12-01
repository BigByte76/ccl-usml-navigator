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
  text     {"738.2": [[label, html], ...], "738.3": [...], "738.4": [...]}, as in build_sta.py

Usage:
  python3 scripts/build_rfc.py                    # date 2026-11-25, use cache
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
from build_data import API, OUT, RAW, fetch, norm_ws, text_of  # noqa: E402
from build_sta import section_text  # noqa: E402

SECTIONS = ("738.2", "738.3", "738.4")


def country_chart(supp):
    table = next(supp.iter("TABLE"))
    rows = list(table.find("THEAD").iter("TR"))
    columns = [text_of(th) for th in rows[1].iter("TH")]
    if not all(re.fullmatch(r"[A-Z]{2} \d", c) for c in columns):
        raise SystemExit(f"unexpected Country Chart columns: {columns}")
    chart, cnotes = {}, {}
    for tr in table.find("TBODY").iter("TR"):
        cells = list(tr.iter("TD"))
        first = cells[0]
        sups = [norm_ws(s.text) for s in first.iter("sup") if norm_ws(s.text)]
        name = norm_ws((first.text or "") + "".join((c.tail or "") for c in first))
        if len(cells) == 2:          # embargoed destination: one merged cell such as "See part 746 ..."
            chart[name] = text_of(cells[1])
        elif len(cells) == len(columns) + 1:
            chart[name] = "".join("X" if "X" in text_of(c) else "." for c in cells[1:])
        else:
            raise SystemExit(f"Country Chart row with {len(cells)} cells: {text_of(tr)[:80]}")
        if sups:
            cnotes[name] = sups
    notes = {}
    for tr in table.find("TFOOT").iter("TR"):
        m = re.match(r"^(\d+)\s+(.*)$", text_of(tr), re.S)
        if m:
            notes[m.group(1)] = m.group(2)
    return columns, chart, cnotes, notes


def reason_codes(paras):
    """§ 738.2(d)(2)(ii)(A) lists the codes in an extract, one per line: "AT Anti-Terrorism"."""
    h = next(h for l, h in paras if l == "(d)(2)(ii)(A)~extract")
    txt = html.unescape(re.sub(r"<br>", "\n", re.sub(r"</p>", "\n", h)))
    txt = re.sub(r"<[^>]+>", "", txt)
    return dict(re.findall(r"^\s*([A-Z]{2})\s+(.+?)\s*$", txt, re.M))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default="2026-11-25")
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

    # sanity checks: these labels are cited by the checklist in app.js
    need = {"738.2": ["(d)(2)(i)", "(d)(2)(ii)(A)", "(d)(2)(ii)(B)"],
            "738.3": ["(a)", "(a)(1)", "(b)", "(c)", "(d)"],
            "738.4": ["(a)(1)", "(a)(2)(i)", "(a)(2)(ii)", "(a)(2)(ii)(A)", "(a)(2)(ii)(B)", "(b)(3)"]}
    missing = [f"{s}{l}" for s, ls in need.items() for l in ls if l not in {x[0] for x in text[s]}]
    if missing:
        for s in SECTIONS:
            print(s, [x[0] for x in text[s]], file=sys.stderr)
        raise SystemExit(f"paragraph labels not found: {missing}")
    if len(reasons) != 14:
        raise SystemExit(f"expected 14 reason for control codes, found {sorted(reasons)}")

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
