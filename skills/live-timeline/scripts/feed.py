"""The plain part of the story, written from the record without a model: lanes that start and end, the owner's messages, pull requests,
releases and open questions. It keeps Live, Detail and Story useful at no cost; tell.py adds the beats that need judgement.

record.py calls update() after a pass when keeper/config.json says "record": {"feed": true}. Everything goes in through patch.py, and
state["feed"] remembers which event belongs to which lane, message or release, so nothing is told twice. An event that quotes a message, a
report or a question says in "raw" which of its fields do, so that a copy for somebody else can leave them out.
"""
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import validate

HERE = Path(__file__).resolve().parent
FEED, PATCH = HERE / "events.json", HERE / "keeper" / "feed-patch.json"


def plain(text):
    """One line without Markdown, code, tables or headings."""
    text = re.sub(r"```.*?```|<[^>\n]{1,80}>", " ", str(text or ""), flags=re.S)
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)
    lines = [x.strip() for x in text.splitlines()]
    lines = [x for x in lines if x and not re.match(r"[|#>]|[-*_]{3,}$", x)]
    return re.sub(r"\s+", " ", re.sub(r"(?<![^\W_])[*`_]{1,3}(?=\S)|(?<=\S)[*`_]{1,3}(?![^\W_])", "", " ".join(re.sub(r"^([-*•]|\d+[.)])\s+", "", x) for x in lines))).strip()


def gist(text, limit=220):
    """The opening sentences that fit."""
    s = plain(text)
    if len(s) <= limit:
        return s
    cut = s[:limit]
    stop = max(cut.rfind(". "), cut.rfind("? "), cut.rfind("! "))
    return cut[:stop + 1] if stop > limit * 0.35 else cut[:limit - 1].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"


def squash(text, limit):
    """All of it on one line, as far as it fits."""
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    return s if len(s) <= limit else s[:limit - 1].rstrip() + "…"


def words(text, n=8):
    w = plain(text).split(" ")
    return (" ".join(w[:n]).rstrip(" ,;:.") + ("…" if len(w) > n else "")) or "No words"


def at(t):
    return datetime.fromisoformat(str(t).replace("Z", "+00:00"))


def lead_of(lanes):
    """The lead that speaks for the run. Every source has one: the one that still works, or else the one that ended last."""
    return max((x for x in lanes if x.get("lead")), key=lambda x: (x.get("state") == "running", at(x.get("end") or x.get("start") or "1970-01-01T00:00:00Z")), default={})


def brief(name, lid):
    """A lane's name for a narrow column: as many words as fit, else its id."""
    out = ""
    for w in name.split(":")[-1].split():
        if len(f"{out} {w}".strip()) > 12:
            break
        out = f"{out} {w}".strip()
    out = re.sub(r"(\s+(of|on|for|the|a|an|in|to|with|and|from|at|by|&|·))+$", "", out, flags=re.I)
    return name if len(name) <= 12 else out if len(out) >= 4 else lid[:12]


def build(s, data, hide=lambda v: v):
    """The patch for what the feed does not say yet, and for each ref in it what to note once it is installed."""
    known, out, keys = s.setdefault("feed", {}), {"events": [], "edit": {}, "addLanes": [], "lanes": {}}, {}
    have = {x["id"]: x for x in data.get("lanes") or []}
    owner, events = next((x["id"] for x in have.values() if x.get("human")), None), {e["id"]: e for e in data["events"]}
    taken = set(filter(None, known.values()))
    # Denied words go before the text is shortened and cleaned, which could join or cut them, and once more in add().
    cover = lambda text: hide(text) or (text and "•••")
    short, line = lambda text, limit=220: gist(cover(text), limit), lambda text: words(cover(text))

    def add(key, also=None, **event):
        def note(eid):
            known.update({**(also or {}), key: eid})
        event, loose = hide(event), key.startswith(("end:", "ship:"))  # the scout may have given these another kind
        for e in data["events"]:  # already told by a pass that was killed before it could note so
            if e["id"] not in taken and e["lane"] == event["lane"] and at(e["time"]) == at(event["time"]) and (e["kind"] == event["kind"] or loose and e["kind"] not in ("start", "nudge", "blocked")):
                taken.add(e["id"])
                note(e["id"])
                return e["id"]
        ref = f"r{len(out['events'])}"
        keys[ref] = note
        event.update({k: event[k] or "•••" for k in ("title", "summary")}, links=[x for x in event.get("links") or [] if x["path"]])  # without a link that had to go
        out["events"].append({"ref": ref, **{k: v for k, v in event.items() if v}})
        return "@" + ref

    for lane in sorted(s["lanes"].values(), key=lambda x: (not x.get("lead"), x.get("start") or "")):
        lid, busy = lane["id"], lane.get("state") == "running"
        told, name = hide({"id": lid})["id"], lane.get("short") or lane.get("name") or lid
        model = str(lane.get("model") or "")[:32]
        if told not in have:
            out["addLanes"].append(hide({k: v for k, v in {"id": lid, "name": name, "short": brief(name, lid), "status": "running" if busy else "done", "model": model,
                                                           "thread": lane.get("thread")}.items() if v}))
        elif have[told].get("status") != ("running" if busy else "done"):
            out["lanes"][told] = "running" if busy else "done"
        if lane.get("lead"):
            continue
        begin, ended, last = known.get(f"lane:{lid}"), known.get(f"end:{lid}"), s["now"].get(lid) or {}
        # It can start and end another turn between two passes. Then it has said more since and ended later than was told, or it ended in another way.
        closed, how, word = events.get(ended), (events.get(begin) or {}).get("state"), last.get("t")
        spoke = closed and word and (word != known[f"said:{lid}"] if f"said:{lid}" in known else at(word) > at(closed["time"]))
        more = not busy and closed and (spoke and lane.get("end") and at(lane["end"]) > at(closed["time"]) or how in ("done", "failed") and how != lane["state"])
        if begin is None or (ended and (busy or more)):
            again, ended = begin is not None, None
            begin = add(f"lane:{lid}", also={f"end:{lid}": None}, time=last.get("t") if again else lane["start"], lane=lid, kind="start", importance=1, state="running" if busy else lane["state"],
                        title=line(f"{name} again" if again else name), summary=short(lane.get("name") or name), model=model, thread=lane.get("thread"),
                        end=None if busy else lane.get("end"))
        elif not busy and not ended:
            out["edit"][begin] = {"state": "failed" if lane["state"] == "failed" else "done", **({"end": lane["end"]} if lane.get("end") else {})}
        if not busy and not ended:
            failed, judge = lane["state"] == "failed", re.match(r"(re-?)?(review|check|audit|verify)", name, re.I)
            add(f"end:{lid}", also={f"said:{lid}": last.get("t")}, time=lane.get("end") or last.get("t"), lane=lid, kind="fail" if failed else "review" if judge else "success", importance=2, causedBy=[begin],
                title=line(f"{name.rstrip('…')} {('stopped: ' + lane['why'] if lane.get('why') else 'failed') if failed else 'finished'}"), summary=short(last.get("text")) or "It finished without a report.", raw=["summary"])
    for y in s["owner"]:
        if y["id"] not in known and owner:
            add(y["id"], time=y["t"], lane=owner, kind="nudge", importance=2, title=line(y["text"]), summary=short(y["text"]) or "A message without words.",
                why=f"Answers: {short(y['asked'])}" if y.get("asked") else None, raw=["title", "summary", *(["why"] if y.get("asked") else [])])
    for x in s["ships"]:
        key = f"ship:{x['t']}:{x['kind']}"
        if x["kind"] in ("pr", "deploy") and key not in known:
            add(key, time=x["t"], lane=x["lane"], kind="success", importance=2 if x["kind"] == "pr" else 1, title=line(x["text"]), summary=short(x["text"]),
                links=[{"label": "Pull request", "path": x["url"]}] if x.get("url") else None)
    asks = {f"ask:{a['t']}": a for a in s["asks"]}
    for key, a in asks.items():
        if key not in known:
            add(key, time=a["t"], lane=a.get("lane") or "lead", kind="blocked", importance=3, state="open", title="Waits for an answer", summary=short(a["text"]), ask=short(a["text"], 400), raw=["summary", "ask"])
    for key, eid in list(known.items()):
        if key.startswith("ask:") and key not in asks and eid:
            out["edit"][eid] = {"state": "cleared"}
            keys[f"clear {eid}"] = lambda _, key=key: known.update({key: None})
    return out, keys


def update(s, state, hide=lambda v: v):
    """Bring live/events.json up to date with the record. Returns how many events were added, or -1 when the patch was refused."""
    try:
        data = json.loads(FEED.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return -1
    out, keys = build(s, data, hide)
    run, head = data.get("run") or {}, (data.get("headline") or {}).get("status") or {}
    start = s["run"].get("start")
    change, said = {}, None
    if start and (not run.get("start") or at(start) < at(run["start"])):
        change["start"] = start
    if bool(run.get("done")) != (state == "done"):
        change["done"] = state == "done"
    busy = sum(1 for x in s["lanes"].values() if x.get("state") == "running" and not x.get("lead"))
    lead = lead_of(s["lanes"].values())
    status = ("bad", f"Stopped: {lead.get('why') or 'an error'}") if state == "done" and lead.get("state") == "failed" else ("done", "Finished") if state == "done" else ("good", f"{busy} helper{'s' if busy != 1 else ''} working" if busy else "Working")
    if status[1] != head.get("text") and (state == "done" or head.get("text") in ("Starting", "Finished", s["feed"].get("status"), None)):
        out["headline"] = {"status": {"tone": status[0], "text": status[1], **({"note": s["feed"]["note"]} if s["feed"].get("note") else {})}}
        said = status[1]
    if change:
        out["run"] = change
    out = {k: v for k, v in out.items() if v}
    if not out:
        return 0
    try:
        refs = send(out)
    except SystemExit as exc:
        print(f"warn: the feed was not updated: {exc}")
        return -1
    if said:
        s["feed"]["status"] = said
    for ref, done in keys.items():
        if ref in refs or ref.startswith("clear "):
            done(refs.get(ref))
    return len(out.get("events") or [])


def send(patch):
    """Apply a patch through patch.py. Returns the ids its refs were given; SystemExit says why nothing was installed."""
    validate.put(PATCH, json.dumps(patch, ensure_ascii=False, indent=1) + "\n")
    done = subprocess.run([sys.executable, str(HERE / "patch.py"), "--patch", str(PATCH)], capture_output=True, text=True, encoding="utf-8")
    if done.returncode:
        raise SystemExit("patch refused: " + " | ".join((done.stdout + done.stderr).strip().splitlines()[-5:]))
    return json.loads(done.stdout.strip().splitlines()[-1]).get("refs", {})


def chapter_of(chapters, t):
    started = [c for c in chapters if c.get("start") and at(c["start"]) <= at(t)]
    return max(enumerate(started), key=lambda p: (at(p[1]["start"]), p[0]))[1] if started else chapters[0] if chapters else None  # of two that start together the later one, as in patch.py


def rechapter():
    """A new chapter can start before beats that are already there: give every beat the chapter of its time."""
    data = json.loads(FEED.read_text(encoding="utf-8"))
    chapters = sorted(data.get("chapters") or [], key=lambda c: at(c["start"]))
    moved = [e for e in data["events"] if chapters and e.get("chapter") != chapter_of(chapters, e["time"])["id"]]
    if not moved and chapters == data.get("chapters"):
        return
    for e in moved:
        e["chapter"] = chapter_of(chapters, e["time"])["id"]
    data["chapters"] = chapters
    draft = HERE / "events.next.json"
    validate.put(draft, json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    if not validate.check(draft)[0]:
        validate.install(draft)
    draft.unlink()
