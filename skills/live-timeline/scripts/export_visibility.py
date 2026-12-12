"""Shared visibility policy for the optional briefing and documentary exports."""
from bisect import bisect_right

import validate


EXCLUDE = {"hidden", "private", "sealed", "deleted", "replaced", "superseded", "replacedBy", "supersededBy"}
VISIBILITY_FIELDS = EXCLUDE | {"visible", "visibility"}


def public(row):
    return (not row.get("draft") and not any(row.get(key) for key in EXCLUDE)
            and row.get("visible", True) is True and row.get("visibility", "public") == "public")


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
            pos = bisect_right(starts, when, key=lambda entry: entry[0])
            cid = starts[pos - 1][2] if pos else next(iter(chapters))
        if public(chapters.get(cid, {})):
            visible.append((i, e, when, cid))
    return visible, chapters
