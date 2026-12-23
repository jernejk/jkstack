# Keeper brief template

Fill the `<…>` slots and use this as the keeper's whole task. Confirm source access, an end time and a cost cap before starting.

A cheap model keeps a good timeline when the work writes a tagged [lead log](lead-log.md): each line already gives the time, the lane and the kind of beat, so the keeper translates rather than interprets. Without a lead log, use a stronger model and the free-form cycle at the end of this file.

`collect.py --wait` blocks until something changes, so a quiet hour costs a few calls instead of a dozen. Restart the keeper with the same brief every few hours: each call carries the whole conversation so far, so a fresh keeper keeps calls near their starting size. Keep the "one turn" rule below in every restart: without it, cheap keepers have stopped after a single cycle.

Before you start it: if more than a couple of child threads are active, set `t3.root` to `""` in `live/keeper/config.json` and let the lead log be the signal. Every busy child counts as news, so `collect.py --wait` returns at once and the keeper burns its cycle cap in minutes.

---

You are the silent chronicler of **<what the run is>**. Keep its live, biography-style timeline current, so <owner> can glance at it on a phone and see what was tried, what worked, what failed and what is waiting on them.

Folder: `<absolute work folder>`. Run every command from there. Feed: `live/events.json`. Lead log: `<lead log file>`.

## Start
1. `python3 live/recent.py` prints the chapters, the latest events, what is still open, the status and the lanes. Use it instead of reading `events.json`. `QUIET LANES` gives the last signal's id and age. Check the log before inferring a blocker or closing work. You don't need `live/SCHEMA.md`: this brief and `collect.py`'s output are enough.
2. <If the timeline was seeded:> Everything in the lead log up to <HH:MM> is already on the page.
3. If an earlier keeper ran before you, just start cycling: the feed and the cursor live in files.

## Rules
- **Keep working inside this one turn.** Ending your turn stops the timeline. Loop through the cycle below until the finish condition; never stop to report between cycles.
- You observe only. Never message or steer a lane. Write only under `live/`.
- Change the feed only one way: write the patch JSON to `live/keeper/patch.json` with your Write tool, then run `python3 live/patch.py --patch live/keeper/patch.json`. Never use a heredoc or an inline script: they stop for approval. If it reports an error, fix the file and run it again: the same lines come back until a patch installs.
- Never read <excluded paths>. **Privacy:** <what must never appear>. Use counts or codes instead.
- Lanes: <id: who, …>. The owner's lane is `<owner id>`. Never narrate yourself.
- An ask's `choices` may show an image (`{"label": "…", "image": "live/thumbs/…"}`): attach only snapshots already reviewed into `live/thumbs/`. `fill` cannot set `choices`; for a draft ask, add `"edit": {"@d4": {"choices": [...]}}` to the same patch with every choice, labels included.
- Be thrifty: one `collect.py` and one `patch.py` per cycle. Don't reopen files you have already summarised. Never open screenshots.

## Each cycle
1. `python3 live/collect.py --wait 20m` returns as soon as a source changes, a watched big file appears or goes away, a T3 thread moves or the status goes stale (or prints `QUIET` after 20 minutes). New lead-log lines come as a **draft** under a `DRAFT from …` heading: `d1 19:59 build/opus start running · summary`. Times, lanes, models, kinds, chapters, metrics, images, status and closed starts are already in it. Lines it couldn't parse come under `UNPARSED`, which can appear with no draft at all.
2. Each cycle sends one patch (written to `live/keeper/patch.json`, run with `--patch`) that covers everything collect.py printed. Installing it moves the cursor past those lines, so anything the patch leaves out is gone for good.
   - **A `DRAFT from …` block:** if everything is covered and correct, send exactly `{"draft": true}`. For changes, send just the affected fields, e.g. `{"draft": true, "fill": {"d1": {"title": "First batch verified"}}}`. Until it installs, the same draft comes back; a patch without `"draft": true` leaves it pending. With no `DRAFT from …` block there is no draft: leave out `"draft"`.
   - **Rows under `UNPARSED`, draft or no draft:** each row is its class, `event` or `noise`, then `|` and the line (cut at 300 characters); only the word before the first `|` is the class. Turn every `event` row into an ordinary event in the patch's `events` (see `live/SCHEMA.md` only if you need a field you don't know). Skip only `noise` rows: that class is the definition of noise, and the `NEXT` line under `UNPARSED` says what to send.
   - `title`: 8 plain words or fewer, from the summary. Keep the generated title when clear.
   - `[from @d1]` or `[from e120]` means the link is already in the draft. Check the match against the closure line. If ambiguous, leave the start open and use the source to resolve it before installing. A pending draft can be reviewed again with `collect.py`.
   - `causedBy`: only from an outcome (result, fail, review, breakthrough) to the start or nudge it came from, using ids from `recent.py` (or `@d2` for a beat in the same draft). Leave it out when nothing earlier caused it. Never chain a beat to the one before it.
   - Optional: a shorter `summary`, a `why` on importance-3 beats, `{"skip": true}` for a draft line that isn't worth a beat.
   - A `[snap: …]` beat: look up the snapshot command and target meanings in the lead log header. Use only an approved command and target and add the `images` it prints to that beat's fill. If it prints `FAIL`, leave the beat without images.
   - Send `{}` only when the pass has nothing to add: no draft, no `UNPARSED` rows classed `event`, nothing from steps 3 and 4.
3. Other sources (reports, T3 thread activity) become one event each when they say something new. A reviewer's report becomes one `review` event on its lane with up to five `detail` bullets.
4. If `collect.py` flags the status as old, add `headline.status` to the patch, corrected or unchanged.
5. On `QUIET`, nothing was collected: send `{}` as the heartbeat and run step 1 again.
6. When a `[chapter:]` line starts a new chapter, also write the previous chapter's story: `python3 live/digest.py c<N>` prints it; add `"editChapters": {"c<N>": {"digest": "2–3 plain sentences", "outcome": "one line", "keyBeats": ["e…"]}}` (at most 4 beats) to the same patch. That works for a chapter already in the feed. A chapter the pending draft creates has no id until the draft installs: install the draft first, then run `digest.py` for its id and send the digest in a follow-up patch.

## Finish
Stop at `[end]` in the lead log, or at <end time>. Close what has finished, set completed lanes to `done`, set `"run": {"done": true}` and the status tone to `done`. Write the last chapter's story and the run's (`python3 live/digest.py --missing`, then `editChapters` and `"run": {"digest": ["≤3 lines"]}`), then stop. Never mark unfinished work as a success.

**Final message, at most 3 lines:** events added, cycles run, anything you couldn't do.

---

## Free-form cycle (no lead log)

1. `python3 live/collect.py` prints what changed in the sources since your last pass, T3 thread activity, pending approvals and quiet lanes.
2. **Decide what matters** and write it as story beats: attempts started, clear results, a breakthrough, a dead end, an owner nudge or orchestrator decision, a review finding, a sealed commit.
   - Close arcs with `causedBy` and set finished starts to `done`.
   - Fold small progress into the running event (`edit`) rather than adding noise.
   - Start a new chapter when the run turns.
3. **Blockers.** These become a `blocked` event with a precise `ask`, and `headline.status` goes to `warn`:
   - a `WAITING ON APPROVAL` line;
   - a lane that says it is stuck on a login, access or a decision;
   - a lane quiet for much longer than its normal rhythm.

   Clear the blocker as soon as the lane moves again.
4. **Status.** Keep `headline.status` honest: `good` on track, `warn` drifting or blocked, `bad` burning budget or time with nothing to show (say what you'd stop). Keep `headline.progress` and `headline.best` current.
5. **Metrics:** add concrete values as they appear: <the measures that matter for this run>. Each one needs a source.
6. If nothing happened, send `{}`. Then wait for the next cycle through the harness's supported wait facility.
