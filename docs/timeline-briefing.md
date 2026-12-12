# Live Timeline morning briefing

Use this optional export when a private dashboard needs to show that a decision, result or open blocker exists. The command reads one published `live/events.json` and writes one new JSON file. It runs locally, makes no network requests and starts no jobs. It does not change the feed or require the keeper to be running.

Run from the repository root with Python 3.10 or later. Choose a private local output directory that already exists. On Windows prefer Python 3.13 or later for a restricted staging directory.

```sh
python3 skills/live-timeline/scripts/briefing.py ./work/live/events.json ./private/timeline.json \
  --topic play=games --topic lab=research
```

Use the run's lane IDs on the left. Omit the flags to label every item `other`. Available topics are `games`, `research`, `stage`, `tools`, `studio`, `dashboard`, `film` and `other`. The command rejects unknown lanes, repeated mappings and unlisted topics. It never guesses a subject from the story.

Review the resulting file before transferring it through a private channel. For each refresh, choose a new output name. Publication uses a hard link to the complete, flushed temporary file. The command refuses to replace any destination and fails on filesystems without hard links. Files have mode `0600` on POSIX. On older Windows versions the staging directory inherits its parent's permissions.

## Reading the file

The exporter requires a published feed. It refuses a hidden or private run and rejects a feed with a `draft` key on the feed, run or any event, even when the value is false. [Field Notes](../skills/live-timeline/film/README.md) can instead skip individual draft events while preparing a private edit.

Both tools omit hidden or private lanes, chapters and events, including events assigned to a chapter by time. They also exclude sealed and superseded entries. Keep `scripts/export_visibility.py` with the trusted skill. A topic, time and event kind can still reveal information even when the original wording is gone.

```json
{"v":1,"asOf":"2026-01-01T03:00:00Z","items":[{"id":"98bd5a6d6a10","at":"2026-01-01T02:31:04Z","kind":"ask","topic":"research"}]}
```

`asOf` comes from the feed's last update, even for a historical run. Use that timestamp to judge freshness. The file contains up to 24 items in descending event time, with later insertions first for ties. Only importance 2 and 3 qualify. A replacement removes the superseded event even if the correction is quiet.

| Exported kind | Qualifying source |
| --- | --- |
| `success` | A success or breakthrough |
| `decision` | An owner nudge or orchestrator decision, excluding the initial scaffold marker |
| `ask` | An open blocker with a request |
| `issue` | An open blocker missing its request |
| `finish` | A completed start with a recorded end and no visible linked success, breakthrough or failure. The end supplies the time. |

A blocker with no state defaults to open under the timeline schema. Cleared blockers, historical failures, sealed events, unverified drafts, running starts, reviews, progress and spend stay out. An absent item can mean that newer items filled the window. Check the source before assuming a previous blocker was cleared.

Each ID uses the first 12 hexadecimal characters of SHA-256 over a version tag, the UTC run start, run title and original event ID. It survives relocating the feed and editing a summary. Renaming a run changes its IDs. Treat these as pseudonyms suitable for matching recent items. Times, topics and repeated IDs can still reveal activity patterns. Keep the file private.

The export never copies free text, source IDs, paths, thread details, URLs, images or metrics. It uses the schema validator without reading keeper settings or following evidence links. Use the run's own `live/validate.py` separately for its configured deny checks.

## Verify

```sh
python3 tests/timeline-briefing.py
```

The tests use temporary synthetic feeds, including a newly scaffolded run. They exercise redaction, ordering, stable IDs, corrected events, draft isolation, invalid inputs and safe publication.
