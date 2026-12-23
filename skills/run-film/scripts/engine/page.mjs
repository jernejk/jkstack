// Runs in the browser. Asks the renderer what to draw, draws it, and sends the picture back. It keeps no state between two pictures,
// so several browsers can each draw a stretch of the same film.
import {makeKit, theme, hues, W, H, alpha} from '/engine/kit.mjs'
import * as shared from '/engine/scenes.mjs'
import {mainOf, mediaOf, DRAWN} from '/engine/plan.mjs'

const me = new URLSearchParams(location.search).get('w') ?? '0'
const json = async url => { const r = await fetch(url); if (!r.ok) throw new Error(url + ': ' + await r.text()); return r.json() }
const tell = (kind, text) => fetch('/' + kind, {method: 'POST', body: String(text)}).catch(() => {})
addEventListener('error', e => tell('error', e.message)); addEventListener('unhandledrejection', e => tell('error', e.reason?.stack ?? e.reason))

// Every word that reaches a canvas, scene by scene, for the check of private words: a scene of the film's own can put one together that stands
// nowhere in its text. Pieces that touch are one word, and so are letters that are drawn one by one. A word and its outline count once.
const told = new Map(); let said = [], had = new Map(), mute = false
for (const kind of [OffscreenCanvasRenderingContext2D, CanvasRenderingContext2D]) for (const name of ['fillText', 'strokeText']) {
  const draw = kind.prototype[name]
  kind.prototype[name] = function (text, x, y, ...more) { if (!mute) hear(this, String(text), x, y); return draw.call(this, text, x, y, ...more) }
}
function hear(c, text, x, y) {
  const m = c.getTransform(), wide = c.measureText(text).width, left = x - wide * ({center: .5, right: 1, end: 1}[c.textAlign] ?? 0), em = (parseFloat(c.font.match(/([\d.]+)px/)?.[1]) || 10) * Math.hypot(m.a, m.b), at = q => [m.a * q + m.c * y + m.e, m.b * q + m.d * y + m.f]
  const from = at(left), far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) / em, same = had.get(text) ?? had.set(text, []).get(text); if (same.some(q => far(q, from) < .15)) return
  const last = said.at(-1), one = [...text.normalize('NFC')].length < 2; same.push(from); said.push({text: (last && !(last.one && one) && far(last.to, from) > .12 ? ' ' : '') + text, to: at(left + wide), one})
}
const note = n => { if (said.length) (told.get(n) ?? told.set(n, new Set()).get(n)).add(said.map(p => p.text).join('')); said = []; had = new Map() }

const place = file => '/film/' + file.split('/').map(encodeURIComponent).join('/')  // a name may hold a % or a #

async function main() {
  const {film, plan, scale, quality} = await json('/film.json'), own = film.own ? await import(place(film.own)) : {}
  const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', EXT = 'U+0100-0130,U+0132-0151,U+0154-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF'
  const faces = [['Film', '/assets/fonts/bricolage-grotesque.woff2', {weight: '200 800', unicodeRange: LATIN}], ['Film', '/assets/fonts/bricolage-grotesque-ext.woff2', {weight: '200 800', unicodeRange: EXT}], ['FilmCode', '/assets/fonts/jetbrains-mono.woff2', {weight: '100 800'}],
    ...(film.look?.faces ?? []).map(f => [f.name, place(f.file), f.with ?? {}])]
  for (const [name, url, more] of faces) document.fonts.add(await new FontFace(name, `url(${url})`, more).load())

  const canvas = new OffscreenCanvas(Math.round(W * scale), Math.round(H * scale)), ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: true}); ctx.imageSmoothingQuality = 'high'
  // Pictures of clips, by number, and stills. The last few stay decoded.
  const kept = new Map(), media = film.media ?? {}
  function frame(id, seconds) {
    const m = media[id]; if (!m) throw new Error(`no media "${id}"`)
    const n = m.kind === 'video' ? Math.max(0, Math.min(m.count - 1, Math.floor(seconds * m.fps + 1e-4))) : 0, key = id + '/' + n
    if (kept.has(key)) { const job = kept.get(key); kept.delete(key); kept.set(key, job); return job }
    const job = fetch(m.kind === 'video' ? `/clip/${encodeURIComponent(id)}/${n}?w=${me}` : place(m.file)).then(async r => { if (!r.ok) throw new Error(`${id}: ${await r.text()}`); return createImageBitmap(await r.blob()) })
    kept.set(key, job); while (kept.size > 26) { const [old, b] = kept.entries().next().value; kept.delete(old); b.then(x => x.close(), () => {}) }
    return job
  }
  const seeable = r => r && ['image', 'video'].includes(media[r.id]?.kind), main = mainOf(film), look = {...film.look}
  let seen; if (main) seen = hues(await frame(main.id, main.from ?? (media[main.id].kind === 'video' ? media[main.id].count / media[main.id].fps / 2 : 0)))
  const T = theme(look, seen), g = makeKit(ctx, T, media, frame); g.main = main; g.zone = film.zone ?? 0; g.dated = !!film.asOf
  const kinds = {...shared, ...own}, scenes = plan.scenes
  for (const s of scenes) { const first = mediaOf(s).find(seeable); s.clocked = !!s.when && !film.asOf; s.footage = !DRAWN.has(s.type) && s.type !== 'pair' && !!first && g.shape(first) === 'full' }

  async function draw(time) {
    note(0); const s = scenes.find(q => time < q.t1 - 1e-6) ?? scenes.at(-1), kind = kinds[s.type]; if (!kind) throw new Error(`scene ${s.n}: no type "${s.type}"`)
    ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H)
    ctx.save(); try { await kind(g, s, Math.max(0, time - s.t0)) } catch (e) { throw new Error(`scene ${s.n} (${s.type}): ${e.message}\n${e.stack}`) } ctx.restore()
    for (const over of [film.asOf ? 'asof' : 'clockline', ...(own.overlay ? ['overlay'] : [])]) { ctx.save(); await kinds[over](g, film, scenes, time); ctx.restore() }
    const dark = film.fade === false ? 0 : 1 - (plan.seconds - time) / .5; if (dark > 0) { ctx.fillStyle = alpha('#000000', Math.min(1, dark)); ctx.fillRect(0, 0, W, H) } note(s.n)
  }
  const send = async (path, c, q) => { const blob = await c.convertToBlob({type: 'image/jpeg', quality: q}), r = await fetch(path, {method: 'POST', body: blob}); if (!r.ok) throw new Error(await r.text()) }

  await tell('ready', JSON.stringify({hue: T.hue, mode: T.mode, accent: T.accent, second: T.second}))
  for (;;) {
    const job = await json('/next?w=' + me)
    if (job.done) break
    if (job.board) await sheet(job)
    else for (let n = job.from; n < job.to; n++) { await draw(job.times ? job.times[n] : (n + .001) / job.fps); await send(`/frame/${n}?w=${me}`, canvas, quality) }
  }
  // Every key moment of the film on one picture, so that looking costs one picture.
  async function sheet({cells, cols, file}) {
    const cw = 640, ch = 360, gap = 10, foot = 40, rows = Math.ceil(cells.length / cols), c = new OffscreenCanvas(cols * (cw + gap) + gap, rows * (ch + foot + gap) + gap), x = c.getContext('2d'); x.fillStyle = '#14161b'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'
    for (const [i, cell] of cells.entries()) { await draw(cell.t); const px = gap + (i % cols) * (cw + gap), py = gap + Math.floor(i / cols) * (ch + foot + gap); x.drawImage(canvas, px, py, cw, ch); x.fillStyle = '#e9ecf2'; x.font = '600 24px Film'; mute = true; x.fillText(cell.text, px + 4, py + ch + 28); mute = false }
    await send('/board', c, .86); void file
  }
  note(0); await tell('done', JSON.stringify({small: [...g.small], told: [...told].map(([n, texts]) => [n, [...texts]])}))
}
main().catch(e => tell('error', e.stack ?? e))
