"""Readers: a harness transcript in, one small item shape out. One file per harness.

A reader is a function  read(ref, cursor, opts) -> Batch.  It only yields what is newer than the cursor, never writes to the
harness's files, and never copies tool output except from a shell (record.py keeps numbers and commit lines from that, nothing else).
Results of connectors (mail, bank, calendar, chat) are not read at all.

Item keys: t (ISO 8601 with offset), lane, kind, and per kind
  owner   text, asked                  what the owner typed, and the question it answers if there was one
  say     text                         an agent message while it works
  final   text                         the last message of a turn
  tool    tool, input, out, ok, cwd    a tool call; out only for shell commands
  ask     text, open                   a question or approval that waits on the owner
  plan    steps [{text, state}]        the agent's own to-do list
  note    text                         compaction, interruption, "error: usage limit"

Batch.lanes have a name, a state (running, done or failed), times and the model; a failed one has "why", in the words of cause(); the lead's lane also has "models", all that ever wrote in it. Batch.folders are the folders the harness itself names: where a session works, where it keeps attachments. record.py takes files only from
those and from folders the run writes in. opts["hide"] takes denied words out of a name before a lane is called after it.
"""
import copy
import importlib
import os
import re
from datetime import datetime, timezone

HARNESSES = {"t3": "t3code", "claude": "claude_code", "codex": "codex"}
GUIDES = {"t3": "harnesses/t3-code.md", "claude": "harnesses/claude-code.md", "codex": "harnesses/codex.md", "other": "harnesses/other.md"}


class Batch:
    def __init__(self, cursor):
        self.items, self.cursor, self.lanes, self.run, self.folders = [], cursor, {}, {}, []

    def add(self, t, lane, kind, **kw):
        if t:
            self.items.append({"t": iso(t), "lane": lane, "kind": kind, **kw})

    def lane(self, lid, **kw):
        self.lanes.setdefault(lid, {"id": lid}).update({k: iso(v) if k in ("start", "end") else v for k, v in kw.items() if v is not None})


UNNAMED = "a model without a name"


def met(me, model):
    """Note a model that wrote into this transcript: it may be switched halfway. me["models"] holds all of them, me["model"] the last. When the
    harness does not say which one wrote, that counts as unknown, and tell.py then asks nobody."""
    model = str(model or UNNAMED)
    if not model.startswith("<"):  # <synthetic> is the harness speaking
        me["model"] = model
        if model not in me.setdefault("models", []):
            me["models"].append(model)


CAUSES = (("usage limit", r"usage.?limit|hit your (\w+ )?limit|limit reached|quota|credit balance|spend\w* limit"), ("rate limit", r"rate.?limit|too many requests|\b429\b"),
          ("not signed in", r"\bauthenti\w+|unauthori[sz]ed|\bsign(ed)? in\b|\blog(ged)? ?in\b|api key|\b401\b"), ("context full", r"context.?(window|length)|\bis too long"),
          ("provider overloaded", r"at capacity|overloaded|\b(500|502|503|504|529)\b"),
          ("connection lost", r"transport.?error|connect(ion|ed)?\b|network|\btimed?.?out\b|ENOTFOUND|ECONN|error sending request|could not resolve|reach the api|stream\b.*closed"))


def cause(*said):
    """Why a turn broke off, in two words of our own: the provider's sentence can hold an address or an account."""
    text = " ".join(str(x) for x in said if x)
    return next((short for short, pattern in CAUSES if re.search(pattern, text, re.I)), "an error")


def iso(value):
    """Any harness time (ISO text, epoch seconds or ms) as ISO 8601 UTC with an offset."""
    if isinstance(value, (int, float)):
        value = value / 1000 if value > 1e11 else value
        return datetime.fromtimestamp(value, timezone.utc).isoformat(timespec="seconds")
    t = datetime.fromisoformat(re.sub(r"\.\d+", "", str(value)).replace("Z", "+00:00"))
    return (t if t.tzinfo else t.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).isoformat(timespec="seconds")


NOT_OWNER = re.compile(
    r"^\s*(\[T3 Code: |<task-notification|<system-reminder|<command-(name|message)|<local-command|<environment_context|<user_instructions"
    r"|<turn_aborted|<pasted_file|Caveat: The messages below|This session is being continued from a previous conversation"
    r"|\[Request interrupted|# AGENTS\.md instructions|Base directory for this skill)", re.I)


def owner_text(text):
    """What the owner typed, or '' when the harness or another agent wrote the message."""
    text = re.sub(r"<system-reminder>.*?</system-reminder>", "", text or "", flags=re.S)
    text = re.sub(r'\[Attached file "([^"\]]+)" is saved at: [^\]\n]*\]', r"[attached: \1]", text).strip()
    return "" if not text or NOT_OWNER.match(text) else text


ROLE = ("review", "rereview", "check", "fix", "test", "verify", "audit")
STOP = {"the", "a", "an", "and", "of", "for", "to", "in", "on", "with", "new", "act", "as", "your", "this", "that", "read", "s", "re"}


def shared(titles):
    """Words most sibling titles repeat ('Vector Tide · engine', 'Vector Tide · battles'): they name the run, not the lane."""
    seen = {}
    for title in titles:
        for w in set(re.findall(r"[a-z0-9]+", title.lower())):
            seen[w] = seen.get(w, 0) + 1
    return {w for w, n in seen.items() if n >= 3 and n >= len(titles) * .5 and w not in ROLE}


def slug(name, taken=(), common=()):
    """A short lane id from a task title: 'Vector Tide · engine: light and shadow' -> 'engine'."""
    every = re.findall(r"[a-z0-9]+", name.lower())
    words = [w for w in every if w not in STOP and w not in common] or every or ["lane"]
    tries = [f"{words[0]}-{w}" for w in words[1:4]] if words[0] in ROLE else []
    tries += [w for w in words[:4] if w not in ROLE and not w.isdigit()] + [words[0]]
    for t in tries:
        if t[:22] not in taken:
            return t[:22]
    n = 2
    while f"{tries[0][:19]}-{n}" in taken:
        n += 1
    return f"{tries[0][:19]}-{n}"


def short(name, common=()):
    """A lane name for a narrow column: the part before a colon, without the words every sibling repeats."""
    head = re.split(r"\s*[:–—|]\s+", name.strip(), 1)
    keep = lambda text: " ".join(w for w in re.split(r"[\s·•]+", text) if w and re.sub(r"\W", "", w.lower()) not in common)
    role = len(head) > 1 and (head[0].lower().split() or [""])[-1] in ROLE
    if role:
        out = f"{keep(head[0]) or head[0]}: {keep(head[1]) or head[1]}"
    else:
        out = keep(head[0]) or (keep(head[1]) if len(head) > 1 else "") or name.strip()
    out = re.sub(r"(\s+(of|on|for|the|a|an|in|to|with|and|from|at|by))+$", "", out, flags=re.I)  # left over when the run's name went
    out = out[:1].upper() + out[1:]
    return out if len(out) <= 34 else out[:33].rsplit(" ", 1)[0].rstrip(" ,.·") + "…"


def clean(opts):
    """The function that hides denied words in a name; the recorder passes it."""
    return opts.get("hide") or (lambda text: text)


def parse(spec):
    """'t3:<thread id>' -> ('t3', id). The rest after the first colon is passed on untouched."""
    kind, _, ref = str(spec).partition(":")
    if kind not in HARNESSES or not ref:
        raise ValueError(f"source {spec!r}: use {', '.join(k + ':<id or path>' for k in HARNESSES)}")
    return kind, ref


def read(spec, cursor=None, opts=None):
    kind, ref = parse(spec)
    return importlib.import_module(f"{__name__}.{HARNESSES[kind]}").read(ref, copy.deepcopy(cursor or {}), opts or {})  # a reader that fails half-way must not have moved the mark


def detect(env=os.environ):
    """(harness, source spec or '') for the session this process runs in."""
    thread = (env.get("T3CODE_THREAD_ID") or "").strip()
    if thread:
        return "t3", f"t3:{thread}"
    if env.get("CLAUDECODE") or env.get("CLAUDE_CODE_SESSION_ID"):
        sid = env.get("CLAUDE_CODE_SESSION_ID") or ""
        return "claude", f"claude:{sid}" if sid else ""
    if env.get("CODEX_THREAD_ID") or env.get("CODEX_SANDBOX") or env.get("CODEX_HOME"):
        sid = env.get("CODEX_THREAD_ID") or ""
        return "codex", f"codex:{sid}" if sid else ""
    return "other", ""
