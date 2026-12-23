# A timeline written by hand

For work that leaves no transcript the recorder can read, that several tools or people do, or whose story the lead wants to write themselves.
The page is the same. The beats come from an agent, through `live/patch.py`, and the Overview through `live/front.py` ([front.md](front.md)).

## Scaffold

```sh
python3 "$SKILL_DIR/scripts/init.py" ./work --title "Catalogue import" --owner Sam \
  --lanes "main:Main lane,check:Check lane" --budget 50 --tz UTC --lead-log LEAD-LOG.md
```

`--empty` leaves out the starter chapter and event, for a story that began earlier. `--upgrade` refreshes the page and the scripts and keeps the feed and the config. `--force` starts over, only when asked: the earlier page and record move into `timeline-before-<time>/`.
Inside T3 Code the lead's thread is linked from "Needs you" and its subagents are watched; `--no-t3` turns that off. `[thread: <id>]` on a lane's `[start]` line links that lane to its own thread.

## Configure `live/keeper/config.json`

- `leadLog`: the lead log. The cheapest reliable signal; use it whenever the lead can write one line per milestone ([format](lead-log.md)).
- `sources`: globs for other logs, relative to the work folder, or absolute paths. `exclude` filters them; `private/` is always excluded. Everything that matches is read by the keeper's model, so never point it at a home folder. `jsonlDropKeys` trims bulky fields; it does not find secrets.
- `statOnly`: globs for big outputs. Only that they appeared, changed or went away is reported.
- `spend.sources`: text files with a regular expression that captures the amount. The headline adds them up on every patch. The budget is shown, not enforced; whoever runs the work enforces it.
- `deny`: `phrases`, `wordsFile` or `wordsFromDirs`: what must never reach the page, an export or a prompt; `init.py --deny FILE` sets it. A list that cannot be read stops the recording. A backstop: it cannot see pictures.
- `t3`: `root` and `titles` choose the threads to watch, `quietAfterMin` when silence counts as news. Leave `root` empty when more than two helpers are active: each would wake the keeper at once.

## Seed it

Read the logs once and write the story so far in one patch: chapters with a `ref`, events that point at `"chapter": "@ref"`, starts and results joined by `causedBy`, the owner's messages as `nudge` events, and the headline.
Then `python3 live/collect.py --mark`, so the keeper does not tell it again. Titles have at most eight plain words, summaries one line. Fields and worked examples: [schema.md](schema.md).

Every patch goes the same way: write the JSON to `live/keeper/patch.json`, then `python3 live/patch.py --patch live/keeper/patch.json`. In a harness that asks before it runs a heredoc, that file is the difference between a quiet run and twenty approvals.

`images` adds a snapshot to an event: `{"path": "live/thumbs/x.jpg", "caption": "…"}`. `live/snap.py` takes and checks them (needs Python Playwright), or the lead log's `[img: …]` tag publishes a named file. Look at every picture before it goes in.

## Keep it current

Fill [the keeper brief](keeper-brief.md) and give it to a small model as its own lane. With a lead log `collect.py` writes the draft itself, so times and numbers never pass through the model; it only adds titles and causes. Luna 6 and Sol at low effort have kept a night of 150 cycles this way.
Run a keeper only where delegation is allowed and with an end time and a cap. Otherwise the lead patches the feed at milestones.

- Restart the keeper with the same brief every few hours. Its state is in the files, and a fresh one is cheaper per call.
- Never rewrite a lead-log line after it was collected; it would come back as a new beat. Add a correction.
- `collect.py --wait 20m` returns when something changes. On `QUIET`, `{}` is the heartbeat. The cursor moves only when a patch installs, so a failed cycle repeats instead of losing lines.
- Times come from the source's own stamp, not from when it was noticed. Silence is not a blocker until somebody confirms it.

## Finish

Close starts and blockers truthfully, set finished lanes to `done`, `"run": {"done": true}` and the status tone to `done`. `python3 live/digest.py --missing` prints each chapter's beats; one pass writes their digests and a three-line `run.digest`. Stop the keeper. Unfinished work stays unfinished on the page.

## Mixing both

A recorded run can have a lead log or a keeper too: the plain events of the recorder (`"record": {"feed": true}`) and the written ones live in one feed. Switch `feed` off when a keeper tells everything itself, or both will tell the same start twice.
