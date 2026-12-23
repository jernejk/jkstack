# jkstack

jkstack is a small pack of agent skills for developers who want visible progress, evidence they can inspect, and bounded review loops. It works with Claude Code and Codex. The timeline also reads T3 Code threads. Keep the parts that fit your work.

These skills are modified versions of skills the author uses day to day, adapted for general sharing. Private paths, personal model routing, account integrations and machine-specific details were removed, and risky defaults such as downloads, delegation and paid calls were made opt-in. They behave differently from the originals; [selection notes](docs/selection.md) list what changed.

| Skill | What it does |
| --- | --- |
| [live-timeline](skills/live-timeline/SKILL.md) | Put a long run on one page: what changed, what your feedback did, what is still wrong, a loose finish time and what you can do about it. Recording spends no model tokens and backs up the pictures, clips and sounds of the run. Works while the run goes or afterwards. [Present with Stage](skills/live-timeline/references/present.md) one beat at a time. |
| [run-film](skills/run-film/SKILL.md) | Turn that record into a film of about a minute: a recap of a finished run, or what happened so far, where it is heading and what you can decide. The first draft needs no model. |
| [deep-yt-analysis](skills/deep-yt-analysis/SKILL.md) | Study supplied video and captions, check frames and claims, and write a sourced HTML verdict. |
| [design-hill-climb](skills/design-hill-climb/SKILL.md) | Improve a real interface with blind reference comparisons and a fixed review budget. |
| [dep-investigate](skills/dep-investigate/SKILL.md) | Trace a dependency through its resolved graph and exact-version source. |

### live-timeline and run-film in action

Fifteen hours of agents on a racing game, told in 90 seconds. `run-film` made this film, partly from the page it shows. A small model and a middle one told those 15 hours for US$0.27; recording them took no tokens. Following a run live costs more, here about 16 cents an hour, because the page is then redrawn about once an hour.

https://github.com/user-attachments/assets/5b0a4216-9591-454c-ba47-53071ebf44d9

How the two fit together:

1. A recorder follows the run: the sessions of Claude Code, Codex or T3 Code, their helpers, commits and checks, and the pictures, clips and sounds in the run's own folders. It is a script, so it costs nothing, and the backup stays when an agent cleans up after itself.
2. A small model reads only what is new and writes it down in plain words. A better model redraws the page when there is something worth seeing.
3. The page fits the work. There is one short guide for each kind of work, such as [bugs](skills/live-timeline/work/bug.md), [research](skills/live-timeline/work/research.md) or [games](skills/live-timeline/work/game.md), and a run can use several.
4. While it runs, the page says how much longer it may take and what you would get if you let it run, set a time limit, wrap it up or steer it. The range is fitted to 91 finished runs and held for about three out of four of them, so treat it as a loose guess.
5. `run-film` drafts a film from the page. You or your agent improve the words and pictures, and it renders on your machine.

This is the part of the page that helps you decide while a run is still going:

![A panel of the page. It says: done in 3 to 11 hours, as a loose guess. Below it are the open steps and four choices: let it run, time-box it, wrap it up now, steer it.](docs/media/what-next.jpg)

For an illustrated documentary with narration, see [Field Notes](skills/live-timeline/film/README.md). For a dashboard, the [morning briefing exporter](docs/timeline-briefing.md) writes a local summary of decisions, results and blockers.

An earlier film shows a 30-minute run, from the first prompt to the finished app:

https://github.com/user-attachments/assets/82c5b0f4-86d0-493d-8315-0d0944d4bf23

<sub>Music: "Laserpack" by Kevin MacLeod (incompetech.com), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).</sub>

## Blueprints

Blueprints describe larger workflows whose tooling is too specific to bundle. Each one gives the method, formats and review steps, and describes the tools worth building. Setup does not install them: read one and adapt it, or link its folder into your skills directory yourself.

| Blueprint | What it covers |
| --- | --- |
| [demo-video](blueprints/demo-video/SKILL.md) | Evidence-first done videos, sprint demos, "Previously on" recaps, research, release, walkthrough and repro films. No renderer is bundled. |
| [babysit-pr](blueprints/babysit-pr/SKILL.md) | Watch a PR to ready: bot-comment triage, CI fixes, conflict and stale-approval rules, and the contract for a watcher that spends no model tokens while it waits. No watcher is bundled. |

## Install

Keep this checkout where it will stay. Setup creates links into it. It does not download tools, edit harness settings, or run any skill.

```sh
# Inspect first. A dry run writes nothing.
./setup --both --dry-run

# Claude Code: ~/.claude/skills
./setup --claude

# Codex: ~/.agents/skills
./setup --codex

# Or install for both harnesses.
./setup --both
```

Existing folders, files, and unrelated symlinks are refused before any links are created. Links already pointing here are left alone. Move an existing installation yourself before retrying. To uninstall, remove only the symlinks setup created. Removing the checkout breaks those links.

Use a skill by name, such as `/live-timeline` in Claude Code or `$live-timeline` in Codex. In Claude Code it is enough to describe the task. Codex 0.177 tells the model only the names of your skills and not what they are for, so name the skill there. live-timeline and run-film read a `references/local.md` in their folder first, if you write one: your name, time zone, private words, taste. Git ignores it. Resolve helper paths relative to the installed skill folder.

## Requirements

- Python 3.10 or later for setup and Python helpers.
- Claude Code or Codex for agent workflows. Model access is supplied by your harness.
- A modern browser for the timeline; `serve.py` serves it on your machine. Its helpers use the Python standard library. Reading T3 Code's database is optional and version dependent.
- Node 20 or later, FFmpeg and any Chrome, Chromium or Edge for run-film. It installs nothing.
- FFmpeg for local video frames. `yt-dlp` is optional and requires explicit download authorization. No browser cookies or paid transcription API are used.
- Your ecosystem tools for dependency inspection; the .NET helper needs .NET SDK 10+ and `jq`.
- For demo videos: browser automation, FFmpeg and an HTML-to-video renderer of your choice, plus licensed music.
- For PR babysitting: the GitHub CLI, authenticated for the repository, and a harness that can wake on a background command.
- Browser capture and independent model reviewers for design review. Set a round limit and spend ceiling first. A single-agent run reports that it lacks independent review.

## Privacy

Skills run with your agent's permissions. Keep private logs, media, keys, and denied terms outside any served folder. The timeline stores a last good feed in browser local storage; clear site data after sensitive runs. Its backup of pictures and its recorder files stay in the run folder, and `serve.py` does not serve them. Recording sends nothing anywhere. Telling sends words and pictures of the run to the model provider that the run itself uses, and only when you switch it on. Look at every picture yourself before you publish a page or a film. Deny lists help catch mistakes but do not make an unsafe folder safe to publish. Downloaded media and generated reports are not automatically licensed for redistribution.

See [selection and sharing notes](docs/selection.md) and [verification](docs/verification.md). MIT licensed; copyright 2026 Jernej Kavka. The working name is jkstack.
