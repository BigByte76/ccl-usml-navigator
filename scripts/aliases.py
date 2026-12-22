#!/usr/bin/env python3
"""Record the IDs a rebuild removed, in site/data/aliases-<src>.json (and .js).

Run after a rebuild of the list data and before the commit:  python3 scripts/aliases.py
Each run starts from HEAD's table and compares HEAD's data with the data in the working tree, so running it twice
gives the same table. The only field to edit by hand is `now`, the replacement, as "<src>/<id>".
"""
import hashlib
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join("site", "data")
LISTS = ("ccl", "usml", "dsgl")
# Lists an entry may point into: the two US lists are released together.
TARGETS = {"ccl": ("ccl", "usml"), "usml": ("ccl", "usml"), "dsgl": ("dsgl",)}


def git(*args):
    try:
        return subprocess.run(["git", "-C", ROOT, *args], capture_output=True)
    except FileNotFoundError:
        sys.exit("aliases.py needs git on PATH")


def show_head(path):
    """The bytes of `path` in HEAD, or None if HEAD has no such file."""
    if git("cat-file", "-e", f"HEAD:{path}").returncode:
        return None
    r = git("show", f"HEAD:{path}")
    if r.returncode:
        sys.exit(f"git show HEAD:{path} failed: {r.stderr.decode(errors='replace').strip()}")
    return r.stdout


def read(path):
    try:
        with open(os.path.join(ROOT, path), "rb") as f:
            return f.read()
    except FileNotFoundError:
        return None


def ids(tree):
    out = set()

    def walk(n):
        out.add(n["i"])
        for key in ("k", "refs"):
            for c in n.get(key, []):
                walk(c)

    walk(tree)
    return out


def dumps(table):
    return json.dumps(table, ensure_ascii=False, indent=1, sort_keys=True) + "\n"


def main():
    if git("rev-parse", "--verify", "HEAD").returncode:
        sys.exit("aliases.py needs a git repository with a commit")
    live, tables = {}, {}
    for src in LISTS:
        path = f"{DATA}/{src}.json"
        old, new = show_head(path), read(path)
        if old is None or new is None:
            sys.exit(f"{path} must exist both in HEAD and in the working tree")
        tree = json.loads(new)
        live[src] = ids(tree)

        table = f"{DATA}/aliases-{src}.json"
        head_table = show_head(table)
        entries = json.loads(head_table)["entries"] if head_table else {}
        removed = ids(json.loads(old)) - live[src]
        for i in sorted(removed):
            entries.setdefault(i, {"gone": tree["meta"]["date"], "now": None})
        work = read(table)
        if work:
            for i, e in json.loads(work)["entries"].items():
                # A null is what this command writes itself, so only a value can have been typed.
                if i in entries and e["now"]:
                    entries[i]["now"] = e["now"]
        for i in sorted(set(entries) & live[src]):
            print(f"{src}: {i} exists again; its entry is deleted")
            del entries[i]
        tables[src] = {"format": 1, "data_sha256": hashlib.sha256(new).hexdigest(), "entries": entries}

    # Point every entry one step, to a live ID or to null.
    def final(ref, seen):
        if ref is None:
            return None
        src, _, i = ref.partition("/")
        if src in LISTS and i in tables[src]["entries"]:
            if ref in seen:
                sys.exit("Alias cycle: " + " -> ".join(seen + [ref]))
            return final(tables[src]["entries"][i]["now"], seen + [ref])
        return ref

    problems, finals = [], {}
    for src in LISTS:
        for i, e in tables[src]["entries"].items():
            ref = finals[src, i] = final(e["now"], [f"{src}/{i}"])
            if ref is None:
                continue
            target, _, tid = ref.partition("/")
            if target not in TARGETS[src]:
                problems.append(f"{src}: {i}: now \"{ref}\" points outside {' and '.join(TARGETS[src])}")
            elif tid not in live[target]:
                problems.append(f"{src}: {i}: now \"{ref}\" names no entry in the {target} data")
    if problems:
        sys.exit("Alias tables not written:\n  " + "\n  ".join(problems))
    for (src, i), ref in finals.items():
        tables[src]["entries"][i]["now"] = ref

    for src, table in tables.items():
        text = dumps(table)
        js = (f"window.__DATA__=window.__DATA__||{{}};window.__DATA__.aliases_{src}="
              f"{json.dumps(table, ensure_ascii=False, separators=(',', ':'), sort_keys=True)};\n")
        for name, body in ((f"aliases-{src}.json", text), (f"aliases-{src}.js", js)):
            path = f"{DATA}/{name}"
            if read(path) != body.encode():
                with open(os.path.join(ROOT, path), "w", encoding="utf-8", newline="\n") as f:
                    f.write(body)
                print(f"wrote {path}")
        for i, e in sorted(table["entries"].items()):
            print(f"{src}: {i} -> {e['now'] or 'removed'} (gone {e['gone']})")


if __name__ == "__main__":
    main()
