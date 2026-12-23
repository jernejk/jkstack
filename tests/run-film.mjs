// Offline checks of the run-film skill on a made-up run. No model is called. Pictures and sounds are generated here.
//   node --test tests/run-film.mjs
// Needs ffmpeg with ffprobe. The checks that draw need a Chrome, Chromium or Edge and are skipped without one.
import {after, before, describe, test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn, spawnSync} from 'node:child_process'
import {createServer} from 'node:http'
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SKILL = join(ROOT, 'skills/run-film'), CLI = join(SKILL, 'scripts/film.mjs'), engine = f => import(join(SKILL, 'scripts/engine', f))
const {clock, cues, DRAWN, mediaOf, plan, SCENES, words} = await engine('plan.mjs'), {ahead, brief, draft, gather, lift, record: read, short} = await engine('draft.mjs'), {chrome, ff, probe, whole} = await engine('tools.mjs'), {beats, heardIn, mix, music} = await engine('sound.mjs'), {words_, shown_} = await engine('check.mjs'), {drawn} = await engine('render.mjs')
const have = bin => spawnSync(bin, ['-version']).status === 0, FF = have('ffmpeg') && have('ffprobe'); let CHROME = true; try { chrome() } catch { CHROME = false }
const film = (args, {ok = true, env} = {}) => { const r = spawnSync(process.execPath, [CLI, ...args.map(String)], {encoding: 'utf8', timeout: 240000, env: {...process.env, ...env}}); if (ok) assert.equal(r.status, 0, r.stdout + r.stderr); return r }
const json = file => JSON.parse(readFileSync(file, 'utf8')), at = min => new Date(Date.parse('2026-11-20T09:00:00Z') + min * 60000).toISOString()
const make = (file, ...list) => { mkdirSync(dirname(file), {recursive: true}); ff(['-v', 'error', '-y', ...list, file]) }

let tmp, run
// A small finished run: two messages, a decision, a bug, a number, something open.
function record(folder, {done = true} = {}) {
  const live = join(folder, 'live'), vault = join(live, 'vault/d1'); mkdirSync(vault, {recursive: true})
  make(join(vault, 'old.png'), '-f', 'lavfi', '-i', 'gradients=s=1600x900:c0=#203060:c1=#406090:x0=0:y0=0:x1=1600:y1=900:d=1', '-frames:v', '1')
  make(join(vault, 'new.png'), '-f', 'lavfi', '-i', 'gradients=s=1600x900:c0=#ff8020:c1=#ffd060:x0=0:y0=0:x1=1600:y1=900:d=1', '-frames:v', '1')
  make(join(vault, 'phone.png'), '-f', 'lavfi', '-i', 'gradients=s=780x1688:c0=#108060:c1=#60d0a0:d=1', '-frames:v', '1')
  make(join(vault, 'clip.mp4'), '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=6', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-pix_fmt', 'yuv420p', '-shortest')
  make(join(vault, 'bell.wav'), '-f', 'lavfi', '-i', 'sine=f=880:d=2')
  const items = [['a001', 'image', 'old.png'], ['a002', 'image', 'new.png'], ['a003', 'image', 'phone.png'], ['a004', 'video', 'clip.mp4'], ['a005', 'audio', 'bell.wav']].map(([id, kind, file]) => ({id, kind, file: 'd1/' + file, ...probe(join(vault, file)), t: at(20), ...(id === 'a004' ? {lane: 'l1'} : {})}))
  const save = (f, d) => writeFileSync(join(live, f), JSON.stringify(d)); mkdirSync(join(live, 'keeper'), {recursive: true}); save('vault/manifest.json', {items}); save('media.json', {items: []}); save('keeper/config.json', {deny: {phrases: ['Umbrella Corp']}})
  save('events.json', {run: {title: 'Make the search faster and nicer please', owner: 'Kim', tz: 'Australia/Brisbane', done}, chapters: [], events: [{title: 'Search asks once', summary: 'It waits 150 ms.'}]})
  save('pulse.json', {asOf: at(130), run: {start: at(0), ...(done ? {end: at(130)} : {}), state: done ? 'done' : 'running'}, you: [{id: 'y1', t: at(0), text: 'The search feels slow when I type quickly. Can you look at it?'}, {id: 'y2', t: at(60), text: 'Also, make it work on my phone!'}], pace: {phase: 'steady', low: 30, high: 200}, lanes: [{id: 'l0', name: 'Lead', lead: true, state: 'running', start: at(0)}, {id: 'l1', name: 'Search box', state: 'running', start: at(20)}, {id: 'l2', name: 'Tests', state: 'done', start: at(20), end: at(80)}]})
  save('front.json', {hero: {name: 'Quickfind', media: ['a004', 'a002'], headline: 'Search answers while you type', links: [{label: 'Try it', url: 'https://example.com/find/'}]}, lenses: ['interface', 'bug'],
    calls: [{id: 'y1', said: 'search feels slow when I type quickly', did: 'Answers now come in 140 ms instead of 820.', pushed: 'fixed', before: 'a001', after: 'a002'}, {id: 'y2', said: 'make it work on my phone', did: 'The box stays above the keyboard.', pushed: 'new', after: 'a003'}],
    blocks: [{id: 'why', type: 'hunt', title: 'Every key press asked the server again', suspects: [{text: 'The database is slow', verdict: 'cleared'}, {text: 'Every key press starts a search', verdict: 'cause'}], fix: 'It waits until you stop typing.'},
      {id: 'nums', type: 'numbers', title: 'Six times faster', items: [{label: 'Time to answer', from: 820, to: 140, unit: 'ms'}]}, {id: 'way', type: 'decision', title: 'Ask less often', options: [{label: 'A faster server'}, {label: 'Ask less often', chosen: true}], why: 'It helps on every server.'},
      {id: 'open', type: 'open', title: 'Not checked yet', items: [{text: 'A real phone', kind: 'unknown'}]}],
    ...(done ? {} : {outlook: {phase: 'finishing', low: 30, high: 90, at: at(120), why: 'One review is left.', advice: 'wrap', left: [{text: 'Merge the fix into the main branch', state: 'next'}], options: {run: {get: 'The second language too.'}, box: {minutes: 30, get: 'The fix and the review.'}, wrap: {get: 'The fix as it is.'}}}})})
}
before(() => { tmp = mkdtempSync(join(tmpdir(), 'run-film-test-')); run = join(tmp, 'run'); if (FF) record(run) })
after(() => rmSync(tmp, {recursive: true, force: true}))

describe('the plan', () => {
  const song = {grid: [[0, 0], [100, 50]]}
  test('time follows the words, and every scene starts on a bar', () => {
    const p = plan({scenes: [{type: 'open', title: 'One', media: 'x', say: 'Four short words here'}, {type: 'show', media: 'x', say: 'A caption that is a good deal longer than the first one was'}, {type: 'end', title: 'One', media: 'x'}]}, song)
    assert.deepEqual(p.wrong, []); assert.ok(p.scenes[1].d > p.scenes[0].d * .8); for (const s of p.scenes) assert.equal(s.from % 4, 0)
    for (const s of p.scenes) for (const v of Object.values(s.marks).flat()) assert.ok(v >= 0 && v <= s.d + 1e-6, `${s.type}: a mark at ${v} of ${s.d}`)
  })
  test('a song that drifts keeps its cuts on the beat', () => {
    const at = clock({grid: [[0, 1], [16, 9], [32, 18]]}); assert.equal(at(0), 1); assert.equal(at(8), 5); assert.equal(at(24), 13.5); assert.equal(at(40), 22.5)
  })
  test('says what is missing instead of drawing half a scene', () => {
    const p = plan({scenes: [{type: 'wipe', before: 'a'}, {type: 'hunt'}, {type: 'nope'}, {type: 'words', say: 'fine'}]}, song); assert.equal(p.wrong.length, 3); assert.match(p.wrong[0], /scene 1 \(wipe\) needs "before" and "after"/); assert.match(p.wrong[2], /no such type/)
  })
  test('refuses what would never end', () => {
    const wrong = scene => plan({scenes: [scene]}, song).wrong.join('\n'); assert.match(wrong({type: 'show', media: {id: 'a', rate: 0}, hear: true}), /"rate" of a is its speed, from 0\.1 to 8/); assert.match(wrong({type: 'words', say: 'x', hear: {id: 'b', rate: -1}}), /"rate" of b/); assert.match(wrong({type: 'wipe', pairs: [{before: 'a', after: {id: 'c', rate: 'fast'}}]}), /"rate" of c/)
    assert.match(wrong({type: 'show', media: {id: 'a', from: 4, stop: 2}}), /a stops before it starts/); assert.match(wrong({type: 'words', say: 'x', seconds: 0}), /"seconds" has to be more than 0/); assert.match(wrong({type: 'words', say: 'x', beats: -4}), /"beats" has to be/); assert.equal(wrong({type: 'show', media: {id: 'a', from: 2, stop: 2, rate: .5}}), '', 'a clip may stand still on one picture')
  })
  test('what is off is not in the film, and the lines of code are not files', () => {
    const p = plan({scenes: [{type: 'words', say: 'a'}, {type: 'words', say: 'b', off: true}]}, song); assert.equal(p.scenes.length, 1); assert.deepEqual(mediaOf({type: 'code', before: 'x()', after: 'y()'}), []); assert.deepEqual(mediaOf({type: 'wipe', before: 'x', after: {id: 'y', zoom: 2}}).map(m => m.id), ['x', 'y'])
  })
  test('sounds stay inside the film', () => {
    const p = plan({scenes: [{type: 'hunt', say: 'Why', suspects: [{text: 'one', verdict: 'cleared'}, {text: 'two', verdict: 'cause'}], fix: 'done'}, {type: 'road', start: at(0), now: at(60), low: 5, high: 50, next: ['Merge'], say: ['Soon']}, {type: 'end', title: 'x', media: 'm'}]}, song), c = cues(p, {})
    assert.ok(c.length > 5); for (const q of c) assert.ok(q.at >= 0 && q.at < p.seconds, `${q.play} at ${q.at}`); assert.equal(cues(p, {quiet: true}).length, 0)
  })
  test('every choice has the screen for itself, then all stand together', () => {
    const o = ['Let it run', 'Give it 30 minutes', 'Wrap up now'].map((title, i) => ({title, line: 'What you get for it in a few words.', media: 'a' + i})), s = plan({scenes: [{type: 'choices', options: o, say: 'Your call.'}]}, song).scenes[0], m = s.marks
    assert.equal(m.steps.length, 3); m.steps.forEach((v, i) => assert.ok((m.steps[i + 1] ?? m.board[0]) - v >= 1.9, `option ${i + 1} stands too short`)); assert.ok(s.d - m.board[0] >= 2.5); assert.ok(m.pick[0] > m.board[0]); assert.equal(s.look.length, 4)
    assert.equal(plan({scenes: [{type: 'choices', options: o.map(({title, line}) => ({title, line}))}]}, song).scenes[0].marks.board, undefined, 'without pictures they are rows')
  })
  test('the advice stands long enough to be read', () => {
    const o = ['Let it run', 'Give it 30 minutes', 'Wrap up now'].map((title, i) => ({title, line: 'What you get for it.', ...(i === 1 ? {pick: true} : {})})), s = plan({scenes: [{type: 'choices', options: o, say: 'Your call.'}]}, song).scenes[0]
    assert.ok(s.d - s.marks.pick[0] >= 2.5, `${s.d - s.marks.pick[0]} s`)
  })
  test('the name of a helper is as large as its place allows', async () => {
    globalThis.OffscreenCanvas ??= class { getContext() { return {} } }  // the kit makes one when it is loaded, and this needs none
    const {nameAt} = await engine('scenes.mjs')
    for (const wide of [1, 7, 12, 25]) for (let bar = 0; bar <= 620; bar += 10) {
      const n = nameAt(wide, bar, 620 - bar, 44), what = `${wide} wide, a bar of ${bar}: ${JSON.stringify(n)}`; assert.ok(n.size >= 30 && n.size <= 46, what)
      if (n.inside) assert.ok(n.size * wide <= bar - 90 + 1e-6, what); else assert.ok(n.size === 30 || n.size * wide <= 620 - bar - 34 + 1e-6, what)
    }
  })
  test('a ring gets a second of its own', () => { const d = spot => plan({scenes: [{type: 'wipe', before: 'a', after: {id: 'b', spot}, say: 'Now *green*'}]}, song).scenes[0].d; assert.ok(d([.5, .5]) > d()) })
  test('every scene type has a line in the guide', () => { const guide = readFileSync(join(SKILL, 'references/film-json.md'), 'utf8'); for (const k of Object.keys(SCENES)) assert.ok(guide.includes(`"type": "${k}"`), k) })
})

describe('the words', () => {
  test('a long note becomes a caption that can stand alone', () => {
    assert.equal(brief('It works now. The rest is a long story about many files.', 6), 'It works now.'); assert.ok(!/ …$/.test(brief('The menu never heard that the renderer was ready, so both of its buttons stayed dead for everybody who opened the file.', 12))); assert.ok(words(brief('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen', 12)) <= 13)
    assert.equal(brief('You got a timed platformer and a separate rhythm game, each with its own scoring.'), 'You got a timed platformer and a separate rhythm game, each with its own scoring.', 'a whole sentence of a few words more is better than a cut one')
    assert.equal(brief('Earlier today, 1 of 6 street checks, 2 of 20 place checks and 1 of 23 bridge checks were failing.', 9), 'Earlier today, 1 of 6 street checks …', 'an enumeration that lost its verb is marked')
    assert.equal(lift('It hung from 04:14 until 08:58.'), 'It hung from 04:14 *until 08:58*.'); assert.equal(lift('A 20.8-second promo is ready'), 'A *20.8-second promo* is ready'); assert.equal(words('each with its *own scoring*.'), 5)
  })
  test('one thing per caption gets the colour', () => { assert.equal(lift('Answers come in 140 ms now'), 'Answers come in *140 ms* now'); assert.equal(lift('The newest builder is 1 h 42 min in.'), 'The newest builder is *1 h 42 min* in.'); assert.equal(lift('The button moved out of the way.'), 'The button moved out of *the way*.'); assert.equal(lift('Keep *mine*'), 'Keep *mine*') })
  test('a label never ends in the middle of a thought', () => { assert.equal(short('Merge everything into the preview and test it', 4), 'Merge everything'); assert.equal(short('Merge the fix into the main branch'), 'Merge the fix'); assert.equal(short('Try it on a real phone'), 'Try it on a real phone') })
})

describe('the draft', {skip: !FF && 'needs ffmpeg'}, () => {
  test('a finished run becomes a recap', () => {
    const r = film(['new', run, '--out', join(tmp, 'recap')]), f = json(join(tmp, 'recap/film.json')), kinds = f.scenes.filter(s => !s.off).map(s => s.type)
    assert.equal(f.kind, 'recap'); assert.equal(f.title, 'Quickfind'); assert.equal(kinds[0], 'open'); assert.equal(kinds.at(-1), 'end'); for (const k of ['wipe', 'hunt', 'list']) assert.ok(kinds.includes(k), k + ' in ' + kinds)
    assert.equal(f.zone, 600); assert.equal(f.look.frame, 'card'); assert.equal(f.scenes.at(-1).url, 'example.com/find'); assert.match(r.stdout, /the numbers are in the record/); assert.ok(existsSync(join(tmp, 'recap/media/a002.png')))
    assert.equal(film(['new', run, '--out', join(tmp, 'recap')], {ok: false}).status, 1, 'does not overwrite somebody\'s edits')
  })
  test('a running one shows the road and the choices, and how old its facts are', () => {
    const live = join(tmp, 'running'); record(live, {done: false}); film(['new', live]); const f = json(join(live, 'film/film.json')), on = f.scenes.filter(s => !s.off), road = on.find(s => s.type === 'road'), choices = on.at(-1)
    assert.equal(f.kind, 'so-far'); assert.equal(f.asOf, at(130)); assert.equal(road.low, 20, 'ten minutes have passed since the range was written'); assert.equal(road.high, 80); assert.deepEqual(road.lanes.map(l => l.name), ['Search box']); assert.match(road.say[0], /Finishing up/); assert.deepEqual(road.next, ['Merge the fix'])
    assert.equal(choices.type, 'choices'); assert.deepEqual(choices.options.map(o => o.title), ['Let it run', 'Give it 30 minutes', 'Wrap up now']); assert.ok(choices.options[2].pick)
    assert.equal(on[0].tag, 'Being built', 'the clip comes from a helper that still works'); assert.equal(on.at(-3).type, 'list', 'what is open comes right before the road'); assert.equal(on.at(-3).items[0].text, 'A real phone')
    const p = json(join(live, 'live/pulse.json')); p.asOf = at(140); writeFileSync(join(live, 'live/pulse.json'), JSON.stringify(p)); f.scenes[0].say = ['My *own* words']; road.lanes[0].name = 'The box'; p.lanes.push({id: 'l3', name: 'Second language', state: 'running', start: at(135)}, {id: 'l4', name: 'Taken out', state: 'running', start: at(30)}); writeFileSync(join(live, 'live/pulse.json'), JSON.stringify(p)); writeFileSync(join(live, 'film/film.json'), JSON.stringify(f)); film(['refresh', join(live, 'film')])
    const g = json(join(live, 'film/film.json')); assert.equal(g.asOf, at(140)); assert.equal(g.scenes.find(s => s.type === 'road').low, 10); assert.deepEqual(g.scenes[0].say, ['My *own* words'])
    assert.deepEqual(g.scenes.find(s => s.type === 'road').lanes.map(l => l.name), ['The box', 'Second language'], 'names stay, new lanes come in, what was taken out stays out')
    // The range has gone: the old one would now end before the facts begin.
    const front = join(live, 'live/front.json'), was = json(front), pace = p.pace, again = (more, range) => { writeFileSync(join(live, 'live/pulse.json'), JSON.stringify({...p, asOf: at(320), pace: range})); writeFileSync(front, JSON.stringify({...was, outlook: undefined})); if (more) writeFileSync(join(live, 'film/film.json'), JSON.stringify(more)); const out = film(['refresh', join(live, 'film')]).stdout; return [json(join(live, 'film/film.json')).scenes.find(s => s.type === 'road'), out] }
    const [gone, said] = again(null, {phase: 'steady'}); assert.equal(gone.off, 'the record has no range'); assert.match(said, /LOOK.*the road, is off/); assert.equal(gone.lanes[0].name, 'The box'); const [back] = again(null, pace); assert.equal(back.off, undefined); assert.deepEqual([back.low, back.high, back.now], [30, 200, at(320)])
    const mine = json(join(live, 'film/film.json')); mine.scenes.find(s => s.type === 'road').off = true; assert.equal(again(mine, pace)[0].off, true, 'what the maker switched off stays off')
  })
  test('the clock agrees with the words', () => {
    const live = join(tmp, 'later'); record(live); const p = join(live, 'live/front.json'), d = json(p); d.calls[1].did = 'The box stays above the keyboard, 20 minutes later.'; writeFileSync(p, JSON.stringify(d)); film(['new', live])
    assert.equal(json(join(live, 'film/film.json')).scenes.find(s => s.from === 'y2').until, new Date(at(80)).toISOString())
  })
  test('an outlook that has run out gives way to the recorder', () => {
    const r = {events: {run: {title: 'x'}}, media: {}, front: {outlook: {phase: 'finishing', low: 10, high: 30, at: at(0), why: 'One review is left.', advice: 'wrap', left: [{text: 'Merge the fix', state: 'next'}], options: {run: {get: 'All of it.'}, wrap: {get: 'What works.'}}}}, pulse: {asOf: at(180), pace: {phase: 'building', low: 90, high: 180}, run: {start: at(-60), state: 'running'}}}
    let a = ahead(r); assert.deepEqual([a.low, a.high], [90, 180]); const {film: f, notes} = draft(r), road = f.scenes.find(s => s.type === 'road'), text = JSON.stringify(f.scenes); assert.match(road.say[0], /Still building/); assert.equal(road.next, undefined); assert.doesNotMatch(text, /One review is left|"pick"/); assert.match(notes.join(), /has run out.*180 minutes/)
    r.pulse.asOf = at(15); a = ahead(r); assert.deepEqual([a.low, a.high], [5, 15], 'one that still holds counts, less the time that passed')
  })
  test('starting over keeps the film.json of before', () => {
    const f = join(tmp, 'over'); film(['new', run, '--out', f]); const d = json(join(f, 'film.json')); d.title = 'Mine'; writeFileSync(join(f, 'film.json'), JSON.stringify(d)); film(['new', run, '--out', f, '--force'])
    const old = readdirSync(f).filter(n => n.startsWith('film-before-')); assert.equal(old.length, 1); assert.equal(json(join(f, old[0])).title, 'Mine'); assert.equal(json(join(f, 'film.json')).title, 'Quickfind')
  })
  test('a folder with a list of somebody else is left alone', () => {
    const f = join(tmp, 'theirs'); mkdirSync(f); writeFileSync(join(f, 'media.json'), '["mine"]'); const r = film(['new', run, '--out', f], {ok: false}); assert.equal(r.status, 1); assert.match(r.stderr, /holds a media\.json but no film\.json/); assert.deepEqual(readdirSync(f), ['media.json']); assert.equal(readFileSync(join(f, 'media.json'), 'utf8'), '["mine"]')
  })
  test('a folder that is no run says what to do', () => { const r = film(['new', tmp], {ok: false}); assert.equal(r.status, 1); assert.match(r.stderr, /not a run folder/); assert.ok(!r.stderr.includes('at record')) })
})

describe('the checks', () => {
  const look = (scenes, more = {}, opts) => { const f = {scenes, media: {}, ...more}; return words_(f, plan(f, {grid: [[0, 0], [100, 50]]}), null, opts).look.join('\n') }
  test('find what must stay private', () => {
    assert.match(look([{type: 'words', say: 'Write to kim@example.org'}]), /e-mail/); assert.match(look([{type: 'words', say: ['See ' + ['', 'Users', 'kim', 'notes'].join('/')]}]), /path/); assert.match(look([{type: 'words', say: 'Umbrella Corp was happy'}], {}, {deny: ['umbrella corp']}), /1 word of your private list/)
    assert.doesNotMatch(look([{type: 'words', say: 'Umbrella Corp was happy'}], {}, {deny: ['umbrella corp']}), /Umbrella/i, 'and does not repeat it'); assert.equal(look([{type: 'words', say: 'All of it is *fine*'}]), '')
  })
  test('find captions nobody can read', () => { assert.match(look([{type: 'words', say: 'far too many words for one single caption that stands for only a very short time', seconds: 1.5}]), /too fast to read/); assert.match(look([{type: 'words', say: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen'}]), /too many for one caption/); assert.match(look([{type: 'words', say: 'It stops in the …'}]), /middle of a sentence/) })
  test('compare the film with the record', () => {
    const r = {front: {hero: {links: [{url: 'https://example.com'}]}, blocks: [{type: 'open', items: [{text: 'Nobody tried a real phone', kind: 'unknown'}]}]}, pulse: {you: [{id: 'y1', text: 'Please make the bell come back, and (if you can) louder!'}], lanes: [{id: 'l1', name: 'Bell', state: 'running'}]}, events: {}, media: {a1: {lane: 'l1'}, a2: {lane: 'l0'}}}
    const see = (scenes, more) => { const f = {scenes, media: {}, ...more}; return words_(f, plan(f, null), r).look.join('\n') }, open = {type: 'list', items: [{text: 'A real phone', kind: 'unknown'}], say: 'Still open'}, end = {type: 'end', title: 'Bell', media: 'a2', url: 'example.com'}
    assert.match(see([{type: 'words', asked: {text: 'make the bell louder', who: 'Kim'}, say: 'It is'}, open, end]), /not Kim's exact words: "make the bell louder"/); assert.equal(see([{type: 'words', asked: {text: 'make the bell come back [...] louder'}, say: 'It is'}, open, end]), '')
    assert.match(see([{type: 'words', say: 'All good'}, end]), /1 open point and the film names none.*real phone/); assert.match(see([{type: 'words', say: 'All good'}, open]), /where to find the result/)
    const so = {asOf: new Date().toISOString()}, road = {type: 'road', now: so.asOf, low: 5, high: 9, say: 'Soon'}; assert.match(see([{type: 'show', media: 'a1', say: 'New'}, open, road], so), /a1 is from "Bell", still at work/); assert.equal(see([{type: 'show', media: 'a1', tag: 'Being built', say: 'New'}, {type: 'show', media: 'a2', say: 'Old'}, open, road], so), '')
    assert.match(look([{type: 'hunt', suspects: [{text: 'x', verdict: 'cause'}], say: 'Why'}]), /one suspect/)
    r.pulse.run = {state: 'done', stopped: 'usage limit'}; assert.match(see([open, end]), /broke off \(usage limit\) and the film does not say so/); assert.equal(see([open, {type: 'words', say: 'Then the plan *ran out*'}, end]), '')
  })
  test('every string of a scene counts, also between stars and in a scene of its own', () => {
    const deny = {deny: ['umbrella corp', 'Zed']}, hit = scene => assert.match(look([scene], {}, deny), /1 word of your private list is in scene 1/, JSON.stringify(scene))
    hit({type: 'words', asked: {text: 'make it red', who: 'Umbrella Corp'}, say: 'It is'}); hit({type: 'words', say: 'For Umbrella *Corp* it is'}); hit({type: 'words', say: 'Umbrella|Corp'})
    hit({type: 'choices', options: [{title: 'Go on', line: 'All', short: 'For Umbrella Corp'}, {title: 'Stop'}]}); hit({type: 'flow', nodes: [{id: 'a', label: 'Box', group: 'Umbrella Corp'}, {id: 'b', label: 'Cache'}]}); hit({type: 'fork', options: [{label: 'One', note: 'as Umbrella Corp wants'}, {label: 'Two'}]})
    hit({type: 'trend', unit: 'Umbrella Corp points', points: [{x: 'Mon', y: 1}, {x: 'Tue', y: 2}]}); hit({type: 'listen', after: 'a', labels: ['Umbrella Corp'], say: 'x'}); hit({type: 'words', say: 'Ask Zed'}); assert.match(look([{type: 'wall', deep: [{er: {still: 'Umbrella Corp'}}], seconds: 3}], {own: 'x.mjs'}, deny), /private list/)
    assert.equal(look([{type: 'words', say: 'It was zedified, not by a corp'}], {}, deny), '', 'three letters have to stand alone'); assert.match(look([{type: 'words', say: 'fine'}], {title: 'Umbrella Corp'}, deny), /in the title/)
    const f = join(tmp, 'module'), see = () => look([{type: 'words', say: 'fine'}], {own: 'x.mjs'}, {...deny, folder: f}); mkdirSync(join(f, 'data/deep'), {recursive: true}); writeFileSync(join(f, 'x.mjs'), "import who from '/film/data/deep/label.mjs'"); assert.equal(see(), '')
    writeFileSync(join(f, 'data/deep/label.mjs'), "export default 'Umbrella Corp'"); assert.match(see(), /in data.deep.label\.mjs/); writeFileSync(join(f, 'data/deep/label.mjs'), "export default 'kim@example.org'"); assert.match(see(), /label\.mjs shows an e-mail address/); writeFileSync(join(f, 'data/deep/label.mjs'), "export default 'M0 120 340 560 780 900'"); assert.equal(see(), '', 'the points of a drawing are no phone number')
    for (const spelled of ['Umbrella\\x20Corp', '\\u0055mbrella Corp', '\\u{55}mbrella Corp', 'Umbr\\ella Corp', 'Umbrella \\\nCorp']) { writeFileSync(join(f, 'data/deep/label.mjs'), `export default '${spelled}'`); assert.match(see(), /private list is in data.deep.label\.mjs/, spelled) }
    writeFileSync(join(f, 'data/deep/label.mjs'), "export default 'O\\'Connor and ACME\\\\Sam'"); for (const name of ["O'Connor", 'ACME\\Sam']) assert.match(look([{type: 'words', say: 'fine'}], {own: 'x.mjs'}, {deny: [name], folder: f}), /1 word of your private list/, name)
    const web = 'https://example.org/%C3%85se', her = {deny: ['Åse']}; writeFileSync(join(f, 'data/deep/label.mjs'), `export default '${web}'`); assert.match(look([{type: 'words', say: 'fine'}], {own: 'x.mjs'}, {...her, folder: f}), /private list is in data.deep.label\.mjs/); assert.match(look([{type: 'words', say: 'fine'}], {title: web}, her), /private list is in the title/); assert.match(shown_([[1, web]], her.deny).join(), /private list is in scene 1/)
  })
  test('a private word is found inside a longer name', () => {
    const hit = (text, deny) => /private list/.test(look([{type: 'words', say: text}], {}, {deny: [deny]})), yes = [['loadFoxCorp now', 'fox'], ['XMLFox now', 'fox'], ['my_fox now', 'fox'], ['fox2 now', 'fox'], ["the fox's den", 'Fox'], ['foxglove', 'foxg'], ['a blue-fox', 'Blue Fox'], ['BlueFoxes run', 'blue fox'], ['Ärger', 'ärge'], ['about 4711.', '4711'], ['C++ now', 'c++'],
      ['A\u030ase wants it', 'Åse'], ['Åse wants it', 'A\u030ase'], ['ac\u200bme now', 'Acme'], ['ac\u2066me\u2069 now', 'Acme'], ['a\u3164c\u{e0061}me now', 'Acme'], ['ＡＣＭＥ now', 'acme'], ['see example.org/%C3%85se', 'åse'], ['STRASSE 4', 'straße'], ['ACME\\Sam wrote', 'ACME\\Sam'], ['in C:\\Work\\Demo', 'C:\\Work\\Demo'], ['H&M now', 'h&m'], ['a [x] now', '[x]'], ['loadACMEData', 'acme'],
      ['ABC™ now', 'ABC'], ['ABC℠ now', 'abc'], ['ABCⓇ now', 'ABC'], ['ＡＢＣ™ now', 'abc'], ['ⒶⓒⓜⒺ now', 'Acme'], ['ACME™ now', 'AcmeTM'], ['ABC² now', 'abc'], ['50% off, see example.org/%C3%85se', 'åse']], no = [['ABCD™ now', 'abc'], ['fine now', 'ACME\\Sam'], ['firefox now', 'fox'], ['foxes now', 'fox'], ['about 14711', '4711'], ['Plan C now', 'c++'], ['fine', '--']]
    for (const [text, word] of yes) assert.ok(hit(text, word), `"${word}" is in "${text}"`); for (const [text, word] of no) assert.ok(!hit(text, word), `"${word}" is not in "${text}"`)
  })
  test('a list of private words that is not there stops the work', {skip: !FF && 'needs ffmpeg'}, () => {
    const f = join(tmp, 'listed'), words = join(tmp, 'words.txt'), all = () => readdirSync(f, {recursive: true}).sort().map(n => [n, statSync(join(f, n)).mtimeMs]); film(['new', run, '--out', f]); rmSync(join(f, 'out'), {recursive: true}); rmSync(join(f, 'media'), {recursive: true}); const were = all()
    for (const [command, ...more] of [['plan'], ['board'], ['still', '--at', '1'], ['sheet', 'a004'], ['look'], ['render'], ['sound'], ['refresh']]) for (const list of [['--words', join(tmp, 'gone.txt')], ['--words']]) { const r = film([command, f, ...more, ...list], {ok: false}); assert.equal(r.status, 1, command); assert.match(r.stderr, /--words/, command); assert.deepEqual(all(), were, `${command} made something`) }
    writeFileSync(words, '# mine\nQuickfind\n'); assert.match(film(['plan', f, '--words', words]).stdout, /1 word of your private list is in the title, scene 1/)
    writeFileSync(words, '\ufeff# mine\n- Quickfind\n\u200b\n---\n-\n* nowhere in it\n'); const bullets = film(['plan', f, '--words', words]).stdout; assert.match(bullets, /1 word of your private list is in the title, scene 1/); writeFileSync(words, '- nowhere in it\n-\n'); assert.match(film(['plan', f, '--words', words]).stdout, /none of your 2 private words/, 'one of them is on the list of the run'); writeFileSync(words, '- Quick™find®\n'); assert.match(film(['plan', f, '--words', words]).stdout, /1 word of your private list is in the title, scene 1/, 'a listed name counts without its sign')
    writeFileSync(words, Buffer.from([0x41, 0x63, 0x6d, 0xe9, 0x0a])); const latin = film(['plan', f, '--words', words], {ok: false}); assert.equal(latin.status, 1); assert.match(latin.stderr, /cannot be read as UTF-8 text.*knows what must stay out/)
    const own = join(tmp, 'denied'); record(own); writeFileSync(join(own, 'live/keeper/config.json'), JSON.stringify({deny: {wordsFile: join(tmp, 'gone.txt')}})); const r = film(['new', own], {ok: false}); assert.equal(r.status, 1); assert.match(r.stderr, /knows what must stay out/); assert.ok(!existsSync(join(own, 'film')))
  })
  test('a quote is whole words out of one message', () => {
    const r = {front: {}, pulse: {you: [{t: at(0), text: 'Unsafe to release today, so wait.'}, {t: at(9), text: "It is not ready yet. Don't ship it, and make the bell louder."}]}, events: {}, media: {}}, see = text => { const f = {scenes: [{type: 'words', asked: {text, who: 'Kim'}, say: 'Done'}], media: {}}; return words_(f, plan(f, null), r).look.join('\n') }
    assert.match(see('safe to release today'), /not Kim's exact words/); assert.match(see('so wait … ready yet'), /not in one message/); assert.match(see('ready yet'), /wrote "not".*opposite/); assert.match(see('ship it'), /wrote "don t"/); assert.equal(see('Unsafe to release today'), ''); assert.equal(see('make the bell louder'), '')
  })
  test('the ends of a range may be said as times of day, also rounded', () => {
    const now = '2026-11-20T09:07:40Z', r = {front: {}, pulse: {asOf: now, pace: {low: 50, high: 120}}, events: {}, media: {}}, see = (say, more = [], record = r) => { const f = {asOf: now, zone: 600, scenes: [...more, {type: 'words', say}], media: {}}; return words_(f, plan(f, null), record).look.filter(l => /not in the record|nobody checked its numbers/.test(l)).join('\n') }
    for (const say of ['Guess: 19:57 to 21:07', 'Between 8 and 9 pm', 'Between 8 pm and 9:10 pm']) assert.equal(see(say), '', say)
    assert.match(see('Done by 10 pm'), /10 pm/); assert.equal(see('Done by 10 pm', [{type: 'road', now, low: 50, high: 172, say: 'Soon'}]), '', 'the road of this film says so'); assert.match(see('Done by 9 pm', [], null), /9 pm/)
  })
  test('a number needs the record, a time stamp is no number', () => {
    const r = {front: {asOf: '2026-11-20T09:36:47Z', blocks: [{items: [{from: 24, to: 27}]}], note: 'It took 20.83 s and 1,204 tries, id 5e1f0c2a-77aa-4474-8b3d-9c0de1f2a3b4.'}, pulse: {asOf: at(130), run: {start: at(0)}}, events: {}, media: {}}, see = (...scenes) => { const f = {zone: 600, scenes, media: {}}; return words_(f, plan(f, null), r).look.join('\n') }
    assert.match(see({type: 'count', items: [{label: 'roofs', from: 24, to: 98765}]}), /98765 for "roofs"/); assert.match(see({type: 'trend', points: [{x: 'Mon', y: 24}, {x: 'Tue', y: 555}]}), /555 for "Tue"/); assert.match(see({type: 'list', items: [{text: 'All 47 passed', kind: 'done'}], say: 'x'}), /47 in/); for (const n of ['36 tests', '4474 tests', '2026 tests']) assert.match(see({type: 'words', say: n}), /not in the record/, n)
    assert.equal(see({type: 'count', items: [{label: 'roofs', from: 24, to: 27, of: 27}]}, {type: 'words', say: '1,204 tries in 20.8 s, about 21'}, {type: 'words', say: 'At 7:36 pm, after 2 h'}), ''); assert.match(see({type: 'words', say: 'At 7:40 pm'}), /7:40 pm/)
  })
  test('a number counts on a label, with its unit, and as a whole', () => {
    const r = {front: {note: 'From 820 ms to 140 ms in 28,479 steps, 2 million rows, 3.6 s, 17 h 42 min, about 3 %.'}, pulse: {beat: {lanes: {lead: [47, 5, 6]}}}, events: {}, media: {}}, see = (scene, record = r) => { const f = {scenes: [scene], media: {}}, got = words_(f, plan(f, null), record); return [got.look.join('\n'), got.ok.join('\n')] }, wipe = (...labels) => ({type: 'wipe', before: 'a', after: 'b', labels}), say = t => ({type: 'words', say: t}), unit = (from, to, u) => ({type: 'count', items: [{label: 'load', from, to, unit: u}]}), odd = /not in the record/
    for (const good of [wipe('820 ms', '140 ms'), wipe('Version 7', 'Version 8 (new)'), wipe('v7', 'Round 14'), say('2 million rows in 28k steps'), say('It ran for 17 h 42 min'), say('2 bells in 1 game'), say('It took 3.6 s, or 3 %'), unit(3.6, 2, undefined), say('0 bugs, 1 idea, 2 A/B tests and 2 people'), {type: 'count', items: [{label: 'Version 7', from: 820, to: 140, unit: 'ms'}]}, {type: 'trend', points: [{x: 'Week 47', y: 820}, {x: 'Week 48', y: 140}]}, {type: 'open', title: 'Release 9', media: 'a'}, {type: 'show', media: 'a', tag: 'Beta 5'}]) { const [look, ok] = see(good); assert.doesNotMatch(look, odd, JSON.stringify(good)); assert.match(ok, /the numbers are in the record \(a plain 0, 1 or 2 is not looked at\)/) }
    for (const [bad, text] of [[wipe('900 ms', '140 ms'), '900 in'], [wipe('Before', '15 % less'), '15 in'], [{type: 'grow', frames: [{media: 'a', label: '30 fps'}, {media: 'b', label: 'Version 9'}]}, '30 in'], [say('9 million rows'), '9 million in'], [say('Now 2× faster'), '2 in'], [say('0.4 s'), '0.4 in'], [say('47 times faster'), '47 in'], [say('1.2 billion'), '1.2 billion in'], [unit(3.6, 1, 's'), '1 for "load"'], [unit(1.5, 1, undefined), '1.5 for "load"'], [say('It ran for 9 h 5 min'), '545 in'],
      ...['It costs $2', 'US$ 1 a day', 'EUR 2 more', '2 € less', 'at 2 GHz', '1 kg lighter', 'a 2-minute build', '1 TB of logs', '0 mm apart', 'saved 2 dollars'].map(t => [say(t), `${t.match(/\d/)[0]} in`]), [wipe('Build 900 ms', '140 ms'), '900 in'], ...[['Build 9 million rows', '9 million'], ['Build 9M rows', '9M'], ['Release 4 dozen fixes', '4 dozen'], ['Build 900 milliseconds', '900'], ['Try 7 kilobytes', '7'], ['Step 9 Gigahertz', '9']].map(([t, n]) => [wipe(t, '140 ms'), `${n} in`]), [{type: 'count', items: [{label: 'Version 7 in 47 s', to: 140}]}, '47 in'], [say('We are at version 7'), '7 in']]) { const [look, ok] = see(bad); assert.match(look, odd, JSON.stringify(bad)); assert.ok(look.includes(text), `${text}: ${look}`); assert.doesNotMatch(ok, /in the record/) }
    for (const scene of [wipe('820 ms', '140 ms'), say('2 million rows')]) assert.match(see(scene, null)[0], /nobody checked its numbers/)
  })
  test('words over code and quotes that nobody can check are not waved through', () => {
    const r = {front: {}, pulse: {you: []}, events: {}, media: {}}, see = (scene, record = r) => { const f = {scenes: [scene], media: {}}, got = words_(f, plan(f, null), record); return [got.look.join('\n'), got.ok.join('\n')] }
    const [code] = see({type: 'code', file: 'v7.ts', before: 'wait(150)', after: 'wait(77)', say: '98765 requests saved'}); assert.match(code, /98765 in "98765 requests saved"/); assert.doesNotMatch(code, /\b(77|150|7)\b/, 'the lines themselves are what they are')
    const quote = {type: 'words', asked: {text: 'make it purple'}, say: 'Done'}; assert.match(see(quote)[0], /the record holds no messages.*scene 1 "make it purple"/); assert.match(see(quote, null)[0], /no record stands behind this film.*make it purple/)
    const [bare, fine] = see({type: 'words', say: '47 times faster'}, null); assert.match(bare, /nobody checked its numbers.*47/); assert.doesNotMatch(fine, /in the record/)
  })
  test('a range that counts from another moment than the facts is pointed out', () => {
    const now = new Date().toISOString(), see = road => { const f = {asOf: now, scenes: [{type: 'road', low: 5, high: 30, say: 'Soon', ...road}], media: {}}; return words_(f, plan(f, null), null).look.join('\n') }; assert.match(see({now: new Date(Date.now() - 3 * 36e5).toISOString()}), /another moment than the facts/); assert.doesNotMatch(see({now}), /another moment/)
    const r = {front: {}, pulse: {asOf: now, pace: {low: 30, high: 200}}, events: {}, media: {}}, told = (low, high) => { const f = {asOf: now, scenes: [{type: 'road', now, low, high, say: 'Soon'}], media: {}}; return words_(f, plan(f, null), r).look.join('\n') }; assert.match(told(5, 10), /it says 5 to 10 minutes, and the record says 30 to 200/); assert.doesNotMatch(told(30, 200), /the record says/)
  })
  test('ask for proof of a number', () => { const f = {scenes: [{type: 'words', say: 'It is 47 times faster'}], media: {}}, r = {front: {a: 'took 12 s'}, pulse: {}, events: {}}; assert.match(words_(f, plan(f, null), r).look.join(), /not in the record.*47/) })
})

describe('what is bundled', () => {
  test('sounds are CC0 recordings with a source', () => { const s = json(join(SKILL, 'assets/sounds/sounds.json')), credits = readFileSync(join(SKILL, 'assets/CREDITS.md'), 'utf8'); for (const [k, v] of Object.entries(s)) { assert.ok(existsSync(join(SKILL, 'assets/sounds', v.file)), k); assert.equal(v.licence, 'CC0'); for (const f of v.from) assert.ok(credits.includes(f.page), `${k}: ${f.page}`) } assert.equal(readdirSync(join(SKILL, 'assets/sounds')).length, Object.keys(s).length + 1) })
  test('a sound that a listener found too much is turned down', () => { const s = json(join(SKILL, 'assets/sounds/sounds.json')); for (const k of ['confirm', 'whoosh-big', 'shutter']) assert.ok(s[k].trim < 0, k); for (const k of Object.keys(s)) assert.ok((s[k].trim ?? 0) <= 0 && (s[k].trim ?? 0) > -15, k) })
  test('every automatic sound exists', () => { const s = json(join(SKILL, 'assets/sounds/sounds.json')), used = [...readFileSync(join(SKILL, 'scripts/engine/plan.mjs'), 'utf8').matchAll(/put\((?:[^'()]*\? )?'([\w-]+)'(?: : '([\w-]+)')?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean); assert.ok(used.length > 10); for (const u of used) assert.ok(s[u], u) })
  test('music has a beat grid that goes forward', () => { for (const k of ['drive', 'warm']) { const m = music({music: k}); assert.ok(existsSync(m.file)); m.grid.forEach((g, i, all) => i && assert.ok(g[0] > all[i - 1][0] && g[1] > all[i - 1][1])) } })
  test('fonts come with their licence', () => { for (const f of ['Bricolage-Grotesque', 'JetBrains-Mono']) assert.match(readFileSync(join(SKILL, `assets/fonts/OFL-${f}.txt`), 'utf8'), /SIL Open Font License/i) })
  test('a copy that somebody changed here stays, and is measured again', {skip: !FF && 'needs ffmpeg'}, () => {
    const d = join(tmp, 'changed'), src = join(tmp, 'changed-src.png'), f = {scenes: [{type: 'show', media: src}]}; mkdirSync(d, {recursive: true}); make(src, '-f', 'lavfi', '-i', 'color=red:s=320x180', '-frames:v', '1')
    const one = gather(f, d, null).table, [m] = Object.values(one); make(join(d, m.file), '-f', 'lavfi', '-i', 'color=blue:s=640x360', '-frames:v', '1')
    const [again] = Object.values(gather(f, d, null, one).table); assert.deepEqual([again.file, again.w, again.h], [m.file, 640, 360])
  })
  test('what has ended has no time left, and a range counts from its own moment when nothing was recorded', () => {
    const r = {front: {outlook: {low: 20, high: 90, at: at(0)}}, pulse: {run: {start: at(-60), state: 'running'}}, events: {}}
    assert.equal(ahead(r).now, at(0)); assert.equal(ahead({...r, pulse: {run: {...r.pulse.run, state: 'done'}}}), null)
  })
  test('a clip that was made again is measured again', {skip: !FF && 'needs ffmpeg'}, () => {
    const f = join(tmp, 'again'), clip = d => make(join(f, 'page.mp4'), '-f', 'lavfi', '-i', `color=c=blue:s=64x36:r=30:d=${d}`, '-pix_fmt', 'yuv420p'), film = {scenes: [{type: 'show', media: 'page.mp4'}]}; mkdirSync(f)
    clip(1); const one = gather(film, f, null, {}); assert.equal(one.table['page.mp4'].sec, 1); assert.deepEqual(gather(film, f, null, one.table).table, one.table)
    clip(2); assert.equal(gather(film, f, null, one.table).table['page.mp4'].sec, 2)
  })
  test('half files that a killed command left go after ten minutes, other files never', () => {
    const f = join(tmp, 'halves'), put = (n, age) => { writeFileSync(join(f, n), 'x'); utimesSync(join(f, n), new Date(Date.now() - age * 6e4), new Date(Date.now() - age * 6e4)) }; mkdirSync(f); put('film.part-0123abcd.mp4', 30); put('film.part-89abcdef.mp4', 2); put('film.part-one.mp4', 900); put('film.part-0123abcd.jpg', 900); put('my film.part-0123abcd.mp4', 900)
    whole(join(f, 'film.mp4'), next => writeFileSync(next, 'whole')); assert.deepEqual(readdirSync(f).sort(), ['film.mp4', 'film.part-0123abcd.jpg', 'film.part-89abcdef.mp4', 'film.part-one.mp4', 'my film.part-0123abcd.mp4']); assert.throws(() => whole(join(f, 'none/film.mp4'), next => writeFileSync(next, 'x')), /ENOENT/)
  })
  test('a copy lands on nothing that was there before', {skip: !FF && 'needs ffmpeg'}, () => {
    const f = join(tmp, 'copies'), media = join(f, 'media'), film = {scenes: [{type: 'wipe', before: 'a001', after: 'a002'}]}, r = read(run), vault = join(run, 'live/vault/d1'); mkdirSync(media, {recursive: true})
    writeFileSync(join(media, 'a001.png'), 'a picture of my own'); writeFileSync(join(tmp, 'elsewhere.png'), 'somebody else'); symlinkSync(join(tmp, 'elsewhere.png'), join(media, 'a002.png'))
    const {table, wrong} = gather(film, f, r, {}); assert.deepEqual(wrong, []); assert.equal(readFileSync(join(media, 'a001.png'), 'utf8'), 'a picture of my own'); assert.equal(readFileSync(join(tmp, 'elsewhere.png'), 'utf8'), 'somebody else'); for (const [id, name] of [['a001', 'old.png'], ['a002', 'new.png']]) { assert.equal(table[id].file, `media/${id}-2.png`); assert.ok(readFileSync(join(f, table[id].file)).equals(readFileSync(join(vault, name)))) }
    assert.deepEqual(gather(film, f, r, table).table, table, 'its own copies are found again'); assert.equal(gather(film, f, r, {}).table.a001.file, 'media/a001-3.png', 'without the list nobody knows whose they are')
    // Somebody's own picture that looks the same as the source is not a copy of ours: when the source changes it stays.
    const twin = join(tmp, 'twin'), theirs = join(twin, 'media/p.png'), src = join(tmp, 'src'), rec = {run: src, media: {p: {path: join(src, 'p.png')}}}, scene = {scenes: [{type: 'show', media: 'p'}]}; mkdirSync(src); mkdirSync(join(twin, 'media'), {recursive: true}); for (const to of [theirs, rec.media.p.path]) copyFileSync(join(vault, 'old.png'), to)
    const start = gather(scene, twin, rec, {}).table; assert.equal(start.p.file, 'media/p-2.png'); copyFileSync(join(vault, 'new.png'), rec.media.p.path); utimesSync(rec.media.p.path, 1e9, 1e9); const then = gather(scene, twin, rec, start).table; assert.ok(readFileSync(theirs).equals(readFileSync(join(vault, 'old.png'))), 'their picture is as it was'); assert.equal(then.p.file, 'media/p-2.png'); assert.ok(readFileSync(join(twin, then.p.file)).equals(readFileSync(join(vault, 'new.png'))))
    // A copy that was edited here stays, also when its source changes.
    const page = join(tmp, 'page.png'), one = {scenes: [{type: 'show', media: page}]}; copyFileSync(join(vault, 'old.png'), page); const first = gather(one, f, null, {}).table, mine = join(f, first[page].file); writeFileSync(mine, 'edited by hand'); copyFileSync(join(vault, 'new.png'), page); const next = gather(one, f, null, first).table; assert.equal(readFileSync(mine, 'utf8'), 'edited by hand'); assert.notEqual(next[page].file, first[page].file)
    copyFileSync(join(vault, 'old.png'), page); assert.equal(gather(one, f, null, next).table[page].file, next[page].file, 'a copy that nobody touched is replaced')
    const away = join(tmp, 'away'); mkdirSync(join(tmp, 'outside')); mkdirSync(away); symlinkSync(join(tmp, 'outside'), join(away, 'media')); assert.throws(() => gather(film, away, r, {}), /leads out/); assert.deepEqual(readdirSync(join(tmp, 'outside')), [])
  })
  test('a record names files of its own run and nothing else', {skip: !FF && 'needs ffmpeg'}, () => {
    const odd = join(tmp, 'odd'); record(odd); copyFileSync(join(odd, 'live/vault/d1/old.png'), join(tmp, 'private.png')); symlinkSync(join(tmp, 'private.png'), join(odd, 'live/vault/d1/link.png'))
    const list = join(odd, 'live/vault/manifest.json'), d = json(list), one = d.items[0]; d.items.push({...one, id: '../../../out'}, {...one, id: 'a090', file: '../../../private.png'}, {...one, id: 'a091', file: 'd1/link.png'}, {...one, id: '__proto__'}); writeFileSync(list, JSON.stringify(d)); const r = read(odd), f = join(odd, 'film')
    assert.deepEqual(Object.keys(r.media).sort(), ['a001', 'a002', 'a003', 'a004', 'a005']); mkdirSync(f); for (const id of ['../../../out', 'a090', 'a091']) assert.match(gather({scenes: [{type: 'show', media: id}]}, f, r, {}).wrong.join(), /no picture, clip or sound/, id)
  })
  test('a clip sounds as it is seen', {skip: !FF && 'needs ffmpeg'}, () => {
    const seen = scene => heardIn(plan({scenes: [{type: 'words', say: 'x', beats: 4}, scene, {type: 'words', say: 'x', beats: 4}]}, {grid: [[0, 0], [100, 50]]}).scenes[1])
    const two = seen({type: 'show', media: ['a', 'b'], hear: true, beats: 8}); assert.deepEqual(two.map(h => [h.one.id, h.from, h.to]), [['a', 0, 2], ['b', 2, 4]], 'each one until the next cut'); const w = seen({type: 'wipe', before: 'a', after: 'b', hear: true, beats: 12, at: {turn: [6]}}), short = v => v.map(h => [h.one.id, h.from, h.to, h.past]); assert.deepEqual(short(w), [['a', 0, 3, 0], ['b', 3, 6, 3]], 'the new clip runs since the scene began')
    assert.deepEqual(short(seen({type: 'wipe', pairs: [{before: 'a', after: 'b'}, {before: 'c', after: 'd'}], hear: true, beats: 16, at: {turn: [4, 12]}})), [['a', 0, 2, 0], ['b', 2, 4, 2], ['c', 4, 6, 0], ['d', 6, 8, 2]]); assert.deepEqual(short(seen({type: 'grow', frames: [{media: 'a'}, {media: 'b'}], hear: true, beats: 12, at: {steps: [0, 6]}})), [['a', 0, 3, 0], ['b', 3, 6, 0]])
    assert.deepEqual(short(seen({type: 'pair', left: 'a', right: 'b', hear: true, beats: 12, at: {turn: [4]}})), [['b', 2, 6, 2]]); assert.deepEqual(short(seen({type: 'open', title: 'x', media: 'a', hear: true, beats: 8})), [['a', 0, 4, 0]]); assert.deepEqual(seen({type: 'count', items: [{label: 'x', to: 1}], hear: true}), [])
    for (const type of ['open', 'end']) { const p = more => plan({hero: {id: 'a', zoom: 2, from: 3, ...more}, scenes: [{type, title: 'x', hear: true, beats: 8}, {type: 'show', media: 'b', off: true}]}, {grid: [[0, 0], [100, 50]]}), [one] = heardIn(p().scenes[0]); assert.deepEqual([one.one.id, one.one.from, one.one.zoom, one.from], ['a', 3, undefined, 0], `${type} without a picture of its own shows the hero, and sounds like it`); assert.match(p({rate: 0}).wrong.join(), /"rate" of a is its speed/) }
    // One second of a tone after two seconds of nothing: at half speed it comes after four and lasts two.
    const f = join(tmp, 'heard'); mkdirSync(f); make(join(f, 'beep.mp4'), '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=6', '-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*600*t)*between(t,2,3)':d=6:s=48000", '-pix_fmt', 'yuv420p', '-shortest')
    const loud = more => { const film = {music: false, quiet: true, scenes: [{type: 'show', media: {id: 'beep.mp4', ...more}, hear: true, seconds: 8}]}; film.media = gather(film, f, null, {}).table; const got = mix({film, plan: plan(film, null), cues: [], song: null, folder: f, out: join(f, 'mix.wav')}); if (!got) return []; const d = ff(['-v', 'error', '-i', got.file, '-ac', '1', '-ar', '1000', '-f', 'f32le', '-'], {raw: true}), on = []; for (let i = 0; i < d.length / 4; i += 250) { let q = 0; for (let k = i; k < Math.min(d.length / 4, i + 250); k++) q = Math.max(q, Math.abs(d.readFloatLE(4 * k))); if (q > .02) on.push(i / 1000) } return on }
    const slow = loud({rate: .5}); assert.ok(slow[0] >= 3.75 && slow[0] <= 4.25 && slow.at(-1) >= 5.5 && slow.at(-1) <= 6.25, `half speed: ${slow}`); const plain = loud({}); assert.ok(plain[0] >= 1.75 && plain.at(-1) <= 3.25, `full speed: ${plain}`); assert.deepEqual(loud({stop: 1.5}), [], 'after its stop the picture stands and is silent')
    const film = {music: false, sounds: {ping: {file: 'beep.mp4'}}, scenes: [{type: 'words', say: 'x', seconds: 5, sounds: [{play: 'ping', second: 1}]}], media: {}}, p = plan(film, null); assert.ok(mix({film, plan: p, cues: cues(p, film), song: null, folder: f, out: join(f, 'ping.wav')}).effects === 1, 'an effect of its own lies in the film folder')
    // A scene that was to be heard and has nothing says so.
    const mute = scene => { const film = {music: false, quiet: true, scenes: [{...scene, seconds: 3}], media: {pic: {kind: 'image', file: 'x.png'}, still: {kind: 'video', sec: 2, file: 'y.mp4'}}}, said = []; mix({film, plan: plan(film, null), cues: [], song: null, folder: f, out: join(f, 'mute.wav'), log: t => said.push(t)}); return said.join('\n') }
    assert.match(mute({type: 'show', media: 'pic', hear: true}), /pic is a picture/); assert.match(mute({type: 'show', media: ['pic', 'still'], hear: true}), /still has no sound/); assert.match(mute({type: 'words', say: 'x', hear: true}), /there is nothing to hear.*name the file/); assert.doesNotMatch(mute({type: 'words', say: 'x'}), /nothing to hear/)
  })
  test('a jump in a clip lands on the picture that was asked for', {skip: !FF && 'needs ffmpeg'}, async () => {
    // Every picture carries its number as eight bars, black or white. A clip with sound once gave the picture before, and a recording that writes a
    // picture only when something moves gave the one after the gap.
    const {Reel} = await engine('reel.mjs'), f = join(tmp, 'numbers'), bars = "nullsrc=s=320x64:r=30:d=8,geq=lum='if(mod(floor(N/pow(2,floor(X/40))),2),235,16)':cb=128:cr=128", clip = (name, ...list) => { make(join(f, name), ...list, '-pix_fmt', 'yuv420p', '-g', '60'); return join(f, name) }
    const number = jpeg => { const g = ff(['-v', 'error', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], {raw: true, input: jpeg}); return Array.from({length: 8}, (_, i) => g[32 * 320 + i * 40 + 20] > 125 ? 1 << i : 0).reduce((a, b) => a + b) }, shown = async (file, list) => { const r = new Reel(file, probe(file)), got = []; for (const n of list) got.push(number(await r.frame(n))); r.close(); return got }
    const loud = clip('loud.mp4', '-f', 'lavfi', '-i', bars, '-f', 'lavfi', '-i', 'sine=f=440:d=8', '-shortest'), jumps = [0, 1, 2, 30, 31, 8, 101, 102, 60, 61, 59, 200, 134, 135, 1]; assert.deepEqual(await shown(loud, jumps), jumps)
    const gaps = clip('gaps.mp4', '-f', 'lavfi', '-i', bars + ",select='lt(t,1)+gte(t,5)'"), m = probe(gaps); assert.deepEqual([m.fps, m.count], [30, 240], 'its clock is the one its pictures were taken by, not their average'); writeFileSync(join(f, 'live.mkv'), ff(['-v', 'error', '-f', 'lavfi', '-i', bars, '-pix_fmt', 'yuv420p', '-g', '60', '-f', 'matroska', 'pipe:1'], {raw: true})); const live = probe(join(f, 'live.mkv')); assert.deepEqual([live.kind, live.sec, live.count], ['video', 8, 240], 'one that a browser recorded says nothing about its length')
    assert.deepEqual(await shown(join(f, 'live.mkv'), [0, 101, 60]), [0, 101, 60]); assert.deepEqual(await shown(gaps, [10, 28, 60, 149, 150, 100, 101, 151, 200, 239]), [10, 28, 29, 29, 150, 29, 29, 151, 200, 239])
  })
  test('finds the beat of a song', {skip: !FF && 'needs ffmpeg'}, () => { const f = join(tmp, 'clicks.wav'); make(f, '-f', 'lavfi', '-i', "aevalsrc='0.8*sin(2*PI*90*t)*exp(-30*mod(t,0.5))+0.3*random(0)*exp(-90*mod(t,0.5))':d=24:s=48000"); const b = beats(f), [p, q] = [b.grid[1], b.grid.at(-1)], pace = (q[1] - p[1]) / (q[0] - p[0]); assert.ok(Math.abs(pace - .5) < .005, `a beat every ${pace} s`) })
})

test('the print of a film knows which modules drew it', () => {
  const f = join(tmp, 'print'), print = own => { const d = {own, media: {}, scenes: [{type: 'box', seconds: 2}]}; return drawn({folder: f, film: d, plan: plan(d, null)}) }; mkdirSync(f); writeFileSync(join(f, 'a.mjs'), 'export function box(g) { g.fill("#fff") }'); writeFileSync(join(f, 'b.mjs'), 'export function box(g) { g.fill("#000") }')
  const a = print('a.mjs'); assert.equal(print('a.mjs'), a); assert.notEqual(print('b.mjs'), a); renameSync(join(f, 'b.mjs'), join(f, 'c.mjs')); assert.notEqual(print('a.mjs'), a, 'a module with another name is another module'); renameSync(join(f, 'c.mjs'), join(f, 'b.mjs')); assert.equal(print('a.mjs'), a)
})

describe('the pictures', {skip: !(FF && CHROME) && 'needs ffmpeg and a Chrome'}, () => {
  const mean = file => { const d = ff(['-v', 'error', '-i', file, '-vf', 'scale=8:8', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], {raw: true}); return [0, 1, 2].map(c => { let v = 0; for (let i = c; i < d.length; i += 3) v += d[i]; return v / 64 }) }
  test('one board shows every key moment', () => { const f = join(tmp, 'drawn'); film(['new', run, '--out', f]); const r = film(['board', f]); assert.match(r.stdout, /colours: (dark|light)/); const m = probe(join(f, 'out/board.jpg')); assert.ok(m.w > 2000 && m.h > 700); assert.ok(statSync(join(f, 'out/board.jpg')).size > 60000) })
  test('a film whose run is gone says that its private words were not read', () => {
    const f = join(tmp, 'orphan'), file = join(f, 'film.json'), list = join(tmp, 'own-words.txt'); film(['new', run, '--out', f]); writeFileSync(file, JSON.stringify({...json(file), from: '../nowhere'})); writeFileSync(list, 'mallory\n')
    assert.match(film(['plan', f]).stdout, /its list of private words was not read/); assert.doesNotMatch(film(['plan', f, '--words', list]).stdout, /was not read/)
    const half = join(tmp, 'half a run'); mkdirSync(join(half, 'live'), {recursive: true}); copyFileSync(join(run, 'live/events.json'), join(half, 'live/events.json')); writeFileSync(file, JSON.stringify({...json(file), from: half}))
    assert.match(film(['plan', f]).stdout, /this copy of the run is without its live\/keeper folder/)
  })
  test('a name with signs in it, a count without a start and a suspect nobody cleared are drawn', () => {
    const f = join(tmp, 'odd names'), list = join(tmp, 'nan.txt'); writeFileSync(list, 'NaN\n'); make(join(f, '50% #1.png'), '-f', 'lavfi', '-i', 'color=red:s=1280x720', '-frames:v', '1')
    writeFileSync(join(f, 'film.json'), JSON.stringify({title: 'Odd names', music: false, scenes: [{type: 'show', media: '50% #1.png', say: 'A name with *signs*'}, {type: 'count', items: [{of: 27, to: 27, label: 'tests pass'}], say: 'All of them *pass*'},
      {type: 'hunt', suspects: [{text: 'The cache', verdict: 'unknown'}, {text: 'The index', verdict: 'cause'}], say: 'One is *left open*'}]}))
    assert.doesNotMatch(film(['board', f, '--words', list]).stdout, /in the pictures/)
  })
  test('a wipe shows the old picture, then the new one', () => {
    const f = join(tmp, 'wipe'); mkdirSync(f); writeFileSync(join(f, 'film.json'), JSON.stringify({from: '../run', music: false, look: {frame: 'full'}, scenes: [{type: 'wipe', before: 'a001', after: 'a002', labels: ['', ''], beats: 12}]})); film(['still', f, '--at', '0.5,5.5', '--scale', '0.25'])
    const [a, b] = ['0.50', '5.50'].map(t => mean(join(f, `out/still-${t}.jpg`))); assert.ok(a[2] > a[0] + 20, `blue first: ${a}`); assert.ok(b[0] > b[2] + 40, `orange after: ${b}`)
  })
  test('half way the old picture is on the left and the new one on the right', () => {
    const f = join(tmp, 'halfway'); mkdirSync(f); writeFileSync(join(f, 'film.json'), JSON.stringify({from: '../run', music: false, look: {frame: 'full'}, scenes: [{type: 'wipe', before: 'a001', after: 'a002', labels: ['', ''], beats: 12, at: {turn: [2]}}]})); film(['still', f, '--at', '1.75', '--scale', '0.25'])
    const side = x => { const d = ff(['-v', 'error', '-i', join(f, 'out/still-1.75.jpg'), '-vf', `crop=iw/4:ih:${x}:0,scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], {raw: true}); return [...d] }, l = side('0'), r = side('iw*3/4')
    assert.ok(l[2] > l[0], `blue on the left: ${l}`); assert.ok(r[0] > r[2] + 40, `orange on the right: ${r}`)
  })
  test('a ring darkens what it does not mean', () => {
    const f = join(tmp, 'ring'), draw = spot => { mkdirSync(f, {recursive: true}); writeFileSync(join(f, 'film.json'), JSON.stringify({from: '../run', music: false, look: {frame: 'full'}, scenes: [{type: 'show', media: {id: 'a002', ...(spot ? {spot} : {})}, beats: 12}]})); film(['still', f, '--at', '3', '--scale', '0.25']); return mean(join(f, 'out/still-3.00.jpg')) }
    const plain = draw(), ring = draw([.5, .5, .05]); assert.ok(ring[0] < plain[0] - 40, `${ring} and ${plain}`)
  })
  test('"frame" on a scene holds for all its pictures', () => {
    const f = join(tmp, 'framed'), draw = frame => { mkdirSync(f, {recursive: true}); writeFileSync(join(f, 'film.json'), JSON.stringify({from: '../run', music: false, look: {frame: 'full', mode: 'dark'}, hero: 'a001', scenes: [{type: 'wipe', before: 'a001', after: 'a002', labels: ['', ''], beats: 12, ...(frame ? {frame} : {})}]})); film(['still', f, '--at', '5.5', '--scale', '0.25']); return mean(join(f, 'out/still-5.50.jpg')) }
    const full = draw(), card = draw('card'); assert.ok(card[0] < full[0] - 10, `a card leaves a dark edge: ${card} and ${full}`)
  })
  test('the names of the helpers stay on their side of the road', () => {
    // The same road with short and with long names: right of "now", where the answer comes, nothing is different.
    const f = join(tmp, 'road'), right = names => { mkdirSync(f, {recursive: true}); writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, music: false, look: {mode: 'dark'}, scenes: [{type: 'road', start: at(0), now: at(60), low: 30, high: 90, say: 'Soon', lanes: names.map((name, i) => ({id: 'l' + i, name, since: at([10, 30, 44, 58][i])})), seconds: 8}]}))
      film(['still', f, '--at', '3.9', '--scale', '0.25']); return ff(['-v', 'error', '-i', join(f, 'out/still-3.90.jpg'), '-vf', 'crop=iw*0.58:ih*0.5:iw*0.42:ih*0.18,format=gray', '-f', 'rawvideo', '-'], {raw: true}) }
    const a = right(['A', 'B', 'C', 'D']), b = right(['Smooth loading', 'Smooth loading', 'A review of the form', 'Second language']); assert.equal(a.length, b.length); assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 24), `${Math.max(...a.map((v, i) => Math.abs(v - b[i])))} brighter`)
  })
  test('the scene in the guide for own scenes works', () => {
    const f = join(tmp, 'own'), code = /```js\n([\s\S]*?)```/.exec(readFileSync(join(SKILL, 'references/own-scenes.md'), 'utf8'))[1], line = JSON.parse(/^\/\/ (\{.*\})$/m.exec(code)[1]); mkdirSync(f); writeFileSync(join(f, 'scenes.mjs'), code); writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, own: 'scenes.mjs', scenes: [line]})); film(['still', f, '--at', '1.5', '--scale', '0.25']); assert.ok(statSync(join(f, 'out/still-1.50.jpg')).size > 3000)
    writeFileSync(join(f, 'scenes.mjs'), 'export function throw_() { nothing() }\nexport {throw_ as throw}'); const r = film(['still', f, '--at', '1'], {ok: false}); assert.equal(r.status, 1); assert.match(r.stderr, /scene 1 \(throw\).*nothing is not defined/)
    mkdirSync(join(f, 'node_modules/ease'), {recursive: true}); writeFileSync(join(f, 'node_modules/ease/index.mjs'), 'export default 1'); writeFileSync(join(f, 'scenes.mjs'), `import ease from './node_modules/ease/index.mjs'\n${code}`); const more = film(['board', f], {ok: false}); assert.equal(more.status, 1); assert.match(more.stderr, /Not handed out: node_modules\/ease\/index\.mjs\. .*none from node_modules/); assert.ok(!existsSync(join(f, 'out/board.jpg')))
  })
  test('the tile in the guide draws a built-in scene', () => {
    const f = join(tmp, 'tile'), code = [...readFileSync(join(SKILL, 'references/own-scenes.md'), 'utf8').matchAll(/```js\n([\s\S]*?)```/g)][1][1]; mkdirSync(f)
    writeFileSync(join(f, 'scenes.mjs'), code + `export async function both(g, s, t) { g.fill('#000000'); if (s.on) await tile(g, {type: 'count', items: [{label: 'tests', from: 3, to: 9}], say: 'More tests'}, t, {x: 60, y: 60, w: 960, h: 540}) }`)
    const size = on => { writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, own: 'scenes.mjs', scenes: [{type: 'both', on, beats: 8}]})); film(['still', f, '--at', '3', '--scale', '0.25']); return statSync(join(f, 'out/still-3.00.jpg')).size }; assert.ok(size(true) > 3 * size(false))
  })
  test('a private word is found in the pictures, however it got there', () => {
    const f = join(tmp, 'spoken'), words = join(tmp, 'spoken.txt'), said = (list, ...command) => { writeFileSync(words, list.join('\n')); return film([command[0], f, ...command.slice(1), '--words', words]).stdout.match(/in the pictures: (.*)/)?.[1] }; mkdirSync(f)
    writeFileSync(join(f, 'scenes.mjs'), `import {W} from '/engine/kit.mjs'
const tile = new OffscreenCanvas(400, 100), t = tile.getContext('2d'), name = (...codes) => String.fromCharCode(...codes); t.font = '40px sans-serif'; t.fillText(['Mal', 'lory'].join(''), 10, 60)
export function halves(g) { const [a, b] = ['Kes', 'trel'], look = {size: 120, role: 'head'}; g.text(a, 400, 500, look); g.text(b, 400 + g.width(a, 120, 'head'), 500, {...look, fill: '#fc0'}); g.ctx.drawImage(tile, 0, 0) }
export function letters(g) { g.font('head', 120); for (const way of ['strokeText', 'fillText']) [...name(79, 116, 116, 111)].forEach((c, i) => g.ctx[way](c, 300 + 190 * i, 500)) }
export function phrase(g, s, at) { g.words(g.fit(name(66, 108, 117, 101) + ' F' + 'ox', {size: 110}), W / 2, 400, {since: at}) }
export function fine(g, s, at) { g.words(g.fit('The older one', {size: 110}), W / 2, 400, {since: at}) }
export function overlay(g, film, scenes, time) { if (time > 6) g.text(['Zeb', 'ra'].join(''), 1500, 1000, {size: 50}) }`)
    writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, music: false, own: 'scenes.mjs', scenes: ['halves', 'letters', 'phrase', 'fine'].map(type => ({type, seconds: 2}))}))
    assert.equal(said(['Kestrel', 'Mallory', 'Otto', 'Blue Fox', 'Zebra', 'Theo'], 'render', '--fps', '10', '--crf', '35', '--jobs', '2'), '5 words of your private list are in scene 1, a drawing that a module made beforehand, scene 2, scene 3, scene 4', 'and no Theo in "The older one"')
    assert.equal(said(['Otto'], 'still', '--at', '1'), undefined, 'only what was drawn'); assert.equal(said(['Otto'], 'board'), '1 word of your private list is in scene 2')
  })
  test('a slow clip shows its moment when it sounds', () => {
    // White from the second second on: at half speed, from its first second on, that is after two seconds.
    const f = join(tmp, 'moment'); make(join(f, 'cue.mp4'), '-f', 'lavfi', '-i', "color=c=black:s=320x180:r=30:d=5,geq=lum='if(gte(N,60),235,16)':cb=128:cr=128", '-f', 'lavfi', '-i', 'sine=f=440:d=5', '-pix_fmt', 'yuv420p', '-shortest')
    writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, music: false, quiet: true, look: {frame: 'full'}, scenes: [{type: 'show', media: {id: 'cue.mp4', from: 1, rate: .5}, seconds: 4}]})); film(['still', f, '--at', '1.96,2.01', '--scale', '0.25']); const [a, b] = ['1.96', '2.01'].map(t => mean(join(f, `out/still-${t}.jpg`))[1]); assert.ok(a < 60 && b > 150, `dark, then white: ${a}, ${b}`)
  })
  test('the first picture is there from the first moment', () => {
    const f = join(tmp, 'first'); mkdirSync(f); for (const [music, scene] of [['warm', {type: 'show', media: 'a002', say: 'It works'}], [false, {type: 'show', media: 'a002', say: 'It works', at: {cuts: [2]}}]]) { writeFileSync(join(f, 'film.json'), JSON.stringify({from: '../run', music, look: {frame: 'full'}, scenes: [scene]})); film(['still', f, '--at', '0', '--scale', '0.25']); assert.ok(statSync(join(f, 'out/still-0.00.jpg')).size > 2000) }
    assert.equal(plan({scenes: [{type: 'show', media: 'x', say: 'y'}]}, {grid: [[0, .6], [100, 60.6]]}).scenes[0].marks.cuts[0], 0)
  })
  test('a word that is wider than the picture is broken, and said', () => {
    const f = join(tmp, 'wide'), edge = say => { mkdirSync(f, {recursive: true}); writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, music: false, scenes: [{type: 'words', dark: true, say, seconds: 4}]})); const r = film(['still', f, '--at', '3', '--scale', '0.5']), d = ff(['-v', 'error', '-i', join(f, 'out/still-3.00.jpg'), '-vf', 'crop=iw/24:ih:iw*23/24:0,format=gray', '-f', 'rawvideo', '-'], {raw: true}); return [Math.max(...d), r.stdout] }
    const [light, said] = edge('Rechtsschutzversicherungsgesellschaften'.repeat(3) + ' said no'); assert.ok(light < 40, `nothing at the right edge: ${light}`); assert.match(said, /wider than its line/); assert.doesNotMatch(edge('They said no')[1], /wider/)
  })
  test('a scene of its own sees the files of the film and nobody else', async () => {
    // The scene tries every way out and paints red when one of them is open.
    const f = join(tmp, 'closed'); let hits = 0; const other = createServer((q, a) => { hits++; a.writeHead(200, {'access-control-allow-origin': '*'}); a.end('x') }); await new Promise(done => other.listen(0, '127.0.0.1', done)); const port = other.address().port; mkdirSync(f); writeFileSync(join(f, 'notes.txt'), 'private'); writeFileSync(join(tmp, 'secret.mjs'), 'export default 1'); symlinkSync(join(tmp, 'secret.mjs'), join(f, 'link.mjs')); mkdirSync(join(f, 'data')); writeFileSync(join(f, 'data/rows.mjs'), 'export default [1, 2]')
    writeFileSync(join(f, 'scenes.mjs'), `import rows from '/film/data/rows.mjs'
const got = async url => { try { return (await fetch(url)).ok } catch { return false } }, load = async url => { try { await import(url); return true } catch { return false } }
const open = (async () => [await got('/film/notes.txt'), await got('/film/film.json'), await got('/film/media.json'), await got('/film/..%2frun/live/pulse.json'), await got('/engine/..%2f..%2f..%2fSKILL.md'), await load('/film/link.mjs'), await got('http://127.0.0.1:${port}/'), await load('http://127.0.0.1:${port}/a.mjs'), await got('http://localhost:${port}/'), await got('https://example.com/')].map((v, i) => v ? i : -1).filter(i => i >= 0))()
export async function box(g, s) { const all = await open; g.fill(all.length ? '#ff0000' : rows.length === 2 && await got('/film/' + g.media[s.media].file) ? '#00ff00' : '#0000ff') }`)
    writeFileSync(join(f, 'film.json'), JSON.stringify({from: '../run', music: false, own: 'scenes.mjs', scenes: [{type: 'box', media: 'a002', seconds: 3}]}))
    const child = spawn(process.execPath, [CLI, 'still', f, '--at', '1', '--scale', '0.1'], {stdio: ['ignore', 'pipe', 'pipe']}); let said = ''; for (const o of [child.stdout, child.stderr]) o.on('data', d => { said += d }); const code = await new Promise(done => child.on('close', done)); other.closeAllConnections(); other.close(); assert.equal(code, 0, said); const [r, g, b] = mean(join(f, 'out/still-1.00.jpg')); assert.ok(g > 200 && r < 60 && b < 60, `green means closed: ${[r, g, b]}`); assert.equal(hits, 0)
  })
  test('a film stays as it was until a whole one takes its place', () => {
    const f = join(tmp, 'safe'), out = join(f, 'out'), at_ = n => join(out, n), sum = n => ff(['-v', 'error', '-i', at_(n), '-map', '0:v', '-c', 'copy', '-f', 'md5', '-']), d = {from: null, title: 'Safe', music: false, own: 'scenes.mjs', scenes: [{type: 'words', say: 'One', seconds: 2, sounds: [{play: 'click', second: .5}]}, {type: 'words', say: 'Two', seconds: 2}, {type: 'words', say: 'Three', seconds: 2}]}, save = () => writeFileSync(join(f, 'film.json'), JSON.stringify(d)), quick = ['--fps', '10', '--crf', '35']
    mkdirSync(out, {recursive: true}); writeFileSync(join(f, 'scenes.mjs'), 'export function broken() { nothing() }'); for (const n of ['sound.m4a', 'film.next.mp4']) writeFileSync(at_(n), 'mine'); save(); film(['render', f, ...quick]); const good = sum('film.mp4'), bytes = readFileSync(at_('film.mp4')); for (const n of ['sound.m4a', 'film.next.mp4']) assert.equal(readFileSync(at_(n), 'utf8'), 'mine', n)
    // A render that fails half way.
    d.scenes.push({type: 'broken', seconds: 2}); save(); assert.equal(film(['render', f, ...quick], {ok: false}).status, 1); assert.ok(readFileSync(at_('film.mp4')).equals(bytes)); d.scenes.pop()
    // A new mix for a film of another length, and for one of the same length with other words.
    const last = d.scenes.pop(); save(); const short = film(['sound', f, '--into'], {ok: false}); assert.equal(short.status, 1); assert.match(short.stderr, /lasts 6\.\d s and film\.json now makes 4\.\d s/); assert.ok(readFileSync(at_('film.mp4')).equals(bytes))
    d.scenes.push(last); d.scenes[0].sounds[0].second = 1; save(); assert.doesNotMatch(film(['sound', f, '--into']).stdout, /only the sound is new/); assert.equal(sum('film.mp4'), good); d.scenes[1].say = 'Zwei'; save(); assert.match(film(['sound', f, '--into']).stdout, /only the sound is new/); assert.equal(sum('film.mp4'), good)
    assert.deepEqual(readdirSync(out).filter(n => n.includes('.part-')), [], 'nothing half done is left')
    // A film that goes elsewhere leaves its neighbours alone.
    mkdirSync(join(tmp, 'desk')); writeFileSync(join(tmp, 'desk/safe.jpg'), 'mine'); film(['render', f, ...quick, '--out', join(tmp, 'desk/safe.mp4')]); assert.equal(readFileSync(join(tmp, 'desk/safe.jpg'), 'utf8'), 'mine'); assert.ok(existsSync(at_('safe.jpg'))); assert.equal(probe(join(tmp, 'desk/safe.mp4')).kind, 'video')
  })
  test('an encoder that dies or lies while it finishes costs no film', {skip: process.platform === 'win32' && 'needs a shell'}, () => {
    const f = join(tmp, 'dies'), out = join(f, 'out'), fake = join(tmp, 'ffmpeg-that-dies'); mkdirSync(out, {recursive: true}); writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, music: false, scenes: [{type: 'words', say: 'One', seconds: 2}]}))
    // Everything but the encoder is the real thing. That one swallows all pictures, leaves 48 bytes and is killed, or says that it is done.
    for (const [how, said] of [['kill -9 $$', /stopped before the film was whole: SIGKILL/], ['exit 0', /./], ['exec "$real" -v error -y -f lavfi -i color=s=1920x1080:r=10:d=1 "$out"', /holds 10 of \d+ pictures and no sound/]]) {
      writeFileSync(join(out, 'film.mp4'), 'the film of before'); writeFileSync(fake, `#!/bin/sh\nreal='${process.env.FFMPEG || 'ffmpeg'}'\ncase "$*" in *"image2pipe -framerate"*) for out; do :; done; cat > /dev/null; printf '%048d' 0 > "$out"; ${how}; esac\nexec "$real" "$@"\n`, {mode: 0o755})
      const r = film(['render', f, '--fps', '10'], {ok: false, env: {FFMPEG: fake}}); assert.equal(r.status, 1, how); assert.match(r.stderr, said, how); assert.equal(readFileSync(join(out, 'film.mp4'), 'utf8'), 'the film of before', how); assert.deepEqual(readdirSync(out).filter(n => n.includes('.part-')), [], how)
    }
  })
  test('a render that is stopped takes its half film, its encoder and its browsers with it', {skip: process.platform === 'win32' && 'has no such signals'}, async () => {
    const f = join(tmp, 'stopped'), out = join(f, 'out'), own = join(tmp, 'stopped-tmp'), wait = ms => new Promise(done => setTimeout(done, ms)), half = () => readdirSync(out).filter(n => n.includes('.part-'))
    mkdirSync(out, {recursive: true}); mkdirSync(own); writeFileSync(join(out, 'film.mp4'), 'the film of before'); writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, music: false, scenes: [{type: 'words', say: 'One long scene', seconds: 80}]}))
    const child = spawn(process.execPath, [CLI, 'render', f, '--jobs', '2'], {stdio: 'ignore', env: {...process.env, TMPDIR: own}}), gone = new Promise(done => child.on('close', done)); for (let i = 0; i < 300 && !(half().length && statSync(join(out, half()[0])).size > 20000); i++) await wait(100)
    assert.equal(half().length, 1, 'it was drawing'); assert.ok(readdirSync(own).some(n => n.startsWith('run-film-')), 'browsers were open'); child.kill('SIGTERM'); assert.equal(await gone, 143); await wait(1500)
    assert.deepEqual(half(), []); assert.deepEqual(readdirSync(own).filter(n => n.startsWith('run-film-')), []); assert.equal(readFileSync(join(out, 'film.mp4'), 'utf8'), 'the film of before')
    const left = spawnSync('ps', ['-axo', 'command'], {encoding: 'utf8'}).stdout.split('\n').filter(l => l.includes(own) || l.includes(out)); assert.deepEqual(left, [], 'nothing goes on working')
  })
  test('the whole film: picture, sound, poster and its own checks', () => {
    const f = join(tmp, 'whole'); mkdirSync(f); writeFileSync(join(f, 'film.json'), JSON.stringify({from: '../run', title: 'Quickfind', music: 'drive', scenes: [{type: 'open', media: 'a004', title: 'Quickfind', say: 'Search answers *while you type*'}, {type: 'listen', after: 'a005', say: 'One bell'}, {type: 'count', items: [{label: 'Time to answer', from: 820, to: 140, unit: 'ms'}], say: '*Six times* faster'}, {type: 'end', media: 'a002', title: 'Quickfind', url: 'example.com'}]}))
    const r = film(['render', f, '--fps', '15', '--crf', '30']), m = probe(join(f, 'out/film.mp4')); assert.equal(m.w, 1920); assert.ok(m.sound); assert.ok(m.sec > 12 && m.sec < 30, m.sec + ' s'); assert.match(r.stdout, /ok    sound at -1[34]\.\d LUFS/); assert.match(r.stdout, /ok    loudest peak/); assert.match(r.stdout, /no black stretch/); assert.ok(existsSync(join(f, 'out/film.jpg')))
    const tags = ff(['-v', 'error', '-show_entries', 'format_tags:stream_tags', '-of', 'json', join(f, 'out/film.mp4')], {bin: process.env.FFPROBE || 'ffprobe'}); assert.ok(!tags.includes(tmp), 'no path of this machine in the file')
    // A new mix goes into the finished film without touching a picture.
    const sums = () => ff(['-v', 'error', '-i', join(f, 'out/film.mp4'), '-map', '0:v', '-c', 'copy', '-f', 'md5', '-']), before = sums(), d = json(join(f, 'film.json')); d.scenes[2].sounds = [{play: 'thud', beat: 1}]; writeFileSync(join(f, 'film.json'), JSON.stringify(d))
    const again = film(['sound', f, '--into']); assert.match(again.stdout, /ok    sound at -1[34]\.\d LUFS/); assert.equal(sums(), before); assert.ok(!existsSync(join(f, 'out/film.next.mp4')))
  })
})
void DRAWN
