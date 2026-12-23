// Finds what the film needs on this machine: ffmpeg, ffprobe and any Chrome. Nothing is installed or downloaded.
import {spawn, spawnSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync} from 'node:fs'
import {homedir, platform, tmpdir} from 'node:os'
import {basename, delimiter, dirname, extname, isAbsolute, join, relative, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'

export const ENGINE = dirname(fileURLToPath(import.meta.url)), SKILL = resolve(ENGINE, '../..'), ASSETS = join(SKILL, 'assets')
export const FFMPEG = process.env.FFMPEG || 'ffmpeg', FFPROBE = process.env.FFPROBE || 'ffprobe', AAC = ['-c:a', 'aac', '-b:a', '224k', '-ar', '48000']
export const load = (file, fallback) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { if (fallback !== undefined && e.code === 'ENOENT') return fallback; throw new Error(`${file}: ${e.message}`) } }
export class Stop extends Error {}
// What a command that is stopped halfway would leave behind: half files, programs that go on working, folders of a browser. Each is held
// here with the way to clear it, until it has gone by itself.
const held = new Set()
export const hold = clear => { held.add(clear); return () => held.delete(clear) }
export const tidy = () => { for (const clear of [...held].reverse()) try { clear() } catch { /* the others still count */ } held.clear() }
// Makes a file next to its place, under a name nobody else has, and moves it there when it is whole. Until then, and when something goes
// wrong, the file that stood there before stays as it was. Half files of a command that was killed hard go after ten minutes.
export function whole(out, make) {
  const dir = dirname(out), ext = extname(out), name = basename(out, ext) + '.part-', next = join(dir, name + randomBytes(4).toString('hex') + ext), drop = e => { free(); rmSync(next, {force: true}); throw e }, put = got => { renameSync(next, out); free(); return got }
  try { for (const f of readdirSync(dir)) if (f.startsWith(name) && f.endsWith(ext) && /^[0-9a-f]{8}$/.test(f.slice(name.length, f.length - ext.length)) && Date.now() - statSync(join(dir, f)).mtimeMs > 6e5) rmSync(join(dir, f), {force: true}) } catch { /* no such folder: make() says so */ }
  const free = hold(() => rmSync(next, {force: true}))
  try { const got = make(next); return got instanceof Promise ? got.then(put).catch(drop) : put(got) } catch (e) { drop(e) }
}
// The real path of a file that lies in a folder, links followed. Null when it is not there, or when it leads out of the folder.
export function within(folder, file) {
  try { const real = realpathSync(resolve(folder, file)), way = relative(realpathSync(folder), real); return way && way !== '..' && !way.startsWith('..' + sep) && !isAbsolute(way) ? real : null } catch { return null }
}
// The modules of a film with scenes of its own: all in its folder, however deep, that no link leads out of it. Only these are handed to the
// browser, and every one of them is read for private words.
export function modules(folder) {
  const walk = dir => readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? e.name === 'node_modules' ? [] : walk(join(dir, e.name)) : /\.m?js$/.test(e.name) ? [within(folder, join(dir, e.name))] : [])
  return [...new Set(walk(resolve(folder)))].filter(f => f && /\.m?js$/.test(f))
}
// Each with its name in the folder and its text: the checks read them, and the print of a film holds them.
export const sources = folder => modules(folder).map(f => [relative(realpathSync(folder), f), readFileSync(f, 'utf8')])

export function args(argv) {
  const o = {_: []}
  for (let i = 0; i < argv.length; i++) if (!argv[i].startsWith('--')) o._.push(argv[i]); else if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) o[argv[i].slice(2)] = true; else o[argv[i].slice(2)] = argv[++i]
  return o
}
export function ff(list, {bin = FFMPEG, input, raw} = {}) {
  const r = spawnSync(bin, bin === FFMPEG ? ['-hide_banner', '-nostdin', ...list] : list, {input, maxBuffer: 1 << 29, encoding: raw ? 'buffer' : 'utf8'})
  if (r.error?.code === 'ENOENT') throw new Stop(`${bin} is not installed, or not on the path. Set FFMPEG and FFPROBE to its two programs.`)
  if (r.status !== 0) throw new Error(`${bin} ${list.join(' ')}\n${r.error?.message ?? r.signal ?? ''}${r.stderr ?? ''}`)
  return raw ? r.stdout : (r.stdout || '') + (bin === FFMPEG ? r.stderr : '')
}
export function probe(file) {
  const j = JSON.parse(ff(['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], {bin: FFPROBE})), v = j.streams.find(s => s.codec_type === 'video' && s.disposition?.attached_pic !== 1), a = j.streams.find(s => s.codec_type === 'audio'), still = !v || /^(png|mjpeg|webp|bmp|tiff|jpegxl)$/.test(v.codec_name)
  // A clip that a browser recorded says nothing about its length. Then its last packet tells.
  const sec = Number(j.format.duration) || (still && !a ? 0 : ff(['-v', 'error', '-show_entries', 'packet=pts_time,duration_time', '-of', 'csv=p=0', file], {bin: FFPROBE}).split('\n').reduce((most, l) => Math.max(most, l.split(',').reduce((t, x) => t + (Number(x) || 0), 0)), 0))
  // A recording that writes a picture only when something moves says little with its average. Then the clock is the one its pictures were taken by.
  const rate = q => { const [n, d] = String(q ?? '').split('/').map(Number); return n > 0 && d > 0 ? n / d : 0 }, own = rate(v?.r_frame_rate), mean = rate(v?.avg_frame_rate) > 240 ? 0 : rate(v?.avg_frame_rate), gaps = own > mean * 1.02, fps = gaps ? Math.max(mean, Math.min(60, own)) : mean
  const turn = Math.abs(Number(v?.side_data_list?.find(s => s.rotation !== undefined)?.rotation ?? v?.tags?.rotate ?? 0)) % 180 === 90
  const moving = !still && sec > .15 && fps > 0
  return {kind: moving ? 'video' : v ? 'image' : 'audio', ...(v ? {w: turn ? v.height : v.width, h: turn ? v.width : v.height} : {}), ...(moving ? {fps: Math.round(fps * 1000) / 1000, count: Math.max(1, !gaps && Number(v.nb_frames) || Math.floor(sec * fps))} : {}), ...(moving || !v ? {sec: Math.round(sec * 100) / 100, sound: !!a} : {})}
}

const under = (base, ...tests) => { let at = [base]; for (const t of tests) at = at.flatMap(d => existsSync(d) && statSync(d).isDirectory() ? readdirSync(d).filter(f => t.test(f)).sort().reverse().map(f => join(d, f)) : []); return at }
export function chrome() {
  if (process.env.FILM_CHROME) { if (existsSync(process.env.FILM_CHROME)) return process.env.FILM_CHROME; throw new Stop(`FILM_CHROME points to ${process.env.FILM_CHROME}, which does not exist.`) }
  const home = homedir(), mac = platform() === 'darwin', win = platform() === 'win32', cache = process.env.PLAYWRIGHT_BROWSERS_PATH || (mac ? join(home, 'Library/Caches/ms-playwright') : win ? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright') : join(home, '.cache/ms-playwright'))
  const shells = [...under(cache, /^chromium_headless_shell-/, /^chrome-/, /^(chrome-headless-shell|headless_shell)(\.exe)?$/), ...under(join(home, '.cache/puppeteer/chrome-headless-shell'), /./, /^chrome-headless-shell-/, /^chrome-headless-shell(\.exe)?$/)]
  const apps = mac ? ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser'].flatMap(a => [`/Applications/${a}.app/Contents/MacOS/${a}`, join(home, `Applications/${a}.app/Contents/MacOS/${a}`)])
    : win ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).flatMap(p => [join(p, 'Google/Chrome/Application/chrome.exe'), join(p, 'Microsoft/Edge/Application/msedge.exe')])
    : ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap(n => (process.env.PATH ?? '').split(delimiter).map(p => join(p, n)))
  const full = under(cache, /^chromium-/, /^chrome-/, /^(chrome|chrome\.exe|.*\.app)$/).map(f => f.endsWith('.app') ? join(f, 'Contents/MacOS', f.split(/[\\/]/).pop().replace(/\.app$/, '')) : f)
  const found = [...shells, ...apps, ...full].find(existsSync)
  if (!found) throw new Stop('No Chrome found. Install Chrome, Chromium or Edge, or set FILM_CHROME to its program.')
  return found
}
// A browser without a window, with a profile of its own that is deleted afterwards. The names of other machines lead it nowhere.
export function browse(url, onEnd) {
  const bin = chrome(), profile = mkdtempSync(join(tmpdir(), 'run-film-'))
  const child = spawn(bin, ['--headless', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-domain-reliability', '--metrics-recording-only', '--mute-audio', '--hide-scrollbars', '--window-size=640,360', '--disable-features=Translate,MediaRouter,OptimizationHints', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ...(platform() === 'linux' ? ['--disable-dev-shm-usage', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])] : []), '--remote-debugging-port=0', url], {stdio: ['ignore', 'ignore', 'pipe']})
  let err = ''; child.stderr.on('data', d => { err = (err + d).slice(-4000) })
  let gone = false; const free = hold(() => { child.kill('SIGKILL'); clean() }), clean = () => { free(); try { rmSync(profile, {recursive: true, force: true, maxRetries: 8, retryDelay: 150}) } catch { /* the system clears its own temporary folder */ } }
  child.on('error', e => onEnd?.(`${bin}: ${e.message}`)); child.on('close', code => { clean(); if (!gone) onEnd?.(`the browser stopped (${code}): ${err.split('\n').filter(l => /error|fatal|denied/i.test(l)).slice(-3).join(' | ')}`) })
  return {close: () => new Promise(done => { gone = true; if (child.exitCode !== null || child.signalCode !== null) return done(); child.once('close', done); child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 3000).unref() })}
}
