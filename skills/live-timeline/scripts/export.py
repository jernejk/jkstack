#!/usr/bin/env python3
"""Make a copy of the page that needs no server and never refreshes.

  python3 live/export.py page.html            # one file, pictures inside; a clip shows its first frame
  python3 live/export.py page                 # a folder with index.html and media/; clips and sound play
  python3 live/export.py page.html --text     # words and numbers only

It holds what the page shows and nothing else. Left out: the owner's messages beyond the words the page quotes, what the helpers wrote,
raw questions, evidence links, event attachments, keeper files and everything in the vault that is not on the page.
Every file is opened the way serve.py opens it, never through a link, so nothing from outside the run's folder gets in.
Read the copy before you share it: names, decisions and pictures are still in it.
"""
import argparse
import base64
import contextlib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import serve
import validate

LIVE = Path(__file__).resolve().parent
FILE = re.compile(r"live/(?:media|thumbs|full|shots)/[\w.-]+")
OWN = re.compile(r"live/front/[\w-]+\.html")
MIME = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp", "avif": "image/avif"}
MARKER = '<script id="snapshot" type="application/json"></script>'
INSIDE = 24  # MB of pictures a single file may hold


def fields(record, keys):
    return {k: record[k] for k in keys.split() if k in record and isinstance(record[k], (str, int, float))}


@contextlib.contextmanager
def opened(ref, folder=None):
    """A file under the run's folder (or another one): a regular file that no link leads to, as the server would open it, else None."""
    root = serve.open_root(folder or LIVE.parent)
    try:
        fd = serve.open_under(root, ref.split("/"))
        if fd is None:
            yield None
        else:
            with os.fdopen(fd, "rb") as f:
                yield f
    finally:
        if serve.SAFE_OPEN:
            os.close(root)


def take(ref, folder=None):
    with opened(ref, folder) as f:
        return f.read() if f else None


def unsaid(event, row, raw, said, owner):
    """The row without the words the recorder copied from a message, a report or a question: every field that still says them goes. A message
    keeps the words the page quotes from it as its title."""
    was = raw.get(event["id"])
    if not was:
        return row
    was = was if isinstance(was, dict) else {k: event.get(k) for k in ("title", "summary", "why", "ask")}
    row = {k: v for k, v in row.items() if k not in ("summary", "why", "ask") or v != was.get(k)}
    if event["kind"] == "nudge" and row["title"] == was.get("title"):
        row["title"] = said.get(event["id"]) or f"A message from {owner}"
    return {"summary": "", **row}


def story(source, raw=None, said=None):
    """Keep only display fields. In particular, never serialize the raw feed or its keeper metadata.
    raw: {event id: the fields the recorder copied}; said: {event id: the words the Overview quotes from that message}."""
    run, raw, said = source["run"], raw or {}, said or {}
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
        row = unsaid(event, row, raw, said, run.get("owner") or "the owner")
        row["choices"] = [validate.choice_label(c) for c in event.get("choices", [])]
        row["causedBy"] = [x for x in event.get("causedBy", []) if x in visible]
        row["numbers"] = [fields(n, "label value unit of") for n in event.get("numbers", [])]
        out["events"].append(row)
    return out


def read(name):
    try:
        data = json.loads(take(f"live/{name}") or b"{}")
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def copied(cfg, front):
    """(raw, said) for story(). Without the note of what was copied nobody can tell a message from the story, so then there is no copy."""
    state = read("keeper/record.json")
    raw, feed = state.get("raw"), state.get("feed") or {}
    if (cfg.get("record") or {}).get("feed") and not isinstance(raw, dict):
        raise ValueError("live/keeper/record.json does not say which words of the feed were copied from messages. Run live/record.py, then try again")
    said = {}
    for call in front.get("calls") or []:
        event = feed.get(str(call.get("id", "")).split(".")[0])
        if event and call.get("said"):
            said.setdefault(event, f"“{call['said']}”")
    return raw, said


def overview():
    """What the Overview shows: the composed page as it is, and from the recorder only counts, times, names and the finish estimate."""
    front, pulse, media = read("front.json"), read("pulse.json"), read("media.json")
    out = {}
    if front:
        out["front"] = {k: front[k] for k in ("v", "by", "asOf", "lenses", "hero", "outlook", "calls", "blocks", "captions", "told") if k in front}
    if pulse:
        told = {str(c.get("id", "")).split(".")[0] for c in front.get("calls") or []}  # a message nobody told yet has only its raw words
        out["pulse"] = {**{k: pulse[k] for k in ("v", "asOf", "beat", "counts", "pace") if k in pulse},
                        "run": {**fields(pulse.get("run") or {}, "title start end last state"), "prs": (pulse.get("run") or {}).get("prs") or []},
                        "lanes": [fields(x, "id name short model lead state start end tools commits edits") for x in pulse.get("lanes") or []],
                        "you": [{**fields(y, "id t last"), "after": y.get("after") or {}} for y in pulse.get("you") or [] if y.get("id") in told],
                        "ships": [fields(x, "t kind") for x in pulse.get("ships") or []]}
    if media:
        out["media"] = {"v": 1, "backedUp": media.get("backedUp", 0), "items": [i for i in media.get("items") or [] if FILE.fullmatch(str(i.get("src", "")))]}
    out["html"] = {}
    for b in front.get("blocks") or []:
        body = take(b["src"]) if b.get("type") == "html" and OWN.fullmatch(str(b.get("src", ""))) else None
        if body is not None:
            out["html"][b["src"]] = body.decode("utf-8")
    return out


def shown(front):
    """Ids the composed page names, in order; they get the bigger copy."""
    text = json.dumps({k: front.get(k) for k in ("hero", "calls", "blocks")})
    return list(dict.fromkeys(re.findall(r'"(a\d{3,})"', text)))


def inside(extra):
    """Put the pictures into the page itself, the ones it names first, up to INSIDE megabytes. A clip or a sound keeps its poster."""
    media = extra.get("media")
    if not media:
        return
    first = {i: n for n, i in enumerate(shown(extra.get("front") or {}))}
    left, files, keep = INSIDE * 1024 * 1024, {}, []
    ffmpeg = shutil.which("ffmpeg")
    with tempfile.TemporaryDirectory() as tmp:
        for item in sorted(media["items"], key=lambda i: (first.get(i["id"], 999), -(i.get("score") or 0))):
            for field, width in (("src", 1440), ("thumb", 0)):
                ref = item.get(field)
                if not ref or ref in files or (field == "src" and (item["kind"] != "image" or item["id"] not in first)):
                    continue
                data, path = take(ref) if FILE.fullmatch(ref) else None, Path(ref)
                if data is None:
                    continue
                if width and ffmpeg and path.suffix != ".gif":
                    big, small = Path(tmp) / f"big{path.suffix}", Path(tmp) / f"small{path.suffix}"
                    big.write_bytes(data)
                    if subprocess.run([ffmpeg, "-v", "error", "-nostdin", "-y", "-i", str(big), "-map_metadata", "-1", "-vf", f"scale='min({width},iw)':-2", "-q:v", "4", str(small)],
                                      capture_output=True).returncode == 0 and small.stat().st_size < len(data):
                        data = small.read_bytes()
                if len(data) * 4 / 3 > left:
                    continue
                left -= len(data) * 4 // 3
                files[ref] = f"data:{MIME.get(path.suffix.lower().lstrip('.'), 'image/jpeg')};base64,{base64.b64encode(data).decode()}"
            if item.get("thumb") in files or item.get("src") in files:
                keep.append({**item, **({"still": True} if item["kind"] != "image" else {})})
    media["items"] = sorted(keep, key=lambda i: str(i.get("t")))
    extra["files"] = files


def beside(extra, folder):
    """Copy what the page shows into the folder, clips and sound included. The page then names only what was copied."""
    files = {}
    for ref in {r for i in (extra.get("media") or {}).get("items", []) for r in (i.get("src"), i.get("thumb")) if r and FILE.fullmatch(r)}:
        with opened(ref) as f:
            if f:
                target = folder / "media" / Path(ref).name
                target.parent.mkdir(parents=True, exist_ok=True)
                with target.open("xb") as out:
                    shutil.copyfileobj(f, out)
                files[ref] = f"media/{target.name}"
    extra["files"] = files


def check():
    """(the config, the feed) when the feed passes every check, deny list included."""
    cfg = json.loads(validate.CONFIG.read_text(encoding="utf-8"))
    deny = cfg.get("deny") or {}
    if deny.get("wordsFile"):
        Path(deny["wordsFile"]).expanduser().read_text(encoding="utf-8")
    for directory in deny.get("wordsFromDirs", []):
        list(Path(directory).expanduser().iterdir())
    feed = take("live/events.json")
    if feed is None:
        raise ValueError("live/events.json is not a regular file in this folder")
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "events.json").write_bytes(feed)
        errors, _, source = validate.check(Path(tmp) / "events.json", cfg)
    if errors:
        raise ValueError(f"feed failed validation ({len(errors)} errors). Run live/validate.py locally")
    return cfg, source


def denied(cfg, text):
    words, phrases = validate.deny_terms(cfg)
    body = text.lower()
    return sum(bool(re.search(rf"\b{re.escape(w)}\b", body)) for w in words) + sum(p in body for p in phrases)


def export(page, destination, text=False):
    cfg, source = check()
    folder = destination.suffix.lower() != ".html"
    if folder and destination.suffix:
        raise ValueError("choose a new .html file, or a new folder")
    if folder and text:
        raise ValueError("--text makes one .html file")
    if destination.exists():
        raise ValueError(f"{destination} is there already; choose a new name")
    extra = overview()
    out = story(source, *copied(cfg, extra.get("front") or {}))
    if text:
        extra = {k: v for k, v in extra.items() if k in ("front", "pulse")}
    if extra.get("front") or extra.get("pulse") or extra.get("media"):
        if denied(cfg, json.dumps(extra, ensure_ascii=False)):
            raise ValueError("the Overview or a lane name holds a denied term (deny list in keeper/config.json)")
        out["extra"] = extra
    html = (take(page.name, page.absolute().parent) or b"").decode("utf-8")
    if html.count(MARKER) != 1 or html.count("<script>") != 1:
        raise ValueError("expected a current live page. Upgrade the run first")
    if folder:
        destination.mkdir(parents=True)
        beside(extra, destination)
    elif extra:
        inside(extra)
    scripts = [html.split("<script>", 1)[1].split("</script>", 1)[0], *(s for own in (extra.get("html") or {}).values() for s in re.findall(r"<script>(.*?)</script>", own, re.S))]
    allow = " ".join(f"'sha256-{base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()}'" for s in scripts)
    files = "data: 'self' file:" if folder else "data:"
    policy = f"default-src 'none'; script-src {allow}; style-src 'unsafe-inline'; img-src {files}; " + (f"media-src {files}; " if folder else "") + "base-uri 'none'; form-action 'none'"
    payload = json.dumps(out, allow_nan=False, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    html = html.replace("<head>", f'<head>\n<meta http-equiv="Content-Security-Policy" content="{policy}">', 1)
    html = html.replace(MARKER, MARKER.replace("</script>", payload + "</script>"))
    target = destination / "index.html" if folder else destination
    with target.open("x", encoding="utf-8", newline="\n") as file:
        file.write(html)
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("destination", type=Path, help="a new .html file, or a new folder")
    parser.add_argument("--page", type=Path, default=LIVE.parent / "live-timeline.html", help="trusted scaffold page")
    parser.add_argument("--text", action="store_true", help="leave out every picture")
    args = parser.parse_args()
    try:
        target = export(args.page, args.destination, args.text)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        parser.error(str(exc))
    size = sum(p.stat().st_size for p in ([target] if target == args.destination else args.destination.rglob("*")) if p.is_file())
    print(f"Saved {target}, {size / 1024 ** 2:.1f} MB. Review all story text, measures and pictures before sharing.")
    sys.exit(0)
