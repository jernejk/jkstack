# Bug

For something broken: a crash, wrong data, a flaky test, a security hole, "it stopped working".

**The reader asks:** What went wrong and who felt it? What was the cause, in one sentence? Is it really fixed? Could it come back, or be somewhere else too?

**Catch while it runs**
- The symptom as somebody saw it: a message, a wrong number, a picture. Take it before the fix; afterwards it is gone.
- The first time it can be repeated on purpose. This is the turning point of every hunt.
- Each suspect and what cleared it. Ruled-out causes are progress, and they save the next person a day.
- The smallest change that fixes it, and the test that fails without it.
- Detours. A hunt that opens a second problem gets a second `hunt`, not a longer first one.

**Progress is** suspects left, and whether it can be repeated. Never a percentage.

**How close to done:** starting until it can be repeated: say openly that nobody can tell how long that takes. Building while suspects are tested. Finishing once the cause is known and the fix has a test. Give a wide range before the cause is known, a narrow one after.

**Blocks that fit:** `hunt` carries the story. `code` for the few lines that mattered, `steps` for a chain of events where one thing led to another, `compare` when the symptom is visible, `trend` when it is a rate, `table` for where else it was looked for, `open` for what could still go wrong.

**Done looks like:** symptom, cause, fix and proof on one screen. The proof names the check: a test that failed before, a rate back to normal, the same steps repeated.

**Mistakes to avoid**
- "Fixed an issue where…" without the cause. If the cause is not known, say so: the symptom is gone, the cause is open.
- A screenshot of code as evidence that it works.
- Leaving out the damage: how long, how many, what had to be repaired by hand.

**Pull in:** [architecture](architecture.md) when the fix moved boundaries, [performance](performance.md) when slow was the bug, [media](media.md) when a recording explains it best, [ops](ops.md) when it was live.
