"""Claude Code: a session transcript (JSON lines) and the transcripts of the subagents it started.

ref = a session id or the path of its .jsonl. Files can reach hundreds of megabytes because they hold whole API requests, so
lines are picked by their first bytes and read from the last byte offset, never from the start again.
"""
import glob
import json
import os
import time
from pathlib import Path

from . import Batch, cause, clean, met, owner_text, shared, short, slug

WANTED = (b'{"parentUuid"', b'{"type":"custom-title"', b'{"type":"summary"')
SETTLED = 90  # seconds without a new line: a message at the end is then the end of the turn, not a remark before the next tool call


def find(ref):
    path = Path(ref).expanduser()
    if path.suffix == ".jsonl":
        if not path.is_file():
            raise ValueError(f"no transcript at {path}")
        return path
    homes = [os.environ.get("CLAUDE_CONFIG_DIR"), "~/.claude", *glob.glob(os.path.expanduser("~/.claude-*"))]
    for home in filter(None, homes):
        hits = glob.glob(os.path.join(os.path.expanduser(home), "projects", "*", f"{glob.escape(ref)}.jsonl"))
        if hits:
            return Path(hits[0])
    raise ValueError(f"no Claude Code session {ref}")


def lines(path, offset):
    """(record, offset after it) for each complete new line worth parsing."""
    with open(path, "rb") as f:
        f.seek(offset)
        for raw in f:
            if not raw.endswith(b"\n"):
                return
            offset += len(raw)
            if raw.startswith(WANTED):
                try:
                    yield json.loads(raw), offset
                    continue
                except ValueError:
                    pass
            yield None, offset


def read(ref, cursor, opts):
    path = find(ref)
    batch = Batch(cursor)
    lanes = cursor.setdefault("files", {})
    _file(batch, path, lanes.setdefault("lead", {"lane": "lead"}), lead=True)
    folder = path.with_suffix("") / "subagents"
    found = []
    for child in sorted(folder.glob("agent-*.jsonl"), key=lambda p: p.stat().st_mtime) if folder.is_dir() else []:
        try:
            meta = json.loads(child.with_name(child.stem + ".meta.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            meta = {}
        found.append((child, clean(opts)(meta.get("description") or child.stem), meta))
    common = shared([name for _, name, _ in found])
    for child, name, meta in found:
        me = lanes.setdefault(child.stem, {})
        me.setdefault("lane", slug(name, {v.get("lane") for v in lanes.values()}, common))
        batch.lane(me["lane"], short=short(name, common))
        _file(batch, child, me, lead=False, name=name, model=meta.get("model"), finished=meta.get("finished"))
    return batch


def _file(batch, path, me, lead, name=None, model=None, finished=None):
    lane, calls = me["lane"], me.setdefault("calls", {})
    last = me.get("last")
    for r, offset in lines(path, me.get("offset", 0)):
        me["offset"] = offset
        if not r:
            continue
        if r["type"] in ("custom-title", "summary"):
            if lead:
                batch.run["title"] = r.get("customTitle") or batch.run.get("title") or r.get("summary")
            continue
        t, cwd, m = r.get("timestamp"), r.get("cwd"), r.get("message") or {}
        if not t:
            continue
        me.setdefault("start", t)
        me["end"] = t
        if cwd and cwd not in batch.folders:
            batch.folders.append(cwd)
        if lead:
            batch.run.setdefault("start", me["start"])
        content = m.get("content")
        parts = [{"type": "text", "text": content}] if isinstance(content, str) else content if isinstance(content, list) else []
        if r["type"] == "assistant" and r.get("isApiErrorMessage"):  # the harness gave up and says why; these are not the agent's words
            why = cause(r.get("error"), _text(content))
            me["broke"] = True
            batch.lane(lane, why=why)
            batch.add(t, lane, "note", text=f"error: {why}")
        elif r["type"] == "assistant":
            me["broke"] = False
            met(me, m.get("model"))
            for b in parts:
                if b.get("type") == "text" and (b.get("text") or "").strip():
                    batch.add(t, lane, "say", text=b["text"])
                    last = {"t": t, "text": b["text"]}
                elif b.get("type") == "tool_use":
                    _call(batch, lane, t, cwd, b, calls)
                    last = None if b.get("name") not in ("TodoWrite",) else last
        elif r["type"] == "user":
            if r.get("isCompactSummary"):
                batch.add(t, lane, "note", text="context compacted")
                continue
            for b in parts:
                if b.get("type") == "tool_result":
                    call = calls.pop(b.get("tool_use_id"), None)
                    if call and call.get("ask"):
                        batch.add(t, lane, "ask", text=call["ask"], open=False)
                        given = (r.get("toolUseResult") or {}).get("answers") if isinstance(r.get("toolUseResult"), dict) else None
                        if lead and isinstance(given, dict) and given:
                            batch.add(t, lane, "owner", text="; ".join(map(str, given.values())), asked=call["ask"])
                    elif call:
                        batch.add(t, lane, "tool", **call, ok=not b.get("is_error"), **({"out": _text(b.get("content"))[-20000:]} if call["tool"] == "shell" else {}))
                elif b.get("type") == "text" and not r.get("isMeta"):
                    if last and last["t"] != me.get("told"):
                        batch.add(last["t"], lane, "final", text=last["text"], ok=True)
                    last = None
                    text = owner_text(b.get("text")) if lead else ""
                    if text:
                        batch.add(t, lane, "owner", text=text)
                    elif (b.get("text") or "").startswith("[Request interrupted"):
                        batch.add(t, lane, "note", text="interrupted")
    me["last"] = last
    if len(calls) > 200:
        me["calls"] = dict(list(calls.items())[-200:])
    broke = bool(me.get("broke"))
    done = broke or (bool(last) and time.time() - path.stat().st_mtime > SETTLED if finished is None else bool(finished))
    if done and last and last["t"] != me.get("told"):
        me["told"] = last["t"]
        batch.add(last["t"], lane, "final", text=last["text"], ok=not broke)
    batch.lane(lane, name=name or batch.run.get("title") or path.stem, model=model or me.get("model"), models=me.get("models") if lead else None, lead=lead or None,
               parent=None if lead else "lead", start=me.get("start"), end=me.get("end") if done else None,
               state="failed" if broke else "done" if done else "running")


def _call(batch, lane, t, cwd, b, calls):
    """Note a call until its result is there: one that the owner or the harness refused did nothing."""
    name, given = b.get("name") or "", b.get("input") if isinstance(b.get("input"), dict) else {}
    if name == "TodoWrite":
        batch.add(t, lane, "plan", steps=[{"text": s.get("content") or "", "state": s.get("status") or ""} for s in given.get("todos") or []])
    elif name in ("AskUserQuestion", "ExitPlanMode"):
        text = " ".join(q.get("question") or "" for q in given.get("questions") or []) or "Approve the plan"
        calls[b.get("id")] = {"ask": text}
        batch.add(t, lane, "ask", text=text, open=True)
    else:
        tool, wanted = {"Bash": ("shell", ("command",)), **dict.fromkeys(("Edit", "Write", "NotebookEdit"), ("edit", ("file_path", "notebook_path")))}.get(
            name, (name.split("__")[-1], ("file_path", "path", "title", "description", "files")))
        kept = {k: given[k] for k in wanted if given.get(k)}
        calls[b.get("id")] = {"tool": tool, "input": {"path": next(iter(kept.values()), "")} if tool == "edit" else kept, "cwd": cwd}


def _text(content):
    if isinstance(content, str):
        return content
    return "\n".join(b.get("text") or "" for b in content or [] if isinstance(b, dict) and b.get("type") == "text")
