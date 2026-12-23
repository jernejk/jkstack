// The scene types. Each one draws the picture at second t of itself from its own data and the marks of the plan, and remembers nothing.
import {W, H, clamp, lerp, part, out, inOut, back, noise, alpha} from './kit.mjs'
import {ref} from './plan.mjs'

const X = 120, LOW = 1006  // left edge of the words, and where captions end
const list = v => v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]
const count = t => String(t).replace(/\*/g, '').replace(/\|/g, ' ').trim().split(/\s+/).length
const big = t => { const n = count(t); return n <= 4 ? 156 : n <= 7 ? 128 : n <= 11 ? 108 : 92 }
// The caption that stands at second t, and for how long it has.
const speak = (s, t) => { let i = -1; s.marks.say.forEach((m, j) => { if (t >= m - 1e-6) i = j }); return i < 0 ? null : {text: s.say[i], since: t - s.marks.say[i], i} }
const leaving = (s, t) => s.asked ? part(t, answer(s) - .25, answer(s)) : 1
const answer = s => s.say.length ? s.marks.say[0] : s.marks.turn?.[0] ?? s.d

// Where a picture goes and where the words go with it.
function place(g, r, s, {two = false} = {}) {
  const m = g.media[r.id], shape = g.shape(s.frame ? {frame: s.frame, ...r} : r), a = m.w / m.h, texts = [...s.say, s.title ?? ''].filter(Boolean)
  if (shape === 'full') return {shape, b: {x: 0, y: 0, w: W, h: H}, words: 'low', top: s.clocked ? 96 : 48}
  if (shape === 'phone' || a < 1.1) {
    const h = s.clocked ? 880 : 944, y = s.clocked ? 150 : (H - h) / 2, each = Math.min(two ? 446 : 640, h * a), w = two ? each * 2 + 74 : each, x = W - (two ? 100 : 170) - w
    return {shape, side: true, b: {x, y: y + (h - Math.min(h, each / a)) / 2, w: each, h: Math.min(h, each / a)}, b2: {x: x + each + 74, y: y + (h - Math.min(h, each / a)) / 2, w: each, h: Math.min(h, each / a)}, words: {x: X, w: x - X - 90}}
  }
  // One line under the picture when that stays readable, two when it does not.
  let top = LOW; for (const t of texts) { const one = g.fit(t, {size: 92, least: 76, width: 1720, lines: 1}), f = one.sizes.length === 1 && one.sizes[0] <= 1720 ? one : g.fit(t, {size: 84, width: 1720, lines: 2}); top = Math.min(top, LOW - f.height) }
  const y0 = s.clocked ? 140 : g.dated ? 128 : 56, h = top - y0 - 44, w = two ? 850 : Math.min(1800, h * Math.min(a, 2.4)), hh = Math.min(h, w / Math.min(a, 2.4))
  return {shape, b: {x: two ? 90 : (W - w) / 2, y: y0 + (h - hh) / 2, w, h: hh}, b2: {x: W - 90 - w, y: y0 + (h - hh) / 2, w, h: hh}, words: 'under'}
}
function picture(g, r, img, p, t, d, b = p.b) {
  const cam = g.camera(r, t, d), m = g.media[r.id], ring = () => { if (r.spot) p.mark = g.spot(img, b, cam, r.spot, part(t, spotAt(r, d), spotAt(r, d) + .5), p.shape === 'full' ? 0 : p.shape === 'phone' ? b.w * .13 : 26) }
  if (p.shape === 'full') { g.put(img, b, cam); return ring() }
  // A page that is much longer than its frame is read from the top, slowly.
  if (!r.focus && !r.pan && !r.spot && m.h / m.w > b.h / b.w * 1.25) cam.at = [.5, lerp(0, Math.min(1, b.h / b.w * m.w / m.h * 1.6), inOut(part(t, .8, d)))]
  p.shape === 'phone' ? g.phone(img, b, cam) : g.card(img, b, cam); ring()
}
// The ring comes when the eye has seen the picture, and after the camera has arrived if it moves in.
const spotAt = (r, d) => r.spotAt ?? ((r.zoom ?? 1) > 1.25 ? Math.min(2.2, d * .55) : Math.min(.8, d * .3))
// The owner's message with nothing else to look at. It leaves when the picture comes.
const alone = (g, s, t) => { const f = g.fit(s.asked.text, {size: 116, least: 72, width: 1560, lines: 4, role: 'text', lead: 1.14}); g.bubble(s.asked, X, Math.max(230, 470 - f.height / 2), 1680, t - .1, {size: 116, lines: 4, leave: part(t, s.marks.cuts[0] - .2, s.marks.cuts[0])}) }
const under = (g, s, p, t) => p.shape === 'full' ? null : g.backdrop(ref(s.back) ?? g.main, t)

// The owner's message and the words of a scene that shows pictures.
function speech(g, s, t, p) {
  const now = speak(s, t), {T} = g
  if (p.words === 'low') {
    const texts = s.say.map(x => g.fit(x, {size: big(x), width: 1700, lines: 2})), tall = Math.max(0, ...texts.map(f => f.height))
    if (tall) g.scrim(part(t, s.marks.say[0] - .1, s.marks.say[0] + .2), tall + 260)
    if (s.asked) { g.scrim(.75 * (1 - leaving(s, t)), 620, 'high'); g.bubble(s.asked, 96, s.clocked || g.dated ? 214 : 150, 1500, t - .1, {leave: s.say.length ? leaving(s, t) : 0, size: 92}) }
    if (now) { const f = texts[now.i]; g.words(f, W / 2, LOW - f.height + f.size * .16, {since: now.since}) }
  } else if (p.words === 'under') {
    if (now) { const one = g.fit(now.text, {size: 92, least: 76, width: 1720, lines: 1}), f = one.rows.length === 1 && one.sizes[0] <= 1720 ? one : g.fit(now.text, {size: 84, width: 1720, lines: 2}); g.words(f, W / 2, LOW - f.height, {since: now.since, fill: T.fg, edge: false}) }
    if (s.asked) g.bubble(s.asked, 96, s.clocked || g.dated ? 200 : 130, 1400, t - .1, {leave: s.say.length ? leaving(s, t) : 0, size: 84})
  } else {
    const {x, w} = p.words, q = s.asked, bubble = q ? g.fit(q.text, {size: 72, least: 50, width: w - 96, lines: 5, role: 'text', lead: 1.14}).height + 84 : 0
    const f = now && g.fit(now.text, {size: w > 1500 ? Math.min(big(now.text) * 1.35, 168) : Math.min(big(now.text), 116), least: 58, width: w, lines: w > 1500 ? 4 : 5}), all = (q ? bubble + 90 : 0) + (f ? f.height : 0), y = q ? Math.max(170, (H - Math.max(all, bubble + 300)) / 2) : (H - (f?.height ?? 0)) / 2
    if (q) g.bubble(q, x, y, w, t - .1, {size: 72, lines: 5})
    if (f) g.words(f, x, q ? y + bubble + 90 : y, {since: now.since, align: 'left', fill: T.fg, edge: false})
    // Words beside a picture point at the ring in it.
    if (f && p.mark) { const {x: mx, y: my, r, k} = p.mark, x0 = x + f.sizes[0] + 30, y0 = (q ? y + bubble + 90 : y) + f.size * .5, x1 = mx - r - 26, n = Math.round(24 * part(k, .4, 1)), at = j => { const e = j / 24; return [lerp(x0, x1, e), lerp(y0, my, inOut(e)) - Math.sin(e * Math.PI) * 26] }
      if (x1 - x0 > 90 && n > 1) { g.path(Array.from({length: n + 1}, (_, j) => at(j)), T.accent, 9); if (n === 24) g.path([[x1 - 26, my - 22], [x1, my], [x1 - 26, my + 22]], T.accent, 9) } }
  }
}
const label = (g, text, p, b, side, tone) => { if (!text) return
  const {T} = g, [fill, colour] = tone === 'new' ? [T.accent, T.onAccent] : [alpha(T.ink, .86), T.paper]
  p.shape === 'full' ? g.pill(text, side === 'left' ? 60 : W - 60, p.top ?? 48, {align: side, fill, colour, size: 52}) : g.pill(text, b.x + b.w / 2, b.y + b.h - (p.shape === 'phone' ? 34 : 38), {align: 'center', fill, colour, size: 42, max: b.w - 30}) }

// Pictures and clips, cut on the beat.
export async function show(g, s, t) {
  const all = list(s.media).map(ref), cuts = s.marks.cuts; let i = 0; cuts.forEach((c, j) => { if (t >= c - 1e-6) i = j })
  const r = all[i], since = t - cuts[i], d = (cuts[i + 1] ?? s.d) - cuts[i], p = place(g, r, s)
  if (since < 0) { await g.backdrop(ref(s.back) ?? r, t, {dim: .6}); return p.side || !s.asked ? speech(g, s, t, p) : alone(g, s, t) }
  const img = await g.shot(r, since); await under(g, s, p, t)
  const enter = p.shape === 'full' ? 1 : i || s.n === 1 ? 1 : back(part(since, 0, .4))
  g.pop(p.b.x + p.b.w / 2, p.b.y + p.b.h / 2, p.shape === 'full' ? 1 + (s.asked && !i ? .08 : .03) * (1 - out(part(since, 0, s.asked && !i ? .5 : .3))) : lerp(s.asked && !i ? .8 : .92, 1, enter), () => picture(g, r, img, p, since, d))
  if (s.tag) label(g, s.tag, {shape: 'full', top: p.top}, null, 'right', 'new')
  speech(g, p.side ? s : {...s, asked: null}, t, p)
}
// The same view twice: the new one is drawn over the old one, along a slanted line that comes from the right. So while both can be seen,
// the old one is on the left, as in a pair and on the page's slider.
export async function wipe(g, s, t) {
  const pairs = s.pairs ?? [s], m = s.marks; let i = 0; m.pairs.forEach((c, j) => { if (t >= c - 1e-6) i = j })
  const q = pairs[i], since = t - m.pairs[i], d = (m.pairs[i + 1] ?? s.d) - m.pairs[i], a = ref(q.before), b = ref(q.after), labels = q.labels ?? s.labels ?? ['Before', 'After']
  const p = place(g, b, s), h0 = m.hold ?? 0, k = h0 ? .5 * inOut(part(t, m.turn[i], m.turn[i] + .55)) + .5 * inOut(part(t, m.turn[i] + .55 + h0, m.turn[i] + 1.1 + h0)) : inOut(part(t, m.turn[i], m.turn[i] + .6)), {ctx, T} = g, x0 = p.b.x, w = p.b.w, y0 = p.b.y, h = p.b.h, lean = h * .065, x = lerp(x0 + w + lean + 8, x0 - lean - 8, k)
  await under(g, s, p, t)
  // Both sides share one camera, so nothing but the change moves.
  const shape = {...p, shape: p.shape}
  if (k < 1) { const img = await g.shot(a, since); picture(g, {...a, focus: a.focus ?? b.focus, zoom: a.zoom ?? b.zoom}, img, shape, since, d) }
  const uncovered = draw => { ctx.save(); ctx.beginPath(); ctx.moveTo(W, y0 - 40); ctx.lineTo(x + lean, y0 - 40); ctx.lineTo(x - lean, y0 + h + 60); ctx.lineTo(W, y0 + h + 60); ctx.closePath(); if (k < 1) ctx.clip(); draw(); ctx.restore() }
  if (k > 0) { const img = await g.shot(b, since), late = m.turn[i] - m.pairs[i] + (h0 ? 1.1 + h0 : .6)
    uncovered(() => { picture(g, b.spot ? {...b, spotAt: b.spotAt ?? late + .15} : b, img, shape, since, d); p.mark = shape.mark }) }
  // On a card or a phone both labels stand beside the line while it crosses, and in the middle before and after.
  const beside = p.shape === 'full' ? null : () => { const cx = x0 + w / 2, y = y0 + h - (p.shape === 'phone' ? 34 : 38), wide = labels.map(l => g.width(l, 42) + 46), old = lerp(cx, x - 24 - wide[0] / 2, part(k, 0, .3)), young = lerp(x + 24 + wide[1] / 2, cx, part(k, .7, 1))
    g.pill(labels[0], old, y, {align: 'center', fill: alpha(T.ink, .86), colour: T.paper, size: 42, a: 1 - part(k, .7, .95)}); g.pill(labels[1], young, y, {align: 'center', size: 42, a: part(k, .05, .3)}) }
  if (k > 0 && k < 1) for (const [c, l] of [[alpha(T.accent, .35), 40], [T.accent, 14], ['#ffffff', 5]]) g.line([[x + lean, y0], [x - lean, y0 + h]], c, l, {cap: 'butt'})
  beside?.()
  speech(g, s, t, p)
  // On a full picture the old one's label goes along in front of the line, and the new one's is uncovered where it stood.
  if (p.shape === 'full') {
    if (k > 0) uncovered(() => label(g, labels[1], p, p.b, 'right', 'new'))
    if (k < 1 && labels[0]) g.fade(1 - part(k, .72, .9), () => g.pill(labels[0], Math.min(W - 60, x - lean - 34), p.top, {align: 'right', fill: alpha(T.ink, .86), colour: T.paper, size: 52}))
  }
}
// Words alone: what was asked and what followed, or one sentence on black for the moment something broke.
async function plain(g, s, t) {
  if (s.dark) g.fill('#000000'); else await g.backdrop(ref(s.back) ?? g.main, t)
  speech(s.dark ? {...g, T: {...g.T, fg: g.T.paper}} : g, s, t, {words: {x: X, w: 1680}})
}
export { plain as words }
// Two pictures next to each other, for a layout that moved. The second one arrives on its mark.
export async function pair(g, s, t) {
  const a = ref(s.left ?? s.before), b = ref(s.right ?? s.after), p = place(g, b, s, {two: true}), k = back(part(t, s.marks.turn[0], s.marks.turn[0] + .4)), labels = s.labels ?? ['Before', 'After'], ia = await g.shot(a, t), ib = await g.shot(b, t)
  const q = p.shape === 'full' ? {...p, shape: 'card', words: 'under', b: {x: 90, y: 150, w: 850, h: 850 * 9 / 16}, b2: {x: 980, y: 150, w: 850, h: 850 * 9 / 16}} : p
  await g.backdrop(ref(s.back) ?? g.main, t)
  g.fade(k > 0 ? 1 - .25 * clamp(k) : 1, () => { picture(g, a, ia, q, t, s.d, q.b); label(g, labels[0], q, q.b, 'left', 'old') })
  g.pop(q.b2.x + q.b2.w / 2, q.b2.y + q.b2.h / 2, k, () => { picture(g, b, ib, q, t, s.d, q.b2); if (b.spot) q.mark = null; label(g, labels[1], q, q.b2, 'left', 'new') })
  speech(g, s, t, q)
}
// One thing over several versions, with a dot for each.
export async function grow(g, s, t) {
  const {T} = g, n = s.frames.length; let i = 0; s.marks.steps.forEach((c, j) => { if (t >= c - 1e-6) i = j })
  const r = ref(s.frames[i].media), p = place(g, r, s), since = t - s.marks.steps[i], d = (s.marks.steps[i + 1] ?? s.d) - s.marks.steps[i], k = inOut(part(since, 0, .45)), {ctx} = g
  await under(g, s, p, t)
  if (i && k < 1) { const o = ref(s.frames[i - 1].media), po = place(g, o, s); picture(g, o, await g.shot(o, d), po, d, d) }
  const img = await g.shot(r, since), x = p.b.x + p.b.w * k + 60 * k
  ctx.save(); if (i && k < 1) { ctx.beginPath(); ctx.rect(0, 0, x, H); ctx.clip() } picture(g, r, img, p, since, d); ctx.restore()
  // The dots run along the top of the frame, the newest one filled.
  const y = p.shape === 'full' ? 84 : 34, step = Math.min(300, 1500 / n), x0 = W / 2 - step * (n - 1) / 2
  if (p.shape === 'full') g.scrim(.8, 250, 'high')
  g.line([[x0, y], [x0 + step * (n - 1), y]], alpha(p.shape === 'full' ? T.paper : T.fg, .3), 6); g.line([[x0, y], [x0 + step * Math.max(0, i - 1 + k), y]], T.accent, 8)
  s.frames.forEach((f, j) => { const on = j < i || (j === i && (k > .5 || !i)); g.dot(x0 + j * step, y, j === i ? 17 : 12, on ? T.accent : p.shape === 'full' ? T.ink : T.bg, on ? null : alpha(p.shape === 'full' ? T.paper : T.fg, .6), 4); if (p.shape === 'full' && f.label) g.text(f.label, x0 + j * step, y + 66, {size: 42, align: 'center', fill: on ? T.paper : alpha(T.paper, .55), max: step - 24, least: 30}) })
  if (p.shape !== 'full') label(g, s.frames[i].label, p, p.b, 'right', 'new')
  if (s.tag) label(g, s.tag, {shape: 'full', top: p.shape === 'full' ? 196 : 84}, null, p.shape === 'full' ? 'right' : 'left', 'new')
  speech(g, s, t, p)
}

// --- scenes that draw something: a headline on top, the drawing, and what follows from it at the bottom ---------------------------
async function board(g, s, t, {dim} = {}) {
  const {T} = g; await g.backdrop(ref(s.back) ?? g.main, t, {dim: dim ?? s.dim})
  let y = s.clocked || g.dated ? 160 : 92
  if (s.asked) { const h = g.bubble(s.asked, X, y + 44, 1500, t - .1, {size: 66, lines: 2}); y += h + 116 }
  if (s.say[0]) { const f = g.fit(s.say[0], {size: Math.min(112, big(s.say[0])), width: 1680, lines: 2}); g.words(f, X, y, {since: s.n === 1 ? 9 : t, align: 'left', fill: T.fg, edge: false}); y += f.height }
  let low = 1010
  if (s.say[1]) { const f = g.fit(s.say[1], {size: 82, width: 1680, lines: 2}); low = 1012 - f.height; if (t >= s.marks.say[1]) g.words(f, X, low, {since: t - s.marks.say[1], align: 'left', fill: T.fg, edge: false}); low -= 40 }
  return {y: y + 56, low, h: low - y - 56}
}
const number = v => typeof v === 'number' ? v : /^-?[\d.,]+$/.test(String(v).trim()) ? Number(String(v).replace(/,/g, '')) : NaN
const places = v => (String(v).split('.')[1] ?? '').length
const show_n = (from, to, k) => { const a = number(from), b = number(to); if (Number.isNaN(a) || Number.isNaN(b) || k >= 1) return String(to); const p = Math.max(places(from), places(to)), v = lerp(a, b, k).toFixed(p); return b >= 1000 && String(to).includes(',') ? Number(v).toLocaleString('en-US') : v }
export { count_ as count }
async function count_(g, s, t) {
  const {T, ctx} = g, a = await board(g, s, t), one = s.items.length === 1 && s.items[0]
  if (one?.of && one.of <= 60 && Number.isInteger(one.of)) return cells(g, s, t, a, one)
  if (one) {
    const k = out(part(t, s.marks.steps[0], s.marks.steps[0] + 1.1)), unit = one.unit ? ' ' + one.unit : '', cy = a.y + a.h * .44, size = Math.min(380, a.h * .62), has = one.from !== undefined
    const txt = show_n(one.from ?? 0, one.to, k), wide = g.width(txt + unit, size, 'head'), z = Math.min(size, size * 1180 / wide)
    if (has) { const f = Math.min(200, 200 * 420 / g.width(one.from + unit, 200, 'head')); g.text(one.from + unit, X, cy + z * .34, {size: f, role: 'head', fill: T.soft}); const x = X + g.width(one.from + unit, f, 'head') + 50, r = part(t, s.marks.steps[0] - .2, s.marks.steps[0] + .2); g.line([[x, cy + z * .2], [x + 120 * r, cy + z * .2]], T.accent, 14); if (r > .9) g.path([[x + 84, cy + z * .2 - 40], [x + 124, cy + z * .2], [x + 84, cy + z * .2 + 40]], T.accent, 14)
      g.fade(part(t, s.marks.steps[0] - .1, s.marks.steps[0] + .1), () => g.text(txt + unit, x + 190, cy + z * .34, {size: z, role: 'head', fill: T.accent, max: W - x - 290})) }
    else g.text(txt + unit, X, cy + z * .34, {size: z, role: 'head', fill: T.accent, max: 1680})
    if (one.label) g.text(one.label, X, Math.min(a.low - 6, cy + z * .34 + 120), {size: 66, fill: T.fg, max: 1680})
    return
  }
  const n = s.items.length, h = Math.min(210, a.h / n), y0 = a.y + (a.h - h * n) / 2
  s.items.forEach((o, i) => {
    const y = y0 + i * h + h / 2, since = t - s.marks.steps[i], k = out(part(since, 0, .9)), f = number(o.from), v = number(o.to), top = Math.max(f || 0, v || 0) || 1, unit = o.unit ? ' ' + o.unit : '', x0 = 860, w = 390
    g.fade(part(t, i * .12, i * .12 + .3), () => {
      const lab = g.fit(o.label, {size: 58, least: 42, width: 680, lines: 2, role: 'text'}); g.words(lab, X, y - lab.height / 2, {align: 'left', fill: T.fg, edge: false})
      if (!Number.isNaN(f)) { g.line([[x0, y], [x0 + Math.max(1, w * f / top), y]], alpha(T.fg, .22), 44, {cap: 'round'}) }
      if (since > 0 && !Number.isNaN(v)) g.line([[x0, y], [x0 + Math.max(1, lerp(Number.isNaN(f) ? 0 : w * f / top, w * v / top, k)), y]], T.accent, 44)
    })
    const old = o.from === undefined ? '' : String(o.from) + (since < 0 ? unit : ''), xo = x0 + w + 60
    if (old) { const z = g.text(old, xo, y + 24, {size: 66, role: 'head', fill: since > .1 ? T.soft : T.fg, max: since < 0 ? 480 : 170}); if (since > .1 && z) { const ww = g.width(old, z, 'head'); g.line([[xo, y + 2], [xo + ww * out(part(since, 0, .3)), y + 2]], alpha(T.fg, .5), 5) } }
    if (since > 0) g.text(show_n(o.from ?? 0, o.to, k) + unit, 1800, y + 34, {size: 98, role: 'head', align: 'right', fill: T.accent, max: old ? 330 : 480})
  })
}
// 27 things that pass or fail, ticked off one by one; what failed turns when the fix lands.
function cells(g, s, t, a, o) {
  const {T, ctx} = g, n = o.of, cols = Math.min(n, Math.ceil(Math.sqrt(n * 1680 / a.h * .62))), rows = Math.ceil(n / cols), gap = 18, w = (1680 - gap * (cols - 1)) / cols, h = Math.min(w * .72, (a.h - 150 - gap * (rows - 1)) / rows), from = Number.isNaN(number(o.from)) ? number(o.to) : number(o.from), bad = o.fails ?? Array.from({length: n - from}, (_, i) => Math.round((i + .7) * n / (n - from))), t0 = s.marks.steps[0], run = Math.max(.6, t0 - .3)
  for (let i = 0; i < n; i++) {
    const at = .15 + run * (i + 1) / n * .9, miss = bad.includes(i + 1), turn = t0 + .1 + .16 * bad.indexOf(i + 1), fixed = miss && t >= turn && (number(o.to) >= n || bad.indexOf(i + 1) < number(o.to) - from), done = t >= at, since = fixed ? t - turn : t - at, k = done ? 1 + .2 * (1 - out(part(since, 0, .28))) : 1
    const x = X + (i % cols) * (w + gap), y = a.y + Math.floor(i / cols) * (h + gap), tone = !done ? alpha(T.fg, .25) : miss && !fixed ? T.bad : fixed ? T.accent : T.good
    g.pop(x + w / 2, y + h / 2, k, () => { g.box(x, y, w, h, 14, done ? alpha(tone, miss ? .28 : .12) : alpha(T.card, .5), tone, done && miss ? 6 : 3); if (done) miss && !fixed ? g.cross(x + w / 2, y + h / 2, h * .34, tone) : g.tick(x + w / 2, y + h / 2, h * .28, tone, part(since, 0, .2)) })
  }
  const k = part(t, t0, t0 + .5), v = Math.round(lerp(from, number(o.to), k)), y = a.y + rows * (h + gap) + 98
  g.text(`${v} of ${n}`, X, y, {size: 92, role: 'head', fill: k > 0 ? T.accent : T.fg}); g.text(o.label ?? '', X + g.width(`${v} of ${n}`, 92, 'head') + 44, y, {size: 60, fill: T.fg, max: 1200})
}
// Sound, made visible while it plays: the old one, then the new one.
export async function listen(g, s, t) {
  const {T} = g, a = await board(g, s, t), all = [s.before, s.after ?? list(s.media)[0]].filter(Boolean).map(ref), n = all.length, gap = 40, h = Math.min(300, (a.h - gap * (n - 1)) / n), y0 = a.y + (a.h - n * h - (n - 1) * gap) / 2, labels = s.labels ?? (n > 1 ? ['Before', 'After'] : [''])
  all.forEach((r, i) => { const m = g.media[r.id], from = s.marks.parts[i], to = s.marks.parts[i + 1] ?? s.d, on = t >= from && t < to, y = y0 + i * (h + gap), wave = m.wave ?? [], bars = 90, sec = m.sec || 1, long = to - from, seen = j => (r.from ?? 0) + long * (r.rate ?? 1) * j / bars, c = i === n - 1 ? T.accent : T.second
    g.box(X, y, 1680, h, 30, T.card, on ? c : T.line, on ? 6 : 3)
    for (let j = 0; j < bars; j++) { const v = seen(j) > (r.stop ?? sec) ? 0 : wave[Math.floor(seen(j) / sec * wave.length)] ?? 0, x = X + 50 + j * 1580 / bars, past = t - from > long * j / bars, bh = Math.max(8, v * (h - 90)); g.box(x, y + h / 2 + 18 - bh / 2, 1580 / bars * .58, bh, 5, on && past ? c : alpha(T.fg, t >= to ? .35 : .22)) }
    if (labels[i]) g.pill(labels[i], X + 34, y - 26, {size: 46, fill: on ? c : T.line, colour: on ? T.onAccent : T.fg}) })
}
export async function trend(g, s, t) {
  const {T, ctx} = g, a = await board(g, s, t), p = s.points.map(o => ({...o, v: number(o.y)})), hi = Math.max(...p.map(o => o.v), s.target?.y ?? -1e9), lo = Math.min(0, ...p.map(o => o.v)), x0 = X + 30, x1 = 1350, y1 = a.low - 70, y0 = a.y + 90
  const xs = p.map((o, i) => lerp(x0, x1, i / (p.length - 1))), ys = p.map(o => lerp(y1, y0, (o.v - lo) / (hi - lo || 1))), k = part(t, ...s.marks.draw) * (p.length - 1), n = Math.floor(k), end = [lerp(xs[n], xs[Math.min(n + 1, p.length - 1)], k - n), lerp(ys[n], ys[Math.min(n + 1, p.length - 1)], k - n)]
  g.line([[x0, y1], [x1 + 60, y1]], alpha(T.fg, .3), 4)
  if (s.target) { const ty = lerp(y1, y0, (s.target.y - lo) / (hi - lo || 1)); g.line([[x0, ty], [x1 + 60, ty]], alpha(T.good, .8), 5, {dash: [4, 22]}); g.text(s.target.label ?? String(s.target.y), x0, ty - 18, {size: 42, fill: T.good}) }
  const line = [...xs.slice(0, n + 1).map((x, i) => [x, ys[i]]), end], area = ctx.createLinearGradient(0, y0, 0, y1); area.addColorStop(0, alpha(T.accent, .34)); area.addColorStop(1, alpha(T.accent, .02))
  ctx.beginPath(); ctx.moveTo(x0, y1); line.forEach(q => ctx.lineTo(...q)); ctx.lineTo(end[0], y1); ctx.closePath(); ctx.fillStyle = area; ctx.fill(); g.path(line, T.accent, 12)
  const named = p.map((o, i) => o.label ? i : -1).filter(i => i > 0 && i < p.length - 1).slice(0, 4)
  p.forEach((o, i) => { if (i > k + .02) return; g.dot(xs[i], ys[i], 13, T.bg, T.accent, 7)
    if (named.includes(i)) { const f = part(k, i, i + .4); g.fade(f, () => { const up = ys[i] - 60 > a.y + 30, w = Math.min(g.width(o.label, 42), 460); g.text(o.label, clamp(xs[i], x0 + w / 2, x1 - w / 2), up ? ys[i] - 42 : ys[i] + 76, {size: 42, align: 'center', fill: T.fg, max: 460, least: 34}) }) } })
  g.text(p[0].v + (s.unit ? ' ' + s.unit : ''), x0, ys[0] - 40, {size: 72, role: 'head', fill: T.soft})
  const v = lerp(p[n].v, p[Math.min(n + 1, p.length - 1)].v, k - n), whole = p.every(o => Number.isInteger(o.v)); g.text((whole ? Math.round(v) : v.toFixed(1)) + (s.unit ? ' ' + s.unit : ''), end[0] + 40, clamp(end[1] + 38, y0 + 30, y1), {size: 116, role: 'head', fill: T.accent, max: 1800 - x1 - 40})
  for (const i of [0, p.length - 1]) if (p[i].x) g.text(p[i].x, xs[i], y1 + 58, {size: 42, fill: T.soft, align: i ? 'center' : 'left'})
}
export async function hunt(g, s, t) {
  const {T} = g, a = await board(g, s, t), n = s.suspects.length, few = n < 3, room = a.h - (s.fix ? 150 : 0), h = Math.min(few ? 220 : 150, room / n - 18), y0 = a.y + Math.max(6, (room - n * (h + 18)) * .4)
  s.suspects.forEach((q, i) => {
    const at = s.marks.steps[i], y = y0 + i * (h + 18), k = back(part(t, at, at + .3)), judged = t - at - (n > 1 ? .75 : .5), cause = q.verdict === 'cause', open = q.verdict === 'unknown', on = part(judged, 0, .3); if (k <= 0) return
    g.pop(X, y + h / 2, lerp(.9, 1, k), () => g.fade(k, () => {
      const lit = cause && on > 0, w = 1680; g.box(X, y, w, h, 24, lit ? alpha(T.accent, on) : T.card, lit ? T.accent : T.line, 3)
      const f = g.fit(q.text, {size: few ? 80 : Math.min(66, h * .5), least: few ? 52 : 40, width: w - (cause || open || q.verdict === 'part' ? 400 : 200), lines: few ? 2 : 1, role: 'text', lead: 1.1}); g.words(f, X + 44, y + h / 2 - f.height / 2, {align: 'left', fill: lit ? T.onAccent : T.fg, accent: lit ? T.onAccent : T.accent, edge: false, a: judged > 0 && !cause && !open ? 1 - .5 * on : 1})
      if (judged > 0 && !cause && !open && q.verdict !== 'part') g.line([[X + 36, y + h / 2 + 4], [X + 36 + (f.width + 20) * out(on), y + h / 2 + 4]], T.bad, 8)
      const x = X + w - 90; if (judged > 0) cause ? g.pill('the cause', X + w - 30, y + h / 2 - 34, {align: 'right', size: 44, fill: T.onAccent, colour: T.accent, a: on}) : open || q.verdict === 'part' ? g.pill(open ? 'not known' : 'part of it', X + w - 30, y + h / 2 - 34, {align: 'right', size: 44, fill: T.warn, colour: T.ink, a: on}) : g.cross(x, y + h / 2, h * .22, T.bad)
    }))
  })
  if (s.fix && t >= s.marks.fix[0]) { const since = t - s.marks.fix[0], y = a.low - 78; g.dot(X + 42, y, 42 * back(part(since, 0, .3)), T.good); g.tick(X + 42, y, 24, T.mode === 'light' ? '#fff' : T.ink, part(since, .1, .35)); const f = g.fit(s.fix, {size: 72, least: 46, width: 1560, lines: 2}); g.words(f, X + 116, y - f.height / 2 - 4, {since, align: 'left', fill: T.fg, edge: false}) }
}
export async function fork(g, s, t) {
  const {T, ctx} = g, a = await board(g, {...s, say: s.say.slice(0, 1)}, t), n = s.options.length, why = s.why && g.fit(s.why, {size: 74, least: 50, width: 1680, lines: 2}), foot = why ? why.height + 44 : 0, room = a.h - foot, h = Math.min(240, room / n - 26), y0 = a.y + (room - n * (h + 26)) / 2 + 13, mid = y0 + (n * (h + 26) - 26) / 2, chosen = s.options.findIndex(o => o.chosen), pick = part(t, s.marks.pick[0], s.marks.pick[0] + .5), x0 = X + 40, xb = 760
  const pics = await Promise.all(s.options.map(o => o.media ? g.shot(ref(o.media), t) : null)), yy = i => y0 + i * (h + 26) + h / 2, curve = (i, k) => { const p = []; for (let j = 0; j <= 40 * k; j++) { const q = j / 40, e = inOut(q); p.push([lerp(x0 + 60, xb, q), lerp(mid, yy(i), e)]) } return p }
  s.options.forEach((o, i) => { const k = part(t, s.marks.steps[i], s.marks.steps[i] + .4), p = curve(i, k); if (p.length > 1) g.path(p, i === chosen ? lerpTone(T, pick) : alpha(T.fg, .4 - .24 * pick), 16) })
  if (chosen >= 0 && pick > 0) { const p = curve(chosen, 1), k = pick * 40, j = Math.min(39, Math.floor(k)); g.path(p.slice(0, j + 2), T.accent, 22); g.dot(...p[Math.min(40, j + 1)], 26, T.paper, T.accent, 12) }
  g.dot(x0 + 30, mid, 34, T.accent); g.dot(x0 + 30, mid, 14, T.bg)
  s.options.forEach((o, i) => { const k = back(part(t, s.marks.steps[i] + .2, s.marks.steps[i] + .5)), y = yy(i) - h / 2, won = i === chosen; if (k <= 0) return
    g.fade(won ? 1 : 1 - .62 * pick, () => g.pop(xb, yy(i), lerp(.9, won ? 1 + .03 * out(pick) : 1, k), () => {
      const w = 1800 - xb, tw = pics[i] ? h * 1.5 : 0; g.box(xb, y, w, h, 28, T.card, won && pick > 0 ? T.accent : T.line, won && pick > 0 ? 8 : 3); if (pics[i]) g.put(pics[i], {x: xb + w - tw - 14, y: y + 14, w: tw, h: h - 28}, {r: 18})
      const f = g.fit(o.label, {size: 72, least: 46, width: w - tw - 110, lines: 2}); const note = o.note && h > 170 ? g.fit(o.note, {size: 44, least: 38, width: w - tw - 110, lines: 1, role: 'text'}) : null, show = note && note.rows.length === 1 && note.sizes[0] <= w - tw - 100, all = f.height + (show ? note.height + 14 : 0)
      g.words(f, xb + 48, yy(i) - all / 2, {align: 'left', fill: T.fg, edge: false}); if (show) g.words(note, xb + 48, yy(i) - all / 2 + f.height + 14, {align: 'left', fill: T.soft, edge: false})
      if (won && pick > .5) { g.dot(xb + w - (tw ? tw + 14 : 0) - 14, y + 6, 40, T.accent); g.tick(xb + w - (tw ? tw + 14 : 0) - 14, y + 6, 22, T.onAccent) }
    })) })
  if (why && pick > 0) { const f = why; g.words(f, X, 1012 - f.height, {since: t - s.marks.pick[0] - .25, align: 'left', fill: T.fg, edge: false}) }
}
const lerpTone = (T, k) => k > 0 ? T.accent : alpha(T.fg, .4)

// --- code: lines leave and lines arrive ------------------------------------------------------------------------------------------
const WORDS = /\b(abstract|as|async|await|break|case|catch|class|const|continue|def|default|defer|do|elif|else|enum|except|export|extends|false|final|finally|fn|for|from|func|function|get|go|guard|if|impl|import|in|init|interface|internal|is|lambda|let|match|mut|namespace|new|nil|none|null|or|and|not|override|package|private|protected|public|pub|raise|readonly|record|return|sealed|self|set|static|struct|super|switch|this|throw|throws|trait|true|try|type|typeof|use|using|var|void|when|where|while|with|yield)\b/i
const split = line => line.match(/(\/\/.*|#(?![0-9a-f]{3,8}\b).*|--\s.*|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|`(?:\\.|[^`\\])*`?|\b\d[\w.]*\b|[A-Za-z_$][\w$]*|\s+|.)/g) ?? []
const tone = (T, w, next) => /^(\/\/|#|--\s)/.test(w) ? '#8b98a9' : /^["'`]/.test(w) ? '#9be28b' : /^\d/.test(w) ? '#ffb86b' : WORDS.test(w) && w.match(WORDS)[0] === w ? '#ff8fb1' : next === '(' ? '#7cc4ff' : /^[A-Z]/.test(w) ? '#f3d07a' : '#e8eef7'
function diff(a, b) {
  const m = Array.from({length: a.length + 1}, () => new Array(b.length + 1).fill(0)); for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) m[i][j] = a[i] === b[j] ? m[i + 1][j + 1] + 1 : Math.max(m[i + 1][j], m[i][j + 1])
  const r = []; let i = 0, j = 0; while (i < a.length || j < b.length) if (i < a.length && j < b.length && a[i] === b[j]) { r.push([' ', a[i++]]); j++ } else if (i < a.length && (j >= b.length || m[i + 1][j] >= m[i][j + 1])) r.push(['-', a[i++]]); else r.push(['+', b[j++]])
  return r
}
export async function code(g, s, t) {
  const {T, ctx} = g, a = await board(g, s, t), clean = v => String(v ?? '').replace(/\t/g, '  ').split('\n'), rows = diff(s.before ? clean(s.before) : [], s.after ? clean(s.after) : []), turn = s.marks.turn[0], k = inOut(part(t, turn, turn + .5))
  const shown = Math.max(rows.filter(r => r[0] !== '+').length, rows.filter(r => r[0] !== '-').length), long = Math.max(...rows.map(r => r[1].length)), size = Math.min(50, (a.h - 90) / shown / 1.5, 1560 / long / .6), lh = size * 1.5, h = shown * lh + 80, y0 = a.y + (a.h - h) / 2
  if (size < 26) g.small.set(`${long} characters wide or ${shown} lines long`, Math.round(size))
  g.shadow({x: X, y: y0, w: 1680, h}, 26, .35); g.box(X, y0, 1680, h, 26, '#0f141d', alpha('#ffffff', .16), 3)
  if (s.file) g.pill(s.file, X + 40, y0 - 32, {size: 40, fill: T.accent, colour: T.onAccent})
  let y = y0 + 40, chars = Math.max(0, t - turn - .4) * 90
  for (const [sign, text] of rows) {
    const grow = sign === '-' ? 1 - k : sign === '+' ? k : 1; if (grow <= 0) continue
    ctx.save(); ctx.beginPath(); ctx.rect(X, y, 1680, lh * grow); ctx.clip()
    if (sign !== ' ') { const c = sign === '-' ? '#ff5d73' : '#4ade80'; ctx.fillStyle = alpha(c, sign === '-' ? .2 * part(t, .5, .9) : .18); ctx.fillRect(X + 3, y, 1674, lh); ctx.fillStyle = alpha(c, sign === '-' ? part(t, .5, .9) : 1); ctx.fillRect(X + 3, y, 10, lh) }
    let x = X + 56, left = sign === '+' ? chars : 1e9; const w = split(text)
    w.forEach((p, i) => { if (left <= 0) return; const q = p.slice(0, Math.ceil(left)); g.font('code', size); ctx.textAlign = 'left'; ctx.fillStyle = tone(T, p, w[i + 1]); ctx.fillText(q, x, y + lh * .7); x += ctx.measureText(p).width; left -= p.length })
    if (sign === '+') chars -= text.length; ctx.restore(); y += lh * grow
  }
}
// --- parts, and something that travels through them ------------------------------------------------------------------------------
export async function flow(g, s, t) {
  const {T} = g, a = await board(g, s, t), groups = [...new Set(s.nodes.map(n => n.group ?? n.id))], cols = groups.map(c => s.nodes.filter(n => (n.group ?? n.id) === c)), gap = cols.length > 4 ? 60 : 110, w = Math.min(460, (1680 - gap * (cols.length - 1)) / cols.length), most = Math.max(...cols.map(c => c.length)), h = Math.min(170, (a.h - 40) / most - 34), at = {}, x0 = X + (1680 - cols.length * w - (cols.length - 1) * gap) / 2
  const heads = s.nodes.some(n => n.group); cols.forEach((c, i) => c.forEach((n, j) => { at[n.id] = {x: x0 + i * (w + gap), y: a.y + 30 + (a.h - c.length * (h + 34)) / 2 + j * (h + 34) + 17, i, n} }))
  const order = Object.fromEntries(s.nodes.map((n, i) => [n.id, i])), born = id => s.marks.steps[order[id]], run = s.marks.run[0]
  const route = e => { const p = at[e.from], q = at[e.to]; if (!p || !q) return []; const same = p.i === q.i, [ax, ay, bx, by] = same ? [p.x + w / 2, q.y > p.y ? p.y + h : p.y, q.x + w / 2, q.y > p.y ? q.y : q.y + h] : [q.i > p.i ? p.x + w : p.x, p.y + h / 2, q.i > p.i ? q.x : q.x + w, q.y + h / 2], far = Math.abs(q.i - p.i) > 1; return Array.from({length: 31}, (_, j) => { const k = j / 30, e2 = inOut(k); return same ? [ax, lerp(ay, by, k)] : [lerp(ax, bx, k), lerp(ay, by, e2) - (far && Math.abs(ay - by) < h ? Math.sin(k * Math.PI) * (h * .5 + 46) : 0)] }) }
  for (const e of s.edges ?? []) { const p = route(e); if (!p.length) continue; const k = part(t, Math.max(born(e.from), born(e.to)) + .15, Math.max(born(e.from), born(e.to)) + .5), gone = e.state === 'gone', live = e.state === 'new' || e.state === 'changed', n = Math.max(2, Math.round(31 * k)); if (k <= 0) continue
    g.fade(gone ? 1 - .75 * part(t, run - .3, run + .2) : 1, () => { g.path(p.slice(0, n), gone ? T.bad : live ? T.accent : alpha(T.fg, .45), live ? 10 : 7); if (k >= 1) { const [x, y] = p.at(-1), [px, py] = p.at(-4), r = Math.atan2(y - py, x - px); g.path([[x - 24 * Math.cos(r - .5), y - 24 * Math.sin(r - .5)], [x, y], [x - 24 * Math.cos(r + .5), y - 24 * Math.sin(r + .5)]], gone ? T.bad : live ? T.accent : alpha(T.fg, .45), live ? 10 : 7) } }) }
  s.nodes.forEach(n => { const p = at[n.id], k = back(part(t, born(n.id), born(n.id) + .3)); if (k <= 0) return; const fresh = n.state === 'new' || n.state === 'changed'
    g.fade(n.state === 'gone' ? 1 - .6 * part(t, run - .3, run + .2) : 1, () => g.pop(p.x + w / 2, p.y + h / 2, k, () => { g.box(p.x, p.y, w, h, 24, fresh ? T.accent : T.card, n.state === 'gone' ? T.bad : fresh ? T.accent : T.line, 4); const f = g.fit(n.label, {size: 52, least: 34, width: w - 44, lines: 3, role: 'text', lead: 1.04}); g.words(f, p.x + w / 2, p.y + h / 2 - f.height / 2, {fill: fresh ? T.onAccent : T.fg, accent: fresh ? T.onAccent : T.accent, edge: false}) })) })
  if (heads) groups.forEach((c, i) => { const top = Math.min(...cols[i].map(n => at[n.id].y)); g.fade(part(t, Math.min(...cols[i].map(n => born(n.id))), Math.min(...cols[i].map(n => born(n.id))) + .3), () => g.text(c, x0 + i * (w + gap) + w / 2, top - 26, {size: 42, align: 'center', fill: T.soft, max: w, least: 30})) })
  // The dot takes the edges that are in use, one after the other.
  const path = (s.edges ?? []).filter(e => e.state !== 'gone').flatMap(route); if (t > run && path.length) { const k = part(t, run + .1, s.d - .5) * (path.length - 1), j = Math.floor(k), p = path[j], q = path[Math.min(j + 1, path.length - 1)], far = Math.hypot(q[0] - p[0], q[1] - p[1]) > 90, x = far ? q[0] : lerp(p[0], q[0], k - j), y = far ? q[1] : lerp(p[1], q[1], k - j); g.dot(x, y, 34, alpha(T.paper, .25)); g.dot(x, y, 20, T.paper, T.accent, 8) }
}
const MARKS = {done: 'good', ok: 'good', fail: 'bad', risk: 'bad', ask: 'hot', doing: 'accent', next: 'soft', todo: 'soft', unknown: 'warn', maybe: 'soft'}
export { points as list }
async function points(g, s, t) {
  const {T} = g, a = await board(g, s, t), n = s.items.length, items = s.items.map(i => typeof i === 'string' ? {text: i} : i)
  if (s.stamp) { const cols = Math.min(3, n), rows = Math.ceil(n / cols); items.forEach((o, i) => g.stamp(o.text, W / 2 + ((i % cols) - (cols - 1) / 2) * 580, a.y + (Math.floor(i / cols) + .5) * a.h / rows, t - s.marks.steps[i], {size: 92, tone: T[MARKS[o.kind ?? o.state] ?? 'accent'], turn: [-.07, .04, -.03, .06, -.05, .03][i % 6], max: 480})); return }
  const few = n < 5, h = Math.min(few ? 190 : 150, a.h / n), y0 = a.y + Math.min(few ? 90 : 40, (a.h - h * n) / 2)
  items.forEach((o, i) => { const at = s.marks.steps[i], since = t - at, k = out(part(since, 0, .3)), y = y0 + i * h + h / 2, kind = o.kind ?? o.state ?? 'done', c = T[MARKS[kind] ?? 'accent'], r = 34; if (since < 0) return
    ctxShift(g, (1 - k) * 60, k, () => { g.dot(X + r, y, r * back(part(since, 0, .3)), ['next', 'todo', 'maybe'].includes(kind) ? null : c, c, 6); const ink = T.mode === 'light' ? '#ffffff' : T.ink
      if (kind === 'done' || kind === 'ok') g.tick(X + r, y, 20, ink, part(since, .08, .3)); else if (kind === 'fail') g.cross(X + r, y, 26, ink); else if (kind === 'ask' || kind === 'unknown') g.text('?', X + r, y + 18, {size: 54, role: 'head', align: 'center', fill: ink}); else if (kind === 'risk') g.text('!', X + r, y + 18, {size: 54, role: 'head', align: 'center', fill: ink}); else if (kind === 'doing') { const q = t * 3; g.dot(X + r + 13 * Math.cos(q), y + 13 * Math.sin(q), 8, ink) }
      const f = g.fit(o.text, {size: few ? Math.min(82, Math.max(60, h * .46)) : 68, least: few ? 56 : 44, width: 1540, lines: h > 120 ? 2 : 1, role: 'text', lead: 1.05}); g.words(f, X + 108, y - f.height / 2, {align: 'left', fill: T.fg, edge: false}) }) })
}
const ctxShift = (g, dx, a, draw) => { g.ctx.save(); g.ctx.translate(dx, 0); g.ctx.globalAlpha *= a; draw(); g.ctx.restore() }

// --- time --------------------------------------------------------------------------------------------------------------------------
const ms = v => typeof v === 'number' ? v : Date.parse(v)
// The clock of the place where the run happened, not of the machine that renders.
const local = (g, v) => new Date(ms(v) + g.zone * 60000)
export const hour = (g, v, day) => { const d = local(g, v), h = d.getUTCHours(), m = d.getUTCMinutes(); return (day ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' : '') + `${h % 12 || 12}${m || !day ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}` }
const about = (g, v) => { const d = new Date(Math.round(ms(v) / 1800000) * 1800000); return hour(g, +d).replace(':00', '') }
const dayOf = (g, v, now) => { const a = Math.floor((ms(v) + g.zone * 60000) / 864e5), b = Math.floor((ms(now) + g.zone * 60000) / 864e5); return a === b ? 'today' : a === b + 1 ? 'tomorrow' : a === b - 1 ? 'yesterday' : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][local(g, v).getUTCDay()] }

export async function team(g, s, t) {
  const {T} = g, a = await board(g, s, t), lanes = s.lanes.slice(0, 9), t0 = Math.min(...s.lanes.map(l => ms(l.start))), t1 = Math.max(ms(s.end ?? 0) || 0, ...s.lanes.map(l => ms(l.end ?? l.start))), h = Math.min(108, (a.h - 70) / lanes.length), x0 = 640, x1 = 1800, x = v => lerp(x0, x1, (ms(v) - t0) / (t1 - t0 || 1)), now = lerp(t0, t1, part(t, ...s.marks.draw)), nx = x(now)
  lanes.forEach((l, i) => { const y = a.y + i * h + h / 2, c = l.lead ? T.accent : l.review ? T.second : T.good, from = x(l.start), to = Math.min(nx, x(l.end ?? t1)); g.text(l.name, x0 - 40, y + 16, {size: Math.min(46, h * .66), align: 'right', fill: now >= ms(l.start) ? T.fg : T.soft, max: 500, least: 30})
    g.line([[x0, y], [x1, y]], alpha(T.fg, .1), 4); if (to > from) { g.line([[from, y], [to, y]], c, h * .5); if (!l.end && nx >= x(t1) - 1) g.dot(to, y, h * (.3 + .06 * Math.sin(t * 6)), T.paper) } })
  const y = a.y + lanes.length * h + 12; g.line([[nx, a.y - 10], [nx, y]], alpha(T.fg, .7), 4); g.text(hour(g, now, t1 - t0 > 864e5), clamp(nx, x0 + 120, x1 - 120), y + 48, {size: 48, align: 'center', fill: T.accent, role: 'head'})
  for (const q of s.asks ?? []) if (now >= ms(q)) g.dot(x(q), a.y - 14, 13, T.hot, T.paper, 4)
}
// Where the name of an open lane stands, and how large: in its bar, or left of it. Never on the right, there is the answer.
// wide: the name's width at one pixel; bar and room: the pixels of its bar and those left of it; size: the largest in a bar.
export function nameAt(wide, bar, room, size) {
  const within = Math.min(size, (bar - 90) / wide), left = Math.min(46, (room - 34) / wide)
  return within >= size || within > Math.max(left, 30) ? {inside: true, size: within} : {inside: false, size: Math.max(left, 30)}
}
// The run as a road through time, true to scale: what is behind, the lanes still open, and fog where the end is.
export async function road(g, s, t) {
  const {T, ctx} = g, a = await board(g, s, t), now = ms(s.now), low = now + s.low * 60000, high = now + s.high * 60000, began = ms(s.start ?? s.now), lanes = (s.lanes ?? []).slice(0, 5), past = now - .64 * (high - now), start = lanes.length ? past : Math.max(began, past), cut = start > began, t1 = high + (high - start) * .05, x = v => X + 1680 * (v - start) / (t1 - start), y = a.low - 130, x0 = x(Math.max(start, began)), step = Math.min(84, (y - a.y - 130) / Math.max(1, lanes.length)), k = (at, long = .8) => out(part(t, at, at + long)), far = high - start > 20 * 3600000
  g.line([[x(now) + 24, y], [X + 1680, y]], alpha(T.fg, .5), 12, {dash: [4, 32]})
  const reach = lerp(x0, x(now), k(.2, 1.4)); g.line([[x0, y], [reach, y]], alpha(T.accent, .28), 54); g.line([[x0, y], [reach, y]], T.accent, 20)
  if (cut) for (const d of [70, 100]) g.line([[X + d + 14, y - 40], [X + d - 14, y + 40]], T.bg, 14, {cap: 'butt'})
  lanes.forEach((l, i) => { const f = k(s.marks.lanes[0] + i * .22, .6), yy = a.y + 24 + i * step + step / 2, since = Math.max(x(start), x(ms(l.since))); if (f <= 0) return
    const thick = Math.min(62, step * .8), wide = g.width(l.name, 30) / 30, {inside, size} = nameAt(wide, x(now) - since, since - X, Math.min(44, thick * .74)), ends = Math.min(X + size * wide + 34, x(now) - 40), from = inside ? since : Math.max(since, ends), to = lerp(from, x(now), f)
    g.fade(f, () => { g.line([[from, yy], [Math.max(from + 1, to), yy]], l.late ? T.warn : T.second, inside ? thick : Math.min(34, step * .46)); if (from > since + 1) for (const d of [14, 34]) g.line([[from + d + 6, yy - 24], [from + d - 6, yy + 24]], T.bg, 8, {cap: 'butt'}); g.dot(to, yy, 13 + 3 * Math.sin(t * 5 + i), T.paper)
      if (!inside) g.text(l.name, from - 34, yy + 16, {size, align: 'right', fill: l.late ? T.warn : T.fg, max: from - 34 - X + 1, least: 36}); else if (to - from > size * wide + 60) g.text(l.name, from + 8, yy + size * .35, {size, fill: T.mode === 'light' ? '#ffffff' : T.ink, least: 36}) }) })
  const f = k(s.marks.fog[0], 1.4), xl = x(low), xh = x(high)
  if (f > 0) {
    for (let i = 0; i < 40; i++) { const fx = lerp(xl + 10, Math.max(xl + 20, xh - 10), noise(i)) + Math.sin(t * .5 + i * 1.7) * 30 + (1 - f) * 600, fy = lerp(a.y + 130, y + 40, noise(i + 90)), r = 100 + noise(i + 200) * 120, m = ctx.createRadialGradient(fx, fy, 0, fx, fy, r); const fog = T.mode === 'light' ? '#ffffff' : T.fg; m.addColorStop(0, alpha(fog, (T.mode === 'light' ? .34 : .13) * f)); m.addColorStop(1, alpha(fog, 0)); ctx.fillStyle = m; ctx.fillRect(fx - r, fy - r, 2 * r, 2 * r) }
    const left = x(now) + 70, sizes = z => [low, high].map(v => Math.max(g.width(about(g, v), z, 'head'), g.width(dayOf(g, v, now), 52))), z = Math.min(124, 124 * (1650 - left) / sizes(124).reduce((p, q) => p + q, 0)), wide = sizes(z), and = 150, both = wide[0] + wide[1] + and, x0 = clamp((xl + xh) / 2 - both / 2, Math.min(left, 1800 - both), 1800 - both), at = [x0, x0 + wide[0] + and]
    g.fade(f, () => { g.text(s.betweenText ?? (s.hint ? s.hint[0].toUpperCase() + s.hint.slice(1).split(',')[0] + ': between' : 'Done between'), x0, a.y + 4, {size: 46, fill: T.soft, max: 1800 - x0}); g.text(s.andText ?? 'and', x0 + wide[0] + and / 2, a.y + 112, {size: 52, align: 'center', fill: T.soft})
      for (const [i, v, px] of [[0, low, xl], [1, high, xh]]) { const mid = clamp(px, at[i] + 20, at[i] + wide[i] - 20); g.line([[px, y - 30], [px, y - 118], [mid, y - 150], [mid, a.y + 206]], alpha(T.warn, .5), 5, {dash: [2, 16]}); g.dot(px, y, 26, T.warn, T.ink, 8); g.text(about(g, v), at[i], a.y + 116, {size: z, role: 'head', fill: T.warn}); g.text(dayOf(g, v, now), at[i], a.y + 178, {size: 52, fill: T.fg}) } })
  }
  const next = (s.next ?? []).slice(0, 4), wide = next.map(q => g.width(q, 44) + 48), total = wide.reduce((p, q) => p + q, 0) + 18 * (next.length - 1); let px = clamp((xl + xh) / 2 - total / 2, Math.min(x(now) + 50, 1800 - total), 1800 - total)
  next.forEach((q, i) => { const at = s.marks.next[0] + i * .35; g.pop(px + wide[i] / 2, y - 80, back(part(t, at, at + .3)), () => g.pill(q, px, y - 114, {size: 44})); px += wide[i] + 18 })
  const on = part(t, 1.2, 1.6); if (on > 0) { const nx = x(now), m = ctx.createLinearGradient(nx, 0, nx + 360, 0); m.addColorStop(0, alpha(T.accent, .5 * on)); m.addColorStop(1, alpha(T.accent, 0)); ctx.fillStyle = m; ctx.beginPath(); ctx.moveTo(nx, y - 12); ctx.lineTo(nx + 360, y - 64); ctx.lineTo(nx + 360, y + 64); ctx.lineTo(nx, y + 12); ctx.fill(); g.fade(on, () => { g.dot(nx, y, 34 + 4 * Math.sin(t * 6), T.ink, T.paper, 9); g.dot(nx, y, 15, T.accent); g.text(s.nowText ?? 'now', nx, y + 96, {size: 54, align: 'center', role: 'head', fill: T.accent}) }) }
  if (x(now) - x0 > 330) g.text(hour(g, began, far || now - began > 20 * 3600000), x0, y + 92, {size: 44, fill: T.soft})
}
// What the owner can do now. With pictures each option has the whole screen for a moment and then takes its place on a board, where
// all of them stand together. Without pictures they are rows. The advice, if there is one, lights up at the end.
export async function choices(g, s, t) {
  const {T, ctx} = g, head = s.say[0] ?? 'Your call.', n = s.options.length, seen = s.options.some(o => o.media), top0 = s.clocked || g.dated ? 148 : 80, pick = part(t, s.marks.pick[0], s.marks.pick[0] + .4), any = s.options.some(o => o.pick), start = s.marks.steps, end = s.marks.board?.[0] ?? s.d, gap = 26
  await g.backdrop(ref(s.back) ?? g.main, t)
  if (!seen) {
    const f0 = g.fit(head, {size: 108, width: 1680, lines: 1}), top = top0 + f0.height + 44, h = (H - top - 60 - gap * (n - 1)) / n, w = 1720; g.words(f0, 100, top0, {since: t, align: 'left', fill: T.fg, edge: false})
    s.options.forEach((o, i) => { const since = t - start[i], k = back(part(since, 0, .3)), x = 100, y = top + i * (h + gap), lit = o.pick && pick > 0; if (since < 0) return
      g.fade(any && !o.pick ? 1 - .4 * pick : 1, () => g.pop(x + w / 2, y + h / 2, k * (o.pick ? 1 + .015 * pick : 1), () => { g.shadow({x, y, w, h}, 30, .3); g.box(x, y, w, h, 30, T.card, lit ? T.accent : T.line, lit ? 10 : 3)
        const a = g.fit(o.title, {size: 80, least: 56, width: 640, lines: 1}), b = o.line ? g.fit(o.line, {size: 58, least: 42, width: w - 800, lines: 2, role: 'text', lead: 1.1}) : null; g.words(a, x + 48, y + (h - a.height) / 2, {align: 'left', fill: lit || !any ? T.accent : T.fg, edge: false}); if (b) g.words(b, x + 740, y + (h - b.height) / 2, {since: since - .15, align: 'left', fill: T.fg, edge: false}); if (lit) g.pill(s.pickText ?? 'My advice', x + w - 28, y - 30, {align: 'right', size: 42, a: pick}) })) })
    return
  }
  // The board: three options leave the first place of a two by two for the headline.
  const corner = n === 3, cells = corner ? 4 : n, rows = Math.ceil(cells / 2), f0 = g.fit(head, {size: corner ? 170 : 108, least: 84, width: corner ? 800 : 1680, lines: corner ? 2 : 1}), top = corner ? top0 : top0 + f0.height + 40, w = (1720 - gap) / 2, h = Math.min(w * .72, (H - top - 56 - gap * (rows - 1)) / rows), spot = i => { const c = corner ? i + 1 : i; return {x: 100 + (c % 2) * (w + gap), y: top + Math.floor(c / 2) * (h + gap), w, h} }
  const pics = await Promise.all(s.options.map((o, j) => o.media && t >= start[j] - 1e-6 ? g.shot(ref(o.media), t - start[j]) : null))
  const i = start.reduce((q, m, j) => t >= m - 1e-6 ? j : q, -1), move = .55
  if (i < 0 || t >= end - .1) g.words(f0, 100, corner && t >= end - .1 ? top + (h - f0.height) / 2 : i < 0 ? 430 : top0, {since: i < 0 ? t : 9, align: 'left', fill: T.fg, edge: false, a: i < 0 ? 1 : part(t, end, end + .3)})
  for (let j = 0; j <= i; j++) {
    const o = s.options[j], since = t - start[j], leave = (start[j + 1] ?? end) - .12, k = inOut(part(t, leave, leave + move)), c = spot(j), full = {x: 0, y: 0, w: W, h: H}, b = Object.fromEntries(Object.keys(c).map(q => [q, lerp(full[q], c[q], k)])), r = 30 * k, lit = o.pick && pick > 0, r0 = o.media && ref(o.media)
    // What already has its place is only seen again when the last one has left the screen.
    if (j < i && t < end && t > start[j + 1] + move) continue
    const enter = part(since, 0, .3), grow = lerp(1.04, 1, out(enter)) * (lit ? 1 + .015 * pick : 1)
    g.fade((j ? enter : out(enter)) * (any && !o.pick ? 1 - .42 * pick : 1), () => g.pop(b.x + b.w / 2, b.y + b.h / 2, grow, () => {
      if (k > 0) g.shadow(b, r, .3 * k)
      if (r0) g.put(pics[j], b, {at: r0.focus ?? [.5, .5], zoom: 1.02 + .03 * part(t, start[j], s.d), r}); else g.box(b.x, b.y, b.w, b.h, r, T.card)
      if (r0) { ctx.save(); ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, r); ctx.clip(); const q = ctx.createLinearGradient(0, b.y, 0, b.y + b.h); q.addColorStop(0, alpha(T.ink, .1 + .1 * k)); q.addColorStop(.42, alpha(T.ink, .16 + .3 * k)); q.addColorStop(1, alpha(T.ink, .95)); ctx.fillStyle = q; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.restore() }
      if (k > 0) g.box(b.x, b.y, b.w, b.h, r, null, lit ? T.accent : alpha(T.line, k), lit ? 10 : 3)
      const pale = r0 ? T.paper : T.fg, warm = r0 ? T.glow : T.accent
      if (k < .5) { const a = g.fit(o.title, {size: 150, least: 96, width: 1680, lines: 1}), l = o.line ? g.fit(o.line, {size: 84, least: 60, width: 1640, lines: 2, role: 'text', lead: 1.12}) : null, y = LOW - a.height - (l ? l.height + 26 : 0); g.fade(1 - part(t, leave - .1, leave + .1), () => { g.words(a, X, y, {since: since - .05, align: 'left', fill: warm, edge: !!r0}); if (l) g.words(l, X, y + a.height + 26, {since: since - .35, align: 'left', fill: pale, edge: !!r0}) }) }
      else g.fade(k * 2 - 1, () => { const less = o.short ?? o.line, a = g.fit(o.title, {size: 84, least: 52, width: b.w - 88, lines: 1}), l0 = less ? g.fit(less, {size: 54, least: 42, width: b.w - 88, lines: 2, role: 'text', lead: 1.1}) : null, l = l0 && l0.rows.length <= 2 ? l0 : null, y = r0 ? b.y + b.h - 36 - a.height - (l ? l.height + 12 : 0) : b.y + (b.h - a.height - (l ? l.height + 12 : 0)) / 2; g.words(a, b.x + 44, y, {align: 'left', fill: lit || !any ? warm : pale, edge: false}); if (l) g.words(l, b.x + 44, y + a.height + 12, {align: 'left', fill: pale, edge: false}) })
      if (lit) g.pill(s.pickText ?? 'My advice', b.x + b.w - 28, b.y - 30, {align: 'right', size: 42, a: pick})
    }))
  }
}

// --- the first and the last picture ----------------------------------------------------------------------------------------------
async function title(g, s, t, {url} = {}) {
  const r = ref(list(s.media)[0]) ?? g.main, {T, ctx} = g, now = speak(s, t), shelf = () => s.tag && label(g, s.tag, {shape: 'full', top: s.clocked ? 40 : 48}, null, 'right', 'new')
  if (!r) { await g.backdrop(null, t); const f = g.fit(s.title, {size: 220, least: 110, width: 1680, lines: 2}); g.words(f, X, 380 - f.height / 2 + 60, {align: 'left', fill: T.fg, edge: false}); if (now) { const q = g.fit(now.text, {size: 88, width: 1600, lines: 2}); g.words(q, X, 620, {since: now.since, align: 'left', fill: T.fg, edge: false}) } if (url) g.pill(url, X, 860, {size: 64, max: 1600}); return }
  const shape = g.shape(r), m = g.media[r.id], img = await g.shot(r, t), a = m.w / m.h
  if (shape === 'full') {
    g.put(img, {x: 0, y: 0, w: W, h: H}, g.camera(r, t, s.d)); const f = g.fit(s.title, {size: 230, least: 120, width: 1700, lines: 2}), q = now && g.fit(now.text, {size: 88, width: 1640, lines: 2}), qs = s.say.map(x => g.fit(x, {size: 88, width: 1640, lines: 2}).height), tail = (s.say.length ? Math.max(...qs) + 26 : 0) + (url ? 128 : 0)
    g.scrim(1, f.height + tail + 340); const y = 1012 - tail - f.height; g.words(f, X, y, {align: 'left'}); if (q) g.words(q, X, y + f.height + 22, {since: now.since, align: 'left'}); if (url) g.pill(url, X, 1012 - 92, {size: 60, max: 1600, a: part(t, .5, .9)}); return shelf()
  }
  await g.backdrop(ref(s.back) ?? r, t)
  if (shape === 'phone' || a < 1.1) { const p = place(g, r, s); picture(g, r, img, p, t, s.d); const w = p.words.w, f = g.fit(s.title, {size: 190, least: 84, width: w, lines: 3}), q = now && g.fit(now.text, {size: 80, least: 54, width: w, lines: 4}), room = s.say.length ? Math.max(...s.say.map(x => g.fit(x, {size: 80, least: 54, width: w, lines: 4}).height)) + 40 : 0, y = (H - f.height - room - (url ? 130 : 0)) / 2; g.words(f, X, y, {align: 'left', fill: T.fg, edge: false}); if (q) g.words(q, X, y + f.height + 40, {since: now.since, align: 'left', fill: T.fg, edge: false}); if (url) g.pill(url, X, y + f.height + room + 40, {size: 54, max: w - 60, a: part(t, .5, .9)}); return shelf() }
  // A screenshot rises out of the bottom edge, under the title.
  const f = g.fit(s.title, {size: 170, least: 96, width: 1720, lines: 2}), q = now && g.fit(now.text, {size: 76, least: 56, width: 1640, lines: 2}), room = s.say.length ? Math.max(...s.say.map(x => g.fit(x, {size: 76, least: 56, width: 1640, lines: 2}).height)) + 26 : 0, y = g.dated ? 136 : 78, top = y + f.height + room + (url ? 120 : 0) + 56, w = Math.min(1560, (H - top + 260) * a), k = out(part(t, 0, .7))
  g.words(f, W / 2, y, {fill: T.fg, edge: false}); if (q) g.words(q, W / 2, y + f.height + 22, {since: now.since, fill: T.fg, edge: false}); if (url) g.pill(url, W / 2, y + f.height + room + 24, {align: 'center', size: 54, max: 1500, a: part(t, .5, .9)})
  g.card(img, {x: (W - w) / 2, y: top + (1 - k) * 90 - 14 * part(t, 0, s.d), w, h: w / a}, {}); shelf()
}
export const open = (g, s, t) => title(g, s, t)
export const end = (g, s, t) => title(g, s, t, {url: s.url})

// --- over everything ---------------------------------------------------------------------------------------------------------------
// A line along the top is the whole run; the dot stands where this scene happened. Red dots are the owner's messages.
export function clockline(g, film, scenes, time) {
  const i = scenes.findIndex(q => time < q.t1), s = scenes[i < 0 ? scenes.length - 1 : i]; if (!s.when || !film.run?.start || !film.run?.end) return
  const {T, ctx} = g, t = time - s.t0, t0 = ms(film.run.start), t1 = ms(film.run.end), past = [...scenes.slice(0, Math.max(0, i))].reverse().find(q => q.when), was = past ? ms(past.when) : ms(s.when), turn = s.marks.turn?.[0] ?? s.marks.say?.[0] ?? 1, asked_ = lerp(was, ms(s.when), inOut(part(t, 0, .6))), now = s.until ? lerp(asked_, ms(s.until), inOut(part(t, turn, turn + 1.3))) : asked_, x = v => 70 + 1780 * part(v, t0, t1), first = !scenes[i - 1]?.when, dy = first ? -170 * (1 - out(part(t, 0, .4))) : 0
  const y = 50 + dy, dark = s.footage; if (dark) g.scrim(.75, 230, 'high'); const c = dark ? T.paper : T.fg
  g.line([[70, y], [1850, y]], alpha(c, .32), 6); g.line([[70, y], [x(now), y]], T.accent, 9)
  for (const k of film.run.asks ?? []) { const lit = ms(k) <= now + 1000; g.dot(x(ms(k)), y, 12, lit ? T.hot : dark ? T.ink : T.bg, lit ? c : alpha(c, .6), 4) }
  g.dot(x(now), y, 19, T.accent, dark ? T.ink : T.bg, 6); if (s.asked && !(s.until && t > turn)) return; const text = hour(g, now, t1 - t0 > 864e5), left = x(now) > 1500; g.text(text, left ? x(now) + 20 : x(now) - 20, y + 66, {size: 46, role: 'head', align: left ? 'right' : 'left', fill: dark ? T.accent : T.fg})
}
// The moment every fact in the picture belongs to.
export function asof(g, film, scenes, time) {
  const s = scenes.find(q => time < q.t1) ?? scenes.at(-1), {T} = g; if (s.hide) return
  const text = `As of ${hour(g, film.asOf)}, ${local(g, film.asOf).getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][local(g, film.asOf).getUTCMonth()]}`, w = g.width(text, 42) + 92, k = out(part(time, 0, .4)), x = (s.footage ? 48 : s.type === 'choices' ? 100 : X) - (1 - k) * 700, y = 40
  g.box(x, y, w, 68, 34, alpha(T.ink, .86), alpha(T.accent, .8), 3); g.dot(x + 38, y + 34, 10 + 2.5 * Math.sin(time * Math.PI * 2), T.hot); g.text(text, x + 62, y + 49, {size: 42, fill: T.paper})
}
