#!/usr/bin/env python3
"""Offline film checks. Pass --media to exercise local Chromium, FFmpeg and ffprobe too."""
import json
import math
import os
import struct
import subprocess
import sys
import tempfile
import unittest
import wave
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "skills/live-timeline"
FILM = SKILL / "film/film.py"
MEDIA = "--media" in sys.argv
if MEDIA:
    sys.argv.remove("--media")


def png(label=b"ImageMetadataMarker", extra=None):
    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 4, 4, 8, 2, 0, 0, 0))
            + chunk(b"tEXt", b"Caption\x00" + label)
            + (chunk(*extra) if extra else b"")
            + chunk(b"IDAT", zlib.compress((b"\0" + b"\x15\xa2\xf4" * 4) * 4)) + chunk(b"IEND", b""))


class Film(unittest.TestCase):
    def setUp(self):
        sandbox = tempfile.TemporaryDirectory(prefix="timeline-film-")
        self.addCleanup(sandbox.cleanup)
        self.base = Path(sandbox.name).resolve()
        self.run_dir = self.base / "run"
        self.live = self.run_dir / "live"
        self.feed = self.live / "events.json"
        self.env = dict(os.environ, PYTHONUTF8="1", PYTHONDONTWRITEBYTECODE="1")
        self.call(SKILL / "scripts/init.py", self.run_dir, "--empty", "--no-t3", "--tz", "UTC")
        self.call(self.live / "patch.py", stdin=(FILM.parent / "examples/sky.json").read_bytes())
        self.source = json.loads(self.feed.read_bytes())
        self.cut = self.base / "cut"
        self.out = self.base / "output"

    def call(self, *args, ok=True, stdin=b"", env=None, rejection=None):
        p = subprocess.run([sys.executable, "-B", *map(str, args)], env=env or self.env, cwd=self.base,
                           input=stdin, capture_output=True, timeout=600)
        if ok:
            self.assertEqual(p.returncode, 0, p.stderr.decode())
        else:
            self.assertNotEqual(p.returncode, 0)
            self.assertNotIn(b"Marker", p.stderr + p.stdout)
            self.assertNotIn(b"Traceback", p.stderr)
            if rejection:
                self.assertIn(rejection, p.stderr.decode())
        return p.stdout.decode("utf-8")

    def save(self):
        self.feed.write_text(json.dumps(self.source, ensure_ascii=False), encoding="utf-8")

    def plan(self, *opts, cut=None, env=None):
        folder = cut or self.cut
        result = self.call(FILM, "plan", self.run_dir, folder, *opts, env=env)
        self.token = result.split("--approve ")[-1].strip()
        return json.loads((folder / "edit.json").read_bytes())

    def refuse(self, *opts):
        self.call(FILM, "plan", self.run_dir, self.cut, *opts, ok=False)
        self.assertFalse(self.cut.exists())

    def render(self, *opts, ok=False, command="render"):
        self.call(FILM, command, self.run_dir, self.cut, self.out, "--approve", self.token, *opts, ok=ok)
        self.assertEqual(self.out.exists(), ok)

    def test_no_media_dependency_or_side_effect(self):
        pristine = self.feed.read_bytes()
        self.assertFalse((self.live / "film.py").exists())
        self.assertFalse((self.live / "film").exists())
        offline = dict(self.env, PATH="", NODE_PATH="")
        self.call(SKILL / "scripts/init.py", self.run_dir, "--no-t3", "--upgrade", env=offline)
        self.call(self.live / "export.py", self.run_dir / "story.html", env=offline)
        self.assertNotIn("render.cjs", (self.run_dir / "story.html").read_text(encoding="utf-8"))
        self.plan(env=offline)
        self.assertEqual(self.feed.read_bytes(), pristine)
        self.assertEqual({f.name for f in self.cut.iterdir()}, {"edit.json", "review.txt", "captions.vtt"})

    def test_default_minimization_and_no_run_code(self):
        self.source["run"].update(title="TitleMarker", owner="OwnerMarker", digest=["DigestMarker"])
        self.source["chapters"][0].update(title="ChapterMarker", outcome="OutcomeMarker")
        self.source["lanes"][1].update(name="LaneMarker", model="ModelMarker", thread="ThreadMarker")
        self.source["events"][0].update(summary="SummaryMarker", detail="DetailMarker", why="WhyMarker",
                                        images=[{"path": "absent.png", "caption": "ImageMarker"}],
                                        numbers=[{"label": "NumberMarker", "value": 1}])
        self.source["metrics"][0]["note"] = "MetricMarker"
        self.source["headline"]["spend"] = {"note": "SpendMarker"}
        self.save()
        (self.live / "validate.py").write_text("raise RuntimeError('CodeMarker')")
        result = self.plan()
        self.assertFalse(result["recipe"]["score"])
        self.assertIsNone(result["narration"])
        for doc in self.cut.iterdir():
            self.assertNotIn(b"Marker", doc.read_bytes())
            self.assertNotIn(str(self.base).encode(), doc.read_bytes())

    def test_hidden_replaced_sealed_spend_do_not_survive_indirectly(self):
        events = self.source["events"]
        for i, props in enumerate(({"hidden": True}, {"kind": "sealed"}, {"kind": "spend"}, {"visible": False}, {})):
            e = events[i]
            e.pop("state", None)
            e.pop("end", None)
            e.update(props, title="HiddenMarker", summary="HiddenMarker")
        events[5].update(supersedes=events[4]["id"], causedBy=[e["id"] for e in events[:5]])
        self.source["metrics"][0]["value"] = 876543
        self.save()
        result = self.plan("--measure", "Tiles in the panorama", "--chapters", "--summaries")
        self.assertEqual(result["recipe"]["picks"], [5, 6])
        self.assertEqual(result["shots"][1]["from"], [])
        self.assertEqual(result["shots"][2]["reason"], "Single reading")
        for doc in self.cut.iterdir():
            self.assertNotIn(b"Marker", doc.read_bytes())
            self.assertNotIn(b"876543", doc.read_bytes())
        self.call(FILM, "plan", self.run_dir, self.base / "bad", "--event", events[0]["id"], ok=False)

    def test_drafts_and_inherited_private_chapters_are_omitted(self):
        self.source["chapters"][0]["visibility"] = "private"
        self.source["events"][0].pop("chapter")
        self.source["events"][1].pop("chapter")
        self.source["events"][2].update(draft=True, title="DraftMarker")
        self.source["metrics"][0]["value"] = 876543
        self.save()
        result = self.plan("--measure", "Tiles in the panorama", "--chapters")
        self.assertEqual(result["recipe"]["picks"], [3, 4, 5, 6])
        for doc in self.cut.iterdir():
            self.assertNotIn(b"DraftMarker", doc.read_bytes())
            self.assertNotIn(b"876543", doc.read_bytes())

    def test_words_as_somebody_typed_them_stay_out(self):
        self.source["events"][0].update(title="TypedMarker", summary="SummaryMarker", why="WhyMarker", raw=["title", "summary", "why"])
        self.source["events"][1].update(title="A helper finished", summary="ReportMarker", raw=["summary"])
        self.save()
        self.plan("--summaries", "--chapters", "--event", self.source["events"][0]["id"], "--event", self.source["events"][1]["id"])
        for doc in self.cut.iterdir():
            self.assertNotIn(b"Marker", doc.read_bytes())
        review = (self.cut / "review.txt").read_text(encoding="utf-8")
        self.assertIn("A message from", review)
        self.assertIn("A helper finished", review)

    def test_a_record_that_does_not_say_which_words_were_copied_is_refused(self):
        state = self.live / "keeper/record.json"
        for text in (json.dumps({"n": 3, "lanes": {}}), "{}", "[]", '{"v": 2, "n":'):
            state.write_text(text)
            self.call(FILM, "plan", self.run_dir, self.cut, ok=False, rejection="damaged or from an earlier version")
            self.assertFalse(self.cut.exists())
        state.write_text(json.dumps({"v": 2, "n": 3, "lanes": {}}))
        self.plan()

    def test_reviewed_sources_must_still_be_visible(self):
        image = {"path": "tile.png"}
        event = self.source["events"][0]
        event["images"] = [image]
        (self.run_dir / "tile.png").write_bytes(png())
        args = ["--image", "e001=tile.png"]
        image["visibility"] = "private"
        self.save()
        self.refuse(*args)
        del image["visibility"]
        self.save()
        self.plan("--event", "e001", *args)
        for row, key, value, reason in [
                (image, "visibility", "private", "Approved file must match"),
                (image, "draft", True, "Approved file must match"),
                (event, "draft", True, "The selection changed"),
                (self.source["chapters"][0], "hidden", True, "The selection changed")]:
            row[key] = value
            self.save()
            for command in ("proof", "render"):
                self.call(FILM, command, self.run_dir, self.cut, self.out, "--approve", self.token,
                          *args, ok=False, rejection=reason, env=dict(self.env, PATH="", NODE_PATH=""))
                self.assertFalse(self.out.exists())
            del row[key]

    def test_malformed_pngs_stop_without_tracebacks(self):
        self.source["events"][0]["images"] = [{"path": "tile.png"}]
        self.save()
        data = png()
        for payload in (data[:16], data[:24], data[:33], data[:-1], data[:29] + b"oops" + data[33:]):
            (self.run_dir / "tile.png").write_bytes(payload)
            self.refuse("--image", "e001=tile.png")

    def test_review_is_replayable_chronological_and_bounded(self):
        self.source["events"].reverse()
        self.source["events"][-1]["causedBy"] = ["e007"]
        self.save()
        first = self.plan("--limit", "4", "--summaries", "--portrait", "--chapters")
        other = self.base / "second"
        second = self.plan("--limit", "4", "--summaries", "--portrait", "--chapters", cut=other)
        self.assertEqual(first, second)
        self.assertEqual(first["size"], [1080, 1920])
        self.assertEqual(len(first["shots"]), 5)
        self.assertEqual(first["shots"][1]["from"], [])
        self.assertEqual(first["shots"][-1]["title"], "One night so far")
        for doc in self.cut.iterdir():
            self.assertEqual(doc.read_bytes(), (other / doc.name).read_bytes())
        self.call(FILM, "plan", self.run_dir, self.cut, ok=False)

    def test_measurement_cannot_overwrite_the_ending(self):
        name = "Tiles in the panorama"
        cut = self.plan("--event", "e007", "--measure", name, "--chapters")
        _, chart, last = cut["shots"]
        self.assertEqual(chart["art"], "measure")
        self.assertEqual(chart["chapter"], "The replay")
        self.assertEqual(last["title"], "One night so far")
        # A single earlier point closes in its own chapter, even without a selected source event.
        self.source["metrics"].pop()
        self.save()
        cut = self.plan("--event", "e003", "--event", "e004", "--measure", name, "--chapters",
                        cut=self.base / "earlier")
        _, chart, review, result = cut["shots"]
        self.assertEqual((chart["chapter"], review["chapter"]), ("The gap", "The seam"))
        self.assertEqual(result["from"], [2])

    def test_start_and_blocker_state_in_captions(self):
        self.source["events"][1].update(kind="blocked", state="open")
        self.save()
        self.plan("--event", "e001", "--event", "e002")
        subtitles = (self.cut / "captions.vtt").read_text(encoding="utf8")
        for i in (0, 1):
            event = self.source["events"][i]
            self.assertIn(event["title"] + " · " + event["state"], subtitles)

    def test_static_png_can_mention_animation(self):
        self.source["events"][0]["images"] = [{"path": "tile.png"}]
        self.save()
        file = self.run_dir / "tile.png"
        args = ["--image", "e001=tile.png"]
        file.write_bytes(png(b"acTL"))
        self.plan(*args, cut=self.base / "static")
        file.write_bytes(png(extra=(b"acTL", struct.pack(">II", 1, 0))))
        self.refuse(*args)
        malformed = bytearray(png())
        malformed[33:37] = struct.pack(">I", 4294967295)
        file.write_bytes(malformed)
        self.refuse(*args)

    def test_measurement_arithmetic(self):
        m = self.source["metrics"]
        for i, (a, b, unit, base, delta) in enumerate([
            (9, 12, "", 12, "+25 pp"), (1, 2, "", 3, "+33.333 pp"),
            (15.1, 14.9, "%", None, "−0.2 pp"), (0, 0, "", None, "No change"),
            (42, 9, "ms", None, "−33 ms"), (0, .0001, "", None, "Up <0.001"),
        ]):
            for point, value in zip(m, (a, b)):
                point.pop("of", None)
                point.update(value=value, unit=unit)
                if base:
                    point["of"] = base
            self.source["metrics"] = list(reversed(m))
            self.save()
            result = self.plan("--measure", "Tiles in the panorama", cut=self.base / str(i))
            graph = next(s for s in result["shots"] if s["art"] == "measure")
            self.assertEqual(graph["delta"], delta)
            self.assertEqual(graph["sources"], [1, 0])
            self.assertEqual(graph["endpoints"], [1, 5])

    def test_mixed_middle_point_suppresses_delta(self):
        a, b = self.source["metrics"]
        for i, variant in enumerate(({"of": 100}, {"unit": "%"}, {"note": "Warm run"},
                                     {"better": "lower"}, {"time": b["time"]})):
            middle = {**a, "event": "e004", "time": self.source["events"][3]["time"], **variant}
            self.source["metrics"] = [a, middle, b]
            self.save()
            result = self.plan("--measure", a["name"], cut=self.base / str(i))
            shot = next(s for s in result["shots"] if s["art"] == "measure")
            self.assertIsNone(shot["delta"])
            self.assertTrue(shot["reason"])

    def test_bad_readings_and_unlinked_requirements(self):
        a, b = self.source["metrics"]
        for variant in ({"of": 0}, {"of": -1}, {"value": True}, {"value": math.inf}, {"value": "9"}):
            self.source["metrics"] = [{**a, **variant}, b]
            self.save()
            self.refuse("--measure", a["name"])
        self.source["metrics"] = [a, b]
        a.pop("event")
        b.pop("event")
        self.save()
        self.refuse("--measure", a["name"])
        self.plan("--measure", a["name"], "--unlinked")

    def test_deny_and_sensitive_text_fail_closed(self):
        config = self.live / "keeper/config.json"
        original = config.read_bytes()
        for deny in ({"phrases": ["telescope"]}, {"wordsFile": "absent"}, {"wordsFromDirs": ["absent"]}):
            config.write_text(json.dumps({"deny": deny}))
            self.refuse()
        config.write_text(json.dumps({"deny": {"phrases": ["forbiddenmarker"]}}))
        self.refuse("--title", "ForbiddenMarker")
        config.write_bytes(original)
        for text in ("Cost Marker", "Marker C:/example", "Marker $2", "Marker /tmp/x", "Marker subscription"):
            self.refuse("--title", text)
        self.source["events"][0]["time"] = "not a date"
        self.save()
        self.refuse()

    def test_rejects_unreviewed_paths_and_unsafe_output(self):
        for name in ("../Marker.png", "/Marker.png", "live/%2e%2e/Marker.png", "private/Marker.png",
                     "live/keeper/Marker.png", r"\\host\share\Marker.png", "file:Marker.png",
                     "x.png:Marker.png", "CON.png", "https://example.invalid/Marker.png"):
            self.source["events"][0]["images"] = [{"path": name}]
            self.save()
            self.refuse("--image", "e001=" + name)
        self.source["events"][0]["images"] = [{"path": "one.png"}]
        self.save()
        self.refuse("--image", "e001=two.png")
        self.call(FILM, "plan", self.run_dir, self.run_dir / "review", ok=False)
        self.call(FILM, "plan", self.run_dir, self.base / "run/../other", ok=False)
        self.assertFalse((self.base / "other").exists())
        (self.run_dir / "one.png").write_bytes(b"not a PNG")
        self.refuse("--image", "e001=one.png")

    def test_links_and_hardlinks_are_refused(self):
        self.source["events"][0]["images"] = [{"path": "image.png"}]
        self.save()
        outside = self.base / "outside.png"
        outside.write_bytes(png())
        link = self.run_dir / "image.png"
        os.link(outside, link)
        self.refuse("--image", "e001=image.png")
        link.unlink()
        link.symlink_to(outside)
        self.refuse("--image", "e001=image.png")
        alias = self.base / "alias"
        alias.symlink_to(self.run_dir, target_is_directory=True)
        self.call(FILM, "plan", alias, self.cut, ok=False)
        self.call(FILM, "plan", self.run_dir, alias / "review", ok=False)

    def test_approval_pins_content_media_and_review(self):
        self.source["events"][0]["images"] = [{"path": "tile.png", "full": "missing.png"}]
        self.save()
        image = self.run_dir / "tile.png"
        image.write_bytes(png())
        flag = ["--image", "e001=tile.png"]
        self.plan(*flag)
        for doc in self.cut.iterdir():
            self.assertNotIn(b"tile.png", doc.read_bytes())
            self.assertNotIn(b"MetadataMarker", doc.read_bytes())
        self.render()
        image.write_bytes(png() + b"changed")
        self.render(*flag)
        image.write_bytes(png())
        self.source["events"][0]["title"] = "New title"
        self.save()
        self.render(*flag)
        (self.cut / "review.txt").write_text("edited")
        self.render(*flag)
        self.token = "yes"
        self.render(*flag)

    def voice(self):
        voice = self.base / "voice.wav"
        with wave.open(str(voice), "wb") as f:
            f.setparams((1, 2, 16000, 0, "NONE", ""))
            f.writeframes(b"".join(struct.pack("<h", round(7200*math.sin(i*.119))) for i in range(32000)))
        return voice

    def test_voice_format_hash_and_duration(self):
        voice = self.voice()
        self.refuse("--narration", self.feed)
        long_voice = self.base / "too-long.wav"
        with wave.open(str(long_voice), "wb") as f:
            f.setparams((1, 2, 8000, 0, "NONE", ""))
            f.writeframes(bytes(8000 * 2 * 17))
        self.refuse("--event", "e001", "--narration", long_voice)
        self.plan("--narration", voice)
        self.render()
        voice.write_bytes(voice.read_bytes() + b"changed")
        self.render("--narration", voice)

    @unittest.skipUnless(MEDIA, "pass --media for actual local capture")
    def test_real_voice_score_image_portrait_encode(self):
        self.source["events"][0]["images"] = [{"path": "proof.png"}]
        self.save()
        (self.run_dir / "proof.png").write_bytes(png())
        flags = ["--image", "e001=proof.png", "--narration", self.voice()]
        edit = self.plan(*flags, "--score", "--event", "e001", "--synthetic", "--portrait")
        self.render(*flags, ok=True)
        qa = json.loads((self.out / "qa.json").read_bytes())
        self.assertEqual(qa["frames"], edit["frames"])
        self.assertEqual(qa["size"], [1080, 1920])
        self.assertLessEqual(qa["truePeakDBTP"], -1.5)
        self.assertNotIn(b"MetadataMarker", (self.out / "timeline.mp4").read_bytes())
        self.call(FILM, "render", self.run_dir, self.cut, self.out, "--approve", self.token, *flags, ok=False)

    @unittest.skipUnless(MEDIA, "pass --media for actual local capture")
    def test_real_silent_encode_and_proof(self):
        self.plan("--event", "e001")
        self.render(ok=True, command="proof")
        self.assertEqual(len(list(self.out.glob("*.jpg"))), 2)
        self.out = self.base / "silent"
        self.render(ok=True)
        qa = json.loads((self.out / "qa.json").read_bytes())
        self.assertEqual(qa["audio"], "silent")
        self.assertEqual(qa["parts"], 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
