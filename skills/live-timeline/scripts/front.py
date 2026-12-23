#!/usr/bin/env python3
"""Change what the Overview says: check a patch, put the pictures it uses on the page, install live/front.json atomically.

  python3 live/front.py --patch live/keeper/front.json    # apply a patch (or JSON on stdin)
  python3 live/front.py --show                            # what the Overview says now, short
  python3 live/front.py --check                           # check the installed file

A patch holds only what changes: {"by", "lenses", "hero", "outlook", "calls", "blocks", "captions", "remove", "order"}. hero and outlook merge key by
key (null removes a key), calls and blocks merge by id, "remove" takes block and call ids (so does a block sent with "type": null), "order" lists
block ids first to last.
Fields and block types: live/FRONT.md. Nothing is installed when a check fails; --lenient drops the bad parts and installs the rest.
"""
import argparse
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
import validate  # noqa: E402
import vault  # noqa: E402

FRONT, HISTORY = HERE / "front.json", HERE / "keeper" / "front-history.jsonl"
PUSHED = ("further", "fixed", "new", "kept", "waiting", "pending", "not", "skip")  # skip: a message with nothing to follow, such as "thanks"
PHASES = ("starting", "building", "steady", "finishing", "waiting", "quiet", "done")
AUTO = ("calls", "made", "lanes", "chapters")  # sections the page fills itself; list one in blocks only to place it
ID = re.compile(r"[A-Za-z][\w-]{0,39}")
OWN = re.compile(r"live/front/[\w-]+\.html")


# Small checks. Each returns a list of problems, so a model gets all of them at once.
def text(limit, need=False):
    def check(v, path, _):
        if v is None or v == "":
            return [f"{path}: missing"] if need else []
        if not isinstance(v, str):
            return [f"{path}: must be text"]
        return [f"{path}: {len(v)} characters, at most {limit}"] if len(v) > limit else []
    check.limit = limit
    return check


def value(need=False):
    def check(v, path, _):
        if v is None or v == "":
            return [f"{path}: missing"] if need else []
        return [] if isinstance(v, (int, float)) or (isinstance(v, str) and len(v) <= 40) else [f"{path}: a number or a short text"]
    return check


def one(*allowed):
    return lambda v, path, _: [] if v is None or v in allowed else [f"{path}: {v!r}, use {', '.join(map(str, allowed))}"]


def pic(need=False):
    def check(v, path, known):
        if v in (None, ""):
            return [f"{path}: missing"] if need else []
        return [] if v in known else [f"{path}: no backed-up file {v!r} (see live/vault.py list)"]
    check.file = not need
    return check


def pics(least=1, most=24):
    def check(v, path, known):
        v = v if isinstance(v, list) else [v] if v else []
        out = [f"{path}: needs {least} to {most} ids"] if not least <= len(v) <= most else []
        return out + [e for i, x in enumerate(v) for e in pic(True)(x, f"{path}[{i}]", known)]
    check.files = most
    return check


def rows(least, most, **fields):
    def check(v, path, known):
        if v is None and not least:
            return []
        if not isinstance(v, list) or not least <= len(v) <= most:
            return [f"{path}: needs a list of {least} to {most}"]
        out = []
        for i, x in enumerate(v):
            out += obj(x, f"{path}[{i}]", known, fields)
        return out
    check.fields, check.most = fields, most
    return check


def nest(**fields):
    def check(v, path, known):
        return [] if v is None else obj(v, path, known, fields)
    check.fields = fields
    return check


def obj(v, path, known, fields):
    if not isinstance(v, dict):
        return [f"{path}: must be an object"]
    out = [f"{path}: unknown field {k!r}; use {', '.join(fields)}" for k in v if k not in fields]
    for k, check in fields.items():
        out += check(v.get(k), f"{path}.{k}", known)
    return out


def flag(v, path, _):
    return [] if v is None or isinstance(v, bool) else [f"{path}: true or false"]


def when(v, path, _):
    return [] if v is None or validate._ok(v) else [f"{path}: ISO time with an offset"]


def link(v, path, _):
    if not isinstance(v, str) or not re.fullmatch(r"https://[^\s\"'<>]{3,300}", v):
        return [f"{path}: an https link"]
    host = (urlsplit(v).hostname or "").lower()
    own = "." not in host or host.endswith((".ts.net", ".local", ".internal", ".lan", ".test")) or re.fullmatch(r"[\d.]+|.*:.*", host)
    return [f"{path}: {host} only works on the owner's own network"] if own else []


def number(v, path, _):
    return [] if v is None or (isinstance(v, (int, float)) and not isinstance(v, bool)) else [f"{path}: a number"]


def strings(least, most, limit):
    return lambda v, path, _: [] if (v is None and not least) or (isinstance(v, list) and least <= len(v) <= most and all(isinstance(x, str) and len(x) <= limit for x in v)) \
        else [f"{path}: a list of {least} to {most} texts, {limit} characters each at most"]


HERO = {"name": text(40), "media": pics(0, 7), "headline": text(110), "lede": text(420),
        "facts": rows(0, 5, value=value(True), label=text(60, True), **{"from": value()}), "links": rows(0, 5, label=text(40, True), url=link)}
WAY = {"get": text(260), "skip": text(260), "cost": text(260), "say": text(900), "minutes": number}
OUTLOOK = {"phase": one(*PHASES), "low": number, "high": number, "at": when, "why": text(420), "heading": text(300), "advice": one("run", "box", "wrap", "steer"),
           "left": rows(0, 12, text=text(120, True), state=one("done", "doing", "next", "maybe")),
           "options": nest(run=nest(**WAY), box=nest(**WAY), wrap=nest(**WAY), steer=rows(0, 3, why=text(200, True), say=text(900, True)))}
CALL = {"id": text(40, True), "at": when, "said": text(240), "did": text(420), "pushed": one(*PUSHED), "proof": pic(), "before": pic(), "after": pic(),
        "fact": nest(**{"from": value(), "to": value(True), "label": text(60, True)}), "updated": when}
COMMON = {"id": text(40, True), "type": text(20, True), "title": text(120), "note": text(620), "at": when, "nav": text(24), "wide": flag, "lens": text(20), "updated": when}
TYPES = {
    "moment": {"media": pics(1, 7)},
    "watch": {"media": pics(1, 3)},
    "gallery": {"media": pics(2, 24)},
    "compare": {"before": pic(True), "after": pic(True), "labels": strings(0, 2, 30), "view": one("slide", "side")},
    "evolution": {"frames": rows(2, 12, media=pic(True), label=text(50, True), note=text(200), at=when)},
    "numbers": {"items": rows(1, 8, label=text(80, True), to=value(True), unit=text(12), better=one("up", "down"), note=text(160), **{"from": value()})},
    "trend": {"metric": text(80), "points": rows(0, 60, x=value(), at=when, y=number, label=text(60)), "unit": text(12), "better": one("up", "down"),
              "target": nest(y=number, label=text(40))},
    "decision": {"options": rows(2, 6, label=text(70, True), note=text(220), media=pic(), chosen=flag), "why": text(420), "effect": text(420), "by": text(40)},
    "hunt": {"symptom": text(320, True), "suspects": rows(0, 8, text=text(140, True), verdict=one("cause", "part", "cleared", "unknown"), how=text(200)),
             "cause": text(420), "fix": text(420), "proof": text(420), "media": pic()},
    "diagram": {"nodes": rows(2, 24, id=text(30, True), label=text(60, True), group=text(30), state=one("new", "changed", "gone", "same"), note=text(200)),
                "edges": rows(0, 48, label=text(26), state=one("new", "changed", "gone", "same"), **{"from": text(30, True), "to": text(30, True)}),
                "beforeLabel": text(20), "afterLabel": text(20)},
    "steps": {"steps": rows(2, 8, title=text(60, True), note=text(200), media=pic(), state=one("done", "doing", "next"))},
    "table": {"cols": strings(2, 7, 40), "rows": lambda v, p, _: [] if isinstance(v, list) and 1 <= len(v) <= 30 and all(isinstance(r, list) and all(isinstance(c, (str, int, float)) for c in r) for r in v)
              else [f"{p}: a list of 1 to 30 rows, each a list of texts or numbers"], "best": lambda v, p, _: [] if v is None or isinstance(v, list) and all(isinstance(i, int) for i in v) else [f"{p}: row numbers from 0"]},
    "code": {"file": text(80), "before": text(2400), "after": text(2400, True), "lang": text(20)},
    "open": {"items": rows(1, 12, text=text(240, True), kind=one("risk", "todo", "ask", "unknown"))},
    "html": {"src": lambda v, p, _: [] if isinstance(v, str) and OWN.fullmatch(v) and (HERE.parent / v).is_file() else [f"{p}: an existing live/front/<name>.html"], "height": number},
}


def load():
    """The Overview, or an empty one before the first patch. A damaged one stops the work, because the next patch would write over it."""
    try:
        return validate.kept(FRONT) or {"v": 1}
    except validate.Unreadable as exc:
        raise validate.Unreadable(f"{exc}. Repair it, or move it away and start the Overview anew; keeper/front-history.jsonl has every patch") from None


def now():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def known_ids():
    ids = {i["id"] for i in vault.load()["items"]}
    try:
        ids |= {i["id"] for i in json.loads(vault.PUBLIC.read_text(encoding="utf-8"))["items"]}
    except (OSError, ValueError, KeyError):
        pass
    return ids


def check_block(b, known):
    if not isinstance(b, dict):
        return ["blocks: each one is an object"]
    kind, path = b.get("type"), f"block {b.get('id', '?')!s:.40}"
    if kind in AUTO:
        return obj(b, path, known, COMMON)
    if kind not in TYPES:
        return [f"{path}: unknown type {kind!r}; use {', '.join([*TYPES, *AUTO])}"]
    out = obj(b, path, known, {**COMMON, **TYPES[kind]})
    if not b.get("title"):
        out.append(f"{path}.title: missing; say what it shows, as a finding")
    if not ID.fullmatch(str(b.get("id") or "")):
        out.append(f"{path}.id: letters, digits, - and _, starting with a letter")
    if kind == "trend" and not b.get("metric") and len(b.get("points") or []) < 2:
        out.append(f"{path}: needs a metric name from the feed, or two points")
    if kind == "table" and not out and any(len(r) != len(b["cols"]) for r in b["rows"]):
        out.append(f"{path}.rows: every row needs {len(b['cols'])} cells")
    if kind == "diagram" and not out:
        ids = {n["id"] for n in b["nodes"]}
        out += [f"{path}.edges: no node {x!r}" for e in b.get("edges") or [] for x in (e["from"], e["to"]) if x not in ids]
    if kind == "decision" and not out and sum(bool(o.get("chosen")) for o in b["options"]) > 1:
        out.append(f"{path}.options: mark one as chosen")
    return out


def check(front, known=None):
    """Every problem in a whole front.json."""
    known = known_ids() if known is None else known
    out = obj(front.get("hero") or {}, "hero", known, HERO) + obj(front.get("outlook") or {}, "outlook", known, OUTLOOK)
    out += turned(front.get("outlook") or {})
    for i, c in enumerate(front.get("calls") or []):
        out += obj(c, f"call {c.get('id', i) if isinstance(c, dict) else i}", known, CALL)
    for b in front.get("blocks") or []:
        out += check_block(b, known)
    return out + denied(front)


def denied(front):
    own = [HERE.parent / b["src"] for b in front.get("blocks") or [] if isinstance(b, dict) and b.get("type") == "html" and OWN.fullmatch(str(b.get("src")))]
    hits = validate.denied([front, *(p.read_text(encoding="utf-8", errors="replace") for p in own if p.is_file())], validate.config())
    return [f"{len(hits)} denied term(s) (deny list in keeper/config.json); say it without them"] if hits else []


def hidden(front):
    """The Overview without denied words, nor a link that held one."""
    out = validate.hider(validate.config())(front)
    if (out.get("hero") or {}).get("links"):
        out["hero"]["links"] = [x for x in out["hero"]["links"] if x.get("url")]
    return out


def turned(o):
    """What is wrong with a range, also when a patch sends only one end of it."""
    both = isinstance(o.get("low"), (int, float)) and isinstance(o.get("high"), (int, float))
    return ["outlook: low and high are minutes from now, low below high"] if both and not 0 < o["low"] < o["high"] else []


def merge(old, new):
    out = dict(old or {})
    for k, v in new.items():
        if v is None:
            out.pop(k, None)
        else:
            out[k] = v
    return out


def cut(s, limit):
    """The sentences that fit, or the words."""
    if len(s) <= limit:
        return s
    head = s[:limit]
    stop = max(head.rfind(x) for x in (". ", "? ", "! "))
    return head[:stop + 1] if stop > limit * .5 else head[:limit - 1].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"


def fit(v, fields, known, notes, path):
    """For --lenient: repair what a small model gets wrong by a little. Long text is cut, extra rows, unknown fields and unknown files go."""
    if not isinstance(v, dict):
        return v
    out = {}
    for k, x in v.items():
        check = fields.get(k)
        if check is None:
            notes.append(f"{path}: no field {k!r}")
            continue
        if isinstance(x, str) and len(x) > getattr(check, "limit", len(x)):
            x = cut(x, check.limit)
        elif hasattr(check, "files") and x is not None:
            x = [i for i in (x if isinstance(x, list) else [x]) if isinstance(i, str) and i in known][:check.files]
        elif getattr(check, "file", False) and not (isinstance(x, str) and x in known):
            x = None
        elif hasattr(check, "fields"):
            must = [n for n, c in check.fields.items() if getattr(c, "file", None) is False]  # a frame without its picture is no frame
            x = [fit(i, check.fields, known, notes, f"{path}.{k}") for i in x if all(isinstance(i, dict) and i.get(n) in known for n in must)][:check.most] if isinstance(x, list) \
                else fit(x, check.fields, known, notes, f"{path}.{k}")
        out[k] = x
    return out


def used(front):
    """Every media id the Overview refers to."""
    out = []

    def walk(v, key=""):
        if isinstance(v, dict):
            for k, x in v.items():
                walk(x, k)
        elif isinstance(v, list):
            for x in v:
                walk(x, key)
        elif key in ("media", "proof", "before", "after") and isinstance(v, str) and re.fullmatch(r"a\d{3,}", v):
            out.append(v)
    walk(front)
    return list(dict.fromkeys(out))


def apply(patch, lenient=False, by=None):
    """(errors, notes). Installs unless there are errors; lenient drops each bad call, block or section and says so."""
    if not isinstance(patch, dict):
        return ["a patch is a JSON object"], []
    known, front, notes, errors, t = known_ids(), load(), [], [], now()
    odd = set(patch) - {"v", "by", "asOf", "lenses", "hero", "outlook", "calls", "blocks", "captions", "remove", "order", "told", "nothing"}
    if odd:
        (notes if lenient else errors).append(f"{'ignored' if lenient else 'no field of the Overview'}: {', '.join(sorted(map(str, odd)))}")

    def keep(problems, what):
        if problems and lenient:
            notes.append(f"left out {what}: " + "; ".join(problems[:4]))
        elif problems:
            errors.extend(problems)
        return not problems

    for name, rules in (("hero", HERO), ("outlook", OUTLOOK)):
        if lenient and isinstance(patch.get(name), dict):
            patch = {**patch, name: fit(patch[name], rules, known, notes, name)}
        if name in patch:
            merged = merge(front.get(name), patch[name]) if isinstance(patch[name], dict) else {}
            if name == "outlook" and isinstance(patch[name], dict) and ("low" in patch[name] or "high" in patch[name]):
                merged["at"] = t
            if lenient and name == "outlook" and turned(merged):  # the words still hold
                notes.append(f"left out the range: {turned(merged)[0]}")
                merged = {k: v for k, v in merged.items() if k not in ("low", "high", "at")}
            if keep(obj(merged, name, known, rules) or (turned(merged) if name == "outlook" else []), name):
                front[name] = merged
    calls = {c["id"]: c for c in front.get("calls") or []}
    for c in patch.get("calls") or []:
        c = fit(c, CALL, known, notes, "call") if lenient else c
        merged = merge(calls.get(c.get("id")), c) if isinstance(c, dict) else c
        if keep(obj(merged, f"call {c.get('id') if isinstance(c, dict) else '?'}", known, CALL), "a call"):
            calls[merged["id"]] = {**merged, "updated": t}
    front["calls"] = list(calls.values())
    blocks, gone = {b["id"]: b for b in front.get("blocks") or []}, set(patch.get("remove") or [])
    for b in patch.get("blocks") or []:
        if isinstance(b, dict) and "type" in b and b["type"] is None:  # null removes, as it does for a key
            gone.add(b.get("id"))
            continue
        old = blocks.get(b.get("id")) if isinstance(b, dict) else None
        b = fit(b, {**COMMON, **TYPES.get(b.get("type") or (old or {}).get("type"), {})}, known, notes, f"block {b.get('id')}") if lenient and isinstance(b, dict) else b
        merged = merge(old if old and old.get("type") == b.get("type", old.get("type")) else None, b) if isinstance(b, dict) else b
        if keep(check_block(merged, known), f"block {b.get('id') if isinstance(b, dict) else '?'}"):
            blocks[merged["id"]] = {**merged, "at": (old or {}).get("at") or merged.get("at") or t, "updated": t}
    missing = gone - set(blocks) - set(calls)
    if missing:
        notes.append(f"nothing to remove for {', '.join(sorted(map(str, missing)))}")
    front["calls"] = [c for c in front["calls"] if c["id"] not in gone]
    for i in patch.get("order") or []:
        if i in AUTO and i not in blocks:
            blocks[i] = {"id": i, "type": i}
    listed = [i for i in patch.get("order") or [] if i in blocks and i not in gone]
    front["blocks"] = [blocks[i] for i in dict.fromkeys([*listed, *blocks]) if i not in gone]
    if isinstance(patch.get("captions"), dict):
        good = {k: v.strip() for k, v in patch["captions"].items() if k in known and isinstance(v, str) and 0 < len(v.strip()) <= 90}
        keep([f"captions.{k}: 1 to 90 characters for a backed-up file" for k in patch["captions"] if k not in good], "a caption")
        front["captions"] = {**(front.get("captions") or {}), **good}
    if isinstance(patch.get("lenses"), list):
        front["lenses"] = [str(x)[:20] for x in patch["lenses"]][:5]
    if isinstance(patch.get("told"), dict):
        front["told"] = patch["told"]
    front.update(v=1, asOf=patch["asOf"] if validate._ok(patch.get("asOf")) else t, **({"by": str(patch.get("by") or by)[:60]} if patch.get("by") or by else {}))
    if lenient:  # the answer of a model that was not told which words must stay out
        front = hidden(front)
    errors += denied(front)
    if errors:
        return errors, notes
    m = vault.load()
    if m["items"]:
        try:
            ready = {i["id"] for i in vault.refresh(m, want=used(front), auto=(validate.config().get("record") or {}).get("show", 24), need=() if lenient else used(patch))}
        except vault.Lost as exc:
            return [f"{exc}: could not be prepared for the page, so nothing was changed. Is ffmpeg installed, and does the file play?"], notes
        lost = [i for i in used(front) if i not in ready]
        if lost:
            notes.append(f"not on the page, because it could not be prepared: {', '.join(lost)}")
    validate.put(FRONT, json.dumps(front, ensure_ascii=False, indent=1) + "\n")
    HISTORY.parent.mkdir(parents=True, exist_ok=True)
    with validate.own(HISTORY, encoding="utf-8") as f:
        f.write(json.dumps({"t": t, "patch": patch}, ensure_ascii=False) + "\n")
    return [], notes


def show(front=None):
    """The Overview in a few lines: enough for a model to change it without reading the whole file."""
    f = load() if front is None else front
    h, o = f.get("hero") or {}, f.get("outlook") or {}
    out = [f"as of {f.get('asOf', 'never')}, by {f.get('by', 'nobody')}; work: {', '.join(f.get('lenses') or []) or 'not set'}",
           f"hero: {h.get('name', '(no name)')} | {h.get('headline', '(none)')} | {h.get('lede', '')} | media {h.get('media')} | facts " + "; ".join(f"{x.get('from', '')}→{x['value']} {x['label']}" if x.get("from") else f"{x['value']} {x['label']}" for x in h.get("facts") or []),
           f"outlook: {o.get('phase', '-')} {o.get('low', '')}-{o.get('high', '')} min; {o.get('why', '')} | heading: {o.get('heading', '')} | left: "
           + "; ".join(f"[{x.get('state', 'next')}] {x['text']}" for x in o.get("left") or [])]
    for c in f.get("calls") or []:
        out.append(f"call {c['id']}: {c.get('pushed', '?')} | said: {c.get('said', '')} | did: {c.get('did', '')} | proof {c.get('proof') or c.get('after') or '-'}")
    for b in f.get("blocks") or []:
        out.append(f"block {b['id']} ({b['type']}): {b.get('title', '')}")
    return "\n".join(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--patch", help="patch file; without it the patch is read from stdin")
    ap.add_argument("--lenient", action="store_true", help="install the good parts and say what was left out")
    ap.add_argument("--show", action="store_true")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    if a.show:
        return print(show())
    if a.check:
        problems = check(load())
        print("\n".join(["error: " + p for p in problems]) or f"OK {FRONT}")
        sys.exit(1 if problems else 0)
    try:
        patch = json.loads(Path(a.patch).read_text(encoding="utf-8") if a.patch else sys.stdin.read())
    except (OSError, ValueError) as exc:
        sys.exit(f"error: no usable patch: {exc}")
    import record
    with record.alone():  # the watcher may be in the middle of a pass
        errors, notes = apply(patch, a.lenient)
    for n in notes:
        print("note:", n)
    if errors:
        print("\n".join("error: " + e for e in errors))
        sys.exit("nothing installed")
    print(f"installed; {len(used(load()))} files used on the page")


if __name__ == "__main__":
    main()
