#!/usr/bin/env python3
"""Scaffold a live timeline into a work folder.

  python3 <skill-dir>/scripts/init.py <folder> --source auto --owner Sam          # record the session this runs in
  python3 <skill-dir>/scripts/init.py <folder> --source t3:<thread id>           # or another one: claude:<session>, codex:<thread>
  python3 <skill-dir>/scripts/init.py <folder> --title "Audit-risk research night" \
      --owner Sam --lanes "orch:Orchestrator,opus:Opus lane,sol:Sol lane" [--budget 1500] [--tz UTC] [--lead-log LEAD-LOG.md]   # by hand

With --source, title, start, lanes and the first pictures come from the transcript, whether the run starts now, is half done or finished.
--deny FILE names words that must never reach the page or a model, one per line; give it here, so that it counts from the first pass.

Creates <folder>/live-timeline.html and <folder>/live/ (events.json, SCHEMA.md, scripts, keeper/config.json).
--upgrade replaces only the page and scripts. --force starts over: it moves the page and live/, backups included, into a new
timeline-before-<time>/ folder and deletes nothing. It refuses while something still records into them.
Inside a T3 thread ($T3CODE_THREAD_ID, or --t3-thread ID) it records run.t3 and watches that thread; --no-t3 turns that off.
--upgrade never edits the feed: when run.t3 is missing it prints the patch.py command that adds it.
"""
import argparse
import contextlib
import json
import os
import re
import shutil
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(SKILL / "scripts"))
import readers  # noqa: E402
from serve import page_name_ok  # noqa: E402  (the page-name rule serve.py enforces at start-up)

SCRIPTS = ["validate.py", "patch.py", "collect.py", "ingest.py", "digest.py", "brief.py", "recent.py", "snap.py", "export.py", "export_visibility.py",
           "record.py", "vault.py", "pace.py", "front.py", "feed.py", "tell.py", "watch.py", "serve.py"]


def build_page():
    """timeline.html with the Overview's style and script put in at their markers: one file, one script, no extra requests."""
    html = (SKILL / "assets/timeline.html").read_text(encoding="utf-8")
    for name in ("overview.css", "overview.js"):
        html = html.replace(f"/*{name}*/", (SKILL / "assets" / name).read_text(encoding="utf-8"), 1)
    return html


def local_tz():
    try:
        link = os.readlink("/etc/localtime")
        return link.split("zoneinfo/")[-1]
    except OSError:
        return ""


def detected(source):
    """A source spec; auto is the session this process runs in."""
    if source != "auto":
        readers.parse(source)
        return source
    kind, spec = readers.detect()
    if not spec:
        sys.exit(f"--source auto: no session id found here ({kind}); give t3:<thread>, claude:<session> or codex:<thread>")
    return spec


def safe_id(value):
    return bool(re.fullmatch(r"[A-Za-z0-9_:%.-]{1,200}", value)) and not re.search(r"\.\.|%2[ef]|%5c", value, re.I)


def t3_detect(a):
    """run.t3 for this thread, and the thread id; (None, None) outside T3 or with --no-t3."""
    thread = None if a.no_t3 else (a.t3_thread or os.environ.get("T3CODE_THREAD_ID") or "").strip()
    if not thread or not safe_id(thread):
        return None, None
    home = Path(os.environ.get("T3CODE_HOME") or Path.home() / ".t3").expanduser()
    try:
        env = (home / "userdata/environment-id").read_text().strip()
    except (OSError, UnicodeDecodeError):
        return None, thread
    return ({"env": env, "thread": thread} if safe_id(env) else None), thread


def now_iso(tz):
    m = re.fullmatch(r"(?:UTC|GMT)?([+-])(\d\d):?(\d\d)", str(tz or ""))
    if m:
        off = timedelta(hours=int(m[2]), minutes=int(m[3])) * (-1 if m[1] == "-" else 1)
        return datetime.now(timezone(off)).isoformat(timespec="seconds")
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo(tz)).isoformat(timespec="seconds")
    except Exception:
        return datetime.now().astimezone().isoformat(timespec="seconds")


def put_aside(root, page):
    """Move the page and its record into a folder of their own. Nothing is deleted: the vault may hold the only copy of a file."""
    keeper = root / "live/keeper"
    with contextlib.suppress(OSError, ValueError):
        note = json.loads((keeper / "watch.json").read_text(encoding="utf-8"))
        if not note.get("ended") and time.time() - note.get("beat", 0) < 75:
            sys.exit("--force: a watcher still records into this folder; stop it with python3 live/watch.py stop")
    with contextlib.suppress(OSError):
        if time.time() - (keeper / "lock").stat().st_mtime < 1800:
            sys.exit(f"--force: a pass is still running; if not, delete {keeper / 'lock'}")
    aside = root / f"timeline-before-{datetime.now():%Y%m%d-%H%M%S}"
    aside.mkdir()
    (root / "live").rename(aside / "live")
    if page.is_file():
        page.rename(aside / page.name)
    print(f"the earlier timeline is in {aside}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder")
    ap.add_argument("--title", help="default: the run's own title with --source, else Live timeline")
    ap.add_argument("--source", action="append", default=[], help="record this transcript: auto, t3:<thread>, claude:<session>, codex:<thread>")
    ap.add_argument("--owner", default="Owner")
    ap.add_argument("--lanes", default="main:Main lane", help="id:Name[:Short], comma-separated")
    ap.add_argument("--budget", type=float)
    ap.add_argument("--currency", default="US$")
    ap.add_argument("--tz", default=local_tz())
    ap.add_argument("--page", default="live-timeline.html")
    ap.add_argument("--force", action="store_true", help="start over; the earlier page and its record move to timeline-before-<time>/")
    ap.add_argument("--upgrade", action="store_true", help="refresh page + scripts + SCHEMA, keep events and config")
    ap.add_argument("--deny", metavar="FILE", help="words and phrases that must never reach the page or a model, one per line")
    ap.add_argument("--lead-log", help="lead log path (relative to the work folder): collect.py turns it into a draft patch")
    ap.add_argument("--t3-thread", help="T3 thread id; default $T3CODE_THREAD_ID")
    ap.add_argument("--no-t3", action="store_true", help="don't record run.t3 or watch this T3 thread")
    ap.add_argument("--empty", action="store_true", help="no starter chapter or event, for seeding history that predates the scaffold")
    a = ap.parse_args()
    a.source = [detected(x) for x in a.source]
    if a.source and not a.t3_thread:  # the page links to the run it records, which need not be the thread this runs in
        a.t3_thread = next((x[3:] for x in a.source if x.startswith("t3:")), None)
        a.no_t3 = a.no_t3 or not a.t3_thread
    a.empty, a.lanes, named = a.empty or bool(a.source), "" if a.source else a.lanes, bool(a.title)
    a.title = a.title or "Live timeline"
    if not page_name_ok(a.page):
        sys.exit(f"--page {a.page!r}: give one .html file name (no folders, not starting with '.'); serve.py refuses others")
    off = re.fullmatch(r"(?:UTC|GMT)?[+-](\d\d):?(\d\d)", a.tz)
    if off and not (int(off[1]) < 24 and int(off[2]) < 60):
        sys.exit(f"--tz {a.tz}: a UTC offset must be under 24:00 with minutes under 60")

    if a.deny and not Path(a.deny).expanduser().is_file():
        sys.exit(f"--deny {a.deny}: there is no such file")

    root = Path(a.folder).expanduser().resolve()
    live = root / "live"
    page = root / a.page
    exists = (live / "events.json").exists()
    if exists and not (a.force or a.upgrade):
        sys.exit(f"{live / 'events.json'} exists; use --upgrade to refresh the page and scripts, or --force to start over")
    deny = {"wordsFromDirs": [], "wordsFile": "", "phrases": []}
    if a.force and live.is_dir():
        with contextlib.suppress(OSError, ValueError, AttributeError):  # what had to stay out still has to
            deny.update(json.loads((live / "keeper/config.json").read_text(encoding="utf-8")).get("deny") or {})
        put_aside(root, page)
    if a.deny:
        deny["wordsFile"] = str(Path(a.deny).expanduser().resolve())
    (live / "keeper").mkdir(parents=True, exist_ok=True)
    page.write_text(build_page(), encoding="utf-8")
    for s in SCRIPTS:
        shutil.copyfile(SKILL / "scripts" / s, live / s)
    (live / "readers").mkdir(exist_ok=True)
    for source in sorted((SKILL / "scripts/readers").glob("*.py")):
        shutil.copyfile(source, live / "readers" / source.name)
    (live / "work").mkdir(exist_ok=True)
    for guide in sorted((SKILL / "work").glob("*.md")):
        shutil.copyfile(guide, live / "work" / guide.name)
    shutil.copyfile(SKILL / "references/front.md", live / "FRONT.md")
    (live / ".gitignore").write_text("# private: backed-up files, the transcript's signals, the config\nvault/\nkeeper/\n", encoding="utf-8")
    shutil.copyfile(SKILL / "references/schema.md", live / "SCHEMA.md")
    shutil.copyfile(SKILL / "references/lead-log.md", live / "LOG-TAGS.md")
    brief = (SKILL / "references/keeper-brief.md").read_text(encoding="utf-8")
    (live / "KEEPER.md").write_text(brief.replace("](lead-log.md)", "](LOG-TAGS.md)"), encoding="utf-8")
    t3_run, thread = t3_detect(a)
    if a.upgrade and exists:
        print(f"upgraded {page} and {live}/ scripts; events and config untouched")
        has = True
        if t3_run:
            try:
                feed = json.loads((live / "events.json").read_text(encoding="utf-8"))
                run = feed.get("run") if isinstance(feed, dict) else None
                has = isinstance(run, dict) and "t3" in run
            except (OSError, ValueError):
                pass
        if t3_run and not has:
            print("run.t3 is missing; write this patch to live/keeper/patch.json (Write tool):\n  "
                  + json.dumps({"run": {"t3": t3_run}}) + "\nthen run: python3 live/patch.py --patch live/keeper/patch.json")
        print("An older feed keeps working: live/shots/ screenshot links show as thumbnails, and a keeper that runs "
              "collect.py --state-out PATH still gets its cursor written to PATH.")
        return

    sys.dont_write_bytecode = True
    sys.path.insert(0, str(live))
    import validate
    a.tz = validate.zone(a.tz, {"deny": deny})
    now = now_iso(a.tz)
    owner_id = re.sub(r"[^a-z0-9]+", "", a.owner.lower()) or "owner"
    lanes = [{"id": owner_id, "name": a.owner, "short": a.owner[:8], "status": "running", "human": True}]
    for spec in filter(None, (x.strip() for x in a.lanes.split(","))):
        parts = spec.split(":")
        lid = parts[0].strip().lower()
        if not lid:
            sys.exit(f"--lanes {spec!r}: a lane needs an id before the first colon")
        if lid == owner_id:
            continue
        name = (parts[1].strip() if len(parts) > 1 else "") or lid  # "main:" falls back to the id
        word = name.split()[0]
        short = (parts[2].strip() if len(parts) > 2 else "") or (word if len(word) <= 8 else lid)  # not "Orchestr"
        lanes.append({"id": lid, "name": name, "short": short[:8], "status": "running"})
    feed = {
        "schema": 2,
        "updated": now,
        "run": {"title": a.title, "owner": a.owner, "tz": a.tz, "start": now, "staleAfterMin": 30, **({"t3": t3_run} if t3_run else {})},
        "headline": {"status": {"tone": "good", "text": "Starting", "note": "Timeline set up", "asOf": now}},
        "lanes": lanes,
        "chapters": [] if a.empty else [{"id": "c1", "title": "Setting out", "start": now, "summary": "What we are trying to do, and how."}],
        "events": [] if a.empty else [{"id": "e001", "time": now, "lane": lanes[1]["id"] if len(lanes) > 1 else owner_id, "kind": "decision",
                    "importance": 2, "chapter": "c1", "title": "The timeline starts",
                    "summary": "A live timeline now tracks this work; the keeper adds events as they happen."}],
        "metrics": [],
    }
    if a.budget:
        feed["headline"]["spend"] = {"usd": 0, "budgetUsd": a.budget, "currency": a.currency, "byLane": {}, "asOf": now}
    (live / "events.json").write_text(json.dumps(feed, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    cfg_path = live / "keeper/config.json"
    if not cfg_path.exists():
        cfg = {
            "sources": ["STATUS.md", "*/STATUS.md", "*/FINDINGS.md"],
            "exclude": ["/private/"],
            "jsonlDropKeys": [],
            "firstPassTail": 25,
            "maxLinesPerSource": 80,
            "maxChars": 8000,
            "statusStaleMin": 20,
            "t3": {"root": thread or "", "titles": [], "quietAfterMin": 30},
            "spend": {"sources": [], "budgetUsd": a.budget, "currency": a.currency, "step": 100, "lane": lanes[1]["id"] if len(lanes) > 1 else owner_id},
            "deny": deny,
            "blockedLinks": "",
        }
        if a.lead_log:
            cfg["leadLog"] = a.lead_log
        if a.source:
            cfg["record"] = {"sources": a.source, "feed": True}
        cfg_path.write_text(json.dumps(cfg, indent=2) + "\n")
    (live / "README.md").write_text(
        f"# live/\n\nFeed for **`../{a.page}`** — {a.title}.\n\n"
        "The page reads four files and looks again every 60 s. Each has one writer:\n\n"
        "- `events.json`, the story: change it only through `python3 live/patch.py --patch live/keeper/patch.json` (or the patch JSON on stdin), which validates and installs atomically.\n"
        "- `front.json`, the Overview: `python3 live/front.py --patch live/keeper/front.json`; `FRONT.md` lists every block, `work/` says what fits which kind of work.\n"
        "- `pulse.json`, the record (`record.py`), and `media.json`, the pictures, clips and sound it may show (`vault.py`).\n\n"
        "`python3 live/watch.py status` says whether something keeps it current; `python3 live/tell.py --status` which models tell it and what that cost.\n"
        "`vault/` and `keeper/` are private: copies of everything the run made, the transcript's signals and the config.\n\n"
        "- `python3 live/export.py story.html` makes one file that opens anywhere; a folder name instead of a file keeps the clips. Review it before sharing.\n"
        "- `KEEPER.md` has the cycle for a keeper that writes by hand.\n"
        "- Choose **Stage** or press **S** to present the entire story, live or offline. Use arrows or swipe to step, Esc to return.\n"
        "- `collect.py` prints what changed in the sources since the last pass; `brief.py` writes a progress update.\n"
        "- `SCHEMA.md` has the fields, kinds, style guide and worked examples. `keeper/config.json` lists sources, spend and the deny list.\n")
    errors, warnings, _ = validate.check(live / "events.json")
    print("\n".join(["warn: " + w for w in warnings] + ["error: " + e for e in errors]) or "feed OK")
    print(f"page   {page}\nfeed   {live / 'events.json'}\nconfig {cfg_path}" + ("" if a.source else "  (fill in sources, t3, spend, deny)"))
    if a.source:
        import record
        with record.alone():
            print("record " + record.once(whole=True))
        title = record.jload(record.PULSE, {}).get("run", {}).get("title")
        if title and not named:
            record.feed.send({"run": {"title": title[:90]}})
        print("next   python3 live/watch.py start --hours 12 --tell --serve 8471   (from the folder; without --tell it costs no tokens)\n"
              "       python3 live/tell.py --deep   tells a finished run")


if __name__ == "__main__":
    main()
