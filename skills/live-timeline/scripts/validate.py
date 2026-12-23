#!/usr/bin/env python3
"""Check a timeline feed; with --install, swap it into live/events.json atomically.

  python3 live/validate.py live/events.next.json --install
  python3 live/validate.py                      # checks live/events.json
"""
import contextlib
import json
import os
import re
import sys
import unicodedata
import zlib
from urllib.parse import unquote, urlsplit
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
TARGET = HERE / "events.json"
CONFIG = HERE / "keeper" / "config.json"
KINDS = {"start", "update", "success", "breakthrough", "fail", "blocked", "nudge", "decision", "review", "spend", "sealed",
         "jk", "orchestrator"}
STATES = {"start": {"running", "done", "failed"}, "blocked": {"open", "cleared"}}
BASE_BLOCKED = r"(^|/)private/|^/|^~|^file:|\.\./"
GENERIC = {"the", "and", "pty", "ltd", "inc", "group", "holdings", "trust", "family", "fund", "funds", "test", "data"}
CODES = frozenset("advice batch better causedBy chapter env k kind lenses phase pushed raw role sha side state status thread tone type v verdict view".split())  # fields of the page's own words and ids
OURS = re.compile(r"[aceyr]\d+(\.\d+)?|\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)|live/media/a\d+-[0-9a-f]{8}[\w.-]*")  # an id, a time or a file name that the tools made
NUMBERS = frozenset("value of from to x y".split())  # fields whose number somebody chose to show
RAW = ("title", "summary", "why", "ask")  # fields that may hold words copied as somebody wrote them; an event's "raw" names those that do
MARKS = 2  # the version of keeper/record.json from which on the recorder writes "raw" into the events
LOWER, UPPER = ("".join(filter(test, map(chr, range(0x530)))) for test in (str.islower, str.isupper))  # Latin, Greek and Cyrillic
INVISIBLE = re.compile("[\u00ad\u034f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufe00-\ufe0f\ufeff]")
ENCODED = re.compile(r"(?<!\S)\S*%[0-9A-Fa-f]{2}\S*")  # from the start of a word only, so that a long one takes no longer than it has to


class Unreadable(SystemExit, ValueError):
    """The config or the deny list cannot be read, so nobody knows what must stay out. It ends a command with the reason, unless the caller catches it."""


def marked(state):
    """False for a record from before MARKS: nobody can say which words of its feed were copied, so nothing of it may leave this machine."""
    return not state or state.get("v", 1) >= MARKS


def seen(text):
    """A text as the eye reads it: a letter and its accent are one character, and there are no invisible ones."""
    return text if text.isascii() else INVISIBLE.sub("", unicodedata.normalize("NFKC", text))


def config():
    """keeper/config.json, or nothing when there is none."""
    try:
        return json.loads(CONFIG.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as exc:
        raise Unreadable(f"live/keeper/config.json cannot be read, and it says what must stay out: {exc}") from None


def deny_terms(cfg):
    """(words, phrases) that must stay out."""
    deny = cfg.get("deny") or {}
    words, phrases, path = set(), {seen(p).lower() for p in deny.get("phrases", [])}, ""
    try:
        for path in deny.get("wordsFromDirs", []):
            for n in [p.name for p in Path(path).expanduser().iterdir() if p.is_dir()]:
                words |= {w.lower() for w in re.findall(r"[^\W\d_]{4,}", seen(n)) if w.lower() not in GENERIC}
        path = deny.get("wordsFile")
        for line in Path(path).expanduser().read_text(encoding="utf-8-sig").splitlines() if path else []:
            if line.strip() and not line.startswith("#"):
                (phrases if " " in line.strip() else words).add(seen(line.strip()).lower())
    except (OSError, UnicodeError) as exc:
        raise Unreadable(f"the deny list in live/keeper/config.json names {path}, which cannot be read ({getattr(exc, 'strerror', None) or 'not UTF-8 text'})") from None
    return words, phrases


def _edge(char):
    """Where a denied word may begin or end. Another letter makes another word of it, but a line, a digit, or a capital inside a name does not."""
    if char.isalpha():
        return rf"(?:(?<![^\W\d_])|(?![^\W\d_])|(?<=[{LOWER}])(?=[{UPPER}])|(?<=[{UPPER}])(?=[{UPPER}][{LOWER}]))"
    return r"(?:(?<!\d)|(?!\d))" if char.isdigit() else ""


def deny_rx(cfg):
    """One pattern for all denied terms, or None. The word "acme" is found in ACME, acme_portal and AcmePortal, not in "acmeist". The phrase
    "home page" is found in home-page and "Homepages", too."""
    words, phrases = deny_terms(cfg)
    groups = {("", ""): [r"(?:[^\w•]|_)*".join(map(re.escape, t.split())) for t in sorted(phrases, key=len, reverse=True) if t.strip()]}
    for t in sorted(words, key=len, reverse=True):
        groups.setdefault((_edge(t[0]), _edge(t[-1])), []).append(re.escape(t))
    parts = [f"{a}(?i:{'|'.join(x)}){z}" for (a, z), x in groups.items() if x]
    return re.compile("|".join(parts)) if parts else None


def denied(value, cfg):
    """The denied terms in the text of a value: not in the names of fields, nor in what the tools wrote themselves."""
    rx = deny_rx(cfg)

    def texts(v, key=""):
        if isinstance(v, (dict, list)):
            for k, x in v.items() if isinstance(v, dict) else [(key, x) for x in v]:
                yield from texts(x, k)
        elif isinstance(v, str) and key not in CODES and not OURS.fullmatch(v) or key in NUMBERS and type(v) in (int, float):
            yield str(v)
    return {m[0].lower() for text in texts(value) for form in {text, unquote(text)} for m in rx.finditer(seen(form))} if rx else set()


def hider(cfg):
    """A function that takes the denied terms out of a text, a list or an object before it reaches a file the page reads, or a model. ••• stands
    for the term, x in an id, and a link that holds one is dropped. The files under keeper/ keep the words; they are never served."""
    rx = deny_rx(cfg)
    address = lambda m: "•••" if rx.search(seen(unquote(m[0]))) else m[0]  # %C5%A0 is a letter, too

    def hide(v, key=""):
        if isinstance(v, dict):
            return {k: hide(x, k) for k, x in v.items()}
        if isinstance(v, list):
            return [hide(x, key) for x in v]
        if isinstance(v, str) and key not in CODES and not OURS.fullmatch(v):
            text = ENCODED.sub(address, v)
            if text == v and not rx.search(seen(v)):
                return v
            if key in ("id", "lane"):
                name = rx.sub("x", seen(v))
                return f"x{zlib.crc32(v.encode()):08x}" if rx.search(seen(unquote(name))) else name
            return "" if re.match(r"https?://\S+$", v) else rx.sub("•••", seen(text))
        return "•••" if key in NUMBERS and type(v) in (int, float) and rx.search(str(v)) else v
    return hide if rx else lambda v, key="": v


def zone(tz, cfg):
    """A time zone's name, or its offset from UTC when the name holds a denied word."""
    if not denied(tz, cfg):
        return tz
    try:
        from zoneinfo import ZoneInfo
        off = datetime.now(ZoneInfo(tz)).strftime("%z")
    except Exception:
        off = datetime.now().astimezone().strftime("%z")
    return f"{off[:3]}:{off[3:5]}"


def _ok(value):
    try:
        when(value)
        return True
    except Exception:
        return False


def when(value):
    t = datetime.fromisoformat(str(value).replace("Z", "+00:00"))  # Python 3.9 and 3.10 do not read a Z
    if t.tzinfo is None:
        raise ValueError("no UTC offset")
    return t


EVENT_KEYS = {"id", "time", "lane", "kind", "importance", "chapter", "title", "summary", "why", "ask", "detail", "numbers",
              "links", "images", "causedBy", "state", "supersedes", "updated", "model", "thread", "end", "choices", "raw"}
ID_RE = re.compile(r"[A-Za-z0-9_:%.-]{1,200}")
UNSAFE_ID = re.compile(r"\.\.|%2[ef]|%5c", re.I)


def valid_id(value):
    return isinstance(value, str) and bool(ID_RE.fullmatch(value)) and not UNSAFE_ID.search(value)


def shut(folder, homes):
    """True for a folder that is called private or lies in one. The folders the run works in (homes) are open, wherever they are."""
    here = Path(folder).resolve()
    home = next((h for h in homes if h == here or h in here.parents), None)
    temp = here.parts[1:2] == ("private",) and here.parts[2:3] in (("var",), ("tmp",), ("etc",))  # where macOS keeps /tmp
    return any(p.name.lower() == "private" and not (temp and len(p.parts) == 2) and not (home and (p == home or p in home.parents)) for p in (here, *here.parents))


def private_path(path, root):
    """True when a resolved path passes through a `private` directory (below the root, or anywhere outside it)."""
    p, base = Path(path).resolve(), Path(root).resolve()
    if base in p.parents:
        parts = p.relative_to(base).parts
    else:
        parts = p.parts[1:]
        if parts[:1] == ("private",) and parts[1:2] in (("var",), ("tmp",), ("etc",)):
            parts = parts[2:]
    return any(x.lower() == "private" for x in parts)


def safe_image_path(value):
    if not isinstance(value, str) or not value or any(c.isspace() or ord(c) < 32 for c in value):
        return False
    if any(c in value for c in "\\%?#") or value.startswith(("/", "~")):
        return False
    parsed = urlsplit(value)
    return not parsed.scheme and not parsed.netloc and not any(p.lower() in ("..", "private") for p in value.split("/"))


def choice_label(choice):
    return choice.get("label") if isinstance(choice, dict) else choice


def check(path, cfg=None):
    errors, warnings = [], []
    try:
        cfg = config() if cfg is None else cfg
    except Unreadable as exc:
        return [str(exc)], warnings, None
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except Exception as exc:
        return [f"not valid JSON: {exc}"], warnings, None
    if not isinstance(data.get("events"), list):
        return ["top-level 'events' must be a list"], warnings, data

    blocked = re.compile(BASE_BLOCKED + ("|" + cfg["blockedLinks"] if cfg.get("blockedLinks") else ""), re.I)
    lanes = {l.get("id") for l in data.get("lanes", []) if isinstance(l, dict)}
    chapters = {c.get("id") for c in data.get("chapters", []) if isinstance(c, dict)}
    ids, times, by_id = set(), {}, {}
    for e in data["events"]:
        if isinstance(e, dict) and e.get("id"):
            by_id.setdefault(e["id"], e)
            with contextlib.suppress(Exception):
                times[e["id"]] = when(e.get("time"))
            if e["id"] in ids:
                errors.append(f"duplicate id {e['id']}")
            ids.add(e["id"])

    for e in data["events"]:
        if not isinstance(e, dict):
            errors.append("an event is not an object")
            continue
        eid, kind = e.get("id", "?"), e.get("kind")
        for field in ("id", "time", "lane", "kind", "importance", "title", "summary"):
            if e.get(field) in (None, ""):
                errors.append(f"{eid}: missing {field}")
        try:
            when(e.get("time"))
        except Exception:
            errors.append(f"{eid}: time must be ISO 8601 with a UTC offset")
        if kind not in KINDS:
            errors.append(f"{eid}: unknown kind {kind!r}")
        if e.get("importance") not in (1, 2, 3):
            errors.append(f"{eid}: importance must be 1, 2 or 3")
        if e.get("lane") not in lanes:
            errors.append(f"{eid}: lane {e.get('lane')!r} is not in 'lanes'")
        if e.get("chapter") and e["chapter"] not in chapters:
            errors.append(f"{eid}: chapter {e['chapter']!r} is not in 'chapters'")
        if len(str(e.get("title", "")).split()) > 8:
            errors.append(f"{eid}: title is over 8 words")
        if "\n" in str(e.get("summary", "")):
            errors.append(f"{eid}: summary must be one line")
        for c in e.get("causedBy", []) or []:
            if c not in ids:
                errors.append(f"{eid}: causedBy {c!r} does not exist")
            elif c == eid:
                warnings.append(f"{eid}: causedBy cites itself")
            elif c in times and eid in times and times[c] > times[eid]:
                warnings.append(f"{eid}: causedBy {c} happened later")
        for key in set(e) - EVENT_KEYS:
            warnings.append(f"{eid}: unknown field {key!r}")
        if e.get("supersedes") and e["supersedes"] not in ids:
            errors.append(f"{eid}: supersedes {e['supersedes']!r} does not exist")
        if e.get("state"):
            allowed = STATES.get(kind)
            if not allowed or e["state"] not in allowed:
                errors.append(f"{eid}: state is only for start (running/done/failed) or blocked (open/cleared)")
        if kind == "blocked" and not e.get("ask"):
            warnings.append(f"{eid}: blocked without 'ask' — say what the owner must do")
        if "raw" in e and not (isinstance(e["raw"], list) and all(x in RAW for x in e["raw"])):
            errors.append(f"{eid}: raw must be a list of the fields that hold copied words: {', '.join(RAW)}")
        if "model" in e and not (isinstance(e["model"], str) and 0 < len(e["model"]) <= 32):
            errors.append(f"{eid}: model must be text of 32 characters or fewer")
        if "thread" in e and not valid_id(e["thread"]):
            errors.append(f"{eid}: thread must be a T3 thread id (letters, digits, _ : % . -; up to 200; no .. or encoded slashes)")
        if "end" in e:
            if kind != "start":
                errors.append(f"{eid}: end is only for start events")
            try:
                if when(e["end"]) < when(e.get("time")):
                    warnings.append(f"{eid}: end is before time")
            except Exception:
                errors.append(f"{eid}: end must be ISO 8601 with a UTC offset")
        if "choices" in e:
            c = e["choices"]
            if kind != "blocked":
                errors.append(f"{eid}: choices are only for blocked events")
            if not (isinstance(c, list) and 2 <= len(c) <= 6 and all(isinstance(choice_label(x), str) and 0 < len(choice_label(x)) <= 80 for x in c)):
                errors.append(f"{eid}: choices must be 2 to 6 labels of 80 characters or fewer, as text or {{\"label\", \"image\"}}")
            elif any(isinstance(x, dict) and (set(x) - {"label", "image"} or ("image" in x and not safe_image_path(x["image"]))) for x in c):
                errors.append(f"{eid}: a choice is {{\"label\", \"image\"}} and its image path must stay in the reviewed preview directory")
        for link in e.get("links", []) or []:
            if any(blocked.search(p) for p in (str(link.get("path", "")), unquote(unquote(str(link.get("path", "")))))):
                errors.append(f"{eid}: link {link.get('path')!r} points somewhere the page must not show")
        images = e.get("images", [])
        if not isinstance(images, list):
            errors.append(f"{eid}: images must be a list")
            images = []
        for image in images:
            if not isinstance(image, dict):
                errors.append(f"{eid}: image must be an object")
                continue
            if not safe_image_path(image.get("path")) or (image.get("full") is not None and not safe_image_path(image["full"])):
                errors.append(f"{eid}: image paths must stay in the reviewed preview directory")
            if "caption" in image and not isinstance(image["caption"], str):
                errors.append(f"{eid}: image caption must be text")
        if kind == "sealed" and (e.get("detail") or e.get("numbers") or e.get("links") or e.get("images")):
            errors.append(f"{eid}: a sealed event carries no detail, numbers, links or images")

    starts = sorted(((when(c["start"]), i, c["id"]) for i, c in enumerate(data.get("chapters", []) or [])
                     if isinstance(c, dict) and c.get("id") and c.get("start") and _ok(c["start"])))

    def chapter_of(eid):
        e = by_id.get(eid, {})
        if e.get("chapter"):
            return e["chapter"]
        t = times.get(eid)
        return next((cid for at, _, cid in reversed(starts) if t and at <= t), None)

    for c in data.get("chapters", []) or []:
        if not isinstance(c, dict):
            continue
        cid = c.get("id", "?")
        for key, limit in (("digest", 700), ("outcome", 200)):
            if key in c and not (isinstance(c[key], str) and len(c[key]) <= limit):
                errors.append(f"chapter {cid}: {key} must be text of {limit} characters or fewer")
        if "end" in c:
            try:
                when(c["end"])
            except Exception:
                errors.append(f"chapter {cid}: end must be ISO 8601 with a UTC offset")
        if "keyBeats" in c:
            kb = c["keyBeats"]
            if not (isinstance(kb, list) and len(kb) <= 4 and all(isinstance(x, str) for x in kb)):
                errors.append(f"chapter {cid}: keyBeats must be a list of at most 4 event ids")
                continue
            if len(set(kb)) != len(kb):
                errors.append(f"chapter {cid}: keyBeats has duplicates")
            for x in dict.fromkeys(kb):
                if x not in ids:
                    errors.append(f"chapter {cid}: keyBeats {x!r} does not exist")
                elif chapter_of(x) != cid:
                    errors.append(f"chapter {cid}: keyBeats {x} belongs to another chapter")

    run = data.get("run")
    if run is not None and not isinstance(run, dict):
        errors.append("run must be an object")
    run = run if isinstance(run, dict) else {}
    if "digest" in run and not (isinstance(run["digest"], list) and len(run["digest"]) <= 3 and all(isinstance(x, str) for x in run["digest"])):
        errors.append("run.digest must be a list of at most 3 strings")
    if "t3" in run:
        t = run["t3"]
        if not (isinstance(t, dict) and all(valid_id(t.get(k)) for k in ("env", "thread"))
                and ("base" not in t or isinstance(t["base"], str))):
            errors.append("run.t3 must be {env, thread, base?} with ids of letters, digits, _ : % . - (no .. or encoded slashes)")
    for lane in data.get("lanes", []) or []:
        if isinstance(lane, dict):
            if "thread" in lane and not valid_id(lane["thread"]):
                errors.append(f"lane {lane.get('id')}: thread must be a T3 thread id")
            if "model" in lane and not (isinstance(lane["model"], str) and len(lane["model"]) <= 32):
                errors.append(f"lane {lane.get('id')}: model must be text of 32 characters or fewer")

    best = (data.get("headline") or {}).get("best") or {}
    if best.get("eventId") and best["eventId"] not in ids:
        errors.append(f"headline.best.eventId {best['eventId']!r} does not exist")
    tone = ((data.get("headline") or {}).get("status") or {}).get("tone")
    if tone and tone not in ("good", "warn", "bad", "done"):
        errors.append("headline.status.tone must be good, warn, bad or done")

    for m in data.get("metrics", []) or []:
        if not isinstance(m, dict) or not m.get("name") or m.get("value") is None:
            errors.append(f"metric without name or value: {m!r}")
            continue
        try:
            when(m.get("time"))
        except Exception:
            errors.append(f"metric {m['name']!r}: time must be ISO 8601 with a UTC offset")

    hits = ()
    try:
        hits = denied(data, cfg)
    except Unreadable as exc:
        errors.append(str(exc))
    if hits:
        errors.append(f"{len(hits)} denied term(s) appear in the feed (deny list in keeper/config.json); rewrite with codes or counts")
    return errors, warnings, data


def install(src):
    tmp = TARGET.with_suffix(".json.tmp")
    tmp.write_bytes(Path(src).read_bytes())
    os.replace(tmp, TARGET)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    src = Path(args[0]) if args else TARGET
    errors, warnings, _ = check(src)
    for w in warnings:
        print("warn:", w)
    if errors:
        for e in errors:
            print("error:", e)
        print(f"FAIL {src} ({len(errors)} errors)")
        sys.exit(1)
    print(f"OK {src}")
    if "--install" in sys.argv and src.resolve() != TARGET:
        install(src)
        print(f"installed -> {TARGET}")


if __name__ == "__main__":
    main()
