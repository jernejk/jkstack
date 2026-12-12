#!/usr/bin/env python3
"""Make one offline, text-only timeline from a scaffolded run. Never follows evidence paths."""
import argparse
import base64
import hashlib
import json
from pathlib import Path

import validate

LIVE = Path(__file__).resolve().parent


def fields(record, keys):
    return {k: record[k] for k in keys.split() if k in record and isinstance(record[k], (str, int, float))}


def story(source):
    """Keep only display fields. In particular, never serialize the raw feed or its keeper metadata."""
    run = source["run"]
    validate.when(source["updated"])
    gone = {e["supersedes"] for e in source["events"] if e.get("supersedes")}
    visible = {e["id"] for e in source["events"]} - gone
    out = {"updated": source["updated"], "run": fields(run, "title owner eyebrow start end tz staleAfterMin done"),
           "lanes": [fields(x, "id name short model human status") for x in source["lanes"]],
           "metrics": [fields(x, "time name value of unit better lane note") for x in source.get("metrics", [])
                       if x.get("event") not in gone],
           "chapters": [], "events": [], "headline": {}}
    digest = run.get("digest", [])
    out["run"]["digest"] = [x for x in (digest if isinstance(digest, list) else [digest]) if isinstance(x, str)]
    for name, keys in {"status": "tone text note", "best": "text note eventId", "progress": "value of label",
                       "spend": "usd budgetUsd currency note"}.items():
        item = fields(source.get("headline", {}).get(name) or {}, keys)
        if item and item.get("eventId") not in gone:
            out["headline"][name] = item
    for chapter in source.get("chapters", []):
        row = fields(chapter, "id title start summary digest outcome")
        row["keyBeats"] = [x for x in chapter.get("keyBeats", []) if x in visible]
        out["chapters"].append(row)
    for event in source["events"]:
        if event["id"] not in visible:
            continue
        row = fields(event, "id time lane kind importance chapter title summary why ask state updated model end")
        row["choices"] = [validate.choice_label(c) for c in event.get("choices", [])]
        row["causedBy"] = [x for x in event.get("causedBy", []) if x in visible]
        row["numbers"] = [fields(n, "label value unit of") for n in event.get("numbers", [])]
        out["events"].append(row)
    return out


def export(page, destination):
    cfg = json.loads(validate.CONFIG.read_text(encoding="utf-8"))
    deny = cfg.get("deny") or {}
    if deny.get("wordsFile"):
        Path(deny["wordsFile"]).expanduser().read_text(encoding="utf-8")
    for directory in deny.get("wordsFromDirs", []):
        list(Path(directory).expanduser().iterdir())
    errors, _, source = validate.check(LIVE / "events.json", cfg)
    if errors:
        raise ValueError(f"feed failed validation ({len(errors)} errors). Run live/validate.py locally")
    payload = json.dumps(story(source), allow_nan=False, separators=(",", ":")).replace("<", r"\u003c")
    html = page.read_text(encoding="utf-8")
    marker = '<script id="snapshot" type="application/json"></script>'
    if html.count(marker) != 1 or html.count("<script>") != 1:
        raise ValueError("expected a current live page. Upgrade the run first")
    script = html.split("<script>", 1)[1].split("</script>", 1)[0]
    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    policy = f"default-src 'none'; script-src 'sha256-{digest}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
    html = html.replace("<head>", f'<head>\n<meta http-equiv="Content-Security-Policy" content="{policy}">', 1)
    html = html.replace(marker, marker.replace("</script>", payload + "</script>"))
    if destination.suffix.lower() != ".html":
        raise ValueError("choose a new .html file")
    with destination.open("x", encoding="utf-8", newline="\n") as file:
        file.write(html)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--page", type=Path, default=LIVE.parent / "live-timeline.html", help="trusted scaffold page")
    args = parser.parse_args()
    try:
        export(args.page, args.destination)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        parser.error(str(exc))
    print(f"Saved {args.destination}. Review all story text and measures before sharing.")
