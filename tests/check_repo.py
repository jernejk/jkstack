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
DOCS = ("docs/selection.md", "docs/verification.md")
NUMBER_WORDS = (
    "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|"
    "sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred"
)
PAGE_CLAIM = re.compile(r"(?i)\b(?:about\s+)?\d[\d,]*\s*KB\b")
PASS_CLAIM = re.compile(rf"(?i)\b(?:{NUMBER_WORDS}|\d+)\s+tests passed\b")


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


def markdown_tables(text):
    tables, current = [], []
    for line in text.splitlines():
        if line.strip().startswith("|"):
            current.append([cell.strip() for cell in line.strip().strip("|").split("|")])
        elif current:
            tables.append(current)
            current = []
    if current:
        tables.append(current)
    return tables


def separator_row(cells):
    return bool(cells) and all(re.fullmatch(r":?-{1,}:?", cell) for cell in cells)


def parse_int(cell):
    token = cell.replace(",", "").strip()
    return int(token) if re.fullmatch(r"\d+", token) else None


def selection_size_errors(text, sizes, source):
    errors = []
    for table in markdown_tables(text):
        header = next((cells for cells in table if not separator_row(cells)), None)
        if header is None:
            continue
        size_at = next((i for i, cell in enumerate(header) if re.search(r"(?i)\bsize\b", cell) and re.search(r"(?i)byte", cell)), None)
        if size_at is None:
            continue
        name_at = next((i for i, cell in enumerate(header) if re.fullmatch(r"(?i)included", cell)), 0)
        if name_at == size_at:
            name_at = next(i for i in range(len(header)) if i != size_at)
        for cells in table:
            if cells is header or separator_row(cells) or size_at >= len(cells) or name_at >= len(cells):
                continue
            claimed = parse_int(cells[size_at])
            if claimed is None:
                continue
            name = pack_name(cells[name_at])
            actual = sizes.get(name)
            if actual is None:
                errors.append(
                    f"{source} gives {name} a byte size, but there is no skills/{name} "
                    f"or blueprints/{name} directory. Delete the size column."
                )
            elif claimed != actual:
                errors.append(
                    f"{source} says {name} is {claimed} bytes but the directory is {actual}. "
                    f"Delete the size column; the directory is the size."
                )
            else:
                errors.append(
                    f"{source} repeats {name}'s byte size ({claimed}). "
                    f"Delete the size column; the directory is the size."
                )
    return errors


def optional_pack_limit(text, claim):
    digits = re.search(r"\d[\d,]*", claim.group(0)).group(0).replace(",", "")
    if digits != "60":
        return False
    window = text[max(0, claim.start() - 80):claim.end() + 20]
    return re.search(r"(?i)optional", window) is not None


def page_claim_errors(text, page_bytes, source):
    errors = []
    for claim in PAGE_CLAIM.finditer(text):
        if optional_pack_limit(text, claim):
            continue
        errors.append(
            f'{source} says the timeline page is "{claim.group(0)}" '
            f"but skills/live-timeline/assets/timeline.html is {page_bytes} bytes. "
            f"Delete the figure; it was written for the 73590-byte page in e170649 and left unchanged."
        )
    return errors


def pass_count_errors(text, actual, source):
    return [
        f'{source} claims "{claim.group(0)}" but tests/smoke.py defines {actual} tests. '
        f"Delete the count; CI runs tests/smoke.py."
        for claim in PASS_CLAIM.finditer(text)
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
    sizes = pack_sizes(root)
    page = (root / "skills/live-timeline/assets/timeline.html").stat().st_size
    count = smoke_test_count(root)
    errors = []
    for source in DOCS:
        text = (root / source).read_text()
        errors += selection_size_errors(text, sizes, source)
        errors += page_claim_errors(text, page, source)
        errors += pass_count_errors(text, count, source)
    return errors + optional_budget_errors(sizes)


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
        errors = "\n".join(selection_size_errors(git_show("e170649", "docs/selection.md"), git_pack_sizes("e170649"), "docs/selection.md"))
        self.assertIn("live-timeline is 127169 bytes but the directory is 127180", errors)
        self.assertIn("deep-yt-analysis is 21238 bytes but the directory is 21190", errors)
        self.assertIn("demo-video is 37749 bytes but the directory is 37760", errors)

    def test_609b6c0_rewrote_the_timeline_size_and_it_was_still_wrong(self):
        errors = "\n".join(selection_size_errors(git_show("609b6c0", "docs/selection.md"), git_pack_sizes("609b6c0"), "docs/selection.md"))
        self.assertIn("live-timeline is 231751 bytes but the directory is 236026", errors)

    def test_bb26c02_left_that_size_after_the_page_grew(self):
        errors = "\n".join(selection_size_errors(git_show("bb26c02", "docs/selection.md"), git_pack_sizes("bb26c02"), "docs/selection.md"))
        self.assertIn("live-timeline is 231751 bytes but the directory is 317600", errors)

    def test_page_figure_survived_the_page_growing(self):
        for commit, size in (("40e8171", 78909), ("bb26c02", 182233)):
            errors = "\n".join(page_claim_errors(git_show(commit, "docs/selection.md"), git_page_size(commit), "docs/selection.md"))
            self.assertIn(f"is {size} bytes", errors, commit)
            self.assertIn("about 73 KB", errors, commit)
            self.assertNotIn("60 KB", errors, commit)

    def test_40e8171_still_said_eight_tests_after_a_ninth_landed(self):
        errors = "\n".join(pass_count_errors(git_show("40e8171", "docs/verification.md"), git_test_count("40e8171"), "docs/verification.md"))
        self.assertIn('docs/verification.md claims "Eight tests passed" but tests/smoke.py defines 9 tests', errors)

    def test_609b6c0_still_said_nine_tests_after_the_suite_grew(self):
        errors = "\n".join(pass_count_errors(git_show("609b6c0", "docs/verification.md"), git_test_count("609b6c0"), "docs/verification.md"))
        self.assertIn('docs/verification.md claims "Nine tests passed" but tests/smoke.py defines 58 tests', errors)

    def test_an_accurate_size_is_still_a_second_copy(self):
        text = "| Included | Why | Size in bytes |\n| --- | --- | ---: |\n| design-hill-climb | Bounded iteration. | 5758 |\n"
        errors = selection_size_errors(text, {"design-hill-climb": 5758}, "docs/selection.md")
        self.assertEqual(len(errors), 1)
        self.assertIn("Delete the size column", errors[0])

    def test_a_comma_or_leading_size_column_is_still_a_size(self):
        comma = "| Included | Why | Size in bytes |\n| --- | --- | ---: |\n| deep-yt-analysis | Verdict. | 21,238 |\n"
        errors = selection_size_errors(comma, {"deep-yt-analysis": 21190}, "docs/selection.md")
        self.assertIn("deep-yt-analysis is 21238 bytes but the directory is 21190", "\n".join(errors))
        leading = "| Size in bytes | Included | Why |\n| ---: | --- | --- |\n| 5,758 | design-hill-climb | Bounded. |\n"
        errors = selection_size_errors(leading, {"design-hill-climb": 5758}, "docs/verification.md")
        self.assertEqual(len(errors), 1)
        self.assertIn("docs/verification.md repeats design-hill-climb's byte size (5758)", errors[0])

    def test_a_page_figure_does_not_need_the_word_about(self):
        errors = page_claim_errors("The timeline page is 73 KB. Optional additions are below 60 KB.", 182233, "docs/verification.md")
        self.assertEqual(len(errors), 1)
        self.assertIn('docs/verification.md says the timeline page is "73 KB"', errors[0])
        self.assertIn("182233 bytes", errors[0])

    def test_a_test_total_is_a_number_word_in_either_doc(self):
        self.assertEqual(pass_count_errors("All tests passed.", 60, "docs/verification.md"), [])
        errors = pass_count_errors("All nine tests passed.", 60, "docs/selection.md")
        self.assertEqual(len(errors), 1)
        self.assertIn('docs/selection.md claims "nine tests passed" but tests/smoke.py defines 60 tests', errors[0])

    def test_optional_budget_names_the_pack_to_shrink(self):
        errors = optional_budget_errors({"deep-yt-analysis": OPTIONAL_LIMIT, TIMELINE: OPTIONAL_LIMIT + 1})
        self.assertEqual(len(errors), 1)
        self.assertIn("deep-yt-analysis is 61440 bytes", errors[0])
        self.assertIn("Shrink the pack", errors[0])


if __name__ == "__main__":
    unittest.main(verbosity=2)
