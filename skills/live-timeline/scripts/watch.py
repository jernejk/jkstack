#!/usr/bin/env python3
"""Keep a run's page current without an agent waiting on it.

  python3 live/watch.py start --hours 12                # record every 10 minutes; no tokens
  python3 live/watch.py start --hours 12 --tell         # and let the small models tell it, inside the limits in keeper/config.json
  python3 live/watch.py start --hours 12 --serve 8471   # and serve the page on this machine
  python3 live/watch.py status
  python3 live/watch.py stop

One detached process per run folder: it survives the agent's turn and its terminal, and it only reads the run. It ends at its deadline.
When the run finishes it tells the story one last time (a telling that fails is tried again, a few times), watches until half an hour has
passed without news in case the run is picked up again, then stops recording; the page stays served until the deadline. Everything it did is
in live/keeper/watch.log.
"""
import argparse
import contextlib
import os
import subprocess
import sys
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
import record  # noqa: E402
import serve  # noqa: E402
import tell  # noqa: E402

KEEPER = HERE / "keeper"
NOTE, STOP, LOG = KEEPER / "watch.json", KEEPER / "watch.stop", KEEPER / "watch.log"
AFTER = 30  # minutes without news to keep looking once the run is finished


def clock(t=None):
    return (t or datetime.now().astimezone()).strftime("%d %b %H:%M")


def alive():
    """The running watcher's note, or None. A beat every 20 s says it is there; no process is signalled."""
    note = record.jload(NOTE, {})
    return note if note.get("beat") and time.time() - note["beat"] < 75 and not note.get("ended") else None


def start(a):
    if alive():
        sys.exit("a watcher is already running for this folder; stop it first")
    cfg, state = record.jload(record.CONFIG, {}), record.jload(record.STATE, None)
    if a.tell and state and not all(tell.roles(cfg, state)):
        sys.exit(f"--tell: {tell.nobody(cfg, state)}. Without --tell the page is recorded all the same")
    STOP.unlink(missing_ok=True)
    KEEPER.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, str(Path(__file__).resolve()), "run", "--hours", str(a.hours), "--every", str(a.every), *(["--tell"] if a.tell else []), *(["--serve", str(a.serve)] if a.serve else []), "--page", a.page]
    away = {"creationflags": 0x00000008 | 0x00000200} if os.name == "nt" else {"start_new_session": True}
    with open(LOG, "a", encoding="utf-8") as log:
        subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=log, stderr=log, cwd=HERE.parent, **away)
    for _ in range(40):
        time.sleep(.5)
        if alive():
            return status()
    sys.exit("it did not start:\n" + "\n".join("  " + x[:300] for x in LOG.read_text(encoding="utf-8", errors="replace").splitlines()[-6:]) + f"\nsee {LOG}")


def run(a):
    note = {"pid": os.getpid(), "since": clock(), "until": clock(datetime.now().astimezone() + timedelta(hours=a.hours)), "every": a.every, "tell": a.tell, "serve": a.serve}

    def beat():
        while not note.get("ended"):
            record.jsave(NOTE, {**note, "beat": time.time()})
            time.sleep(20)

    def say(line):
        print(f"{clock()} {line}", flush=True)

    with contextlib.suppress(AttributeError, OSError):
        os.nice(10)
    if a.serve:
        serve.start(HERE.parent, a.page, a.serve)
    threading.Thread(target=beat, daemon=True).start()
    say(f"watching until {note['until']}, every {a.every:g} min" + (", telling" if a.tell else "") + (f", page on http://127.0.0.1:{a.serve}/" if a.serve else ""))
    until, over, read = time.time() + a.hours * 3600, None, 0  # over: when a finished run last had news
    while time.time() < until and not STOP.exists():
        if over is None or time.time() - over < AFTER * 60:
            try:
                with record.alone():
                    line = record.once()
                    done, n = record.jload(record.PULSE, {}).get("run", {}).get("state") == "done", record.jload(record.STATE, {}).get("n", 0)
                    over, read = (over if over and n == read else time.time()) if done else None, n
                    p = tell.Pass() if a.tell else None
                    out = p.run(deep=done) if p and (not done or p.owed()) else []
                if out != ["no news worth a model"]:
                    say(" | ".join([line, *out]))
            except (Exception, SystemExit) as exc:  # a pass may fail, for example while the disk is full; the next one tries again
                say(f"warn: {type(exc).__name__}: {str(exc)[:300]}")
        next_ = time.time() + a.every * 60
        while time.time() < min(next_, until) and not STOP.exists():
            time.sleep(2)
    note["ended"] = clock()
    record.jsave(NOTE, note)
    say("stopped" if STOP.exists() else "the deadline is reached")
    STOP.unlink(missing_ok=True)


def status():
    note = alive()
    print(f"watching since {note['since']} until {note['until']}, every {note['every']:g} min{', telling' if note['tell'] else ', recording only'}" + (f", page on http://127.0.0.1:{note['serve']}/" if note.get("serve") else "")
          if note else "no watcher is running" + (f"; the last one ended {record.jload(NOTE, {}).get('ended', 'without a word')}" if NOTE.exists() else ""))
    if LOG.exists():
        print("\n".join("  " + x[:300] for x in LOG.read_text(encoding="utf-8", errors="replace").splitlines()[-3:]))


def stop():
    if not alive():
        return print("no watcher is running")
    STOP.write_text("stop\n")
    for _ in range(60):
        time.sleep(.5)
        if not alive():
            return print("stopped")
    print("it is in the middle of a pass and stops after it")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("start", "run"):
        p = sub.add_parser(name, help="watch in the background" if name == "start" else "watch in this terminal")
        p.add_argument("--hours", type=float, default=12, help="stop after this long (at most 72)")
        p.add_argument("--every", type=float, default=10, help="minutes between passes (at least 2)")
        p.add_argument("--tell", action="store_true", help="let the models in keeper/config.json tell the story; without it nothing is spent")
        p.add_argument("--serve", type=int, metavar="PORT", help="serve the page on 127.0.0.1:PORT as well")
        p.add_argument("--page", default="live-timeline.html")
    sub.add_parser("status")
    sub.add_parser("stop")
    a = ap.parse_args()
    if a.cmd in ("start", "run"):
        a.hours, a.every = min(72, max(.05, a.hours)), max(2, a.every)
        return start(a) if a.cmd == "start" else run(a)
    return status() if a.cmd == "status" else stop()


if __name__ == "__main__":
    main()
