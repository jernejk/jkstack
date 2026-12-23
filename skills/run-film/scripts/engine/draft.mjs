// Drafts a whole film from a run folder of the live-timeline skill, without a model: the page's blocks are already findings, its calls
// already say what the owner's words changed, and the recorder already has the time left. What comes out is film.json, for an agent to edit.
import {constants, copyFileSync, existsSync, lstatSync, mkdirSync, realpathSync, statSync} from 'node:fs'
import {basename, extname, isAbsolute, join, relative, resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {ff, load, probe, Stop, whole, within} from './tools.mjs'
import {mediaOf, plan, words} from './plan.mjs'
import {decode, music} from './sound.mjs'

const list = v => v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]
// An id becomes the name of a file, so it may hold nothing else. And a record leads to files of its own run, never out of it.
const ID = /^[a-z0-9][\w-]{0,63}$/i, proper = m => ID.test(m?.id ?? '')
export function record(run) {
  const live = join(run, 'live'); if (!existsSync(join(live, 'events.json'))) throw new Stop(`${run} is not a run folder of live-timeline (no live/events.json). Make one with its init.py, or write film.json by hand.`)
  const events = load(join(live, 'events.json')), front = load(join(live, 'front.json'), {}), pulse = load(join(live, 'pulse.json'), {}), shown = load(join(live, 'media.json'), {items: []}).items, kept = load(join(live, 'vault/manifest.json'), {items: []}).items, config = load(join(live, 'keeper/config.json'), {})
  const media = Object.fromEntries(shown.filter(proper).map(m => [m.id, {...m, path: within(run, m.src ?? '')}])); for (const m of kept.filter(proper)) { const path = within(join(live, 'vault'), m.file ?? ''); if (path) media[m.id] = {...media[m.id], ...m, caption: media[m.id]?.caption ?? m.caption, path} }
  for (const [id, text] of Object.entries(front.captions ?? {})) if (media[id]) media[id].caption = text
  return {run, live, events, front, pulse, media, config, owner: events.run?.owner ?? 'the owner', tz: events.run?.tz}
}
const offset = (tz, at) => { try { const v = new Intl.DateTimeFormat('en-US', {timeZone: tz, timeZoneName: 'longOffset'}).formatToParts(new Date(at)).find(p => p.type === 'timeZoneName').value.match(/([+-])(\d+):?(\d+)?/); return v ? (v[1] === '-' ? -1 : 1) * (Number(v[2]) * 60 + Number(v[3] ?? 0)) : 0 } catch { return -new Date(at).getTimezoneOffset() } }

// A caption is a dozen words at most. Take the first sentence, and of a long one the first clause that can stand alone.
export function brief(text, most = 12) {
  const clean = String(text ?? '').replace(/`/g, '').replace(/\s+/g, ' ').trim(); if (words(clean) <= most) return clean
  const first = clean.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? clean; if (words(first) <= Math.max(most, Math.min(most + 3, 15))) return first
  const lead = first.split(/:\s/)[0]; if (words(lead) >= 4 && words(lead) <= most) return lead + '.'
  const cut = first.split(/(?<=[,;:])\s|\s(?=(?:but|so|because|which|while|with)\s|and\s(?:it|its|they|their|you|your|he|she|the|a|an|this|that|now|then|nobody|nothing|every|no)\s)/); let out = '', torn = false; for (const c of cut) { if (words(out + ' ' + c) > most) { torn = /,$/.test(out) && /^\d/.test(c); break } out = (out + ' ' + c).trim() }
  if (torn) return out.replace(/,$/, '') + ' …'  // an enumeration, and its verb comes after it
  out = out.replace(/,\s\S+(?:\s\S+)?$/, ''); return words(out) >= 4 ? out.replace(/[,;:]$/, '') + '.' : clean.split(' ').slice(0, most).join(' ') + ' …'
}
// One thing per caption gets the colour: a number with its word, else how it ends.
export function lift(text) {
  if (/\*| …$/.test(text)) return text
  const long = text.match(/(?<![\w.-])\d+\s?h(?:ours?)?(?:\s\d+\s?min(?:utes)?)?(?=\W|$)/); if (long) return text.replace(long[0], `*${long[0]}*`)
  const m = text.match(/(?<![\w.:-])(\d(?:[\d,.]*\d)?(?:\s?%|\s(?:of\s\d+|times|x)|-[a-z]+)?)(?![\d:-])(\s[a-z][\w-]*)?/i); if (m) return text.replace(m[0], `*${m[0]}*`)
  const w = text.split(' '); if (w.length < 4) return `*${text.replace(/[.!?…]$/, '')}*${text.match(/[.!?…]$/)?.[0] ?? ''}`
  const last = w.slice(-2).join(' '), end = last.match(/[.!?…]+$/)?.[0] ?? ''; return [...w.slice(0, -2), `*${last.slice(0, last.length - end.length)}*${end}`].join(' ')
}
// A few words for a label: never cut so that it ends on "into the".
const HANG = /^(a|an|the|of|to|in|on|at|by|for|from|into|with|and|or|but|as|is|are|was|be|that|which|its|their|your|every|all|real|new|own|if|when|than|not|no)$/i
export function short(text, most = 6) {
  const all = String(text ?? '').replace(/`/g, '').split(/(?<=[^\s])\s*[(:;,.]\s|\s+(?:and|so that|because|which|while)\s/)[0].trim().split(/\s+/), w = all.slice(0, most), into = w.findLastIndex(v => /^(of|to|in|on|at|by|for|from|into|with|as)$/i.test(v))
  if (all.length > most && into > 2 && w.length - into < 4) w.length = into; while (w.length > 1 && HANG.test(w.at(-1))) w.pop(); return w.join(' ').replace(/[.,;:]$/, '')
}
const say = (t, n) => { const b = brief(t, n); return b ? [lift(b)] : [] }
const quote = t => { const c = String(t).replace(/\s+/g, ' ').trim(); if (words(c) <= 14) return c; const w = c.split(' '); return w.slice(0, 13).join(' ') + ' …' }

function fromBlock(b, r) {
  const has = id => !!r.media[id], pic = id => has(id) && r.media[id].kind !== 'audio', title = say(b.title, 11), note = b.note ? say(b.note, 14) : []
  const base = {from: b.id}
  if (b.type === 'compare' && has(b.before) && has(b.after)) return r.media[b.before].kind === 'audio' ? {...base, type: 'listen', before: b.before, after: b.after, labels: b.labels, say: title} : b.view === 'side' ? {...base, type: 'pair', left: b.before, right: b.after, labels: b.labels, say: title} : {...base, type: 'wipe', before: b.before, after: b.after, labels: b.labels, say: title}
  if (b.type === 'evolution') { const f = (b.frames ?? []).filter(x => pic(x.media)); return f.length > 1 && {...base, type: 'grow', frames: f.slice(0, 6).map(({media, label}) => ({media, label})), say: title} }
  if (b.type === 'moment' || b.type === 'gallery') { const m = list(b.media).filter(pic); return m.length && {...base, type: 'show', media: m.slice(0, 4), say: title} }
  if (b.type === 'numbers') { const items = (b.items ?? []).filter(i => i.to !== undefined).slice(0, 4).map(({label, from, to, unit, better}) => { const of = /\bof (\d+)\b/.exec(label)?.[1], whole = of && Number(of) <= 60 && Number.isInteger(from) && Number.isInteger(to); return {label: whole ? label.replace(/,?\s*of \d+\b/, '') : label, from, to, unit, better, ...(whole ? {of: Number(of)} : {})} }); const grid = items.find(i => i.of); return items.length && {...base, type: 'count', items: grid ? [grid] : items, say: title} }
  if (b.type === 'trend') return (b.points?.length ?? 0) > 1 && {...base, type: 'trend', points: b.points.map(({x, at, y, label}) => ({x: x ?? at?.slice(11, 16), y, label})), unit: b.unit || undefined, target: b.target, say: title}
  if (b.type === 'decision') return (b.options?.length ?? 0) > 1 && {...base, type: 'fork', options: b.options.slice(0, 4).map(({label, note: n, media, chosen}) => ({label, note: n && words(n) <= 9 ? n : undefined, media: pic(media) ? media : undefined, chosen})), say: title, why: b.why ? brief(b.why, 13) : undefined}
  if (b.type === 'hunt' && (b.suspects?.length ?? 0) < 2) { const told = [b.symptom, b.cause ?? b.suspects?.[0]?.text, b.fix].filter(Boolean).map(x => brief(x, 14)); return told.length > 1 && {...base, type: 'words', dark: true, say: told.map(lift)} }
  if (b.type === 'hunt') return b.suspects?.length && {...base, type: 'hunt', suspects: [...b.suspects].sort((x, y) => (x.verdict === 'cause') - (y.verdict === 'cause')).slice(-4).map(({text, verdict}) => ({text: brief(text, 9), verdict})), fix: b.fix ? brief(b.fix, 13) : undefined, say: title}
  if (b.type === 'diagram') return b.nodes?.length > 1 && b.nodes.length <= 10 && {...base, type: 'flow', nodes: b.nodes, edges: b.edges, say: title}
  if (b.type === 'code') return {...base, type: 'code', file: b.file && basename(b.file), before: b.before, after: b.after, say: title}
  if (b.type === 'steps') return b.steps?.length && {...base, type: 'list', items: b.steps.slice(0, 6).map(x => ({text: brief(x.title, 10), kind: x.state ?? 'done'})), say: title}
  if (b.type === 'table') { const rows = b.rows ?? [], key = Math.max(0, (rows[0] ?? []).findIndex((_, i) => new Set(rows.map(x => x[i])).size === rows.length)); return rows.length && {...base, type: 'list', items: rows.slice(0, 5).map(x => { const end = String(x.at(-1)).trim(), both = /^(✓|✗|yes|no|ok)\.?$/i.test(end) || key === x.length - 1 ? String(x[key]) : `${x[key]}: ${end}`; return {text: brief(both, 12), kind: /✗|^no\b|fail|broke/i.test(end) ? 'fail' : /being|running|open|waiting/i.test(end) ? 'doing' : 'done'} }), say: title} }
  if (b.type === 'open') return b.items?.length && {...base, type: 'list', items: b.items.slice(0, 4).map(i => ({text: brief(i.text, 12), kind: i.kind ?? 'unknown'})), say: title.length ? title : ['Not checked *yet*']}
  return false
}
const WORTH = {words: 9, hunt: 9, grow: 9, wipe: 8, count: 8, fork: 7, show: 6, listen: 6, pair: 6, trend: 6, flow: 5, code: 5, list: 4}

// The time left: from the page's outlook when somebody thought about it, else from the recorder's own range. An outlook whose last minute
// has passed was wrong. Then nothing it says about the time, the phase or the next steps counts any more.
export function outlook(r) {
  const o = r.front.outlook ?? {}, at = Date.parse(o.at ?? r.front.asOf ?? r.pulse.asOf), over = o.high !== undefined && Date.parse(r.pulse.asOf ?? o.at) >= at + o.high * 60000
  return over ? {over: Math.round((Date.parse(r.pulse.asOf) - at) / 60000), options: o.options} : {...o, at}
}
export function ahead(r) {
  if (r.pulse.run?.state === 'done' || r.events?.run?.done) return null  // what has ended, or stopped, has no time left
  const o = outlook(r), p = r.pulse.pace ?? {}, low = o.low ?? p.low, high = o.high ?? p.high; if (low === undefined || high === undefined) return null
  const now = r.pulse.asOf ? Date.parse(r.pulse.asOf) : o.at, late = o.low === undefined ? 0 : Math.max(0, (now - o.at) / 60000), open = (r.pulse.lanes ?? []).filter(l => l.state === 'running' && !l.lead)
  return {start: r.pulse.run?.start, now: new Date(now).toISOString(), low: Math.max(5, Math.round(low - late)), high: Math.max(15, Math.round(high - late)), hint: 'a loose guess', lanes: open.slice(0, 5).map(l => ({id: l.id, name: brief(l.short ?? l.name, 3).replace(/ …$/, ''), since: l.start, late: now - Date.parse(l.start) < 90 * 60000 || undefined}))}
}
export function draft(r, {kind, title} = {}) {
  const {front, pulse, events} = r, done = pulse.run?.state === 'done' || events.run?.done, so = (kind ?? (done ? 'recap' : 'so-far')) === 'so-far', at = pulse.asOf ?? new Date().toISOString(), zone = offset(r.tz, at), you = Object.fromEntries((pulse.you ?? []).map(y => [y.id, y.t])), notes = []
  const wide = id => { const m = r.media[id]; return m && m.kind !== 'audio' && (m.w ?? 0) / (m.h ?? 1) > 1.4 }, turns = id => r.media[id]?.kind === 'video' && /\bbefore\b/i.test(`${r.media[id].caption ?? ''} ${basename(r.media[id].path ?? '')}`), best = [...list(front.hero?.media).filter(wide), ...list(front.hero?.media).filter(id => r.media[id] && r.media[id].kind !== 'audio')], hero = best.find(id => !turns(id)) ?? best[0]
  const clip = id => { const m = r.media[id]; return m?.kind === 'video' && m.sec > 8 ? {id, from: Math.round(Math.min(m.sec * (turns(id) ? .6 : .25), m.sec - 6) * 10) / 10} : id }
  const film = {v: 1, kind: so ? 'so-far' : 'recap', title: title ?? front.hero?.name ?? String(events.run?.title ?? 'The run').split(/\s+/).slice(0, 5).join(' ').replace(/[\s,;:–-]+$/, ''), music: so ? 'drive' : 'warm', hero, zone, ...(so ? {asOf: at} : {run: {start: pulse.run?.start, end: pulse.run?.end ?? pulse.run?.last, asks: Object.values(you)}}), scenes: []}
  if (!front.hero) notes.push('The page has no Overview yet. Run "python3 live/tell.py --deep" first, or write live/front.json: this draft has little to work with.')
  // While helpers are at work, their pictures show what is not in the owner's hands yet.
  const busy = new Set(so ? (pulse.lanes ?? []).filter(l => l.state === 'running' && !l.lead).map(l => l.id) : []), shelf = s => { const m = mediaOf(s).filter(x => x.id !== s.before && x.id !== s.back); return !s.labels && m.length && ['open', 'show', 'wipe'].includes(s.type) && m.some(x => busy.has(r.media[x.id]?.lane)) ? {...s, ...(s.type === 'wipe' ? {labels: ['Before', 'Being built']} : {tag: 'Being built'})} : s }
  const add = q => { const s = q && shelf(q); if (s) film.scenes.push(Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)))) }
  add({type: 'open', media: hero && clip(hero), title: film.title, say: say(front.hero?.headline, 12)})

  // What the owner's own words changed, the strongest evidence first.
  const sizes = {}; for (const m of Object.values(r.media)) if (m.kind === 'image') sizes[`${m.w}x${m.h}`] = (sizes[`${m.w}x${m.h}`] ?? 0) + 1; const odd = id => r.media[id]?.kind === 'image' && Object.keys(r.media).length > 24 && sizes[`${r.media[id].w}x${r.media[id].h}`] === 1
  const rank = c => (odd(c.after) ? -1.5 : 0) + ({further: 4, new: 3, fixed: 3, kept: 2, waiting: 1}[c.pushed] ?? 0) + (r.media[c.before] && r.media[c.after] ? 4 : r.media[c.after] || r.media[c.proof] ? 2 : 0)
  const calls = (front.calls ?? []).filter(c => c.said && c.did && rank(c) > 2).sort((a, b) => rank(b) - rank(a)).slice(0, so ? 4 : 4).sort((a, b) => Date.parse(you[a.id.split('.')[0]] ?? 0) - Date.parse(you[b.id.split('.')[0]] ?? 0)), used = new Set()
  const asks = calls.map(c => { const when = you[c.id.split('.')[0]], asked = {text: quote(c.said), who: r.owner, ...(when ? {at: when} : {})}, both = r.media[c.before] && r.media[c.after], one = c.after ?? c.proof, seen = r.media[one] && [r.media[one].made, r.media[one].t].map(x => x ? Date.parse(x) : NaN).find(x => x > Date.parse(when) + 300000 && x <= Date.parse(pulse.run?.end ?? pulse.run?.last ?? at)); [c.before, c.after, c.proof].forEach(x => x && used.add(x))
    // When the words say "16 minutes later", the clock above them must arrive at that minute.
    const told = when && /(\d+)\s*(min\w*|h\w*)\s+later/i.exec(c.did), till = told ? Date.parse(when) + told[1] * (/^m/i.test(told[2]) ? 6e4 : 36e5) : seen
    return {from: c.id, ...(both ? {type: 'wipe', before: c.before, after: c.after} : r.media[one] && r.media[one].kind !== 'audio' ? {type: 'show', media: clip(one)} : {type: 'words'}), asked, say: say(c.did, 12), ...(when && !so ? {when, ...(till ? {until: new Date(till).toISOString()} : {})} : {})} })
  const blocks = (front.blocks ?? []).map((b, i) => ({b, i, s: fromBlock(b, r)})).filter(x => x.s && !(x.s.type === 'wipe' && used.has(x.s.after)) && !(x.s.type === 'show' && list(x.s.media).every(m => used.has(m.id ?? m) || list(x.s.media).length > 1 && used.has(list(x.s.media)[0])))), last = blocks.find(x => x.b.type === 'open'), seen = {}
  const picked = blocks.filter(x => x !== last).sort((a, b) => WORTH[b.s.type] - WORTH[a.s.type]).filter(x => (seen[x.s.type] = (seen[x.s.type] ?? 0) + 1) <= 2).slice(0, so ? 3 : 6).sort((a, b) => a.i - b.i)
  // A film that only quotes or only charts gets dull: the two kinds of scene take turns.
  const mixed = []; for (let i = 0; i < Math.max(asks.length, picked.length); i++) { if (asks[i]) mixed.push(asks[i]); if (picked[i]) mixed.push(picked[i].s) } mixed.forEach(add)
  if (last && !so) add(last.s)
  if (so) {
    const a = ahead(r), o = outlook(r); if (o.over) notes.push(`The outlook on the page has run out: it was written ${o.over} minutes before the newest facts and promised an earlier end. The road shows the recorder's own range. "python3 live/tell.py" writes a new outlook.`)
    // The worst thing that is open comes right before the road: it is what could still change the plan.
    if (last) { const heavy = i => ({fail: 0, risk: 0, ask: 0, unknown: 1}[i.kind] ?? 2), items = [...last.b.items].sort((x, y) => heavy(x) - heavy(y)).slice(0, 3).map(i => ({text: brief(i.text, 12), kind: i.kind ?? 'unknown'})); add({from: last.b.id, type: 'list', items, say: say(last.b.title ?? 'What is still open', 8)}) }
    if (a) add({type: 'road', ...a, next: (o.left ?? []).filter(l => ['next', 'maybe'].includes(l.state)).slice(0, 3).map(l => short(l.text)), say: [{finishing: '*Finishing up*.', building: '*Still building*, not finishing up.', starting: '*Just started*.', waiting: '*Waiting for you*.'}[o.phase ?? pulse.pace?.phase] ?? 'Work goes on, *at a steady pace*.', ...say(o.why, 13)]})
    if (o.options && !done) { const p = o.options, opt = []
      if (p.run) opt.push({title: 'Let it run', line: brief(p.run.get, 11), pick: o.advice === 'run' || undefined})
      if (p.box) opt.push({title: `Give it ${p.box.minutes >= 90 ? Math.round(p.box.minutes / 30) / 2 + ' hours' : p.box.minutes + ' minutes'}`, line: brief(p.box.get, 11), pick: o.advice === 'box' || undefined})
      if (p.wrap) opt.push({title: 'Wrap up now', line: brief(p.wrap.get, 11), pick: o.advice === 'wrap' || undefined})
      if (list(p.steer)[0]) opt.push({title: 'Steer it', line: brief(list(p.steer)[0].why, 11), pick: o.advice === 'steer' || undefined})
      const pics = list(front.hero?.media).filter(wide); if (pics.length >= opt.length) opt.forEach((x, i) => { x.media = pics[i] })
      if (opt.length > 1) add({type: 'choices', options: opt.map(x => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined))), say: ['Your call.']}) }
  } else { const url = front.hero?.links?.[0]?.url; add({type: 'end', media: hero && clip(hero), title: film.title, say: front.hero?.links?.[0]?.label ? [front.hero.links[0].label] : [], url: url?.replace(/^https?:\/\//, '').replace(/\/$/, '')}) }
  // A minute is watched to the end. What is worth least waits in the file, switched off.
  const song = music(film), value = s => so && last && s.from === last.b.id ? 99 : ({open: 99, end: 99, road: 99, choices: 99}[s.type] ?? (WORTH[s.type] + (s.asked ? 2 : 0) - (s.asked && s.media === hero ? 5 : 0) + (s.items?.some(i => i.kind === 'ask' || i.kind === 'unknown') ? 4 : 0)))
  for (;;) { const p = plan({...film, own: 1}, song); if (p.seconds <= 78) break
    const on = film.scenes.filter(s => !s.off && value(s) < 99), rate = s => value(s) - 1.5 * on.filter(q => q.type === s.type && value(q) >= value(s) && q !== s && (value(q) > value(s) || on.indexOf(q) < on.indexOf(s))).length, weak = [...on].sort((a, b) => rate(a) - rate(b))[0]; if (!weak) break; weak.off = true }
  for (const s of film.scenes) { if (s.off) continue; for (const k of ['say', 'why', 'fix']) for (const v of list(s[k]).concat(k === 'say' ? (s.items ?? []).map(i => i.text ?? '') : [])) if (/ …$/.test(v)) notes.push(`${s.from ?? s.type}: "${v}" was cut off. Say it in a dozen words.`); if (s.asked && / …$/.test(s.asked.text)) notes.push(`${s.from}: quote a shorter, complete piece of the message.`) }
  return {film, notes}
}

// How loud a recording is, forty times a second, from 0 to 1.
function shape(file, sec) {
  const d = decode(file), n = Math.max(1, Math.ceil(sec * 40)), w = Math.floor(d.length / n), v = Array.from({length: n}, (_, i) => { let q = 0; for (let k = i * w; k < (i + 1) * w; k += 8) q += d[k] ** 2; return Math.sqrt(q / (w / 8)) }), top = Math.max(...v, 1e-6)
  return v.map(x => Math.round(Math.sqrt(x / top) * 100) / 100)
}
// Copies what a film uses into its own folder and writes down size and length. Ids come from the run's vault; a path may name any other file.
// A copy never lands on a file that it did not make itself: somebody's own picture, or a copy that was edited here, keeps its place. Only the
// list (media.json) can say which copies are ours. A file that merely looks the same may be somebody's own.
const stamp = file => { const s = lstatSync(file, {throwIfNoEntry: false}); return s && `${s.size}-${Math.round(s.mtimeMs)}` }
export function gather(film, folder, r, known = {}) {
  const table = {}, wrong = []; mkdirSync(join(folder, 'media'), {recursive: true}); if (!within(folder, 'media')) throw new Stop(`${join(folder, 'media')} leads out of the film's folder. Copies go in there, so make it a real folder.`)
  const uses = [...(film.scenes ?? []).filter(s => !s.off).flatMap(s => [...mediaOf(s), ...(s.hear && s.hear !== true ? [typeof s.hear === 'string' ? {id: s.hear} : s.hear] : [])]), ...(film.hero ? [typeof film.hero === 'string' ? {id: film.hero} : film.hero] : [])]
  const heard = new Set((film.scenes ?? []).filter(s => s.type === 'listen' && !s.off).flatMap(s => mediaOf(s).map(m => m.id)))
  for (const id of new Set(uses.map(u => u.id))) {
    const m = r?.media[id], path = m?.path ?? [isAbsolute(id) ? id : null, join(folder, id), r && join(r.run, id)].filter(Boolean).find(existsSync), there = path && existsSync(path) ? statSync(path) : null, seen = there && {bytes: there.size, at: Math.round(there.mtimeMs)}
    // What is known about a file holds until the file changes. When the run has moved away, the copy in this folder is enough.
    const old = known[id]; if (old && within(folder, old.file ?? '') && (old.wave || !heard.has(id)) && (!seen || (old.bytes === seen.bytes && old.at === seen.at))) {
      // A copy that somebody edited here stays in use, and it may have another size or length now.
      const own = join(folder, old.file); let now = {}; if (old.copy && stamp(own) !== old.copy) { try { now = probe(own) } catch { wrong.push(`${id}: ${old.file} was changed and cannot be read any more`); continue } if (old.wave) now.wave = shape(own, now.sec) }
      table[id] = {...old, ...now, ...(m?.caption ? {caption: m.caption} : {})}; continue
    }
    if (!seen) { wrong.push(`no picture, clip or sound "${id}"${r ? ' in the run: python3 live/vault.py lists them' : ''}`); continue }
    let info; try { info = probe(path) } catch { wrong.push(`${id}: cannot be read`); continue }
    const here = within(folder, path), odd = info.kind === 'image' && (!/\.(png|jpe?g|webp|avif)$/i.test(path) || info.w > 4096 || info.h > 8192), kept = here && !odd, name = m ? id : createHash('sha1').update(resolve(path)).digest('hex').slice(0, 8) + '-' + basename(path, extname(path)).replace(/[^\w-]+/g, '-').slice(0, 40), end = odd ? '.png' : extname(path).toLowerCase()
    let file = kept ? relative(realpathSync(folder), here) : `media/${name}${end}`, copy
    if (!kept) {
      const free = () => { const now = stamp(join(folder, file)); return !now || (old?.copy === now && old.file === file) }
      for (let n = 2; !free(); n++) file = `media/${name}-${n}${end}`
      const place = join(folder, file); whole(place, next => odd ? ff(['-v', 'error', '-y', '-i', path, '-frames:v', '1', '-vf', "scale='min(3840,iw)':-2", next]) : copyFileSync(path, next, constants.COPYFILE_FICLONE)); if (odd) info = probe(place); copy = stamp(place)
    }
    if (info.kind === 'audio' || (info.sound && heard.has(id))) info.wave = shape(join(folder, file), info.sec)
    table[id] = {file: file.split('\\').join('/'), ...info, ...seen, ...(copy ? {copy} : {}), ...(m?.caption ? {caption: m.caption} : {})}
  }
  return {table, wrong}
}
