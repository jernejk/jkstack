# Codex

**Source:** `codex:<thread id>` or `codex:/path/to/rollout-….jsonl`. Your own thread is `$CODEX_THREAD_ID`, which is what `--source auto` uses. Other threads: `ls -t ~/.codex/sessions/*/*/*/rollout-*.jsonl | head`; the id is the last part of the file name. With `CODEX_HOME` set, look there.

The recorder reads the rollout file and those of the agents it spawned. Each becomes a lane with its model, start, end and last message.

**Its folders.** Media is backed up from the thread's folder, the folders it writes files in, `~/.codex/generated_images`, and temporary ones. Pictures it only looks at elsewhere need `--root FOLDER`.

**The sandbox.** Recording needs no network, only a run folder inside the workspace. Telling needs the network, because it calls a model, and the watcher has to outlive the command that starts it. So start `live/watch.py start … --tell` with approval to run outside the sandbox, or give the owner that one line for their own terminal. If you may not leave the sandbox, record without `--tell` and use `live/tell.py --print scout` and `--print teller` yourself at milestones.

**The models.** `live/tell.py` calls `codex exec` with its own short instructions and with apps, plugins, web search and shell switched off, in an empty folder. That starts at about 6,000 tokens instead of 15,000. If `claude` is installed as well and the owner agrees that a second provider reads the run, `"scout": "haiku"` in `keeper/config.json` starts at about 1,000.

**Show it.** `python3 live/watch.py start … --serve 8471` needs permission to open a local port. Without it: `python3 live/export.py page.html` and open the file.

**Steering.** The buttons copy a complete message for the owner to paste into the thread.

**Good to know**
- Close stdin when you script `codex exec` yourself (`< /dev/null`), or it waits.
- A thread that was compacted keeps its whole history in the rollout file, so nothing is lost for the page.
