# Feature

For something new a person or another program can use: an app feature, a tool, an integration, an API, a script.

**The reader asks:** What can I do now that I couldn't before? How do I try it? Which of my asks are in, which are not, and why? What did it break or leave out?

**Catch while it runs**
- The first time it works from end to end, however ugly. That is the real start of the story.
- Each ask of the owner and the change that answers it. Long messages hold several asks; follow them one by one.
- Choices that limit what can be done later: storage, permissions, what is on by default.
- Reviews, with the number of problems found and fixed per round.
- The screen or output of the finished thing with sample data that is safe to show.

**Progress is** asks answered out of asks made, split into in, being built and not doing.

**How close to done:** building until the end-to-end path works, steady while asks are ticked off, finishing when only reviews, documentation and installation are left. A review that still finds twenty problems means steady, not finishing.

**Blocks that fit:** put `calls` first when the owner asked for many things. `compare` for the screen people use, `steps` for how it is used, `numbers` for what got better, `decision` for what stays off or on a branch, `trend` for problems found per review, `code` only when a developer has to call it, `open` for what waits on the owner.

**Done looks like:** a demo of the real thing (a clip or three screens), one line on how to get it, every ask accounted for, and what was not tested on a real device or account.

**Mistakes to avoid**
- A list of commits. Nobody asked for commits.
- Calling something done that sits on a branch, behind a switch or in a pull request. Use "waits for you".
- Hiding an ask that was dropped. Say it was, and why.

**Pull in:** [interface](interface.md) for the screens, [bug](bug.md) when old faults had to go first, [architecture](architecture.md) when the design moved, [ops](ops.md) when it was installed or released.
