#!/usr/bin/env python3
"""
Build site/data/part740.{json,js}: the Part 740 data behind the "STA checklist" and the List Based License
Exceptions panel (LVS, GBS, TSR) in the Reason for Control checklist on CCL pages.

Sources (eCFR Versioner API), cached in data/raw/:
  full/<date>/title-15.xml?part=740        §§ 740.2, 740.3, 740.4, 740.6, 740.20 and Supp. No. 1 (Country Groups)
  full/<CHART_DATE>/title-15.xml?part=738  the Commerce Country Chart, for its country names only
  full/<date>/title-15.xml?part=746        § 746.1(b)(2), checked against UN_746
  full/<date>/title-15.xml?part=772        § 772.1's NATO list, checked against CC_EXEMPT

This build reads no built output (nothing in site/data/), so the builds can run in any order. It always reads the
Country Chart for ecfr_text.CHART_DATE, which is also build_rfc.py's default date: to move both, change CHART_DATE.

The checklist questions and the panel's rules are written in site/app.js; they cite paragraphs by label, e.g.
"740.20(b)(2)(iii)", and the page quotes the text stored here. The build checks that every "740.*" citation in
app.js resolves.

Output:
  meta         date, sources, section titles, counts (group sizes)
  chart_names  the Country Chart names the groups and lists were matched against (sorted)
  groups       {"A:5": [...], "A:6": [...], "B": [...], "D:5": [...]}, in Country Chart names ("United States" left out)
  gnotes       {country: footnote text} for countries with a footnote in an A:5 / A:6 row
  lists        {"UN_746": [...], "CC_EXEMPT": [...], "CC_NATO_LATER": [...]}, pinned and checked against the source
  text         {"740.2": [[label, html], ...], ...}, one entry per paragraph in document order (see ecfr_text.py)

Usage:
  python3 scripts/build_part740.py                    # date 2026-11-24, use cache
  python3 scripts/build_part740.py --date YYYY-MM-DD --refresh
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
from ecfr_text import CHART_DATE, check_cites, country_chart, section_text  # noqa: E402

SECTIONS = ("740.2", "740.3", "740.4", "740.6", "740.20")

# Names as printed in Parts 740, 746 and 772 -> Country Chart names (measured against the 2026-11-24 text).
ALIASES = {
    "Bosnia & Herzegovina": "Bosnia and Herzegovina",
    "China (PRC)": "China",
    "Congo (Democratic Republic of)": "Congo (Democratic Republic of the)",
    "Cote d'lvoire": "Cote d'Ivoire",                      # lower-case L in the source
    "Democratic Republic of the Congo": "Congo (Democratic Republic of the)",   # § 746.1(b)(2)
    "Micronesia, Federated States of": "Micronesia (Federated State of)",
    "North Korea": "Korea, North",                         # § 746.1(b)(2)
    "Saint Kitts & Nevis": "St. Kitts and Nevis",
    "Saint Lucia": "St. Lucia",
    "Saint Vincent and the Grenadines": "St. Vincent and the Grenadines",
    "Sao Tome & Principe": "Sao Tome and Principe",
    "Seychelles": "Seycheles",                             # the Country Chart's own spelling
    "The Bahamas": "Bahamas, The",
    "Trinidad & Tobago": "Trinidad and Tobago",
    "Turkey": "Türkiye",                                   # § 772.1's NATO list
}
# § 746.1(b)(2) (2026-11-24): the UN arms embargo countries to which § 746.1(b)(4) applies; Iran, Iraq and North
# Korea are left out, as (b)(4) says.
UN_746 = ["Central African Republic", "Congo (Democratic Republic of the)", "Eritrea", "Lebanon", "Libya", "Somalia",
          "Sudan"]
UN_746_OUT = {"Iran", "Iraq", "Korea, North"}
# § 740.2(a)(4)(i) (2026-11-24): Australia, India, Japan, New Zealand and the NATO members named in § 772.1 other than
# the United States.
CC_EXEMPT = ["Albania", "Australia", "Belgium", "Bulgaria", "Canada", "Croatia", "Czech Republic", "Denmark",
             "Estonia", "France", "Germany", "Greece", "Hungary", "Iceland", "India", "Italy", "Japan", "Latvia",
             "Lithuania", "Luxembourg", "Netherlands", "New Zealand", "Norway", "Poland", "Portugal", "Romania",
             "Slovakia", "Slovenia", "Spain", "Türkiye", "United Kingdom"]
CC_NOT_NATO = {"Australia", "India", "Japan", "New Zealand"}
# NATO members that § 772.1's list does not name (2026-11-24); the panel gives ! for them, never ✕.
CC_NATO_LATER = ["Finland", "Montenegro", "North Macedonia", "Sweden"]
EXPECT = {"A:5": 38, "A:6": 8, "B": 172, "D:5": 22}


def canon(name, chart):
    """The Country Chart name for a name as printed, or None if it cannot be mapped."""
    name = re.sub(r"\s*\d+$", "", norm_ws(html.unescape(name)))
    if name in chart:
        return name
    alias = ALIASES.get(name)
    return alias if alias in chart else None


def split_names(text):
    """A comma-separated list ending "…, X, and Y": split at commas only, so "Bosnia and Herzegovina" stays whole."""
    return [re.sub(r"^and\s+", "", n.strip()) for n in text.strip().rstrip(".").split(",") if n.strip()]


def nato_names(x772):
    div = next(e for e in x772.iter("DIV8") if e.get("N") == "772.1")
    for p in div.iter("P"):
        i = p.find("I")
        if i is not None and "".join(i.itertext()).startswith("NATO (North Atlantic Treaty Organization)"):
            t = text_of(p)
            return [re.sub(r"^the\s+", "", n.strip(), flags=re.I) for n in split_names(t[t.index(":") + 1:])]
    raise SystemExit("§ 772.1 NATO definition not found")


def map_names(names, chart, unmapped, group):
    out = []
    for name in names:
        if name == "United States":
            print(f"dropped: United States ({group})")
            continue
        c = canon(name, chart)
        if c is None:
            unmapped.append(f"{name} ({group})")
        else:
            out.append(c)
    return out


def row_name(td):
    """A table row's first cell without its footnote markers."""
    return norm_ws((td.text or "") + "".join((c.tail or "") for c in td))


def country_groups(supp, chart, unmapped):
    table = next(t for t in supp.iter("TABLE") if "Country Group A" in text_of(t.find("CAPTION")))
    heads = [text_of(th) for th in table.find("THEAD").iter("TH")]
    col = {g: next(i for i, h in enumerate(heads) if h.startswith(f"[{g}]")) for g in ("A:5", "A:6")}
    notes = {}
    for tr in table.find("TFOOT").iter("TR"):
        m = re.match(r"^(\d+)\s+(.*)$", text_of(tr))
        if m:
            notes[m.group(1)] = m.group(2)
    groups, gnotes = {g: [] for g in col}, {}
    for tr in table.find("TBODY").iter("TR"):
        cells = list(tr.iter("TD"))
        sup = "".join(s.text or "" for s in cells[0].iter("sup")).strip()
        raw = row_name(cells[0])
        for g, i in col.items():
            if i < len(cells) and "X" in text_of(cells[i]):
                for name in map_names([raw], chart, unmapped, g):
                    groups[g].append(name)
                    if sup and sup in notes:
                        gnotes[name] = notes[sup]
    return groups, gnotes


def group_b(supp, chart, unmapped):
    kids = list(supp)
    at = next(i for i, e in enumerate(kids) if e.tag == "HD1" and text_of(e).startswith("Country Group B"))
    lst = next(e for e in kids[at + 1:] if e.tag == "SCOL2")
    return map_names([text_of(li) for li in lst.iter("LI")], chart, unmapped, "B")


def group_d(supp, chart, unmapped):
    table = next(t for t in supp.iter("TABLE") if "Country Group D" in text_of(t.find("CAPTION")))
    heads = [text_of(th) for th in table.find("THEAD").iter("TH")]
    i = next(i for i, h in enumerate(heads) if re.search(r"\[D:\s*5\]", h))
    names = [row_name(cells[0]) for tr in table.find("TBODY").iter("TR")
             if len(cells := list(tr.iter("TD"))) > i and "X" in text_of(cells[i])]
    return {"D:5": map_names(names, chart, unmapped, "D:5")}


def load(part, d, refresh):
    url = f"{API}/full/{d}/title-15.xml?part={part}"
    path = os.path.join(RAW, f"part{part}-{d}.xml")
    fetch(url, path, refresh)
    return url, ET.parse(path).getroot()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", default="2026-11-24")
    ap.add_argument("--refresh", action="store_true", help="re-download even if cached")
    a = ap.parse_args()
    d = a.date
    problems = []

    # 1. Part 740 text and Country Groups
    url740, root = load(740, d, a.refresh)
    text, titles = {}, {}
    for sec in SECTIONS:
        div = next(e for e in root.iter("DIV8") if e.get("N") == sec)
        titles[sec] = html.unescape(text_of(div.find("HEAD")))
        text[sec] = section_text(div)
    supp = next(e for e in root.iter("DIV9") if e.get("N") == "Supplement No. 1 to Part 740")

    # 2. Country Chart names (CHART_DATE)
    url738, x738 = load(738, CHART_DATE, a.refresh)
    cols, chart_map, _, _ = country_chart(next(e for e in x738.iter("DIV9") if e.get("N") == "Supplement No. 1 to Part 738"))
    chart = set(chart_map)

    # 3. groups, every name mapped to a chart name
    unmapped = []
    groups, gnotes = country_groups(supp, chart, unmapped)
    groups["B"] = group_b(supp, chart, unmapped)
    groups.update(group_d(supp, chart, unmapped))
    if unmapped:
        raise SystemExit("Country Group names not on the Country Chart (add them to ALIASES):\n  " + "\n  ".join(unmapped))

    # 4. sizes and fixed facts
    for g, n in EXPECT.items():
        if len(groups[g]) != n:
            problems.append(f"Country Group {g} has {len(groups[g])} names, expected {n}: check the source, then update EXPECT")
    for c in ("Sudan", "Ukraine"):
        if c not in groups["B"]:
            problems.append(f"{c} is not in Country Group B: check rule 17 of the panel")
    if "Macau" not in chart:
        problems.append("Macau is not on the Country Chart: check the § 740.2(a)(9)(i) entries")

    # 5. pinned lists use chart names
    unknown = [c for c in UN_746 + CC_EXEMPT + CC_NATO_LATER if c not in chart]
    if unknown:
        problems.append(f"pinned list names not on the Country Chart: {', '.join(unknown)}")

    # 6. pinned lists against their source text
    url746, x746 = load(746, d, a.refresh)
    url772, x772 = load(772, d, a.refresh)
    p746 = dict(section_text(next(e for e in x746.iter("DIV8") if e.get("N") == "746.1")))
    t = re.sub(r"<[^>]+>", "", html.unescape(p746.get("(b)(2)", "")))
    if "embargoes are:" not in t:
        problems.append("§ 746.1(b)(2) list not found: re-read § 746.1(b)(2), then update UN_746")
    else:
        un_unmapped = []
        un = set(map_names(split_names(t.split("embargoes are:", 1)[1]), chart, un_unmapped, "§ 746.1(b)(2)")) - UN_746_OUT
        if un_unmapped or un != set(UN_746):
            problems.append(f"§ 746.1(b)(2) differs from UN_746 (source: {sorted(un)}; unmapped: {un_unmapped}): "
                            "re-read § 746.1(b)(2), then update UN_746")
    nato_unmapped = []
    nato = set(map_names(nato_names(x772), chart, nato_unmapped, "§ 772.1 NATO"))
    if nato_unmapped or nato != set(CC_EXEMPT) - CC_NOT_NATO:
        problems.append(f"§ 772.1 NATO list differs from CC_EXEMPT (source: {sorted(nato)}; unmapped: {nato_unmapped}): "
                        "re-read § 772.1 and § 740.2(a)(4)(i), then update CC_EXEMPT")

    # 7. crime control: no CC X on an (a)(4)(i) country
    cc = [cols.index(c) for c in ("CC 1", "CC 2", "CC 3")]
    has_cc_x = lambda c: re.fullmatch(r"[X.]+", chart_map[c]) and any(chart_map[c][i] == "X" for i in cc)
    for c in CC_EXEMPT:
        if c in chart_map and has_cc_x(c):
            problems.append(f"CC X on an (a)(4)(i) country: {c}; check § 740.2(a)(4) and update CC_EXEMPT")
    print("CC X, NATO after § 772.1: " + ", ".join(c for c in CC_NATO_LATER if c in chart_map and has_cc_x(c)))

    # 8. every "740.*" citation in app.js resolves
    n_cites, bad = check_cites(text, "740.")
    print(f"app.js: {n_cites} citations (740.*)")
    problems += [f"app.js citation does not resolve: {b}" for b in bad]

    if problems:
        raise SystemExit("Build checks failed:\n  " + "\n  ".join(problems))

    data = {
        "meta": {"date": d, "sources": [url740, url738, url746, url772], "titles": titles,
                 "counts": {g: len(v) for g, v in groups.items()}},
        "chart_names": sorted(chart),
        "groups": groups, "gnotes": gnotes,
        "lists": {"UN_746": UN_746, "CC_EXEMPT": CC_EXEMPT, "CC_NATO_LATER": CC_NATO_LATER},
        "text": text,
    }
    os.makedirs(OUT, exist_ok=True)
    blob = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(OUT, "part740.json"), "w") as f:
        f.write(blob)
    with open(os.path.join(OUT, "part740.js"), "w") as f:
        f.write(f"window.__DATA__=window.__DATA__||{{}};window.__DATA__.part740={blob};\n")
    print(json.dumps({"date": d, "chart_date": CHART_DATE, "groups": data["meta"]["counts"],
                      "paragraphs": {s: len(t) for s, t in text.items()}, "footnoted": list(gnotes)}, indent=1))


if __name__ == "__main__":
    main()
