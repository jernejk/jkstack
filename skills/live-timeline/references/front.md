# What the Overview says: `live/front.json`

The page draws everything. You choose what is worth showing and write the words. Send only what changes, as a patch:
`python3 live/front.py --patch live/keeper/front.json`. Blocks and calls merge by `id`, `hero` and `outlook` by key, `null` removes a key, `"type": null` a block.
Media are ids of backed-up files (`python3 live/vault.py`, for example `a012`). An unknown id or field stops the patch and says why.

## Words

- The owner reads this in one minute and was not in the thread. Write to them as "you", in plain words, short sentences.
- A title is a finding, not a topic: "Search answers while you type", not "Search changes". Nine words at most.
- Numbers come from the signals, with their unit. Never estimate a measurement. What nobody measured goes into an `open` block.
- "It works" from an agent is a claim. Say what was checked and by whom, or leave it out.
- Quote the owner exactly, the shortest piece that carries the ask; cut with `[...]`. Dictated messages hold misheard words: pick a clear piece, or put the word that was meant in brackets.
- No file names, commit ids, lane names or project jargon, unless the reader has to use them. No secrets, private names, client names or local paths.

## The top

```json
{"lenses": ["bug", "interface"],
 "hero": {"name": "Kitebell", "media": ["a109", "a106"], "headline": "Kitebell is live: one bell, two games, and a trailer",
  "lede": "Two to four sentences: what is different for the owner, then the one thing that went wrong or is still open.",
  "facts": [{"value": 27, "from": 24, "label": "roofs the expert bot can clear"}], "links": [{"label": "Play the beta", "url": "https://…"}]},
 "outlook": {"phase": "building", "low": 120, "high": 540, "why": "What the range rests on.", "heading": "a second beta with all three levels finished.",
  "advice": "run", "left": [{"text": "Merge and test in two browsers", "state": "next"}],
  "options": {"run": {"get": "…", "cost": "…"}, "box": {"minutes": 60, "get": "…", "skip": "…"}, "wrap": {"get": "…", "skip": "…"},
   "steer": [{"why": "Nobody has tried it on a real phone.", "say": "The exact message the owner can paste."}]}},
 "calls": [{"id": "y3", "said": "the first level feels empty", "pushed": "further", "did": "What changed because of it.", "before": "a010", "after": "a072"}],
 "captions": {"a109": "The trailer, 21 seconds"},
 "blocks": [], "order": ["calls", "notes", "boot"], "remove": ["old-block"]}
```

- `hero.name`: what the work is called, four words at most: the product, the project or the bug. The run's title is often only how somebody asked for it, misheard words included.
- `hero.media`: the best thing to look at first, 1 to 7 ids. A clip beats a picture, one picture beats a contact sheet. The newest good one while it runs, the trailer or before-and-after at the end.
- `hero.headline` ≤ 110 characters, `lede` ≤ 420. While it runs: what can be used now, and what is still being made. At the end: the result.
- `hero.facts`: 3 to 5. Use `from` whenever there is a before.
- `outlook` only while it runs. `phase`: starting, building, steady, finishing, waiting. `low` and `high` are minutes from now. Start from the recorder's range and narrow it only with a reason
  you can name in `why`; a wide honest range beats a precise guess. When its last minute has passed and the run still works, the page drops it and shows the recorder's own range until the next telling. `advice`: run, box, wrap or steer. Each option says what the owner gets and what they give up. `steer.say` is a complete message.
- `left`: what remains, 3 to 12 items: done, doing, next, maybe.
- `calls`: one for each message of the owner (`y1`, `y2` in the signals). A message with several asks gets `y1.1`, `y1.2`, one per ask. `pushed`: further (better because of it), fixed, new, kept (stopped a wrong turn or set a rule),
  waiting (done, needs the owner), pending (being built), not (say why), skip (nothing to follow, such as "thanks"). `did` names the effect, not the activity, and adds a picture or a `fact` when there is one: `{"from": 3, "to": 7, "label": "languages"}`.
- `captions`: name the pictures the page shows. ≤ 90 characters.

## Blocks

Every block has `id`, `type` and `title`; optional `note` (≤ 620 characters), `nav` (a short name for the page menu), `wide: false` (half width; two in a row sit side by side).
Six to ten blocks tell a long run. Leave out what does not change the reader's mind.

| The reader should see | Type and its fields |
|---|---|
| That it looks or sounds different | `compare`: `before`, `after`, `labels: ["Public", "Beta"]`. A slider for two pictures from the same camera; `"view": "side"` when the layout moved, for text-heavy screens |
| How something grew over several versions | `evolution`: `frames: [{"media", "label", "note"}]`, 2 to 12 |
| One clip or picture worth stopping for | `moment`: `media: ["a031"]` |
| A set | `gallery`: `media`, 2 to 24 ids |
| Numbers before and after | `numbers`: `items: [{"label", "from", "to", "unit", "better": "up" or "down", "note"}]` |
| A number over time | `trend`: `points: [{"x": "02:57", "y": 215, "label": "New light merged"}]` or `{"at": ISO time, "y"}`; `unit`, `better`, `target: {"y", "label"}`. Or `metric`: a measure's name in the feed |
| Why this way and not the other | `decision`: `options: [{"label", "note", "media", "chosen": true}]`, `why`, `effect`, `by` |
| How a bug was found | `hunt`: `symptom`, `suspects: [{"text", "verdict": "cause", "part", "cleared" or "unknown", "how"}]`, `cause`, `fix`, `proof`, `media` |
| How parts fit together, and what moved | `diagram`: `nodes: [{"id", "label", "group", "state": "new", "changed", "gone" or "same"}]`, `edges: [{"from", "to", "label", "state"}]`. Groups become columns. At most 12 nodes read well |
| A chain of events or a flow | `steps`: `steps: [{"title", "note", "media", "state": "done", "doing" or "next"}]`, 2 to 8 |
| Several things against the same questions | `table`: `cols`, `rows`, `best: [0]`. ✓ and ✗ get colours |
| The lines that made the difference | `code`: `file`, `before`, `after`, `lang`. Under 15 lines; changed lines are tinted |
| What is not known, risky or waits for the owner | `open`: `items: [{"text", "kind": "ask", "risk", "unknown" or "todo"}]`. The questions that the lead's last report ends with come first, one `ask` each, worded so that the owner can answer. A finished run without this block is not believable |
| Something none of these can show | `html`: `src: "live/front/<name>.html"`, `height`. Your own page in one file, sandboxed: inline its script, style and pictures. The live page adds `#dark` or `#light` to its address. Last resort; it costs the most tokens |

The page adds `calls`, `made` (everything it made), `lanes` (who worked when) and `chapters` by itself; name one in `order` to place it.

## A whole block

```json
{"id": "boot", "type": "hunt", "title": "The downloaded copy looked perfect and did nothing", "nav": "What was wrong",
 "symptom": "Opened straight from its folder, the artwork loaded but both main buttons stayed dead.",
 "suspects": [{"text": "The artwork files are missing", "verdict": "cleared", "how": "Every picture was on screen."},
  {"text": "The menu never hears that the renderer is ready", "verdict": "cause", "how": "Tracing the start-up showed the signal was never sent."}],
 "fix": "The renderer now reports ready with and without a server.", "proof": "A browser test opens the single file with no network and clicks through both modes."}
```
