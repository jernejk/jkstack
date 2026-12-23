// Gives the browser something to draw and the encoder something to encode. One small server on this machine, one to four browsers,
// one ffmpeg. The same film.json and the same media always give the same film.
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {createReadStream, mkdirSync, statSync, writeFileSync} from 'node:fs'
import {availableParallelism} from 'node:os'
import {dirname, extname, join} from 'node:path'
import {AAC, ASSETS, browse, ENGINE, ff, FFMPEG, FFPROBE, hold, modules, sources, Stop, whole, within} from './tools.mjs'
import {Reel} from './reel.mjs'
import {mediaOf} from './plan.mjs'

const TYPES = {'.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf'}
const PAGE = '<!doctype html><meta charset="utf-8"><title>run-film</title><script type="module" src="/engine/page.mjs"></script>'
// The page may load from this server only. A scene of the film's own lives under the same rule.
const RULES = "default-src 'none'; script-src 'self'; connect-src 'self'; font-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; base-uri 'none'; form-action 'none'"

// jobs: {total, take(worker) -> job or null, frame(n, jpeg), board(jpeg)}
async function session({folder, film, plan, scale = 1, quality = .95, workers = 1}, jobs) {
  const reels = new Map(), roots = {'/engine/': ENGINE, '/assets/': ASSETS, '/film/': folder}, report = {small: [], told: []}, refused = new Set(); let settle, last = Date.now(), done = 0, look
  const ended = new Promise((yes, no) => { settle = {yes, no} }), fail = text => settle.no(new Error(text))
  // Out of the film's folder come the files that the film names and, when it has scenes of its own, the modules in that folder.
  const named = new Set([...[...Object.values(film.media ?? {}), ...(film.look?.faces ?? [])].map(f => within(folder, f.file ?? '')), ...(film.own ? modules(folder) : [])])
  const allowed = path => { const root = Object.keys(roots).find(r => path.startsWith(r)), real = root && within(roots[root], path.slice(root.length)); return real && statSync(real).isFile() && (root !== '/film/' || named.has(real)) ? real : null }
  const body = async req => { const p = []; for await (const c of req) p.push(c); return Buffer.concat(p) }
  const server = createServer(async (req, res) => {
    // Only the page that this server handed out may talk to it: no other name for this machine, and no other site open in a browser.
    const own = `127.0.0.1:${server.address().port}`; if (req.headers.host !== own || (req.method === 'POST' && req.headers.origin !== 'http://' + own)) { res.writeHead(403); return res.end() }
    let url, path; try { url = new URL(req.url, 'http://x'); path = decodeURIComponent(url.pathname) } catch { res.writeHead(400); return res.end() }
    last = Date.now(); const w = url.searchParams.get('w') ?? '0', give = (type, data, code = 200) => { res.writeHead(code, {'content-type': type, 'cache-control': 'no-store', 'content-security-policy': RULES}); res.end(data) }
    try {
      if (path === '/') return give('text/html; charset=utf-8', PAGE)
      if (path === '/film.json') return give('application/json', JSON.stringify({film, plan, scale, quality}))
      if (path === '/next') { const job = await jobs.take(w); return give('application/json', JSON.stringify(job ?? {done: true})) }
      if (path === '/ready') { look ??= JSON.parse(String(await body(req))); return give('text/plain', 'ok') }
      if (path === '/error') { const text = String(await body(req)); give('text/plain', 'ok'); return fail(text + (refused.size ? `\nNot handed out: ${[...refused].join(', ')}. A scene of your own can load the modules in the folder of the film, but none from node_modules or outside of it, and the files that film.json names.` : '')) }
      if (path === '/done') { const {small, told} = JSON.parse(String(await body(req))); report.small.push(...small); report.told.push(...told.flatMap(([n, texts]) => texts.map(t => [n, t]))); give('text/plain', 'ok'); if (++done === workers) settle.yes(); return }
      if (path === '/board') { await jobs.board(await body(req)); return give('text/plain', 'ok') }
      if (path.startsWith('/frame/')) { await jobs.frame(Number(path.slice(7)), await body(req)); return give('text/plain', 'ok') }
      if (path.startsWith('/clip/')) {
        const [id, n] = [path.slice(6, path.lastIndexOf('/')), Number(path.slice(path.lastIndexOf('/') + 1))], m = film.media[id], key = w + '/' + id
        if (!reels.has(key)) reels.set(key, new Reel(within(folder, m.file), m))
        return give('image/jpeg', await reels.get(key).frame(n))
      }
      const file = allowed(path); if (!file && path.startsWith('/film/')) refused.add(path.slice(6)); if (!file) return give('text/plain', path.startsWith('/film/') ? `${path.slice(6)}: not a file that this film names` : 'no such file: ' + path, 404)
      res.writeHead(200, {'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store'}); createReadStream(file).pipe(res)
    } catch (e) { if (!res.headersSent) give('text/plain', e.message, 500); if (path.startsWith('/frame') || path === '/board' || path === '/next') fail(e.message) }
  })
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  const watch = setInterval(() => { if (Date.now() - last > 90000) fail('the browser has not answered for 90 seconds') }, 5000), at = `http://127.0.0.1:${server.address().port}/?w=`
  const browsers = []; ended.catch(() => {})
  try { for (let i = 0; i < workers; i++) browsers.push(browse(at + i, fail)); await ended } finally { clearInterval(watch); for (const r of reels.values()) r.close(); await Promise.all(browsers.map(b => b.close())); server.closeAllConnections(); server.close() }
  report.small = [...new Map(report.small)]; report.look = look
  return report
}

export async function stills(set, times, name) {
  const files = []; let given = false
  const report = await session(set, {take: () => given ? null : (given = true, {from: 0, to: times.length, times}), frame: (n, jpeg) => { files[n] = name(times[n], n); whole(files[n], next => writeFileSync(next, jpeg)) }})
  return {files, ...report}
}
export async function board(set, file, {cols = 4} = {}) {
  const cells = set.plan.scenes.flatMap(s => s.look.map((l, i) => ({t: s.t0 + l, text: s.text ?? `${s.n} ${s.type}${s.look.length > 1 ? ' ' + 'abcdefgh'[i] : ''}   ${(s.t0 + l).toFixed(1)} s`}))); let given = false
  const report = await session({...set, scale: .5}, {take: () => given ? null : (given = true, {board: true, cells, cols}), board: jpeg => whole(file, next => writeFileSync(next, jpeg))})
  return {file, cells: cells.length, ...report}
}
// A print of all that is drawn. It lies in the finished film, so that a new mix can tell whether the pictures still are those of film.json.
export const drawn = ({folder, film, plan}) => createHash('sha1').update(JSON.stringify([film.look, film.hero, film.asOf, film.run, film.zone, film.fade, film.own && [film.own, sources(folder)], [...new Set(plan.scenes.flatMap(mediaOf).map(m => m.id))].map(id => [id, film.media[id]?.bytes, film.media[id]?.at]), plan.scenes.map(({sounds, hear, hearAt, duck, quiet, ...s}) => s)])).digest('hex').slice(0, 12)
function encoder(out, {fps, crf, preset, audio, title, print, height}) {
  const a = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-i', 'pipe:0', ...(audio ? ['-i', audio, '-map', '0:v', '-map', '1:a', ...AAC] : [])]
  // The colour tags have to sit on the pictures themselves, or players guess from the JPEGs.
  a.push('-vf', `${height ? `scale=-2:${height}:flags=lanczos,` : ''}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709`, '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-profile:v', 'high', '-map_metadata', '-1', ...(title ? ['-metadata', 'title=' + title] : []), '-metadata', 'comment=' + print, '-movflags', '+faststart', out)
  const child = spawn(FFMPEG, a, {stdio: ['pipe', 'ignore', 'pipe']}), closed = once(child, 'close'), free = hold(() => child.kill('SIGKILL')); let err = ''; child.on('close', free); child.stderr.on('data', d => { err += d }); child.stdin.on('error', () => {})
  // Killed from outside, it has a signal and no code. Then it did not finish, whatever lies on the disk.
  const broke = () => new Error('ffmpeg stopped before the film was whole: ' + (err || child.signalCode || child.exitCode))
  return {
    async write(b) { if (child.exitCode !== null || child.signalCode !== null) throw broke(); if (!child.stdin.write(b)) await Promise.race([once(child.stdin, 'drain'), closed]) },
    async end() { child.stdin.end(); const [code] = await closed; if (code !== 0) throw broke() }, kill: () => { child.kill('SIGKILL'); return closed }
  }
}
// The finished film takes the place of the last one only when all of it is there, and that is read from the file, not taken from the encoder.
export const movie = async (set, out, how = {}) => { mkdirSync(dirname(out), {recursive: true}); return {...await whole(out, async next => { const made = await draw(set, next, how); complete(next, made.pictures, !!how.audio); return made }), file: out} }
function complete(file, pictures, sound) {
  const all = JSON.parse(ff(['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_type,nb_read_packets', '-of', 'json', file], {bin: FFPROBE})).streams, count = kind => Number(all.find(s => s.codec_type === kind)?.nb_read_packets ?? 0)
  if (count('video') !== pictures || sound && !count('audio')) throw new Error(`the new file holds ${count('video')} of ${pictures} pictures and ${count('audio') ? 'its' : 'no'} sound, so the film of before stays`)
}
async function draw(set, out, {fps = 30, from = 0, to = set.plan.seconds, audio, crf = 18, preset = 'medium', title, jobs, progress} = {}) {
  const first = Math.round(from * fps), last = Math.round(Math.min(to, set.plan.seconds) * fps), chunk = fps * 2, workers = Math.max(1, Math.min(jobs ?? Math.min(3, Math.ceil(availableParallelism() / 4)), Math.ceil((last - first) / chunk)))
  if (last <= first) throw new Stop('nothing to render between these two times')
  const video = encoder(out, {fps, crf, preset, audio, title, print: drawn(set)}), waiting = new Map(); let next = first, want = first, writing = Promise.resolve(), wake = [], begun = Date.now(), told = begun
  try {
    // Pictures arrive out of order and leave in order. A browser that is far ahead waits, so few of them pile up.
    const report = await session({...set, workers}, {
      take: async () => { while (next < last && next - want > chunk * (workers + 1)) await new Promise(r => wake.push(r)); if (next >= last) return null; const a = next; next = Math.min(last, next + chunk); return {from: a, to: next, fps} },
      frame: (n, jpeg) => { waiting.set(n, jpeg); writing = writing.then(async () => { while (waiting.has(want)) { const b = waiting.get(want); waiting.delete(want++); await video.write(b) } wake.splice(0).forEach(r => r()); if (progress && Date.now() - told > 15000) { told = Date.now(); progress((want - first) / (last - first), (want - first) / ((Date.now() - begun) / 1000)) } }); return writing }
    })
    await writing; await video.end(); return {pictures: last - first, took: (Date.now() - begun) / 1000, workers, ...report}
  } catch (e) { await video.kill(); throw e }
}
