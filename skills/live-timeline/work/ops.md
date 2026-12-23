# Ops

For releases, migrations, infrastructure, incidents, clean-ups and setups.

**The reader asks:** What is live right now? Is anything at risk? Can we go back? Does anybody have to do something?

**Catch while it runs**
- Every step that changes something real, with its time and the check that followed.
- The way back, tested or not. Note when a step cannot be undone.
- The state before: versions, counts, sizes, who had access.
- Anything that reached people: minutes down, requests lost, messages sent.
- Steps that wait for a person: a sign-in, an approval, a purchase.

**Progress is** the step you are on, out of the plan, and what each environment runs.

**How close to done:** the step list says it. Finishing starts when the last change is live and only watching is left. Say how long the watching lasts.

**Blocks that fit:** `steps` with done, doing and next, `table` for environments against versions or items moved, `numbers` for before and after, `diagram` when the layout changed, `hunt` for an incident, `decision` for a pause or a way back, `open` with what the owner must do, in order.

**Done looks like:** what runs where, the check that proves it, the way back, what was cleaned up, what it costs now and who has to act.

**Mistakes to avoid**
- Host names, addresses, account ids or keys on the page. Name roles: "the public site", "the test server".
- Green ticks for steps nobody verified.
- An incident without its length and its effect on people.

**Pull in:** [bug](bug.md) for an incident's cause, [architecture](architecture.md) for a new layout, [performance](performance.md) when cost or speed was the reason.
