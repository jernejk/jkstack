"""Codex (CLI, app and IDE): a rollout file (JSON lines) and the rollouts of the agents it spawned.

ref = a thread id or the path of its rollout-*.jsonl. Reads the item_completed events, which carry finished messages, commands,
file changes and viewed images. Codex keeps the agent's reasoning encrypted, and its plan updates are not in the rollout, so neither
is read.
"""
import glob
import json
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit

from . import Batch, cause, clean, met, owner_text, slug


def homes():
    return [os.path.expanduser(h) for h in dict.fromkeys(filter(None, [os.environ.get("CODEX_HOME"), "~/.codex",
                                                                       *glob.glob(os.path.expanduser("~/.codex-*"))]))]


def find(ref):
    path = Path(ref).expanduser()
    if path.suffix == ".jsonl":
        if not path.is_file():
            raise ValueError(f"no rollout at {path}")
        return path
    for home in homes():
        hits = glob.glob(f"{home}/sessions/*/*/*/rollout-*{glob.escape(ref)}.jsonl") + glob.glob(f"{home}/archived_sessions/rollout-*{glob.escape(ref)}.jsonl")
        if hits:
            return Path(hits[0])
    raise ValueError(f"no Codex thread {ref}")


def meta(path):
    try:
        with open(path, "rb") as f:
            first = json.loads(f.readline())
        return first.get("payload") or {} if first.get("type") == "session_meta" else {}
    except (OSError, ValueError):
        return {}


def children(path, tid, seen):
    """Rollouts on disk, from the parent's day on, whose session says this thread spawned them. Only the folder's date is the same on every system."""
    day = path.parent.parts[-3:]
    for other in sorted(path.parent.parent.parent.parent.glob("*/*/*/rollout-*.jsonl")) if path.parent.name.isdigit() else []:
        if str(other) in seen or other == path or other.parent.parts[-3:] < day:
            continue
        info = meta(other)
        source = info.get("source") if isinstance(info.get("source"), dict) else {}
        spawn = ((source.get("subagent") or {}) if isinstance(source.get("subagent"), dict) else {}).get("thread_spawn") or {}
        if tid and spawn.get("parent_thread_id") == tid:  # a session without an id has no children that anybody could tell from strangers
            yield other, spawn.get("agent_nickname") or spawn.get("agent_role") or "agent"


def read(ref, cursor, opts):
    path = find(ref)
    batch = Batch(cursor)
    files = cursor.setdefault("files", {})
    lead = files.setdefault(str(path), {"lane": "lead"})
    info = meta(path)
    batch.folders += filter(None, [info.get("cwd"), *(f"{home}/generated_images" for home in homes())])
    _file(batch, path, lead, True, None)
    for child, name in children(path, info.get("id"), files):
        files[str(child)] = {"lane": slug(clean(opts)(name), {f["lane"] for f in files.values()}), "name": clean(opts)(name)}
    for key, me in list(files.items()):
        if me is not lead and Path(key).is_file():
            _file(batch, Path(key), me, False, me.get("name"))
    return batch


def _file(batch, path, me, lead, name):
    lane = me["lane"]
    with open(path, "rb") as f:
        f.seek(me.get("offset", 0))
        for raw in f:
            if not raw.endswith(b"\n"):
                break
            me["offset"] = me.get("offset", 0) + len(raw)
            head = raw[:240]
            if b'"type":"event_msg"' not in head and b'"type":"turn_context"' not in head:
                continue
            try:
                r = json.loads(raw)
            except ValueError:
                continue
            t, p = r.get("timestamp"), r.get("payload") or {}
            me.setdefault("start", t)
            me["end"] = t
            if r["type"] == "turn_context":
                met(me, p.get("model"))
                me["cwd"] = p.get("cwd") or me.get("cwd")
                if me["cwd"] and me["cwd"] not in batch.folders:
                    batch.folders.append(me["cwd"])
            elif p.get("type") == "task_started":
                me.update(busy=True, broke=False)
            elif p.get("type") in ("task_complete", "turn_aborted"):
                me.update(busy=False, broke=bool(p.get("error")))
                if p.get("error"):
                    why = cause(*p["error"].values()) if isinstance(p["error"], dict) else cause(p["error"])
                    batch.lane(lane, why=why)
                    batch.add(t, lane, "note", text=f"error: {why}")
                if p.get("last_agent_message"):
                    batch.add(t, lane, "final", text=p["last_agent_message"], ok=p["type"] == "task_complete")
                elif p["type"] == "turn_aborted":
                    batch.add(t, lane, "note", text="interrupted")
            elif p.get("type") == "item_completed":
                _item(batch, lane, lead, t, me.get("cwd"), p.get("item") or {})
    if lead:
        batch.run["start"] = me.get("start")
    batch.lane(lane, name=name or "Codex", model=me.get("model"), models=me.get("models") if lead else None, lead=lead or None, parent=None if lead else "lead",
               start=me.get("start"), end=None if me.get("busy") else me.get("end"), state="running" if me.get("busy") else "failed" if me.get("broke") else "done")


def _item(batch, lane, lead, t, cwd, item):
    kind = item.get("type")
    if kind == "UserMessage":
        text = owner_text("\n".join(c.get("text") or "" for c in item.get("content") or [] if isinstance(c, dict))) if lead else ""
        if text:
            batch.add(t, lane, "owner", text=text)
    elif kind == "AgentMessage":
        batch.add(t, lane, "say", text="\n".join(c.get("text") or "" for c in item.get("content") or [] if isinstance(c, dict)))
    elif kind == "CommandExecution":
        parsed = item.get("parsed_cmd") or []
        command = " ; ".join(c.get("cmd") or "" for c in parsed if isinstance(c, dict)) or " ".join(item.get("command") or [])
        batch.add(t, lane, "tool", tool="shell", input={"command": command}, cwd=_path(item.get("cwd")) or cwd,
                  out=str(item.get("aggregated_output") or "")[-20000:], ok=item.get("exit_code") in (0, None))
    elif kind == "FileChange":
        for path in item.get("changes") or {}:
            batch.add(t, lane, "tool", tool="edit", input={"path": path}, ok=item.get("status") == "completed", cwd=cwd)
    elif kind in ("ImageView", "ImageGeneration"):
        batch.add(t, lane, "tool", tool="view_image" if kind == "ImageView" else "make_image", ok=True, cwd=cwd,
                  input={"path": _path(item.get("path") or item.get("saved_path"))})
    elif kind == "McpToolCall":
        batch.add(t, lane, "tool", tool=str(item.get("tool") or ""), input={}, ok=item.get("status") == "completed", cwd=cwd)
    elif kind == "ContextCompaction":
        batch.add(t, lane, "note", text="context compacted")


def _path(value):
    """Codex writes some paths as file:// URLs."""
    text = str(value or "")
    return unquote(urlsplit(text).path) if text.startswith("file:") else text
