import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTS = ("ccl", "usml", "dsgl")


class CommittedTablesTest(unittest.TestCase):
    def test_tables_match_their_data(self):
        for src in LISTS:
            with open(os.path.join(ROOT, "site", "data", f"{src}.json"), "rb") as f:
                digest = hashlib.sha256(f.read()).hexdigest()
            with open(os.path.join(ROOT, "site", "data", f"aliases-{src}.json"), encoding="utf-8") as f:
                self.assertEqual(json.load(f)["data_sha256"], digest, f"{src}: run python3 scripts/aliases.py")


@unittest.skipUnless(shutil.which("git"), "needs git")
class CommandTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        os.makedirs(os.path.join(self.dir, "scripts"))
        os.makedirs(os.path.join(self.dir, "site", "data"))
        shutil.copy(os.path.join(ROOT, "scripts", "aliases.py"), os.path.join(self.dir, "scripts"))
        self.git("init", "-q")
        self.data(ccl=["A", "B", "C"], usml=["U", "V"], dsgl=["M", "N"])
        self.commit()

    def git(self, *args):
        subprocess.run(["git", "-C", self.dir, "-c", "user.name=test", "-c", "user.email=test@example.invalid",
                        "-c", "commit.gpgsign=false", *args], check=True, capture_output=True)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-q", "--allow-empty", "-m", "x")

    def path(self, name):
        return os.path.join(self.dir, "site", "data", name)

    def data(self, **lists):
        for src, names in lists.items():
            with open(self.path(f"{src}.json"), "w") as f:
                json.dump({"i": src, "meta": {"date": "2030-01-02"}, "k": [{"i": n} for n in names]}, f)

    def run_aliases(self):
        return subprocess.run([sys.executable, os.path.join(self.dir, "scripts", "aliases.py")],
                              capture_output=True, text=True)

    def table(self, src="ccl"):
        with open(self.path(f"aliases-{src}.json")) as f:
            return json.load(f)["entries"]

    def set_now(self, src, old, now):
        with open(self.path(f"aliases-{src}.json")) as f:
            t = json.load(f)
        t["entries"][old]["now"] = now
        with open(self.path(f"aliases-{src}.json"), "w") as f:
            json.dump(t, f)

    def ok(self):
        r = self.run_aliases()
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def test_first_run_removed_id_and_rerun(self):
        self.data(ccl=["A", "C"])
        self.ok()
        self.assertEqual(self.table(), {"B": {"gone": "2030-01-02", "now": None}})
        self.assertEqual(self.table("usml"), {})
        with open(self.path("aliases-ccl.json"), "rb") as f:
            first = f.read()
        self.ok()
        with open(self.path("aliases-ccl.json"), "rb") as f:
            self.assertEqual(f.read(), first)

    def test_hand_typed_now_is_kept_and_checked(self):
        self.data(ccl=["A", "C"])
        self.ok()
        self.set_now("ccl", "B", "usml/U")
        self.ok()
        self.ok()
        self.assertEqual(self.table()["B"]["now"], "usml/U")
        self.set_now("ccl", "B", "ccl/nope")
        self.assertIn("ccl/nope", self.run_aliases().stderr)

    def test_reappearing_id_loses_its_entry(self):
        self.data(ccl=["A", "C"])
        self.ok()
        self.commit()
        self.data(ccl=["A", "B", "C"])
        self.assertIn("B exists again", self.ok())
        self.assertEqual(self.table(), {})

    def test_chain_across_the_us_lists_is_collapsed(self):
        self.data(ccl=["B", "C"])
        self.ok()
        self.set_now("ccl", "A", "ccl/B")
        self.ok()
        self.commit()
        self.data(ccl=["C"])
        self.ok()
        self.set_now("ccl", "B", "usml/V")
        self.ok()
        self.assertEqual(self.table()["A"]["now"], "usml/V")
        self.commit()
        self.data(usml=["U"])
        self.ok()
        self.set_now("usml", "V", "ccl/C")
        self.ok()
        self.assertEqual(self.table()["A"]["now"], "ccl/C")
        self.assertEqual(self.table()["B"]["now"], "ccl/C")

    def test_cycle_stops(self):
        self.data(ccl=["C"])
        self.ok()
        self.set_now("ccl", "A", "ccl/B")
        self.set_now("ccl", "B", "ccl/A")
        self.assertIn("cycle", self.run_aliases().stderr)

    def test_dsgl_cannot_point_outside(self):
        self.data(dsgl=["N"])
        self.ok()
        self.set_now("dsgl", "M", "ccl/A")
        self.assertIn("outside", self.run_aliases().stderr)

    def test_identical_data_leaves_the_table_alone(self):
        self.ok()
        self.commit()
        before = os.stat(self.path("aliases-ccl.json")).st_mtime_ns
        self.ok()
        self.assertEqual(os.stat(self.path("aliases-ccl.json")).st_mtime_ns, before)


if __name__ == "__main__":
    unittest.main()
