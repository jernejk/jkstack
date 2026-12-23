#!/usr/bin/env node
// Makes a film of about a minute from a run folder of the live-timeline skill: what happened, or how far it is and where it is heading.
// No model is called and nothing is sent anywhere. Needs Node 20, ffmpeg with ffprobe, and any Chrome, Chromium or Edge.
const HELP = `node film.mjs <command> <folder> [options]

  new <run folder> [--kind recap|so-far] [--title "Name"] [--out folder]
                            drafts the film from the run's record: film.json, with every picture it uses copied beside it
  plan <film folder>        the scenes with their times and words, and what the checks say about them
  board <film folder>       one picture with every key moment: look at this one, then edit film.json, then again
  still <film folder> --at 12.5,20
                            single pictures in full size
  sheet <film folder> a147 [--from 20 --to 40]
                            a clip as twenty pictures with their seconds, to find the right piece; or several files side by side
  look <film folder> [--from s --to s]
                            a small, quick version with sound, to judge the pace
  render <film folder> [--fps 30|60] [--out film.mp4]
                            the film, its poster in out/, and a check of the finished file. An earlier film stays until the new one is whole
  refresh <film folder>     a film about a running job: the newest times, lanes and range; your words and the names you gave to lanes stay
  sound <film folder> [--into film.mp4]
                            only the mix, to judge the levels; --into puts it into a finished film of the same length without drawing it again
  beats <song>              the beat grid of a song of your own, for "music" in film.json
  scenes                    the scene types

  --words FILE   private words, one per line, that must not appear     --jobs N   how many browsers draw at once
  --force        with new: start over. The film.json of before stays in the folder under another name
The folder of a film holds film.json (yours), media.json and media/ (copied from the run) and out/. The formats: references/film-json.md.`

import {existsSync, mkdirSync, renameSync, writeFileSync} from 'node:fs'
import {basename, join, resolve} from 'node:path'
import {AAC, args, ff, FFPROBE, load, probe, Stop, tidy, whole, within} from './engine/tools.mjs'
import {cues, mediaOf, plan as timed, SCENES, DRAWN} from './engine/plan.mjs'
import {ahead, draft, gather, record} from './engine/draft.mjs'
import {beats, mix, music} from './engine/sound.mjs'
import {denied, file_, shown_, words_} from './engine/check.mjs'
import {board, drawn, movie, stills} from './engine/render.mjs'

const o = args(process.argv.slice(2)), [command, target] = o._, print = t => console.log(t)
const save = (file, data) => whole(file, next => writeFileSync(next, typeof data === 'string' ? data : JSON.stringify(data, null, 1) + '\n'))
// What was copied and measured for a scene that is off now is kept too: it may come back.
const collect = (film, folder, r) => { const list = join(folder, 'media.json'), known = load(list, {}), got = gather(film, folder, r, known); save(list, {...known, ...got.table}); return got }
// One scene per line: an agent can read and change it without reading the rest.
const written = film => { const {scenes, ...top} = film; return JSON.stringify(top, null, 1).replace(/\n}$/, '') + ',\n "scenes": [\n' + scenes.map(s => '  ' + JSON.stringify(s)).join(',\n') + '\n ]\n}\n' }

// The run that a film tells of, if there is one.
const behind = (film, folder) => { const run = film.from === undefined ? join(folder, '..') : film.from && resolve(folder, film.from); return run && existsSync(join(run, 'live/events.json')) ? record(run) : null }
// The list of private words is read before anything is made: a command that cannot read it leaves nothing behind.
function open(folder) {
  const file = join(folder, 'film.json'); if (!existsSync(file)) throw new Stop(`${folder} holds no film.json. "film.mjs new <run folder>" makes one.`)
  const film = load(file), r = behind(film, folder), deny = denied(r, o.words), {table, wrong} = collect(film, folder, r); film.media = table
  const song = music(film, folder), plan = timed(film, song); wrong.push(...plan.wrong); if (film.own && !within(folder, film.own)) wrong.push(`own: no file ${film.own} in ${folder}`); if (wrong.length) throw new Stop('film.json:\n  ' + wrong.join('\n  '))
  for (const s of plan.scenes) if (s.asked) s.asked = {who: r?.owner, ...s.asked, when: s.asked.when ?? (s.asked.at ? stamp(s.asked.at, film.zone ?? 0) : undefined)}
  mkdirSync(join(folder, 'out'), {recursive: true}); return {folder, film, plan, song, r, deny}
}
const stamp = (at, zone) => { const d = new Date(Date.parse(at) + zone * 60000), h = d.getUTCHours(); return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}` }
const report = ({ok, look}) => { for (const t of ok) print('  ok    ' + t); for (const t of look) print('  LOOK  ' + t); return look.length }
// A film outlives its run, because it holds copies. The run's list of private words is not among them, and nobody may think that it was read.
const alone = ({film, r}) => (r ? !existsSync(join(r.live, 'keeper/config.json')) : film.from || film.run || film.asOf) && !o.words
const check = set => { const got = words_(set.film, set.plan, set.r, set); if (alone(set)) got.look.push(`${set.r ? 'this copy of the run is without its live/keeper folder' : 'the run of this film is not where it was'}, so its list of private words was not read. Give the list with --words FILE before the film goes anywhere`); set.known = got.look; return report(got) }
// What only the drawing shows: the size of the type, and private words that nobody could find in the texts.
const after = (set, {small, told}) => {
  if (small.length) print('  LOOK  small type or too many words for the space:\n' + small.map(([t, v]) => `          ${typeof v === 'number' ? v + ' px' : v}: "${t}"`).join('\n'))
  return report({ok: [], look: shown_(told, set.deny).filter(l => !set.known?.includes(l)).map(l => 'in the pictures: ' + l)})
}
function table({film, plan}) {
  for (const s of plan.scenes) { const pics = [s.media, s.before, s.after, s.left, s.right].flat().filter(Boolean).map(m => m.id ?? m).filter(() => s.type !== 'code').join(' '); print(`${String(s.n).padStart(3)}  ${s.t0.toFixed(1).padStart(5)} s  ${s.d.toFixed(1).padStart(4)} s  ${s.type.padEnd(8)} ${[s.asked && `“${s.asked.text}”`, s.type === 'open' || s.type === 'end' ? s.title : '', ...s.say, s.why, s.fix].filter(Boolean).join('  /  ')}${pics ? `   [${pics}]` : ''}`) }
  print(`     ${plan.seconds.toFixed(1)} s in all, ${film.scenes.length - plan.scenes.length ? film.scenes.length - plan.scenes.length + ' scenes are off, ' : ''}music: ${film.music === false ? 'none' : typeof film.music === 'string' ? film.music : film.music?.file ?? 'the first bed'}`)
  const used = [...new Set(plan.scenes.flatMap(s => mediaOf(s).map(m => m.id)))].filter(id => film.media[id]?.caption); if (used.length) print('     in the record they are called: ' + used.map(id => `${id} "${film.media[id].caption}"`).join(', '))
}
const sound = set => { const file = join(set.folder, 'out/sound.wav'), got = mix({...set, cues: cues(set.plan, set.film), out: file, log: t => print('  LOOK  ' + t)}); if (got) print(`  sound ${got.lufs} LUFS, peak ${got.peak} dBTP, ${got.effects} effects`); return got?.file }
const jobs = o.jobs ? Number(o.jobs) : undefined, progress = (k, rate) => print(`  ${Math.round(k * 100)} %, ${rate.toFixed(0)} pictures a second`)

const commands = {
  scenes() { for (const [k, v] of Object.entries(SCENES)) print(`  ${k.padEnd(8)} ${v}${DRAWN.has(k) ? ' (drawn)' : ''}`) },
  new() {
    const run = resolve(target ?? '.'), r = record(run), folder = resolve(o.out ?? join(run, 'film')), file = join(folder, 'film.json'); denied(r, o.words)
    if (existsSync(file) && !o.force) throw new Stop(`${file} exists. Edit it, choose another folder with --out, or start over with --force.`)
    if (!existsSync(file) && existsSync(join(folder, 'media.json')) && !o.force) throw new Stop(`${folder} holds a media.json but no film.json, so it may belong to something else. Choose another folder with --out, or write into it with --force.`)
    if (o.kind && !['recap', 'so-far'].includes(o.kind)) throw new Stop('--kind is recap or so-far')
    const {film, notes} = draft(r, {kind: o.kind, title: typeof o.title === 'string' ? o.title : undefined}); mkdirSync(folder, {recursive: true})
    const back = resolve(folder, '..') === run ? undefined : run; if (back) film.from = back; if (r.front.lenses?.length && !r.front.lenses.some(l => ['game', 'media'].includes(l))) film.look = {frame: 'card'}
    if (existsSync(file)) { const old = join(folder, `film-before-${new Date().toISOString().replace(/\D/g, '')}.json`); renameSync(file, old); print(`the film.json of before is ${basename(old)}`) }
    save(file, written(film)); print(`${file}\n`); const set = open(folder); table(set); if (notes.length) print('\n' + notes.map(n => '  LOOK  ' + n).join('\n')); check(set)
    print(`\nNow make it yours: node ${process.argv[1]} board ${folder}`)
  },
  plan() { const set = open(resolve(target ?? '.')); table(set); check(set) },
  async board() { const set = open(resolve(target ?? '.')), b = await board(set, join(set.folder, 'out/board.jpg'), {cols: Number(o.cols ?? 4)}); table(set); check(set); after(set, b); print(`  colours: ${b.look.mode}, hue ${b.look.hue} ("look": {"hue", "mode"} changes them)\n${b.file}`) },
  async still() { const set = open(resolve(target ?? '.')), at = String(o.at ?? '').split(',').map(Number); if (!o.at || at.some(Number.isNaN)) throw new Stop('--at takes seconds, for example --at 3.5,12'); const s = await stills({...set, scale: Number(o.scale ?? 1)}, at, t => join(set.folder, `out/still-${t.toFixed(2)}.jpg`)); s.files.forEach(f => print(f)); after(set, s) },
  async sheet() {
    const folder = resolve(target ?? '.'), film = load(join(folder, 'film.json')), r = behind(film, folder), ids = o._.slice(2); denied(r, o.words); if (!ids.length) throw new Stop('sheet needs a file: an id from python3 live/vault.py, or a path')
    const {table, wrong} = collect({scenes: [{type: 'show', media: ids}]}, folder, r); if (wrong.length) throw new Stop(wrong.join('\n'))
    const cells = ids.flatMap(id => { const m = table[id], a = Number(o.from ?? 0), b = Math.min(Number(o.to ?? m.sec ?? 0), m.sec ?? 0), n = Number(o.count ?? 20); return m.kind === 'video' ? Array.from({length: n}, (_, i) => a + (b - a) * (i + .5) / n).map(s => ({id, s, text: `${id}   ${s.toFixed(1)} s`})) : [{id, s: 0, text: `${id}   ${m.caption ?? `${m.w} x ${m.h}`}`.slice(0, 46)}] })
    const each = {music: false, look: film.look, media: table, scenes: cells.map(c => ({type: 'show', media: {id: c.id, from: c.s, stop: c.s}, beats: 4}))}, plan = timed(each, null); plan.scenes.forEach((s, i) => { s.look = [1.5]; s.text = cells[i].text })
    mkdirSync(join(folder, 'out'), {recursive: true}); print((await board({folder, film: each, plan}, join(folder, `out/sheet-${basename(ids[0]).replace(/[^\w-]+/g, '-')}.jpg`), {cols: Number(o.cols ?? Math.min(5, cells.length))})).file)
  },
  async look() { const set = open(resolve(target ?? '.')), m = await movie({...set, scale: .5, quality: .85}, join(set.folder, 'out/look.mp4'), {fps: 15, crf: 24, preset: 'veryfast', audio: o.from || o.to ? undefined : sound(set), from: Number(o.from ?? 0), to: Number(o.to ?? set.plan.seconds), jobs, progress}); print(`${m.file}  (${((Number(o.to) || set.plan.seconds) - Number(o.from ?? 0)).toFixed(1)} s of film, drawn in ${m.took.toFixed(0)} s)`); after(set, m) },
  async render() {
    const set = open(resolve(target ?? '.')); table(set); const first = check(set), out = resolve(o.out ?? join(set.folder, 'out/film.mp4')), fps = Number(o.fps ?? 30)
    const m = await movie(set, out, {fps, audio: sound(set), title: set.film.title, crf: Number(o.crf ?? 18), jobs, progress}), late = after(set, m)
    // The poster has a place of its own: next to a film that goes elsewhere, somebody's picture may have that name.
    const poster = join(set.folder, 'out', basename(out).replace(/\.\w+$/, '') + '.jpg'), at = Number(o.poster ?? set.film.poster ?? set.plan.scenes[0].t0 + set.plan.scenes[0].look.at(-1)); await stills({...set, quality: .9}, [at], () => poster)
    print(`\n${out}  (${m.pictures} pictures, drawn in ${m.took.toFixed(0)} s by ${m.workers} browser${m.workers > 1 ? 's' : ''})\n${poster}`); const more = report(file_(out, set.plan, {silent: set.film.music === false})); if (first + late + more) print(`\n${first + late + more} things to look at. Watch it once at full length before you hand it over.`)
  },
  sound() {
    const set = open(resolve(target ?? '.')); if (!o.into) { const file = sound(set); return file && print(file) }
    const film = resolve(o.into === true ? join(set.folder, 'out/film.mp4') : o.into); if (!existsSync(film)) throw new Stop(`no film ${film}`)
    // The pictures stay, so they have to be those of this film.json: a mix of another length would cut the film.
    const was = probe(film), again = `Render it: node ${process.argv[1]} render ${set.folder}`; if (was.kind !== 'video') throw new Stop(`${film} is not a film`)
    if (Math.abs(was.sec - set.plan.seconds) > .15) throw new Stop(`${film} lasts ${was.sec.toFixed(1)} s and film.json now makes ${set.plan.seconds.toFixed(1)} s, so its pictures are from an earlier version. Nothing was changed. ${again}`)
    const file = sound(set); if (!file) throw new Stop('film.json asks for no sound, so the film keeps the one it has')
    const seal = ff(['-v', 'error', '-show_entries', 'format_tags=comment', '-of', 'default=nw=1:nk=1', film], {bin: FFPROBE}).trim(), stale = seal && seal !== drawn(set)
    whole(film, next => {
      ff(['-v', 'error', '-y', '-i', film, '-i', file, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', ...AAC, '-map_metadata', '-1', '-metadata', `title=${set.film.title ?? ''}`, '-metadata', `comment=${seal}`, '-movflags', '+faststart', next])
      const now = probe(next); if (!now.sound || now.count !== was.count || Math.abs(now.sec - was.sec) > .15) throw new Stop(`the new file came out as ${now.sec} s with ${now.count} pictures instead of ${was.sec} s with ${was.count}, so ${film} stays as it was`)
    })
    print(film); if (stale) print(`  LOOK  only the sound is new: film.json has changed since these pictures were drawn, and they still show the old version. ${again}`); report(file_(film, set.plan, {silent: set.film.music === false}))
  },
  refresh() {
    const folder = resolve(target ?? '.'), file = join(folder, 'film.json'), film = load(file), r = record(film.from ? resolve(folder, film.from) : join(folder, '..')), a = ahead(r), NONE = 'the record has no range'; denied(r, o.words); if (!film.asOf) throw new Stop('only a film about a running job has times to refresh')
    if (r.pulse.run?.state === 'done') print('  LOOK  the run has finished: a recap ("new --kind recap --out …") tells it better'); const was = film.asOf; film.asOf = r.pulse.asOf
    // The range of before ends at another time than the facts now start from. Without a new one the road waits, switched off.
    for (const s of film.scenes) if (s.type === 'road' && !a) { if (!s.off) { s.off = NONE; print(`  LOOK  scene ${film.scenes.indexOf(s) + 1}, the road, is off: ${NONE} any more, and the old one no longer holds. "python3 live/tell.py" may give a new one`) } } else if (s.type === 'road') { if (s.off === NONE) delete s.off; const had = l => s.lanes?.find(q => q.id ? q.id === l.id : q.since === l.since); Object.assign(s, a, {lanes: a.lanes.filter(l => had(l) || l.since > was).map(l => ({...l, name: had(l)?.name ?? l.name})), ...(s.hint ? {hint: s.hint} : {})}) }
    save(file, written(film)); print(`as of ${film.asOf}: ${a ? `${a.low} to ${a.high} minutes, ${a.lanes.length} lanes open` : 'no range in the record'}. Read the captions again: what they say may be out of date.`)
  },
  beats() { const file = resolve(target ?? ''); if (!existsSync(file)) throw new Stop('beats needs a sound file'); const b = beats(file); print(`about ${b.bpm} beats a minute, ${b.seconds.toFixed(1)} s\n"music": ${JSON.stringify({file: basename(file), grid: b.grid})}`) }
}
for (const [name, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(name, () => { tidy(); process.exit(code) })
try {
  if (!command || command === 'help' || o.help) print(HELP); else if (!commands[command]) throw new Stop(`no command "${command}"\n\n${HELP}`); else await commands[command]()
} catch (e) { console.error(e instanceof Stop ? e.message : e.stack ?? e); process.exitCode = 1 }
