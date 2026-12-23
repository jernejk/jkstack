#!/usr/bin/env python3
"""One cheap, read-only pass over the sources in keeper/config.json: print only what changed since the last pass.

  python3 live/collect.py             # new lines per source, T3 thread activity, pending approvals, quiet lanes
  python3 live/collect.py --wait 20m  # nothing new? block here (checks every 15 s) until something changes or 20 m pass
  python3 live/collect.py --reset     # forget the cursor (next pass prints each source's tail)
  python3 live/collect.py --mark      # read everything silently and commit, so the first pass starts after the seed

The cursor is staged: a pass writes keeper/draft.json then keeper/state.next.json, both stamped with one batch id, and patch.py
commits the cursor once the patch installs (a draft stays pending until a patch sends {"draft": true}), so running this
twice without a patch shows the same lines again.
While that draft is pending a new pass refuses to stage (`PENDING draft …`), so no beat is skipped.
--mark and --reset write keeper/state.json directly.
Config "leadLog": "LEAD-LOG.md" hands that file to ingest.py: its new lines come back as a compact draft (keeper/draft.json)
for patch.py {"draft": true, "fill": {...}} instead of raw text, and it is left out of the raw sources.
--wait counts a changed source, a staged draft, a stale status, or (when "t3" is configured) a thread that updated or a new
approval request as something new; it prints `QUIET for N min: nothing new. NEXT send {}.` on timeout.
Output stays near `maxChars` (config, default 8000): a source that doesn't fit is held whole for the next pass, never dropped.
Files matched by "statOnly" globs are never read, even when "sources" or "leadLog" also names them (statOnly wins; a lead log
caught by statOnly is reported as a CONFIG conflict): a pass reports only that one appeared, changed size or went away.
For --wait a statOnly file that appears or goes away is news; a change of size or time alone is not, or a growing log would
wake it at every check (watch another agent's big outputs for "landed" without diffing them).
--state-out PATH is the older cursor flow: keeper/state.json is never written (not by --reset or --mark either) and the new
cursor goes only to PATH (no lead log); patch.py doesn't commit it, the keeper moves PATH over state.json after the patch.
Files matched by "statOnly" are compared by file identity (device and inode, symlinks followed), so a symlink to one, the
file a statOnly symlink points to, a hard link, or another case of the name on a case-insensitive volume is metadata-only too.
--state-out PATH that is keeper/state.json itself (by identity when it exists, so another case or a link counts) is a
configuration error: nothing is written.
It ends with a NEXT line listing what this cycle's single patch must cover, and flags a stale headline status.
"""
import contextlib
import glob
import hashlib
import json
import os
import re
import secrets
import sqlite3
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
import ingest  # noqa: E402
import validate  # noqa: E402

STATE = HERE / "keeper" / "state.json"
STAGED = HERE / "keeper" / "state.next.json"
DRAFT = HERE / "keeper" / "draft.json"
CONFIG = HERE / "keeper" / "config.json"


def load_config():
    return json.loads(CONFIG.read_text()) if CONFIG.exists() else {}


def load_state():
    try:
        return json.loads(STATE.read_text())
    except (OSError, ValueError):
        return {}


def lead_problem(path, key, cfg):
    user = [x.lower() for x in cfg.get("exclude", [])]
    real, base = path.resolve(), ROOT.resolve()
    rkey = str(real.relative_to(base)) if base in real.parents else str(real)
    if path.is_symlink():
        return "is a symlink"
    if validate.private_path(path, ROOT):
        return "resolves into a private folder"
    if any(x in "/" + key.lower() for x in user + ["/private/"]) or any(x in "/" + rkey.lower() for x in user):
        return "matches an exclude"
    return ""


def t3_dbs():
    home = Path(os.environ.get("T3CODE_HOME") or Path.home() / ".t3").expanduser()
    return [home / "userdata/statev2.sqlite", home / "userdata/state.sqlite"]


def lead_path(cfg):
    spec = cfg.get("leadLog")
    if not spec:
        return None
    p = Path(spec).expanduser()
    return p if p.is_absolute() else ROOT / spec


def lead_log(cfg, say=False):
    """(key, path) of the usable lead log, or None. With say, print why it is skipped or what in the config conflicts with it."""
    if cfg.get("leadLog") is not None and not isinstance(cfg.get("leadLog"), str):
        if say:
            print('CONFIG "leadLog" must be a file path; no lead log is read')
        return None
    path = lead_path(cfg)
    if not path or not path.is_file():
        return None
    key = str(path.relative_to(ROOT)) if ROOT in path.parents else str(path).replace(str(Path.home()), "~")
    why = lead_problem(path, key, cfg)
    if why:
        if say:
            print(f"SKIPPED lead log: {key} {why}")
        return None
    me = identity(path)
    if me is None or me in stat_only_ids(cfg):
        if say and me is not None:
            print(f'CONFIG lead log {key} also matches "statOnly", which wins: it is not read. Take it out of "statOnly".')
        return None
    if say and me in {identity(p) for _, p in matches(cfg, "sources")}:
        print(f'CONFIG lead log {key} also matches "sources": it is read once, as the lead log. Take it out of "sources".')
    return key, path


def new_lines(lines, prev):
    seen = Counter(prev.get("h", []))
    new = []
    for i, l in enumerate(lines):
        h = hashlib.sha1(l.encode()).hexdigest()[:16]
        if seen[h]:
            seen[h] -= 1
        elif l.strip():
            new.append((l, i))
    return new


def globbed(cfg, field):
    """(key, path, real path) for every hit of one config glob list, unfiltered."""
    for pattern in cfg.get(field, []):
        p = Path(pattern).expanduser()
        base = p if p.is_absolute() else ROOT / pattern
        for hit in sorted(glob.glob(str(base), recursive=True)):
            path = Path(hit)
            key = str(path.relative_to(ROOT)) if ROOT in path.parents else str(path).replace(str(Path.home()), "~")
            try:
                real = path.resolve()
            except (OSError, RuntimeError):
                continue
            yield key, path, real


def identity(path):
    """(st_dev, st_ino) of a file, symlinks followed, or None: the same file however it is spelt, cased or linked."""
    try:
        st = os.stat(path)
    except OSError:
        return None
    return st.st_dev, st.st_ino


def matches(cfg, field):
    """Files one config glob list matches, one entry per file (two globs, ./, another case or a link never give a second)."""
    found, seen = [], set()
    for key, path, real in globbed(cfg, field):
        me = identity(path)
        if me and me not in seen and path.is_file() and not lead_problem(path, key, cfg) and HERE not in real.parents:
            seen.add(me)
            found.append((key, path))
    return found


def stat_only(cfg):
    """statOnly matches to report on (a file that appeared, changed size or went away)."""
    return matches(cfg, "statOnly")


def stat_only_ids(cfg):
    """File identities of every statOnly hit, symlinks and all: a file with one of these identities is metadata-only, however
    "sources" or "leadLog" name it (a symlink either way round, a hard link, or another case on a case-insensitive volume)."""
    return {me for _, path, _ in globbed(cfg, "statOnly") if (me := identity(path))}


def sources(cfg):
    """Content sources: "sources" matches minus every statOnly match and the lead log (both by file identity)."""
    lead = lead_path(cfg) if isinstance(cfg.get("leadLog"), str) else None
    skip = stat_only_ids(cfg) | ({identity(lead)} - {None} if lead else set())
    return [(k, p) for k, p in matches(cfg, "sources") if identity(p) not in skip]


def stat_pass(cfg, old, state):
    """statOnly globs: say a file appeared, changed size or went away; never read it.
    For --wait only an arrival or a removal is news: a growing file would wake it every check."""
    watched = stat_only(cfg)
    before = old.get("stat")
    if not watched and not before:
        return
    state["stat"], lines = {}, []
    for key, path in watched:
        try:
            st = path.stat()
        except OSError:
            continue
        state["stat"][key] = {"mtime_ns": st.st_mtime_ns, "size": st.st_size}
        prev = (before or {}).get(key)
        if prev is None:
            lines.append(f"  {'exists' if before is None else 'new':<8} {key}  {st.st_size:,} bytes")
        elif (prev["mtime_ns"], prev["size"]) != (st.st_mtime_ns, st.st_size):
            lines.append(f"  changed  {key}  {prev['size']:,} -> {st.st_size:,} bytes")
    lines += [f"  gone     {key}" for key in sorted(set(before or {}) - set(state["stat"]))]
    if lines:
        print(f"\nFILES size only · {len(watched)} watched · {len(lines)} to report")
        print("\n".join(lines))


def jsonl_line(line, drop):
    try:
        row = json.loads(line)
    except ValueError:
        return line
    if isinstance(row, dict):
        row = {k: v for k, v in row.items() if k not in drop}
    return json.dumps(row, ensure_ascii=False)[:600]


def clip(line, limit=400):
    """Shorten a long line but keep every [tag] after the cut: tags carry images, metrics and status."""
    if len(line) <= limit:
        return line
    cut = limit
    opened = line.rfind("[", 0, cut)
    if opened != -1 and line.find("]", opened) >= cut:
        cut = opened
    tags = re.findall(r"\[[^\[\]]{1,300}\]", line[cut:])
    return line[:cut].rstrip() + " …" + "".join(" " + t for t in tags)


def t3_rows(cfg):
    """(watched {thread: (title, updated)}, pending [(thread, kind, created)]) or None when no state db is readable."""
    spec = cfg.get("t3") or {}
    if not (spec.get("root") or spec.get("titles")):
        return {}, []
    for db in ([Path(spec["db"]).expanduser()] if spec.get("db") else t3_dbs()):
        if not db.exists():
            continue
        try:
            con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=2)
            con.execute("PRAGMA query_only=ON")
            rows = con.execute("SELECT thread_id, title, updated_at, payload_json FROM orchestration_v2_projection_threads "
                               "WHERE deleted_at IS NULL AND archived_at IS NULL").fetchall()
        except sqlite3.Error:
            continue
        root, titles = spec.get("root"), [t.lower() for t in spec.get("titles", [])]
        mine = {}
        for tid, title, updated, payload in rows:
            try:
                lineage = (json.loads(payload or "{}").get("lineage") or {})
            except ValueError:
                lineage = {}
            if (root and (tid == root or lineage.get("rootThreadId") == root)) or any(t in (title or "").lower() for t in titles):
                mine[tid] = (title, updated)
        pending = []
        if mine:
            marks = ",".join("?" * len(mine))
            try:
                pending = con.execute(f"SELECT thread_id, kind, created_at FROM orchestration_v2_projection_runtime_requests "
                                      f"WHERE status='pending' AND thread_id IN ({marks})", list(mine)).fetchall()
            except sqlite3.Error:
                pending = []
        con.close()
        return mine, pending
    return None


def t3(cfg, old):
    spec = cfg.get("t3") or {}
    if not (spec.get("root") or spec.get("titles")):
        return {}, []
    found = t3_rows(cfg)
    if found is None:
        print("\nT3 THREADS unavailable (no readable state db)")
        return None
    mine, pending = found
    now = datetime.now(timezone.utc)
    quiet_min = spec.get("quietAfterMin", 30)
    changed, quiet = [], []
    for tid, (title, updated) in mine.items():
        if old.get(tid) != updated:
            changed.append(f"{updated}  {title}")
        try:
            age = (now - datetime.fromisoformat(updated.replace("Z", "+00:00"))).total_seconds() / 60
        except (ValueError, AttributeError):
            continue
        if age > quiet_min:
            quiet.append(f"{int(age)} min  {title}")
    print(f"\nT3 THREADS {len(mine)} watched · {len(changed)} active since last pass")
    for line in sorted(changed):
        print("  active ", line)
    for tid, kind, created in pending:
        print(f"  WAITING ON APPROVAL since {created}  [{kind}]  {mine[tid][0]}")
    for line in sorted(quiet):
        print("  quiet  ", line)
    return {tid: u for tid, (_, u) in mine.items()}, [f"{t}|{c}" for t, _, c in pending]


def stale_status(cfg, newest=None):
    try:
        data = json.loads((HERE / "events.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    status = (data.get("headline") or {}).get("status") or {}
    if (data.get("run") or {}).get("done") or status.get("tone") == "done":
        return ""
    try:
        age = (datetime.now(timezone.utc) - datetime.fromisoformat(status["asOf"].replace("Z", "+00:00"))).total_seconds() / 60
    except (KeyError, TypeError, ValueError, AttributeError):
        age = None
    limit = cfg.get("statusStaleMin", 20)
    if age is not None and age < limit:
        return ""
    if age is not None and newest is not None and newest <= datetime.fromisoformat(status["asOf"].replace("Z", "+00:00")).timestamp():
        return ""
    said = f"{status.get('tone', '')}: {status.get('text', '')}" + (f" · {status['note']}" if status.get("note") else "")
    return (f"STATUS set {int(age)} min ago" if age is not None else "STATUS never dated") + \
        f" ({said}). Still true? Send headline.status again, corrected or as is."


def duration(text):
    m = re.fullmatch(r"(\d+)\s*([smh])", text.strip())
    if not m:
        raise SystemExit("--wait takes a duration like 90s, 20m or 1h")
    return int(m[1]) * {"s": 1, "m": 60, "h": 3600}[m[2]]


def said(seconds):
    return f"{seconds} s" if seconds < 120 else f"{seconds // 3600} h" if seconds % 3600 == 0 else f"{round(seconds / 60)} min"


def something_new(cfg, committed):
    if DRAFT.exists():
        return True
    lead = lead_log(cfg)
    newest = None
    for key, path in ([lead] if lead else []) + sources(cfg):
        try:
            st = path.stat()
        except OSError:
            continue
        newest = max(newest or 0, st.st_mtime)
        prev = committed.get("files", {}).get(key, {})
        if prev.get("mtime_ns") != st.st_mtime_ns or prev.get("size") != st.st_size:
            return True
    if {k for k, _ in stat_only(cfg)} != set(committed.get("stat") or {}):
        return True  # a statOnly file appeared or went away
    found = t3_rows(cfg)
    if found:
        mine, pending = found
        if any(committed.get("threads", {}).get(tid) != u for tid, (_, u) in mine.items()):
            return True
        if sorted(f"{t}|{c}" for t, _, c in pending) != sorted(committed.get("pending", [])):
            return True
    return bool(stale_status(cfg, newest))


def batch_of(path):
    try:
        return json.loads(path.read_text(encoding="utf-8")).get("batch")
    except (OSError, ValueError, AttributeError):
        return None


def recover():
    """A patch that installed the feed but died before committing leaves its batch in the feed: finish the commit."""
    applied = batch_of(HERE / "events.json")
    if not applied:
        return
    if batch_of(STAGED) == applied:
        os.replace(STAGED, STATE)
    if batch_of(DRAFT) == applied:
        DRAFT.unlink(missing_ok=True)


def is_committed_state(path):
    """True when writing PATH would write keeper/state.json: the same file by identity when both exist (another case, a
    symlink or a hard link counts); otherwise the same folder and the name ignoring case, or the same resolved path."""
    mine, committed = identity(path), identity(STATE)
    if mine and committed:
        return mine == committed
    folder = identity(path.parent)
    if folder and folder == identity(STATE.parent) and path.name.casefold() == STATE.name.casefold():
        return True
    try:
        return path.resolve() == STATE.resolve()
    except (OSError, RuntimeError):
        return True  # a path we can't resolve could be anything: refuse rather than risk the cursor


def main():
    args = sys.argv[1:]
    state_out = None
    if "--state-out" in args:
        i = args.index("--state-out")
        if i + 1 >= len(args) or args[i + 1].startswith("--"):
            raise SystemExit("--state-out takes a file path")
        state_out = Path(args[i + 1])
        if is_committed_state(state_out):
            raise SystemExit(f"--state-out {args[i + 1]} is keeper/state.json, the committed cursor this flow never writes; "
                             "give another file (live/keeper/state.pending.json) and move it over state.json yourself. "
                             "Nothing was written.")
        if load_config().get("leadLog"):
            raise SystemExit('--state-out is the older cursor flow and cannot stage a lead-log draft; drop it (patch.py then '
                             'commits the cursor) or take "leadLog" out of keeper/config.json')
    else:
        recover()  # never with --state-out: that flow leaves keeper/state.json to the keeper
    if "--mark" in args:
        with open(os.devnull, "w") as quiet, contextlib.redirect_stdout(quiet):
            collect(commit=True, state_out=state_out)
        print(f"MARKED: the next pass shows only what changes from now on"
              + (f" (cursor written to {state_out}; move it over keeper/state.json)" if state_out else ""))
        return
    if "--wait" in args:
        i = args.index("--wait")
        seconds = duration(args[i + 1] if i + 1 < len(args) else "")
        cfg, committed = load_config(), load_state()
        deadline = time.monotonic() + seconds
        while not something_new(cfg, committed):
            left = deadline - time.monotonic()
            if left <= 0:
                print(f"QUIET for {said(seconds)}: nothing new. NEXT send {{}}.")
                return
            time.sleep(min(15, left))
    reset = "--reset" in args
    if reset and not state_out:
        write_state({}, STATE)
        STAGED.unlink(missing_ok=True)
    # With --state-out, --reset only reads as if there were no cursor: keeper/state.json is never written in that flow.
    collect(state_out=state_out, reset=reset)


def write_state(state, target):
    target.parent.mkdir(exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    tmp.write_text(json.dumps(state) + "\n")
    tmp.replace(target)


def collect(commit=False, state_out=None, reset=False):
    cfg = load_config()
    old = {} if reset else load_state()
    tail, cap = cfg.get("firstPassTail", 25), None if commit else cfg.get("maxLinesPerSource", 80)
    budget = float("inf") if commit else cfg.get("maxChars", 8000)
    drop = set(cfg.get("jsonlDropKeys", []))
    state = {"collected": datetime.now().astimezone().isoformat(timespec="seconds"), "files": {}, "threads": {}}
    if old.get("ingest"):
        state["ingest"] = old["ingest"]
    print("COLLECTED", state["collected"], "· previous", old.get("collected", "never"))
    lead = lead_log(cfg, say=True)
    pending = batch_of(DRAFT)
    if not commit and pending and pending == batch_of(STAGED):
        print(f'PENDING draft {pending}: send {{"draft": true, …}} first; this pass stages nothing new.')
        held_draft = json.loads(DRAFT.read_text(encoding="utf-8"))
        meta = held_draft.get("meta") or {}
        print(ingest.render(lead[0] if lead else "draft", held_draft, meta.get("unparsed", []), meta.get("notes", [])))
        return
    todo, held = [], []
    draft_status = False
    draft_out = None
    full = sources(cfg)
    protected = stat_only_ids(cfg)
    for key, path in ([(lead[0], lead[1])] if lead else []) + full:
        is_lead = bool(lead) and path == lead[1]
        prev = old.get("files", {}).get(key, {})
        try:
            st = path.stat()
            if prev.get("mtime_ns") == st.st_mtime_ns and prev.get("size") == st.st_size:
                state["files"][key] = prev
                continue
            # Text mode in the locale's encoding, as path.read_text() always read sources: another decoding would change
            # every line's hash and replay what the committed cursor already covers.
            with open(path, errors="replace") as fh:
                opened = os.fstat(fh.fileno())
                if (opened.st_dev, opened.st_ino) in protected:  # swapped for a statOnly file since the check: never read
                    raise OSError("statOnly")
                text = fh.read()
        except OSError:
            if prev:
                state["files"][key] = prev
            continue
        lines = ingest.complete_lines(text) if is_lead else text.splitlines()
        hashes = [hashlib.sha1(l.encode()).hexdigest()[:16] for l in lines]
        new = new_lines(lines, prev)
        dropped = []
        if not prev:
            start = max(len(new) - tail, 0) if tail else 0
            while is_lead and 0 < start < len(new) and new[start][0][:1].isspace():
                start -= 1
            dropped, new = new[:start], new[start:]
        cut = len(new) if cap is None else cap
        while is_lead and cut < len(new) and new[cut][0][:1].isspace():
            cut += 1
        overflow = {i for _, i in new[cut:]}
        new = new[:cut]
        name = key if not key.startswith(("~", "/")) else "…/" + "/".join(Path(key).parts[-2:])
        cost = (lambda l: 0 if l[:1].isspace() else min(len(l), 200)) if is_lead else (lambda l: len(l))
        texts = [l if is_lead else jsonl_line(l, drop) if path.suffix == ".jsonl" else clip(l) for l, _ in new]
        size = sum(cost(t) + 3 for t in texts) + len(name) + 60
        if size > budget and todo:
            if prev:
                state["files"][key] = prev
            held.append(f"{name} ({len(new)} lines)")
            continue
        shown = []
        for text in texts:
            if budget < cost(text) + 3 and shown and not (is_lead and text[:1].isspace()):
                break
            budget -= cost(text) + 3
            shown.append(text)
        budget -= len(name) + 60
        rest = {i for _, i in new[len(shown):]} | overflow
        state["files"][key] = {"mtime_ns": None if rest else st.st_mtime_ns, "size": st.st_size,
                               "h": [h for i, h in enumerate(hashes) if i not in rest]}
        if rest:
            held.append(f"the rest of {name} ({len(rest)} lines)")
        if is_lead:
            header = ingest.split_header(lines)
            try:
                feed = json.loads((HERE / "events.json").read_text(encoding="utf-8"))
            except (OSError, ValueError):
                feed = {}
            ist = old.get("ingest", {})
            if dropped:
                _, _, _, ist = ingest.parse([l for l, _ in dropped], header, feed, cfg, ist, thumbs=False)
            patch, unparsed, notes, ist = ingest.parse(shown, header, feed, cfg, ist, thumbs=not commit)
            state["ingest"] = ist
            beats = len(patch.get("events", []))
            staged = ingest.has_draft(patch)
            if staged:
                patch["meta"].update(unparsed=unparsed, notes=notes)
                draft_out = patch
                draft_status = bool((patch.get("headline") or {}).get("status"))
            noise = sum(map(ingest.is_noise, unparsed))
            todo.append(f"{name} (+{beats} beats" + (f", {len(unparsed)} unparsed" if unparsed else "")
                        + (f", {noise} of them noise" if noise else "") + ")")
            print(f"\nSOURCE {name}  +{len(shown)} lines" + ("  [first pass: tail only]" if not prev else "")
                  + (f"  [{len(rest)} more next pass]" if rest else ""))
            text = ingest.render(name, patch, unparsed, notes, staged=staged)
            if text:
                print(text)
            continue
        todo.append(f"{name} (+{len(shown)})")
        print(f"\nSOURCE {name}  +{len(shown)} lines"
              + ("  [first pass: tail only]" if not prev else "") + (f"  [{len(rest)} more next pass]" if rest else ""))
        for text in shown:
            print("  " + text)
    stat_pass(cfg, old, state)
    seen = t3(cfg, old.get("threads", {}))
    state["threads"], state["pending"] = seen if seen else (old.get("threads", {}), old.get("pending", []))
    if state_out:
        # The older flow: leave keeper/state.json alone and write the new cursor to PATH; the keeper moves it over
        # state.json once the pass is handled. No staged cursor, so patch.py commits nothing behind its back.
        STAGED.unlink(missing_ok=True)
        write_state(state, state_out)
    elif commit:
        write_state(state, STATE)
        STAGED.unlink(missing_ok=True)
        DRAFT.unlink(missing_ok=True)
    else:
        batch = datetime.now().strftime("%Y%m%dT%H%M%S") + "-" + secrets.token_hex(3)
        STAGED.unlink(missing_ok=True)
        if draft_out:
            write_state({**draft_out, "batch": batch}, DRAFT)
        else:
            DRAFT.unlink(missing_ok=True)
        write_state({**state, "batch": batch}, STAGED)
    if held:
        print("\nHELD for the next pass (output budget): " + ", ".join(held))
    stale = "" if draft_status else stale_status(cfg)
    if stale:
        print("\n" + stale)
    if state_out:
        commits = (f" patch.py does not move the cursor in this flow: once the patch installs, move {state_out} over "
                   f"live/keeper/state.json yourself, or the same lines come back.")
    else:
        commits = " patch.py commits this pass."
    if todo:
        print("\nNEXT put all of this in one patch: " + ", ".join(todo) + (", and the status" if stale else "") + "." + commits)
    elif stale:
        print("\nNEXT send headline.status in this cycle's patch." + commits)
    elif state_out:
        print(f"\nNEXT nothing new to add.{commits}")


if __name__ == "__main__":
    # Redirected Windows streams can default to a code page without arrows or emoji.
    if sys.platform == "win32" and hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
