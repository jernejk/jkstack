# What kind of work is this?

A page about a bug hunt should not look like a page about a game. Pick one to three guides; the first one decides the order of the page.
Read only those files. They say what the reader wants to know, what to catch while it runs, which blocks fit and what "done" looks like.

| The work | Guide | It opens with | It ends with |
|---|---|---|---|
| A game, a scene, anything played or explored | [game](game.md) | the newest thing on screen | a build to play and a clip |
| A screen, a component, a page, a brand | [interface](interface.md) | before and after, side by side | every state, phone and desktop |
| Something new a person can use | [feature](feature.md) | what you can do now | a demo of the real thing |
| Something is broken | [bug](bug.md) | the symptom and the cause | the fix and its proof |
| Something is slow, large or expensive | [performance](performance.md) | the number, before and after | the number again, measured the same way |
| How a system works, a redesign, a big refactor | [architecture](architecture.md) | the picture of the system | the picture before and after, and what it cost |
| A question, a comparison, an evaluation | [research](research.md) | the answer so far and how sure it is | the answer, the evidence and what would change it |
| Releases, migrations, infrastructure, incidents | [ops](ops.md) | what is live and what is at risk | what runs where, and the way back |
| Audio, video, pictures as the product | [media](media.md) | the best take | the final cut and the takes that led to it |
| Text, talks, documentation | [writing](writing.md) | the argument in one line | the piece and what changed since the first draft |

## Work changes while it runs

- A bug hunt that ends in a new design needs `architecture` as well; one that ends in recordings needs `media`. Add the guide the moment the work turns. Don't restart the page.
- Keep the first guide first as long as the owner's question is still the first one they asked. Swap the order only when the result is something else.
- Three guides are the limit. If a fourth would fit, the page is trying to say too much.
- None fits? Answer three questions with the plainest blocks: what is different now, why this way, and what is left.

## For every kind

1. The owner's own words come first in value. Each message gets an answer: what it changed, or why nothing did.
2. Show the thing itself before talking about it. A picture, a clip, a number or a diagram, in that order of honesty for the kind of work.
3. A before is only possible if someone kept it. Take the first picture or the first measurement before the work starts.
4. Failure belongs on the page while it is still useful: what was tried, what it ruled out.
