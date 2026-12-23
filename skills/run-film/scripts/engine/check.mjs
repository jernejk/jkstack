// What a viewer, a phone or a platform would stumble over. Before the render: the words, the facts and what must stay private.
// After it: the file itself. Every line starts with "ok" or "LOOK"; a LOOK is a question to answer, not always a fault.
import {closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync} from 'node:fs'
import {homedir} from 'node:os'
import {resolve} from 'node:path'
import {ff, sources, Stop} from './tools.mjs'
import {DRAWN, mediaOf, words} from './plan.mjs'
import {ahead} from './draft.mjs'

const list = v => v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]
// Stars and line breaks are for the eye: "Blue *Fox*" is the same two words.
const bare = t => String(t).replace(/\*/g, '').replace(/\|/g, ' ').replace(/\s+/g, ' ')

// The captions, with the second they appear and how long they stand.
function captions(plan) {
  const out = []
  for (const s of plan.scenes) {
    const m = s.marks, put = (text, from, to, message) => text && out.push({s, text: String(text), sec: Math.max(.1, to - from), message})
    if (s.asked) put(s.asked.text, .1, s.say.length && !DRAWN.has(s.type) ? m.say[0] : s.d, true)
    s.say.forEach((t, i) => put(t, m.say[i], DRAWN.has(s.type) ? s.d : m.say[i + 1] ?? s.d)); put(s.fix, m.fix?.[0], s.d); put(s.why, m.pick?.[0], s.d)
  }
  return out
}
// Every string of a scene that can end up on the screen, as [where, text], also in a type of scene this file has never heard of. Left out is
// what nobody sees: the type, the block it was drafted from, the names of files and of sounds.
const REFS = new Set(['media', 'before', 'after', 'left', 'right', 'back', 'hear']), UNSEEN = new Set(['type', 'from', 'marks', 'look', 'sounds', 'at'])
function strings(film, s) {
  const file = v => film.media?.[typeof v === 'string' ? v : v?.id] !== undefined
  const walk = (v, way, key) => REFS.has(key) && !Array.isArray(v) && file(v) ? [] : typeof v === 'string' ? [[way, v]] : Array.isArray(v) ? v.flatMap(x => walk(x, way, key)) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => walk(x, way ? way + '.' + k : k, k)) : []
  return Object.entries(s).flatMap(([k, v]) => UNSEEN.has(k) ? [] : walk(v, k, k))
}

// --- facts ------------------------------------------------------------------------------------------------------------------------
// The numbers that the record states. Time stamps and ids hold digits too, but they state nothing; a stamp only vouches for its own minute.
const STAMP = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/g, IDS = /https?:\S+|\b[0-9a-f]{8}-[0-9a-f-]{27}\b|\b(?=\d*[a-f])(?=[a-f]*\d)[0-9a-f]{7,40}\b|\b\d{4}-\d{2}-\d{2}\b/gi
const CLOCK = /(?<![\d:])(\d{1,2}):([0-5]\d)(?::\d{2})?(?:\s?([ap])\.?m\b\.?)?(?![\d:])/gi
// The numbers of a text. "2 million" is 2000000, give or take what its last digit leaves open, and "17 h 42 min" is 1062 minutes. A plain 0, 1 or 2
// is a word like any other (small); with a unit or a price it measures something.
const GREAT = {dozen: 12, hundred: 1e2, thousand: 1e3, k: 1e3, million: 1e6, M: 1e6, billion: 1e9, bn: 1e9, trillion: 1e12}, LONG = /(\d+)\s?h(?:ours?|rs?)?\s(\d{1,2})\s?m(?:in(?:ute)?s?)?\b/gi
const UNITS = ['x|times|fold|percent|per cent|pct', '[nµμum]?s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|days?|weeks?|months?|years?', '[kKMGTP]?i?B|bytes?|[kKMGT]?bits?|[kKMGT]b|[kMGT]?bps', '[kMGT]?Hz|[mkMG]?(?:V|W|Wh)|mA|m?Ah|kJ|kN|k?cal|[hkM]?Pa|K|deg|degrees?',
  '[nµμcdmk]m|inch(?:es)?|ft|feet|yards?|miles?|met(?:er|re)s?|[µμmk]?g|grams?|kilos?|t|tons?|tonnes?|lbs?|oz|[mcdh]?[lL]|lit(?:er|re)s?', 'fps|px|pt|dpi|ppi|rpm|bpm|dB(?:TP)?|LUFS|LU', 'dollars?|cents?|euros?|pounds?|bucks|USD|AUD|NZD|CAD|EUR|GBP|CHF|JPY',
  '(?:[Nn]ano|[Mm]icro|[Mm]illi|[Cc]enti|[Kk]ilo|[Mm]ega|[Gg]iga|[Tt]era)?(?:seconds?|bytes?|bits?|hertz|met(?:er|re)s?|lit(?:er|re)s?|grams?|pixels?|volts?|watts?|amps?|joules?|pascals?|calories)']
const UNIT = new RegExp(`^[\\s-]?(?:[%‰×°€$£¥₹Ω]|(?:${UNITS.join('|')})\\b)`), PRICE = /(?:[$€£¥₹×]|\b(?:USD|AUD|NZD|CAD|EUR|GBP|CHF|JPY))\s?$/, small = (v, unit) => !unit && Number.isInteger(v) && Math.abs(v) < 3
function numbers(t) {
  const text = bare(t).replace(CLOCK, ' ').replace(LONG, (_, h, m) => `${h * 60 + +m} min`)
  return [...text.matchAll(/(?<!\w)\d[\d,]*(?:\.\d+)?/g)].flatMap(m => {
    const rest = text.slice(m.index + m[0].length), great = rest.match(/^\s?(dozen|hundred|thousand|million|billion|trillion|bn|k|M)\b/), times = GREAT[great?.[1]] ?? 1, before = text.slice(0, m.index), unit = UNIT.test(rest) || PRICE.test(before)
    return m[0].replace(/,(?=\d{3}(?!\d))/g, '').split(',').filter(Boolean).map(d => ({d: Number(d) * times, text: d + (great?.[0] ?? ''), half: great ? times / 2 / 10 ** (d.split('.')[1]?.length ?? 0) : 0, named: !unit && !great && NAMED.test(before), small: small(Number(d) * times, unit)}))
  })
}
const clocks = t => [...bare(t).matchAll(CLOCK)].map(([text, h, m, half]) => ({text, at: (half ? [h % 12 + (/p/i.test(half) ? 12 : 0)] : +h <= 12 ? [h % 12, h % 12 + 12] : [+h]).map(q => q * 60 + +m)}))
function stated(r, zone) {
  const known = new Set(), minutes = new Set()
  // A record that says 20.83 lets a caption say 20.8 or 21.
  const count = v => { for (const p of [1, 10, 100]) known.add(Math.round(v * p) / p); known.add(v) }, lasted = (from, to) => { const m = (Date.parse(to) - Date.parse(from)) / 60000; for (const v of [m, m / 60]) if (v > 0) { known.add(Math.floor(v)); count(v) } }
  const walk = v => {
    if (typeof v === 'number') return count(v)
    if (v && typeof v === 'object') return Object.values(v).forEach(walk)
    if (typeof v !== 'string') return
    for (const [d] of v.matchAll(STAMP)) { const t = new Date(/Z$|T.*[+-]\d{2}:?\d{2}$/.test(d) ? Date.parse(d) + zone * 60000 : Date.parse(d + 'Z')); minutes.add(t.getUTCHours() * 60 + t.getUTCMinutes()) }
    const text = v.replace(STAMP, ' ').replace(IDS, ' '); for (const q of numbers(text)) count(q.d); clocks(text).forEach(c => c.at.forEach(q => minutes.add(q)))
  }
  const {beat, ...pulse} = r.pulse  // how many lines each ten minutes had: any small number is among them, and none means anything
  walk([r.front, pulse, r.events.events?.map(e => [e.title, e.summary, e.why, e.detail]), r.events.chapters])
  const {run, lanes, asOf} = r.pulse; if (run?.start) lasted(run.start, run.end ?? asOf ?? run.last); for (const l of lanes ?? []) lasted(l.start, l.end ?? asOf)
  return {known, minutes}
}
// Numbers that are drawn and not written: bars, boxes and the points of a line.
const drawn = s => (s.type === 'count' ? s.items.flatMap(i => [i.from, i.to, i.of].map(v => [v, i.label, i.unit])) : s.type === 'trend' ? [...s.points.map(p => [p.y, p.label ?? p.x, s.unit]), [s.target?.y, s.target?.label, s.unit]] : []).filter(([v]) => typeof v === 'number')
// Nobody takes the number in these for a finding: a file, an address, the time over a message, lines of code, and "Version 3" on a label or in a
// name. "Build 820 ms" is one.
const FREE = /^(file|url|when|until|nowText|asked(\..*)?)$/, LINES = /^(before|after)$/, LABEL = /(?:^|\.)(?:labels?|name|group|tag|title|x)$/
const NAMED = /\b(?:version|ver|v|round|day|week|part|step|level|stage|phase|build|beta|alpha|rc|try|take|draft|attempt|idea|option|variant|model|no|nr|number|page|scene|sketch|design|prototype|iteration|release)[\s.#-]*$/i
// A range is two times of day as well, and a loose guess may round them: "between 8 and 9 pm".
const guessed = (a, zone) => [a.low, a.high].flatMap(m => { const at = Date.parse(a.now) / 60000 + m + zone; return [Math.floor(at), ...[1, 5, 10, 15, 30, 60].map(step => Math.round(at / step) * step)] }).map(q => (q % 1440 + 1440) % 1440)
function unproven(film, r, scenes) {
  const zone = film.zone ?? 0, {known, minutes} = stated(r ?? {front: {}, pulse: {}, events: {}}, zone), odd = new Set()
  for (const a of [r && ahead(r), ...scenes.map(([s]) => s.type === 'road' && s)]) if (a) for (const q of guessed(a, zone)) { minutes.add(q); if (q % 60 === 0) known.add(q / 60).add(q / 60 % 12 || 12) }
  for (const [s, all] of scenes) {
    for (const [v, name, unit] of drawn(s)) if (!small(v, unit) && !known.has(v)) odd.add(`scene ${s.n}: ${v}${name ? ` for "${name}"` : ''}`)
    for (const [way, text] of all) if (!FREE.test(way) && !(s.type === 'code' && LINES.test(way)) && !text.replace(STAMP, '').match(/^$/)) {
      for (const q of numbers(text)) if (!q.small && !(LABEL.test(way) && q.named) && !known.has(q.d) && !(q.half && [...known].some(v => Math.abs(v - q.d) <= q.half))) odd.add(`scene ${s.n}: ${q.text} in "${text}"`)
      for (const c of clocks(text)) if (!c.at.some(q => minutes.has(q))) odd.add(`scene ${s.n}: ${c.text} in "${text}"`)
    }
  }
  return [...odd]
}
// Is this what the owner wrote? Whole words, in their order, all out of one message. And cutting right behind a "not" turns the meaning round.
const plain = t => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const NOT = /\b(?:not|never|no|nothing|without|hardly|cannot|(?:do|does|did|is|are|was|wo|ca|could|should|would|have|has)n t)(?= (?:\p{L}+ )?$)/u
function misquoted(s, said) {
  const who = s.asked.who ?? 'the owner', pieces = String(s.asked.text).split(/\s*\[?(?:…|\.\.\.)\]?\s*/).filter(p => plain(p)), messages = said.map(t => ` ${plain(t)} `)
  const places = (m, all) => { let at = 0; const got = []; for (const p of all) { const i = m.indexOf(` ${plain(p)} `, at); if (i < 0) return null; got.push(i); at = i + plain(p).length + 1 } return got }
  const found = messages.map(m => places(m, pieces)), i = found.findIndex(Boolean)
  if (i < 0) { const alien = pieces.filter(p => !messages.some(m => places(m, [p]))); return alien.length ? `scene ${s.n}: these are not ${who}'s exact words: "${alien.map(p => p.trim()).join('", "')}"` : `scene ${s.n}: ${who} said these words, but not in one message and in this order: "${s.asked.text}"` }
  const lost = found[i].map(at => messages[i].slice(0, at + 1).match(NOT)?.[0]).find(Boolean); return lost && `scene ${s.n}: right before these words ${who} wrote "${lost}", so the quote may say the opposite: "${s.asked.text}"`
}

// --- privacy ----------------------------------------------------------------------------------------------------------------------
const SECRET = [[/[\w.+-]+@[\w-]+\.[\w.]+/, 'an e-mail address'], [/(?:\/Users\/|\/home\/|C:\\Users\\)\w+/, 'a path on somebody\'s machine'], [/\b(?:sk|pk|ghp|gho|xox[abp]|AKIA|AIza)[-_]?[A-Za-z0-9]{12,}/, 'something that looks like a key'], [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, 'an internal id'], [/\b[\w-]+\.ts\.net\b|\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}\b|\blocalhost\b|\b127\.0\.0\.1\b/, 'an address inside a private network'], [/(?:\+\d{2}|\b0)[\d ]{8,13}\b/, 'a phone number']]
// A private word counts from the start of a word on, so "Fox" is found in "FoxCorp", "fox's" and "loadFoxCorp"; one of up to three letters has
// to stand alone. The words of a name may be joined in any way: "Blue Fox" is also "blue-fox" and "BlueFox".
// Both are compared as the eye reads them: what cannot be seen is gone, and a letter and its accent are one character. A sign that stands for
// letters or digits is read both ways, as a gap and as a part of the word: "Acme™" is "Acme" and "AcmeTM". A link counts decoded, too.
const seen = t => String(t).replace(/[\p{DI}\ufff9-\ufffb]/gu, ''), eye = t => bare(seen(t).normalize('NFKC')), apart = t => seen(t).replace(/[\p{S}\p{Nl}\p{No}\p{Lm}ªº]/gu, c => c.normalize('NFKC') === c ? c : ' '), link = t => String(t).replace(/(?:%[\da-f]{2})+/gi, m => { try { return decodeURIComponent(m) } catch { return m } }), eyes = ([where, t]) => [...new Set([t, link(t)].flatMap(q => [eye(q), eye(apart(q))]))].map(q => [where, q])
const HUMP = '(?<=\\p{Ll})(?=\\p{Lu})|(?<=\\p{Lu})(?=\\p{Lu}\\p{Ll})', edge = c => /\p{L}/u.test(c) ? `(?:(?<!\\p{L})|(?!\\p{L})|${HUMP})` : /\p{N}/u.test(c) ? '(?:(?<!\\p{N})|(?!\\p{N}))' : ''
// Every character is written as its number, so that none of them means something to the pattern: "ACME\Sam", "C++".
const sign = c => `\\u{${c.codePointAt(0).toString(16)}}`, either = c => `(?:${[...new Set([c, c.toLowerCase(), c.toUpperCase()])].map(v => [...v].map(sign).join('')).join('|')})`
const finder = word => { const w = eye(word).trim(), split = w.split(/[\s_-]+/).filter(Boolean), parts = split.length ? split : [w], last = parts.at(-1); return new RegExp(edge([...parts[0]][0]) + parts.map(p => [...p].map(either).join('')).join('[^\\p{L}\\p{N}]*') + (w.length < 4 ? edge([...last].at(-1)) : ''), 'u') }
// The text of a module as the program reads it: '\u00c5se' is Åse, and 'O\'Connor' has no backslash.
const CHARS = {n: '\n', t: '\t', r: '\r', b: ' ', f: ' ', v: ' ', 0: ' '}, unescaped = code => code.replace(/\\(?:u\{([\da-f]{1,6})\}|u([\da-f]{4})|x([\da-f]{2})|(\r\n|[^]))/gi, (_, a, b, c, d) => d === undefined ? String.fromCodePoint(Math.min(0x10ffff, parseInt(a ?? b ?? c, 16))) : /[\r\n\u2028\u2029]/.test(d) ? '' : CHARS[d] ?? d)
// lines: [where, text]. code: the same out of modules and drawings; there the points of a drawing look like phone numbers.
function leaks(lines, code, deny) {
  const look = []; lines = lines.flatMap(eyes); code = code.flatMap(eyes)
  for (const [re, what] of SECRET) { const at = [...lines, ...(what === 'a phone number' ? [] : code)].find(([, text]) => re.test(text)); if (at) look.push(`${at[0]} shows ${what}: "${at[1].match(re)[0]}"`) }
  const hits = deny.map(finder).map(re => [...lines, ...code].filter(([, text]) => re.test(text)).map(([where]) => where)).filter(at => at.length)
  if (hits.length) look.push(`${hits.length} word${hits.length > 1 ? 's' : ''} of your private list ${hits.length > 1 ? 'are' : 'is'} in ${[...new Set(hits.flat())].join(', ')}`)
  return look
}
// A scene of the film's own may hold its words in a module, or in one that this one loads.
const private_ = (film, scenes, deny, folder) => leaks([['the title', film.title ?? ''], ...scenes.flatMap(([s, all]) => all.map(([, text]) => [`scene ${s.n}`, text]))], film.own && folder ? sources(folder).flatMap(([name, text]) => [[name, text], [name, unescaped(text)]]) : [], deny)
// And what the drawn pictures really showed, as [scene, words]: a word may be put together from pieces, and no look into a module finds that.
export const shown_ = (told, deny = []) => leaks([], told.map(([n, text]) => [n ? `scene ${n}` : 'a drawing that a module made beforehand', text]), deny)
// The private words: --words FILE and the "deny" list of the run. A list that is named and cannot be read stops the work: without it nobody
// knows what must stay out.
export function denied(r, file) {
  if (file === true) throw new Stop('--words needs a file with one word or phrase per line')
  const d = r?.config?.deny ?? {}, home = f => resolve(r?.run ?? '.', String(f).replace(/^~(?=$|[\\/])/, homedir())), gone = (who, f, why = 'is not there') => new Stop(`${who} names ${f}, which ${why}. Nothing was made: without the list nobody knows what must stay out.`), RUN = '"deny" in live/keeper/config.json'
  const read = (f, who) => { if (!existsSync(f) || !statSync(f).isFile()) throw gone(who, f); let text; try { text = new TextDecoder('utf-8', {fatal: true}).decode(readFileSync(f)) } catch { throw gone(who, f, 'cannot be read as UTF-8 text') } return text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')) }
  const names = list(d.wordsFromDirs).map(home).flatMap(f => { if (!existsSync(f)) throw gone(RUN, f); return readdirSync(f, {withFileTypes: true}).filter(e => e.isDirectory()).flatMap(e => eye(apart(e.name)).match(/\p{L}{4,}/gu) ?? []) }).filter(w => !/^(group|holdings|trust|family|funds?|test|data)$/i.test(w))
  // A list may be written with bullets, and a line that only divides it is no word. "Acme™ Shop" on the list is the name Acme Shop.
  const word = w => eye(String(w).replace(/^\s*[-*+•–]\s+/, '').replace(/[™®©℠]/g, ' ')).trim()
  return [...new Set([...(file ? read(resolve(file), '--words') : []), ...(d.wordsFile ? read(home(d.wordsFile), RUN) : []), ...names, ...list(d.phrases)].map(word))].filter(w => /[^-+•–—_=#.\s]/.test(w))
}

export function words_(film, plan, r, {deny = [], folder} = {}) {
  const look = [], ok = [], scenes = plan.scenes.map(s => [s, strings(film, s)])
  // Reading: three words a second is easy, more than four nobody manages.
  for (const {s, text, sec, message} of captions(plan)) { const n = words(text); if (n / Math.max(.5, sec - .3) > 4) look.push(`scene ${s.n}: ${n} words in ${sec.toFixed(1)} s, too fast to read: "${text}"`); if (n > 15) look.push(`scene ${s.n}: ${n} words are too many for one caption: "${text}"`); if (/…\s*$/.test(text) && !message) look.push(`scene ${s.n}: ends in the middle of a sentence: "${text}"`) }
  if (plan.seconds > 95) look.push(`${plan.seconds.toFixed(0)} s is long. A minute is watched to the end; take the weakest scene out ("off": true).`); else ok.push(`${plan.scenes.length} scenes, ${plan.seconds.toFixed(1)} s`)
  const kinds = plan.scenes.map(s => s.type); kinds.forEach((k, i) => { if (i > 1 && k === kinds[i - 1] && k === kinds[i - 2] && DRAWN.has(k)) look.push(`scenes ${i - 1} to ${i + 1} are all "${k}": the eye gets tired`) })
  const shown = plan.scenes.flatMap(s => mediaOf(s).map(m => m.id)), often = [...new Set(shown)].filter(id => shown.filter(x => x === id).length > 3); if (often.length) look.push(`seen more than three times: ${often.join(', ')}. The vault may have other pictures.`)
  const odd = unproven(film, r, scenes); if (!r) { if (odd.length) look.push(`no record stands behind this film, so nobody checked its numbers: ${odd.slice(0, 4).join('; ')}${odd.length > 4 ? ` and ${odd.length - 4} more` : ''}`) } else odd.length ? look.push(...odd.map(o => `not in the record, so prove it or drop it: ${o}`)) : ok.push('the numbers are in the record (a plain 0, 1 or 2 is not looked at)')
  const said = (r?.pulse.you ?? []).map(y => y.text).filter(t => plain(t)), quotes = plan.scenes.filter(s => s.asked)
  if (said.length) look.push(...quotes.map(s => misquoted(s, said)).filter(Boolean)); else if (quotes.length) look.push(`${r ? 'the record holds no messages' : 'no record stands behind this film'}, so nobody checked that these words were said: ${quotes.map(s => `scene ${s.n} "${s.asked.text}"`).join(', ')}`)
  const soft = new Set()
  for (const s of plan.scenes) for (const m of mediaOf(s)) { const q = film.media[m.id]; if (q?.kind === 'image' && q.w < 1100 && (q.w / q.h) > 1.45 && q.w >= 900 && (m.frame ?? s.frame ?? film.look?.frame ?? 'full') === 'full') soft.add(m.id); const on = s.d - (s.marks.cuts?.[0] ?? 0); if (q?.kind === 'video' && !Array.isArray(s.media) && !s.options && (m.from ?? 0) + on * (m.rate ?? 1) > q.sec + .2 && !m.stop) look.push(`scene ${s.n}: ${m.id} ends ${((m.from ?? 0) + on * (m.rate ?? 1) - q.sec).toFixed(1)} s before the scene does; start it earlier or slow it down ("rate")`)
    // A clip that was told to stop stands still for the rest of its scene.
    const rest = q?.kind === 'video' && m.stop && !Array.isArray(s.media) && !s.options ? on - (m.stop - (m.from ?? 0)) / (m.rate ?? 1) : 0; if (rest > 1.5) look.push(`scene ${s.n}: ${m.id} stands still for the last ${rest.toFixed(1)} s, because its piece is ${(m.stop - (m.from ?? 0)).toFixed(1)} s long. Take a longer piece, or "rate": ${Math.max(.4, (m.stop - (m.from ?? 0)) / on).toFixed(2)}`) }
  // What the record knows and the film leaves out or turns round.
  if (r) {
    const busy = new Map((r.pulse.lanes ?? []).filter(l => l.state === 'running' && !l.lead).map(l => [l.id, l.short ?? l.name]))
    // A picture from a helper that is still at work shows something the viewer may not have yet.
    if (film.asOf) for (const s of plan.scenes) if (!s.tag && !s.labels && s.type !== 'choices') { const open = [...new Set(mediaOf(s).filter(m => busy.has(r.media[m.id]?.lane)).map(m => `${m.id} is from "${busy.get(r.media[m.id].lane)}"`))]; if (open.length) look.push(`scene ${s.n}: ${open.join(', ')}, still at work. Say where the viewer finds it: "tag": "Being built", "In the beta" or "Public"`) }
    const left = (r.front.blocks ?? []).filter(b => b.type === 'open').flatMap(b => b.items ?? []).filter(i => i.kind !== 'next'), told = plan.scenes.some(s => s.type === 'list' && s.items.some(i => ['fail', 'risk', 'ask', 'unknown'].includes(i.kind)) || left.some(i => list(s.say).concat(s.fix ?? [], s.suspects?.map(q => q.text) ?? []).some(t => plain(i.text).includes(plain(t)) && plain(t).length > 12)))
    if (left.length && !told) look.push(`the record has ${left.length} open point${left.length > 1 ? 's' : ''} and the film names none. The first: "${words(left[0].text) > 24 ? left[0].text.split(/\s+/).slice(0, 24).join(' ') + ' …' : left[0].text}"`)
    const broke = r.pulse.run?.stopped; if (broke && !scenes.some(([, all]) => all.some(([, text]) => /\b(?:stop|broke|cut short|limit|ran out|unfinished|not finished)/i.test(text)))) look.push(`the run broke off (${broke}) and the film does not say so`)
    const link = r.front.hero?.links?.[0]?.url; if (!film.asOf && link && !plan.scenes.some(s => s.url)) look.push(`the film does not say where to find the result: put "url" on the last scene (${link})`)
  }
  for (const s of plan.scenes) if (s.type === 'hunt' && s.suspects.length < 2) look.push(`scene ${s.n}: a hunt with one suspect is only a sentence. Draw how one thing led to the next with "flow", or say it in "words"`)
  if (soft.size) look.push(`less than 1100 pixels wide and yet fills the frame, so it looks soft: ${[...soft].join(', ')}. Use larger ones if the vault has them, or put "frame": "card" on the scene`)
  if (film.asOf) { const age = (Date.now() - Date.parse(film.asOf)) / 60000; age > 60 ? look.push(`the facts are ${(age / 60).toFixed(1)} hours old: "film.mjs refresh" brings the times up to date`) : ok.push(`the facts are ${age.toFixed(0)} minutes old`); if (!kinds.includes('road')) look.push('a film about a running job should say how long it may take: add a "road"')
    for (const s of plan.scenes) if (s.type === 'road' && Math.abs(Date.parse(s.now) - Date.parse(film.asOf)) > 6e5) look.push(`scene ${s.n}: its range counts from another moment than the facts: "film.mjs refresh" takes both from the record`)
    const a = r && ahead(r); for (const s of plan.scenes) if (a && s.type === 'road' && Math.abs(Date.parse(s.now) - Date.parse(a.now)) < 6e4 && (s.low !== a.low || s.high !== a.high)) look.push(`scene ${s.n}: it says ${s.low} to ${s.high} minutes, and the record says ${a.low} to ${a.high}`) }
  const leaks = private_(film, scenes, deny, folder); leaks.length ? look.push(...leaks) : ok.push('no e-mail address, private path or key' + (deny.length ? `, none of your ${deny.length} private words` : ''))
  return {ok, look}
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
