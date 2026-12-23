#!/usr/bin/env python3
"""Record a run for 0 tokens: read the harness's own transcript, keep the signals, back up what was made.

  python3 live/record.py                               # one pass over the sources in keeper/config.json
  python3 live/record.py --source t3:<thread id>       # add a source first (claude:<session>, codex:<thread>)
  python3 live/record.py --watch out/screens           # back up everything new in this folder, named by the run or not
  python3 live/record.py --root ~/shared/renders       # a folder outside the work whose files may be taken when the run names them
  python3 live/record.py --digest 9000                 # print what is new since the last told signal, for a model or for you
  python3 live/record.py --again                       # read the sources from the start; backed-up files keep their ids

Writes, all under live/:
  keeper/signals.jsonl   one line per thing worth knowing; private
  pulse.json             lanes, activity, the owner's messages, checks, commits and the loose range; the page reads this
  vault/, media.json     backed-up pictures, clips and sound (vault.py)
  events.json            with "record": {"feed": true}: lanes, messages and releases as plain events (feed.py)

It reads messages, file paths and shell output. From shell output it keeps commit subjects, pull request links and pass/fail counts
and drops the rest. It never opens connector results (mail, bank, calendar), and it changes nothing outside live/.
A transcript can name any file on this machine. Only media from the run's own folders is copied: where the harness says it works, where it
wrote files, temporary folders, and the folders you name. What is left alone is counted, and the pass says from which folder.
"""
import argparse
import contextlib
import functools
import itertools
import json
import os
import re
import stat
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
import feed  # noqa: E402
import front  # noqa: E402
import pace  # noqa: E402
import readers  # noqa: E402
import validate  # noqa: E402
import vault  # noqa: E402

WORK = HERE.parent
KEEPER = HERE / "keeper"
STATE, SIGNALS, PULSE = KEEPER / "record.json", KEEPER / "signals.jsonl", HERE / "pulse.json"
EXT = "|".join(sorted(vault.KIND_OF, key=len, reverse=True))
LINK = re.compile(r"!?\[([^\]\n]{0,200})\]\(<?([^)>\n]+?)>?(?:\s+\"[^\"]*\")?\)")
BARE = re.compile(rf"(?<![\w/~.%-])((?:~|\.{{1,2}})?/?(?:[\w.@+-]+/)*[\w.@+%-]+\.(?:{EXT}))(?![\w/])", re.I)
COMMIT = re.compile(r"^\[(?P<branch>[^\]\s]+)(?: \([^)]*\))? (?P<sha>[0-9a-f]{7,40})\] (?P<subject>.+)$", re.M)
GIT_COMMIT = re.compile(r"\bgit\b(?:\s+-[Cc]\s+(?:\"[^\"]*\"|\S+))*\s+commit\b(?P<args>(?!-).*)", re.S)
SUBJECT = [re.compile(x) for x in (r"-[a-z]*m\s*\"\$\(cat <<-?\s*['\"]?\w+['\"]?\s*\n(?P<s>[^\n]+)", r"-[a-z]*m\s*\"(?P<s>(?:[^\"\\\n]|\\.)+)", r"-[a-z]*m\s*'(?P<s>[^'\n]+)",
                                    r"-F\s*-\s*<<-?\s*['\"]?\w+['\"]?[^\n]*\n(?P<s>[^\n]+)")]
PULL = re.compile(r"https://[\w.-]+/[\w.-]+/[\w.-]+/(?:pull|merge_requests)/\d+")
TESTY = re.compile(r"\b(test|tests|vitest|jest|pytest|playwright|mocha|ctest|xcodebuild|tsc|lint|check|verify|smoke)\b|--test\b", re.I)
DEPLOY = re.compile(r"(?:^|[;&|(]\s*|-l?c ['\"]|\bnpx (?:--yes |-y )?|\bbunx |\bpnpm dlx )(surge(?=\s)|vercel|netlify deploy|wrangler (?:deploy|publish)|firebase deploy|fly deploy|gh release create"
                    r"|npm publish|docker push|kubectl apply|terraform apply|az webapp|gh workflow run)\b(?![^;&|]*(?:--version|--help|\blist\b|\bwhoami\b|\bteardown\b|\bpull\b))")
REPEAT = 600  # seconds in which the same news from one lane is told once
REPORT = re.compile(r"(report|review|result|finding|summary|handover|story|verdict|notes|changelog|readme)[^/]*\.md$", re.I)
KEEP = {"owner": 4000, "lead": 6000, "final": 2500, "say": 700, "ask": 500, "note": 160}
HOME = Path.home().resolve()
WIDE = [HOME, *(HOME / x for x in ("Desktop", "Documents", "Downloads", "Library", "Movies", "Music", "Pictures", "Public", "Videos"))]
TEMP = sorted({str(Path(x).resolve()) for x in (tempfile.gettempdir(), "/tmp") if Path(x).is_dir()})


def jload(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def jsave(path, data):
    validate.put(path, json.dumps(data, ensure_ascii=False, indent=1) + "\n")


@contextlib.contextmanager
def alone(wait=150):
    """One writer at a time: a pass by hand and the watcher must not meet."""
    path, until = KEEPER / "lock", time.time() + wait
    KEEPER.mkdir(parents=True, exist_ok=True)
    while True:
        try:
            os.close(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
            break
        except FileExistsError:
            with contextlib.suppress(OSError):
                if time.time() - path.stat().st_mtime > 1800:  # left by a pass that was killed
                    path.unlink()
                    continue
            if time.time() > until:
                sys.exit(f"another pass is still running; if not, delete {path}")
            time.sleep(1)
    try:
        yield
    finally:
        path.unlink(missing_ok=True)


def squeeze(text, limit):
    text = re.sub(r"[ \t]+", " ", re.sub(r"\n\s*\n+", "\n", text or "")).strip()
    return text if len(text) <= limit else text[:limit - 1].rstrip() + "…"


def ends(text, limit):
    """The start and the end of a long text: a report opens with its result and closes with what it asks."""
    text = squeeze(text, 10 ** 9)
    head = limit * 2 // 5
    return text if len(text) <= limit else f"{text[:head].rstrip()}\n[…]\n{text[head + 5 - limit:].lstrip()}"


def checks(out):
    """The last pass/fail counts a test tool printed, or None."""
    found = {}
    patterns = (("pass", r"(\d+)\s+(?:tests?\s+)?pass(?:ed|es|ing)?\b"), ("pass", r"\bpass(?:ed)?[:\s]+(\d+)\b"),
                ("fail", r"(\d+)\s+(?:tests?\s+)?fail(?:ed|ures?|ing)?\b"), ("fail", r"\bfail(?:ed|ures?)?[:\s]+(\d+)\b"))
    for key, rx in patterns:
        hits = re.findall(rx, out[-6000:], re.I)
        if hits and key not in found:
            found[key] = int(hits[-1])
    return found if found and sum(found.values()) else None


def quiet_commit(command, out):
    """[(subject, sha)] of a commit made with -q, whose output names nothing: from -m, a heredoc, or the log line printed after it.
    A message in a file (-F) stays unread, because the command may name any file; such a commit counts without its words."""
    m = GIT_COMMIT.search(command)
    if not m or re.search(r"--(dry-run|help|amend|fixup|squash)\b", m["args"][:300]):
        return []
    line = re.search(r"^([0-9a-f]{7,12}) (?:\([^)]*\) )?(\S.+)$", out, re.M)
    found = next((hit["s"] for rx in SUBJECT for hit in [rx.search(m["args"][:4000])] if hit), "").replace('\\"', '"').strip()
    if line and (not found or line[2].startswith(found[:30])):
        return [(line[2], line[1])]
    return [(found, None)] if found or re.search(r"-F\s*[^\s-]", m["args"][:600]) else []


def wide(folder):
    """The home folder, Documents and the like, and everything above them are no work folder."""
    return any(folder == w or folder in w.parents for w in WIDE)


def born(folder):
    s = folder.stat()
    return getattr(s, "st_birthtime", s.st_ctime if os.name == "nt" else 0)


@functools.lru_cache(maxsize=None)
def root_of(folder, since=None):
    """The work this folder belongs to: its git tree, or else the outermost folder around it that is younger than the run. None when that is too wide."""
    here = Path(folder).resolve()
    top = next((p for p in (here, *here.parents) if not wide(p) and (p / ".git").exists()), None)
    if top is None:
        top = here
        with contextlib.suppress(OSError):
            while since and not wide(top.parent) and top.parent != top and born(top.parent) >= since:
                top = top.parent
    return None if wide(top) else str(top)


def locate(ref, bases):
    """The file a transcript mention points at, or None. Drops a trailing :line."""
    ref = re.sub(r":\d+(:\d+)?$", "", str(ref or "").strip())
    if not ref or re.match(r"[a-z][a-z0-9+.-]*://", ref, re.I) or not vault.kind_of(ref):
        return None
    path = Path(ref).expanduser()
    for p in [path] if path.is_absolute() else [Path(b) / path for b in bases if b]:
        if p.is_file():
            return p
    return None


def mentions(text):
    """(path, caption, linked) for each media file named in a message; links first."""
    seen = {}
    for label, ref in LINK.findall(text or ""):
        if vault.kind_of(re.sub(r":\d+$", "", ref)):
            seen.setdefault(ref, (ref, label.strip(), True))
    for ref in BARE.findall(LINK.sub(" ", text or "")):
        seen.setdefault(ref, (ref, "", False))
    return list(seen.values())


def recover():
    """Take back what a pass wrote after its last save when it was killed, a torn line included: the next one reads those messages again."""
    state = validate.recorded() or {"size": 0}
    with contextlib.suppress(OSError), validate.own(SIGNALS, "r+b") as f:
        if "size" in state and f.seek(0, 2) > state["size"]:
            f.truncate(state["size"])


def ready(cfg):
    """The state, or None before the first pass. Stops, before anything is written or forgotten, when nobody can say what must stay out."""
    validate.deny_rx(cfg)
    return validate.recorded()


class Recorder:
    def __init__(self, cfg):
        self.cfg, self.rec, self.hide = cfg, cfg.get("record") or {}, validate.hider(cfg)
        self.state = ready(self.cfg) or {"v": validate.MARKS, "n": 0, "cursors": {}, "lanes": {}, "bins": {}, "counts": {}, "now": {}, "owner": [], "ships": [],
                                         "checks": [], "asks": [], "plan": {}, "run": {}, "bases": [], "seen": {}}
        recover()
        for key, empty in (("roots", []), ("homes", []), ("outside", {}), ("watched", {}), ("led", {}), ("ids", {})):
            self.state.setdefault(key, empty)
        self.given = [str(WORK), *TEMP, *(str(Path(x).expanduser().resolve()) for x in self.rec.get("roots") or [] if not self.shut(Path(x).expanduser()))]
        self.vault, self.new, self.arts, self.waiting = vault.load(), [], 0, 0
        self.state.setdefault("told_art", [i["id"] for i in self.vault["items"]] if self.state["n"] else [])
        self.known_art = set(self.state["told_art"])

    def sig(self, t, kind, lane, text="", **kw):
        self.new.append({"n": 0, "t": t, "k": kind, "lane": lane, **({"x": text} if text else {}), **{k: v for k, v in kw.items() if v}})

    def cut(self, text, limit, how=squeeze):
        """Shorten a text. Denied words leave a long one first, because half a word at its end would not be found again."""
        return how(self.hide(text) if text and len(text) > limit else text, limit)

    def shut(self, folder):
        """True for a private folder that is not simply where the run lives."""
        return validate.shut(folder, [WORK.resolve(), *map(Path, self.state["homes"])])

    def works_in(self, folder, since=None, home=False):
        """Files from here may be taken. home: the harness says that it works here. The first of them may be private; no later one, and no edit, opens a private folder."""
        root, here = root_of(str(folder), since), str(Path(folder).resolve())
        first = home and not self.state["homes"]
        for own in [root, here] if root and first and root != here and validate.private_path(here, root) else [root] if root else []:  # a repository can hold the private folder
            if home and own not in self.state["homes"] and (first or not self.shut(own)):
                self.state["homes"].append(own)
            if own not in self.state["roots"] and not self.shut(own):
                self.state["roots"].append(own)

    def ours(self, path):
        """True for a resolved path inside one of the run's folders, and not in one called private. The closest folder decides."""
        root = max((r for r in (*self.given, *self.state["roots"]) if Path(r) in path.parents), key=len, default=None)
        return root is not None and not validate.private_path(path, root)

    def art(self, ref, how, t, lane, cwd=None, caption=None, final=False, watched=False):
        path = locate(ref, [cwd, WORK, *reversed(self.state["bases"])])
        if path is None:
            return
        path = path.resolve()
        if not watched and not self.ours(path):
            if len(self.state["outside"]) < 500 and HERE not in path.parents:
                self.state["outside"][str(path)] = [how, t, lane, caption, final]  # taken later if the run turns out to work there
            return
        before = len(self.vault["items"])
        item = vault.add(path, how=how, t=t, lane=lane, caption=self.cut(caption, 160) if caption else None, cfg=self.rec, m=self.vault, final=final)
        if item and item["id"] not in self.known_art:
            self.arts += len(self.vault["items"]) - before
            self.known_art.add(item["id"])
            self.state["told_art"].append(item["id"])
            if vault.HOW[how] >= 3 or item["kind"] != "image":
                self.sig(t, "art", lane, caption or path.name, a=item["id"], media=item["kind"], how=how)

    def pictures(self, text, how, t, lane, cwd=None, final=False):
        for ref, label, linked in mentions(text):
            self.art(ref, how if linked else "looked", t, lane, cwd, label, final)

    def take(self, item):
        s, t, lane, kind = self.state, item["t"], item["lane"], item["kind"]
        lead = (s["lanes"].get(lane) or {}).get("lead", lane == "lead")
        cwd = item.get("cwd")
        if cwd and cwd not in s["bases"]:
            s["bases"] = [*s["bases"], cwd][-12:]
        bin_ = str(int(datetime.fromisoformat(t).timestamp() // 600))
        s["bins"].setdefault(lane, {})
        s["bins"][lane][bin_] = s["bins"][lane].get(bin_, 0) + 1
        s["last"] = max(s.get("last") or t, t)
        text = item.get("text") or ""
        if kind == "owner":
            asked = self.cut(item.get("asked"), KEEP["ask"])
            s["owner"].append({"id": f"y{len(s['owner']) + 1}", "t": t, "text": self.cut(text, KEEP["owner"]), **({"asked": asked} if asked else {})})
            self.sig(t, "you", lane, self.cut(text, KEEP["owner"]), y=s["owner"][-1]["id"], asked=asked, files=item.get("files"))
        elif kind == "say":
            s["now"][lane] = {"t": t, "text": self.cut(text, 600)}
            if lead:
                self.sig(t, "say", lane, self.cut(text, KEEP["say"]), told=item.get("told"))
            self.pictures(text, "shown" if lead else "reported", t, lane, cwd)
        elif kind == "final":
            if text:
                s["now"][lane] = {"t": t, "text": self.cut(text, 600)}
                self.sig(t, "end", lane, self.cut(text, KEEP["lead" if lead else "final"], ends), bad=not item.get("ok", True))
                self.pictures(text, "shown" if lead else "reported", t, lane, cwd, final=lead)
        elif kind == "ask":
            asked = self.cut(text, KEEP["ask"])  # as it was kept when it was opened
            s["asks"] = [a for a in s["asks"] if a["text"] not in (text, asked)]
            if item.get("open"):
                s["asks"].append({"t": t, "lane": lane, "text": asked})
                self.sig(t, "ask", lane, asked)
        elif kind == "plan":
            steps = [x for x in item.get("steps") or [] if x.get("text")]
            if steps and lead:
                finished = sum(1 for x in steps if x["state"] in ("completed", "done"))
                current = next((x["text"] for x in steps if x["state"] in ("in_progress", "running", "active")), "")
                if (finished, len(steps)) != (s["plan"].get("done"), s["plan"].get("of")):
                    self.sig(t, "plan", lane, f"{finished} of {len(steps)} steps done" + (f"; now: {self.cut(current, 120)}" if current else ""))
                s["plan"] = {"done": finished, "of": len(steps), "now": self.cut(current, 160), "steps": [{**x, "text": self.cut(x["text"], 160)} for x in steps[:40]]}
        elif kind == "note" and text == "context compacted":
            s["counts"].setdefault(lane, {"tools": 0, "edits": 0, "commits": 0, "failed": 0})
            s["counts"][lane]["compactions"] = s["counts"][lane].get("compactions", 0) + 1
        elif kind == "note":
            self.sig(t, "note", lane, self.cut(text, KEEP["note"]))
        elif kind == "tool":
            self.tool(item, t, lane, cwd)

    def tool(self, item, t, lane, cwd):
        s, name, given = self.state, item.get("tool") or "", item.get("input") or {}
        count = s["counts"].setdefault(lane, {"tools": 0, "edits": 0, "commits": 0, "failed": 0})
        count["tools"] += 1
        if name == "shell":
            self.shell(given.get("command") or "", item, t, lane, cwd, count)
        if not item.get("ok"):  # refused or failed: it made nothing and showed nothing
            count["failed"] += 1
            return
        path = given.get("file_path") or given.get("path") or ""
        if name == "edit":
            count["edits"] += 1
            if REPORT.search(path):
                s["seen"][path] = 0  # read its links on this pass
        elif name in ("pull_request_create", "pull_request_merge"):
            url = PULL.search(item.get("out") or "")
            verb = "opened" if name.endswith("create") else "merged"
            self.ship(t, lane, "pr", f"PR {verb}" + (f": {given['title']}" if given.get("title") else ""), url[0] if url else None)
        elif path and vault.kind_of(path):
            self.art(path, "looked", t, lane, cwd)
        for ref in given.get("files") or []:
            if isinstance(ref, (str, dict)):
                self.art(ref if isinstance(ref, str) else ref.get("path"), "shown", t, lane, cwd)

    def shell(self, command, item, t, lane, cwd, count):
        out = item.get("out") or ""
        named = [(m["subject"], m["sha"][:9]) for m in COMMIT.finditer(out)] if "commit" in command or "merge" in command or "cherry-pick" in command else []
        quiet = quiet_commit(command, out) if not named and item.get("ok") else []
        for subject, sha in named or quiet:
            count["commits"] += 1
            self.ship(t, lane, "commit", self.cut(subject, 140) or "A commit", None, sha)
        if re.search(r"\bgh pr (create|merge)\b", command) and item.get("ok"):
            url = PULL.search(out)
            self.ship(t, lane, "pr", "PR merged" if "merge" in command else "PR opened", url[0] if url else None)
        elif item.get("ok") and re.search(r"\bgit push\b", command) and "--dry-run" not in command:
            self.ship(t, lane, "push", "Pushed")
        elif item.get("ok") and DEPLOY.search(command):
            self.ship(t, lane, "deploy", f"Ran {DEPLOY.search(command)[1]}")
        result = checks(out) if TESTY.search(command) else None
        if result and (result.get("pass") or not item.get("ok")):  # "1 failed" in the output of a search is not a test run
            before = next((c for c in reversed(self.state["checks"]) if c["lane"] == lane), None)
            self.state["checks"] = [*self.state["checks"], {"t": t, "lane": lane, **result}][-200:]
            turned = before is None or bool(before.get("fail")) != bool(result.get("fail"))  # only when it turns red or green
            if turned and self.once(f"check {lane}", t):
                self.sig(t, "check", lane, f"{result.get('pass', 0)} passed" + (f", {result['fail']} failed" if result.get("fail") else ""), bad=bool(result.get("fail")))
        for ref in dict.fromkeys(BARE.findall(command)):
            self.art(ref, "made", t, lane, cwd)

    def once(self, key, t):
        """True when this kind of news was not told in the last few minutes."""
        told, now = self.state.setdefault("told", {}), datetime.fromisoformat(t).timestamp()
        if now - told.get(key, 0) < REPEAT:
            return False
        told[key] = now
        return True

    def ship(self, t, lane, kind, text, url=None, sha=None):
        if kind in ("push", "deploy") and not self.once(f"{kind} {lane}", t):
            return
        self.state["ships"] = [*self.state["ships"], {k: v for k, v in (("t", t), ("lane", lane), ("kind", kind), ("text", text), ("url", url), ("sha", sha)) if v}][-200:]
        if kind == "commit":
            self.state["commitAt"] = [*self.state.get("commitAt", []), int(datetime.fromisoformat(t).timestamp())][-5000:]
        self.sig(t, "ship", lane, text, how=kind, url=url)

    def reports(self):
        """Pictures linked from reports the run wrote, and from the reports named in the config."""
        paths = {p for p, done in self.state["seen"].items() if not done}
        for pattern in self.rec.get("reports") or []:
            paths |= {str(p) for p in WORK.glob(pattern) if p.is_file()}
        for path in sorted(paths):
            p = Path(path)
            try:
                stamp = int(p.stat().st_mtime)
                if self.state["seen"].get(path) == stamp or p.stat().st_size > 400000 or not self.ours(p.resolve()):
                    continue
                text = p.read_text(encoding="utf-8", errors="replace")
            except OSError:
                self.state["seen"][path] = 1
                continue
            self.state["seen"][path] = stamp
            t = readers.iso(stamp)
            for ref, label, linked in mentions(text):
                if linked:
                    self.art(ref, "reported", t, None, p.parent, label)

    def folders(self):
        """New media in the watched folders, at most maxPerPass a pass. `watched` holds for each of them the point up to which every file was looked at.
        When there are more, half of the places go to the newest, so that a result is safe at once, and half move that point on, so that none is skipped."""
        named, start = self.rec.get("watch") or [], self.state["run"].get("start")
        most = max(2, self.rec.get("maxPerPass", 400) // max(1, len(named)))
        for pattern in named:
            base, found = Path(pattern).expanduser(), {}
            base = base if base.is_absolute() else WORK / base
            fixed = Path(*itertools.takewhile(lambda part: not re.search(r"[*?\[]", part), base.parts))
            root = (fixed.parent if fixed.is_file() else fixed).resolve()
            if self.shut(root):
                print(f"warn: {pattern} lies in a folder called private; nothing is taken from it")
                continue
            for p in base.rglob("*") if base.is_dir() else [base] if base == fixed else fixed.glob(str(base.relative_to(fixed))):
                with contextlib.suppress(OSError):
                    real = p.resolve()
                    s = real.stat()
                    if vault.kind_of(p) and stat.S_ISREG(s.st_mode) and root in real.parents and HERE not in real.parents and not validate.private_path(real, root):
                        found[str(real)] = (max(s.st_mtime, s.st_ctime), s.st_mtime)  # a copied file keeps its old mtime
            done = tuple(self.state["watched"].get(pattern) or (pace.at(start) if start else 0, ""))
            fresh = sorted((stamp, path, made) for path, (stamp, made) in found.items() if (stamp, path) > done)
            first = fresh if len(fresh) <= most else fresh[:most // 2]
            for _, path, made in [*first, *fresh[len(first):][-(most - most // 2):]]:
                self.art(path, "made", readers.iso(made), None, watched=True)
            if first:
                self.state["watched"][pattern] = list(first[-1][:2])
                self.waiting += len(fresh) - len(first)

    def cleanse(self):
        """A word may join the deny list when the page holds it already: take it out of the story, the Overview and its own blocks."""
        def held(path):
            """What a file of the page holds. One that somebody broke by hand is left to them and stops no recording, unless a denied word stands in it."""
            try:
                return validate.kept(path) or {}
            except validate.Unreadable:
                if path.exists() and validate.denied(path.read_text(encoding="utf-8", errors="replace"), self.cfg):
                    raise
                return {}
        story, page = held(feed.FEED), held(front.FRONT)
        if validate.denied(story, self.cfg):
            clean = self.hide(story)
            if (story.get("run") or {}).get("tz"):
                clean["run"]["tz"] = validate.zone(story["run"]["tz"], self.cfg)
            for e, was in zip(clean["events"], story["events"]):
                e.update({k: e.get(k) or "•••" for k in ("title", "summary")})
                e.update({k: [x for x, y in zip(e[k], was[k]) if all(x.get(p) == y.get(p) for p in ("path", "full"))] for k in ("links", "images") if e.get(k)})
            jsave(feed.FEED, clean)
        if validate.denied(page, self.cfg):
            jsave(front.FRONT, front.hidden(page))
        for own in [] if (HERE / "front").is_symlink() else (HERE / "front").glob("*.html"):
            if own.is_symlink() or not own.is_file():  # the server follows no link, and what it leads to is not ours to change
                continue
            text = own.read_text(encoding="utf-8", errors="replace")
            if validate.denied(text, self.cfg):
                validate.put(own, self.hide(text))

    def apart(self, batch, spec):
        """Two sources can call a lane the same, and each calls its first one "lead". The later source's gets a number, so that neither writes over the other."""
        ids = self.state["ids"]
        mine, others = ids.setdefault(spec, {}), {v for k, x in ids.items() if k != spec for v in x.values()}
        for lid in batch.lanes:
            name, n = mine.get(lid) or lid, 2
            while lid not in mine and (name in others or name in mine.values()):
                name, n = f"{lid}-{n}", n + 1
            mine[lid] = name
        if any(k != v for k, v in mine.items()):
            batch.lanes = {mine[k]: {**x, "id": mine[k], **({"parent": mine.get(x["parent"], x["parent"])} if x.get("parent") else {})} for k, x in batch.lanes.items()}
            batch.items = [{**x, "lane": mine.get(x["lane"], x["lane"])} for x in batch.items]

    def lanes(self, batch, spec):
        s = self.state
        for lid, lane in batch.lanes.items():
            old = s["lanes"].get(lid)
            if not lane.get("lead"):
                if old is None:
                    self.sig(lane["start"], "lane", lid, f"started: {lane.get('name') or lid}", model=lane.get("model"))
                if lane["state"] != "running" and (old or {}).get("state", "running") == "running":
                    self.sig(lane.get("end") or lane["start"], "lane", lid, "finished" if lane["state"] == "done" else f"failed: {lane['why']}" if lane.get("why") else "failed", bad=lane["state"] == "failed")
            s["lanes"][lid] = {**(old or {}), **lane, "end": lane.get("end")}
            if lane["state"] != "failed":
                s["lanes"][lid].pop("why", None)
            if lane.get("lead"):
                was = s["led"].get(spec) or []
                s["led"][spec] = [*was, *(m for m in lane.get("models") or [] if m not in was)]  # all that wrote this transcript, also before a switch: tell.provider()
        run = {k: v for k, v in batch.run.items() if v}
        starts = [x for x in (s["run"].get("start"), run.get("start")) if x]
        if spec == (self.rec.get("sources") or [spec])[0]:
            s["run"].update(run)
        else:  # the first source gives the run its name
            s["run"] = {**run, **s["run"], "prs": [*(s["run"].get("prs") or []), *(x for x in run.get("prs") or [] if x not in (s["run"].get("prs") or []))]}
        if starts:
            s["run"]["start"] = min(readers.iso(x) for x in starts)

    def passes(self):
        self.cleanse()
        sources = self.rec.get("sources") or []
        for spec in sources:
            try:
                batch = readers.read(spec, self.state["cursors"].get(spec), {**self.rec, "hide": self.hide})
            except (OSError, ValueError, ImportError) as exc:
                print(f"warn: {spec.split(':')[0]}: {exc}")
                continue
            except Exception as exc:  # a locked or changed database must not stop the rest
                print(f"warn: {spec.split(':')[0]}: {type(exc).__name__}: {exc}")
                continue
            self.apart(batch, spec)
            self.lanes(batch, spec)
            for folder in batch.folders:
                self.works_in(folder, home=True)
            start = self.state["run"].get("start")
            for item in batch.items:  # before the messages, which may show a file from a folder the run writes in only later
                path = (item.get("input") or {}).get("path") or ""
                if item.get("tool") == "edit" and item.get("ok") and os.path.isabs(path):
                    self.works_in(os.path.dirname(path), pace.at(start) if start else None)
            for path, (how, t, lane, caption, final) in list(self.state["outside"].items()):
                if self.ours(Path(path)):
                    del self.state["outside"][path]
                    self.art(path, how, t, lane, None, caption, final)
            for item in sorted(batch.items, key=lambda i: i["t"]):
                self.take(item)
            self.state["cursors"][spec] = batch.cursor
        self.reports()
        self.folders()
        self.new.sort(key=lambda x: x["t"])
        for row in self.new:  # numbered in the order they happened, so "read up to here" is one number
            self.state["n"] += 1
            row["n"] = self.state["n"]
        KEEPER.mkdir(parents=True, exist_ok=True)
        vault.save(self.vault)
        with validate.own(SIGNALS, encoding="utf-8") as f:
            for row in self.new:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
            f.flush()
            os.fsync(f.fileno())
        self.state["size"] = SIGNALS.stat().st_size
        jsave(STATE, self.state)  # the news counts as read from here on; a pass that is killed later only repeats what follows
        if vault.behind(self.vault) or validate.denied(vault.shown(), self.cfg):
            vault.refresh(self.vault, auto=self.rec.get("show", 24), clip_mb=self.rec.get("clipMb", 60), hide=self.hide)
        pulse = self.pulse()
        jsave(PULSE, pulse)
        if self.rec.get("feed"):
            feed.update(self.state, pulse["run"]["state"], self.hide)
        jsave(STATE, self.state)
        return self.new

    def replies(self):
        """The owner's messages, each with what the run did before the next one: helpers started, commits, files made."""
        s, out = self.state, []
        told = sorted(s["owner"], key=lambda y: pace.at(y["t"]))  # those of a second source come after the first one's
        times = {"lanes": [pace.at(x["start"]) for x in s["lanes"].values() if x.get("start") and not x.get("lead")], "commits": s.get("commitAt", []),
                 "files": [pace.at(i.get("t") or i["made"]) for i in self.vault["items"]]}
        for n, y in enumerate(told):
            since, until = pace.at(y["t"]), pace.at(told[n + 1]["t"]) if n + 1 < len(told) else float("inf")
            after = {k: sum(since <= x < until for x in v) for k, v in times.items()}
            out.append({**y, "after": {k: v for k, v in after.items() if v}, **({"last": True} if until == float("inf") else {})})
        return out

    def pulse(self):
        s, now = self.state, datetime.now(timezone.utc)
        over = not self.rec.get("feed") and bool((jload(HERE / "events.json", {}).get("run") or {}).get("done"))  # a keeper closed it by hand
        lead = feed.lead_of(s["lanes"].values())
        busy = any(x.get("state") == "running" for x in s["lanes"].values())
        state = "done" if over or (s["lanes"] and not busy) else "running"
        start = s["run"].get("start") or s.get("last") or now.isoformat(timespec="seconds")
        last = s.get("last") or start
        lanes = []
        for lane in sorted(s["lanes"].values(), key=lambda x: (not x.get("lead"), x.get("start") or "")):
            count = s["counts"].get(lane["id"], {})
            lanes.append({k: v for k, v in {"id": lane["id"], "name": lane.get("name"), "short": lane.get("short"), "model": lane.get("model"), "lead": lane.get("lead"),
                                            "state": lane.get("state"), "why": lane.get("why"), "start": lane.get("start"), "end": lane.get("end"),
                                            "now": s["now"].get(lane["id"]), "tools": count.get("tools"), "commits": count.get("commits"),
                                            "edits": count.get("edits")}.items() if v})
        facts = {"start": start, "end": lead.get("end") or last, "state": state, "last": last, "plan": s["plan"], "asks": s["asks"],
                 "lanes": [x for x in s["lanes"].values()]}
        first = min((int(b) for bins in s["bins"].values() for b in bins), default=0)
        final = max((int(b) for bins in s["bins"].values() for b in bins), default=0)
        step = max(1, -(-(final - first + 1) // 180))
        beat = {}
        for lid, bins in s["bins"].items():
            row = beat.setdefault(self.hide({"id": lid})["id"], [0] * ((final - first) // step + 1))
            for b, n in bins.items():
                row[(int(b) - first) // step] += n
        kinds = {}
        for i in self.vault["items"]:
            kinds[i["kind"]] = kinds.get(i["kind"], 0) + 1
        left = {"outside": len(s["outside"]), "big": len(self.vault.get("left") or {})}
        return self.hide({"v": 1, "asOf": now.isoformat(timespec="seconds"),
                "run": {"title": s["run"].get("title"), "start": start, "end": facts["end"] if state == "done" else None, "last": last, "state": state,
                        "prs": s["run"].get("prs") or [], **({"stopped": lead.get("why") or "an error"} if state == "done" and lead.get("state") == "failed" else {})},
                "lanes": lanes, "beat": {"from": first * 600, "step": step * 600, "lanes": beat}, "you": self.replies(), "asks": s["asks"],
                "plan": {k: v for k, v in s["plan"].items()}, "ships": s["ships"][-60:], "checks": s["checks"][-30:],
                "counts": {"commits": sum(c.get("commits", 0) for c in s["counts"].values()), "edits": sum(c.get("edits", 0) for c in s["counts"].values()),
                           "tools": sum(c.get("tools", 0) for c in s["counts"].values()), **kinds},
                "left": {k: v for k, v in left.items() if v}, "pace": pace.estimate(facts, now.timestamp())})


def rows(after=0):
    out = []
    with contextlib.suppress(OSError, ValueError):  # a line that a killed pass left half written is the last one, and recover() removes it
        with open(SIGNALS, encoding="utf-8") as f:
            for line in f:
                out.append(json.loads(line))
    return [r for r in out if r["n"] > after]


NAMES = {"you": "OWNER", "say": "says", "end": "FINISHED TURN", "lane": "lane", "ship": "shipped", "check": "checks", "art": "made", "ask": "WAITS ON OWNER",
         "plan": "plan", "note": "note"}


def digest(signals, limit, tz=None):
    """Signals as short lines for a model, oldest first, without denied words. Keeps what matters most when there is too much, and says what it dropped."""
    signals = validate.hider(validate.config())(signals)
    weight = {"you": 9, "ask": 9, "end": 7, "lane": 6, "ship": 4, "check": 3, "plan": 3, "art": 4, "say": 2, "note": 1}
    cut = {"you": 1500, "end": 1100, "say": 320}
    lines = []
    for s in signals:
        t = datetime.fromisoformat(s["t"]).astimezone(tz)
        text = (ends if s["k"] == "end" else squeeze)(s.get("x", ""), cut.get(s["k"], 240)).replace("\n", " / ")
        text = f"(asked: {squeeze(s['asked'], 300)}) {text}" if s.get("asked") else text
        tag = " ".join(filter(None, [NAMES[s["k"]], s.get("y"), s.get("a"), s.get("how") if s["k"] == "ship" else "", "(bad)" if s.get("bad") else ""]))
        lines.append((weight.get(s["k"], 1) + (2 if s.get("bad") or s.get("told") else 0), s["n"], f"#{s['n']} {t:%d %b %H:%M} {s['lane'] or '-'} {tag}: {text}"))
    total, dropped = sum(len(x[2]) + 1 for x in lines), 0
    for item in sorted(lines, key=lambda x: (x[0], x[1])):
        if total <= limit:
            break
        lines.remove(item)
        total -= len(item[2]) + 1
        dropped += 1
    out = [x[2] for x in lines]
    return "\n".join(out + ([f"({dropped} small signals left out)"] if dropped else []))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--source", action="append", default=[], help="t3:<thread>, claude:<session or path>, codex:<thread or path>")
    ap.add_argument("--watch", action="append", default=[], help="folder or glob whose new pictures, clips and sound are backed up")
    ap.add_argument("--root", action="append", default=[], help="folder outside the work from which files may be taken when the run names them")
    ap.add_argument("--digest", type=int, metavar="CHARS", help="print new signals instead of recording")
    ap.add_argument("--after", type=int, default=0, help="with --digest: only signals after this number")
    ap.add_argument("--again", action="store_true", help="forget what was read and read every source from the start")
    a = ap.parse_args()
    if a.digest:
        print(digest(rows(a.after), a.digest))
        return
    cfg = validate.config()
    try:
        state = ready(cfg) or {}
    except validate.Unreadable as exc:
        sys.exit(f"{'nothing forgotten and ' if a.again else ''}nothing recorded: {exc}")
    rec = cfg.setdefault("record", {})
    homes = [WORK.resolve(), *map(Path, state.get("homes") or [])]
    for key, given in (("sources", a.source), ("watch", a.watch), ("roots", a.root)):
        for value in given:
            if key == "sources":
                readers.parse(value)
            else:
                path = (WORK if key == "watch" else Path.cwd()) / Path(value).expanduser()
                if validate.shut(path, homes):
                    sys.exit(f"{value} lies in a folder called private, and nothing is taken from there. Copy what the page may show to another folder")
                value = str(path.resolve()) if key == "roots" else value  # the watcher may run elsewhere
            if value not in rec.setdefault(key, []):
                rec[key].append(value)
    if a.source or a.watch or a.root:
        jsave(validate.CONFIG, cfg)
    with alone():
        before = rows() if a.again else []
        if a.again:
            for path in (STATE, SIGNALS):
                path.unlink(missing_ok=True)
        print(once(whole=True))
        if before:
            renumber(before)


def renumber(before):
    """--again gives the signals new numbers. What the models have read is then up to the last signal of the same moment, and not up to the old number."""
    path = KEEPER / "tell.json"
    with contextlib.suppress(validate.Unreadable):  # a damaged one is left as it is; tell.py says so
        book, after = validate.kept(path) or {}, rows()
        for key in ("read", "whole"):
            if isinstance(book.get(key), int) and not isinstance(book[key], bool) and book[key]:
                read = [pace.at(r["t"]) for r in before if r["n"] <= book[key]]
                t = max(read, default=0)
                same = [r["n"] for r in after if pace.at(r["t"]) == t][:read.count(t)]  # several can fall into one second, and not all of them were read
                book[key] = max([r["n"] for r in after if pace.at(r["t"]) < t] + same, default=0)
        if book:
            jsave(path, book)


def once(whole=False):
    """One pass, or with whole as many as the watched folders need. Returns what it found, in a line."""
    new, arts, r = [], 0, None
    while r is None or (whole and r.waiting):
        try:
            r = Recorder(validate.config())
        except validate.Unreadable as exc:
            sys.exit(f"nothing recorded: {exc}")
        new += r.passes()
        arts += r.arts
    p = jload(PULSE, {})
    kinds = {}
    for s in new:
        kinds[s["k"]] = kinds.get(s["k"], 0) + 1
    away = {}
    for path in r.state["outside"]:
        away[os.path.dirname(path)] = away.get(os.path.dirname(path), 0) + 1
    where = ", ".join(sorted(away, key=away.get, reverse=True)[:2]) + (" and elsewhere" if len(away) > 2 else "")
    return (f"{len(new)} new signals {json.dumps(kinds)}; {arts} files backed up ({len(r.vault['items'])} in the vault"
            + (f", {r.waiting} more in watched folders wait for the next pass" if r.waiting else "") + "); "
            f"{sum(1 for x in p['lanes'] if x.get('state') == 'running')} of {len(p['lanes'])} lanes running; {json.dumps(p['pace'], ensure_ascii=False)}"
            + (f"; {len(r.state['outside'])} files the run named are outside its folders and were left alone, in {where} (record.py --root FOLDER takes them)" if away else ""))


if __name__ == "__main__":
    main()
