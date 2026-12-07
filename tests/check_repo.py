#!/usr/bin/env python3
"""Reject hand-written pack sizes and smoke-test totals.

Those numbers are a second copy of the tree. They were already wrong in
e170649, left stale at 40e8171, and wrong again in 609b6c0 and bb26c02.
"""
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OPTIONAL_LIMIT = 60 * 1024
TIMELINE = "live-timeline"
SIZE_ROW = re.compile(r"^\| ([^|]+?) \|.*\| (\d+) \|\s*$", re.M)
PAGE_CLAIM = re.compile(r"about (\d+) KB")
PASS_CLAIM = re.compile(r"\b((?:[A-Z][a-z]+|\d+)) tests passed\b")


def pack_sizes(root):
    sizes = {}
    for kind in ("skills", "blueprints"):
        base = root / kind
        if not base.is_dir():
            continue
        for pack in base.iterdir():
            if pack.is_dir():
                sizes[pack.name] = sum(f.stat().st_size for f in pack.rglob("*") if f.is_file())
    return sizes


def smoke_test_count(root):
    text = (root / "tests/smoke.py").read_text()
    return len(re.findall(r"^    def test_", text, re.M))


def pack_name(cell):
    return re.sub(r"\s*\(blueprint\)\s*$", "", cell).strip()


def selection_size_errors(text, sizes):
    errors = []
    for row in SIZE_ROW.finditer(text):
        name = pack_name(row.group(1))
        claimed = int(row.group(2))
        actual = sizes.get(name)
        if actual is None:
            errors.append(
                f"docs/selection.md gives {name} a byte size, but there is no skills/{name} "
                f"or blueprints/{name} directory. Delete the size column."
            )
        elif claimed != actual:
            errors.append(
                f"docs/selection.md says {name} is {claimed} bytes but the directory is {actual}. "
                f"Delete the size column; the directory is the size."
            )
        else:
            errors.append(
                f"docs/selection.md repeats {name}'s byte size ({claimed}). "
                f"Delete the size column; the directory is the size."
            )
    return errors


def page_claim_errors(text, page_bytes):
    claim = PAGE_CLAIM.search(text)
    if not claim:
        return []
    return [
        f'docs/selection.md says the timeline page is "about {claim.group(1)} KB" '
        f"but skills/live-timeline/assets/timeline.html is {page_bytes} bytes. "
        f"Delete the figure; it was written for the 73590-byte page in e170649 and left unchanged."
    ]


def pass_count_errors(text, actual):
    claim = PASS_CLAIM.search(text)
    if not claim:
        return []
    return [
        f'docs/verification.md claims "{claim.group(0)}" but tests/smoke.py defines {actual} tests. '
        f"Delete the count; CI runs tests/smoke.py."
    ]


def optional_budget_errors(sizes):
    errors = []
    for name, size in sorted(sizes.items()):
        if name == TIMELINE or size < OPTIONAL_LIMIT:
            continue
        errors.append(
            f"{name} is {size} bytes, over the 60 KB limit for an optional pack in docs/selection.md. "
            f"Shrink the pack, or stop calling it an optional addition."
        )
    return errors


def check_tree(root):
    selection = (root / "docs/selection.md").read_text()
    verification = (root / "docs/verification.md").read_text()
    sizes = pack_sizes(root)
    page = (root / "skills/live-timeline/assets/timeline.html").stat().st_size
    return (
        selection_size_errors(selection, sizes)
        + page_claim_errors(selection, page)
        + pass_count_errors(verification, smoke_test_count(root))
        + optional_budget_errors(sizes)
    )


def git_show(commit, path):
    return subprocess.check_output(["git", "show", f"{commit}:{path}"], text=True)


def git_pack_sizes(commit):
    sizes = {}
    for kind in ("skills", "blueprints"):
        out = subprocess.check_output(["git", "ls-tree", "-r", "-l", commit, kind], text=True)
        for line in out.splitlines():
            meta, path = line.split("\t", 1)
            sizes[path.split("/")[1]] = sizes.get(path.split("/")[1], 0) + int(meta.split()[3])
    return sizes


def git_page_size(commit):
    line = subprocess.check_output(
        ["git", "ls-tree", "-l", commit, "skills/live-timeline/assets/timeline.html"], text=True
    )
    return int(line.split()[3])


def git_test_count(commit):
    return len(re.findall(r"^    def test_", git_show(commit, "tests/smoke.py"), re.M))


class RepoChecks(unittest.TestCase):
    def test_current_tree_has_no_hand_written_totals(self):
        self.assertEqual(check_tree(ROOT), [])

    def test_e170649_shipped_wrong_pack_sizes(self):
        errors = "\n".join(selection_size_errors(git_show("e170649", "docs/selection.md"), git_pack_sizes("e170649")))
        self.assertIn("live-timeline is 127169 bytes but the directory is 127180", errors)
        self.assertIn("deep-yt-analysis is 21238 bytes but the directory is 21190", errors)
        self.assertIn("demo-video is 37749 bytes but the directory is 37760", errors)

    def test_609b6c0_rewrote_the_timeline_size_and_it_was_still_wrong(self):
        errors = "\n".join(selection_size_errors(git_show("609b6c0", "docs/selection.md"), git_pack_sizes("609b6c0")))
        self.assertIn("live-timeline is 231751 bytes but the directory is 236026", errors)

    def test_bb26c02_left_that_size_after_the_page_grew(self):
        errors = "\n".join(selection_size_errors(git_show("bb26c02", "docs/selection.md"), git_pack_sizes("bb26c02")))
        self.assertIn("live-timeline is 231751 bytes but the directory is 317600", errors)

    def test_page_figure_survived_the_page_growing(self):
        for commit, size in (("40e8171", 78909), ("bb26c02", 182233)):
            errors = "\n".join(page_claim_errors(git_show(commit, "docs/selection.md"), git_page_size(commit)))
            self.assertIn(f"is {size} bytes", errors, commit)
            self.assertIn("about 73 KB", errors, commit)

    def test_40e8171_still_said_eight_tests_after_a_ninth_landed(self):
        errors = "\n".join(pass_count_errors(git_show("40e8171", "docs/verification.md"), git_test_count("40e8171")))
        self.assertIn('claims "Eight tests passed" but tests/smoke.py defines 9 tests', errors)

    def test_609b6c0_still_said_nine_tests_after_the_suite_grew(self):
        errors = "\n".join(pass_count_errors(git_show("609b6c0", "docs/verification.md"), git_test_count("609b6c0")))
        self.assertIn('claims "Nine tests passed" but tests/smoke.py defines 58 tests', errors)

    def test_an_accurate_size_is_still_a_second_copy(self):
        text = "| Included | Why | Size in bytes |\n| --- | --- | ---: |\n| design-hill-climb | Bounded iteration. | 5758 |\n"
        errors = selection_size_errors(text, {"design-hill-climb": 5758})
        self.assertEqual(len(errors), 1)
        self.assertIn("Delete the size column", errors[0])

    def test_optional_budget_names_the_pack_to_shrink(self):
        errors = optional_budget_errors({"deep-yt-analysis": OPTIONAL_LIMIT, TIMELINE: OPTIONAL_LIMIT + 1})
        self.assertEqual(len(errors), 1)
        self.assertIn("deep-yt-analysis is 61440 bytes", errors[0])
        self.assertIn("Shrink the pack", errors[0])


if __name__ == "__main__":
    unittest.main(verbosity=2)
