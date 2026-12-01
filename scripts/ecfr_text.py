"""
Shared helpers for the builds that store eCFR regulation text (build_rfc.py, build_part740.py).

  section_text(div)   a section's paragraphs as [[label, html], ...], labelled like "(b)(2)(ii)(A)"
  country_chart(supp) the Commerce Country Chart (Supp. No. 1 to Part 738)
  check_cites(text, prefix)
                      the citation strings in site/app.js with that prefix ("740." or "738.") that do not resolve
                      against the stored paragraphs
  CHART_DATE          the Part 738 date build_part740.py always uses and build_rfc.py's default --date. To move both
                      builds to a new Country Chart, change this constant.

This module imports only from build_data.py, never from another build script, so no build depends on another.
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_data import ROMAN, app_js_strings, norm_ws, render, text_of  # noqa: E402

CHART_DATE = "2026-11-25"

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
    """[[label, html], ...] in document order. A note is stored as "<label>~note" under the label of the paragraph it
    follows, an extract as "<label>~extract"; an unlabelled paragraph (all of § 740.4) has the label ""."""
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


def country_chart(supp):
    """(columns, chart, cnotes, notes): column ids ("CB 1" …), {country: "X.X…" or merged-cell text},
    {country: [footnote numbers]}, {footnote number: text}."""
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


def check_cites(text, prefix):
    """(count, failures) for the citation strings in app.js that start with prefix ("740." or "738."): each must
    name a stored section and, if it has a label, resolve as app.js regQuote does (a stored label equals it or starts
    with it followed by "(" or "~"). A "|display label" suffix is dropped."""
    cites = sorted({s.split("|")[0] for s in app_js_strings() if re.match(r"7\d\d\.\d+", s) and s.startswith(prefix)})
    bad = []
    for c in cites:
        m = re.match(r"^(7\d\d\.\d+)(.*)$", c, re.S)
        sec, lab = m.group(1), m.group(2)
        if sec not in text:
            bad.append(f"{c} (section not stored)")
        elif lab and not any(l == lab or l.startswith(lab + "(") or l.startswith(lab + "~") for l, _ in text[sec]):
            bad.append(f"{c} (no such paragraph)")
    return len(cites), bad
