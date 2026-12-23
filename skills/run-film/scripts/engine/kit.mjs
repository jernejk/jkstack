// Drawing helpers for every scene. Positions and sizes are in a picture of 1920 x 1080, whatever size is rendered.
// Nothing in here knows a clock: the same moment of the film always gives the same picture, so frames can be drawn in any order.
export const W = 1920, H = 1080
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const lerp = (a, b, k) => a + (b - a) * k
export const part = (t, from, to) => clamp((t - from) / Math.max(1e-6, to - from))
export const out = k => 1 - (1 - clamp(k)) ** 3
export const inOut = k => (k = clamp(k)) < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2
export const back = k => 1 + 2.4 * (clamp(k) - 1) ** 3 + 1.4 * (clamp(k) - 1) ** 2
export const noise = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }

// Any CSS colour as [r, g, b], and back with an alpha.
const probe = new OffscreenCanvas(1, 1).getContext('2d', {willReadFrequently: true}), known = new Map()
export function rgb(c) {
  if (!known.has(c)) { probe.fillStyle = '#000'; probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); known.set(c, [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3)) }
  return known.get(c)
}
export const alpha = (c, a) => { const [r, g, b] = rgb(c); return `rgba(${r},${g},${b},${a})` }

// --- colours out of the main picture --------------------------------------------------------------------------------------
function lab([r, g, b]) {
  const f = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
  r = f(r); g = f(g); b = f(b)
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b)
  const L = .2104542553 * l + .793617785 * m - .0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360]
}
// The two strongest hues of a picture and how light it is. So a film about a night race glows cyan, and one about a paper fox glows gold.
export function hues(img) {
  const c = new OffscreenCanvas(96, 54), x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(img, 0, 0, 96, 54)
  const d = x.getImageData(0, 0, 96, 54).data, bins = new Float64Array(36); let light = 0
  for (let i = 0; i < d.length; i += 4) { const [L, C, h] = lab([d[i], d[i + 1], d[i + 2]]); light += L; if (C > .04) bins[Math.floor(h / 10) % 36] += C * (L > .35 ? 1 : .4) }
  const soft = bins.map((v, i) => v + .6 * (bins[(i + 1) % 36] + bins[(i + 35) % 36])), first = soft.indexOf(Math.max(...soft)), far = i => Math.min(Math.abs(i - first), 36 - Math.abs(i - first))
  const others = soft.map((v, i) => far(i) >= 5 ? v : 0), second = others.indexOf(Math.max(...others))
  const strong = soft[first] > 8
  return {hue: strong ? first * 10 + 5 : 85, second: strong && others[second] > .12 * soft[first] ? second * 10 + 5 : (first * 10 + 155) % 360, light: light / (96 * 54)}
}
export function theme(look = {}, seen = {hue: 85, second: 235, light: 0}) {
  const h = look.hue ?? seen.hue, light = (look.mode ?? (seen.light > .8 ? 'light' : 'dark')) === 'light', c = (l, k, hue = h) => `oklch(${l}% ${k} ${hue})`
  const T = light
    ? {mode: 'light', bg: c(97, .012), fg: c(21, .03), soft: c(46, .035), card: '#ffffff', line: c(84, .02), accent: c(55, .17), onAccent: '#ffffff', second: c(52, .17, seen.second), good: c(52, .14, 155), bad: c(55, .2, 25), warn: c(62, .15, 70)}
    : {mode: 'dark', bg: c(16, .03), fg: c(97, .012), soft: c(80, .03), card: c(24, .035), line: c(42, .04), accent: c(84, .15), onAccent: c(18, .04), second: c(76, .16, seen.second), good: c(82, .17, 155), bad: c(70, .19, 25), warn: c(83, .15, 80)}
  return {...T, glow: c(84, .15), ink: c(15, .03), paper: c(98, .01), hot: c(63, .2, 25), onHot: '#ffffff', ...look, hue: h}
}

// --- the kit ----------------------------------------------------------------------------------------------------------------
export function makeKit(ctx, T, media, frame) {
  const small = new Map(), soft = new Map(), g = {ctx, W, H, T, media, small}
  const shrunk = (size, text, least) => { if (size < least - .5) small.set(String(text).slice(0, 60), Math.round(size)) }

  // -- shapes
  g.fill = (colour, a = 1) => { if (a > 0) { ctx.fillStyle = alpha(colour, a); ctx.fillRect(0, 0, W, H) } }
  g.box = (x, y, w, h, r, fill, line, width = 3) => {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)))
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke() }
  }
  g.line = (points, colour, width, {dash, cap = 'round'} = {}) => {
    ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineCap = cap; ctx.lineJoin = 'round'
    if (dash) ctx.setLineDash(dash); ctx.stroke(); if (dash) ctx.setLineDash([])
  }
  g.dot = (x, y, r, fill, line, width = 6) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, 7); if (fill) { ctx.fillStyle = fill; ctx.fill() } if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke() } }
  g.pop = (x, y, k, draw, turn = 0) => { if (k <= 0) return; ctx.save(); ctx.translate(x, y); ctx.scale(k, k); if (turn) ctx.rotate(turn); ctx.translate(-x, -y); draw(); ctx.restore() }
  g.fade = (a, draw) => { if (a <= 0) return; ctx.save(); ctx.globalAlpha *= clamp(a); draw(); ctx.restore() }
  g.tick = (x, y, r, colour, k = 1) => { ctx.save(); ctx.setLineDash([r * 2.6 * k, r * 9]); g.path([[x - r * .62, y + r * .04], [x - r * .14, y + r * .5], [x + r * .68, y - r * .52]], colour, r * .34); ctx.restore() }
  g.cross = (x, y, r, colour) => { g.path([[x - r * .5, y - r * .5], [x + r * .5, y + r * .5]], colour, r * .34); g.path([[x + r * .5, y - r * .5], [x - r * .5, y + r * .5]], colour, r * .34) }
  g.path = (points, colour, width) => { ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke() }
  // Darkens the band under the words, so that any picture can carry them.
  g.scrim = (a = 1, height = 440, edge = 'low') => {
    if (a <= 0) return
    const low = edge === 'low', s = ctx.createLinearGradient(0, low ? H - height : height, 0, low ? H : 0)
    s.addColorStop(0, alpha(T.ink, 0)); s.addColorStop(.42, alpha(T.ink, .58 * a)); s.addColorStop(1, alpha(T.ink, .92 * a)); ctx.fillStyle = s; ctx.fillRect(0, low ? H - height : 0, W, height)
  }

  // -- words
  g.font = (role, size) => { const f = T.fonts?.[role]; ctx.font = role === 'code' ? `500 ${size}px FilmCode, monospace` : f ? f.replace('{size}', size + 'px') : `${role === 'head' ? 800 : 600} ${size}px Film, system-ui, sans-serif`; ctx.letterSpacing = role === 'head' ? `${-.018 * size}px` : '0px' }
  g.width = (text, size, role = 'text') => { g.font(role, size); return ctx.measureText(text).width }
  // One line, made smaller when it does not fit.
  g.text = (text, x, y, {size = 60, role = 'text', fill = T.fg, align = 'left', max, least = 40, a = 1} = {}) => {
    text = String(text); g.font(role, size)
    if (max) { const w = ctx.measureText(text).width; if (w > max) { size *= max / w; g.font(role, size) } }
    shrunk(size, text, least); ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = a < 1 ? alpha(fill, a) : fill; ctx.fillText(text, x, y)
    return size
  }
  // "Two *words* here|new line" -> words with their colour
  const parse = text => String(text ?? '').split('|').map(part => { let on = false; return part.trim().split(/\s+/).filter(Boolean).map(w => {
    let s = w; if (s.startsWith('*')) { on = true; s = s.slice(1) }
    const m = s.match(/\*(\W*)$/), hot = on; if (m) { on = false; s = s.replace(/\*(\W*)$/, '$1') }
    return {s, hot} }) }).filter(r => r.length)
  const wrap = (row, space, width) => { const rows = [[]]; let x = 0; for (const w of row) { if (x && x + w.w > width) { rows.push([]); x = 0 } rows.at(-1).push(w); x += w.w + space } return rows }
  // A word that is wider than the whole line at the smallest size would run off the picture, so it is cut where the line ends.
  const cut = (row, width) => row.flatMap(w => { if (w.w <= width) return [w]; const got = []; let s = ''; for (const c of w.s) { if (s && ctx.measureText(s + c).width > width) { got.push(s); s = '' } s += c } return [...got, s].map(q => ({s: q, hot: w.hot, w: ctx.measureText(q).width})) })
  // Finds the largest size at which the words fit, and lines of about equal length.
  g.fit = (text, {size = 110, least = 60, width = 1700, lines = 2, role = 'head', lead = 1.08} = {}) => {
    const parts = parse(text); let rows, z = size, space
    for (;; z = Math.max(least, z - 4)) {
      g.font(role, z); space = ctx.measureText(' ').width
      for (const r of parts) for (const w of r) w.w = ctx.measureText(w.s).width
      const over = z <= least && parts.flat().find(w => w.w > width); if (over) { small.set(over.s.slice(0, 60), 'a word wider than its line'); parts.forEach((r, i) => { parts[i] = cut(r, width) }) }
      rows = parts.flatMap(r => { const n = wrap(r, space, width).length; let a = width / 3, b = width; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (wrap(r, space, m).length <= n) b = m; else a = m } return wrap(r, space, b) })
      if ((rows.length <= lines && rows.every(r => r.reduce((s, w) => s + w.w + space, -space) <= width + 1)) || z <= least) break
    }
    if (rows.length > lines) small.set(String(text).slice(0, 60), `${rows.length} lines`)
    const sizes = rows.map(r => r.reduce((s, w) => s + w.w + space, -space))
    return {rows, sizes, size: z, space, role, lead, width: Math.max(0, ...sizes), height: z * (.98 + (rows.length - 1) * lead)}
  }
  // Draws fitted words; y is the top. They come in one after the other; since: seconds after the first one starts.
  g.words = (f, x, y, {since = 9, align = 'center', fill = T.paper, accent = fill === T.paper ? T.glow : T.accent, edge = true, a = 1, stagger = .05} = {}) => {
    g.font(f.role, f.size); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'
    let n = 0; const all = ctx.globalAlpha  // words fade with what they stand on
    f.rows.forEach((r, i) => {
      let px = align === 'center' ? x - f.sizes[i] / 2 : align === 'right' ? x - f.sizes[i] : x; const py = y + f.size * (.78 + i * f.lead)
      for (const w of r) {
        const k = out(part(since, n * stagger, n * stagger + .26)); n++
        if (k > 0) { ctx.globalAlpha = all * k * a; const yy = py + (1 - k) * f.size * .35; if (edge) { ctx.strokeStyle = alpha(T.ink, .6); ctx.lineWidth = f.size * .09; ctx.strokeText(w.s, px, yy) } ctx.fillStyle = w.hot ? accent : fill; ctx.fillText(w.s, px, yy) }
        px += w.w + f.space
      }
    })
    ctx.globalAlpha = all
  }
  g.pill = (text, x, y, {size = 48, fill = T.accent, colour = T.onAccent, align = 'left', a = 1, max = 900} = {}) => {
    let w = g.width(text, size); if (w > max) { size *= max / w; w = max } const h = size * 1.55, full = w + size * 1.1, left = align === 'left' ? x : align === 'right' ? x - full : x - full / 2
    g.fade(a, () => { g.box(left, y, full, h, h / 2, fill); g.text(text, left + full / 2, y + h * .5 + size * .33, {size, align: 'center', fill: colour, least: 30}) })
    return {x: left, w: full, h}
  }
  // A stamp that lands with a little weight.
  g.stamp = (text, x, y, since, {size = 84, tone = T.bad, turn = -.05, max = 700} = {}) => {
    if (since < 0) return
    const w0 = g.width(text, size, 'head'); if (w0 > max) size *= max / w0
    const k = part(since, 0, .16), w = g.width(text, size, 'head') + size * .9, h = size * 1.5
    ctx.save(); ctx.globalAlpha *= part(since, 0, .07); ctx.translate(x, y); ctx.rotate(turn); const s = lerp(1.7, 1, out(k)); ctx.scale(s, s)
    g.box(-w / 2, -h / 2, w, h, size * .26, T.mode === 'light' ? T.card : alpha(T.ink, .88), tone, size * .1); g.text(text, 0, size * .345, {size, role: 'head', align: 'center', fill: tone}); ctx.restore()
  }

  // -- pictures
  // img into box b. at: the point of interest (0 to 1), zoom: 1 shows as much as fits, fit "top" starts a long page at its top.
  g.put = (img, b, {at = [.5, .5], zoom = 1, r = 0} = {}) => {
    const k = Math.max(b.w / img.width, b.h / img.height) * zoom, w = b.w / k, h = b.h / k
    if (r) { ctx.save(); ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, r); ctx.clip() }
    ctx.drawImage(img, clamp(at[0] * img.width - w / 2, 0, img.width - w), clamp(at[1] * img.height - h / 2, 0, img.height - h), w, h, b.x, b.y, b.w, b.h)
    if (r) ctx.restore()
  }
  // A ring round the thing that is meant, and the rest a little darker. It lies on the picture, so it goes where the camera goes.
  // spot: [x, y, radius], each from 0 to 1 of the picture. Returns where it is on the screen.
  g.spot = (img, b, {at = [.5, .5], zoom = 1} = {}, spot, k, r = 0) => {
    const z = Math.max(b.w / img.width, b.h / img.height) * zoom, w = b.w / z, h = b.h / z, x = b.x + (spot[0] * img.width - clamp(at[0] * img.width - w / 2, 0, img.width - w)) * z, y = b.y + (spot[1] * img.height - clamp(at[1] * img.height - h / 2, 0, img.height - h)) * z, rad = Math.max(48, (spot[2] ?? .07) * img.width * z)
    if (k <= 0) return null
    ctx.save(); ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, r); ctx.clip(); ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.arc(x, y, rad, 0, 7, true); ctx.fillStyle = alpha(T.ink, .45 * clamp(k * 2)); ctx.fill('evenodd'); ctx.restore()
    ctx.save(); ctx.lineCap = 'round'; for (const [colour, width] of [[T.ink, 20], [T.glow, 11]]) { ctx.beginPath(); ctx.arc(x, y, rad, -2.4, -2.4 + Math.PI * 2 * out(k)); ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke() } ctx.restore()
    return {x, y, r: rad, k}
  }
  // The picture of a reference at second t of its scene. Clips run; stills stay.
  g.shot = (ref, t = 0) => frame(ref.id, (ref.from ?? 0) + Math.min(Math.max(0, t) * (ref.rate ?? 1), (ref.stop ?? 1e9) - (ref.from ?? 0)))
  // Where the camera looks. A still never stands quite still. With "zoom" it shows all of it first and then goes to the detail.
  g.camera = (ref, t, d) => {
    const m = media[ref.id], still = m.kind !== 'video', at = ref.focus ?? [.5, .5]
    if (ref.pan) { const [a, b] = ref.pan, k = inOut(part(t, 0, d)); return {at: [lerp(a[0], b[0], k), lerp(a[1], b[1], k)], zoom: lerp(a[2] ?? 1, b[2] ?? 1, k)} }
    if ((ref.zoom ?? 1) > 1.25) { const k = inOut(part(t, Math.min(1.1, d * .3), Math.min(2.2, d * .55))); return {at: [lerp(.5, at[0], k), lerp(.5, at[1], k)], zoom: lerp(1, ref.zoom, k) * (1 + .02 * part(t, 0, d))} }
    return {at, zoom: (ref.zoom ?? 1) * (still ? 1 + .055 * part(t, 0, d) : 1)}
  }
  // How a picture wants to be shown: over the whole frame, as a card with the words under it, or as a phone beside them.
  const desks = [1024, 1200, 1240, 1280, 1366, 1400, 1440, 1536, 1600, 1680, 1728, 1920, 2048, 2560, 2880, 3024, 3456, 3840]
  g.shape = ref => {
    const m = media[ref.id] ?? {w: 16, h: 9}, a = m.w / m.h, crop = T.frame ?? 'full'
    if (ref.frame) return ref.frame
    if (a < .8) return m.h / m.w > 1.6 && m.h / m.w <= 2.6 && !desks.includes(m.w) ? 'phone' : 'card'
    // Only what was made for a screen of this shape fills the frame. Anything else is most likely a page with text on it.
    if (a < 1.7 || a > 1.86 || (m.w < 900 && m.kind !== 'video')) return m.kind === 'video' && a > 1.55 && a < 2 ? 'full' : 'card'
    return crop
  }
  // A soft, dark or light version of a picture for scenes that draw something on top.
  g.backdrop = async (ref, t, {dim = T.mode === 'light' ? .84 : .72} = {}) => {
    g.fill(T.bg)
    if (ref) {
      const key = ref.id + (ref.from ?? ''); let c = soft.get(key)
      if (!c) { const m = media[ref.id], img = await g.shot(m.kind === 'video' && ref.from === undefined ? {...ref, from: m.sec * .4} : ref); c = new OffscreenCanvas(480, 270); const x = c.getContext('2d'); x.filter = 'blur(12px)'; const k = Math.max(510 / img.width, 300 / img.height); x.drawImage(img, 240 - img.width * k / 2, 135 - img.height * k / 2, img.width * k, img.height * k); soft.set(key, c) }
      const z = 1.08 + .03 * Math.sin(t * .35); ctx.drawImage(c, W / 2 - W * z / 2, H / 2 - H * z / 2, W * z, H * z); g.fill(T.bg, dim)
    }
    const v = ctx.createRadialGradient(W * .22, H * .1, 100, W * .4, H * .4, 1500); v.addColorStop(0, alpha(T.accent, T.mode === 'light' ? .1 : .13)); v.addColorStop(1, alpha(T.accent, 0)); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H)
  }
  g.shadow = (b, r, a = .4) => { ctx.save(); ctx.shadowColor = `rgba(0,0,0,${a})`; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18; g.box(b.x, b.y, b.w, b.h, r, T.card); ctx.restore() }
  g.card = (img, b, cam, {r = 26, line = alpha(T.fg, .22)} = {}) => { g.shadow(b, r); g.put(img, b, {...cam, r}); g.box(b.x, b.y, b.w, b.h, r, null, line, 3) }
  g.phone = (img, b, cam) => { const e = b.w * .035, r = b.w * .13; g.shadow({x: b.x - e, y: b.y - e, w: b.w + 2 * e, h: b.h + 2 * e}, r + e); g.box(b.x - e, b.y - e, b.w + 2 * e, b.h + 2 * e, r + e, '#0b0b0f', 'rgba(255,255,255,.35)', 3); g.put(img, b, {...cam, r}) }

  // What the owner wrote, as a message with their name and the time. Returns its height.
  g.bubble = (q, x, y, width, since, {leave = 0, size = 78, lines = 3} = {}) => {
    const f = g.fit(q.text, {size, least: 54, width: width - 96, lines, role: 'text', lead: 1.14}), w = Math.max(f.width + 96, 420), h = f.height + 84, k = back(part(since, 0, .34))
    if (since > 0 && leave < 1) {
      ctx.save(); ctx.globalAlpha *= 1 - leave; ctx.translate(0, -50 * leave)
      g.pop(x + 90, y + h, k, () => {
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 40); ctx.moveTo(x + 74, y + h - 2); ctx.lineTo(x + 52, y + h + 50); ctx.lineTo(x + 146, y + h - 2); ctx.closePath(); ctx.fillStyle = T.paper; ctx.fill(); ctx.restore()
        const tag = [q.who, q.when].filter(Boolean).join(', '); if (tag) g.pill(tag, x + 34, y - 40, {size: 42, fill: T.hot, colour: T.onHot, max: w - 90})
      })
      if (k > .4) g.words(f, x + 48, y + 50, {since: since - .1, align: 'left', fill: T.ink, accent: T.bubbleAccent ?? T.hot, edge: false, a: 1 - leave})
      ctx.restore()
    }
    return h
  }
  return g
}
