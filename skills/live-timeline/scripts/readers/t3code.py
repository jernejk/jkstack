"""T3 Code: one thread and every thread it started, from the local state database (opened read-only).

ref = the lead thread's id. Children (delegated tasks and native subagents) become lanes. Whatever provider runs a thread, its
messages, tool calls and runs sit in the same tables, so this reader also covers Claude, Codex and others inside T3.
"""
import json
import os
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path

from . import Batch, cause, clean, iso, met, owner_text, shared, short, slug

T = "orchestration_v2_projection_"
BUSY = ("running", "starting", "queued", "preparing", "waiting", "pending")
SHELL = ("command_execution",)
ASKS = ("approval_request", "user_input_request", "secret_request", "link_request")


def database(opts):
    home = Path(os.environ.get("T3CODE_HOME") or Path.home() / ".t3").expanduser()
    return Path(opts.get("db") or home / "userdata/statev2.sqlite").expanduser()


def family(con, root):
    """The root thread and all its descendants, oldest first."""
    parent = {}
    for tid, up in con.execute(f"select thread_id, json_extract(payload_json,'$.lineage.parentThreadId') from {T}threads"):
        if up:
            parent.setdefault(up, []).append(tid)
    out, queue = [], [root]
    while queue:
        tid = queue.pop(0)
        out.append(tid)
        queue += parent.get(tid, [])
    return out


def folders(con, ids, path):
    """Where the threads work, and where T3 and Codex keep pictures that belong to a thread."""
    try:
        rows = con.execute(f"select distinct json_extract(payload_json,'$.cwd') from {T}provider_sessions where thread_id in ({','.join('?' * len(ids))})", ids)
        own = [r[0] for r in rows if r[0]]
    except sqlite3.Error:  # another version of T3 may keep it elsewhere
        own = []
    return [*own, str(path.parent / "attachments"), os.path.expanduser("~/.codex/generated_images")]


def led_by(con, tid):
    """The model of each run of a thread, None where T3 does not say: its owner can switch from one provider to another."""
    try:
        return [r[0] for r in con.execute(f"select json_extract(payload_json,'$.modelSelection.model') from {T}runs where thread_id=? order by ordinal", (tid,))]
    except sqlite3.Error:  # another version of T3 may keep it elsewhere
        return [None]


def back(stamp, seconds=5):
    return (datetime.fromisoformat(stamp) - timedelta(seconds=seconds)).isoformat() if stamp else ""


def read(ref, cursor, opts):
    path = database(opts)
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=20)
    con.row_factory = sqlite3.Row
    try:
        return _read(con, ref, cursor, opts, path)
    finally:
        con.close()


def _read(con, ref, cursor, opts, path):
    batch = Batch(cursor)
    known = cursor.setdefault("threads", {})
    ids = family(con, ref)
    marks = ",".join("?" * len(ids))
    rows = {r["thread_id"]: r for r in con.execute(f"select * from {T}threads where thread_id in ({marks})", ids)}
    if ref not in rows:
        raise ValueError(f"no T3 thread {ref} on this machine")
    title = {t: clean(opts)(r["title"]) for t, r in rows.items()}
    batch.folders = [*folders(con, ids, path), *filter(None, (json.loads(r["payload_json"]).get("worktreePath") for r in rows.values()))]
    head = json.loads(rows[ref]["payload_json"])
    batch.run = {"title": title[ref], "start": iso(rows[ref]["created_at"]),
                 "prs": [{"number": p.get("number"), "url": p.get("url"), "title": (p.get("snapshot") or {}).get("title"),
                          "state": (p.get("snapshot") or {}).get("state")} for p in head.get("pullRequests") or []]}
    common = shared([title[t] for t in ids if t in rows and t != ref])
    for tid in ids:
        row = rows.get(tid)
        if row is None:
            continue
        info = json.loads(row["payload_json"])
        me = known.setdefault(tid, {})
        if "lane" not in me:
            taken = {k["lane"] for k in known.values() if "lane" in k}
            me["lane"] = "lead" if tid == ref else slug(title[tid], taken, common)
        lane, lead = me["lane"], tid == ref
        runs = list(con.execute(f"select run_id, status, requested_at, completed_at from {T}runs where thread_id=? order by ordinal", (tid,)))
        busy = bool(runs) and runs[-1]["status"] in BUSY
        last = runs[-1]["status"] if runs else "completed"
        ended = None if busy else runs[-1]["completed_at"] if runs and runs[-1]["completed_at"] else row["updated_at"]
        model = (info.get("modelSelection") or {}).get("model")
        for m in (led_by(con, tid) or [model]) if lead else []:  # what is only chosen for the next run has written nothing yet
            met(me, m)
        batch.lane(lane, name=title[tid], short="Lead" if lead else short(title[tid], common), model=model, models=me.get("models"), thread=tid, lead=lead or None,
                   parent=None if lead else known.get((info.get("lineage") or {}).get("parentThreadId"), {}).get("lane", "lead"),
                   start=iso(row["created_at"]), state="running" if busy else "failed" if last in ("failed", "error") else "done",
                   end=iso(ended) if ended else None)
        seen, recent = me.get("at", ""), set(me.get("recent", []))
        top, keys = seen, []
        for r in con.execute(f"select ordinal,type,status,updated_at,payload_json from {T}turn_items where thread_id=? and updated_at>? "
                             "order by ordinal", (tid, _db(back(seen)))):
            stamp = iso(r["updated_at"])
            key = f"{r['ordinal']}:{r['status']}"
            if r["status"] in BUSY and r["type"] not in ASKS:
                continue
            top = max(top, stamp)
            keys.append((stamp, key))
            if key in recent:
                continue
            _item(batch, lane, lead, r, json.loads(r["payload_json"]))
        me["at"] = top
        if keys:
            me["recent"] = [k for stamp, k in keys if stamp >= back(top, 6)]
        done = me.setdefault("runs", 0)
        for i, run in enumerate(runs):
            if i < done or run["status"] in BUSY or not run["completed_at"]:
                continue
            me["runs"] = i + 1
            found = con.execute(f"select payload_json from {T}turn_items where run_id=? and type='assistant_message' "
                                "order by ordinal desc limit 1", (run["run_id"],)).fetchone()
            text = (json.loads(found["payload_json"]).get("text") or "") if found else ""
            batch.add(run["completed_at"], lane, "final", text=text, ok=run["status"] == "completed")
    return batch


def _db(stamp):
    """Our ISO stamp in the form the database compares as text."""
    return stamp.replace("+00:00", "Z") if stamp else ""


def _item(batch, lane, lead, row, p):
    kind, t = row["type"], p.get("completedAt") or p.get("startedAt") or row["updated_at"]
    if kind == "user_message":
        text = owner_text(p.get("text")) if lead and p.get("createdBy", "user") == "user" else ""
        asked, _, answer = text.partition("\n") if str(p.get("messageId") or "").startswith("async-answer:") else ("", "", "")
        if text:
            batch.add(p.get("startedAt") or t, lane, "owner", text=answer.strip() or text, asked=asked if answer.strip() else "",
                      files=[a.get("name") for a in p.get("attachments") or [] if a.get("name")])
    elif kind == "assistant_message":
        batch.add(t, lane, "say", text=p.get("text") or "")
    elif kind in SHELL:
        batch.add(t, lane, "tool", tool="shell", input={"command": p.get("input") or ""}, out=str(p.get("output") or "")[-20000:],
                  ok=p.get("exitCode") in (0, None) and row["status"] == "completed")
    elif kind == "file_change":
        batch.add(t, lane, "tool", tool="edit", input={"path": p.get("fileName") or ""}, ok=row["status"] == "completed")
    elif kind == "dynamic_tool":
        name = str(p.get("toolName") or "").split("__")[-1]
        given = p.get("input") if isinstance(p.get("input"), dict) else {}
        if name == "send_to_user":
            batch.add(t, lane, "say", text=given.get("message") or "", told=True)
        elif name.startswith("pull_request_"):
            made = (p.get("output") or {}).get("structuredContent") if isinstance(p.get("output"), dict) else None
            batch.add(t, lane, "tool", tool=name, input={"title": given.get("title"), "number": given.get("number")},
                      out=(made or {}).get("url") or "", ok=row["status"] == "completed")
        else:
            batch.add(t, lane, "tool", tool=name, ok=row["status"] == "completed",
                      input={k: given[k] for k in ("file_path", "path", "title", "files") if k in given})
    elif kind == "todo_list":
        steps = p.get("items") or p.get("steps") or p.get("todos") or []
        batch.add(t, lane, "plan", steps=[{"text": s.get("text") or s.get("content") or s.get("step") or "", "state": s.get("status") or ""}
                                          for s in steps if isinstance(s, dict)])
    elif kind in ASKS:
        asked = " ".join(q.get("question") or "" for q in p.get("questions") or []).strip()
        batch.add(p.get("startedAt") or t, lane, "ask", open=row["status"] in BUSY,
                  text=asked or p.get("title") or p.get("prompt") or p.get("reason") or kind.replace("_", " "))
    elif kind == "compaction":
        batch.add(t, lane, "note", text="context compacted")
    elif kind == "error" and row["status"] == "failed":
        failure = p.get("failure") or {}
        why = cause(failure.get("class"), failure.get("message"), p.get("title"))
        batch.lane(lane, why=why)
        batch.add(t, lane, "note", text=f"error: {why}")
    elif kind == "run_interrupt_request":
        batch.add(t, lane, "note", text="interrupted")
