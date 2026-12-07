#!/usr/bin/env python3
"""now_iso lives in clock.py.

init.py and patch.py each carried a copy. Until 609b6c0 both ignored a
+HH:MM zone and stamped local time instead. 609b6c0 patched the two
copies separately; they still disagreed on an empty zone.
"""
import datetime
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "skills/live-timeline/scripts"
sys.path.insert(0, str(SCRIPTS))
import clock  # noqa: E402


def copied_clocks(root):
    errors = []
    scripts = root / "skills/live-timeline/scripts"
    for path in sorted(scripts.glob("*.py")):
        if path.name == "clock.py":
            continue
        if re.search(r"^def now_iso\(", path.read_text(), re.M):
            errors.append(
                f"{path.relative_to(root)} defines now_iso. "
                f"UTC offsets live in skills/live-timeline/scripts/clock.py; import now_iso from there."
            )
    return errors


def load_now_iso(source):
    match = re.search(r"^def now_iso\(tz\):.*?(?=^def |\Z)", source, re.M | re.S)
    namespace = {}
    exec("import re\nfrom datetime import datetime, timedelta, timezone\n" + match.group(0), namespace)
    return namespace["now_iso"]


def git_show(commit, path):
    return subprocess.check_output(["git", "show", f"{commit}:{path}"], text=True)


class ClockChecks(unittest.TestCase):
    def test_only_clock_defines_now_iso(self):
        self.assertEqual(copied_clocks(ROOT), [])

    def test_offset_is_applied(self):
        self.assertTrue(clock.now_iso("+10:00").endswith("+10:00"))
        self.assertTrue(clock.now_iso("UTC").endswith("+00:00"))
        self.assertIn("under 24:00", clock.bad_offset("UTC+24:00"))

    def test_253befa_copies_stamped_local_time_for_an_offset(self):
        local = datetime.datetime.now().astimezone().isoformat(timespec="seconds")[-6:]
        for path in ("skills/live-timeline/scripts/init.py", "skills/live-timeline/scripts/patch.py"):
            source = git_show("253befa", path)
            self.assertRegex(source, r"(?m)^def now_iso\(")
            self.assertNotRegex(source, r"UTC\|GMT")
            stamped = load_now_iso(source)("+10:00")
            self.assertEqual(stamped[-6:], local, path)


if __name__ == "__main__":
    unittest.main(verbosity=2)
