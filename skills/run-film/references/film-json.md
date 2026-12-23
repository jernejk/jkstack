# film.json

One file describes the film. Times come from the words and the music, so you hardly ever write one. A film folder holds `film.json`, `media/` with copies of the pictures it uses, `media.json` (generated) and `out/`. A file you put into `media/` yourself is never written over.

## The film

```json
{"v": 1, "kind": "recap", "title": "Kitebell", "music": "warm", "hero": "a109", "zone": 600,
 "run": {"start": "2026-12-13T10:36:00Z", "end": "2026-12-13T12:52:00Z", "asks": ["2026-12-13T10:42:00Z"]},
 "scenes": []}
```

| Field | Meaning |
|---|---|
| `from` | The run folder, when the film is not in its `film/` folder. `null`: there is no run |
| `hero` | The picture that gives the film its colours and its backdrop. An `open` or `end` without `media` shows it |
| `music` | `drive` (120 beats, energetic), `warm` (100 beats, calm), `false`, or your own: `{"file": "song.mp3", "grid": [[0, 0.4], [16, 8.4]]}`. `FILM beats song.mp3` prints that line |
| `run` | Start, end and the times of the owner's messages, for the line along the top of a recap |
| `asOf` | The moment the facts belong to. A film with `asOf` is about a running job and shows the time in every scene |
| `zone` | Minutes east of UTC where the run happened |
| `look` | `{"hue": 175, "mode": "light", "frame": "card"}`. `frame: "card"` never fills the screen with a screenshot; right for pages with text. Any colour of the theme can be set by name (`accent`, `bg`, `fg`) |
| `poster` | The second of the film that becomes the poster; else the end of the first scene |
| `sounds` | Effects of your own: `{"bell": {"file": "bell.wav"}}`. `"quiet": true` switches all automatic effects off |
| `own` | A file with scenes of your own: [own-scenes.md](own-scenes.md) |

## Every scene

| Field | Meaning |
|---|---|
| `say` | One caption or a list of them. `*two words*` get the colour, `\|` breaks the line. In drawn scenes the first is the headline and the second the conclusion, which waits until the drawing stands |
| `asked` | The owner's message as a bubble: `{"text": "make the bell come back", "who": "JK", "when": "8:42 pm"}` or `"at"` with an ISO time. It stands alone, or on the old picture of a `wipe`; the new picture is the answer. Shorten a long message with `[...]` |
| `when`, `until` | ISO times, for the line along the top of a recap: the dot waits at the message and travels to the moment its answer existed |
| `off` | `true` keeps the scene in the file and out of the film |
| `seconds`, `beats` | Overrule the length. `at` overrules single moments, in beats from the scene's start: `{"turn": [6]}` |
| `back` | Another picture for the backdrop of a drawn scene |
| `hear` | `true` plays the sound of the clips of an `open`, `show`, `wipe`, `pair` (the right one), `grow` or `end` and lowers the music: each one while it is seen, at the speed of its picture. Or the id of a recording, in any scene |
| `sounds` | Instead of the automatic ones: `[{"play": "bell", "second": 1.5, "over": 2}]`. `over` is how many decibels it stands above the music in its own octaves; 4 without it. One sound for each turn is enough: a listener called a stretch with five in eight seconds tiring. `[]` is silence |
| `from` | Where the draft took it from. Not shown |

A **picture** is an id of the vault, a path, or an object (an id has letters, digits, `-` and `_`): `{"id": "a109", "from": 4.5, "rate": 0.5, "stop": 9, "focus": [0.3, 0.6], "zoom": 1.8, "frame": "phone"}`. `from` and `stop` are seconds of the clip; after `stop` its last picture stays. `rate` is its speed, from 0.1 to 8. `focus` is the point that stays in view, from 0 to 1. With `zoom` the whole picture shows first, then the detail. `frame` is `full`, `card` or `phone`; without it the shape of the picture decides.

`"spot": [0.6, 0.4, 0.08]` draws a ring round one thing and darkens the rest a little: x, y and radius, from 0 to 1 of the picture. It follows the camera, and words that stand beside a phone point at it with an arrow. Use it when the thing you mean fills less than a fifth of the picture. `spotAt` is the second it comes, counted from the picture.

## The scene types

Pictures:

```json
{"type": "open", "media": "a109", "title": "Kitebell", "say": "One bell, *two games*"}
{"type": "show", "media": ["a093", {"id": "a106", "from": 3}], "say": "Live on its *own page*", "tag": "In the beta"}
{"type": "wipe", "before": "a010", "after": "a072", "labels": ["First build", "After review"], "say": "The notes moved to *the fox*"}
{"type": "wipe", "pairs": [{"before": "a1", "after": "a2"}, {"before": "a3", "after": "a4"}], "say": "New light on *all 24 circuits*"}
{"type": "pair", "left": "a010", "right": "a072", "say": "The button moved *out of the way*"}
{"type": "grow", "frames": [{"media": "v1", "label": "Sketch"}, {"media": "v2", "label": "First build"}, {"media": "v3", "label": "Now"}], "say": "Three versions in *one evening*"}
{"type": "words", "dark": true, "say": "On old phones the page stayed *black*."}
{"type": "end", "media": "a109", "title": "Kitebell", "say": "Play it", "url": "kitebell.surge.sh"}
```

`wipe` stops half way so that both sides can be compared; `"hold": false` goes straight through. `words` also takes `asked`: a message and its answer when there is no picture.

Drawn:

```json
{"type": "count", "items": [{"label": "Time to answer", "from": 820, "to": 140, "unit": "ms"}], "say": "Answers come *six times* faster"}
{"type": "count", "items": [{"label": "roofs the bot clears", "from": 24, "to": 27, "of": 27, "fails": [6, 15, 24]}], "say": "Every roof is *winnable*"}
{"type": "trend", "points": [{"x": "Mon", "y": 820}, {"x": "Wed", "y": 590, "label": "Cache"}, {"x": "Fri", "y": 140}], "unit": "ms", "target": {"y": 200, "label": "goal"}, "say": "Two changes did *most of it*"}
{"type": "hunt", "suspects": [{"text": "The database is slow", "verdict": "cleared"}, {"text": "The index is missing", "verdict": "part"}, {"text": "Every key press starts a search", "verdict": "cause"}], "fix": "It waits until you stop typing.", "say": "Three suspects, *one cause*"}
{"type": "fork", "options": [{"label": "A faster server", "note": "costs more each month"}, {"label": "Ask less often", "chosen": true, "media": "a020"}], "why": "It helps on every server.", "say": "Two ways *out*"}
{"type": "code", "file": "search.ts", "before": "search(text)", "after": "wait(150).then(() => search(text))", "say": "The fix is *one line*"}
{"type": "flow", "nodes": [{"id": "a", "label": "Search box", "group": "Browser"}, {"id": "c", "label": "Cache", "group": "Server", "state": "new"}], "edges": [{"from": "a", "to": "c", "state": "new"}], "say": "Where a search goes *now*"}
{"type": "list", "items": [{"text": "A real phone", "kind": "unknown"}, {"text": "Which name do you want?", "kind": "ask"}], "say": "What is *still open*"}
{"type": "list", "stamp": true, "items": [{"text": "Fix first", "kind": "fail"}, {"text": "Ship", "kind": "done"}], "say": "A second AI checked it *twice*"}
{"type": "listen", "before": "a060", "after": "a061", "labels": ["First bell", "Now"], "say": "The bell got *a lower voice*"}
{"type": "team", "lanes": [{"name": "Lead", "start": "…", "end": "…", "lead": true}, {"name": "Review", "start": "…", "end": "…", "review": true}], "asks": ["…"], "say": "Three helpers, *two hours*"}
{"type": "road", "start": "…", "now": "…", "low": 210, "high": 600, "lanes": [{"name": "Battle", "since": "…"}], "next": ["Merge", "Your yes"], "say": ["*Still building*.", "Three builders are *7 h* in."]}
{"type": "choices", "options": [{"title": "Let it run", "line": "All of it, by tomorrow morning.", "media": "a029"}, {"title": "Wrap up now", "line": "The beta as it is, without the new cities.", "short": "The beta as it is.", "pick": true, "media": "a030"}], "say": "Your call."}
```

- `kind` of a list item: `done`, `fail`, `risk`, `ask`, `unknown`, `doing`, `next`. A verdict: `cause`, `part`, `cleared`.
- `choices` with pictures: each option has the screen for itself, then they stand together on a board with their `short` line (else `line`), and the `pick` lights up. Without pictures they are rows.
- `tag` puts a label in the corner of `open`, `show` and `grow`; a `wipe` and a `pair` have `labels` instead.
- `count` with `of` (60 at most) draws one box for each and lets the failed ones turn. Without `from` it only shows the result.
- `code` shows the lines that change among those that stay. Twelve lines are the limit on a phone.
- `flow`: nodes with the same `group` stand in one column, `state` is `new`, `changed`, `gone` or nothing. The dot takes the edges in their order.
- `road`: `low` and `high` are minutes after `now`. Rename a lane or take it out as you like; `FILM refresh` keeps the names you gave and does not bring back what you took out. When the record has no range any more it switches the road off, and on again when there is one.

## What the checks count

A caption has at most 15 words and 4 a second. A film stays under 95 seconds. A number in digits, written or drawn, must be in the record, as a number of the run and not as a part of a date or an id; `2 million` is read as 2,000,000, and `17 h 42 min` as one time. Not looked at are a plain 0, 1 or 2 without a unit or a price (`2 people`, but not `2 GHz` or `$2`), the number in a name on a label (`Version 3`, but not `Build 820 ms` or `Build 2 million rows`), lines of code, and numbers in words (`six times`). The range of a `road` must be the one of the record. A message must hold whole words of one of the owner's messages, in their order; when a "not" stood right before them, it says so. Without a record, or without messages in it, the numbers and quotes are listed as unchecked. Private words are looked for in every text of the file, in the modules of your own scenes, and in every word that is drawn, also as a part of a longer name (`loadFoxCorp`), joined in another way (`blue-fox`), before a sign (`Fox™`), or with an accent or a link written differently. Open points of the record, helpers still at work and a missing link are pointed out. The checks find a number that nobody measured; whether the sentence around a true number is true, only you can say. No type is smaller than 40 pixels at 1080p, or it says so. The finished file: 1080p H.264, starts before it has loaded, −14 LUFS, peak under −1 dBTP, no silence, no black (except where a scene is `dark`), nothing frozen for two seconds (a finished drawing may stand for four).
