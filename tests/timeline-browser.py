#!/usr/bin/env python3
"""Synthetic browser checks, no server. Default: Python Playwright Chromium.

Use --stage for just the Stage checks, --overview for just the composed Overview, or --webkit for fold/rotate checks with Node Playwright
on the module path.
Set TIMELINE_EVIDENCE to a directory to save screenshots.
"""
import json
import os
import struct
import subprocess
import sys
import tempfile
import zlib
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="320"><rect width="640" height="320" fill="#163b35"/><text x="40" y="140" fill="#c8e6d4" font-family="sans-serif" font-size="52">12 rows checked</text><text x="40" y="210" fill="#c8e6d4" font-family="sans-serif" font-size="28">Synthetic snapshot</text></svg>'
STORE = "live-timeline:/:"
stamp = lambda t: t.isoformat(timespec="seconds")
SMALL = """() => [...document.querySelectorAll('button, a[href], input, select, textarea, [tabindex="0"]')].filter(el => {
  const r = el.getBoundingClientRect(); return r.width && r.height && !el.closest('[hidden]') && (r.width < 40 || r.height < 40); }).map(el => el.outerHTML.slice(0, 80))"""
ROWS = """() => { const l = document.querySelector('.m-live .list'), L = l.getBoundingClientRect(), b = Math.min(L.bottom, innerHeight);
  return [...l.querySelectorAll('.row')].filter(r => { const x = r.getBoundingClientRect(); return x.top >= L.top - .5 && x.bottom <= b + .5; }).length; }"""


def serve(page, html, feed, state=None):
    def handle(route):
        url = urlsplit(route.request.url)
        assert url.hostname == "timeline.test", route.request.url
        if url.path == "/":
            route.fulfill(body=html, content_type="text/html")
        elif url.path == "/live/events.json":
            route.fulfill(body="{" if state and state.get("malformed") else json.dumps(feed), content_type="application/json")
        elif url.path.endswith(".svg"):
            route.fulfill(body=SVG, content_type="image/svg+xml")
        else:
            route.fulfill(status=404, body="")
    page.route("**/*", handle)


def open_page(browser, html, feed, width=1280, height=900, scheme="dark", mode=None, init="", clock=False, state=None, hash=""):
    """mode is the view this browser remembers. Without one the page opens in Overview and this goes on to Live, or to Story for a finished run."""
    context = browser.new_context(viewport={"width": width, "height": height}, color_scheme=scheme)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if mode:
        init += f"localStorage.setItem('{STORE}mode', '{mode}');"
    if init:
        page.add_init_script(init)
    serve(page, html, feed, state)
    if clock:
        page.clock.install()
    page.goto("https://timeline.test/" + hash)
    page.locator("#runTitle").filter(has_text=feed["run"]["title"]).wait_for(state="attached")
    page.wait_for_function("document.querySelector('.app .body')?.children.length > 0")
    if not mode and not hash:
        go_on(page, feed)
    return context, page, errors


def go_on(page, feed=None):
    assert page.locator('.app.m-overview [data-mv="overview"][aria-pressed="true"]').count() >= 1, "a run opens in Overview"
    switch(page, "story" if (feed or {}).get("run", {}).get("done") else "live")


def switch(page, mode):
    page.locator(f'[data-mv="{mode}"]').filter(visible=True).first.click()
    page.locator(f".app.m-{mode}").wait_for()


def no_overflow(page, what):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"sideways scroll: {what}"


def demo_feed(feed):
    """Synthetic working run with a quiet lane, a decision, and linked results."""
    now = datetime.now(timezone.utc)
    ago = lambda m: stamp(now - timedelta(minutes=m))
    feed["run"].update(title="Atlas · Catalogue migration", start=ago(150), done=False, staleAfterMin=30,
                       digest=["The import now preserves every identifier. Two image batches await the final format decision."])
    feed["updated"] = ago(0)
    feed["headline"] = {"status": {"tone": "warn", "text": "Final checks", "note": "One format decision remains"},
                        "progress": {"value": 18, "of": 20, "label": "batches verified"},
                        "best": {"text": "All 12,400 IDs preserved", "eventId": "e9"},
                        "spend": {"usd": 18.4, "budgetUsd": 50}}
    feed["lanes"] = [feed["lanes"][0]] + [
        {"id": lane, "name": name, "short": "Verify" if lane == "check" else name, "model": model, "status": "running"}
        for lane, name, model in [("load", "Import", "astra"), ("check", "Verification", "luna"), ("art", "Images", "sol")]]
    feed["chapters"] = [{"id": "c1", "start": ago(150), "title": "Map the archive"},
                        {"id": "c2", "start": ago(85), "title": "Move the catalogue"},
                        {"id": "c3", "start": ago(38), "title": "Verify every batch"}]
    feed["events"] = []

    def beat(mins, lane, kind, title, summary, **extras):
        feed["events"].append(dict(id=f"e{len(feed['events']) + 1}", time=ago(mins), lane=lane, kind=kind,
                                   importance=2, title=title, summary=summary, **extras))

    beat(150, "load", "start", "Index the archive", "Group records by original identifier.", state="done", end=ago(108))
    beat(108, "load", "success", "Twenty batches mapped", "Every batch has a stable key.", causedBy=["e1"])
    beat(95, "art", "start", "Check image variants", "Compare storage and colour fidelity.", state="running")
    beat(83, "load", "start", "Transfer records", "Keep source IDs through the move.", state="done", end=ago(24))
    beat(76, "art", "review", "Two formats meet the brief", "Both retain the original colour profile.")
    beat(64, "check", "fail", "Duplicate names collide", "Two records share a display name.")
    beat(54, "load", "success", "Keys replace display names", "Duplicates import independently.")
    beat(38, "check", "start", "Verify each batch", "Compare source and destination checksums.", state="running")
    beat(24, "load", "breakthrough", "Every identifier survived the move", "12,400 source IDs match.", causedBy=["e4"])
    beat(16, "check", "success", "First sixteen batches match", "No checksum differences.", causedBy=["e8"])
    beat(12, "check", "success", "Two more batches pass", "Only the image batches remain.", causedBy=["e8"])
    beat(4, "load", "blocked", "Choose the image format", "WebP saves space. PNG preserves original bytes.",
         ask="Which format should the last two batches use?", choices=["WebP", "PNG"])
    feed["metrics"] = [{"name": "Verified", "value": n, "of": 20, "time": ago(m)} for n, m in [(4, 32), (16, 16), (18, 12)]]
    return feed


def insights(browser, html, feed):
    context, page, errors = open_page(browser, html, feed, clock=True)
    assert "4 wins" in page.locator(".pulse").inner_text()
    assert "vs 1 previous hour" in page.locator(".pulse").inner_text()
    assert page.locator(".hist i").count() == 12 and "Images" in page.locator(".signal").inner_text()
    assert "90%" in page.locator(".hcells").inner_text()
    page.evaluate("window.kept = document.querySelector('.list .row')")
    poll(page)
    assert page.evaluate("window.kept === document.querySelector('.list .row')")
    lane = page.locator(".lanes .lane").first
    lane.focus()
    focused_lane = lane.get_attribute("data-id")
    age = page.locator(".lanes .silent [data-since]").first
    old_age = age.inner_text()
    page.clock.fast_forward(35 * 60000)
    poll(page)
    assert page.evaluate("document.activeElement.dataset.id") == focused_lane
    assert age.inner_text() != old_age
    context.close()
    context, page, errors = open_page(browser, html, feed, mode="story", clock=True)
    age = page.locator(".facts dt").first
    old_age = age.inner_text()
    page.clock.fast_forward(35 * 60000)
    poll(page)
    assert age.inner_text() != old_age and not errors
    context.close()
    context, page, errors = open_page(browser, html, feed, clock=True)
    page.locator(".signal").click()
    assert "Two formats" in page.locator(".sheet-wrap").inner_text()
    page.keyboard.press("Escape")
    page.locator('[data-tab="measures"]').click()
    assert "70 pp" in page.locator(".lbody").inner_text()
    calls = []
    page.on("request", lambda req: calls.append(req.url))
    context.set_offline(True)
    page.wait_for_function("document.querySelector('#feedText').textContent.includes('Offline')")
    poll(page)
    assert calls == []
    feed["run"]["title"] = "Reconnected"
    context.set_offline(False)
    page.locator("#runTitle", has_text="Reconnected").wait_for(timeout=3000)
    assert len(calls) == 1 and not errors, (calls, errors)
    context.close()
    print("PASS insights, quiet-lane drilldown, unchanged DOM, offline pause and immediate reconnect")


def standalone(browser, work, feed):
    feed["events"][-1]["summary"] = '</script><img src=x onerror="window.attack=1">'
    feed["events"][-1]["choices"][0] = {"label": "WebP", "image": "live/thumbs/demo.png"}
    (work / "live/events.json").write_text(json.dumps(feed))
    path = work / "offline.html"
    subprocess.run([sys.executable, str(work / "live/export.py"), str(path)], check=True)
    for width in (390, 1280):
        context = browser.new_context(viewport={"width": width, "height": 844}, offline=True)
        page = context.new_page()
        errors, requests = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda req: requests.append(req.url))
        page.clock.install()
        page.goto(path.as_uri())
        page.locator("#feedText", has_text="Snapshot").wait_for(timeout=3000)
        go_on(page)
        if width < 700:
            page.locator(".quick").click()
        assert page.locator(".pulse").bounding_box()["y"] >= page.locator(".ltabs").bounding_box()["y"] + 40
        before = page.locator(".pulse").inner_text()
        page.clock.fast_forward("02:00:00")
        assert page.locator(".pulse").inner_text() == before
        assert not page.evaluate("window.attack || document.querySelector('img') !== null")
        no_overflow(page, "file export")
        for mode in ("story", "detail", "live"):
            switch(page, mode)
            no_overflow(page, mode)
        assert page.evaluate("localStorage.length") == 0
        assert requests == [path.as_uri()] and not errors, (requests, errors)
        context.close()
    print("PASS standalone file: frozen, no requests beyond document, no storage, inert markup, all modes")


def capture(browser, html, feed, folder):
    """Optional real browser evidence. No production page, browser profile or feed is opened."""
    folder.mkdir(parents=True, exist_ok=True)
    for width, height, theme in [(1440, 960, "dark"), (390, 844, "light"), (390, 844, "dark")]:
        context, page, errors = open_page(browser, html, feed, width, height, theme)
        if width == 390:
            page.screenshot(path=folder / f"map-{width}-{theme}.png")
            page.locator(".quick").click()
        page.screenshot(path=folder / f"now-{width}-{theme}.png")
        switch(page, "story")
        page.screenshot(path=folder / f"story-{width}-{theme}.png")
        assert not errors, errors
        context.close()
    size = {"width": 1440, "height": 960}
    with tempfile.TemporaryDirectory() as video_dir:
        context = browser.new_context(viewport=size, color_scheme="dark", record_video_dir=video_dir, record_video_size=size)
        page = context.new_page()
        serve(page, html, feed)
        page.goto("https://timeline.test/")
        page.wait_for_timeout(2300)
        go_on(page)
        page.locator(".signal").wait_for()
        page.wait_for_timeout(1500)
        page.locator(".signal").click()
        page.wait_for_timeout(2000)
        page.keyboard.press("Escape")
        page.locator('[data-tab="measures"]').click()
        page.wait_for_timeout(1800)
        switch(page, "story")
        page.wait_for_timeout(2700)
        page.locator("#updBtn").click()
        page.wait_for_timeout(2200)
        context.close()
        page.video.save_as(folder / "atlas-demo.webm")


def stage_example(browser, work):
    """Exercise the documented synthetic patch in both the live page and a real file export."""
    skill = ROOT / "skills/live-timeline"
    run = lambda script, *args, **kw: subprocess.run(
        [sys.executable, str(script), *map(str, args)], capture_output=True, check=True, **kw)
    run(skill / "scripts/init.py", work, "--empty", "--no-t3", "--tz", "UTC", "--lanes", "main:Luna")
    patch = json.loads((skill / "references/stage-example.json").read_text(encoding="utf-8"))
    patch["events"][0].update(detail="DETAIL_SENTINEL", thread="THREAD_SENTINEL",
                              links=[{"path": "LINK_SENTINEL.md", "label": "Evidence"}])
    run(work / "live/patch.py", input=json.dumps(patch).encode())
    html = (work / "live-timeline.html").read_text(encoding="utf-8")
    feed = json.loads((work / "live/events.json").read_text(encoding="utf-8"))
    file = work / "stage.html"
    run(work / "live/export.py", file)
    assert "_SENTINEL" not in file.read_text(encoding="utf-8")
    sizes = [(1440, 900), (382, 580), (951, 585), (669, 867)]
    expected = [feed["run"]["title"], feed["chapters"][0]["title"], feed["events"][1]["title"],
                feed["events"][2]["title"], feed["chapters"][1]["title"],
                *(e["title"] for e in feed["events"][3:]), feed["metrics"][0]["name"]]
    for offline in (False, True):
        name = "snapshot" if offline else "live"
        context = browser.new_context(viewport=dict(width=1440, height=900), has_touch=True, offline=offline,
                                      color_scheme="light" if offline else "dark", reduced_motion="reduce")
        page = context.new_page()
        errors, requests = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda req: requests.append(req.url))
        if not offline:
            serve(page, html, feed)
        page.goto(file.as_uri() if offline else "https://timeline.test/")
        el, press = page.locator, page.keyboard.press
        stage = el(".stage")
        page.set_default_timeout(5000)
        go_on(page, feed)
        el(".m-story .stage-start:visible").first.click()
        assert ("Snapshot" if offline else "As of") in el(".st-time").inner_text()
        assert page.evaluate("document.activeElement.matches('.st-page')")
        before = requests.copy()
        for width, height in sizes:
            page.set_viewport_size(dict(width=width, height=height))
            press("Home")
            for i, title in enumerate(expected):
                if i:
                    press("ArrowRight")
                assert el(".st-page h2").all_text_contents() == [title]
                assert el(".st-count").inner_text() == f"{i+1:02d} / 09"
                assert stage.evaluate("""s => {
                  const p = s.querySelector('.st-page');
                  const controls = [...s.querySelectorAll('button, select')].filter(x=>x.offsetWidth);
                  return s.scrollWidth <= innerWidth && s.scrollHeight <= innerHeight
                    && p.scrollWidth === p.clientWidth && p.scrollHeight <= p.clientHeight + 1
                    && !s.getAnimations({subtree:true}).length && controls.every(x=>{
                      const r=x.getBoundingClientRect();
                      return r.width>=40 && r.height>=40 && r.left>=0 && r.right<=innerWidth
                        && r.top>=0 && r.bottom<=innerHeight;
                    });
                }"""), (name, width, height, title)
                if i == 1:
                    assert feed["chapters"][0]["digest"] in stage.inner_text()
                    assert feed["chapters"][0]["outcome"] in stage.inner_text()
                if i == 8:
                    assert "25 pp" in stage.inner_text() and el(".st-plot circle").count() == 3
                if os.environ.get("TIMELINE_EVIDENCE") and i in (0, 1, 2, 7, 8):
                    dest = Path(os.environ["TIMELINE_EVIDENCE"]) / f"{name}-{width}x{height}-{i+1:02d}.png"
                    page.screenshot(path=dest)
        assert requests == before
        press("Home")
        touch = context.new_cdp_session(page)
        for kind, x in [("touchStart", 460), ("touchMove", 365), ("touchMove", 240), ("touchEnd", None)]:
            touch.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": 300}] if x else []})
        touch.detach()
        assert el(".st-page h2").inner_text() == expected[1]
        press("Home")
        press("Space")
        press("PageDown")
        el(".st-link").first.tap()
        assert "Check the North Pier gauge" in stage.inner_text() and "_SENTINEL" not in stage.inner_text()
        assert el(".st-count").inner_text() == "03 / 09" and "Return" in el(".st-next").inner_text()
        el(".st-next").tap()
        el(".st-link").last.tap()
        assert el(".st-page h2").inner_text() == expected[3]
        press("ArrowLeft")
        press("PageUp")
        assert el(".st-page h2").inner_text() == expected[1]
        el(".st-index select").select_option("4")
        assert el(".st-page h2").inner_text() == expected[4]
        press("End")
        press("ArrowRight")
        assert el(".st-page h2").inner_text() == expected[-1]
        el(".st-next").focus()
        press("Tab")
        assert page.evaluate("document.activeElement.matches('.st-exit')")
        press("Shift+Tab")
        press("Enter")
        assert not stage.is_visible() and page.evaluate("document.activeElement.matches('.stage-start')")
        # Start half-way through Story. Check actual focus, deep link, open beat and scroll coordinate.
        el("#c-c2 .chh").click()
        el("#c-c2 .bh").first.click()
        here = el("#c-c2 .stage-here")
        here.focus()
        page.evaluate("document.querySelector('#c-c2').scrollIntoView()")
        place = page.evaluate("[scrollY, location.href, document.querySelector('.beat.open').id]")
        assert place[0] > 0
        press("Enter")
        assert el(".st-page h2").inner_text() == expected[4]
        press("ArrowRight")
        press("Escape")
        assert page.evaluate("document.activeElement.matches('#c-c2 .stage-here')")
        assert page.evaluate("[scrollY, location.href, document.querySelector('.beat.open').id]") == place
        if offline:
            assert requests == [file.as_uri()] and page.evaluate("localStorage.length") == 0
        assert not errors, errors
        context.close()
        print("PASS Stage", name, "all nine slides, light/dark, controls, reduced motion, links, return and resizes", sizes)


def stage_edge_cases(browser, html, base):
    feed = demo_feed(base())
    context, page, errors = open_page(browser, html, feed, 382, 580, clock=True)
    el, press = page.locator, page.keyboard.press
    page.set_default_timeout(5000)
    el(".list").evaluate("l=>l.scrollTop=175")
    row = el('.list [data-ev="e9"]')
    row.focus()
    top = row.bounding_box()["y"]
    press("s")
    press("ArrowRight")
    page.evaluate("window.held = [document.activeElement, document.querySelector('.st-scene')]")
    assert el(".st-scene").evaluate("e=>getComputedStyle(e).animationName") == "st-turn"
    for i in (1, 2):
        feed["events"].append({**feed["events"][1], "id": f"added{i}", "time": feed["updated"], "title": f"Added {i}"})
        poll(page)
        assert el(".st-news").inner_text() == f"+{i} new"
        assert page.evaluate("held[0] === document.activeElement && held[1] === document.querySelector('.st-scene')")
        assert el(".list .row").count() == 12
    press("Escape")
    assert el(".list .row").count() == 14 and page.evaluate("document.activeElement.dataset.ev") == "e9"
    assert abs(row.bounding_box()["y"] - top) <= 1
    page.set_viewport_size(dict(width=1440, height=900))
    assert el('.hc[data-ev="e9"]').is_visible()
    row.focus()
    press("s")
    feed["headline"]["status"]["text"] = "Still checking"
    poll(page)
    press("Escape")
    assert row.evaluate("r => document.activeElement === r"), "restore the stream row, even with the same event in Now"
    page.set_viewport_size(dict(width=382, height=580))
    switch(page, "detail")
    el(".qbar [data-id=ask]").click()
    el(".lh .q").fill("s")
    press("s")
    assert not el(".stage").is_visible()
    el(".lh .q").fill("")
    el(".stage-start:visible").first.click()
    before = page.url
    press("ArrowDown")
    press("j")
    press("Escape")
    assert page.url == before and not errors, errors
    context.close()

    feed = small_feed(base())
    feed.update(chapters=[], events=[], metrics=[])
    context, page, errors = open_page(browser, html, feed, clock=True)
    el, press = page.locator, page.keyboard.press
    assert el(".stage-start:visible").first.is_disabled()
    press("s")
    assert not el(".stage").is_visible()
    feed["events"] = [dict(id="one", lane="a", time=feed["updated"], kind="update", importance=1,
                           title="Just one beat", summary="</script><img src=x> " + "A" * 900)]
    poll(page)
    press("s")
    assert el(".st-count").inner_text() == "01 / 01" and el(".stage img").count() == 0
    assert el(".st-page").evaluate("e=>e.scrollHeight>e.clientHeight && e.scrollWidth===e.clientWidth")
    press("ArrowDown")
    assert el(".st-page").evaluate("e=>e.scrollTop>0")
    press("Escape")
    feed["events"].extend([{**feed["events"][0], "id": "two", "title": "Correction", "summary": "Replaces one", "supersedes": "one"},
                           {**feed["events"][0], "id": "three", "causedBy": ["one", "two"], "summary": "Third beat"}])
    for name, points in [("Single", [(4, "kg")]), ("Mixed", [(1, "s"), (3, "m"), (6, "s")]),
                         ("Percent", [(90, "%"), (80, "%")]), ("Flat", [(2, ""), (2, "")])]:
        feed["metrics"].extend(dict(name=name, time=feed["updated"], unit=u, value=v) for v, u in points)
    feed["metrics"].append(dict(name="Gone", time=feed["updated"], event="one", value=42))
    poll(page)
    press("s")
    assert el(".st-count").inner_text() == "01 / 06" and el(".st-link").count() == 1
    press("ArrowRight")
    assert el(".st-link").count() == 1
    for label, delta in [("Single", ""), ("Mixed", ""), ("Percent", "▼ 10 pp"), ("Flat", "no change")]:
        press("ArrowRight")
        assert el(".st-page h2").inner_text() == label
        if delta:
            assert delta in el(".st-change").inner_text()
        else:
            assert not el(".st-change,.st-plot").count()
    press("Escape")
    feed["events"].append({**feed["events"][0], "id": "z", "title": "Two causes", "summary": "Both matter",
                           "causedBy": ["two", "three"], "numbers": [{"label": "Rate", "value": 0.0001, "unit": "%"}]})
    poll(page)
    press("s")
    press("ArrowRight")
    press("ArrowRight")
    assert "0.0001%" in el(".st-figures").inner_text()
    el(".st-link select").select_option(label="Correction")
    assert "Replaces one" in el(".st-page").inner_text()
    press("Escape")
    assert not errors, errors
    context.close()
    print("PASS Stage queued updates, reader anchor, shortcut scope, empty and chapterless runs, long text, replacements and units")


def picture(path, shade, size=(320, 180)):
    """A gradient as a PNG, so that two of them differ only in brightness."""
    w, h = size
    rows = b"".join(b"\0" + b"".join(bytes((min(255, shade + x * 90 // w), min(255, shade + y * 90 // h), shade)) for x in range(w)) for y in range(h))
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


OWN_PAGE = """<!doctype html><p id="o"></p><script>let far = 'open'; try { parent.document.title } catch { far = 'closed' }
document.getElementById('o').textContent = 'own page, parent ' + far</script>"""


def composed(work, now):
    """A run whose Overview was composed: a slider, three versions, a time limit and a page of its own."""
    live = work / "live"
    subprocess.run([sys.executable, str(ROOT / "skills/live-timeline/scripts/init.py"), str(work), "--title", "Warmer catalogue", "--owner", "Owner", "--tz", "UTC", "--no-t3"],
                   check=True, capture_output=True, env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"))
    items = []
    for n, shade in enumerate((30, 90, 150), 1):
        picture(live / f"media/a00{n}.png", shade)
        items.append({"id": f"a00{n}", "kind": "image", "src": f"live/media/a00{n}.png", "w": 320, "h": 180, "t": stamp(now - timedelta(minutes=40 - n * 10))})
    (live / "media.json").write_text(json.dumps({"v": 1, "backedUp": 3, "items": items}))
    (live / "front").mkdir(exist_ok=True)
    (live / "front/own.html").write_text(OWN_PAGE)
    front = {"v": 1, "asOf": stamp(now), "lenses": ["interface"], "hero": {"name": "Catalogue", "headline": "The shelves look warm now", "media": ["a003"]},
             "outlook": {"phase": "building", "low": 30, "high": 90, "at": stamp(now), "why": "One helper is left.", "advice": "run",
                         "options": {"run": {"get": "Every shelf."}, "box": {"minutes": 60, "get": "The first shelf."}, "wrap": {"get": "What works."}}},
             "calls": [], "captions": {"a001": "Cold light", "a003": "Warm light"},
             "blocks": [{"id": "look", "type": "compare", "title": "The same shelf", "before": "a001", "after": "a003", "labels": ["Public", "Beta"]},
                        {"id": "steps", "type": "evolution", "title": "Three tries", "frames": [{"media": f"a00{n}", "label": f"Try {n}"} for n in (1, 2, 3)]},
                        {"id": "own", "type": "html", "title": "A drawing of its own", "src": "live/front/own.html", "height": 160}]}
    (live / "front.json").write_text(json.dumps(front))
    return front


def composed_page(browser, work):
    """The composed Overview, live and as one exported file. Its parts answer mouse and keyboard, and news does not undo what the reader did."""
    now = datetime.now(timezone.utc)
    front, offline = composed(work, now), work.parent / "composed.html"
    subprocess.run([sys.executable, str(work / "live/export.py"), str(offline)], check=True, capture_output=True)
    edge = "getComputedStyle(document.querySelector('[data-cmp]')).getPropertyValue('--x').trim()"

    def files(route):
        name = urlsplit(route.request.url).path.lstrip("/") or "live-timeline.html"
        if (work / name).is_file():
            route.fulfill(path=work / name)
        else:
            route.fulfill(status=404, body="")

    for how, width, scheme in [("live", 1280, "dark"), ("live", 390, "light"), ("file", 1280, "light"), ("file", 390, "dark")]:
        what = f"{how} at {width}"
        context = browser.new_context(viewport={"width": width, "height": 844}, color_scheme=scheme, offline=how == "file", reduced_motion="reduce")
        page, errors, asked = context.new_page(), [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: asked.append(r.url))
        page.clock.install()
        if how == "live":
            page.route("**/*", files)
        page.goto("https://timeline.test/" if how == "live" else offline.as_uri())
        page.locator(".m-overview h1", has_text=front["hero"]["headline"]).wait_for()
        # The slider moves the edge between the two pictures, also from the keyboard.
        assert page.evaluate(edge) == "50%", what
        slider = page.locator("[data-cmp] input")
        slider.scroll_into_view_if_needed()
        box = page.locator("[data-cmp]").bounding_box()
        page.mouse.click(box["x"] + box["width"] * .2, box["y"] + box["height"] / 2)
        there = float(page.evaluate(edge)[:-1])
        assert 13 <= there <= 27, (what, there)
        slider.press("ArrowRight")
        assert float(page.evaluate(edge)[:-1]) == there + 1, what
        # Every version can be opened, and the focus stays on its button.
        big = page.locator(".ov-evo-m img")
        first = big.get_attribute("src")
        page.locator(".ov-film button", has_text="Try 2").click()
        assert big.get_attribute("src") != first and page.locator(".ov-evo-t b").inner_text() == "Try 2", what
        assert page.locator('.ov-film button[aria-pressed="true"]').evaluate("e => e === document.activeElement"), what
        # The chosen time limit is in the message that gets copied.
        page.locator(".ov-mins button", has_text="30 m").click()
        assert "30 min" in page.locator('.ov-mins + [data-act="ov-copy"]').get_attribute("data-say"), what
        # A page of its own runs its script and cannot reach the page around it.
        own = page.locator("iframe.ov-own")
        own.scroll_into_view_if_needed()
        page.frame_locator("iframe.ov-own").locator("#o", has_text="own page, parent closed").wait_for(timeout=5000)
        assert own.get_attribute("sandbox") == "allow-scripts", what
        no_overflow(page, what)
        if width == 390:
            small = page.evaluate(SMALL)
            assert not small, (what, small)
        if how == "live":
            kept, news = page.evaluate(edge), {**front, "hero": {**front["hero"], "headline": f"News at {width}"}}
            (work / "live/front.json").write_text(json.dumps(news))
            poll(page)
            page.locator(".m-overview h1", has_text=f"News at {width}").wait_for()
            assert page.evaluate(edge) == kept and page.locator(".ov-evo-t b").inner_text() == "Try 2", what
            (work / "live/front.json").write_text(json.dumps(front))
        else:
            assert asked[0] == offline.as_uri() and all(u.startswith(("data:", "about:", "blob:")) for u in asked[1:]), (what, [u[:120] for u in asked])
        assert not errors, (what, errors)
        context.close()
    print("PASS composed Overview: slider, versions, time limit and a sandboxed page, live and exported, at 1280 and 390")


def recorded(now):
    """A pulse as the recorder writes it, with every field that the page reads."""
    t = lambda m: stamp(now - timedelta(minutes=m))
    return {"v": 1, "asOf": t(0), "run": {"title": "Warmer", "start": t(300), "last": t(1), "state": "running", "prs": [{"number": 7, "url": "https://example.com/7", "title": "Warm", "state": "open"}]},
            "lanes": [{"id": "lead", "name": "Lead", "short": "Lead", "model": "opus", "lead": True, "state": "running", "start": t(300), "now": {"t": t(1), "text": "Reads"}, "tools": 90, "commits": 3, "edits": 20},
                      {"id": "light", "name": "Light", "short": "Light", "model": "sol", "state": "done", "start": t(200), "end": t(20), "now": {"t": t(20), "text": "Done"}, "tools": 40, "commits": 2, "edits": 9},
                      {"id": "frame", "name": "Frame", "short": "Frame", "model": "sol", "state": "failed", "why": "usage limit", "start": t(90), "end": t(30), "now": {"t": t(30), "text": "Halfway"}, "tools": 12}],
            "beat": {"from": int((now - timedelta(minutes=300)).timestamp()), "step": 600, "lanes": {"lead": [1, 4, 2], "light": [0, 3, 1], "frame": [0, 0, 1]}},
            "you": [{"id": "y1", "t": t(120), "text": "Make it warmer", "after": {"lanes": 1, "commits": 2, "files": 3}}, {"id": "y2", "t": t(40), "text": "And quieter", "after": {"lanes": 1, "commits": 1, "files": 2}}], "asks": [], "plan": {"done": 2, "of": 5}, "ships": [{"t": t(30), "lane": "light", "kind": "commit", "text": "Warm light", "sha": "abc1234"}],
            "checks": [{"t": t(25), "lane": "light", "pass": 9, "fail": 1}], "counts": {"commits": 5, "edits": 29, "tools": 130, "image": 3, "video": 1, "audio": 1}, "pace": {"phase": "building", "low": 90, "high": 180, "basis": ["one lane working"]}, "left": {"outside": 4, "big": 2}}


ATTACK = '"><img src=x onerror="window.attack=1">\'><svg onload="window.attack=1">'


# Which fields of front.py's own rules an example does not use, and what the rules say against it.
UNUSED = """import json, front
f = front.load()
def miss(fields, values, path):
    out = []
    for k, rule in fields.items():
        have = [v[k] for v in values if v.get(k) not in (None, "")]
        out += [f"{path}.{k}: not in the example"] if not have else miss(rule.fields, [x for v in have for x in (v if isinstance(v, list) else [v])], f"{path}.{k}") if hasattr(rule, "fields") else []
    return out
out = front.check(f) + miss(front.HERO, [f["hero"]], "hero") + miss(front.OUTLOOK, [f["outlook"]], "outlook") + miss(front.CALL, f["calls"], "call") + miss(front.COMMON, f["blocks"], "block")
for kind, fields in front.TYPES.items():
    out += miss(fields, [b for b in f["blocks"] if b["type"] == kind], kind)
print(json.dumps(out))"""


def everything(work, now):
    """An Overview that uses every field there is: each kind of block, and every field of each."""
    front, t = composed(work, now), stamp(now)
    front["told"] = {"passes": 3, "by": "sonnet", "tokens": 41000}
    front["hero"].update(lede="Three tries, one kept.", facts=[{"value": 3, "from": 1, "label": "lamps"}], links=[{"label": "Open", "url": "https://example.com/"}])
    way = {"get": "What works.", "skip": "The last shelf.", "cost": "Nothing", "say": "Go on", "minutes": 60}
    front["outlook"].update(heading="Every shelf", left=[{"text": "Merge", "state": "next"}], options={"run": way, "box": way, "wrap": way, "steer": [{"why": "Too dark", "say": "Make it lighter"}]})
    front["calls"] = [{"id": "y1", "at": t, "said": "Make it warmer", "did": "It glows now", "pushed": "further", "proof": "a002", "before": "a001", "after": "a003", "fact": {"from": 1, "to": 3, "label": "lamps"}, "updated": t}]
    look, own = front["blocks"][0], front["blocks"][2]
    look.update(view="slide", note="Same lamp", at=t, updated=t, nav="Shelf", wide=True, lens="interface")
    front["blocks"][1]["frames"][0].update(note="Too cold", at=t)
    front["blocks"] = [look, front["blocks"][1], own] + [{"id": "b-" + b["type"], "title": "One finding", **b} for b in (
        {"type": "moment", "media": ["a002"]}, {"type": "watch", "media": ["a001"]}, {"type": "gallery", "media": ["a001", "a002"]},
        {"type": "numbers", "items": [{"label": "Load", "from": 9, "to": 3, "unit": "s", "better": "down", "note": "On one machine"}]},
        {"type": "trend", "metric": "", "points": [{"x": "Mon", "y": 9, "at": t}, {"x": "Tue", "y": 3, "at": t, "label": "Cache"}], "unit": "s", "better": "down", "target": {"y": 4, "label": "goal"}},
        {"type": "decision", "options": [{"label": "One", "note": "Slow", "media": "a001"}, {"label": "Two", "chosen": True}], "why": "Cheaper", "effect": "Shipped", "by": "Owner"},
        {"type": "hunt", "symptom": "It was dark", "suspects": [{"text": "Lamp", "verdict": "cleared", "how": "Swapped"}, {"text": "Cache", "verdict": "cause"}], "cause": "The cache", "fix": "Cleared", "proof": "It glows", "media": "a003"},
        {"type": "diagram", "nodes": [{"id": "a", "label": "Shelf", "group": "Shop", "note": "Wood"}, {"id": "b", "label": "Lamp", "state": "new"}], "edges": [{"from": "a", "to": "b", "label": "light", "state": "new"}], "beforeLabel": "Then", "afterLabel": "Now"},
        {"type": "steps", "steps": [{"title": "Look", "state": "done", "note": "ok", "media": "a001"}, {"title": "Merge", "state": "next"}]},
        {"type": "table", "cols": ["A", "B"], "rows": [["x", "1"]], "best": [0]}, {"type": "code", "file": "a.ts", "before": "a()", "after": "b()", "lang": "ts"},
        {"type": "open", "items": [{"text": "A real shop", "kind": "unknown"}]})]
    (work / "live/front.json").write_text(json.dumps(front))
    out = json.loads(subprocess.run([sys.executable, "-B", "-c", UNUSED], cwd=work / "live", check=True, capture_output=True, text=True).stdout)
    assert out == ["trend.metric: not in the example"], out  # a metric or points: this one has points
    return front


def hostile_page(browser, work):
    """The page shows three files that other programs write. Whatever stands in one of their fields, it is shown as text or not at all. And an outlook that has run out gives way."""
    now = datetime.now(timezone.utc)
    front = everything(work, now)
    front["hero"]["facts"][0].update(since=5, html="x")  # fields that the rules do not know
    whole = {"front": front, "pulse": recorded(now), "media": {**json.loads((work / "live/media.json").read_text()), "bytes": 9000}}
    context = browser.new_context(viewport={"width": 1280, "height": 844}, reduced_motion="reduce")
    page, served, turn, errors = context.new_page(), dict(whole), 0, []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.clock.install()

    def files(route):
        name = urlsplit(route.request.url).path.lstrip("/") or "live-timeline.html"
        stem = Path(name).stem
        if name in ("live/front.json", "live/pulse.json", "live/media.json"):
            route.fulfill(content_type="application/json", body=json.dumps({**served[stem], "turn": turn}))
        elif (work / name).is_file():
            route.fulfill(path=work / name)
        else:
            route.fulfill(status=404, body="")

    def look():
        """Reads at once, as after a lost network, and waits until the page holds all three files of this turn: a field that comes too late would pass unseen."""
        nonlocal turn
        turn += 1
        page.evaluate("dispatchEvent(new Event('online'))")
        for _ in range(150):
            if page.evaluate("n => ['front', 'pulse', 'media'].every(k => LT.extra[k].turn === n)", turn):
                return
            page.wait_for_timeout(20)
        raise AssertionError(f"the page never read turn {turn}")

    def ways(value, way=()):
        """Every kind of field once: the same key in all items of a list counts as one."""
        if isinstance(value, dict):
            return {w for k, v in value.items() for w in ways(v, (*way, k))}
        return {w for v in value for w in ways(v, (*way, "*"))} if isinstance(value, list) else {way}

    def put(value, way):
        if not way:
            return ATTACK
        if way[0] == "*":
            return [put(v, way[1:]) for v in value] if isinstance(value, list) else value
        return {**value, way[0]: put(value[way[0]], way[1:])} if isinstance(value, dict) and way[0] in value else value

    page.route("**/*", files)
    page.goto("https://timeline.test/")
    page.locator(".m-overview h1", has_text=front["hero"]["headline"]).wait_for()
    text = page.locator(".m-overview").inner_text()
    assert "4 outside its folders" in text and "2 over the size limits" in text, text
    fields = [(name, way) for name, value in whole.items() for way in sorted(ways(value))]
    for name, way in fields:
        served[name] = put(whole[name], way)
        look()
        served[name] = whole[name]
        found = page.evaluate("[window.attack, document.querySelectorAll('img[src=\"x\"], svg[onload]').length]")
        assert found == [None, 0] and not errors, (name, way, found, errors)
    look()
    assert page.locator(".m-overview h1", has_text=front["hero"]["headline"]).count(), "the page shows the good files again"
    # Three hours later the outlook of 30 to 90 minutes is over: the recorder's own range counts and nothing is suggested any more.
    late = now - timedelta(hours=3)
    served["front"] = {**front, "outlook": {**front["outlook"], "at": stamp(late)}}
    look()
    says = page.locator("#ov-outlook").inner_text()
    assert "One helper is left" not in says and "Suggested" not in says and "one lane working" in says and "What works." in says, says
    # While it runs, the gallery starts with what was made for the owner, and an hour of age costs a point.
    aged = lambda n, score, hours: {**whole["media"]["items"][n], "score": score, "t": stamp(now - timedelta(hours=hours))}
    served["front"], served["media"] = front, {**whole["media"], "items": [aged(0, 30, 0), aged(1, 43, 5), aged(2, 43, 20)]}
    look()
    order = page.evaluate("[...document.querySelectorAll('#ov-made .ov-made img')].map(i => i.src.match(/a00\\d/)[0])")
    assert order == ["a002", "a001", "a003"], order
    # A helper that broke off did not finish, and a lead that broke off brought no result.
    earlier, reads = {**front, "asOf": stamp(now - timedelta(minutes=60))}, lambda what: " ".join(page.locator(what).first.inner_text().split())
    broke = {**whole["pulse"]["lanes"][2], "id": "again", "why": "rate limit"}
    for more, says in (([], "1 helper stopped: usage limit · 1 helper finished"), ([broke], "2 helpers stopped with an error · 1 helper finished")):
        served["front"], served["pulse"] = earlier, {**whole["pulse"], "lanes": [*whole["pulse"]["lanes"], *more]}
        look()
        assert says in reads(".ov-since"), (says, reads(".ov-since"))
    assert reads(".ov-ln.failed .nm small").endswith("· stopped: usage limit") and "stopped with an error" in reads("#ov-lanes .ov-key"), reads("#ov-lanes")
    # Of dozens of helpers the page shows those at work, those that broke off, the latest and the longest. One press shows the others, and they stay.
    ran = lambda n, minutes, state="done": {"id": f"h{n}", "name": f"Helper {n}", "state": state, "start": stamp(now - timedelta(minutes=250 - n)), "end": None if state == "running" else stamp(now - timedelta(minutes=250 - n - minutes))}
    crowd, named = [whole["pulse"]["lanes"][0], ran(0, 1, "failed"), *(ran(n, 30 - n) for n in range(1, 23)), ran(249, 1, "running")], lambda: [b.inner_text() for b in page.locator(".ov-ln .nm b").all()]
    served["pulse"] = {**whole["pulse"], "lanes": crowd}
    look()
    assert named() == ["Lead", *(f"Helper {n}" for n in (*range(9), *range(18, 23), 249))] and "16 of 25 shown" in reads("#ov-lanes .ov-h"), (named(), reads("#ov-lanes .ov-h"))
    page.get_by_role("button", name="Show all 25").click()
    for _ in "again":
        assert len(named()) == 25 and "shown" not in reads("#ov-lanes .ov-h") and not page.get_by_role("button", name="Show all 25").count(), named()
        assert page.evaluate("Math.abs(document.querySelector('[data-over]').getBoundingClientRect().bottom - document.querySelector('.ov-axis').getBoundingClientRect().top) < 2"), "the owner's messages run through every row"
        look()
    ended = {**whole["pulse"]["run"], "state": "done", "end": stamp(now)}
    for run, pill, eye in (({**ended, "stopped": "usage limit"}, "Stopped usage limit", "Stopped: usage limit"), (ended, "Finished", "The result")):
        served["front"], served["pulse"] = front, {**whole["pulse"], "run": run}
        look()
        assert reads("#feedText").startswith(pill) and reads(".ov-eye b").lower() == eye.lower(), (reads("#feedText"), reads(".ov-eye"))
    # Nothing in the two words of a reason runs, either: they are read only once a run is over.
    served["pulse"] = {**whole["pulse"], "run": {**ended, "stopped": ATTACK}}
    look()
    assert page.evaluate("[window.attack, document.querySelectorAll('img[src=\"x\"], svg[onload]').length]") == [None, 0] and "onerror" in reads(".ov-eye b").lower(), reads(".ov-eye")
    served["pulse"] = whole["pulse"]
    # A run of which nothing could be backed up still says what was left alone.
    served["media"] = {"v": 1, "backedUp": 0, "items": []}
    look()
    says = page.locator("#ov-made").inner_text()
    assert "6 files not backed up: 4 outside its folders, 2 over the size limits" in says, says
    context.close()
    print(f"PASS no field of the recorder's or the teller's files runs anything ({len(fields)} fields), an outlook that has run out gives way, what broke off is not called finished, dozens of helpers fold, and files left alone are counted without a picture")


def main():
    with tempfile.TemporaryDirectory(prefix="timeline-browser-") as tmp:
        work = Path(tmp) / "work"
        subprocess.run([sys.executable, str(ROOT / "skills/live-timeline/scripts/init.py"), str(work),
                        "--title", "Catalogue import", "--owner", "Owner", "--tz", "UTC", "--no-t3"],
                       check=True, capture_output=True, env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"))
        base = lambda: json.loads((work / "live/events.json").read_text())
        if sys.argv[1:] == ["--webkit"]:
            (work / "live/events.json").write_text(json.dumps(demo_feed(base())), encoding="utf-8")
            subprocess.run([sys.executable, str(work / "live/export.py"), str(work / "offline.html")], check=True)
            composed(work.parent / "composed", datetime.now(timezone.utc))
            subprocess.run([sys.executable, str(work.parent / "composed/live/export.py"), str(work.parent / "composed.html")], check=True, capture_output=True)
            subprocess.run(["node", str(ROOT / "tests/timeline-webkit.cjs"), str(work), str(work.parent / "composed")], check=True)
            return
        from playwright.sync_api import sync_playwright
        html = (work / "live-timeline.html").read_text(encoding="utf-8")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("TIMELINE_CHROMIUM"))
            if sys.argv[1:] != ["--overview"]:
                stage_example(browser, work.parent / "stage")
                stage_edge_cases(browser, html, base)
            if sys.argv[1:] == ["--stage"]:
                browser.close()
                return
            composed_page(browser, work.parent / "composed")
            hostile_page(browser, work.parent / "hostile")
            if sys.argv[1:] == ["--overview"]:
                browser.close()
                return
            finished_import(browser, html, base())
            busy_feed(browser, html, base())
            story_and_lanes(browser, html, base())
            finished_with_open_start(browser, html, base())
            live_controls(browser, html, base())
            phones(browser, html, base())
            refresh_cases(browser, html, base)
            layout_cases(browser, html, base)
            insights(browser, html, demo_feed(base()))
            if os.environ.get("TIMELINE_EVIDENCE"):
                capture(browser, html, demo_feed(base()), Path(os.environ["TIMELINE_EVIDENCE"]))
            standalone(browser, work, demo_feed(base()))
            browser.close()


def finished_import(browser, html, feed):
    """A finished two-beat run with a snapshot: images and their full links, update text, cached-feed fallback."""
    now = datetime.now(timezone.utc)
    start = now - timedelta(hours=4)
    feed["run"].update(start=stamp(start), done=True)
    feed["chapters"][0].update(title="Checking the import", start=stamp(start), summary="Two passes close a small catalogue import.")
    for lane in feed["lanes"]:
        lane["status"] = "done"
    feed["events"] = [
        {"id": "e001", "time": stamp(start), "lane": "main", "kind": "start", "importance": 2, "chapter": "c1", "state": "done",
         "title": "Import starts with twelve rows", "summary": "The initial pass checks ids and required fields."},
        {"id": "e002", "time": stamp(now), "lane": "main", "kind": "success", "importance": 3, "chapter": "c1",
         "title": "All twelve rows pass verification", "summary": "The second pass confirms every stored row.",
         "why": "The owner can inspect the result and the evidence together.", "causedBy": ["e001"],
         "images": [{"path": "live/thumbs/check.svg", "caption": "Synthetic batch result", "full": "assets/check.svg"}]}]
    feed["headline"].update(status={"tone": "done", "text": "Import verified", "note": "Synthetic demonstration"},
                            progress={"value": 12, "of": 12, "label": "rows checked"}, best={"text": "12 of 12 rows match", "eventId": "e002"})
    for width in (1440, 390):
        for scheme in ("light", "dark"):
            state = {"malformed": False}
            context, page, errors = open_page(browser, html, feed, width, 1100, scheme, clock=True, state=state)
            assert page.locator('.app.m-story [data-mv="story"][aria-pressed="true"]').count() >= 1
            page.wait_for_function("(() => { const i = document.querySelector('.film-s img'); return i && i.complete && i.naturalWidth > 0; })()")
            assert page.locator("#feed").is_visible() and "Finished" in page.locator("#feedText").inner_text()
            assert "12 of 12 rows match" in page.locator(".hcells").inner_text()
            no_overflow(page, f"story {width}")
            page.locator(".film-s button").first.click()
            page.locator('[data-beat="e002"] .ed-imgs img').wait_for()
            assert page.locator('[data-beat="e002"] .ed-imgs a').get_attribute("href") == "assets/check.svg"
            page.locator("#updBtn").click()
            assert "All twelve rows" in page.locator("#updText").input_value()
            page.keyboard.press("Escape")
            switch(page, "live")
            assert page.locator(".m-live .brk").count() > 0, "the run map folds the four quiet hours"
            page.locator('.list .row[data-ev="e002"] .ri img').wait_for()
            no_overflow(page, f"live {width}")
            state["malformed"] = True
            page.clock.run_for(61000)
            page.wait_for_function("document.querySelector('#feedText').textContent.includes('Last good copy')")
            assert page.locator('.list .row[data-ev="e002"]').count() == 1, "the last good story stays on screen"
            assert not errors, errors
            print(f"PASS width={width} theme={scheme}: Story, image and full link, folded gap, update draft, cached-feed fallback, no overflow or JS errors")
            context.close()


def finished_with_open_start(browser, html, feed):
    """A finished run whose log never closed a start: nothing reads as running and busy time stops at the run's end."""
    start = datetime.now(timezone.utc) - timedelta(hours=30)
    feed["run"].update(start=stamp(start), done=True)
    feed["lanes"] = [{"id": "build", "name": "Build", "short": "Build", "status": "done", "model": "opus"}]
    feed["chapters"][0].update(start=stamp(start))
    feed["events"] = [
        {"id": "e1", "time": stamp(start), "lane": "build", "kind": "start", "importance": 2, "chapter": "c1", "state": "running",
         "title": "Build starts", "summary": "Never closed."},
        {"id": "e2", "time": stamp(start + timedelta(hours=2)), "lane": "build", "kind": "success", "importance": 2, "chapter": "c1",
         "title": "Build ships", "summary": "Last beat."}]
    feed["metrics"] = []
    context, page, errors = open_page(browser, html, feed, hash="#e2")
    assert "Build ships" in page.locator(".sheet").inner_text(), "a #id link opens that beat over the Overview"
    page.keyboard.press("Escape")
    go_on(page, feed)
    page.locator("#themeBtn").click()
    assert page.evaluate("document.documentElement.dataset.theme") == "light" and page.evaluate(f"localStorage.getItem('{STORE}theme')") == "light"
    page.locator('.tabs [data-id="lanes"]').click()
    row = page.locator(".lrow").first.inner_text()
    assert "running" not in row and "2 h" in row, row
    page.locator('[data-act="group"][data-v="models"]').click()
    assert page.locator(".ltab .dot").count() == 0, "a finished run has no live model"
    switch(page, "live")
    assert page.locator(".row .rn").count() == 0 and page.locator(".m-live .bar.run").count() == 0
    assert "2 h of work" in page.locator(".lanes").inner_text()
    assert not errors, errors
    print("PASS finished run with an unclosed start: not running, busy time capped at the last beat, #id link, theme toggle")
    context.close()


def busy_feed(browser, html, feed):
    """A three-day, 300-event run with many quiet gaps: the phone map keeps time order, folds the gaps, and idle lanes don't count."""
    start = datetime.now(timezone.utc) - timedelta(hours=80)
    feed["run"].update(start=stamp(start), done=False)
    feed["lanes"] = [{"id": f"l{i}", "name": f"Lane {i}", "short": f"L{i}", "status": "running"} for i in range(6)]
    feed["chapters"][0].update(start=stamp(start))
    t, events = start, []
    for i in range(300):
        t += timedelta(minutes=95 if i % 8 == 7 else 3)
        events.append({"id": f"e{i + 1:03d}", "time": stamp(t), "lane": f"l{i % 6}", "kind": "update",
                       "importance": 2, "chapter": "c1", "title": f"Beat {i + 1}", "summary": "Synthetic beat."})
    feed["events"], feed["metrics"] = events, []
    times = {e["id"]: e["time"] for e in events}
    context, page, errors = open_page(browser, html, feed, 390, 900)
    assert page.locator(".app.m-live").count() == 1
    page.locator('[data-act="zoom"][data-z="3"]').click()
    xs = page.evaluate("[...document.querySelectorAll('.rib-s .dot')].map(d => [d.dataset.id, +d.dataset.x])")
    assert len(xs) > 200, len(xs)
    order = [x for _, x in sorted(xs, key=lambda p: times[p[0]])]
    assert all(b >= a - 0.01 for a, b in zip(order, order[1:])), "map x must follow time"
    assert page.locator(".m-live .brk").count() >= 20, "quiet gaps are folded"
    page.locator('[data-act="tab"][data-tab="now"]').click()
    assert page.locator(".nact").inner_text() == "0", "lanes marked running with nothing open and no recent beat are not active"
    no_overflow(page, "busy feed at 390")
    assert not errors, errors
    print(f"PASS busy feed at 390: {len(xs)} map dots in time order, quiet gaps folded, idle lanes not counted")
    context.close()


def story_feed(feed):
    start = datetime.now(timezone.utc) - timedelta(hours=10)
    feed["run"].update(start=stamp(start), done=False, t3={"env": "env-1", "thread": "lead-thread"}, digest=["Three chapters: build, test, ship."])
    feed["lanes"] = [feed["lanes"][0]] + [{"id": i, "name": i.title(), "short": i.title(), "status": "running"} for i in ("build", "test")]
    feed["chapters"] = [{"id": f"c{k + 1}", "title": f"Part {k + 1}", "start": stamp(start + timedelta(hours=3 * k)), "summary": f"Part {k + 1} summary."} for k in range(3)]
    feed["chapters"][0].update(digest="Opus builds the loop.", outcome="A playable loop.", keyBeats=["e003", "e010"])
    kinds = ["update", "success", "start", "review", "fail", "update", "nudge", "update"]
    events = []
    for i in range(140):
        t = start + timedelta(minutes=4 * i + 1)
        lane = "build" if (i // 8) % 2 else "test"
        e = {"id": f"e{i + 1:03d}", "time": stamp(t), "lane": lane, "kind": kinds[i % 8], "importance": 1 if kinds[i % 8] == "update" else 2,
             "title": f"Beat {i + 1}", "summary": "Synthetic beat."}
        if e["kind"] == "nudge":
            e["lane"] = feed["lanes"][0]["id"]
        if e["kind"] == "start":
            e.update(model="opus" if lane == "build" else "luna", state="done", end=stamp(t + timedelta(minutes=30)), thread=f"{lane}-thread")
        events.append(e)
    events[-1].update(kind="blocked", importance=3, ask="Pick the art style.", choices=["Neon", "Paper", "Pixel"])
    events[60].update(kind="update", importance=3, title="Key update")
    events[2]["links"] = [{"label": "ok", "path": "reports/ok.md"}, {"label": "space", "path": " demo:example"},
                          {"label": "plus", "path": "demo+foo:example"}, {"label": "dots", "path": "%2e%2e/up.md"},
                          {"label": "web", "path": "https://example.com/x"}]
    feed["lanes"][2]["model"] = "haiku"
    for e in events:
        if e["lane"] == "test" and e["kind"] == "start":
            e.pop("model", None)
    events[-2].update(kind="start", state="running", model="opus", thread="build-thread")
    feed["events"], feed["metrics"] = events, []
    feed["updated"] = stamp(datetime.now(timezone.utc))
    return feed


def story_and_lanes(browser, html, feed):
    """A running run: Story's key beats and digests, lanes and models, owner choices, T3 links, withheld links and every mode."""
    feed = story_feed(feed)
    for width in (390, 1280):
        context, page, errors = open_page(browser, html, feed, width)
        assert page.locator(".app.m-live").count() == 1
        assert page.locator("#t3Btn").get_attribute("href") == "t3code://threads/env-1/lead-thread"
        ask = page.locator(".askbar .ask")
        assert ask.locator(".t3").get_attribute("href") == "t3code://threads/env-1/lead-thread"
        assert [ask.locator(".opt").nth(i).inner_text() for i in range(3)] == ["Neon", "Paper", "Pixel"]
        assert page.locator(".m-live .bar:not(.run)").count() > 0, "closed starts draw as bars"
        if width < 700:
            page.locator('[data-act="tab"][data-tab="now"]').click()
        lanes = page.locator(".lanes").inner_text()
        assert "Build" in lanes and "Opus" in lanes, lanes
        switch(page, "story")
        assert "Three chapters" in page.locator(".digest").inner_text()
        assert page.locator(".chap").count() == 3
        page.locator('.chap[data-ch="c1"] .chh').click()
        keys = page.locator('.chap[data-ch="c1"] .keys [data-beat]')
        assert sorted(keys.nth(i).get_attribute("data-beat") for i in range(keys.count())) == ["e003", "e010"], "keyBeats override the ranking"
        assert page.locator('.chap[data-ch="c1"] .dg').inner_text() == "Opus builds the loop."
        assert "A playable loop." in page.locator('.chap[data-ch="c1"] .co').inner_text()
        page.locator('.chap[data-ch="c2"] .chh').click()
        assert page.locator('.chap[data-ch="c2"] .keys [data-beat]').count() <= 4
        assert "Key update" in page.locator('.chap[data-ch="c2"] .keys').inner_text(), "[key] beats outrank ordinary results"
        page.locator('.chap[data-ch="c2"] [data-act="allbeats"]').click()
        assert page.locator('.chap[data-ch="c2"] .keys [data-beat]').count() > 4
        page.locator('.tabs [data-id="lanes"]').click()
        assert page.locator(".lrow").count() == 2 and "running" in page.locator(".ltab").inner_text()
        page.locator('[data-act="group"][data-v="models"]').click()
        names = page.locator(".lrow .ln b").all_inner_texts()
        assert len(names) == 2 and any("Haiku" in n for n in names), "a lane's default model counts its unlabelled starts"
        no_overflow(page, f"story {width}")
        switch(page, "detail")
        assert page.locator('.side [data-id="roots"] .pn2').text_content() == "", "Biggest causes is counted only when opened"
        page.locator('[data-act="view"][data-id="all"]').filter(visible=True).first.click() if width >= 1040 else (
            page.locator('.qbar [data-act="drawer"]').click(), page.locator('[data-act="view"][data-id="all"]').click())
        assert page.locator(".rows .row").count() == 140, "Detail's Everything view lists every beat"
        page.locator('.rows .row[data-ev="e003"]').click()
        page.locator(".rbody .ed").wait_for()
        hrefs = page.evaluate("[...document.querySelectorAll('.rbody .ed-links a')].map(a => a.getAttribute('href'))")
        assert hrefs == ["reports/ok.md", "https://example.com/x"], hrefs
        assert page.locator(".rbody .ed-links code", has_text="withheld").count() == 3
        no_overflow(page, f"detail {width}")
        switch(page, "live")
        assert page.evaluate(f"localStorage.getItem('{STORE}mode')") == "live", "the chosen mode is remembered"
        assert not errors, errors
        print(f"PASS story and lanes at {width}: key beats, digest override, expand, lanes+models, choices, T3 links, withheld links, every mode")
        context.close()


def live_controls(browser, html, feed):
    """Order, collapse, new since last looked, the stale pill and an ask choice with an image."""
    feed = story_feed(feed)
    feed["events"][-1]["choices"] = [{"label": "Neon", "image": "live/thumbs/neon.svg"}, "Paper"]
    seen = json.dumps([e["id"] for e in feed["events"][:130]])
    looked = f"localStorage.setItem('{STORE}seenIds', JSON.stringify({seen})); localStorage.setItem('{STORE}lookedAt', '{int(datetime.now().timestamp() * 1000) - 3600000}');"
    context, page, errors = open_page(browser, html, feed, init=looked, clock=True)
    page.wait_for_function("(() => { const i = document.querySelector('.askbar .opt.img img'); return i && i.complete && i.naturalWidth > 0; })()")
    assert page.locator(".askbar .opt.img img").get_attribute("src") == "live/thumbs/neon.svg"
    first = page.locator(".list .row").first.get_attribute("data-ev")
    page.locator('[data-act="order"][data-o="old"]').click()
    assert page.locator(".list .row").first.get_attribute("data-ev") != first, "the order toggle changes the first row"
    assert page.evaluate(f"localStorage.getItem('{STORE}order')") == "old"
    page.locator('[data-act="order"][data-o="new"]').click()
    assert page.locator('[data-act="lens"][data-id="new"] .n').inner_text() == "10"
    assert page.locator(".list .row.new").count() == 10 and "10 new since" in page.locator(".list .seen").inner_text()
    page.locator('.list .seen [data-act="seen"]').click()
    assert page.locator(".list .row.new").count() == 0 and page.locator(".list .seen").count() == 0
    assert len(json.loads(page.evaluate(f"localStorage.getItem('{STORE}seenIds')"))) == 140
    wide = page.locator(".rib-s").evaluate("e => e.clientWidth")
    page.locator(".collb").click()
    assert not page.locator(".m-live .stream").is_visible() and page.locator(".edge").is_visible()
    assert page.locator(".rib-s").evaluate("e => e.clientWidth") > wide, "the map takes the stream's width"
    strip = page.locator(".strip").bounding_box()
    page.mouse.click(strip["x"] + strip["width"] * (0.5 / 3), strip["y"] + strip["height"] / 2)
    page.locator(".edge").click()
    assert page.locator(".m-live .stream").is_visible() and page.evaluate(f"localStorage.getItem('{STORE}collapsed')") == "0"
    top = page.evaluate("""() => { const l = document.querySelector('.list'), r = l.getBoundingClientRect();
      const row = [...l.querySelectorAll('.row')].find(x => x.getBoundingClientRect().top >= r.top + 30); return row && row.dataset.ev; }""")
    assert top and int(top[1:]) <= 46, f"a chapter picked while the stream was collapsed is where it reopens, got {top}"
    assert "Live" in page.locator("#feedText").inner_text()
    page.clock.fast_forward("31:00")
    page.wait_for_function("document.querySelector('#feedText').textContent.includes('No update for')")
    page.evaluate(f"localStorage.setItem('{STORE}seenIds', JSON.stringify(['from-another-tab']))")
    page.evaluate("dispatchEvent(new Event('pagehide'))")
    stored = json.loads(page.evaluate(f"localStorage.getItem('{STORE}seenIds')"))
    assert "from-another-tab" in stored and "e001" in stored, "leaving the page merges seen ids with what other tabs stored"
    switch(page, "detail")
    page.locator('.side [data-act="view"][data-id="ask"]').click()
    page.locator(".rows .row").first.click()
    assert page.locator(".rbody .opt.img img").count() == 1, "the reader keeps the choice's snapshot"
    assert not errors, errors
    print("PASS live controls: order toggle, new since last looked and Mark all seen, collapse and expand, strip jump while collapsed, stale pill, choice image")
    context.close()


def phones(browser, html, feed):
    """No sideways scroll at 390, 382 and 867; no phone control under 40 px; Live keeps two stream rows on screen."""
    feed = story_feed(feed)
    for width, height in ((390, 844), (382, 678), (867, 669)):
        for mode in ("live", "detail", "story"):
            context, page, errors = open_page(browser, html, feed, width, height, mode=mode)
            no_overflow(page, f"{mode} {width}")
            if width < 700:
                small = page.evaluate(SMALL)
                assert not small, f"{mode} {width}: {small[:3]}"
            if mode == "live" and width < 700:
                rows = page.evaluate(ROWS)
                assert rows >= 2, f"Live at {width}x{height} shows {rows} whole stream rows"
            assert not errors, errors
            context.close()
    print("PASS phones: no sideways scroll at 390, 382 and 867, no control under 40 px, two stream rows in Live")


def small_feed(feed, minutes_ago=0):
    now = datetime.now(timezone.utc) - timedelta(minutes=minutes_ago)
    feed["run"].update(start=stamp(now - timedelta(hours=3)), done=False, staleAfterMin=30)
    feed["updated"] = stamp(now)
    feed["lanes"] = [feed["lanes"][0], {"id": "a", "name": "Alpha lane", "short": "Alpha", "status": "running"},
                     {"id": "b", "name": "Beta lane", "short": "Beta", "status": "running"}]
    feed["chapters"] = [{"id": "c1", "title": "First", "start": stamp(now - timedelta(hours=3))}, {"id": "c2", "title": "Second", "start": stamp(now - timedelta(hours=1))}]
    beat = lambda i, mins, lane, chapter, **x: {"id": f"e{i}", "time": stamp(now - timedelta(minutes=mins)), "lane": lane, "kind": "success", "importance": 2,
                                                "chapter": chapter, "title": f"Beat {i}", "summary": "Synthetic beat.", **x}
    feed["events"] = [beat(1, 170, "a", "c1", kind="start", state="done", model="alpha", end=stamp(now - timedelta(minutes=160))),
                      beat(2, 150, "b", "c1", kind="start", state="done", model="beta", end=stamp(now - timedelta(minutes=140))),
                      beat(3, 140, "b", "c1", kind="start", state="done", model="beta", end=stamp(now - timedelta(minutes=130))),
                      beat(4, 50, "a", "c2"), beat(5, 25, "a", "c2", kind="blocked", importance=3, ask="Pick one.", choices=["Neon", "Paper"])]
    feed["metrics"] = []
    return feed


def poll(page):
    page.clock.run_for(61000)
    page.wait_for_timeout(100)


def refresh_cases(browser, html, base):
    """Polls that change, clear or break the feed: views stay mounted, selections stay valid and the clock moves on."""
    feed = small_feed(base())
    feed["events"] = []
    context, page, errors = open_page(browser, html, feed, clock=True)
    assert "No events yet" in page.locator(".body").inner_text()
    feed.update(small_feed(base()))
    poll(page)
    assert page.locator(".m-live .list .row").count() == 5, "the first beat mounts the view"
    assert not errors, errors
    context.close()

    feed = small_feed(base())
    context, page, errors = open_page(browser, html, feed, clock=True)
    page.locator('.list .row[data-ev="e5"]').click()
    assert page.locator(".sheet-wrap:not([hidden]) .opt").count() == 2
    page.locator('.sheet-wrap .opt[data-choice="Neon"]').click()
    page.locator(".sheet-wrap .m-nav button:not([disabled])").first.focus()
    poll(page)
    assert page.locator('.sheet-wrap .opt[data-choice="Neon"]').get_attribute("aria-pressed") == "true", "an unchanged poll keeps the picked choice"
    assert page.evaluate("!!document.activeElement.closest('.sheet-wrap .m-nav')"), "an unchanged poll keeps focus inside the sheet"
    feed["events"][4]["state"] = "cleared"
    feed["updated"] = stamp(datetime.now(timezone.utc))
    poll(page)
    assert page.locator(".sheet-wrap:not([hidden]) .opt").count() == 0 and "The ask" in page.locator(".sheet-wrap").inner_text(), "an open sheet follows the feed"
    page.locator(".sheet-wrap .x").click()
    page.locator('[data-act="tab"][data-tab="now"]').click()
    assert page.locator(".nact").inner_text() == "1"
    page.clock.run_for(6 * 60000)
    page.wait_for_timeout(100)
    assert page.locator(".nact").inner_text() == "0", "lane activity follows the clock when the feed is unchanged"
    assert not errors, errors
    context.close()

    feed = small_feed(base())
    context, page, errors = open_page(browser, html, feed, mode="detail", clock=True)
    page.locator('.side [data-act="sec"][data-id="models"]').click()
    page.locator('.side [data-act="view"][data-id^="m:"]', has_text="Alpha").click()
    assert page.locator(".lh .ltt b").inner_text() == "Alpha"
    feed["events"] += [{**feed["events"][0], "id": f"e{9 + k}", "time": stamp(datetime.now(timezone.utc) - timedelta(minutes=100 - k))} for k in range(3)]
    for e in feed["events"][5:]:
        e.update(model="alpha", lane="a")
    feed["events"][0]["model"] = "zeta"
    feed["updated"] = stamp(datetime.now(timezone.utc))
    poll(page)
    assert page.locator(".lh .ltt b").inner_text() == "Alpha", "a model view keeps its model when the order changes"
    page.locator('.side [data-act="sec"][data-id="chapters"]').click()
    page.locator('.side [data-act="view"][data-id="c:c2"]').click()
    page.locator('.mc2[data-c="c2"][data-l="a"]').click()
    feed["events"].append({"id": "e20", "time": stamp(datetime.now(timezone.utc) - timedelta(minutes=160)), "lane": "a", "kind": "update", "importance": 1,
                           "chapter": "c1", "title": "Correction", "summary": "Replaces two beats.", "supersedes": "e4"})
    feed["events"].append({**feed["events"][-1], "id": "e21", "supersedes": "e5"})
    feed["updated"] = stamp(datetime.now(timezone.utc))
    poll(page)
    assert page.locator(".lh .ltt b").inner_text() == "Everything", "a view whose chapter is gone falls back"
    assert not errors, errors
    context.close()

    feed = small_feed(base())
    feed["events"].append({"id": "e6", "time": feed["updated"], "lane": "a", "kind": "success", "importance": 2, "title": "Corrected beat",
                           "summary": "Fixes a beat.", "supersedes": "e4"})
    feed["metrics"] = [{"name": "constructor", "value": v, "unit": '<i class="xss">u</i>', "time": stamp(datetime.now(timezone.utc) - timedelta(minutes=m))}
                       for v, m in ((1, 60), (2, 10))]
    good = json.dumps(feed)
    context, page, errors = open_page(browser, html, feed, clock=True)
    page.locator('[data-act="tab"][data-tab="measures"]').click()
    assert "constructor" in page.locator(".lbody").inner_text(), "a metric named like an Object property still renders"
    for mode in ("detail", "story"):
        switch(page, mode)
        if mode == "story":
            page.locator('.tabs [data-id="meas"]').click()
        assert page.locator(".xss").count() == 0, f"metric units are text in {mode}"
    switch(page, "live")
    page.locator('.list .row[data-ev="e6"]').click()
    assert page.locator(".sheet-wrap .trail.old li.gone").count() == 1 and page.locator(".sheet-wrap .trail.old button").count() == 0, "a replaced beat is shown, not linked"
    page.locator(".sheet-wrap .x").click()
    page.evaluate("""() => { const has = Map.prototype.has; window.broken = true;
      Map.prototype.has = function (k) { if (window.broken && k === 'constructor') throw new Error('prepare failed'); return has.call(this, k); }; }""")
    feed["events"][3]["title"] = "Changed"
    feed["updated"] = stamp(datetime.now(timezone.utc))
    poll(page)
    assert "Last good copy" in page.locator("#feedText").inner_text(), "a feed that cannot be prepared leaves the last good one"
    assert page.evaluate(f"localStorage.getItem('{STORE}last')") == good, "the cache keeps the last good feed"
    page.evaluate("window.broken = false")
    poll(page)
    assert "Live" in page.locator("#feedText").inner_text() and json.loads(page.evaluate(f"localStorage.getItem('{STORE}last')"))["events"][3]["title"] == "Changed"
    assert not errors, errors
    context.close()
    print("PASS refresh: first beat mounts, open sheet follows the feed, lane activity follows the clock, model and chapter views stay valid, odd metric names, units as text, replaced beats unlinked, a broken feed keeps the last good one")


def layout_cases(browser, html, base):
    """Several asks on a folded phone, long choices on desktop, the Today update range and the closed Views drawer."""
    feed = small_feed(base())
    for k in range(3):
        feed["events"].append({**feed["events"][4], "id": f"e{30 + k}", "title": f"Ask {k}", "summary": "Another open ask with a longer summary line."})
    context, page, errors = open_page(browser, html, feed, 382, 678)
    assert page.locator(".m-live .list").evaluate("e => e.clientHeight") >= 120, "open asks leave room for the stream"
    assert page.locator(".askbar").evaluate("e => e.scrollHeight > e.clientHeight"), "the asks scroll in their own bar"
    context.close()

    feed = small_feed(base())
    feed["events"][4]["choices"] = [f"Choice {k}: " + "a long option label that keeps going" for k in range(4)]
    context, page, errors = open_page(browser, html, feed, 1280, 900)
    inside = page.evaluate("""() => { const c = document.querySelector('.askbar .ask-c').getBoundingClientRect();
      return [...document.querySelectorAll('.askbar .ask-c > *')].every(o => { const r = o.getBoundingClientRect(); return r.left >= c.left - 1 && r.right <= Math.min(c.right, innerWidth) + 1; }); }""")
    assert inside, "long choices wrap inside the ask bar"
    context.close()

    feed = small_feed(base())
    feed["run"].update(start="2026-11-23T20:00:00+00:00", tz="UTC")
    feed["updated"] = "2026-11-24T00:14:00+00:00"
    feed["events"] = [{"id": "e1", "time": "2026-11-23T23:59:00+00:00", "lane": "a", "kind": "success", "importance": 2, "title": "Before midnight", "summary": "s"},
                      {"id": "e2", "time": "2026-11-24T00:03:00+00:00", "lane": "a", "kind": "success", "importance": 2, "title": "After midnight", "summary": "s"}]
    context = browser.new_context(viewport={"width": 1280, "height": 900})
    page = context.new_page()
    serve(page, html, feed)
    page.clock.install(time=datetime(2026, 11, 24, 0, 14, tzinfo=timezone.utc))
    page.goto("https://timeline.test/")
    page.locator("#updBtn").click()
    page.locator('[data-range="today"]').click()
    text = page.locator("#updText").input_value()
    assert "After midnight" in text and "Before midnight" not in text, text
    context.close()

    context, page, errors = open_page(browser, html, small_feed(base()), 867, 669, mode="detail")
    assert page.locator(".side").evaluate("e => e.inert"), "a closed drawer is out of the tab order"
    page.locator('.lh [data-act="drawer"]').click()
    assert not page.locator(".side").evaluate("e => e.inert")
    assert not errors, errors
    context.close()
    print("PASS layout: several asks scroll and leave the stream, long choices wrap, Today starts at midnight, closed drawer is inert")


if __name__ == "__main__":
    main()
