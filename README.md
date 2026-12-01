# CCL / USML / DSGL Navigator

A fast, static website for navigating the **EAR Commerce Control List** (15 CFR Part 774, Supp. No. 1), the
**ITAR U.S. Munitions List** (22 CFR § 121.1) and the Australian **Defence and Strategic Goods List 2024**
(F2024L01024). You can drill down to the final paragraph-level classification, or search keywords across all three
lists.

**Live site:** https://bigbyte76.github.io/ccl-usml-navigator/

## Run it

Open `site/index.html` in a browser. It needs no server and no internet connection.

Every push to `main` that changes `site/` redeploys GitHub Pages via `.github/workflows/pages.yml`.
To host it elsewhere, copy the `site/` folder to any static web host (GitHub Pages, S3, an intranet share). You can also serve it locally:

```sh
cd site && python3 -m http.server 8000   # then open http://localhost:8000
```

## Features

- **DSGL drill-down:** Part 1 Munitions List (ML1 → `.a` → `.1` …) and Part 2 Dual-use List (Category → Product
  Group → entry such as 3A001 → `.a` → `.5` → `.a` …).
  - DSGL entries carry **SL / VSL** badges when they appear on the Sensitive or Very Sensitive List.
  - An ECCN or paragraph that exists in both the CCL and the DSGL has a **Compare** button that opens the same code
    in the other list.
- **Reason for Control checklist:** every CCL ECCN and paragraph page has a **Reason for Control checklist** button
  that works through 15 CFR 738.4 (is a license required?):
  - choose the destination from the Commerce Country Chart (Supp. No. 1 to Part 738);
  - each row of the ECCN's License Requirements table is listed with its Country Chart column (e.g. NS 2) and the
    chart's result for that destination: "X — license required", "No X", or "not on the chart" (EI, UN, CW, or a
    reference to another section). Rows for the entire entry, or naming the paragraph you are on, are pre-ticked
    (shorthand such as "6A007.b and .c" or "5A001.b (except .b.5)" is expanded). A pre-ticked row that covers the
    item only under a condition ("MT applies to 3A002.h when …") and shows X gets a ! finding quoting the condition;
  - the result also flags the destination's chart footnotes, embargoed destinations (Cuba, Iran, North Korea,
    Syria) and the ECCNs that need a license for every destination (§ 738.3(a)(1));
  - a checklist of the § 738.4 steps, each with its regulation text, and a link to the STA checklist when a license
    is required;
  - a **List Based License Exceptions** panel under the result whenever a destination is chosen and the result is
    not a plain "No license required". It screens LVS (§ 740.3), GBS (§ 740.4) and TSR (§ 740.6) for the item and
    destination from the ECCN's own exception lines (quoted in full), Country Groups B and D:5, the § 740.2
    restrictions that name codes, MT, UN and crime-control rows, and the rows of the table above. Each exception gets
    ✕ (ruled out by the text and your inputs), ! (check it yourself) or ✓ (only the conditions the tool can check are
    met; verify before relying on it), with the findings and a checklist. An exception whose line is "N/A", or that
    does not cover the item type (LVS and GBS: commodities; TSR: software and technology), is listed under *Not
    shown*. A **net value** field (§ 740.3(c)(2)) tests a single-figure LVS line (`LVS: $1,500`); LVS gives ✕ only
    on such a line. The panel also has a "Before using any exception" checklist (parties, end uses, transit), links
    to other exceptions and a list of what it does not cover. Its ticks are saved apart from the RFC checklist's.
- **STA checklist:** every CCL ECCN and paragraph page has an **STA checklist** button. It opens a checklist for
  License Exception Strategic Trade Authorization (15 CFR 740.20) for that item:
  - the ECCN's own "Special Conditions for STA" paragraph, quoted (175 of the 637 ECCNs have one);
  - the transaction: destination (Country Group A:5 / A:6 from Supp. No. 1 to Part 740), type (tangible, intangible,
    or a release in one country) and the reasons for control that impose a license requirement, pre-ticked from the
    ECCN's License Requirements table;
  - an automatic pre-screen against § 740.20(b) and (c) and § 740.2: barred reasons (EI, SS, SL, CW, MT), excluded
    ECCNs and paragraphs, A:5 vs A:6 coverage, "600 series" and 9x515 rules, § 740.20(g) approvals, UAE entities;
  - the checklist itself (classification, destination and parties, "600 series", the § 740.20(d) conditions,
    records), with each item's regulatory text expandable in place. Ticks are kept in the browser's local storage
    per code, and the checklist prints on its own.

  It is a screening aid. The rules are hand-written in `site/app.js` (section `STA checklist`, and the § 740.2 code
  table `LX_740_2` in section `checklist dialog`, shared with the license exceptions panel) and must be reviewed when
  § 740.20 or § 740.2 changes.
- **Definitions:** each list has a glossary with a filter box: EAR Part 772 (324 terms), ITAR Part 120 Subpart C
  (33 sections) and DSGL Division 4 (191 terms).
  - Defined terms in the text are underlined. Hover to preview the definition, click to open it. In the CCL and DSGL
    these are the terms in “double quotes”; in the USML, key ITAR terms such as *specially designed*, *technical data*
    and *defense article* are linked.
  - A definition page shows where the same term is defined in the other lists, and a *Find uses* button searches for it.
  - Typing a term such as `specially designed` offers its definitions as jump results.
- **Drill down** for the CCL goes Category → Product Group (A–E) → ECCN → `a.` → `a.1.` → `a.1.a.` …, down to the last
  sub-paragraph. For the USML it goes Category → `(a)` → `(1)` → `(i)` → `(A)`.
- **Classification path.** Every paragraph page shows the chain of parent paragraphs (for example
  3A001 → .b → .b.2 → .b.2.a), so the leaf is read in context. Leaf pages are marked *Final classification level*
  and have a copy button.
- **ECCN details:** reasons for control (shown as chips), the license requirements table, list-based license
  exceptions, related controls, notes, and the full text of every sub-paragraph.
- **Badges** mark USML SME (`*`) paragraphs, 600-series and 515-series ECCNs, "subject to the ITAR" cross-reference
  entries, and reserved paragraphs.
- **Search** runs instantly as you type (a few ms). It matches all words (AND), and it also supports
  `"exact phrase"`, `-exclude`, and the CCL / USML / All scope buttons. Search terms are highlighted on the page you
  open from a result.
- **Jump to a code:** typing `3A001.a.1`, `XI(a)(3)` or `Category XV` gives a *Go to* result. Press Enter to open it.
- **Cross-references:** ECCN mentions (`0A501.c`) and USML references (`Category XII(c)`) in the text are links.
- Related provisions are included: § 774.1, CCL Supplements 2–7 and § 121.0.
- A side tree, keyboard shortcuts (`/` to search, ↑ ↓ Enter), dark mode, mobile layout and print styles.

## Optional extras

The Reason for Control checklist, the STA checklist and the List Based License Exceptions panel are extras on top of
the CCL / USML / DSGL browser. They are switched in `site/features.js`:

```js
window.__FEATURES__ = { rfc: true, sta: true, lx: true };
```

| Switch | Extra | Needs |
|---|---|---|
| `rfc` | Reason for Control checklist on CCL pages | `data/rfc.js` |
| `sta` | STA checklist on CCL pages | `data/part740.js` |
| `lx` | License exceptions panel in the Reason for Control result | `rfc` on, and `data/part740.js` |

An extra is also off when its data file is not loaded, and all are on when `features.js` is missing. Turning one off
hides its buttons and dialog; nothing else on the page changes.

The GitHub Pages deploy publishes one of three editions and rewrites `features.js` for it: `full` (all extras),
`rfc` (Reason for Control checklist only; `part740.js` is left out) or `core` (no extras; `rfc.js` and `part740.js`
are left out). A manual run of the workflow asks for the edition; a push uses the repository variable `SITE_EDITION`
(Settings → Secrets and variables → Actions → Variables), or `full` when it is not set.

## Data and refreshing it

### DSGL

`scripts/build_dsgl.py` downloads the full text of F2024L01024 *as made* (the instrument the link
https://www.legislation.gov.au/F2024L01024/asmade/text points to; commenced 1 September 2024) from its HTML
rendering on legislation.gov.au, and writes `site/data/dsgl.{json,js}`.

```sh
python3 scripts/build_dsgl.py            # uses the cached download in data/raw/dsgl/
python3 scripts/build_dsgl.py --refresh
```

Later amendments to the DSGL are not included. To use a later compilation, point `DOC` in the script at that
version's `document_1.html`.

The DSGL source is a Word export, and its paragraph styles do not reliably show depth. The parser therefore rebuilds
the tree from the labels themselves:
- Absolute codes (`3. A. 001. a. 2.`, `ML10. c.`) fix the position exactly.
- Relative labels (`a.`, `1.`) alternate letter/number by level. Each one is placed as the first child of the
  current paragraph or as the next sibling of an ancestor.
- Auto-numbered Word lists get their implied labels back.
- Notes and Technical Notes that introduce their own lettered lists ("does not apply to the following: a. … b. …")
  are tracked separately, so those lists stay inside the note.

As a cross-check, 270 of the 342 entries that exist in both the DSGL and the current CCL have identical paragraph
structures. Most of the remainder are genuine wording differences between the two lists.

### CCL and USML

`scripts/build_data.py` downloads and parses the regulations from the eCFR Versioner API:

| Source | Used for |
|---|---|
| `structure/<date>/title-15.json`, `title-22.json` | Regulatory hierarchy and breadcrumbs (Title › Chapter › Subchapter › Part › Supplement/Section) |
| `full/<date>/title-15.xml?part=774` | Full text of the CCL, parsed into the drill-down tree |
| `full/<date>/title-22.xml?part=121` | Full text of the USML, parsed into the drill-down tree |
| `full/<date>/title-15.xml?part=772` | EAR definitions (§ 772.1) |
| `full/<date>/title-22.xml?part=120` | ITAR definitions (Part 120 Subpart C) |

The structure JSON stops at "Supplement No. 1 to Part 774" and "§ 121.1". It has no ECCNs or USML paragraphs, so
the full-text XML for those two nodes supplies everything below that level.

```sh
python3 scripts/build_data.py                        # default date 2026-11-19 (uses cached downloads)
python3 scripts/build_data.py --date 2026-12-15 --refresh
```

Raw downloads are cached in `data/raw/`. The build writes `site/data/{ccl,usml}.json`, plus `.js` copies so the page
works from `file://`. It then prints counts (as of 2026-11-19: 637 ECCNs / 4,479 CCL paragraphs; 21 USML
categories / 1,203 paragraphs).

**License exception lines.** Each ECCN node gets an `lb` key holding its "List Based License Exceptions" lines:
`{LVS|GBS|TSR|APP|ENC: {h, s, n?}}`, where `h` is the line's HTML as printed (label included) and `s` its state:
`na` ("N/A"), `yes` ("Yes"), `usd` (one dollar figure, with `n` its value) or `other` (anything else). An ECCN with no
lines has `lb: {}`. A line is a paragraph whose text starts with `LVS:`, `GBS:`, `TSR:`, `APP:` or `ENC:` (italic or
not: 1E351's `TSR:` is plain), plus the adjacent paragraphs after it, up to the next labelled paragraph, a paragraph
containing `<b>`, one starting "Special Conditions for STA" (the 1A607 case, where that heading is not bold), one
starting with another exception's italic label (3A001's `NAC/ACA:` and `ACM:`), or anything that is not a paragraph.
A line with run-on paragraphs is `other`. The heading is not needed: 2E018 and 6A203 have none, and 6B619, 6D619 and
6E619 say only "License Exceptions"; the build prints them as `noheading`.

As of 2026-11-19 (`meta.ccl.lb`): LVS 371 (261 `na`, 68 `usd`, 42 `other`), GBS 371 (342 `na`, 5 `yes`, 24 `other`),
TSR 213 (177 `na`, 10 `yes`, 26 `other`), APP 5, ENC 5; 18 run-on lines; 53 ECCNs with no lines. The build stops,
listing every problem, when a label is not collected, a commodity (A, B, C) entry that has lines lacks an LVS or GBS
line, a software or technology (D, E) entry that has lines lacks a TSR line (except 0D977 and 0E977), a short-supply (SS) entry gains an LVS, GBS or
TSR line, or an ECCN in `LB_HIDDEN` (or a "600 series" GBS or TSR line) gains a line other than N/A: the panel has
no tested rule for those.

**Row census.** The Reason for Control checklist reads each ECCN's License Requirements rows in the browser
(`licRows` and `rowScope` in `site/app.js`). So that a new eCFR date cannot change how a row is read without anyone
noticing, `build_data.py` reads every row the same way and classes it. As of 2026-11-19, of 1,560 rows:

| Class | Rows |
|---|---|
| "entire entry" | 1,236 |
| names codes of the ECCN, no condition | 128 |
| names codes, then a condition ("when", "if", "that meet", "capable" …): *conditional* | 23 |
| names no code of the ECCN (*described*) | 173 |

The counts go to `meta.ccl.rows`, and the condition words to `meta.ccl.qualifiers` (the page reads them from there).
The build stops, listing every problem, when the conditional rows differ from `COND_ROWS` (pinned, one
`"<ECCN> <reason> <n>"` key per row, `n` counting that reason's rows in the ECCN), or when a row that names codes and
is not conditional contains a watch word ("only", "provided", "where" …) and is not in `ROW_WATCH_OK`. When it stops,
read the row; add a condition word, or add the row to `COND_EXTRA` (conditional with no condition word) or
`ROW_WATCH_OK` (read and not conditional), then update `COND_ROWS`.

### Part 740 data (STA and license exceptions)

`scripts/build_part740.py` downloads `full/<date>/title-15.xml?part=740` (default date 2026-11-24), plus Parts 746
and 772 for the same date and the Part 738 Country Chart for `CHART_DATE` (in `scripts/ecfr_text.py`, 2026-11-25),
and writes `site/data/part740.{json,js}`:

- the text of §§ 740.2, 740.3, 740.4, 740.6 and 740.20, split into paragraphs labelled like `(b)(2)(ii)(A)`
  (§ 740.4's single paragraph has the label `""`);
- Country Groups A:5, A:6 (with the table's footnotes, e.g. the UAE), B and D:5, every name mapped to its Country
  Chart name, and `chart_names`, the chart names they were matched against;
- three pinned country lists: `UN_746` (§ 746.1(b)(2), less Iran, Iraq and North Korea), `CC_EXEMPT`
  (§ 740.2(a)(4)(i): Australia, India, Japan, New Zealand and the NATO members named in § 772.1) and `CC_NATO_LATER`
  (Finland, Montenegro, North Macedonia, Sweden).

It reads no built output, so the builds can run in any order. It always reads the `CHART_DATE` chart; to move it and
`build_rfc.py` to a new chart, change `CHART_DATE`.

```sh
python3 scripts/build_part740.py [--date YYYY-MM-DD] [--refresh]
```

As of 2026-11-24: A:5 38, A:6 8, B 172 (173 listed, less the United States), D:5 22; paragraphs: § 740.2 68,
§ 740.3 16, § 740.4 1, § 740.6 12, § 740.20 74. It prints "CC X, NATO after § 772.1: Montenegro, North Macedonia".

Names are mapped through `ALIASES` (15 entries), for example `China (PRC)` → `China`, `Seychelles` → `Seycheles` (the
Country Chart's own spelling), `The Bahamas` → `Bahamas, The` and `Cote d'lvoire` (lower-case L, the source's
spelling) → `Cote d'Ivoire`. The build stops, listing every problem, when a name cannot be mapped, a group size
differs from `EXPECT`, a pinned list no longer matches § 746.1(b)(2) or § 772.1, a `CC_EXEMPT` country has a CC X
on the chart, or a citation in `app.js` does not resolve.

**Citation check.** `build_part740.py` and `build_rfc.py` scan `site/app.js` for quoted citation strings (`"740.3(d)"`,
`"738.4(a)(1)"`; comments are skipped) and stop on any that does not resolve to a stored paragraph. Write each
citation out in full in `app.js`, never assembled from pieces, so the scan can find it. As of this build:
70 `740.*` and 14 `738.*` citations.

**Code check.** `build_data.py` scans `app.js` the same way for quoted ECCN codes (`"0A919"`, `"3A001.z.4"`) and
stops on any that is neither a CCL code nor the parent of one: 148 codes as of this build.

### Reason for Control and the Country Chart

`scripts/build_rfc.py` downloads `full/<date>/title-15.xml?part=738` (default date 2026-11-25) and writes
`site/data/rfc.{json,js}`: the Commerce Country Chart (200 destinations × 16 columns, CB 1 … AT 2, with its 10
footnotes; the embargoed destinations' rows are a single "see part 746" cell, stored as text), the 14 reason for
control codes from § 738.2(d)(2)(ii)(A), and the text of §§ 738.2–738.4 by paragraph. It reuses the paragraph
labeller and chart parser in `scripts/ecfr_text.py`. It stops if a Country Chart footnote names other ECCNs than
`FOOTNOTE_CODES` pins (the license exceptions panel was checked against those footnotes).

```sh
python3 scripts/build_rfc.py [--date YYYY-MM-DD] [--refresh]     # default date: CHART_DATE
```

Note: in the eCFR source, Pakistan's chart footnote 8 has the same Crimea text as Ukraine's footnote 9. The build
reproduces the source as published.

### Parsing notes

- The CCL source is inconsistent in a few places, and the parser handles each case:
  - Some ECCNs have no `Items:` line.
  - Some put the first item inline (`Items: a. …`).
  - Some labels have a stray dot (`b.2.a..`).
  - Lettered lists inside "Related Controls", and table footnotes, reuse item letters. These are kept as text, not
    treated as items.
- About 10 sub-paragraphs (for example `4A004.z.1`) have no parent paragraph in the source. They are attached
  directly to their ECCN.
- USML roman numerals are told apart from letters (`(i)`, `(v)`, `(x)`) by context.
- ECCNs that are only cross-references to the ITAR (for example 9A005–9A011) have no item paragraphs by design.

### Checking the license exceptions panel

There are no automated tests. After a change to the panel, the builds or the data, rebuild and run these cases in
the Reason for Control checklist (clear the site's `rfc:*` and `sta:*` local storage first, because saved ticks hide
the default ticks). The full list, with the STA regressions and missing-data cases, is in the Verification Plan of
`docs/designs/lble_panel.md`. Last run 2026-12-01, all as expected.

| Page, destination (net value) | Expected |
|---|---|
| 1C005, Brazil (blank / 1,000 / 2,000) | LVS ! "enter the net value" / ! within the $1,500 limit / ✕ over the $1,500 limit |
| 1A008, Germany (4,000 or 7,000) | LVS ! with its two-figure line quoted, never ✕ |
| 3C005, Brazil | LVS ! (net value); GBS ✓ "— verify before relying on it…"; TSR under Not shown |
| 3C005, China / Iraq / Russia | LVS and GBS ✕ "not in Country Group B" |
| 3C005, Sudan; Ukraine | GBS ✕; Ukraine also ! for the Crimea, DNR and LNR regions (§ 746.6(c) link) |
| 1A004.d, Brazil; India | Brazil: GBS ✕ "license required for RS (RS 2), not NS only"; India: GBS ! "no NS license requirement found" |
| 6A007.b, Brazil; untick MT | MT conditional: LVS ! "if MT applies to your item"; unticked: ! "You unticked MT…" |
| 1C608.m, Germany (1,000) | LVS ✕ "controlled for MT reasons" (§ 740.2(a)(5)), plus the § 740.2(a)(12) ! |
| 0A606, China | LVS ✕ § 740.2(a)(12) (China is in D:5) and ✕ not in Group B |
| 3B001.c.1.a, Macau | LVS and GBS ✕ § 740.2(a)(9)(i) and not in Group B |
| 4A003.z, Canada; 3A001.z.4.a | ! § 740.2(a)(9)(ii) with its note |
| 1A008, Lebanon; 1A005, Central African Republic | ✕ "UN arms embargo…" with the § 746.1(b)(4) link |
| 0A504.g, Brazil / Montenegro / Canada | LVS ✕ crime control (CC 1) / ! "joined NATO after § 772.1's list…" / no CC finding |
| 5A001.f.1, Germany | LVS and GBS ✕ § 740.2(a)(3) |
| 9E619.b, 2A992 (Pakistan), 0A983 | all three under Not shown (`N/A` lines or item type) |
| 1C980 | the short-supply line with §§ 732.4(b)(4)(ii) and 754.4(c) links; all three under Not shown |
| 3A001 whole entry | `lx-enduse` adds "Paragraphs 3A001.z.1, 3A001.z.2, 3A001.z.3 of this entry: …" (§ 744.23) |
| 6A003, 8A002.d, 0A504.g | `lx-enduse` adds the § 744.9 sentence; 8A002.i.2 does not |
| 3D001 / 3E001 (TSR shown) | `lx-tsr-assure` cites § 740.6(a)(2) / § 740.6(a)(1); the release hint shows under the destination |
| Tick panel items; RFC "Clear ticks"; "Clear panel ticks" | the two counters are separate; each button clears only its own ticks; ticks survive a reload |

Some cases in the design's table use a page whose RFC verdict is a plain "No license required" (for example 4A003
or 3E001 to Macau, where the NS rows name only sub-paragraphs and start unticked); the panel does not appear there,
so the table above uses a paragraph page or another destination that reaches the same rule.

## Disclaimer

**Screening aid only, not legal advice.** Results must be verified by a compliance officer against the current eCFR
text and the item's classification before any export, reexport or transfer. Confirm classifications against the official eCFR or Federal Register of
Legislation text and, where needed, through a BIS commodity classification (CCATS), a DDTC commodity jurisdiction (CJ)
request, or Defence Export Controls.
