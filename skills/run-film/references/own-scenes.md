# A scene of your own

Do this for one moment, when showing it in the product's own shapes explains more than any type in the list: the path a bell flies, two timings laid over each other, a queue that fills up. Name the file in `film.json` (`"own": "scenes.mjs"`) and export a function with the name of the new type.

```js
import {W, H, part, lerp, inOut, out, back} from '/engine/kit.mjs'

// {"type": "throw", "at": {"hit": 6, "home": 12}, "beats": 16, "say": ["The bell comes *back*"]}
export async function throw_(g, s, t) {
  const {T} = g, m = s.marks                                   // m.hit and m.home are seconds now
  await g.backdrop(g.main, t)
  const there = inOut(part(t, 0, m.hit)), home = inOut(part(t, m.hit, m.home))
  const x = lerp(lerp(300, 1500, there), 300, home), y = 620 - 260 * Math.sin(Math.PI * (home || there))
  g.line([[300, 700], [1620, 700]], T.line, 6)
  g.pop(x, y, 1 + .3 * (1 - part(t, m.hit, m.hit + .3)) * (t > m.hit), () => g.dot(x, y, 46, T.accent, T.fg, 8))
  g.words(g.fit(s.say[0], {size: 110}), W / 2, 880, {since: t - s.marks.say[0], fill: T.fg, edge: false})
}
export {throw_ as throw}
```

## The rules

- The function gets second `t` of the scene and draws that moment. It remembers nothing and asks no clock and no random number, because pictures are drawn out of order by several browsers. Use `noise(i)` for scatter.
- Everything is placed in a picture of 1920 × 1080. Words end at 1006 so that a player's controls don't cover them.
- `at` in `film.json` gives moments in beats; they arrive as seconds in `s.marks`. So your scene lands on the music and the checks know about it. Set `beats` or `seconds`, or it stays as long as its words need.
- Automatic sounds don't know your scene. Add `"sounds": [{"play": "bell", "beat": 6}]`, one for each turn.
- Files it draws from belong into the scene's `"media"`, so that they are copied and known. Data goes into a module beside it: `import rows from '/film/rows.mjs'`. Its page is told to load nothing else, no other file and no address, so a slip shows up as an error. That is no wall: a program that means harm may find a way out.
- The check for private words reads every module in the folder of the film, also those in folders below it. While a picture is drawn it also reads each word that `fillText` and `strokeText` put on a canvas, so it finds one that your program puts together from pieces: `render` sees them all, `board` and `still` what they draw. A word that stands in a picture it cannot find.
- It can load the kit and the modules in the folder of the film, nothing from `node_modules` or from outside. Copy the one file you need next to it.
- It is a program that runs on this computer. Use a module that you wrote or have read, never one that came with somebody's files.

## What the kit has

| Call | Draws |
|---|---|
| `await g.shot(ref, t)` | the picture of a file at second t, to hand to the next three |
| `g.put(img, box, {at, zoom, r})` · `g.card(img, box)` · `g.phone(img, box)` | it in a box, on a card, in a phone |
| `await g.backdrop(ref, t, {dim})` | a soft version of a picture behind everything |
| `g.fit(text, {size, least, width, lines})`, then `g.words(fit, x, y, {since, align, fill})` | words that find their size and come in one by one; `y` is the top, `fit.height` how tall they are |
| `g.text(text, x, y, {size, role, align, max})` | one line; `y` is its baseline; `role: "head"` is the heavy face |
| `g.pill` · `g.stamp` · `g.bubble` | a label, a stamp that lands, a message |
| `g.box` · `g.line` · `g.path` · `g.dot` · `g.tick` · `g.cross` | shapes |
| `g.pop(x, y, k, draw)` · `g.fade(a, draw)` | what `draw` draws, scaled around a point or see-through |
| `g.scrim(a, height)` | a dark band under words on a picture |
| `g.T` | the colours: `bg fg soft card line accent onAccent second good bad warn ink paper glow` |

`part(t, from, to)` goes from 0 to 1 between two seconds. `inOut`, `out` and `back` shape it. `g.ctx` is the canvas itself for anything else. A function named `overlay(g, film, scenes, time)` is drawn over the whole film.

## A built-in scene inside yours

Several drawings on one wall, or a drawing in the corner of a clip: draw the built-in scene on a canvas of its own and put that where you want it.

```js
import {makeKit} from '/engine/kit.mjs'
import * as scenes from '/engine/scenes.mjs'
import {plan} from '/engine/plan.mjs'

async function tile(g, scene, t, box) {                       // scene: one line as in film.json
  const s = {...plan({scenes: [scene]}, null).scenes[0], n: 2, last: false}, c = new OffscreenCanvas(960, 540), x = c.getContext('2d'); x.scale(.5, .5)
  const kit = makeKit(x, g.T, g.media, (id, seconds) => g.shot({id, from: seconds}, 0)); kit.main = g.main; kit.zone = g.zone
  await scenes[scene.type](kit, s, Math.min(t, s.d - .05)); g.card(c, box)
  for (const [text, size] of kit.small ?? []) g.small.set(text, size)      // what was too small in there is reported, too
}
```

Look with `FILM still <folder> --at 12.4,13,13.6`: three moments of one movement show more than one. What is smaller than 40 pixels is reported.
