"""What may leave with a copy of the feed: the shared policy of the exported page, the briefing and the documentary."""
from bisect import bisect_right

import validate


EXCLUDE = {"hidden", "private", "sealed", "deleted", "replaced", "superseded", "replacedBy", "supersededBy"}
VISIBILITY_FIELDS = EXCLUDE | {"visible", "visibility"}


def public(row):
    return (not row.get("draft") and not any(row.get(key) for key in EXCLUDE)
            and row.get("visible", True) is True and row.get("visibility", "public") == "public")


def unsaid(event, owner, said=None):
    """The event without the words that were copied as somebody wrote them; "raw" names the fields that hold them. A message is then called by
    the words the page quotes from it, if there are any."""
    raw = [k for k in event.get("raw") or [] if k in validate.RAW]
    out = {k: v for k, v in event.items() if k != "raw" and k not in raw}
    if "title" in raw:
        out["title"] = said or ("A question is open" if event.get("kind") in ("blocked", "blocker") else f"A message from {owner or 'the owner'}")
    return {"summary": "", **out}


def visible_events(data):
    """Keep source order and indices. Resolve implicit chapters before filtering private ones."""
    if not public(data) or not public(data["run"]):
        raise ValueError("Hidden run")
    chapters = {row["id"]: row for row in data.get("chapters", [])}
    lanes = {row["id"]: row for row in data["lanes"]}
    if len(chapters) != len(data.get("chapters", [])) or len(lanes) != len(data["lanes"]):
        raise ValueError("Duplicate source identity")
    starts = sorted((validate.when(row["start"]), i, cid)
                    for i, (cid, row) in enumerate(chapters.items()) if row.get("start"))
    gone = {e["supersedes"] for e in data["events"] if e.get("supersedes")}
    visible = []
    for i, e in enumerate(data["events"]):
        if e["id"] in gone or e["kind"] in ("sealed", "spend") or not public(e) or not public(lanes[e["lane"]]):
            continue
        when = validate.when(e["time"])
        cid = e.get("chapter")
        if not cid and chapters:
            # As in patch.py, a tie goes to the last appended chapter, early events to the first.
            pos = bisect_right([entry[0] for entry in starts], when)
            cid = starts[pos - 1][2] if pos else next(iter(chapters))
        if public(chapters.get(cid, {})):
            visible.append((i, e, when, cid))
    return visible, chapters
