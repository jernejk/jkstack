// Turns film.json into a timed plan. Pure: no files, no clock, no drawing. Sound, picture and checks all read the same plan,
// so a word, the wipe it belongs to and the whoosh under it can never drift apart.
//
// film.json says what a scene shows and what it says. How long it stands comes from reading speed, rounded to the music:
// about three words a second, plus time to look. "beats" or "seconds" on a scene overrules that.

export const SCENES = {
  open: 'the result with the title over it', show: 'one or more pictures or clips', wipe: 'the same view before and after', pair: 'two pictures side by side',
  grow: 'versions in a row', count: 'numbers before and after', trend: 'a number over time', hunt: 'suspects struck out until the cause is left',
  fork: 'a decision between options', code: 'the lines that changed', flow: 'parts and how something travels through them', list: 'findings, checks or open points',
  words: 'only words, or your message and its answer; "dark": true for a black screen',
  listen: 'a sound before and after, or one sound', team: 'who worked when', road: 'the time left', choices: 'what the owner can do now', end: 'title, link and last picture'
}
export const words = t => String(t ?? '').replace(/\*/g, '').replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean).length
const read = (t, look = .7) => t ? look + words(t) / 3 : 0
const list = v => v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]

// A media reference may be an id, or {id, from, rate, stop, focus, zoom, frame, hear}.
export const ref = v => v === undefined || v === null ? null : typeof v === 'string' ? {id: v} : v
const refs = v => list(v).map(ref)
// The before and after of "code" are lines, not files.
export const mediaOf = s => [...refs(s.media), ...(s.type === 'code' ? [] : [ref(s.before), ref(s.after)]), ref(s.left), ref(s.right), ref(s.back), ...refs(s.frames?.map(f => f.media)), ...refs(s.options?.map(f => f.media)),
  ...refs(s.items?.map(f => f.media)), ...(s.pairs ?? []).flatMap(p => [ref(p.before), ref(p.after)])].filter(r => r?.id)

// The picture that gives a film its colours and its backdrop: the hero, or else the first one that a scene shows. An "open" or "end" without
// a picture of its own has this one.
export const mainOf = film => { const r = [ref(film.hero), ...(film.scenes ?? []).filter(s => !s.off).flatMap(mediaOf)].find(r => r && (!film.media || ['image', 'video'].includes(film.media[r.id]?.kind))); return r && {...r, zoom: undefined, focus: undefined} }

// Beats to seconds. The grid is a list of [beat, second]: between two of them the beats are even, so a song that drifts still fits.
export function clock(music) {
  const at = music?.grid?.length > 1 ? music.grid : [[0, music?.start ?? 0], [1, (music?.start ?? 0) + (music?.beat ?? .5)]]
  return b => {
    let i = at.findIndex(p => p[0] > b); if (i < 0) i = at.length - 1; if (i < 1) i = 1
    const [b0, s0] = at[i - 1], [b1, s1] = at[i]
    return s0 + (b - b0) * (s1 - s0) / (b1 - b0)
  }
}

// How long a scene needs (seconds) and where things happen in it. b: a second in beats of this film. The marks are in beats from the scene's start.
const spread = (n, from, to) => Array.from({length: n}, (_, i) => from + (to - from) * i / Math.max(1, n))
const asked = s => s.asked ? Math.max(1.6, .6 + words(s.asked.text) / 3.6) : 0
const says = s => (DRAWN.has(s.type) ? s.say.slice(0, 1) : s.say).reduce((a, t) => a + Math.max(1.5, read(t, .5)), 0)
// These scenes draw something. Their first words are the headline; a second line is the conclusion and waits until the drawing stands.
export const DRAWN = new Set(['count', 'listen', 'trend', 'hunt', 'fork', 'code', 'flow', 'list', 'team', 'road', 'choices'])
const half = v => Math.round(v * 2) / 2
// A ring on the picture needs a second of its own.
const ringed = s => [s.media, s.after, s.right].some(v => ref(list(v)[0])?.spot) ? 1 : 0
const TIMES = {
  open: s => ({need: Math.max(4, read(s.title, .8) + says(s)), marks: (n, b) => ({say: [half(.9 * b)]})}),
  // The message stands alone first; the picture is the answer to it.
  show: s => ({need: asked(s) + Math.max(2.6 + ringed(s), 1.7 * Math.max(1, list(s.media).length), says(s) + .3), marks: (n, b) => ({cuts: spread(list(s.media).length, half(asked(s) * b), n)})}),
  wipe: s => {
    const pairs = s.pairs?.length || 1, first = Math.max(1.5, asked(s))
    return {need: pairs > 1 ? Math.max(asked(s) + says(s), pairs * 2.6) : first + Math.max(2.4, says(s) + .5) + ringed(s),
      marks: (n, b) => { const each = n / pairs, turn = pairs > 1 ? half(each * .36) : Math.min(half(first * b), n - half(1.5 * b)); return {pairs: spread(pairs, 0, n), turn: spread(pairs, 0, n).map(p => p + turn), hold: s.hold === false || (each - turn) / b < 2.4 ? 0 : half(Math.min(1, (each - turn) / b - 1.5) * b), answer: s.asked ? turn + .5 : pairs > 1 ? .5 : 0} }}
  },
  pair: s => ({need: Math.max(3.6, 1.2 + says(s), asked(s) + says(s)) + ringed(s), marks: (n, b) => ({turn: [half(Math.max(1.1, asked(s)) * b)], answer: s.asked ? half(asked(s) * b) + .5 : 0})}),
  grow: s => ({need: Math.max(1.5 * s.frames.length + .8, says(s) + 1), marks: (n, b) => ({steps: spread(s.frames.length, 0, n - half(.8 * b))})}),
  count: s => ({need: Math.max(3.8, 1.3 * s.items.length + 2.2, says(s) + 1.6), marks: (n, b) => ({steps: spread(s.items.length, half(.9 * b), n - half(1.9 * b))})}),
  listen: s => { const n = [s.before, s.after ?? s.media].filter(Boolean).length; return {need: read(s.say[0], .2) + n * 3.4, marks: (k, b) => ({parts: spread(n, half(read(s.say[0], 0) * b), k)})} },
  trend: s => ({need: Math.max(4.6, says(s) + 2), marks: (n, b) => ({draw: [half(.6 * b), n - half(1.5 * b)]})}),
  hunt: s => ({need: read(s.say[0], .6) + s.suspects.reduce((a, q) => a + Math.max(1.3, .5 + words(q.text) / 4.5), 0) + (s.fix ? read(s.fix, .8) : 1), marks: (n, b) => {
    const from = half(read(s.say[0], .4) * b), end = n - half((s.fix ? read(s.fix, .6) : 1) * b)
    return {steps: spread(s.suspects.length, from, end), fix: [end]} }}),
  fork: s => ({need: read(s.say[0], .5) + s.options.reduce((a, o) => a + Math.max(1.1, read(o.label, .4)), 0) + Math.max(1.8, read(s.why, .6)), marks: (n, b) => {
    const from = half(read(s.say[0], .3) * b), end = n - half(Math.max(1.6, read(s.why, .4)) * b)
    return {steps: spread(s.options.length, from, end), pick: [end]} }}),
  code: s => ({need: Math.max(5, says(s) + 2.4), marks: (n, b) => ({turn: [half(Math.max(1.6, .4 * n / b) * b)]})}),
  flow: s => ({need: Math.max(4.5, .7 * s.nodes.length + 2.4, says(s) + 1.6), marks: (n, b) => ({steps: spread(s.nodes.length, half(.5 * b), n - half(2.2 * b)), run: [n - half(2.2 * b)]})}),
  list: s => ({need: read(s.say[0], .4) + s.items.reduce((a, i) => a + Math.max(.8, words(i.text ?? i) / 4), 0) + 1.1, marks: (n, b) => ({steps: spread(s.items.length, half(read(s.say[0], .2) * b), n - half(.9 * b))})}),
  team: s => ({need: Math.max(4.6, says(s) + 1.5), marks: (n, b) => ({draw: [half(.4 * b), n - half(1.4 * b)]})}),
  road: s => ({need: Math.max(7.6, says(s) + 2.5), marks: (n, b) => ({lanes: [half(.22 * n)], fog: [half(.5 * n)], next: [half(.74 * n)]})}),
  // With pictures: each option alone on the screen, as long as its words need, then all of them together.
  choices: s => { const seen = s.options.some(o => o.media), each = s.options.map(o => seen ? Math.max(2.4, .5 + words(o.title + ' ' + (o.line ?? '')) / 4.2) : .5 + words(o.title + ' ' + (o.line ?? '')) / 4.5), all = each.reduce((a, v) => a + v, 0), hold = seen ? 3.2 : s.options.some(o => o.pick) ? 3 : 1.5
    return {need: read(s.say[0], seen ? .2 : .3) + all + hold + (seen ? 0 : .3), marks: (n, b) => {
      const from = half(read(s.say[0], seen ? 0 : .1) * b), end = n - half(hold * b); let at = 0
      return {steps: seen ? each.map(v => { const p = half(from + (end - from) * at / all); at += v; return p }) : spread(s.options.length, from, end), pick: [seen ? end + half(1.2 * b) : end], ...(seen ? {board: [end]} : {})} }} },
  words: s => ({need: Math.max(2.4, asked(s) + says(s) + .4), marks: () => ({})}),
  end: s => ({need: Math.max(4, read(s.title, .8) + says(s) + (s.url ? 1 : 0)), marks: (n, b) => ({say: [half(.8 * b)]})})
}
const WANTS = {wipe: s => s.pairs?.length || (s.before && s.after) ? '' : 'needs "before" and "after"', pair: s => s.left && s.right ? '' : 'needs "left" and "right"', grow: s => s.frames?.length > 1 ? '' : 'needs "frames"',
  words: s => list(s.say).length || s.asked ? '' : 'needs "say" or "asked"', show: s => list(s.media).length ? '' : 'needs "media"', open: s => s.title ? '' : 'needs "title"', end: s => s.title ? '' : 'needs "title"', count: s => s.items?.length ? '' : 'needs "items"', listen: s => s.after || s.media ? '' : 'needs "after", or "before" and "after"', trend: s => s.points?.length > 1 ? '' : 'needs "points"',
  hunt: s => s.suspects?.length ? '' : 'needs "suspects"', fork: s => s.options?.length > 1 ? '' : 'needs "options"', code: s => s.after || s.before ? '' : 'needs "before" and "after"', flow: s => s.nodes?.length > 1 ? '' : 'needs "nodes"',
  list: s => s.items?.length ? '' : 'needs "items"', team: s => s.lanes?.length ? '' : 'needs "lanes"', road: s => s.now && s.low !== undefined && s.high !== undefined ? '' : 'needs "start", "now", "low" and "high"', choices: s => s.options?.length > 1 ? '' : 'needs "options"'}

export function plan(film, music) {
  const at = clock(music), pace = (at(16) - at(0)) / 16, bar = music?.bar ?? 4, wrong = [], scenes = []
  const step = pace * bar <= 2.1 ? bar : Math.max(1, bar / 2)
  let beat = 0
  for (const [i, given] of (film.scenes ?? []).entries()) {
    if (given.off) continue
    const s = {...given, n: i + 1, say: list(given.say), asked: typeof given.asked === 'string' ? {text: given.asked} : given.asked}, name = `scene ${i + 1} (${s.type})`
    const missing = WANTS[s.type]?.(s); if (missing) { wrong.push(`${name} ${missing}`); continue }
    if (!TIMES[s.type] && !film.own) { wrong.push(`${name}: no such type. Use ${Object.keys(SCENES).join(', ')}`); continue }
    if (['open', 'end'].includes(s.type) && !list(s.media).length) s.media = mainOf(film)
    // A clip that never moves on, or a scene without length, has no end.
    const odd = [...['seconds', 'beats'].filter(k => s[k] !== undefined && !(s[k] > 0)).map(k => `"${k}" has to be more than 0`), ...[...mediaOf(s), ...(s.hear && s.hear !== true ? [ref(s.hear)] : [])].flatMap(m => [
      m.rate !== undefined && !(m.rate >= .1 && m.rate <= 8) && `"rate" of ${m.id} is its speed, from 0.1 to 8`, ...['from', 'stop'].map(k => m[k] !== undefined && !(m[k] >= 0) && `"${k}" of ${m.id} is a second of the clip`), m.stop < (m.from ?? 0) && `${m.id} stops before it starts`]).filter(Boolean)]
    if (odd.length) { wrong.push(...odd.map(t => `${name}: ${t}`)); continue }
    const kind = TIMES[s.type]?.(s) ?? {need: Math.max(4, asked(s) + says(s) + .5), marks: () => ({})}, last = DRAWN.has(s.type) && s.say[1] ? half(read(s.say[1], .5) / pace) : 0, need = s.seconds ?? kind.need + last * pace
    const n = s.beats ?? Math.max(step, Math.ceil((need / pace - .35) / step) * step), t0 = scenes.length ? at(beat) : 0
    // The words of a scene follow each other. The first ones wait for the answer to the owner's message, if there is one.
    const marks = kind.marks(n - last, 1 / pace), from = marks.say?.[0] ?? marks.answer ?? (s.asked ? half(asked(s) / pace) : 0), total = s.say.reduce((a, t) => a + words(t) + 2, 0)
    let past = 0; marks.say = DRAWN.has(s.type) ? s.say.map((t, j) => j ? n - last : 0) : s.say.map(t => { const b = from + half((n - from) * past / total); past += words(t) + 2; return b })
    Object.assign(marks, s.at)
    // A song may take a moment to its first beat. What stands at the start of the first scene does not wait for it.
    const seconds = b => scenes.length ? at(beat + b) - at(beat) : b > 0 ? at(b) : 0
    s.marks = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, Array.isArray(v) ? v.map(seconds) : seconds(v)]))
    s.from = beat; s.n_beats = n; s.t0 = t0; beat += n; s.t1 = at(beat); s.d = s.t1 - s.t0; s.pace = pace
    scenes.push(s)
  }
  if (!scenes.length) wrong.push('no scenes')
  const seconds = scenes.length ? scenes.at(-1).t1 + (film.tail ?? .6) : 0
  if (scenes.length) { scenes.at(-1).t1 = seconds; scenes.at(-1).d = seconds - scenes.at(-1).t0 }
  if (scenes.length) scenes.at(-1).last = true
  for (const s of scenes) s.look = moments(s)
  return {scenes, seconds: Math.round(seconds * 1000) / 1000, pace, wrong}
}

// The seconds of a scene that show whether it works: before the turn, and near the end when all of it stands.
function moments(s) {
  const m = s.marks, end = s.d - (s.last ? .9 : Math.min(.25, s.d * .1)), out = []
  if (s.asked || m.turn) out.push(Math.max(.1, (m.turn?.[0] ?? m.say?.[0] ?? m.cuts?.[0] ?? s.d / 2) - (s.asked ? .3 : .15)))
  if (s.type === 'count') out.push(m.steps[0] - .1)
  if (s.type === 'grow') out.push(...m.steps.slice(0, -1).map((v, i) => m.steps[i + 1] - .15).slice(0, 2))
  if (s.type === 'show' && m.cuts.length > 1) out.push(...m.cuts.slice(1).map(c => c - .15).slice(0, 3))
  if (['hunt', 'fork', 'road'].includes(s.type) || (s.type === 'choices' && !m.board)) out.push(s.d * .5)
  if (m.board) out.push(...m.steps.map((v, i) => (m.steps[i + 1] ?? m.board[0]) - .3))
  if (s.type === 'wipe' && m.pairs.length > 1) out.push(...m.pairs.slice(1).map(p => p - .15))
  if (s.say.length > 1 && !DRAWN.has(s.type)) out.push(m.say[1] - .15)
  return [...new Set([...out, end].map(v => Math.round(v * 100) / 100))].sort((a, b) => a - b).filter((v, i, all) => !i || v - all[i - 1] > .35)
}

// The sound under a scene, from its marks: [{play, at (seconds of the film), over}]. A scene may add "sounds" or switch them off with "quiet".
export function cues(p, film) {
  const out = [], quiet = film.quiet
  for (const s of p.scenes) {
    const m = s.marks, put = (play, at, more = {}) => out.push({play, at: s.t0 + at, scene: s.n, ...more})
    for (const c of s.sounds ?? []) put(c.play, c.second ?? (c.beat ?? 0) * s.pace, c)
    if (quiet || s.quiet || s.sounds) continue
    if (s.asked) put('pop', .12)
    if (s.type === 'wipe') m.turn.forEach(t => { put('whoosh', t + .25, {over: 1}); if (m.hold) put('swish', t + .8 + m.hold, {over: 0}) })
    if (s.type === 'pair') put('whoosh-quick', m.turn[0] + .1, {over: 3})
    if (s.type === 'grow') m.steps.slice(1).forEach(t => put('swish', t + .1, {over: 3}))
    if (s.type === 'count') m.steps.forEach(t => put('click', t + .05, {every: .11, count: 6, over: -6}))
    if (s.type === 'hunt') { s.suspects.forEach((q, i) => put(q.verdict === 'cause' ? 'thud' : 'pencil', m.steps[i] + (m.steps.length > 1 ? .75 : .5), {over: q.verdict === 'cause' ? 5 : 1})); if (s.fix) put('confirm', m.fix[0] + .1) }
    if (s.type === 'fork') { m.steps.forEach(t => put('click', t + .1)); put('slap', m.pick[0] + .1, {over: 3}) }
    if (s.type === 'code') put('typing', m.turn[0], {keep: 1.3, over: 1})
    if (s.type === 'flow') put('whoosh-quick', m.run[0] + .4, {over: 1})
    if (s.type === 'list') m.steps.forEach((t, i) => put(s.stamp ? 'thud' : 'click', t + .08, {over: s.stamp ? 1 : 3}))
    if (s.type === 'road') { put('swish', m.fog[0] + .6, {over: 0}); put('pop-low', m.next[0] + .1, {every: .35, count: Math.min(4, s.next?.length || 1)}) }
    if (s.type === 'choices') { m.steps.forEach((t, i) => put(m.board && i ? 'swish' : 'click', t + (m.board && i ? 0 : .08), {over: 1})); if (m.board) put('swish', m.board[0], {over: 1}); if (s.options.some(o => o.pick)) put('confirm', m.pick[0] + .1) }
    if (s.type === 'end') put('whoosh-big', .25, {over: -3})
    const ring = [s.media, s.after, s.right].map(v => ref(list(v)[0])).find(r => r?.spot); if (ring) put('pencil', (s.type === 'wipe' ? m.turn[0] + (m.hold ? 1.1 + m.hold : .6) : m.cuts?.[0] ?? m.turn?.[0] ?? 0) + (ring.spotAt ?? .8), {over: 0})
  }
  return out.sort((a, b) => a.at - b.at)
}
