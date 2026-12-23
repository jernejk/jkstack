# Claude Code

**Source:** `claude:<session id>` or `claude:/path/to/session.jsonl`. Your own session is `$CLAUDE_CODE_SESSION_ID`, which is what `--source auto` uses. Other sessions: `ls -t ~/.claude/projects/*/*.jsonl | head`; the folder name is the project path with dashes. With `CLAUDE_CONFIG_DIR` set, look there.

The recorder reads the session file and its subagents. A subagent becomes a lane with its own model, start, end and last word. Text in tool results is not read, except the output of shell commands, and of that only commits, pull request links and pass/fail counts.

**Its folders.** Media is backed up from the session's folder and worktrees, the folders it writes files in, and temporary ones. Pictures it only looks at elsewhere need `--root FOLDER`.

**Keep it going.** `live/watch.py start` runs on its own and survives the end of your turn. Don't use a background Bash task, a `/loop` or a subagent for it: they cost context or tokens, and they stop with the session.

**The models.** `live/tell.py` calls `claude -p` without tools, MCP servers, hooks or project instructions, in an empty folder, so a call starts at about 1,000 tokens instead of 15,000 or more. It uses the login the command line already has. No `claude` command, no telling: nothing else is asked in its place.

**Show it.** `python3 live/watch.py start … --serve 8471`, then give the owner `http://127.0.0.1:8471/`. Without a server: `python3 live/export.py page.html` and open the file.

**Steering.** The buttons copy a complete message for the owner to paste into the session.

**Good to know**
- A resumed session gets a new file. Add it as a second source: `python3 live/record.py --source claude:<new id>`.
- In a session on another machine or in the cloud, start the recorder there; there is no transcript here.
- Permission prompts: allow `python3 live/*.py` once. Write patches with the Write tool and pass the file; a heredoc with JSON asks for approval each time.
