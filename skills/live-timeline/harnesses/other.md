# Any other harness

The page does not care where the story comes from. Take the first of these that works.

1. **The harness drives Claude Code or Codex underneath.** Then their transcript exists: use [claude-code](claude-code.md) or [codex](codex.md).
2. **It has a transcript of its own.** Write a reader, about sixty lines: one file in `live/readers/` with `read(ref, cursor, opts) -> Batch`. The head of `live/readers/__init__.py` lists the seven kinds of item: owner, say, final, tool, ask, plan, note. Yield only what is newer than the cursor, never write to the harness's files, and add the name to `HARNESSES`. `claude_code.py` is the simplest example.
3. **It has none.** Scaffold with `--lanes "main:Main lane"` and without `--source`. Then
   - back up what is made: `python3 live/record.py --watch out/` once, then `live/watch.py start` picks up every new picture, clip and sound in that folder;
   - let the agent append one line per milestone to a lead log, or patch the feed itself: [by hand](../references/by-hand.md);
   - write the Overview with `live/front.py` at milestones.

**Models.** Nobody is asked until you name one, because the script cannot know whose model runs here. `keeper/config.json`, `"tell"` takes any command that reads a prompt on stdin and prints the answer:

```json
"tell": {"scout": {"cmd": ["my-cli", "--model", "small"]}, "teller": {"cmd": ["my-cli", "--model", "better", "--image", "{image}"]}}
```

`{image}` becomes the path of the contact sheet; leave it out for a model that cannot see, and it will choose pictures by their captions. Without any command, `live/tell.py --print scout` and `--apply scout FILE` work with whatever agent you have.

**Which models are good enough?** The scout must follow a JSON format and tell a decision from routine; the teller must see pictures and write plainly. On a 13-hour run Haiku 5.5 at low effort and Luna 6 at medium did well as scouts (Luna at low effort left out half of the run), and Sonnet 5.6 and Sol 6.2 at low effort as tellers. Try yours on a finished run first: `live/tell.py --deep`, then look at the page.
