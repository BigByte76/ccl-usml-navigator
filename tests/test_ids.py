import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts"))
from build_data import Ids, Node  # noqa: E402


def build(dup_ids, texts):
    ids = Ids("ccl", dup_ids)
    root = Node(ids.make("DEFS"), "Definitions", "Definitions", "defs")
    nodes = [root.add(Node(ids.make("D-Term"), "Term", "Term", "def", f"<p>{t}</p>")) for t in texts]
    return ids, root, nodes


TABLE = {"D-Term": [("first", "D-Term"), ("second", "D-Term-two")]}


class SettleTest(unittest.TestCase):
    def test_no_entry_stops_and_names_the_term(self):
        ids, root, _ = build({}, ["a", "b"])
        with self.assertRaisesRegex(SystemExit, r"D-Term \(Term\)"):
            ids.settle(root)

    def test_assigned_by_text_in_any_order(self):
        for texts, want in ((["first", "second"], ["D-Term", "D-Term-two"]),
                            (["second", "first"], ["D-Term-two", "D-Term"])):
            ids, root, nodes = build(TABLE, texts)
            ids.settle(root)
            self.assertEqual([n["i"] for n in nodes], want)

    def test_text_appended_later_counts(self):
        ids, root, nodes = build(TABLE, ["first", "x"])
        nodes[1].append_html("<p>second</p>")
        ids.settle(root)
        self.assertEqual(nodes[1]["i"], "D-Term-two")

    def test_fragment_matching_none_or_two_stops(self):
        for texts in (["first", "other"], ["first second", "second"]):
            ids, root, _ = build(TABLE, texts)
            with self.assertRaises(SystemExit):
                ids.settle(root)


if __name__ == "__main__":
    unittest.main()
