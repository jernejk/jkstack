# Verification

The local assembly was checked on macOS. Original skill files were hashed before copying and checked again after implementation. The supplied newer page was also hashed. All matched their original bytes.

## Commands and results

| Check | Result |
| --- | --- |
| `python3 tests/smoke.py` | All tests passed. All installs use temporary homes. |
| `python3 tests/run-page.py` | All tests passed: the recorder, the backup, the telling, the watcher, the server and the exported copy. See [below](#the-recorder-the-overview-and-run-film). |
| `node --test tests/run-film.mjs` | All tests passed, with FFmpeg and a real browser. Without them, the tests that need them are skipped. |
| `python3 tests/timeline-browser.py` in a Python environment with Playwright and Chromium | Passed: a finished run at 1440 and 390 pixels in light and dark, a busy run at 390, Story and lanes at 390 and 1280, Live controls, every mode at 390, 382 and 867, a composed Overview at 1280 and 390, live and exported, and 196 fields of its files with an attack in them. |
| `python3 tests/helper-integration.py` | Local NuGet package resolution/provenance and frame extraction from generated media passed. The December 2026 run skipped the NuGet part, because that machine has no .NET 10 SDK. |
| Skill-creator frontmatter validator on every included skill | Seven valid entrypoints: five skills and two blueprints. Descriptions are below 1024 characters. |
| `bash -n skills/dep-investigate/scripts/dep-snapshot.sh` | Passed. |
| Python syntax parsing of setup, helpers, and tests | Passed. |
| Git email check inside the repository | The configured identity was checked and is not copied into this report. |

The timeline checks initialize a temporary run, validate it, append a sample event with image metadata, resolve its reference, read it back, reject unsafe image paths without changing the installed feed, reject a sealed image, and preserve data on upgrade. Collection excludes private sources and avoids reprinting unchanged sources. Browser checks intercept requests locally, without a server or external network. They exercise the Live, Detail and Story modes and the default mode for running and finished runs, image loading with full links, quiet-gap folding on the run map, update drafts, malformed-feed recovery, the stale pill, collapsing the stream, "new since you last looked", phone tap targets, horizontal overflow, and JavaScript errors.

Setup checks cover a no-write dry run, both harnesses, a single harness, idempotence, existing folders/files/broken links, and parent symlinks. A conflict in either harness prevents all new links.

The dependency integration test uses a generated package and an explicitly local-only NuGet source with audit disabled. Inspection then uses `--no-restore`. This checks the actual .NET 10 CLI rather than a mock. The video test generates a one-second clip and extracts a frame. It does not fetch any video.

The demo-video blueprint check resolves every relative link in the blueprint and parses both brand profile templates. A deliberately broken link made it fail. The blueprint bundles no renderer, so no film was rendered from it. One independent review of the blueprint by a different model family found no privacy issues; its seven findings on review bounds, fake-clock capture, spec fields, template placeholders, renderer wording, portrait readability and encoding claims were applied.

The same link check covers the babysit-pr blueprint; a deliberately broken link in it made the test fail. Its `gh` flags and GitHub's `CLEAN` merge state were checked against current documentation and schema by an independent review from a different model family, which found no privacy issues. Its eight findings on re-checking before a merge, verifying the PR's head after a push, safe branch deletion, combining rulesets with classic protection, watcher precedence and state, the waiver wording, re-request authority, and unrelated CI fixes were applied.

## The recorder, the Overview and run-film

Checked on macOS in December 2026.

**What the suites cover.** `run-page.py` writes small made-up sessions in the formats of Claude Code, Codex and T3 Code, and checks that each becomes a run with its helpers, requests, commits, checks and files. It checks that a picture the run deletes stays in the backup, that files outside the run's own folders are left alone and counted, that nothing is told twice, that a broken or invented answer from a model is refused, that no provider but the lead's is asked, that the daily limit stops the models and not the recording, that a run or a helper that broke off is not called finished, that a call the provider refuses costs nothing and is not repeated every ten minutes, that denied words leave neither with the page nor with a prompt, that an exported copy holds no message as it was typed, and that the server answers its allow-list and nothing else. No model is called: a stand-in answers. `run-film.mjs` checks timing, the first draft, the warnings about numbers, quotes, private words in every way they can be written, and unreadable text, sound levels, what a scene of one's own may load, and single drawn frames. It checks that a finished film survives a render that fails, is stopped or loses its encoder at the last moment, that a stopped one leaves no program or half file behind, and that copies never land on somebody's own picture. It also renders small films from start to finish. The browser suite draws a composed Overview, live and as an exported file, and then puts an attack string into every field of the three files behind it, one field at a time: nothing ran and no script failed. The new tests for the findings below failed on the code as it was before.

**Reviews.** A model from another lab reviewed the recorder and the page, and another session of it the film tool, its pages and the film. They reported 24 findings, among them files taken from outside the run, a second provider reading a transcript, raw messages in an export, and a sound mix that could cut a finished film. Fresh sessions of the same model then looked again, four more times, and every time something was left: fixes that covered only a part of a case, and new ways past the check for private words. All of it was confirmed in the code and fixed, and each fix has a test where one can be written. One finding was left as it is on purpose: a picture and its dark version count as the same view. The fifth look, at the last fixes only, still found five points, such as a private word in an encoded link and a log that was a link to another file. They are fixed and tested as well. Then CodeRabbit, an automated reviewer, read the whole pull request and raised about 40 points. Those that could show a private word, lose something or tell a run wrongly came first: two sessions in one run that wrote over each other, a title with a private word in a page's first lines, a copy that left out why a helper had stopped, a helper that worked again between two passes. They are fixed, and the tests written for them fail on the code of before. Two were no faults: a source that cannot be read adds nothing for a model to see, and session files of Codex 0.177.1 do hold the records that the reader looks for. Three small ones are open: `film.mjs look` with `--from` or `--to` has no sound, `film.mjs refresh` does not bring in a helper that had no room on the road at first, and `film.mjs new --force` keeps the old list of copies, whose entries are compared with the file by size and time. A model from another lab read these fixes, too, and found eight more points, such as a session without an id that took strangers for its helpers, a refused change that still put a picture on the page, and a start-over that could lose the list of private words. They are fixed, each with a test. Those eight fixes had no outside look. The one in the page itself, an Overview that goes when its file is gone, has no test of its own.

**Real runs.** The recorder also read three real runs of the author: a racing game that agents worked on for 15 hours (28,479 steps, 3,049 files backed up), a finished small game, and a private desktop app. Taking only from a run's own folders leaves out one of 3,147 files of the first, none of the 115 of the second, and 7 of the 208 of the third. A sample of 207 backed-up files was compared with its recorded SHA-256 sums, and all matched. Telling the 15 hours took ten calls of a small model and two of a middle one; Claude Code counted US$0.27 for them. The watcher then followed the game to its end on its own. All 17 hours and 42 minutes took 22 calls and US$0.84: US$0.15 to catch up on the first 13 hours in one go, and after that about US$0.16 an hour, nearly all of it for one redraw an hour. The owner picked the game up again 47 minutes after that end. The watcher missed it, because it then stopped half an hour after an end; now it goes on looking until its deadline, for no tokens. That evening a usage limit stopped five helpers of the game in the middle of their work, and the page called them finished. It now says that they stopped, and why.

**The finish-time range** is fitted to 91 finished runs of the author and checked on the same runs: the true end fell inside the range 43% of the time at first and 77% after the fit. It has not been tested on anyone else's runs, so expect it to be less accurate for you. On the racing game the page gave five forecasts in four hours, and three held the true end. The other two, both from before the owner set a limit of two hours, said later than it was. The one after that limit said 20 to 75 minutes; it took 35.

**The film in the README** is 90 seconds at 1080p60, made with run-film, three scenes of its own and a recording of the page. Its numbers come from the run's record as it stood that afternoon. A model from another lab reviewed the picture and the claims, and the findings were applied. The sound was measured (-14.1 LUFS, -1.7 dBTP) and listened to by a model, not by a person.

## Privacy gate

A task-specific grep outside this repository scans every worktree file, hidden files, JSON, and filenames. Binary files would be searched as text too. No feed, clip or demo data of a real run is bundled; run-film brings only its own fonts, effects and music. The README has one picture, a part of a page about a public game, and it was looked at before it was added. The patterns cover the requested private paths, infrastructure and organization markers, personal email domains, email-like strings, phone numbers, common API-key formats and assignments, and UUIDs.

The first release had no hit at all:

```text
private markers: 0 content hit(s); 0 filename hit(s)
email: 0 content hit(s); 0 filename hit(s)
phone: 0 content hit(s); 0 filename hit(s)
API-key-like: 0 content hit(s); 0 filename hit(s)
UUID: 0 content hit(s); 0 filename hit(s)
private hits: 0
```

The December 2026 changes have hits in the tests only, for session ids and two e-mail addresses that were made up for them, besides the attachment links in the README and chance matches inside binary files. Every version of a file in the new commits was searched as well, not only the last one. The broad initial search briefly matched a URL-parser variable followed by a property name; that variable was renamed so even the literal infrastructure-marker search is clear. Copyright attribution and public source links remain intentionally. Standard Git author metadata is checked separately and retains the authorized personal identity; it is not skill content. Compressed Git objects are represented by their decoded committed contents, not treated as a meaningful raw-text privacy check.

Commit messages are checked for AI or model attribution trailers; history has none, and a local commit hook strips them. The gate runs before each local commit. Commit history contains only the sanitized assembly. The scan is a heuristic, not a guarantee that arbitrary future data is safe to share.

## Not verified

- The model reviewers and the score convergence of design-hill-climb, and the older keeper lane over a long run, were not exercised.
- The recorder read real sessions of Claude Code, Codex and T3 Code in the versions the author had installed. All three keep sessions in formats of their own that can change; the recorder prints a warning when it cannot read one. Other harnesses can write a lead log by hand, which was tested with made-up logs only.
- The recorder and run-film were not run on Windows or Linux. The composed Overview was opened in WebKit at six sizes, but not on a real phone.
- Network video acquisition, site access, copyrighted-media redistribution, and full AI video verdict quality were not tested or certified.
- live-timeline and run-film are installed in the author's own home. Fresh Claude Code sessions that were asked in ordinary words, without the name of a skill, found the right one: Sonnet 5.6 made the page of a 19-hour run, told for 71,237 tokens or US$0.17, and at low effort a film of 71 seconds from it in two and a half minutes. Codex 0.177 lists both by name only, and no fresh Codex session was tried. For the other skills only the installation was checked, in a temporary home.
- No screenshot from the supplied reference collection was used or privacy-certified.
- Cross-platform execution beyond macOS, large dependency graphs, concurrent writers, and long-duration browser behavior were not tested.
- The demo-video blueprint has not been followed end to end by a fresh agent, and its described extensions are not bundled or tested here.
- The babysit-pr blueprint bundles no watcher. No watcher was built from its contract here, and no PR was babysat from it.
- Nothing was deployed. The films in the README are attachments on GitHub, not files of this repository.

## Optional documentary checks on Windows

Run `python tests/timeline-film.py` for Python-only planning and privacy checks. Use `python tests/timeline-film.py --media` to include the real local renderer. See [the film guide](../skills/live-timeline/film/README.md) for the tools and a reproducible, entirely synthetic story. No movie is included in this repository.

The film checks cover planning, visibility, image validation and local rendering. Run `python tests/timeline-briefing.py` for the dashboard summary checks. They use temporary work folders, including an offline export with an empty executable search path. They cover deterministic chronological selection, source locators, direct links, replaced and hidden records, malformed readings, changed bases, percentages, external deny sources, safe paths, tampered packets, and changed image or voice bytes. Media checks rendered a silent wide cut and a portrait cut with explicitly selected PNG pixels, synthesized music and a test waveform in place of human narration. The deny check was exercised again after adding coverage for the editorial cover title.

Set `$env:PYTHONUTF8 = '1'` in the current PowerShell session before running the smoke suite. Passing UTF-8 mode only to the parent process can leave its child processes writing legacy console bytes. In the documentary development run, the latter configuration produced six decoding-related errors. With the inherited environment all 64 existing smoke tests passed. The Node WebKit checks also passed for live and offline timelines at all six test sizes.

## Live Timeline regression checks on Windows

For Stage alone run `python tests/timeline-browser.py --stage` with the same Chromium setup as the full suite. It scaffolds the [synthetic North Pier run](../skills/live-timeline/references/stage-example.json), opens the live page using intercepted requests, and loads a real exported file offline. The checks cover all nine slides at 1440×900, 382×580, 951×585 and 669×867, keyboard and touch controls, reduced motion, navigation through linked beats, live updates and return to a scrolled reader. Setting `TIMELINE_EVIDENCE` also saves PNGs of both presentations.

Run `python tests/timeline-browser.py --webkit` with Node Playwright on the module path and its WebKit browser available for the separate touch and resize checks. These include reopening Live after Stage across changes in orientation. The tests emulate viewport sizes and input, so physical devices and projectors may render type differently.

Run `python tests/smoke.py` and `python tests/timeline-browser.py` with Python UTF-8 mode enabled. The browser runner requires Python Playwright and local Chromium. Set `TIMELINE_CHROMIUM` to a compatible executable if needed. Set `TIMELINE_EVIDENCE` to a dedicated output directory to capture synthetic desktop and phone PNGs and a silent WebM walkthrough with Playwright's local FFmpeg. The capture overwrites its named outputs there.

The smoke fixtures isolate both home variables and omit inherited thread selection. They exercise upgrade, draft cause resolution, deny rules, removal of replaced content and overwrite refusal. Chromium checks the two-hour chart, quiet-lane navigation, progress, unchanged row identity, offline polling and reconnect. It also opens a real exported file offline, advances its clock, switches modes and checks that injected markup stays inert, browser storage stays empty and only the document loads. The walkthrough uses a synthetic migration, intercepted requests and normal browser interactions. It does not demonstrate a production run or measure keeper model quality.
