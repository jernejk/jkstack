// Hands out single pictures of a clip, by number, without writing them to disk.
// A film plays forwards, so one ffmpeg per clip stays open and reads ahead a little. A jump opens a new one.
import {spawn} from 'node:child_process'
import {FFMPEG, hold} from './tools.mjs'

const AHEAD = 24, END = Buffer.from([0xff, 0xd9])
export class Reel {
  constructor(file, {fps, count, w}) { Object.assign(this, {file, fps, count, wide: w > 1920}); this.have = new Map(); this.next = -1; this.child = null; this.queue = Promise.resolve() }
  open(n) {
    this.close(); this.have.clear(); this.next = n; this.rest = Buffer.alloc(0); this.over = false
    // Every picture gets its number from an even clock, so a screen recording with gaps still plays at its own speed. The clock starts at the
    // moment of picture n. What was read before it is not cut off: in a gap the last picture stands, not the one that comes after it.
    const child = this.child = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '2', '-noaccurate_seek', '-ss', (n / this.fps).toFixed(6), '-i', this.file, '-an', '-vf', `fps=${this.fps}:start_time=0${this.wide ? ',scale=1920:-2' : ''}`,
      '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '2', '-pix_fmt', 'yuvj420p', '-strict', 'unofficial', 'pipe:1'], {stdio: ['ignore', 'pipe', 'pipe']})
    child.on('close', hold(() => child.kill('SIGKILL'))); this.err = ''; child.stderr.on('data', d => { this.err = (this.err + d).slice(-600) })
    child.stdout.on('data', d => { if (child === this.child) this.take(d) })
    child.on('error', () => { if (child === this.child) { this.over = true; this.wake?.() } }); child.on('close', () => { if (child === this.child) { this.over = true; this.wake?.() } })
  }
  // Inside a JPEG a real FF is always followed by 00, so FF D9 only ever ends a picture.
  take(d) {
    let from = Math.max(0, this.rest.length - 1), at; this.rest = Buffer.concat([this.rest, d])
    while ((at = this.rest.indexOf(END, from)) >= 0) { this.have.set(this.next++, Buffer.from(this.rest.subarray(0, at + 2))); this.rest = this.rest.subarray(at + 2); from = 0 }
    if (this.have.size > AHEAD) this.child.stdout.pause()
    this.wake?.()
  }
  frame(n) {
    n = Math.max(0, Math.min(this.count - 1, n))
    const job = this.queue.then(async () => {
      if (!this.child || (!this.have.has(n) && (n < this.next || n > this.next + 90))) this.open(n)
      while (!this.have.has(n)) {
        // The file may hold a picture less than it says: the last one stands in for it.
        if (this.over) { const last = [...this.have.keys()].pop() ?? -1; if (last < 0) { if (this.last) return this.last; throw new Error(`no picture ${n} in ${this.file} ${this.err}`) } return this.have.get(last) }
        this.child.stdout.resume(); await new Promise(done => { this.wake = done }); for (const k of this.have.keys()) if (k < n - 1) this.have.delete(k)
      }
      const picture = this.last = this.have.get(n); for (const k of this.have.keys()) if (k < n - 1) this.have.delete(k)
      if (this.have.size < AHEAD / 2 && !this.over) this.child.stdout.resume()
      return picture
    })
    this.queue = job.catch(() => {}); return job
  }
  close() { const c = this.child; this.child = null; if (c) { c.stdout.destroy(); c.kill('SIGKILL') } }
}
