#!/usr/bin/env python3
"""Exercise the private briefing export in temporary work folders."""
import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1] / "skills/live-timeline/scripts"
sys.path.insert(0, str(SCRIPTS))
import briefing

START = "2026-01-01T08:00:00+10:00"
UPDATE = "2026-01-01T09:00:00+10:00"
PRIVATE = "hidden-canary"


def event(eid, kind, **extra):
    return {"id": eid, "time": START, "importance": 2, "kind": kind, "title": PRIVATE,
            "summary": PRIVATE, "lane": "work", **extra}


class Briefing(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.feed = self.root / "events.json"
        self.out = self.root / "summary.json"
        self.data = {"schema": 2, "updated": UPDATE, "run": {"title": PRIVATE, "start": START},
                     "lanes": [{"id": "work", "name": PRIVATE}, {"id": "owner", "human": True}],
                     "events": []}

    def write(self):
        self.feed.write_text(json.dumps(self.data), encoding="utf-8")

    def invoke(self, *args, feed=None, output=None):
        return subprocess.run([sys.executable, "-B", SCRIPTS / "briefing.py", feed or self.feed,
                               output or self.out, *args], capture_output=True, text=True, timeout=10)

    def result(self, *events):
        self.data["events"] = events
        self.write()
        return briefing.briefing(self.feed, ["work=tools"])["items"]

    def test_projected_shape_and_privacy(self):
        self.data["run"]["t3"] = {"env": PRIVATE, "thread": PRIVATE}
        self.data["events"] = [
            event(PRIVATE, "breakthrough", importance=3, model=PRIVATE, thread=PRIVATE, why=PRIVATE,
                  detail=PRIVATE, images=[{"path": PRIVATE, "caption": PRIVATE}],
                  links=[{"path": "https://example.invalid/" + PRIVATE}],
                  numbers=[{"label": PRIVATE, "value": PRIVATE}]),
            event("e002", "nudge", lane="owner", time="2025-12-31T22:01:00+00:00"),
        ]
        self.write()
        original = self.feed.read_bytes()
        run = self.invoke("--topic", "work=research")
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(self.feed.read_bytes(), original)
        contents = self.out.read_text(encoding="ascii")
        self.assertNotIn(PRIVATE, contents + run.stdout + run.stderr)
        self.assertNotIn(str(self.root), contents + run.stdout + run.stderr)
        data = json.loads(contents)
        self.assertEqual(set(data), {"v", "asOf", "items"})
        self.assertEqual((data["v"], data["asOf"]), (1, "2025-12-31T23:00:00Z"))
        for item in data["items"]:
            self.assertEqual(set(item), {"id", "kind", "at", "topic"})
            self.assertRegex(item["id"], r"^[0-9a-f]{12}$")
        self.assertEqual([(i["kind"], i["topic"], i["at"]) for i in data["items"]],
                         [("decision", "other", "2025-12-31T22:01:00Z"),
                          ("success", "research", "2025-12-31T22:00:00Z")])
        if os.name == "posix":
            self.assertEqual(stat.S_IMODE(self.out.stat().st_mode), 0o600)

    def test_real_scaffold(self):
        work = self.root / "work"
        subprocess.run([sys.executable, "-B", SCRIPTS / "init.py", work, "--no-t3",
                        "--title", PRIVATE, "--lanes", "work:Lane"], check=True, capture_output=True)
        live = work / "live"
        self.assertEqual(briefing.briefing(live / "events.json", [])["items"], [])
        subprocess.run([sys.executable, "-B", live / "patch.py"],
                       input=json.dumps({"events": [{"kind": "success", "lane": "work", "importance": 2,
                                                    "title": PRIVATE, "summary": PRIVATE}]}),
                       check=True, capture_output=True, text=True)
        (live / "keeper/draft.json").write_text("unverified")
        (live / "keeper/config.json").write_text("unreadable")
        rows = briefing.briefing(live / "events.json", [])["items"]
        self.assertEqual([r["kind"] for r in rows], ["success"])

    def test_only_visible_open_needs(self):
        rows = self.result(event("a", "blocked", state="open", ask=PRIVATE),
                           event("b", "blocked", ask=PRIVATE, state="cleared"),
                           event("c", "blocked", ask=PRIVATE),
                           event("d", "blocked", supersedes="a"),
                           event("e", "fail"), event("f", "review"), event("g", "sealed"),
                           event("h", "success", importance=1), event("i", "spend"))
        self.assertEqual([r["kind"] for r in rows], ["issue", "ask"])

    def test_replacement_chain_and_completion(self):
        rows = self.result(event("s", "start", state="done", end=UPDATE),
                           event("r", "success", causedBy=["s"]),
                           event("a", "decision"), event("b", "blocked", supersedes="a"),
                           event("c", "update", supersedes="b"),
                           event("d", "start", state="failed", end=UPDATE),
                           event("e", "start", state="done"),
                           event("f", "start", state="done", end=UPDATE))
        self.assertEqual([r["kind"] for r in rows], ["finish", "success"])
        self.assertEqual(rows[0]["at"], "2025-12-31T23:00:00Z")

    def test_hidden_sources_and_inherited_chapters(self):
        self.data["lanes"].append({"id": "internal", "hidden": True})
        self.data["chapters"] = [{"id": "public", "start": START},
                                 {"id": "earlier", "start": UPDATE},
                                 {"id": "hidden", "start": UPDATE, "visible": False}]
        rows = self.result(event("a", "decision", lane="internal"),
                           event("b", "blocked", ask=PRIVATE, chapter="hidden"),
                           event("c", "success", time=UPDATE),
                           event("d", "decision", visibility="private"),
                           event("e", "success", time=UPDATE, chapter="public"))
        self.assertEqual([r["kind"] for r in rows], ["success"])
        self.data["chapters"][0]["sealed"] = True
        self.assertEqual(self.result(event("a", "blocked", ask=PRIVATE)), [])
        for source in (self.data, self.data["run"]):
            source["private"] = True
            self.write()
            self.assertNotEqual(self.invoke().returncode, 0)
            self.assertFalse(self.out.exists())
            del source["private"]

    def test_hidden_outcomes_and_corrections(self):
        rows = self.result(event("start", "start", state="done", end=UPDATE),
                           event("hidden", "success", private=True, causedBy=["start"]),
                           event("old", "decision"), event("new", "decision", supersedes="old", hidden=True))
        self.assertEqual([r["kind"] for r in rows], ["finish"])

    def test_identity_and_limit(self):
        events = [event(f"e{i}", "decision") for i in range(40)]
        items = self.result(*events)
        self.assertEqual(len(items), 24)
        self.assertEqual(len({r["id"] for r in items}), 24)
        events[-1]["summary"] = "Revised"
        self.assertEqual(items, self.result(*events[-24:]))
        self.assertEqual(items[0], self.result(events[-1])[0])
        self.data["run"]["title"] = "Different run"
        self.assertNotEqual(items[0]["id"], self.result(events[-1])[0]["id"])

    def test_invalid_inputs_do_not_publish(self):
        for change in ({"events": [event("x", "success", draft=True)]}, {"draft": True},
                       {"events": [event("x", "success"), event("y", "success", draft=False)]},
                       {"schema": 1}, {"events": [event("x", "decision", importance=True)]},
                       {"events": [event("x", "success"), event("x", "decision")]},
                       {"events": [event("x", "blocked", state="done")]},
                       {"events": [event("x", "success", time="2026-01-02T09:00:00+10:00")]},
                       {"updated": "2026-01-01T09:00:00"}, {"updated": PRIVATE}):
            with self.subTest(keys=list(change)):
                self.feed.write_text(json.dumps({**self.data, **change}), encoding="utf-8")
                run = self.invoke()
                self.assertNotEqual(run.returncode, 0)
                self.assertNotIn(PRIVATE, run.stderr + run.stdout)
                self.assertFalse(self.out.exists())
        self.write()
        for bad in (["--topic", "unknown=tools"], ["--topic", "work=" + PRIVATE],
                    ["--topic", "work=games", "--topic", "work=film"]):
            run = self.invoke(*bad)
            self.assertNotEqual(run.returncode, 0)
            self.assertNotIn(PRIVATE, run.stderr + run.stdout)
        draft = self.root / "events.next.json"
        self.feed.rename(draft)
        self.assertNotEqual(self.invoke(feed=draft).returncode, 0)
        self.assertFalse(self.out.exists())

    def test_refuses_overwrites_and_cleans_failed_writes(self):
        self.write()
        self.out.write_bytes(b"keep")
        self.assertNotEqual(self.invoke().returncode, 0)
        self.assertEqual(self.out.read_bytes(), b"keep")
        other = self.root / "other.json"
        with patch.object(briefing.os, "link", side_effect=OSError("no hard links")):
            with self.assertRaises(OSError):
                briefing.publish(other, {})
        self.assertEqual(set(self.root.iterdir()), {self.feed, self.out})


if __name__ == "__main__":
    unittest.main()
