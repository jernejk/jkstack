// Mixes the film's sound: one piece of music, uncut, with the effects the scenes ask for and the sound of the clips that should be heard.
// Nobody has to hear it to set a level: every effect is weighed against the music that plays under it, band by band, and the whole is
// measured and brought to -14 LUFS, the level that video platforms play at.
import {existsSync, mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {AAC, ASSETS, ff, hold, load, Stop, whole} from './tools.mjs'
import {ref} from './plan.mjs'

const SR = 48000, N = 8192, dB = x => 10 * Math.log10(x + 1e-20), amp = d => 10 ** (d / 20)
const sum = v => v.reduce((a, b) => a + b, 0), middle = v => [...v].sort((a, b) => a - b)[v.length >> 1]
export const decode = (file, more = []) => { const b = ff(['-v', 'error', '-i', file, ...more, '-vn', '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], {raw: true}); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~7))) }
const mono = (d, from = 0, frames = d.length / 2 - from) => { const m = new Float32Array(frames); for (let i = 0; i < frames; i++) { const k = 2 * (from + i); m[i] = k >= 0 && k < d.length ? (d[k] + d[k + 1]) / 2 : 0 } return m }

export function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] } }
  for (let len = 2; len <= n; len <<= 1) { const half = len / 2, cos = [], sin = []; for (let k = 0; k < half; k++) { cos.push(Math.cos(-2 * Math.PI * k / len)); sin.push(Math.sin(-2 * Math.PI * k / len)) }
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) { const a = i + k, b = a + half, x = re[b] * cos[k] - im[b] * sin[k], y = re[b] * sin[k] + im[b] * cos[k]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y } }
}
// Loudness per octave of a short stretch.
function bands(m, at) {
  const re = new Float64Array(N), im = new Float64Array(N), out = new Float64Array(10); for (let i = 0; i < N; i++) re[i] = (m[at + i] ?? 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / N))
  fft(re, im); for (let k = 1; k < N / 2; k++) { const o = Math.floor(Math.log2(k * SR / N / 44)); if (o >= 0 && o < 10) out[o] += re[k] ** 2 + im[k] ** 2 } return out
}
export const measure = file => { const t = ff(['-nostats', '-i', file, '-af', 'ebur128=peak=true:framelog=quiet', '-vn', '-f', 'null', '-']), g = r => Number(t.match(r)?.[1]); return {lufs: g(/I:\s+(-?[\d.]+) LUFS/), range: g(/LRA:\s+(-?[\d.]+)/), peak: g(/Peak:\s+(-?[\d.]+)/)} }

// film.music: a bundled bed ("drive"), {"file": "song.mp3", "grid": [[beat, second], ...]}, or false.
export function music(film, folder) {
  if (film.music === false) return null
  const beds = load(join(ASSETS, 'music/music.json')), want = film.music ?? Object.keys(beds)[0]
  if (typeof want === 'string' && beds[want]) return {...beds[want], file: join(ASSETS, 'music', beds[want].file), name: want}
  const m = typeof want === 'string' ? {file: want} : want, file = join(folder, m.file); if (!existsSync(file)) throw new Stop(`music: no file ${m.file} in the film folder. Bundled: ${Object.keys(beds).join(', ')}.`)
  return {...m, file, name: m.file}
}

// The sounds that a scene lets you hear: which file, from which second of the scene on, until when, and how much of the clip the picture has
// played by then. A clip sounds as it is seen: at its own speed, and only while it moves.
const listed = v => v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]
export function heardIn(s) {
  const m = s.marks, until = (marks, i) => marks[i + 1] ?? s.d, one = (v, from, to, past = 0) => ({one: ref(v), from, to, past})
  if (s.type === 'listen') return [s.before, s.after ?? s.media].filter(Boolean).map((v, i) => one(v, m.parts[i] + .05, until(m.parts, i) - .1))
  if (s.hear !== true) return s.hear ? [one(s.hear, m[s.hearAt ?? {show: 'cuts', wipe: 'turn', pair: 'turn'}[s.type]]?.[0] ?? 0, s.d)] : []
  if (s.type === 'show') return listed(s.media).map((v, i) => one(v, m.cuts[i], until(m.cuts, i)))
  if (s.type === 'grow') return s.frames.map((f, i) => one(f.media, m.steps[i], until(m.steps, i)))
  // The two clips of a wipe run since their pair began, also while the new one is still covered. So does the right one of a pair.
  if (s.type === 'wipe') return (s.pairs ?? [s]).flatMap((q, i) => [one(q.before, m.pairs[i], m.turn[i]), one(q.after, m.turn[i], until(m.pairs, i), m.turn[i] - m.pairs[i])])
  if (s.type === 'pair') return [one(s.right ?? s.after, m.turn[0], s.d, m.turn[0])]
  return ['open', 'end'].includes(s.type) ? listed(s.media).slice(0, 1).map(v => one(v, 0, s.d)) : []
}
const tempo = rate => { let t = ''; for (; rate > 0 && rate < .5; rate /= .5) t += ',atempo=0.5'; return rate === 1 ? t : `${t},atempo=${rate}` }

export function mix({film, plan, cues, song, folder, out, log = () => {}}) {
  const total = Math.round(plan.seconds * SR), bed = song ? decode(song.file) : new Float32Array(total * 2), made = new Float32Array(total * 2), plain = mono(bed), kinds = load(join(ASSETS, 'sounds/sounds.json')), effects = {}
  if (song && bed.length / 2 < total - SR) log(`the music ends ${((total - bed.length / 2) / SR).toFixed(1)} s before the film does`)
  // Clips and recordings that should be heard push the music down while they play.
  const duck = new Float32Array(total).fill(1), heard = []
  for (const s of plan.scenes) {
    const mute = [], before = heard.length
    for (const {one, from, to, past} of heardIn(s)) {
      const m = film.media[one.id]; if (!m) throw new Stop(`scene ${s.n}: no media "${one.id}" to hear`)
      if (m.kind === 'image' || m.kind === 'video' && !m.sound) { mute.push([one.id, m.kind]); continue }
      const rate = one.rate ?? 1, start = (one.from ?? 0) + past * rate, long = Math.min(to - from, (Math.min(one.stop ?? 1e9, m.sec ?? 1e9) - start) / rate); if (long > 0) heard.push({s, file: join(folder, m.file), from: s.t0 + from, start, long, rate})
    }
    // A picture between clips is no news. A clip without sound is, and so is a scene that was to be heard and has nothing.
    const none = heard.length === before; for (const [id, kind] of mute) if (none || kind === 'video') log(`scene ${s.n}: ${id} ${kind === 'video' ? 'has no sound' : 'is a picture, so there is nothing to hear'}`)
    if (none && !mute.length && (s.hear || s.type === 'listen')) log(`scene ${s.n}: there is nothing to hear. "hear": true takes the clips of open, show, wipe, pair, grow and end; in any other scene name the file`)
  }
  for (const h of heard) {
    const d = decode(h.file, ['-af', `atrim=start=${h.start}:duration=${h.long * h.rate},asetpts=PTS-STARTPTS${tempo(h.rate)}`]), level = Math.sqrt(sum(d.map(v => v * v)) / Math.max(1, d.length)) + 1e-9, gain = Math.min(12, amp(-17) / level * 1.0), at = Math.round(h.from * SR), soft = .12 * SR, frames = Math.min(d.length / 2, total - at)
    for (let i = 0; i < frames; i++) { const k = Math.min(1, i / soft, (frames - i) / (2 * soft)); made[2 * (at + i)] += d[2 * i] * gain * k; made[2 * (at + i) + 1] += d[2 * i + 1] * gain * k }
    for (let i = Math.max(0, at - .3 * SR); i < Math.min(total, at + frames + .5 * SR); i++) { const k = Math.min(1, (i - at + .3 * SR) / (.3 * SR), (at + frames + .5 * SR - i) / (.5 * SR)); duck[i] = Math.min(duck[i], 1 - k * (1 - amp(h.s.duck ?? -15))) }
  }
  for (let i = 0; i < total; i++) for (const c of [0, 1]) made[2 * i + c] += (bed[2 * i + c] ?? 0) * duck[i]

  // Where each effect starts and where it is loudest: a swell lands with its peak on the cut, a click with its start.
  const effect = name => effects[name] ??= (() => {
    const mine = film.sounds?.[name], e = mine ? {...(typeof mine === 'string' ? {} : mine), file: join(folder, mine.file ?? mine)} : kinds[name] && {...kinds[name], file: join(ASSETS, 'sounds', kinds[name].file)}; if (!e || !existsSync(e.file)) throw new Stop(`no sound "${name}". Bundled: ${Object.keys(kinds).join(', ')}.`)
    const data = decode(e.file), m = mono(data), w = 240, rms = []; for (let i = 0; i + w <= m.length; i += w) { let q = 0; for (let k = 0; k < w; k++) q += m[i + k] ** 2; rms.push(Math.sqrt(q / w)) }
    const top = Math.max(...rms), peak = rms.indexOf(top) * w, first = rms.findIndex(v => v > top * .25) * w
    return {data, trim: e.trim ?? 0, anchor: (e.on ?? (peak - first > .1 * SR ? 'peak' : 'start')) === 'peak' ? peak : first}
  })()
  const usual = song ? middle(Array.from({length: 40}, (_, i) => sum(bands(plain, Math.floor(i / 40 * Math.max(1, plain.length - N)))))) : 1e4
  for (const c of cues) {
    const e = effect(c.play), rate = c.rate ?? 1, each = Array.from({length: c.count ?? 1}, (_, n) => {
      const hit = Math.round((c.at + n * (c.every ?? 0)) * SR), from = hit - Math.round(e.anchor / rate); let frames = Math.floor((e.data.length / 2 - 2) / rate); if (c.keep) frames = Math.min(frames, Math.round(e.anchor / rate + c.keep * SR))
      const d = new Float32Array(frames * 2), tail = Math.min(frames, (c.keep ? .35 : .06) * SR); for (let i = 0; i < frames; i++) { const p = i * rate, k = Math.floor(p), f = p - k, end = Math.min(1, (frames - i) / tail); for (const j of [0, 1]) d[2 * i + j] = (e.data[2 * k + j] * (1 - f) + e.data[2 * k + 2 + j] * f) * end }
      const lead = Math.round(.02 * SR), fx = bands(mono(d, Math.max(0, hit - from - lead), N), 0), below = [0, 1, 2, 3].map(k => bands(plain, hit - lead + k * N)).reduce((a, b) => a.map((v, i) => v + b[i] / 4), new Float64Array(10)).map(v => Math.max(v, usual * .003)), all = sum(fx)
      return {from, frames, d, over: fx.reduce((a, v, i) => a + v / all * (dB(v) - dB(below[i])), 0), whole: dB(all) - dB(sum(below))}
    })
    // Four decibels above the music in the effect's own octaves, never louder than the music as a whole, and no click may hit the limiter.
    // "trim" is what a listener took off again: noise-like swooshes and rattles draw more attention than their level says.
    const top = Math.max(1e-6, ...each.map(x => x.d.reduce((a, v) => Math.max(a, Math.abs(v)), 0))), gain = amp(Math.min((c.over ?? 4) + e.trim - middle(each.map(x => x.over)), -1 - middle(each.map(x => x.whole)), -4 - 20 * Math.log10(top)))
    for (const {from, frames, d} of each) for (let i = 0; i < frames; i++) { const k = 2 * (from + i); if (k >= 0 && k < made.length) { made[k] += d[2 * i] * gain; made[k + 1] += d[2 * i + 1] * gain } }
  }
  const soft = Math.round(Math.min(2.6, plan.seconds / 4) * SR); for (let i = 0; i < soft; i++) { const k = Math.sin(i / soft * Math.PI / 2); made[2 * (total - 1 - i)] *= k; made[2 * (total - 1 - i) + 1] *= k }

  const raw = Buffer.from(made.buffer), loud = Math.sqrt(sum(made.map(v => v * v)) / made.length); if (loud < 1e-6) { log('the film has no sound'); return null }
  // Encoding makes peaks a little higher, more so in dense music. So the peak is measured in the encoded sound, the one that people hear.
  let lift = -14 - 20 * Math.log10(loud) - .7, top = -2, got; const trial = mkdtempSync(join(tmpdir(), 'run-film-sound-')), heardAs = join(trial, 'heard.m4a'), clear = () => rmSync(trial, {recursive: true, force: true}), free = hold(clear)
  try { whole(out, next => { for (let n = 0; n < 9; n++) {
    ff(['-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-i', 'pipe:0', '-af', `volume=${lift.toFixed(3)}dB,aresample=192000,alimiter=limit=${amp(top).toFixed(5)}:attack=1.5:release=80:level=disabled,aresample=48000`, '-map_metadata', '-1', '-c:a', 'pcm_s24le', next], {input: raw, raw: true})
    ff(['-v', 'error', '-y', '-i', next, ...AAC, heardAs]); got = measure(heardAs); const off = -14 - got.lufs, over = got.peak + 1.1; if (Math.abs(off) < .2 && over <= 0) break
    lift += off; if (over > 0) top -= over + .1
  } }) } finally { free(); clear() }
  return {file: out, effects: cues.length, ...got}
}

// Finds the beats of a song: how much louder each moment is than the one before, the tempo that explains it best, and then the path of
// beats that hits the most of it. Returns [[beat, second], ...], one pair for every four bars.
export function beats(file) {
  const m = mono(decode(file)), hop = 512, size = 2048, frames = Math.floor((m.length - size) / hop), rate = SR / hop, flux = new Float64Array(frames), low = new Float64Array(frames); let was
  for (let f = 0; f < frames; f++) { const re = new Float64Array(size), im = new Float64Array(size); for (let i = 0; i < size; i++) re[i] = m[f * hop + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / size)); fft(re, im); const mag = new Float64Array(400); for (let k = 1; k < 400; k++) mag[k] = Math.log1p(60 * Math.hypot(re[k], im[k])); if (was) for (let k = 1; k < 400; k++) { const v = Math.max(0, mag[k] - was[k]); flux[f] += v; if (k < 9) low[f] += v } was = mag }
  const flat = v => { const r = v.map((x, i) => { let a = 0, n = 0; for (let j = Math.max(0, i - 40); j < Math.min(v.length, i + 41); j++) { a += v[j]; n++ } return Math.max(0, x - a / n) }), s = Math.sqrt(sum(r.map(x => x * x)) / r.length) || 1; return r.map(x => x / s) }, on = flat(flux), bass = flat(low)
  let best = [0, 0]; for (let bpm = 70; bpm <= 170; bpm += .25) { const lag = 60 / bpm * rate; let q = 0; for (const [k, w] of [[1, 1], [2, .6], [4, .5]]) { const l = lag * k, i0 = Math.floor(l), f = l - i0; let c = 0; for (let i = 0; i + i0 + 1 < frames; i++) c += on[i] * (on[i + i0] * (1 - f) + on[i + i0 + 1] * f); q += w * c / (frames - i0) } q *= Math.exp(-.5 * (Math.log2(bpm / 115) / .7) ** 2); if (q > best[1]) best = [bpm, q] }
  const period = 60 / best[0] * rate, score = new Float64Array(frames), from = new Int32Array(frames).fill(-1)
  for (let i = 0; i < frames; i++) { let top = 0; for (let j = Math.max(0, Math.round(i - 1.6 * period)); j <= i - .6 * period; j++) { const v = score[j] - 90 * Math.log((i - j) / period) ** 2; if (v > top) { top = v; from[i] = j } } score[i] = on[i] + top }
  let i = frames - 1; for (let j = Math.max(0, Math.round(frames - period)); j < frames; j++) if (score[j] > score[i]) i = j
  const path = []; for (; i >= 0; i = from[i]) path.unshift(i); const at = path.map(f => (f * hop + size / 2) / SR)
  // The bar starts on the beat with the most bass.
  const heavy = [0, 1, 2, 3].map(o => sum(path.filter((_, j) => j % 4 === o).map(f => Math.max(bass[f - 1] ?? 0, bass[f], bass[f + 1] ?? 0)))), o = heavy.indexOf(Math.max(...heavy)), bars = at.slice(o), grid = []
  // Sixteen beats at a time, so that a beat found a little early does not shake the cuts.
  for (let b = 0; b < bars.length; b += 16) { const part = bars.slice(b, b + 17), n = part.length; if (n < 9) break; const mx = (n - 1) / 2, my = sum(part) / n, k = sum(part.map((v, j) => (j - mx) * (v - my))) / sum(part.map((_, j) => (j - mx) ** 2)); if (!grid.length) grid.push([0, my - mx * k]); grid.push([b + 16, my + (16 - mx) * k]) }
  // The path finds its feet after a bar or two; the beats before it are as even as the ones after.
  if (grid.length > 1) { const p = (grid[1][1] - grid[0][1]) / (grid[1][0] - grid[0][0]); let n = 0; while (grid[0][1] - (n + 4) * p > -.04) n += 4; if (n) { const s0 = grid[0][1] - n * p; for (const g of grid) g[0] += n; grid.unshift([0, s0]) } }
  return {bpm: best[0], grid: grid.map(([b, s]) => [b, Math.round(Math.max(0, s) * 1000) / 1000]), seconds: m.length / SR}
}
