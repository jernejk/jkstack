# T3 Code

**Source:** `t3:<thread id>`. Your own thread is `$T3CODE_THREAD_ID`, which is what `--source auto` uses. For another thread take the id from `t3_thread_list` or `t3_thread_search`, or from the thread's link. Pass ids exactly; delegated ids contain `%3A`, and that stays.

The recorder reads T3's local database (`~/.t3/userdata/statev2.sqlite`, or under `$T3CODE_HOME`) read-only. It follows the thread's delegated tasks to any depth, whichever provider they run on, and knows open questions and approvals. A thread on a linked machine is not in this database: record it on that machine.

**Its folders.** Media is backed up from the thread's project folder and worktrees, those of its delegates, the folders they write files in, T3's attachments, and temporary ones. Others need `--root FOLDER`.

**The models.** A thread can mix providers. Telling asks the provider of the lead, and that one then reads what the helpers of the others said as well. A thread whose own model was switched to another provider asks nobody until you choose. To choose, set `"scout"` and `"teller"` in `keeper/config.json`, or record without `--tell`.

**Keep it going.** `live/watch.py start` runs on its own; end your turn. It is not a background task of the thread, so it needs no `t3_background_wait`, and a delegate that babysits it only burns tokens.

**No `claude` or `codex` command?** Send the output of `live/tell.py --print teller` to a cheap model with `delegate_task`, save the answer and `--apply` it.

**Show it in the thread.** `python3 live/export.py page.html`, then `html_preview` and `html_render` with that file. A still picture in a message: Markdown with the absolute path. For the live page give the address of `watch.py --serve`.

**Steering.** The buttons on the page copy a complete message. The owner pastes it into the thread. Use `t3_thread_send`, `t3_thread_interrupt` or a queue change on somebody else's thread only when the owner asked for exactly that in this conversation.

**Good to know**
- An answer to a question counts as the owner's message, with the question as its context.
- A thread that finished can be picked up again. The watcher notices until its deadline; after that, start it again. "It is finished" may be out of date by the time you read it: look at the lanes that the recorder prints.
- The thread's pull requests come from `pull_request_create` and `gh pr create` alike.
