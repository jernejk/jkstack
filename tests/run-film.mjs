// Offline checks of the run-film skill on a made-up run. No model is called. Pictures and sounds are generated here.
//   node --test tests/run-film.mjs
// Needs ffmpeg with ffprobe. The checks that draw need a Chrome, Chromium or Edge and are skipped without one.
import {after, before, describe, test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), SKILL = join(ROOT, 'skills/run-film'), CLI = join(SKILL, 'scripts/film.mjs'), engine = f => import(join(SKILL, 'scripts/engine', f))
const {clock, cues, DRAWN, mediaOf, plan, SCENES, words} = await engine('plan.mjs'), {brief, lift, short} = await engine('draft.mjs'), {chrome, ff, probe} = await engine('tools.mjs'), {beats, music} = await engine('sound.mjs'), {words_} = await engine('check.mjs')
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
    assert.equal(f.zone, 600); assert.equal(f.look.frame, 'card'); assert.equal(f.scenes.at(-1).url, 'example.com/find'); assert.match(r.stdout, /every number is in the record/); assert.ok(existsSync(join(tmp, 'recap/media/a002.png')))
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
  })
  test('the clock agrees with the words', () => {
    const live = join(tmp, 'later'); record(live); const p = join(live, 'live/front.json'), d = json(p); d.calls[1].did = 'The box stays above the keyboard, 20 minutes later.'; writeFileSync(p, JSON.stringify(d)); film(['new', live])
    assert.equal(json(join(live, 'film/film.json')).scenes.find(s => s.from === 'y2').until, new Date(at(80)).toISOString())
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
  })
  test('ask for proof of a number', () => { const f = {scenes: [{type: 'words', say: 'It is 47 times faster'}], media: {}}, r = {front: {a: 'took 12 s'}, pulse: {}, events: {}}; assert.match(words_(f, plan(f, null), r).look.join(), /not in the record.*47/) })
})

describe('what is bundled', () => {
  test('sounds are CC0 recordings with a source', () => { const s = json(join(SKILL, 'assets/sounds/sounds.json')), credits = readFileSync(join(SKILL, 'assets/CREDITS.md'), 'utf8'); for (const [k, v] of Object.entries(s)) { assert.ok(existsSync(join(SKILL, 'assets/sounds', v.file)), k); assert.equal(v.licence, 'CC0'); for (const f of v.from) assert.ok(credits.includes(f.page), `${k}: ${f.page}`) } assert.equal(readdirSync(join(SKILL, 'assets/sounds')).length, Object.keys(s).length + 1) })
  test('a sound that a listener found too much is turned down', () => { const s = json(join(SKILL, 'assets/sounds/sounds.json')); for (const k of ['confirm', 'whoosh-big', 'shutter']) assert.ok(s[k].trim < 0, k); for (const k of Object.keys(s)) assert.ok((s[k].trim ?? 0) <= 0 && (s[k].trim ?? 0) > -15, k) })
  test('every automatic sound exists', () => { const s = json(join(SKILL, 'assets/sounds/sounds.json')), used = [...readFileSync(join(SKILL, 'scripts/engine/plan.mjs'), 'utf8').matchAll(/put\((?:[^'()]*\? )?'([\w-]+)'(?: : '([\w-]+)')?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean); assert.ok(used.length > 10); for (const u of used) assert.ok(s[u], u) })
  test('music has a beat grid that goes forward', () => { for (const k of ['drive', 'warm']) { const m = music({music: k}); assert.ok(existsSync(m.file)); m.grid.forEach((g, i, all) => i && assert.ok(g[0] > all[i - 1][0] && g[1] > all[i - 1][1])) } })
  test('fonts come with their licence', () => { for (const f of ['Bricolage-Grotesque', 'JetBrains-Mono']) assert.match(readFileSync(join(SKILL, `assets/fonts/OFL-${f}.txt`), 'utf8'), /SIL Open Font License/i) })
  test('a clip that was made again is measured again', {skip: !FF && 'needs ffmpeg'}, async () => {
    const {gather} = await engine('draft.mjs'), f = join(tmp, 'again'), clip = d => make(join(f, 'page.mp4'), '-f', 'lavfi', '-i', `color=c=blue:s=64x36:r=30:d=${d}`, '-pix_fmt', 'yuv420p'), film = {scenes: [{type: 'show', media: 'page.mp4'}]}; mkdirSync(f)
    clip(1); const one = gather(film, f, null, {}); assert.equal(one.table['page.mp4'].sec, 1); assert.deepEqual(gather(film, f, null, one.table).table, one.table)
    clip(2); assert.equal(gather(film, f, null, one.table).table['page.mp4'].sec, 2)
  })
  test('finds the beat of a song', {skip: !FF && 'needs ffmpeg'}, () => { const f = join(tmp, 'clicks.wav'); make(f, '-f', 'lavfi', '-i', "aevalsrc='0.8*sin(2*PI*90*t)*exp(-30*mod(t,0.5))+0.3*random(0)*exp(-90*mod(t,0.5))':d=24:s=48000"); const b = beats(f), [p, q] = [b.grid[1], b.grid.at(-1)], pace = (q[1] - p[1]) / (q[0] - p[0]); assert.ok(Math.abs(pace - .5) < .005, `a beat every ${pace} s`) })
})

describe('the pictures', {skip: !(FF && CHROME) && 'needs ffmpeg and a Chrome'}, () => {
  const mean = file => { const d = ff(['-v', 'error', '-i', file, '-vf', 'scale=8:8', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], {raw: true}); return [0, 1, 2].map(c => { let v = 0; for (let i = c; i < d.length; i += 3) v += d[i]; return v / 64 }) }
  test('one board shows every key moment', () => { const f = join(tmp, 'drawn'); film(['new', run, '--out', f]); const r = film(['board', f]); assert.match(r.stdout, /colours: (dark|light)/); const m = probe(join(f, 'out/board.jpg')); assert.ok(m.w > 2000 && m.h > 700); assert.ok(statSync(join(f, 'out/board.jpg')).size > 60000) })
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
  test('the scene in the guide for own scenes works', () => {
    const f = join(tmp, 'own'), code = /```js\n([\s\S]*?)```/.exec(readFileSync(join(SKILL, 'references/own-scenes.md'), 'utf8'))[1], line = JSON.parse(/^\/\/ (\{.*\})$/m.exec(code)[1]); mkdirSync(f); writeFileSync(join(f, 'scenes.mjs'), code); writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, own: 'scenes.mjs', scenes: [line]})); film(['still', f, '--at', '1.5', '--scale', '0.25']); assert.ok(statSync(join(f, 'out/still-1.50.jpg')).size > 3000)
    writeFileSync(join(f, 'scenes.mjs'), 'export function throw_() { nothing() }\nexport {throw_ as throw}'); const r = film(['still', f, '--at', '1'], {ok: false}); assert.equal(r.status, 1); assert.match(r.stderr, /scene 1 \(throw\).*nothing is not defined/)
  })
  test('the tile in the guide draws a built-in scene', () => {
    const f = join(tmp, 'tile'), code = [...readFileSync(join(SKILL, 'references/own-scenes.md'), 'utf8').matchAll(/```js\n([\s\S]*?)```/g)][1][1]; mkdirSync(f)
    writeFileSync(join(f, 'scenes.mjs'), code + `export async function both(g, s, t) { g.fill('#000000'); if (s.on) await tile(g, {type: 'count', items: [{label: 'tests', from: 3, to: 9}], say: 'More tests'}, t, {x: 60, y: 60, w: 960, h: 540}) }`)
    const size = on => { writeFileSync(join(f, 'film.json'), JSON.stringify({from: null, own: 'scenes.mjs', scenes: [{type: 'both', on, beats: 8}]})); film(['still', f, '--at', '3', '--scale', '0.25']); return statSync(join(f, 'out/still-3.00.jpg')).size }; assert.ok(size(true) > 3 * size(false))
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
