#!/usr/bin/env python3
"""Link cross-references and defined terms in stored HTML at build time.

A link is `<a class="xref|defref" data-ref="<src>/<id>">text</a>`, with no href and no tooltip: the page adds those.
The patterns and their order are those the website used to apply in the browser. Imports nothing from the builds.
"""
import re

ROMAN = r"(?:XXI|XX|XIX|XVIII|XVII|XVI|XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)"
# re.ASCII keeps \b, \d and \w as in JavaScript; JS_WS is JavaScript's \s, which also matches a no-break space.
JS_WS = "[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]"
ECCN_REF = re.compile(r"\b(\d[A-E]\d{3})((?:\.[a-z0-9]{1,3})*)\b", re.ASCII)
ML_REF = re.compile(r"\bML" + JS_WS + r"?(\d{1,3})((?:\.[a-z0-9]{1,3})*)\b", re.ASCII)
USML_REF = re.compile(r"\b(USML )?Category (" + ROMAN + r")(?![A-Za-z])((?:\([a-zA-Z0-9]{1,5}\))*)", re.ASCII)
QUOTED = re.compile("\u201c([^\u201c\u201d]{1,80})\u201d")
TAG = re.compile(r"(<[^>]+>)")
TH_EXCLUDED = ("item", "def", "root")

# Filled by link_lists, read by link_html.
_by_id = {}      # src -> {id: node}
_defs = {}       # src -> {lookup key: definition node}
_phrases = (None, {})   # (USML phrase pattern, {phrase: definition node})


def esc(s):
    """Escape as app.js esc()."""
    return (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;").replace("'", "&#39;"))


def walk(node):
    """The node and everything under it, through both `k` and `refs`."""
    yield node
    for key in ("k", "refs"):
        for child in node.get(key, []):
            yield from walk(child)


def def_key(s):
    s = re.sub("[\u201c\u201d\"\u2018\u2019']", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return re.sub(r"[.,:;]+$", "", s).lower()


def lookup_def(src, phrase):
    index, k = _defs.get(src, {}), def_key(phrase)
    if not k or len(k) > 80:
        return None
    for t in (k, re.sub(r"ies$", "y", k), re.sub(r"es$", "", k), re.sub(r"s$", "", k), k.replace("-", " "),
              k.replace(" ", "-")):
        if t in index:
            return index[t]
    return None


def resolve(src, code):
    """(node, fell_back) for the full code, else for the longest shortened form of it; None when there is none."""
    index, c = _by_id.get(src, {}), code
    while c:
        if c in index:
            return index[c], c != code
        cut = c.rfind("(" if src == "usml" else ".")
        if cut <= 0:
            break
        c = c[:cut]
    return None


def prime(trees):
    """Build the ID, definition and phrase indexes from {src: root}."""
    global _phrases
    _by_id.clear()
    _defs.clear()
    phrases = []
    for src, root in trees.items():
        _by_id[src] = {n["i"]: n for n in walk(root)}
        _defs[src] = {}
        for r in root.get("refs", []):
            if r.get("y") != "defs":
                continue
            for d in r.get("k", []):
                for k in d.get("keys", []):
                    _defs[src].setdefault(k, d)
                if src == "usml":
                    phrases += [(a.lower(), d) for a in d.get("a", [])]
    phrases.sort(key=lambda p: -len(p[0]))
    pattern = None
    if phrases:
        pattern = re.compile(r"\b(" + "|".join(re.escape(a) for a, _ in phrases) + r")\b", re.ASCII | re.I)
    _phrases = (pattern, dict(phrases))


def _add(counts, key):
    if counts is not None:
        counts[key] = counts.get(key, 0) + 1


def link_html(html, src, resolver=None, counts=None):
    """`html` with its text linked by the rules of list `src`. Tags are never changed.

    `resolver(src, code)` returns a live "<src>/<id>" or None. With it there is no shortening to a parent, and a code
    it cannot resolve becomes a `span.xref-missing` that keeps the intended target.
    """
    held = []      # finished markup, so that a later pattern never matches inside it

    def hold(markup):
        held.append(markup)
        return f"\x01{len(held) - 1}\x02"

    def anchor(cls, ref, text):
        return hold(f'<a class="{cls}" data-ref="{esc(ref)}">{text}</a>')

    def code_link(target, code, kind, text):
        if resolver is not None:
            ref = resolver(target, code)
            if ref is None:
                _add(counts, "missing")
                _add(counts, "unresolved")
                return hold(f'<span class="xref-missing" data-ref-pending="{esc(target + "/" + code)}">{text}</span>')
            _add(counts, "resolved")
            return anchor("xref", ref, text)
        found = resolve(target, code)
        if found is None:
            _add(counts, "unresolved")
            return text
        node, fell_back = found
        _add(counts, kind)
        if fell_back:
            _add(counts, "parent")
        return anchor("xref", f"{target}/{node['i']}", text)

    def def_link(node, text):
        if resolver is None:
            _add(counts, "def")
        return anchor("defref", f"{src}/{node['i']}", text)

    def quoted(m):
        d = lookup_def(src, m.group(1))
        return "\u201c" + def_link(d, m.group(1)) + "\u201d" if d else m.group(0)

    def phrase(m):
        d = _phrases[1].get(m.group(0).lower())
        return def_link(d, m.group(0)) if d else m.group(0)

    eccn_src = "dsgl" if src == "dsgl" else "ccl"      # DSGL text refers to DSGL entries
    out = []
    for i, seg in enumerate(TAG.split(html)):
        if i % 2 or not seg:
            out.append(seg)
            continue
        if src == "usml":
            if _phrases[0]:
                seg = _phrases[0].sub(phrase, seg)
        else:
            seg = QUOTED.sub(quoted, seg)
        seg = ECCN_REF.sub(lambda m: code_link(eccn_src, m.group(1) + m.group(2), "eccn", m.group(0)), seg)
        if src == "dsgl":
            seg = ML_REF.sub(lambda m: code_link("dsgl", "ML" + m.group(1) + m.group(2), "ml", m.group(0)), seg)
        else:
            # "Category XII" (roman) is always a USML category.
            seg = USML_REF.sub(lambda m: code_link("usml", m.group(2) + m.group(3), "usml", m.group(0)), seg)
        out.append(seg)
    result = "".join(out)
    # A held anchor's text can itself hold a placeholder (a quoted term around a code), so replace until none is left.
    while "\x01" in result:
        result = re.sub("\x01(\\d+)\x02", lambda m: held[int(m.group(1))], result)
    return result


def link_lists(trees):
    """Link every `h`, `p` and `lb[*].h` of {src: root} and set `th`, all in place. Returns counts per list."""
    prime(trees)
    totals = {}
    for src, root in trees.items():
        c = totals[src] = {k: 0 for k in ("eccn", "usml", "ml", "def", "parent", "unresolved")}
        for n in walk(root):
            for key in ("h", "p"):
                if n.get(key):
                    n[key] = link_html(n[key], src, counts=c)
            for line in n.get("lb", {}).values():
                # The same text as in `h`, so it is not counted a second time.
                line["h"] = link_html(line["h"], src)
            if n.get("y") not in TH_EXCLUDED and n.get("t"):
                title = esc(n["t"])
                linked = link_html(title, src, counts=c)
                if linked != title:
                    n["th"] = linked
    return totals
