# Verification

The local assembly was checked on macOS. Original skill files were hashed before copying and checked again after implementation. The supplied newer page was also hashed. All matched their original bytes.

## Commands and results

| Check | Result |
| --- | --- |
| `python3 tests/smoke.py` | Nine tests passed. All installs use temporary homes. |
| `python3 tests/timeline-browser.py` in a Python environment with Playwright and Chromium | Passed: a finished run at 1440 and 390 pixels in light and dark, a busy run at 390, Story and lanes at 390 and 1280, Live controls, and every mode at 390, 382 and 867. |
| `python3 tests/helper-integration.py` | Local NuGet package resolution/provenance and frame extraction from generated media passed. |
| Skill-creator frontmatter validator on every included skill | Six valid entrypoints: four skills and two blueprints. Descriptions are below 1024 characters. |
| `bash -n skills/dep-investigate/scripts/dep-snapshot.sh` | Passed. |
| Python syntax parsing of setup, helpers, and tests | Passed. |
| Git email check inside the repository | The configured identity was checked and is not copied into this report. |

The timeline checks initialize a temporary run, validate it, append a sample event with image metadata, resolve its reference, read it back, reject unsafe image paths without changing the installed feed, reject a sealed image, and preserve data on upgrade. Collection excludes private sources and avoids reprinting unchanged sources. Browser checks intercept requests locally, without a server or external network. They exercise the Live, Detail and Story modes and the default mode for running and finished runs, image loading with full links, quiet-gap folding on the run map, update drafts, malformed-feed recovery, the stale pill, collapsing the stream, "new since you last looked", phone tap targets, horizontal overflow, and JavaScript errors.

Setup checks cover a no-write dry run, both harnesses, a single harness, idempotence, existing folders/files/broken links, and parent symlinks. A conflict in either harness prevents all new links.

The dependency integration test uses a generated package and an explicitly local-only NuGet source with audit disabled. Inspection then uses `--no-restore`. This checks the actual .NET 10 CLI rather than a mock. The video test generates a one-second clip and extracts a frame. It does not fetch any video.

The demo-video blueprint check resolves every relative link in the blueprint and parses both brand profile templates. A deliberately broken link made it fail. The blueprint bundles no renderer, so no film was rendered from it. One independent review of the blueprint by a different model family found no privacy issues; its seven findings on review bounds, fake-clock capture, spec fields, template placeholders, renderer wording, portrait readability and encoding claims were applied.

The same link check covers the babysit-pr blueprint; a deliberately broken link in it made the test fail. Its `gh` flags and GitHub's `CLEAN` merge state were checked against current documentation and schema by an independent review from a different model family, which found no privacy issues. Its eight findings on re-checking before a merge, verifying the PR's head after a push, safe branch deletion, combining rulesets with classic protection, watcher precedence and state, the waiver wording, re-request authority, and unrelated CI fixes were applied.

## Privacy gate

A task-specific grep outside this repository scans every worktree file, hidden files, JSON, and filenames. Binary files would be searched as text too. No screenshot, source media, or demo data is bundled. The patterns cover the requested private paths, infrastructure and organization markers, personal email domains, email-like strings, phone numbers, common API-key formats and assignments, and UUIDs.

```text
private markers: 0 content hit(s); 0 filename hit(s)
email: 0 content hit(s); 0 filename hit(s)
phone: 0 content hit(s); 0 filename hit(s)
API-key-like: 0 content hit(s); 0 filename hit(s)
UUID: 0 content hit(s); 0 filename hit(s)
private hits: 0
```

No harmless content match needed an exception. The broad initial search briefly matched a URL-parser variable followed by a property name; that variable was renamed so even the literal infrastructure-marker search is clear. Copyright attribution and public source links remain intentionally. Standard Git author metadata is checked separately and retains the authorized personal identity; it is not skill content. Compressed Git objects are represented by their decoded committed contents, not treated as a meaningful raw-text privacy check.

Commit messages are checked for AI or model attribution trailers; history has none, and a local commit hook strips them. The gate runs before each local commit. Commit history contains only the sanitized assembly. The scan is a heuristic, not a guarantee that arbitrary future data is safe to share.

## Not verified

- Independent model reviews, design score convergence, model cost reporting, and long-running keeper operation were not exercised. No paid calls were made.
- Real T3 Code database collection was not run. Its optional adapter targets particular projection layouts and may need updating for another version. File-log collection was tested.
- Network video acquisition, site access, copyrighted-media redistribution, and full AI video verdict quality were not tested or certified.
- Real-home installation and live Claude Code/Codex skill discovery were not run. Temporary-home filesystem installation was verified.
- No screenshot from the supplied reference collection was used or privacy-certified. The README is text only.
- Cross-platform execution beyond macOS, large dependency graphs, concurrent writers, and long-duration browser behavior were not tested.
- The demo-video blueprint has not been followed end to end by a fresh agent, and its described extensions are not bundled or tested here.
- The babysit-pr blueprint bundles no watcher. No watcher was built from its contract here, and no PR was babysat from it.
- Nothing was published or deployed.


## Optional documentary checks on Windows

Run `python tests/timeline-film.py` for Python-only planning and privacy checks. Use `python tests/timeline-film.py --media` to include the real local renderer. See [the film guide](../skills/live-timeline/film/README.md) for the tools and a reproducible, entirely synthetic story. No movie is included in this repository.

The 17 film checks cover planning, visibility, image validation and local rendering. Run `python tests/timeline-briefing.py` for the nine dashboard summary checks. They use temporary work folders, including an offline export with an empty executable search path. They cover deterministic chronological selection, source locators, direct links, replaced and hidden records, malformed readings, changed bases, percentages, external deny sources, safe paths, tampered packets, and changed image or voice bytes. Media checks rendered a silent wide cut and a portrait cut with explicitly selected PNG pixels, synthesized music and a test waveform in place of human narration. The deny check was exercised again after adding coverage for the editorial cover title.

Set `$env:PYTHONUTF8 = '1'` in the current PowerShell session before running the smoke suite. Passing UTF-8 mode only to the parent process can leave its child processes writing legacy console bytes. In the documentary development run, the latter configuration produced six decoding-related errors. With the inherited environment all 64 existing smoke tests passed. The Node WebKit checks also passed for live and offline timelines at all six test sizes.

## Live Timeline regression checks on Windows

For Stage alone run `python tests/timeline-browser.py --stage` with the same Chromium setup as the full suite. It scaffolds the [synthetic North Pier run](../skills/live-timeline/references/stage-example.json), opens the live page using intercepted requests, and loads a real exported file offline. The checks cover all nine slides at 1440×900, 382×580, 951×585 and 669×867, keyboard and touch controls, reduced motion, navigation through linked beats, live updates and return to a scrolled reader. Setting `TIMELINE_EVIDENCE` also saves PNGs of both presentations.

Run `python tests/timeline-browser.py --webkit` with Node Playwright on the module path and its WebKit browser available for the separate touch and resize checks. These include reopening Live after Stage across changes in orientation. The tests emulate viewport sizes and input, so physical devices and projectors may render type differently.

Run `python tests/smoke.py` and `python tests/timeline-browser.py` with Python UTF-8 mode enabled. The browser runner requires Python Playwright and local Chromium. Set `TIMELINE_CHROMIUM` to a compatible executable if needed. Set `TIMELINE_EVIDENCE` to a dedicated output directory to capture synthetic desktop and phone PNGs and a silent WebM walkthrough with Playwright's local FFmpeg. The capture overwrites its named outputs there.

The smoke fixtures isolate both home variables and omit inherited thread selection. They exercise upgrade, draft cause resolution, deny rules, removal of replaced content and overwrite refusal. Chromium checks the two-hour chart, quiet-lane navigation, progress, unchanged row identity, offline polling and reconnect. It also opens a real exported file offline, advances its clock, switches modes and checks that injected markup stays inert, browser storage stays empty and only the document loads. The walkthrough uses a synthetic migration, intercepted requests and normal browser interactions. It does not demonstrate a production run or measure keeper model quality.
