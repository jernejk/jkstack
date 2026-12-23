# Show the page

## On this machine

`python3 live/watch.py start --hours 12 --serve 8471` serves it until its deadline, also when your session is over. `python3 live/serve.py . --port 8471` serves it from a terminal that stays open.
Both answer on 127.0.0.1 only, from an allow-list: the page, the feed, the three Overview files, and media in `live/media|thumbs|full|shots`.
The vault, the signals and the config answer 404. Don't use `python3 -m http.server` in the run folder: it would serve all of them.

## On a phone, or for somebody else

Three ways, from private to public. Each step outward is the owner's decision.

| Way | How | Who sees it |
|---|---|---|
| The owner's private network | Their own tunnel (Tailscale Serve, for example) to the local port. Allow its name: `serve.py --host <name>` | The owner's devices |
| A folder | `python3 live/export.py page`, then put it on hosting the owner chooses | Whoever gets the link |
| One file | `python3 live/export.py page.html`, then send it | Whoever gets the file |

A copy never refreshes and says so. The single file holds pictures but shows only one frame of a clip; the folder plays clips and sound.
Left out of both: the messages as the owner typed them, what the helpers said, evidence links, denied words and everything that is not on the page. What the Overview quotes of a message stays.
Names, decisions, numbers and pictures stay in. Read all of it first. `--text` makes a copy without pictures. A feed that somebody wrote by hand has no such marks: name the fields that hold somebody's own words in the event's `raw` ([schema](schema.md)), or they go along.

The browser keeps the last good feed in its local storage, so the page still opens when the server is gone. After a sensitive run, clear that site's data.

## What the reader can do there

- **Overview** opens first: the result or the state, the time left with four choices (let it run, time-box, wrap up, steer), the owner's feedback and its effect, before and after, everything made.
  The buttons copy a message. Nothing is sent.
- **Live**: open questions, a map of who works on what, the latest beats. **Detail**: every beat with the path that led to it, and filters. **Story**: chapter by chapter.
- **Write update** drafts a progress message for the last hours, today, or since the last look; so does `python3 live/brief.py --since today`. Read it before it leaves.

## Stage: the run as slides

**Stage** in any view, or the **S** key. It follows the run in time order and only moves when the reader does.

| To | Use |
|---|---|
| Move one slide | Back, Next, a swipe, ← →, Page Up and Page Down, or Space |
| Jump | the chapter menu at the bottom left; Home and End |
| Follow a cause | **Came from** and **Led to**; **Return** comes back |
| Leave | Esc. The view, the open beat and the scroll position are as before |

New beats wait in the header until Stage is closed. Reduced motion is respected. To rehearse without a run of your own:

```sh
python3 "$SKILL_DIR/scripts/init.py" ./pier --empty --no-t3 --tz UTC --lanes "main:Luna"
python3 ./pier/live/patch.py < "$SKILL_DIR/references/stage-example.json"
python3 ./pier/live/export.py ./pier/north-pier.html
```

In PowerShell the middle line is `Get-Content -Raw -Encoding utf8 "$SKILL_DIR/references/stage-example.json" | python ./pier/live/patch.py`.

## A summary for a private dashboard

`python3 "$SKILL_DIR/scripts/briefing.py"` writes a small JSON file (`--help` lists what it takes) with decisions, results and open questions of chosen lanes. It never leaves the machine by itself.

## Films

- What changed, or how far it is and where it is heading, with the real pictures and clips: the `run-film` skill.
- A drawn documentary from the feed alone, reviewed sentence by sentence before anything renders: [Field Notes](../film/README.md).
