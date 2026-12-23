# Field Notes • a documentary from a live timeline

Turn a selected run into a short illustrated film. Follow a setback back to its source, see what changed and end on the last known result, including unanswered questions. The picture uses a night observatory, original animated diagrams and a dawn landscape. The evidence comes from your feed. Every scene labels its source and distinguishes illustrations, selected images and measurements.

For a plain recap or a "what happened so far" film with real footage and music, use [run-film](../../run-film/SKILL.md) instead: it drafts from the same run in seconds. Choose Field Notes for a narrated documentary, or when every shot needs an approved source.

**Only start when the owner asks for a film.** The keeper, setup, scaffold, upgrade, live page, Stage and HTML export never run this tool. Nothing here takes screenshots, fetches media, calls a model, schedules work, publishes files or sends telemetry. There is no new feed field. The normal timeline has no movie dependencies.

## A short brief for Luna

1. Confirm the owner selected one work folder and a private location for the cut. Use a stable, trusted local copy. Keep the original run unchanged. Never look for other runs, logs or images.
2. Start small. From the checkout, run `python skills/live-timeline/film/film.py plan ./work ./review`. This needs only Python. Read all of `review.txt` and `edit.json`. Match the numbered sources to the approved feed. Check names, unfinished work and whether the last event is a fair ending.
3. Tell the owner what is in the cut, what is omitted, and how long it runs. Show the exact private review to the owner. **Stop before rendering until the owner approves the cut and its media.** A printed digest identifies the cut. It does not grant permission.
4. If the owner wants changes, use the options below to make a **new** plan in another folder. Do not edit the packet by hand. Repeat review. Never turn on music, voice or pictures just because they are available.
5. Use the approved digest to draw proofs, check them, then encode into a new folder. Inspect the film and phone sheets and report any gaps. Keep it private until sharing is separately authorized.

## Local commands

Use Python 3.10 or later. Examples use `python` from the checkout. Replace it with `python3` as needed. From an installation, point to `film/film.py` under the trusted skill directory. The whole skill directory includes its validator. You can use older schema-2 runs without copying code into them.

`plan` reads the feed and its local validation policy. It runs without Node, a browser, FFmpeg or any Python packages. Only for `proof` or `render`, use an existing local Node installation with Playwright and its matching headless Chromium. The CommonJS module resolver supports a local `NODE_PATH`. Only `render` needs FFmpeg with libx264, AAC and the standard audio filters, and ffprobe on PATH. No command installs anything. Use a trusted toolchain and system fonts. Allow temporary disk space for the picture, audio mix and final file.

```sh
python skills/live-timeline/film/film.py plan ./work ./review
# Read review/review.txt and review/edit.json, then obtain approval.
python skills/live-timeline/film/film.py proof ./work ./review ./proof --approve REVIEWED_SHA256
python skills/live-timeline/film/film.py render ./work ./review ./movie --approve REVIEWED_SHA256
```

Replace `REVIEWED_SHA256` with the 64 characters printed by that plan. Use a new folder per output with an existing parent, outside the run and review. Choose direct local paths without parent traversal, symlinks, junctions, device names or network shares. Use a directory only you control. On older Windows versions new directories inherit parent permissions. Allow one writer and keep inputs still during review and rendering.

## Try a whole story with no private data

[The missing sky](examples/sky.json) is a synthetic patch. Three tiles disappear from a panorama. A test of the original exposures leads to a change in how the stitcher handles north. Replaying the same sweep recovers the tiles. A second night remains untested.

```sh
python skills/live-timeline/scripts/init.py ./sky --empty --no-t3 --tz UTC
python ./sky/live/patch.py < skills/live-timeline/film/examples/sky.json
python skills/live-timeline/film/film.py plan ./sky ./sky-review --synthetic --score --title "The missing sky" --chapters --summaries --measure "Tiles in the panorama"
```

For PowerShell 7, use this instead of the input redirection line.

```powershell
$env:PYTHONUTF8 = '1'
Get-Content -Raw -Encoding utf8 skills/live-timeline/film/examples/sky.json | python ./sky/live/patch.py
```

Check the packet for nine shots, three chapters and the caveat. Confirm 9/12 to 12/12 means 75% to 100%, a gain of 25 percentage points. Then run `proof` and `render` as above with `./sky ./sky-review` and fresh destinations. Use `--synthetic` for all examples or reconstructions. Real footage, prompts, paid services, borrowed music and generated binaries are absent from this package.

## Shape the edit

The edit places each measured series at the time of its last visible reading, immediately after any events at that time. A series spanning chapters belongs to the chapter of its closing event. A closing reading without an event gets an unnamed part. Earlier readings can appear before the first selected event. State labels for starts and blockers appear in the captions as well as the picture.

The basic plan uses a generic cover, anonymous numbered chapters, event kinds, selected titles, start or blocker state, direct cause links and source positions. No other feed prose or measurements are included by default. The film is silent unless you request audio.

| Plan option | Effect |
| --- | --- |
| `--title "Public title"` | Supply an editorial cover title, up to 42 characters. The private run title is never copied. |
| `--event e004 --event e009` | Pick up to 16 visible event IDs. They play in source time order. Pick the ancestors too if you want their links to appear. |
| `--limit 6` | Automatic selection uses 2–16 events, default 8, or fewer if necessary. First and latest stay. It then favors chapter coverage, authored key beats, importance, turning points and explicit origins. Check that it kept the important problems. |
| `--chapters` | Include chapter titles, up to 30 characters. Adjacent selected beats in one chapter share a part. MP4 chapters include the cover in part one. |
| `--summaries` | Add the exact one-line summaries, up to 125 characters each. Selected titles are limited to 64 characters. Long or unsafe text stops planning. If the layout fails, use a shorter reviewed selection. |
| `--measure "Pass rate"` | Name a measured series exactly. Repeat for up to four. This selects readings across the whole visible run, even if you picked fewer events. Review all source indices. |
| `--unlinked` | Also admit readings without an event for explicitly named measures. Only use when provenance and scope have been checked by hand. Orphan references remain excluded. |
| `--portrait` | Recompose vertically at 1080 × 1920. Default is 1920 × 1080. The phone sheets test both small landscape players and portrait players. |
| `--hold 2` | Add 0–5 seconds to every shot. Runs over four minutes must be split. |
| `--synthetic` | Keep a synthetic label on the entire film. |
| `--score` | Synthesize *Meridian*, an original stereo score with a 120 BPM pulse, bowed chords, plucks, percussion and transitions. No sample files or external credits are needed for this score. |
| `--image e004=live/thumbs/check.png` | Replace the illustration on one selected event with exactly this approved image. Repeat for other events. Supply the same flags on proof and render. |
| `--narration ./voice.wav` | Add an explicitly approved voice recording starting at zero. Supply the same file on proof and render. No speech is generated. |

### Trace a claim

The planner uses the trusted skill validator and schema-2 times, including offsets. An event without a chapter inherits the most recent chapter start, with the last appended chapter winning ties. The planner refuses a private or hidden run. It excludes drafts, hidden lanes and chapters, private images, replaced events, sealed commitments and spend beats. The visibility policy is part of the reviewed packet. After a policy update, create and review a fresh plan.

The planner removes links to omitted records. It keeps only earlier, selected, direct `causedBy` links. The first appears in the moving **Came from** arc. All retained links are listed by shot in the review. Chronology alone never becomes a cause.

Measurements use only eligible readings. Values must be finite numbers, with positive denominators when present. The time order must be unambiguous. A difference requires the same lane, unit, denominator, comparison direction and note throughout, including the middle readings. A single point stays a single reading. Mixed bases show their endpoints with a reason and no difference. Identical units alone cannot establish comparable samples. Review the actual conditions and omit a series if they changed.

Percentage changes use percentage points. For counts out of a common total the calculation is `100 × (last − first) / total`. Other units use last minus first. Differences are rounded to three decimal places with small nonzero changes called out. No direction is described as an improvement. Endpoint notes are retained as qualifiers. The film reports recorded measurements. Independent replication requires a separate test.

### Approve images and sound

Inspect every pixel and confirm rights before naming an image. Use a direct, exact match to an event's `images[].path` or `full`. No choice images, automatic full-size substitutions or external URLs. Relative paths allow ASCII letters, digits, slash, dash, underscore and dot, without hidden components, private or keeper folders, encoding escapes or redirects. Use still PNG or JPEG up to 8 MiB each, 8192 pixels per side, 16 megapixels, and 32 MiB total. The frame contains the whole image. Source captions, filenames and image metadata stay out of the picture. Large screenshots can be unreadable. Prefer a separately reviewed detail that preserves the necessary context.

For narration, plan a silent cut first and record to its cue times. Check the recording and plan again with `--narration`. Choose uncompressed signed 16-bit PCM WAV, mono or stereo, 8–96 kHz, up to 64 MiB. Audio cannot outlast the cut. A shorter track is padded. With both options the score is lowered throughout. Only decoded PCM goes to the mixer. Check levels and listen for intelligibility. `captions.vtt` is timed picture text. If the voice differs, prepare and review a separate accessible transcript before sharing.

## Review, render and keep private

- **Review folder** contains `review.txt`, `edit.json` and `captions.vtt`. Source indices are zero-based. The edit stores frame counts, selected text, art, links, metric locators, recipe, media hashes and a renderer fingerprint. It contains no raw feed, run or machine identifiers, raw event IDs, absolute timestamps, owner, lane names, models, thread links, choices, detail, attachments, keeper state or spend fields. Treat it as sensitive. A common-pattern filter and configured denials cannot catch every name or secret in ordinary prose.
- **Deny rules** are checked against the feed. External deny lists and directory scans are refused. If those are required, have the owner prepare a trusted offline copy with the same protections as inline deny phrases. Never weaken an existing policy to make a film.
- **Approval** binds the packet byte for byte. Proof and render rebuild it from the source and selected files. Any change to a selected fact, approved media, program or review requires a new plan. Edits unrelated to the projection may leave it unchanged. The digest checks consistency, never the identity of the reviewer. Retain the approved packet, matching source, tool versions and authorized originals privately for a remake. A different platform, browser, font or codec can change pixels and bytes.
- **Proof folder** holds a midpoint JPEG per shot. Check text wrapping, image legibility, source labels and cause links. Never use the renderer against an untrusted checkout. Local Chromium receives only projected content and approved images, draws a frame by its index and runs offline. It never opens the live page.
- **Movie folder** contains `timeline.mp4`, `poster.jpg`, `captions.vtt`, `qa.json`, `sheet-390.jpg` and `sheet-844.jpg`. It uses 24 fps H.264, yuv420p, fast start, at most two video encoding threads and optional 48 kHz AAC. Local checks cover codec, chapter starts, exact frame count, flat and near-still frames, duration and, for sound, loudness and true peak. A failed encode creates no replacement movie. Review the decoded sheets and play through with sound before any handoff. Check that the last shot is honest.
- **Tests** from the checkout use `python tests/timeline-film.py` or `python tests/timeline-film.py --media` for two short real encodes. Both use disposable synthetic runs. The existing `python tests/smoke.py` needs no movie tools. On Windows set `PYTHONUTF8=1` in the current shell for these checks.

The [demo-video blueprint](../../../blueprints/demo-video/SKILL.md) explains the evidence and phone checks. The renderer here is specific to live timelines and works offline without the private production tooling.
