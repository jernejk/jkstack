# Architecture

For understanding, redesigning or refactoring a system. There are rarely screenshots; the picture is the diagram.

**The reader asks:** How does it fit together? What is wrong with that? What moved, and why this way? What does it cost to get there, and can we stop halfway?

**Catch while it runs**
- The map as it was understood at the start, even if it was wrong. Corrections are findings.
- Every boundary that moves: what talks to what, who owns the data, what became one or was split.
- Options with their price, and the one that won, with the reason in the decider's words.
- Facts that can be counted: callers, modules, cycles, lines removed, tables shared.
- What was read and what was not. An analysis of a third of the system must say so.

**Progress is** how much of the system is understood or moved, and which boundary is next. For a migration: parts on the new path out of all parts.

**How close to done:** starting while the map still changes with every file read; building while parts move; finishing when the old path has no callers. An analysis is done when new files stop changing the map.

**Blocks that fit:** `diagram` first, with `state` on every node and edge that moved. As soon as one is `new` or `gone`, the page can switch between before and after. `decision` for each fork in the road, `table` for options against the same questions, `steps` for the order of the move, `numbers` for what got simpler, `code` for the new boundary, `open` for what was not read or proven.

**Done looks like:** one diagram a newcomer understands in a minute, three decisions with their reasons, the first step anybody can take on Monday, and the risk that worries the author most.

**Mistakes to avoid**
- A diagram with forty boxes. Draw the seven that matter, then a second one for the part that hurts.
- Naming files where the reader needs roles.
- A recommendation without the option that nearly won.

**Pull in:** [performance](performance.md) when speed was the reason, [research](research.md) when options were tested, [bug](bug.md) when a fault exposed it, [ops](ops.md) for the roll-out.
