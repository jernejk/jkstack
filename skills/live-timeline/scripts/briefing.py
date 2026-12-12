#!/usr/bin/env python3
"""Export up to 24 private, text-free briefing items from a published Live Timeline feed."""
import argparse
import hashlib
import json
import os
import sys
import tempfile
from datetime import timezone
from pathlib import Path

sys.dont_write_bytecode = True
import validate  # noqa: E402
from export_visibility import VISIBILITY_FIELDS, visible_events  # noqa: E402


TOPICS = ("games", "research", "stage", "tools", "studio", "dashboard", "film", "other")
KINDS = {"success": "success", "breakthrough": "success", "nudge": "decision",
         "decision": "decision", "orchestrator": "decision"}


def instant(value):
    return validate.when(value).astimezone(timezone.utc)


def utc(value):
    return value.isoformat().replace("+00:00", "Z")


def topic_map(pairs, lanes):
    result = {}
    for pair in pairs:
        lane, _, topic = pair.partition("=")
        if lane not in lanes or lane in result or topic not in TOPICS:
            raise ValueError("invalid topic mapping")
        result[lane] = topic
    return result


def read_feed(path):
    # Only read a published feed. No keeper config, evidence paths, log files or draft patches.
    if path.name != "events.json" or path.is_symlink() or not path.is_file():
        raise ValueError("expected an installed feed")
    errors, _, data = validate.check(path, cfg={})
    if errors or data["schema"] != 2 or "draft" in data or "draft" in data["run"]:
        raise ValueError("invalid feed")
    updated = instant(data["updated"])
    if not isinstance(data["run"]["title"], str) or not data["run"]["title"].strip():
        raise ValueError("missing run title")
    if instant(data["run"]["start"]) > updated:
        raise ValueError("run starts after last update")
    lanes = [lane["id"] for lane in data["lanes"]]
    if not all(isinstance(x, str) and x for x in lanes):
        raise ValueError("invalid lanes")
    for event in data["events"]:
        if (set(event) - validate.EVENT_KEYS - VISIBILITY_FIELDS or not isinstance(event["id"], str)
                or type(event["importance"]) is not int or event.get("supersedes") == event["id"]
                or not all(isinstance(event[k], str) and event[k].strip() for k in ("title", "summary"))
                or ("state" in event and event["state"] not in validate.STATES.get(event["kind"], ()))
                or not isinstance(event.get("causedBy", []), list)
                or not isinstance(event.get("ask", ""), str)):
            raise ValueError("unexpected event")
        at = instant(event["time"])
        if at > updated or ("end" in event and not at <= instant(event["end"]) <= updated):
            raise ValueError("inconsistent timestamps")
    return data, updated, lanes


def kind_of(event, outcomes):
    if event["importance"] < 2:
        return None
    kind = event["kind"]
    if kind == "blocked" and event.get("state", "open") == "open":
        return "ask" if event.get("ask", "").strip() else "issue"
    if kind == "start" and event.get("state") == "done" and event.get("end") and event["id"] not in outcomes:
        return "finish"
    if kind == "decision" and event["id"] == "e001" and event["title"] == "The timeline starts":
        return None  # init.py's automatic setup marker
    return KINDS.get(kind)


def briefing(path, mappings):
    data, updated, lanes = read_feed(path)
    topics = topic_map(mappings, lanes)
    run = data["run"]
    identity = [utc(instant(run["start"])), run["title"]]
    eligible, _ = visible_events(data)
    visible = [event for _, event, _, _ in eligible]
    outcomes = {parent for e in visible if e["kind"] in ("success", "breakthrough", "fail")
                for parent in e.get("causedBy", [])}
    rows = []
    # Break same-time ties by latest insertion, including when a batch crosses the item cap.
    for event in reversed(visible):
        kind = kind_of(event, outcomes)
        if not kind:
            continue
        at = instant(event["end"] if kind == "finish" else event["time"])
        key = json.dumps(["briefing-v1", *identity, event["id"]], separators=(",", ":")).encode()
        opaque = hashlib.sha256(key).hexdigest()[:12]
        rows.append((at, {"id": opaque, "at": utc(at), "kind": kind, "topic": topics.get(event["lane"], "other")}))
    rows.sort(key=lambda pair: pair[0], reverse=True)
    return {"v": 1, "asOf": utc(updated), "items": [item for _, item in rows[:24]]}


def publish(destination, document):
    if destination.suffix.lower() != ".json":
        raise ValueError("expected a JSON destination")
    # Publish the complete private inode in one operation. A competing writer wins or loses
    # atomically. Never fall back to truncating or replacing the target.
    # On Windows the file inherits the staging directory's ACL (restricted on Python 3.13+).
    with tempfile.TemporaryDirectory(dir=destination.parent, prefix=".briefing-") as tmp:
        with tempfile.NamedTemporaryFile(mode="w", dir=tmp, delete=False, encoding="ascii", newline="\n") as stream:
            json.dump(document, stream, separators=(",", ":"), allow_nan=False)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.link(stream.name, destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("feed", type=Path, help="live/events.json")
    parser.add_argument("destination", type=Path, help="new .json file in a private local directory")
    parser.add_argument("--topic", metavar="LANE=TOPIC", action="append", default=[],
                        help="repeat to assign a lane to " + ", ".join(TOPICS))
    args = parser.parse_args()
    try:
        document = briefing(args.feed, args.topic)
        publish(args.destination, document)
    except FileExistsError:
        parser.error("destination already exists. Choose a new file")
    except (OSError, ValueError, TypeError, KeyError, IndexError, AttributeError, OverflowError, RecursionError):
        parser.error("check the published feed, lane mappings and private local destination")
    print(f"Saved {len(document['items'])} briefing items.")


if __name__ == "__main__":
    main()
