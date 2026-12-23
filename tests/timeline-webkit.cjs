// Run with python tests/timeline-browser.py --webkit. All HTTP requests are intercepted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { webkit } = require('playwright');

const work = process.argv[2], composed = process.argv[3], evidence = process.env.TIMELINE_EVIDENCE;
const html = fs.readFileSync(path.join(work, 'live-timeline.html'), 'utf8');
const feed = fs.readFileSync(path.join(work, 'live/events.json'), 'utf8');
const origin = 'https://timeline.test/', file = pathToFileURL(path.join(work, 'offline.html')).href;
const folded = [382, 580], portrait = [669, 867], landscape = [951, 585];
const sizes = [folded, [382, 618], landscape, [951, 620], portrait, [669, 902]];
const viewport = ([width, height]) => ({ width, height });

async function exercise(browser, offline) {
  const name = offline ? 'snapshot' : 'live';
  const context = await browser.newContext({ viewport: viewport(folded), hasTouch: true, isMobile: true,
    colorScheme: offline ? 'light' : 'dark', reducedMotion: 'reduce', offline });
  const page = await context.newPage(), errors = [], requests = [];
  page.setDefaultTimeout(10000);
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => requests.push(req.url()));
  await context.route(/^https?:/, route => {
    const url = route.request().url();
    if (!offline && url === origin) return route.fulfill({ body: html, contentType: 'text/html' });
    if (!offline && url.startsWith(origin + 'live/events.json')) return route.fulfill({ body: feed, contentType: 'application/json' });
    if (!offline && /\/live\/(pulse|media|front)\.json/.test(url)) return route.fulfill({ status: 404, body: '' }); // a run told by hand has none
    errors.push('Unexpected request ' + url);
    return route.abort();
  });
  const el = s => page.locator(s), tap = s => el(s).first().tap();
  const mode = id => tap('[data-mv="' + id + '"]:visible');
  async function capture(label) {
    if (evidence) await page.screenshot({ path: path.join(evidence, name + '-' + label + '.png') });
  }
  async function resize(size) {
    await page.setViewportSize(viewport(size));
    await page.waitForFunction(([w,h]) => innerWidth === w && innerHeight === h &&
      document.documentElement.style.getPropertyValue('--app-h') === h + 'px', size);
    // Wait for the chart resize debounce before checking geometry.
    await page.waitForTimeout(160);
    const problems = await page.evaluate(() => {
      const issues = [];
      if (document.documentElement.scrollWidth > innerWidth) issues.push('sideways page scroll');
      if (!document.querySelector('.m-story') && document.documentElement.scrollHeight > innerHeight) issues.push('page overflow');
      for (const n of document.querySelectorAll('button, a[href], input, select, textarea, [tabindex="0"]')) {
        if (!n.offsetWidth || !n.offsetHeight || n.closest('[inert]')) continue;
        if (n.offsetWidth < 40 || n.offsetHeight < 40) issues.push('small ' + n.outerHTML.slice(0, 80));
      }
      return issues;
    });
    assert.deepEqual(problems, [], name + ' ' + size.join('x') + ': ' + problems.join(', '));
    assert.equal(await page.evaluate(() => window.originalPage === document), true, 'unexpected reload');
  }

  await page.goto(offline ? file : origin);
  await el('.app.m-overview').waitFor(); // a run opens in Overview
  await mode('live');
  await el('.list .row').first().waitFor();
  await page.evaluate(() => { window.originalPage = document; });
  if (offline) assert.match(await el('#feedText').innerText(), /Snapshot/);
  await tap('.stage-start:visible');
  await tap('.st-next');
  await tap('.st-next');
  const title = await el('.st-page h2').innerText();
  assert.equal(title, 'Index the archive');
  for (const size of [landscape, portrait, folded]) {
    await resize(size);
    assert.equal(await el('.st-page h2').innerText(), title);
    assert.ok(await el('.stage').evaluate(s => {
      const p = s.querySelector('.st-page');
      return s.scrollWidth <= innerWidth && s.scrollHeight <= innerHeight &&
        p.scrollWidth === p.clientWidth && p.scrollHeight <= p.clientHeight + 1 &&
        s.contains(document.activeElement) && !s.getAnimations({ subtree: true }).length;
    }), 'Stage position, focus and geometry at ' + size);
    await capture('stage-' + size.join('x'));
  }
  await tap('.st-link');
  assert.match(await el('.st-page h2').innerText(), /Twenty batches/);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await el('.st-page h2').innerText(), title);
  await page.keyboard.press('End');
  assert.match(await el('.st-change').innerText(), /70 pp/);
  await tap('.st-exit');
  assert.equal(await page.evaluate(() => document.activeElement.matches('.stage-start')), true);
  for (const size of sizes) {
    await resize(size);
    const visible = await el('.list').evaluate(list => {
      const b = list.getBoundingClientRect();
      return [...list.querySelectorAll('.row')].filter(r => {
        const box = r.getBoundingClientRect();
        return box.top >= b.top - .5 && box.bottom <= b.bottom + .5;
      }).length;
    });
    assert.ok(visible >= 2, name + ' ' + size + ' has only ' + visible + ' complete rows');
    await capture(size.join('x'));
  }
  await resize(folded);
  await tap('[data-tab=map]');
  await tap('.zoom [data-z="3"]');
  assert.ok(await el('.rib-s').evaluate(n => n.scrollWidth >= n.clientWidth * 2.9));
  await tap('.zoom [data-z="1"]');
  assert.ok(await el('.rib').evaluate(r => r.getBoundingClientRect().bottom <= r.closest('.left').getBoundingClientRect().bottom));
  await capture('map');
  await tap('.rib-s .dot[data-id=e6]');
  assert.equal(await el('.list .sel:visible').getAttribute('data-ev'), 'e6');
  await tap('.list .sel');
  await el('.sheet .x').waitFor();
  await tap('.m-nav button:last-child');
  await resize(landscape);
  assert.match(await el('.sheet .ed h2').innerText(), /Keys replace/);
  assert.equal(await page.evaluate(() => document.activeElement.matches('.sheet .x')), true);
  await tap('.sheet [data-act=sheet-back]');
  await resize(portrait);
  assert.match(await el('.sheet .ed h2').innerText(), /Duplicate names/);
  await capture('reader');
  await tap('.sheet .x');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.ev), 'e6');
  await resize(folded);
  await tap('[data-tab=now]');
  assert.equal(await el('.hist i').count(), 12);
  assert.ok(await el('.lbody').evaluate(n => n.clientHeight >= n.querySelector('.pulse').offsetHeight));
  await capture('now');
  await tap('.signal');
  await resize(landscape);
  await resize(folded);
  await tap('.sheet .x');
  assert.equal(await page.evaluate(() => document.activeElement.matches('.signal')), true);
  assert.ok(await el('.lbody').isVisible());
  await tap('[data-tab=measures]');
  assert.match(await el('.lbody').innerText(), /70 pp/);
  await tap('[data-tab=latest]');
  await tap('[data-o=old]');
  assert.equal(await el('.list .row').first().getAttribute('data-ev'), 'e1');
  await tap('.sh .fb');
  await el('.fpanel .q').fill('names');
  await resize(landscape);
  assert.equal(await page.evaluate(() => document.activeElement.matches('.fpanel .q')), true);
  assert.equal(await el('.list .row').count(), 2);
  await tap('.sh .fb');
  await tap('#updBtn');
  await resize(folded);
  await tap('[data-range=all]');
  assert.match(await el('#updText').inputValue(), /image format/);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'updBtn');

  await mode('detail');
  await tap('.qbar [data-id=ask]');
  await el('.lh .q').fill('image');
  await resize(landscape);
  assert.deepEqual(await page.evaluate(() => [document.activeElement.value, document.activeElement.selectionStart]), ['image', 5]);
  await tap('.rows .row');
  await resize(folded);
  assert.match(await el('.rbody .ed h2').innerText(), /Choose the image format/);
  await el('.rbody').evaluate(n => { n.scrollTop = n.scrollHeight; });
  await capture('detail');
  await tap('.backb');
  await tap('.qbar [data-act=home]');
  await tap('.mc2[data-l=load][data-c=c3]');
  await el('.mxcap .btn').waitFor();
  assert.ok(await el('.rbody').evaluate(n => n.scrollTop > 0), 'matrix selection lost scroll');
  await tap('.mxcap .btn');
  assert.equal(await el('.rows .row').count(), 2);

  await mode('story');
  if (offline) assert.doesNotMatch(await el('.foot').innerText(), /refreshed every/);
  for (const size of sizes) {
    await resize(size);
    assert.ok(await el('.arc-c').evaluate(n => n.clientWidth === n.querySelector('svg').width.baseVal.value));
  }
  await resize(folded);
  await tap('.arc-c .col:nth-child(2) .hit');
  await capture('story');
  await tap('.arc-cap [data-act=readch]');
  assert.ok(await el('#c-c2').evaluate(n => n.getBoundingClientRect().top >= document.querySelector('.tabs').offsetHeight - 1));
  await tap('#c-c2 .bh');
  const id = await el('.beat.open').getAttribute('data-beat');
  for (const size of [landscape, portrait, folded]) {
    await resize(size);
    assert.equal(await el('.beat.open').getAttribute('data-beat'), id);
    assert.ok(await el('.beat.open').evaluate(n => {
      const r = n.getBoundingClientRect();
      return r.bottom > 56 && r.top < innerHeight - 56;
    }), 'open beat lost on resize to ' + size);
    await capture('reader-' + size.join('x'));
  }
  // Keep the chart visible even when the open beat is below the viewport.
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(180);
  await resize(landscape);
  assert.ok(await el('.arcbox').evaluate(n => n.getBoundingClientRect().bottom > 56));
  await page.evaluate(() => {
    dispatchEvent(new Event('resize'));
    dispatchEvent(new WheelEvent('wheel', { deltaY: 240 }));
    scrollBy(0, 240);
  });
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => scrollY >= 200), 'delayed chart redraw reversed an intentional scroll');
  await tap('.tabs [data-id=meas]');
  await el('.view .spark').first().waitFor();
  await capture('measures');
  if (offline) {
    assert.deepEqual(requests, [file]);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
  }
  assert.deepEqual(errors, []);
  console.log('PASS', name, 'touch, live resize, Stage, map, stream, focus, sheets, Detail and Story at', sizes.map(s => s.join('x')).join(', '));
  await context.close();
}

// The composed Overview under a finger: slider, versions, time limit and a page of its own, at every size, live and exported.
async function overview(browser, offline) {
  const name = offline ? 'snapshot' : 'live', types = { '.html': 'text/html', '.json': 'application/json', '.png': 'image/png' };
  const context = await browser.newContext({ viewport: viewport(folded), hasTouch: true, isMobile: true, colorScheme: offline ? 'dark' : 'light', reducedMotion: 'reduce', offline });
  const page = await context.newPage(), errors = [], el = (s, more) => page.locator(s, more);
  page.setDefaultTimeout(10000);
  page.on('pageerror', err => errors.push(err.message));
  await context.route(/^https?:/, route => {
    const at = path.join(composed, new URL(route.request().url()).pathname.slice(1) || 'live-timeline.html');
    if (!fs.existsSync(at)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ body: fs.readFileSync(at), contentType: types[path.extname(at)] });
  });
  await page.goto(offline ? pathToFileURL(composed + '.html').href : origin);
  await page.locator('.m-overview h1', { hasText: 'The shelves look warm now' }).waitFor();
  const edge = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-cmp]')).getPropertyValue('--x')));
  for (const size of sizes) {
    await page.setViewportSize(viewport(size));
    await page.waitForTimeout(160);
    await el('[data-cmp]').scrollIntoViewIfNeeded();
    const box = await el('[data-cmp]').boundingBox();
    for (const share of [.25, .75]) {
      await page.touchscreen.tap(box.x + box.width * share, box.y + box.height / 2);
      const there = await edge();
      assert.ok(Math.abs(there - share * 100) < 8, name + ' slider at ' + size + ' stands at ' + there);
    }
    const problems = await page.evaluate(() => {
      const issues = document.documentElement.scrollWidth > innerWidth ? ['sideways page scroll'] : [];
      for (const n of document.querySelectorAll('button, a[href], select, textarea')) if (n.offsetWidth && n.offsetHeight && !n.closest('[inert]') && (n.offsetWidth < 40 || n.offsetHeight < 40)) issues.push('small ' + n.outerHTML.slice(0, 90));
      return issues;
    });
    assert.deepEqual(problems, [], name + ' Overview at ' + size.join('x') + ': ' + problems.join(', '));
    if (evidence) await page.screenshot({ path: path.join(evidence, name + '-overview-' + size.join('x') + '.png') });
  }
  await el('.ov-film button', { hasText: 'Try 1' }).tap();
  assert.equal(await el('.ov-evo-t b').innerText(), 'Try 1');
  await el('.ov-mins button', { hasText: '15 m' }).tap();
  assert.match(await el('.ov-mins + [data-act="ov-copy"]').getAttribute('data-say'), /15 min/);
  await el('iframe.ov-own').scrollIntoViewIfNeeded();
  await page.frameLocator('iframe.ov-own').locator('#o', { hasText: 'own page, parent closed' }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS', name, 'Overview by touch: slider, versions, time limit and a sandboxed page at', sizes.map(s => s.join('x')).join(', '));
  await context.close();
}

(async () => {
  if (evidence) fs.mkdirSync(evidence, { recursive: true });
  const browser = await webkit.launch();
  try {
    console.log('Playwright WebKit', browser.version());
    await exercise(browser, false);
    await exercise(browser, true);
    if (composed) { await overview(browser, false); await overview(browser, true); }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
