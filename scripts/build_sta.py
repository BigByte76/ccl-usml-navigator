#!/usr/bin/env python3
"""
Build site/data/sta.{json,js}: the reference data behind the "STA checklist" on CCL pages.

Source (eCFR Versioner API), one download that holds everything used:
  https://www.ecfr.gov/api/versioner/v1/full/<date>/title-15.xml?part=740
    § 740.2   Restrictions on all License Exceptions
    § 740.20  License Exception Strategic Trade Authorization (STA)
    Supp. 1   Country Groups (only Country Group A columns A:5 and A:6 are used)

The checklist questions themselves are written in site/app.js; they cite paragraphs by label, e.g.
"740.20(b)(2)(iii)", and the page quotes the text stored here for each citation.

Output:
  meta    date, sources, section titles
  groups  {"A:5": [country, ...], "A:6": [...]}, country names as printed (footnote markers removed)
  gnotes  {country: footnote text} for countries with a footnote in an A:5 / A:6 row
  text    {"740.20": [[label, html], ...], "740.2": [...]}, one entry per paragraph in document order;
          label is the full paragraph path such as "(b)(2)(ii)(A)", notes carry the label of the
          paragraph they follow plus "~note".

Usage:
  python3 scripts/build_sta.py                    # date 2026-11-24, use cache
  python3 scripts/build_sta.py --date YYYY-MM-DD --refresh
"""
import argparse
import html
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_data import API, OUT, RAW, ROMAN, fetch, norm_ws, render, text_of  # noqa: E402

SECTIONS = ("740.2", "740.20")
LEADING = re.compile(r"^\s*(?:<i>)?\((?:<i>)?(\w+)(?:</i>)?\)(?:</i>)?\s*")
# an italic heading between two labels: "(b) <I>Requirements</I>—(1) <I>Requirements ...</I> (i) ..."
HEADING = re.compile(r"^(?:<i>[^<]*</i>)?[\s.—:-]*(?=(?:<i>)?\((?:<i>)?\w+(?:</i>)?\))")


def kind(lab):
    if lab.isdigit():
        return "digit"
    if lab.isupper():
        return "upper"
    return "roman" if lab in ROMAN else "lower"


class Labeller:
    """Track the CFR paragraph hierarchy (a) > (1) > (i) > (A) > (1) > (i) from paragraph-leading labels."""

    def __init__(self):
        self.path = []          # list of (level, label)

    def level_of(self, lab):
        k, cur = kind(lab), dict(self.path)
        if k == "lower":
            return 1
        if k == "upper":
            return 4
        if k == "roman":
            # below an italic (1) the next level is roman again: (b)(2)(viii)(B)(1)(i)
            if 5 in cur and (lab == "i" or (cur.get(6) in ROMAN and ROMAN.index(lab) == ROMAN.index(cur[6]) + 1)):
                return 6
            return 3
        # digits: italic level 5 when they follow an (A) paragraph, starting at 1 or continuing a level-5 run
        if 4 in cur and (lab == "1" or (5 in cur and int(lab) == int(cur[5]) + 1)):
            return 5
        return 2

    def push(self, lab):
        lvl = self.level_of(lab)
        self.path = [(l, x) for l, x in self.path if l < lvl] + [(lvl, lab)]

    def label(self):
        return "".join(f"({x})" for _, x in self.path)


def section_text(div):
    out, lab = [], Labeller()
    for el in div:
        if el.tag in ("HEAD", "CITA", "EDNOTE", "SECAUTH"):
            continue
        h = render(el)
        if el.tag == "NOTE":
            out.append([lab.label() + "~note", h])
            continue
        if el.tag == "EXTRACT":
            out.append([lab.label() + "~extract", h])
            continue
        inner = re.sub(r'^<p class="[^"]*">|</p>$', "", h)
        rest = inner
        while True:
            m = LEADING.match(rest)
            if not m:
                break
            lab.push(m.group(1))
            rest = rest[m.end():]
            m2 = HEADING.match(rest)
            if m2 and LEADING.match(rest[m2.end():]):
                rest = rest[m2.end():]
            else:
                break
        out.append([lab.label(), h])
    return out


def country_groups(supp):
    table = next(t for t in supp.iter("TABLE") if "Country Group A" in text_of(t.find("CAPTION")))
    heads = [text_of(th) for th in table.find("THEAD").iter("TH")]
    col = {g: next(i for i, h in enumerate(heads) if h.startswith(f"[{g}]")) for g in ("A:5", "A:6")}
    notes = {}
    for tr in table.find("TFOOT").iter("TR"):
        t = text_of(tr)
        m = re.match(r"^(\d+)\s+(.*)$", t)
        if m:
            notes[m.group(1)] = m.group(2)
    groups, gnotes = {g: [] for g in col}, {}
    for tr in table.find("TBODY").iter("TR"):
        cells = list(tr.iter("TD"))
        first = cells[0]
        sup = "".join(s.text or "" for s in first.iter("sup")).strip()
        name = norm_ws((first.text or "") + "".join((c.tail or "") for c in first))
        for g, i in col.items():
            if i < len(cells) and "X" in text_of(cells[i]):
                groups[g].append(name)
                if sup and sup in notes:
                    gnotes[name] = notes[sup]
    return groups, gnotes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default="2026-11-24")
    ap.add_argument("--refresh", action="store_true", help="re-download even if cached")
    a = ap.parse_args()
    d = a.date
    url = f"{API}/full/{d}/title-15.xml?part=740"
    path = os.path.join(RAW, f"part740-{d}.xml")
    fetch(url, path, a.refresh)
    root = ET.parse(path).getroot()

    text, titles = {}, {}
    for sec in SECTIONS:
        div = next(e for e in root.iter("DIV8") if e.get("N") == sec)
        titles[sec] = html.unescape(text_of(div.find("HEAD")))
        text[sec] = section_text(div)
    supp = next(e for e in root.iter("DIV9") if e.get("N") == "Supplement No. 1 to Part 740")
    groups, gnotes = country_groups(supp)

    # sanity checks: these labels are cited by the checklist in app.js
    need = {"740.20": ["(a)", "(b)(1)(i)", "(b)(2)(i)", "(b)(2)(ii)(A)", "(b)(2)(iii)", "(b)(2)(iv)", "(b)(2)(v)",
                       "(b)(2)(vii)", "(b)(2)(viii)(E)", "(b)(2)(x)", "(b)(2)(xi)", "(b)(3)(ii)(B)(2)", "(b)(3)(iii)",
                       "(b)(3)(iv)", "(c)(1)(i)", "(c)(1)(ii)(A)", "(c)(2)", "(d)(1)(i)", "(d)(2)", "(d)(2)(vii)(C)",
                       "(d)(2)(viii)", "(d)(3)", "(d)(4)", "(e)", "(f)", "(g)(1)", "(g)(5)(ii)"],
            "740.2": ["(a)(1)", "(a)(5)(i)(G)", "(a)(5)(ii)(B)", "(a)(13)", "(a)(16)", "(a)(17)", "(a)(18)", "(a)(26)"]}
    missing = [f"{s}{l}" for s, ls in need.items() for l in ls if l not in {x[0] for x in text[s]}]
    if missing:
        for s in SECTIONS:
            print(s, [x[0] for x in text[s]], file=sys.stderr)
        raise SystemExit(f"paragraph labels not found: {missing}")

    data = {
        "meta": {"date": d, "sources": [url], "titles": titles},
        "groups": groups, "gnotes": gnotes, "text": text,
    }
    os.makedirs(OUT, exist_ok=True)
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "sta.json"), "w") as f:
        f.write(blob)
    with open(os.path.join(OUT, "sta.js"), "w") as f:
        f.write(f"window.__DATA__=window.__DATA__||{{}};window.__DATA__.sta={blob};\n")
    print(json.dumps({"date": d, "A:5": len(groups["A:5"]), "A:6": len(groups["A:6"]),
                      "paragraphs": {s: len(t) for s, t in text.items()}, "footnoted": list(gnotes)}, indent=1))


if __name__ == "__main__":
    main()
