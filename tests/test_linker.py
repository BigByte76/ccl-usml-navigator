import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts"))
import linker  # noqa: E402


def node(i, t="", y="item", **kw):
    return {"i": i, "c": i, "t": t, "y": y, **kw}


def defs(*items):
    return [node("DEFS", "Definitions", "defs", k=list(items))]


def trees():
    ccl = node("CCL", y="root", k=[node("5A002", "See 3A001 parts", "eccn", h="<p>x</p>",
                                        lb={"LVS": {"h": "<p>see 3A001</p>", "s": "other"}}),
                                   node("5A002.a", "Item 3A001"), node("3A001", "Plain", "eccn"),
                                   node("9X", "Uses 3A001", "info")],
               refs=defs(node("D-Use", "Use", "def", keys=["use", "part"]), node("D-Two", "Two", "def", keys=["part"]),
                         node("D-Cryo", "Cryo", "def", keys=["cryo pump"])))
    usml = node("USML", y="root", k=[node("XII", "Fire control", "category"), node("XII(a)", "a")],
                refs=defs(node("D-120.41", "Specially designed", "def", keys=["specially designed"],
                               a=["designed", "specially designed"])))
    dsgl = node("DSGL", y="root", k=[node("ML10", "Aircraft", "eccn"), node("ML10.b", "b")], refs=[])
    return {"ccl": ccl, "usml": usml, "dsgl": dsgl}


def a(ref, text, cls="xref"):
    return f'<a class="{cls}" data-ref="{ref}">{text}</a>'


class LinkerTest(unittest.TestCase):
    def setUp(self):
        self.trees = trees()
        linker.prime(self.trees)

    def link(self, html, src="ccl", **kw):
        return linker.link_html(html, src, **kw)

    def test_shortens_to_a_parent_and_counts_it(self):
        c = {}
        self.assertEqual(self.link("5A002.a.9", counts=c), a("ccl/5A002.a", "5A002.a.9"))
        self.assertEqual(c, {"eccn": 1, "parent": 1})

    def test_unresolved_code_stays_text(self):
        c = {}
        self.assertEqual(self.link("9A999", counts=c), "9A999")
        self.assertEqual(c, {"unresolved": 1})

    def test_usml_category_and_ml(self):
        self.assertEqual(self.link("USML Category XII(a)"), a("usml/XII(a)", "USML Category XII(a)"))
        self.assertEqual(self.link("ML 10.b", "dsgl"), a("dsgl/ML10.b", "ML 10.b"))
        self.assertEqual(self.link("ML\u00a010", "dsgl"), a("dsgl/ML10", "ML\u00a010"))

    def test_quoted_terms_with_fallbacks_first_key_wins(self):
        for term in ("uses", "cryo-pump"):
            self.assertIn('class="defref"', self.link(f"\u201c{term}\u201d"))
        self.assertEqual(self.link("\u201cpart\u201d"), "\u201c" + a("ccl/D-Use", "part", "defref") + "\u201d")

    def test_usml_phrases_longest_first_any_case(self):
        self.assertEqual(self.link("Specially Designed", "usml"), a("usml/D-120.41", "Specially Designed", "defref"))

    def test_non_ascii_neighbour_does_not_block_a_match(self):
        self.assertEqual(self.link("\u00e93A001"), "\u00e9" + a("ccl/3A001", "3A001"))

    def test_never_inside_a_tag_or_an_earlier_anchor(self):
        self.assertEqual(self.link('<span title="3A001">x</span>'), '<span title="3A001">x</span>')
        linker.prime({"ccl": node("CCL", y="root", k=[node("3A001")],
                                  refs=defs(node("D-X", "X", "def", keys=["3a001 thing"])))})
        self.assertEqual(self.link("\u201c3A001 thing\u201d").count("<a "), 1)

    def test_link_lists_lb_th_and_counts(self):
        t = trees()
        counts = linker.link_lists(t)
        nodes = {n["i"]: n for n in linker.walk(t["ccl"])}
        self.assertIn('data-ref="ccl/3A001"', nodes["5A002"]["lb"]["LVS"]["h"])
        self.assertIn('data-ref="ccl/3A001"', nodes["5A002"]["th"])
        self.assertIn("th", nodes["9X"])
        self.assertNotIn("th", nodes["5A002.a"])
        self.assertNotIn("th", nodes["3A001"])
        self.assertEqual(counts["ccl"]["eccn"], 2)      # the lb line is not counted again

    def test_resolver(self):
        c = {}
        live = {("ccl", "3A001"): "ccl/3A001"}
        out = self.link("3A001 5A002.a.9 \u201cuses\u201d", resolver=lambda s, k: live.get((s, k)), counts=c)
        self.assertIn(a("ccl/3A001", "3A001"), out)
        self.assertIn('<span class="xref-missing" data-ref-pending="ccl/5A002.a.9">5A002.a.9</span>', out)
        self.assertIn('class="defref"', out)
        self.assertEqual(c, {"resolved": 1, "missing": 1, "unresolved": 1})


if __name__ == "__main__":
    unittest.main()
