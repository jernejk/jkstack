# So far: the run still works

The owner watches this to decide: let it run, give it a limit, wrap it up, or steer. Everything in it serves that decision. It is out of date the moment it is made, so every scene carries the time of its facts.

## The order

| Part | Share | What it does | Scenes |
|---|---|---|---|
| What you have now | 15 % | What the owner could open this minute, best picture first | `open` with a clip, or a `wipe`: before the run and now |
| What your words did | 30 % | Each message on the old picture, the wipe is the reply | `wipe` with `asked` |
| Three shelves | 10 % | In your hands, finished but not merged, being built | `show` |
| What is wrong | 10 % | The worst open fault, right before the road | `list`, `words`, or a clip of the fault |
| The road | 15 % | Open lanes, the range, the next steps | `road` |
| Your call | 20 % | Two to four options, each alone on the screen, then all together | `choices`, always last |

**Every product picture carries its shelf**, so that nobody takes a builder's folder for the product: `"tag": "Public"`, `"In the beta"`, `"Finished, not merged"` or `"Being built"`. Use the same words as the labels of a wipe: "Public" → "In the beta" says more than "Before" → "After". The draft tags what comes from helpers that are still at work; when their work was merged in the meantime, change it.

## The time left

An estimate here is a range, and an honest one is often wide. The recorder computes it from how long finished helpers took and how long the open ones have worked. It was fitted to 91 finished runs of one person, and in those same runs the end fell inside the range about three times out of four. Expect less from it for other people's work. When a range has run out and the run still works, the draft says that it takes longer, with a new range if there is one. So:

- Say the phase first: *just started*, *still building*, *finishing up*, *waiting for you*. That alone answers half the question.
- Then the range, in clock times, and one reason: "Three builders are *7 h* in."
- Narrow it only for a reason you can name: one review is left, the last merge runs. Then change `low` and `high` (minutes from now) in the `road` scene.
- Say what could break it, when you know: "Another round would add about *five hours*."
- Never promise the early end. "15 minutes to 5 hours" is a useful answer: it says nobody knows yet.

## The choices

Each option says what the owner gets, not what the agents do. Keep the same picture for an option wherever it appears.

- **Let it run:** what will exist at the end, and the late end of the range.
- **Give it 30 minutes** (or what fits): which finished things make it in, and what falls off the table. Name what could stop it, for example a review that is still out, and promise only what is within reach already: "The six cities, *if their review passes*."
- **Wrap up now:** what they keep, exactly as it is.
- **Steer it:** the one thing you would change, because of something the film just showed. Use the picture of that fault again.

Mark one with `"pick": true` if you have a reason. The reason has to be in the film. Offer it, don't act on it: a film about a run never changes the run.

## Before you render

- Read the record's headline and its open list again (`live/front.json`: `hero` and the block of type `open`). Is the worst thing there in the film?
- Is anything shown as done that is only built on somebody's branch? Tag it.
- Would the owner know after 20 seconds whether they like the direction?
- `FILM refresh` right before the render, then read every caption that holds a number or a time.
