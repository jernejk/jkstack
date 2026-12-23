---
name: run-film
description: Makes a film of about a minute from a run of AI agents. A finished run becomes a recap - what was asked, what changed, what the owner's feedback did. A running one becomes a progress film - what works now, where it is heading, a loose time left, and what the owner can decide. A script drafts it from the live-timeline record for no tokens; you improve the words and pictures. Use for "make a video of what happened", "film this run", "show me how far it is".
---

# Run film

One minute, with sound, that somebody who was not there understands on a phone. Two kinds:

| Kind | The viewer asks | It ends on |
|---|---|---|
| `recap`, the run is finished | What came out, what did my feedback change, how did it get there? | the result and where to find it |
| `so-far`, the run still works | What do I have now, is the direction right, when may it end? | the time left and the owner's choices |

A script does the timing, layout, motion, music, effects, loudness and checks. You do what it cannot: choose the turns that matter, say each in a dozen words, and pick pictures that prove them. Needs Node 20, ffmpeg with ffprobe, and any Chrome, Chromium or Edge. Nothing to install. Every `FILM` command works offline and asks no model.

Resolve `SKILL_DIR` to this folder and write `FILM` for `node "$SKILL_DIR/scripts/film.mjs"`. Is there a `references/local.md` in it? Read that first: the owner's own taste and rules.

## 1. Have a record

The film is made from a run folder of the [live-timeline](../live-timeline/SKILL.md) skill: its story, its numbers and its backed-up pictures.

- There is one: use it. First bring it up to date: `python3 live/record.py`. If the Overview is old or empty, `python3 live/tell.py --deep` writes it. That is the one step that is not offline: it sends words and pictures of the run to the model provider the run itself uses.
- There is none, but the session still exists: live-timeline makes one afterwards, also for a run that ended last week. Do that first.
- There is no session: write `film.json` by hand. [The format](references/film-json.md) needs no run folder; a picture is then a path.

## 2. Draft it, for no tokens

```sh
FILM new <run folder>            # --kind recap|so-far when it should not decide by itself
FILM board <run folder>/film     # one picture with every key moment
```

`new` writes `film/film.json`, one scene per line, and prints the scenes with their words and times. It never writes over a film that is there; `--force` starts again and keeps the old `film.json` beside the new one. Weak scenes are in the file but `"off": true`. Then look at `out/board.jpg`: the whole film on one picture. Check for every scene that the picture shows what the caption says. The draft chose pictures by their names, and names can be wrong or old.

## 3. Make it a story

Read the guide for the kind you make, only that one: [recap](references/recap.md) or [so far](references/so-far.md). Then edit `film.json`:

1. **Order and choice.** Can you say in one sentence what the film tells? Cut every scene that does not help it. Six to ten scenes.
2. **Words.** A caption is one finding, at most 12 words, in the owner's language. `*Stars*` colour the two or three words that matter.
3. **Pictures.** Each caption needs a picture that proves it. `python3 live/vault.py` lists what the run made, best first. `FILM sheet <film folder> a147` shows a clip as twenty pictures with their seconds: pick `from` there, don't guess it. Is the thing you mean small? `"spot": [0.6, 0.4, 0.08]` draws a ring round it. Nothing fits? Film the product itself: [how to get good footage](references/footage.md).
4. **Quotes.** Use the owner's exact words, a short piece that reads well. Dictated messages hold misheard words: pick another piece.

Then `FILM board` again. Two or three rounds are normal. When no scene type shows what happened, [draw your own](references/own-scenes.md); that is the one step worth a stronger model.

## 4. Render and check

```sh
FILM look <film folder>          # small and quick, with sound, to judge the pace
FILM render <film folder>        # 1080p with poster, then it checks the finished file
```

A render takes about as long as the film lasts. Wait for it in one call with a limit of five minutes. The film you had stays in place until the new one is whole, also when you stop it.

Only the sound is wrong? `FILM sound <film folder> --into` mixes again and puts it into the finished film in seconds. It changes nothing when the scenes have another length by now; then render.

Every line that says `LOOK` is a question to answer: too fast to read, a number that is not in the record, a quote the owner never wrote, an open point the film leaves out, unmerged work without a label, a private word, silence, a black stretch. Fix it or be able to say why it is right.

- **Private words:** put names, clients and places that must not appear into a file, one per line, and add `--words FILE`. The run's own deny list counts by itself. A list that is named and cannot be read stops everything. The script only finds text. Look at the pictures yourself, corners too: a screenshot can hold a name.
- **For the owner only, or public?** Ask before you publish. The bundled music and effects are free to use ([credits](assets/CREDITS.md)); the run's own pictures may not be.

## 5. Hand it over

Give the file, one sentence that says what it shows, and what is not proven. Say that you measured the sound but did not hear it, unless you did. For a running job say the time the facts are from. An hour later `FILM refresh` updates the times, the open lanes and the range; read the captions again, then render.

## What it costs

The draft, the board and the render use no model. Editing is reading two files of text and a few pictures, so a middle model at low effort does it well: Sol 6.2 and Sonnet 5.6 each went from the draft to a finished film in about two minutes, with 40,000 and 125,000 new tokens. The so-far film is nearly all template. Give the middle of a recap, where one failure is explained, to the strongest model you have if the film matters.

## Rules that every film keeps

- **Check the verb, not only the number.** "Showed only black" and "could show only black" are different facts. Say who checked.
- **Show it, then say it.** The first picture is the preview and the last one stays on the phone, so neither may be black or a title alone.
- **One failure told completely** beats five in a list: what broke, why, the fix, the proof.
- **The owner's part is visible.** Their message, with its time, and right after it what it changed. If it changed nothing, say that.
- **Same view twice.** Before and after count only when nothing but the change differs: same place, same input, same size.
- **What is not known belongs in it.** Untested, unfinished and guessed things get their own line. A cause you only suspect is "probably".
- **Say on the picture what it is** when it is not the real thing in the viewer's hands: `"tag": "Reconstruction"`, `"Simulated"`, `"Being built"`. Never let a stand-in pass for a recording.
- Music plays uncut and scenes change on its beat. Don't stretch a scene by hand: change its words and the time follows.
