"""Deterministic projection of schema 2 into an auditable, frame-addressed edit."""
import json
import math
import re
from decimal import Decimal, ROUND_HALF_UP, localcontext

from inputs import HERE, Refused, images, narration, public, sha, unsaid, validate, visible_events

FPS = 24
MAX_EVENTS = 16
MAX_SECONDS = 240
ART = {"start": "sweep", "fail": "eclipse", "blocked": "eclipse", "review": "plates",
       "breakthrough": "compass", "decision": "orbits", "nudge": "orbits", "success": "trails"}
# A backstop for common leaks. Judging names, facts, rights and pixels remains a review task.
SENSITIVE = re.compile(
    r"[$€£¥₹@\\]|://|[a-z]:/|(?:^|\s)(?:/|~/|\.\.?/)|\b[\w.-]+/[\w.-]+/|"
    r"\b(?:spen[dt]|spending|costs?|billing|budgets?|subscription|account|credits?|tokens?|"
    r"USD|AUD|EUR|GBP|CAD|INR|JPY|private|password|secret|bearer|api[ _-]?key|sk-)\b|"
    r"\b[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\b|"
    r"[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|[a-f0-9]{20,}", re.I)


def checked(value, limit):
    if not isinstance(value, str) or not value.strip() or SENSITIVE.search(value) or len(value) > limit:
        raise Refused("Unsafe, empty or long text. Choose shorter public fields or narrow the selection.")
    return value.strip()


def unique(rows):
    result = {r["id"]: r for r in rows}
    if len(rows) != len(result):
        raise Refused("Duplicate source identity.")
    return result


def catalog(data):
    visible, chapters = visible_events(data)
    eligible = []
    for i, e, when, cid in visible:
        ch = chapters.get(cid, {})
        eligible.append({**unsaid(e, data["run"].get("owner")), "_index": i, "_time": when, "_chapter": cid,
                         "_key": e["id"] in ch.get("keyBeats", [])})
    if not eligible:
        raise Refused("No visible film material.")
    return sorted(eligible, key=lambda e: e["_time"]), chapters


def selection(candidates, requested, limit):
    if requested:
        picks = [e for e in candidates if e["id"] in requested]
        if len(picks) != len(requested) or len(picks) > MAX_EVENTS:
            raise Refused("Choose up to 16 distinct visible events.")
        return picks
    if not 2 <= limit <= MAX_EVENTS:
        raise Refused("Automatic cuts use a limit from 2 to 16.")
    # Keep the latest state even when it complicates the story. Prefer authored picks,
    # chapter coverage, turning points and their explicit origins over routine updates.
    chosen = {candidates[0]["id"], candidates[-1]["id"]}
    represented = {candidates[0]["_chapter"], candidates[-1]["_chapter"]}
    while len(chosen) < min(limit, len(candidates)):
        origins = {parent for e in candidates if e["id"] in chosen for parent in e.get("causedBy") or []}
        pick = max((e for e in candidates if e["id"] not in chosen), key=lambda e: (
            e["_chapter"] not in represented, e["_key"], e["importance"],
            e["kind"] in ("fail", "blocked", "decision", "nudge", "breakthrough"), e["id"] in origins))
        chosen.add(pick["id"])
        represented.add(pick["_chapter"])
    return [e for e in candidates if e["id"] in chosen]


def number(n):
    if type(n) not in (int, float) or not math.isfinite(n):
        raise Refused("Use finite numeric readings.")
    text = format(Decimal(str(n)).normalize(), "f")
    if len(text) > 12:
        raise Refused("Measurement is too wide. Use a shorter unit scale.")
    return text


def reading(m):
    unit = checked(m["unit"], 9) if m.get("unit") else ""
    value = number(m["value"])
    if "of" in m:
        denominator = number(m["of"])
        if m["of"] <= 0:
            raise Refused("A denominator must be positive.")
        value += "/" + denominator
    return checked(value + ("" if unit in ("", "%") else " ") + unit, 19)


def change(rows):
    """Check *every* point. Return no difference on mixed bases, ambiguous order or changed notes."""
    first, last = rows[0], rows[-1]
    if len(rows) == 1:
        return None, "Single reading"
    if any(a["_time"] >= b["_time"] for a, b in zip(rows, rows[1:])):
        return None, "Time tie"
    for key, label in (("lane", "Different lanes"), ("unit", "Different units"), ("of", "Different bases"),
                       ("note", "Different notes"), ("better", "Different criteria")):
        if any(m.get(key) != first.get(key) for m in rows):
            return None, label
    unit = first.get("unit") or ""
    ratio = "of" in first
    if ratio and unit:
        return None, "Ambiguous units"
    with localcontext() as ctx:
        ctx.prec = 50
        d = Decimal(str(last["value"])) - Decimal(str(first["value"]))
        if ratio:
            d = d * 100 / Decimal(str(first["of"]))
        if not d:
            return "No change", ""
        magnitude = abs(d).quantize(Decimal(".001"), rounding=ROUND_HALF_UP)
        value = ("+" if d > 0 else "−") + format(magnitude.normalize(), "f")
        if not magnitude:
            value = ("Up" if d > 0 else "Down") + " <0.001"
        suffix = "pp" if ratio or unit == "%" else unit
        return checked((value + " " + suffix).strip(), 22), ""


def measure(data, name, visible, unlinked):
    points = []
    for i, m in enumerate(data.get("metrics", [])):
        if m["name"] != name or not public(m):
            continue
        if m.get("event") not in visible:
            if "event" in m or not unlinked:
                continue
            if m.get("lane") and not any(l["id"] == m["lane"] and public(l) for l in data["lanes"]):
                continue
        elif m.get("lane", visible[m["event"]]["lane"]) != visible[m["event"]]["lane"]:
            raise Refused("Measurement lane conflicts with its event.")
        point = {**m, "_time": validate.when(m["time"]), "_index": i}
        if m.get("event") in visible:
            point.setdefault("lane", visible[m["event"]]["lane"])
        reading(point)
        points.append(point)
    if not points or len(points) > 4096:
        raise Refused("Choose a named series with 1–4096 visible readings. Unlinked readings require explicit inclusion.")
    points.sort(key=lambda p: p["_time"])
    delta, reason = change(points)
    ends = [points[0], points[-1]] if len(points) > 1 else points
    notes = [checked(m["note"], 52) if m.get("note") else "" for m in ends]
    closing = points[-1]
    cid = visible[closing["event"]]["_chapter"] if closing.get("event") in visible else None
    return closing["_time"], cid, {
        "art": "measure", "title": checked(name, 44), "values": [reading(m) for m in ends],
        "notes": notes, "delta": delta, "reason": reason, "sources": [p["_index"] for p in points],
        "endpoints": [visible[m["event"]]["_index"] if m.get("event") in visible else None for m in ends],
    }


def timestamp(frame):
    ms = round(frame * 1000 / FPS)
    return f"00:{ms // 60000:02}:{ms // 1000 % 60:02}.{ms % 1000:03}"


def caption(s):
    if s["art"] == "measure":
        ends = [v + (f" ({n})" if n else "") for v, n in zip(s["values"], s["notes"])]
        sep = " → " if s["delta"] else " · "
        return s["title"] + "\n" + sep.join(ends) + " · " + (s["delta"] or s["reason"])
    state = f' · {s["state"]}' if s.get("state") else ""
    return s["title"] + state + ("\n" + s["copy"] if s.get("copy") else "")


def build(data, root, recipe, image_flags, voice):
    eligible, chapters = catalog(data)
    visible = unique(eligible)
    picks = [e for e in eligible if e["_index"] in recipe["picks"]]
    if not picks or len(picks) != len(recipe["picks"]) or len(picks) > MAX_EVENTS:
        raise Refused("The selection changed or is unavailable.")
    pictures, pixels = images(root, unique(picks), image_flags)
    title = checked(recipe["title"], 42)
    shots = [{"art": "cover", "title": title, "part": 0, "chapter": ""}]
    metrics = [measure(data, name, visible, recipe["unlinked"]) for name in recipe["measures"]]
    if len(metrics) > 4 or len(set(recipe["measures"])) != len(metrics):
        raise Refused("Choose at most four distinct measures.")
    # A series closes at its final reading. Stable ties put the source event before
    # its chart. Assign shot numbers only after establishing that order.
    ordered = [(e["_time"], e["_chapter"], e) for e in picks] + metrics
    ordered.sort(key=lambda entry: entry[0])
    seen, part, previous = {}, 0, None
    for _, cid, e in ordered:
        if not part or cid != previous:
            part += 1
        previous = cid
        chapter = checked(chapters[cid]["title"], 30) if cid and recipe["chapters"] else ""
        if "art" in e and "_index" not in e:
            shots.append({**e, "part": part, "chapter": chapter})
            continue
        kind = e["kind"]
        links = [seen[p] for p in dict.fromkeys(e.get("causedBy") or []) if p in seen and visible[p]["_time"] < e["_time"]]
        shot = {"art": ART.get(kind, "horizon"), "kind": kind, "event": e["_index"],
                "part": part, "chapter": chapter, "title": checked(e["title"], 64),
                "copy": checked(e["summary"], 125) if recipe["summaries"] and e["summary"] else "", "from": links}
        if kind in ("start", "blocked") and e.get("state"):
            shot["state"] = e["state"]
        if e["id"] in pictures:
            shot.update(art="image", image=pictures[e["id"]])
        shots.append(shot)
        seen[e["id"]] = len(shots) - 1
    total = 0
    for s in shots:
        words = len(caption(s).split()) + len(s["chapter"].split())
        if s.get("from"):
            words += len(shots[s["from"][0]]["title"].split()) + 1
        # Integer seconds on half bars at 120 BPM. Never shorten a long caption to fit.
        seconds = max(5 if s["art"] == "cover" else 7, math.ceil(2.5 + words / 3)) + recipe["hold"]
        s.update(start=total, frames=seconds * FPS)
        total += s["frames"]
    if not 0 <= recipe["hold"] <= 5 or total > FPS * MAX_SECONDS:
        raise Refused("Use 0–5 extra seconds per shot and at most four minutes. Split long stories.")
    audio, pcm = narration(voice, total // FPS)
    version = sha(b"".join((HERE / name).read_bytes() for name in (
        "film.py", "story.py", "inputs.py", "media.py", "draw.js", "render.cjs", "score.cjs",
        "../scripts/export_visibility.py")))
    edit = {"format": 1, "engine": version, "recipe": recipe, "fps": FPS, "frames": total,
            "size": [1080, 1920] if recipe["portrait"] else [1920, 1080], "parts": part,
            "narration": audio, "shots": shots}
    return edit, pixels, pcm


def documents(edit):
    r = edit["recipe"]
    review = ["FIELD NOTES   /   PRIVATE CUT REVIEW", "",
              ("Synthetic example" if r["synthetic"] else "Selected timeline records") + " · "
              + str(edit["frames"] // FPS) + " s · " + " × ".join(map(str, edit["size"])),
              ("Original score" if r["score"] else "No music") + (" + local voice" if edit["narration"] else ""),
              "Check every claim, cause, qualifier, image and voice. Share only with permission.",
              "Source indices are zero-based in live/events.json. Arcs refer to earlier shot numbers.",
              "Art is illustrative. Measurements show visible endpoints. pp = percentage points.",
              "The captions describe the pictures. Check any narration separately.", ""]
    if edit["narration"]:
        review.append("Voice SHA-256 " + edit["narration"]["sha256"])
    vtt = ["WEBVTT", ""]
    for i, shot in enumerate(edit["shots"]):
        at, end = timestamp(shot["start"]), timestamp(shot["start"] + shot["frames"])
        scene = f"{i + 1:02}  {at} – {end}  {shot['art'].upper()}"
        if shot["part"]:
            scene += f"  /  {shot['part']:02}  {shot['chapter']}"
        if "event" in shot:
            scene += f"  /  events[{shot['event']}]  {shot['kind']} {shot.get('state', '')}"
        text = caption(shot)
        review.extend([scene.rstrip(), text])
        if shot.get("from"):
            review.append("Came from " + ", ".join(f"shot {n + 1:02}" for n in shot["from"])
                          + " (first link on screen)")
        if "image" in shot:
            im = shot["image"]
            review.append(f"images[{im['index']}].{im['field']}  SHA-256 {im['sha256']}")
        if "sources" in shot:
            review.append("metrics indices in time order " + ", ".join(map(str, shot["sources"])))
            review.append("Endpoint event indices " + ", ".join("unlinked" if n is None else str(n) for n in shot["endpoints"]))
        review.append("")
        escaped = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        vtt.extend([f"{at} --> {end}", escaped, ""])
    return {"edit.json": (json.dumps(edit, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode(),
            "review.txt": "\n".join(review).encode(), "captions.vtt": "\n".join(vtt).encode()}
