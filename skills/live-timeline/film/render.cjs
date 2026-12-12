// Local-only canvas capture. A frame number is the entire clock.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {chromium} = require('playwright');

async function main() {
  const {edit, images, proof, ffmpeg} = JSON.parse(fs.readFileSync(0, 'utf8'));
  const browser = await chromium.launch({args: ['--disable-background-networking',
    '--disable-component-update', '--disable-default-apps', '--disable-sync',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--no-first-run', '--disable-breakpad']});
  let encoder;
  try {
    const context = await browser.newContext({offline: true, serviceWorkers: 'block'});
    await context.route('**/*', route => route.abort());
    const page = await context.newPage();
    await page.setContent('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; base-uri \'none\'"><canvas></canvas>');
    await page.evaluate(fs.readFileSync(path.join(__dirname, 'draw.js'), 'utf8'));
    await page.evaluate(args => window.prepare(args), {edit, images});
    // Preflight every layout and image before starting the encoder.
    for (const [i, shot] of edit.shots.entries()) {
      const mid = shot.start + Math.floor(shot.frames / 2);
      const jpg = await page.evaluate(n => window.frame(n, .97), mid);
      if (proof || i === 0) {
        const file = proof ? 'shot-' + String(i + 1).padStart(2, '0') + '.jpg' : 'poster.jpg';
        fs.writeFileSync(file, Buffer.from(jpg, 'base64'), {flag: 'wx'});
      }
    }
    if (proof) return;
    const fps = String(edit.fps);
    encoder = spawn(ffmpeg, ['-v', 'error', '-nostdin', '-n', '-filter_threads', '1',
      '-threads', '2', '-f', 'image2pipe', '-framerate', fps, '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-map_metadata', '-1', '-vf', 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '18', '-g', fps,
      '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-fflags', '+bitexact', 'picture.mp4'], {stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true});
    let failed = false;
    const closed = once(encoder, 'close').catch(() => {
      failed = true;
      return [null];
    });
    encoder.stdin.on('error', () => { failed = true; });
    for (let n = 0; n < edit.frames; n++) {
      const data = await page.evaluate(index => window.frame(index), n);
      if (failed || encoder.exitCode !== null) throw Error('Encode failed');
      if (!encoder.stdin.write(Buffer.from(data, 'base64'))) {
        await Promise.race([once(encoder.stdin, 'drain'), closed]);
      }
    }
    encoder.stdin.end();
    if ((await closed)[0] !== 0) throw Error('Encode failed');
    if (edit.recipe.score) require('./score.cjs')(edit);
  } finally {
    if (encoder && encoder.exitCode === null) encoder.kill();
    await browser.close();
  }
}
main().catch(e => {
  // Avoid echoing feed text, image payloads or machine paths.
  const reason = String(e.message).match(/layout exceeds shot \d+/);
  console.error(reason ? reason[0] + ' — use shorter text.' : 'Check Node Playwright, local Chromium, inputs and FFmpeg.');
  process.exitCode = 1;
});
