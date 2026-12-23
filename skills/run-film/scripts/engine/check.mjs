// What a viewer, a phone or a platform would stumble over. Before the render: the words, the facts and what must stay private.
// After it: the file itself. Every line starts with "ok" or "LOOK"; a LOOK is a question to answer, not always a fault.
import {closeSync, openSync, readFileSync, readSync, statSync, existsSync} from 'node:fs'
import {join} from 'node:path'
import {ff, probe} from './tools.mjs'
import {DRAWN, mediaOf, words} from './plan.mjs'

const list = v => v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]
// Everything a viewer can read, with the second it appears and how long it stands.
function texts(plan) {
  const out = []
  for (const s of plan.scenes) {
    const m = s.marks, put = (text, from, to, what) => text && out.push({s, text: String(text), sec: Math.max(.1, to - from), what})
    if (s.asked) put(s.asked.text, .1, s.say.length && !DRAWN.has(s.type) ? m.say[0] : s.d, 'message')
    s.say.forEach((t, i) => put(t, m.say[i], DRAWN.has(s.type) ? s.d : m.say[i + 1] ?? s.d, 'say')); put(s.title, 0, s.d, 'title'); put(s.fix, m.fix?.[0], s.d, 'fix'); put(s.why, m.pick?.[0], s.d, 'why'); put(s.url, .5, s.d, 'url'); put(s.file, 0, s.d, 'file'); put(s.tag, 0, s.d, 'tag')
    s.suspects?.forEach((q, i) => put(q.text, m.steps[i], s.d, 'suspect')); s.options?.forEach((o, i) => { put(o.label ?? [o.title, o.line].filter(Boolean).join(': '), m.steps[i], s.d, 'option') })
    s.items?.forEach((q, i) => put(q.text ?? q.label ?? q, m.steps?.[i] ?? 0, s.d, 'item')); s.nodes?.forEach((q, i) => put(q.label, m.steps[i], s.d, 'part')); s.lanes?.forEach(q => put(q.name, m.lanes?.[0] ?? 0, s.d, 'lane')); s.next?.forEach(q => put(q, m.next[0], s.d, 'next')); s.points?.forEach(q => put(q.label, 1, s.d, 'point')); s.labels?.forEach(q => put(q, 0, s.d, 'label')); s.frames?.forEach(q => put(q.label, 0, s.d, 'label'))
    for (const k of ['before', 'after']) if (s.type === 'code') put(s[k], 0, s.d, 'code')
  }
  return out
}
const SECRET = [[/[\w.+-]+@[\w-]+\.[\w.]+/, 'an e-mail address'], [/(?:\/Users\/|\/home\/|C:\\Users\\)\w+/, 'a path on somebody\'s machine'], [/\b(?:sk|pk|ghp|gho|xox[abp]|AKIA|AIza)[-_]?[A-Za-z0-9]{12,}/, 'something that looks like a key'], [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, 'an internal id'], [/\b[\w-]+\.ts\.net\b|\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}\b|\blocalhost\b|\b127\.0\.0\.1\b/, 'an address inside a private network'], [/(?:\+\d{2}|\b0)[\d ]{8,13}\b/, 'a phone number']]
const digits = t => [...String(t).matchAll(/(?<![\w])\d[\d,]*(?:\.\d+)?/g)].map(m => m[0].replace(/,(?=\d{3})/g, '').replace(/\.0+$/, '')).filter(v => v !== '')

export function words_(film, plan, r, {deny = []} = {}) {
  const look = [], ok = [], all = texts(plan), rec = r ? JSON.stringify([r.front, r.pulse, r.events.events?.map(e => [e.title, e.summary, e.why, e.detail]), r.events.chapters]) : ''
  // Reading: three words a second is easy, more than four nobody manages.
  for (const {s, text, sec, what} of all) if (['say', 'message', 'why', 'fix'].includes(what)) { const n = words(text); if (n / Math.max(.5, sec - .3) > 4) look.push(`scene ${s.n}: ${n} words in ${sec.toFixed(1)} s, too fast to read: "${text}"`); if (n > 15) look.push(`scene ${s.n}: ${n} words are too many for one caption: "${text}"`); if (/…\s*$/.test(text) && what !== 'message') look.push(`scene ${s.n}: ends in the middle of a sentence: "${text}"`) }
  if (plan.seconds > 95) look.push(`${plan.seconds.toFixed(0)} s is long. A minute is watched to the end; take the weakest scene out ("off": true).`); else ok.push(`${plan.scenes.length} scenes, ${plan.seconds.toFixed(1)} s`)
  const kinds = plan.scenes.map(s => s.type); kinds.forEach((k, i) => { if (i > 1 && k === kinds[i - 1] && k === kinds[i - 2] && DRAWN.has(k)) look.push(`scenes ${i - 1} to ${i + 1} are all "${k}": the eye gets tired`) })
  const shown = plan.scenes.flatMap(s => mediaOf(s).map(m => m.id)), often = [...new Set(shown)].filter(id => shown.filter(x => x === id).length > 3); if (often.length) look.push(`seen more than three times: ${often.join(', ')}. The vault may have other pictures.`)
  // Facts: a number on the screen has to come from the record.
  if (r) { const known = new Set(digits(rec)), odd = []; for (const {s, text, what} of all) if (!['code', 'file', 'url', 'label'].includes(what)) for (const d of digits(text)) if (!known.has(d) && Number(d) > 2) odd.push(`scene ${s.n}: ${d} in "${text}"`); odd.length ? look.push(...odd.map(o => `not in the record, so prove it or drop it: ${o}`)) : ok.push('every number is in the record') }
  const soft = new Set()
  for (const s of plan.scenes) for (const m of mediaOf(s)) { const q = film.media[m.id]; if (q?.kind === 'image' && q.w < 1100 && (q.w / q.h) > 1.45 && q.w >= 900 && (m.frame ?? s.frame ?? film.look?.frame ?? 'full') === 'full') soft.add(m.id); const on = s.d - (s.marks.cuts?.[0] ?? 0); if (q?.kind === 'video' && !Array.isArray(s.media) && !s.options && (m.from ?? 0) + on * (m.rate ?? 1) > q.sec + .2 && !m.stop) look.push(`scene ${s.n}: ${m.id} ends ${((m.from ?? 0) + on * (m.rate ?? 1) - q.sec).toFixed(1)} s before the scene does; start it earlier or slow it down ("rate")`)
    // A clip that was told to stop stands still for the rest of its scene.
    const rest = q?.kind === 'video' && m.stop && !Array.isArray(s.media) && !s.options ? on - (m.stop - (m.from ?? 0)) / (m.rate ?? 1) : 0; if (rest > 1.5) look.push(`scene ${s.n}: ${m.id} stands still for the last ${rest.toFixed(1)} s, because its piece is ${(m.stop - (m.from ?? 0)).toFixed(1)} s long. Take a longer piece, or "rate": ${Math.max(.4, (m.stop - (m.from ?? 0)) / on).toFixed(2)}`) }
  // What the record knows and the film leaves out or turns round.
  if (r) {
    const plain = t => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), said = (r.pulse.you ?? []).map(y => plain(y.text)).join('\n'), busy = new Map((r.pulse.lanes ?? []).filter(l => l.state === 'running' && !l.lead).map(l => [l.id, l.short ?? l.name]))
    if (said) for (const s of plan.scenes) if (s.asked) for (const piece of s.asked.text.split(/\s*\[?(?:…|\.\.\.)\]?\s*/)) if (plain(piece) && !said.includes(plain(piece))) look.push(`scene ${s.n}: these are not ${s.asked.who ?? 'the owner'}'s exact words: "${piece.trim()}"`)
    // A picture from a helper that is still at work shows something the viewer may not have yet.
    if (film.asOf) for (const s of plan.scenes) if (!s.tag && !s.labels && s.type !== 'choices') { const open = [...new Set(mediaOf(s).filter(m => busy.has(r.media[m.id]?.lane)).map(m => `${m.id} is from "${busy.get(r.media[m.id].lane)}"`))]; if (open.length) look.push(`scene ${s.n}: ${open.join(', ')}, still at work. Say where the viewer finds it: "tag": "Being built", "In the beta" or "Public"`) }
    const left = (r.front.blocks ?? []).filter(b => b.type === 'open').flatMap(b => b.items ?? []).filter(i => i.kind !== 'next'), told = plan.scenes.some(s => s.type === 'list' && s.items.some(i => ['fail', 'risk', 'ask', 'unknown'].includes(i.kind)) || left.some(i => list(s.say).concat(s.fix ?? [], s.suspects?.map(q => q.text) ?? []).some(t => plain(i.text).includes(plain(t)) && plain(t).length > 12)))
    if (left.length && !told) look.push(`the record has ${left.length} open point${left.length > 1 ? 's' : ''} and the film names none. The first: "${words(left[0].text) > 24 ? left[0].text.split(/\s+/).slice(0, 24).join(' ') + ' …' : left[0].text}"`)
    const link = r.front.hero?.links?.[0]?.url; if (!film.asOf && link && !plan.scenes.some(s => s.url)) look.push(`the film does not say where to find the result: put "url" on the last scene (${link})`)
  }
  for (const s of plan.scenes) if (s.type === 'hunt' && s.suspects.length < 2) look.push(`scene ${s.n}: a hunt with one suspect is only a sentence. Draw how one thing led to the next with "flow", or say it in "words"`)
  if (soft.size) look.push(`less than 1100 pixels wide and yet fills the frame, so it looks soft: ${[...soft].join(', ')}. Use larger ones if the vault has them, or put "frame": "card" on the scene`)
  if (film.asOf) { const age = (Date.now() - Date.parse(film.asOf)) / 60000; age > 60 ? look.push(`the facts are ${(age / 60).toFixed(1)} hours old: "film.mjs refresh" brings the times up to date`) : ok.push(`the facts are ${age.toFixed(0)} minutes old`); if (!kinds.includes('road')) look.push('a film about a running job should say how long it may take: add a "road"') }
  // Privacy: what a file name, a title or a caption must not carry. Your own list goes in keeper/config.json, "deny", or --words FILE.
  const said = all.map(t => t.text).concat(film.title ?? '').join('\n'); for (const [re, what] of SECRET) { const m = said.match(re); if (m) look.push(`the film shows ${what}: "${m[0]}"`) }
  const hits = deny.filter(w => w && said.toLowerCase().includes(w.toLowerCase())).length; if (hits) look.push(`${hits} word${hits > 1 ? 's' : ''} of your private list ${hits > 1 ? 'are' : 'is'} in the film`); else ok.push('no e-mail address, private path or key' + (deny.length ? ', none of your private words' : ''))
  return {ok, look}
}
export function denied(r, file) {
  const d = r?.config?.deny ?? {}, more = [file, d.wordsFile && join(r.run, d.wordsFile)].filter(f => f && existsSync(f)).flatMap(f => readFileSync(f, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')))
  return [...list(d.phrases), ...more]
}
export function file_(file, plan, {silent} = {}) {
  const look = [], ok = [], say = (good, t) => (good ? ok : look).push(t), p = JSON.parse(ff(['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], {bin: process.env.FFPROBE || 'ffprobe'})), v = p.streams.find(s => s.codec_type === 'video'), a = p.streams.find(s => s.codec_type === 'audio'), long = Number(p.format.duration)
  say(v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' && v.color_space === 'bt709', `${v.width} x ${v.height}, ${v.codec_name}, ${v.avg_frame_rate.split('/')[0]} fps, ${(statSync(file).size / 1e6).toFixed(1)} MB`); say(Math.abs(long - plan.seconds) < .15, `${long.toFixed(1)} s, planned ${plan.seconds.toFixed(1)} s`)
  const atoms = [], fd = openSync(file, 'r'); for (let at = 0, b = Buffer.alloc(16); at < statSync(file).size;) { readSync(fd, b, 0, 16, at); const n = b.readUInt32BE(0); atoms.push(b.toString('latin1', 4, 8)); at += n === 1 ? Number(b.readBigUInt64BE(8)) : n || 1e15 } closeSync(fd); say(atoms.indexOf('moov') < atoms.indexOf('mdat'), 'starts to play before it is loaded')
  if (a) { const e = ff(['-nostats', '-i', file, '-af', 'ebur128=peak=true:framelog=quiet,silencedetect=n=-55dB:d=0.6', '-vn', '-f', 'null', '-']), num = q => Number(e.match(q)?.[1]), lufs = num(/I:\s+(-?[\d.]+) LUFS/), peak = num(/Peak:\s+(-?[\d.]+)/); say(Math.abs(lufs + 14) <= .6, `sound at ${lufs} LUFS (platforms play at -14)`); say(peak < -1, `loudest peak ${peak} dBTP`); for (const q of e.matchAll(/silence_start: (-?[\d.]+)/g)) say(Number(q[1]) > long - 2.5, `silence from ${Number(q[1]).toFixed(1)} s`) } else say(!!silent, 'no sound')
  const see = ff(['-nostats', '-i', file, '-vf', 'scale=480:-2,blackdetect=d=0.12:pix_th=0.08,freezedetect=n=-58dB:d=2', '-an', '-f', 'null', '-']), scene = t => plan.scenes.find(s => t < s.t1)?.n
  const black = [...see.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].filter(m => Number(m[2]) < long - .7 && !plan.scenes.find(s => (Number(m[1]) + Number(m[2])) / 2 < s.t1)?.dark), ends = [...see.matchAll(/freeze_end: ([\d.]+)/g)].map(m => Number(m[1])), still = [...see.matchAll(/freeze_start: ([\d.]+)/g)].filter((m, i) => { const at = Number(m[1]), s = plan.scenes.find(q => at < q.t1); return (ends[i] ?? long) - at > (DRAWN.has(s?.type) || s?.type === 'words' ? 4 : 2) }); black.length ? black.forEach(m => say(false, `black from ${m[1]} to ${m[2]} s (scene ${scene(Number(m[1]))})`)) : say(true, 'no black stretch'); still.length ? still.forEach(m => say(false, `nothing moves from ${Number(m[1]).toFixed(1)} s on (scene ${scene(Number(m[1]))})`)) : say(true, 'nothing stands still')
  return {ok, look}
}
