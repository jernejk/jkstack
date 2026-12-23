/* Overview: the result or the current state first, then the outlook, what changed and what the owner's calls did.
   It reads live/front.json (written by a model through front.py), live/pulse.json (record.py) and live/media.json (vault.py).
   Any of them may be missing: the page then shows what the others and the feed can say. init.py puts this file into the page. */
(() => {
  const { $, $$, esc, KIND, ICON, glyph, fmt, copy, toast, askCard, state, thumb } = LT;
  const S = { kind: 'all', all: false, team: false, minutes: 30, evo: {}, auto: {}, side: {}, box: null };
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  let R, B, F, P, M, byId, sig, watchers = [], timers = [];

  const arr = v => Array.isArray(v) ? v : v == null ? [] : [v];
  const txt = v => typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  const T = v => { const t = Date.parse(v); return Number.isNaN(t) ? null : t; };
  const plural = (n, one, many = one + 's') => { n = +n || 0; return `${n.toLocaleString('en-AU')} ${n === 1 ? one : many}`; };
  const MEDIA_PATH = /^live\/(media|thumbs|full|shots)\/[\w.-]+$/;
  const mins = m => { m = Math.round(m); if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return h >= 10 || !r ? `${Math.round(m / 60)} h` : `${h} h ${r} min`; };
  // A guess reads as a guess: 5 min steps below an hour, quarters below three, then whole hours.
  const loose = m => mins(m < 60 ? Math.max(5, Math.round(m / 5) * 5) : m < 180 ? Math.round(m / 15) * 15 : Math.round(m / 60) * 60);
  const clip = (s, n) => { s = txt(s).replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n).replace(/\s\S*$/, '') + '…'; };
  const plain = s => txt(s).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  const rich = s => esc(txt(s)).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // The opening sentences of an agent's message: no list, no table, no heading.
  const gist = (s, n) => { const keep = []; for (const l of txt(s).split('\n')) { if (/^\s*([-*|#>]|\d+\.)/.test(l)) { if (keep.length) break; continue; } if (l.trim()) keep.push(l.trim()); } const t = plain(keep.join(' ')); if (t.length <= n) return t; const cut = t.slice(0, n), stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! ')); return stop > n * .4 ? cut.slice(0, stop + 1) : clip(t, n); };
  const model = m => { const w = txt(m).replace(/^(claude|gpt|openai|anthropic)-/, '').split('-'), n = w.filter(x => /^\d/.test(x)).join('.'), a = w.filter(x => !/^\d/.test(x)).map(x => x[0] ? x[0].toUpperCase() + x.slice(1) : x).join(' '); return `${a} ${n}`.trim(); };
  const web = u => { try { const x = new URL(txt(u)); return x.protocol === 'https:' ? esc(x.href) : ''; } catch { return ''; } };
  const done = () => R.finished || (P.run && P.run.state === 'done');
  const stopped = () => done() && P.run ? txt(P.run.stopped) : '';
  const you = () => R.owner && !/^(owner|you)$/i.test(R.owner) ? R.owner : 'you';
  const PLAY = '<svg viewBox="0 0 11 12" aria-hidden="true"><path d="M1 .8 10 6 1 11.2z" fill="currentColor"/></svg>';
  const NOTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M9 18V5.5l10-2V16"/><circle cx="6.6" cy="18" r="2.6"/><circle cx="16.6" cy="16" r="2.6"/></svg>';
  const ARROW = '<svg viewBox="0 0 26 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 8h23M17 1.5 24 8l-7 6.5"/></svg>';
  const TO = '<svg viewBox="0 0 18 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 5h15M12 1l4 4-4 4"/></svg>';

  /* data */
  function compose() {
    const x = LT.extra;
    F = x.front && typeof x.front === 'object' ? x.front : {};
    P = x.pulse && typeof x.pulse === 'object' ? x.pulse : {};
    M = arr(x.media && x.media.items).filter(m => m && m.id && MEDIA_PATH.test(m.src || '') && (!m.thumb || MEDIA_PATH.test(m.thumb)));
    // A copy that needs no server brings its own files: pictures inside the page, or a media folder next to it.
    const files = frozen && x.files;
    if (files) M = M.map(m => ({ ...m, src: held(files[m.src]) || held(files[m.thumb]), thumb: held(files[m.thumb]) || (m.kind === 'image' ? held(files[m.src]) : ''), ...(m.still ? { was: m.kind, kind: 'image' } : {}) })).filter(m => m.src);
    if (!M.length) M = R.images.filter(i => MEDIA_PATH.test(i.path)).map((i, n) => ({ id: `e${n}`, kind: 'image', t: new Date(i.e.t).toISOString(), src: i.full && MEDIA_PATH.test(i.full) ? i.full : i.path, thumb: i.path, caption: i.caption || i.e.title, score: 10 * i.e.importance }));
    const cap = F.captions && typeof F.captions === 'object' ? F.captions : {};
    byId = Object.create(null);
    M = M.map(m => txt(cap[m.id]) ? { ...m, caption: txt(cap[m.id]) } : m);
    M.forEach(m => { byId[m.id] = m; });
  }
  const held = u => /^(data:image\/[a-z]+;base64,|media\/[\w.-]+$)/.test(u || '') ? u : '';
  const media = id => byId[txt(id)] || null;
  const upper = s => s[0] && /^[a-z]+(\s|$)/.test(s) ? s[0].toUpperCase() + s.slice(1) : s;
  const said = m => { const c = plain(m.caption); return /[a-z]{3}/i.test(c) && c.length > 3 ? c : ''; };
  const name = m => upper(said(m)) || m.name || plain(m.caption) || (m.kind === 'video' ? 'Clip' : m.kind === 'audio' ? 'Sound' : 'Picture');
  const len = s => { s = Math.round(s || 0); return s < 60 ? `0:${String(s).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const laneName = id => { const l = arr(P.lanes).find(x => x.id === id) || R.lanes.find(x => x.id === id); return l ? l.short || l.name || l.id : ''; };
  const best = () => {
    const pool = M.filter(m => m.kind !== 'audio' && m.was !== 'audio'), now = clockNow();
    const worth = m => (m.score || 0) - (m.odd ? 14 : 0) + (m.w && (m.w > m.h) === (innerWidth > 820) ? 4 : 0) + (done() ? (m.final ? 20 : 0) : -Math.min(40, (now - (T(m.t) || now)) / 36e5 * 4));
    return pool.sort((a, b) => worth(b) - worth(a))[0] || null;
  };
  const fresh = at => LT.look.at && T(at) > LT.look.at && !frozen ? ' <span class="ov-tag">New</span>' : '';

  /* pieces */
  function frame(m, big) {
    if (!m) return '';
    const label = esc(name(m)), poster = m.thumb ? ` poster="${esc(m.thumb)}"` : '';
    if (m.kind === 'video' && big) return `<div class="ov-frame"><video controls playsinline preload="none"${poster} src="${esc(m.src)}" ${m.w ? `width="${+m.w}" height="${+m.h}"` : ''} aria-label="${label}"></video></div>`;
    if (m.kind === 'audio' && big) return `<div class="ov-frame sound">${m.thumb ? `<img src="${esc(m.thumb)}" alt="">` : ''}<audio controls preload="none" src="${esc(m.src)}" aria-label="${label}"></audio></div>`;
    const tag = m.kind === 'video' ? `<span class="ov-play">${PLAY}${m.sec ? len(m.sec) : 'Play'}</span>` : m.kind === 'audio' ? `<span class="ov-play">${PLAY}${len(m.sec)}</span>` : '';
    const pic = m.kind === 'audio' && !m.thumb ? `<span class="ov-snd">${NOTE}</span>` : `<img src="${esc(big ? m.src : m.thumb || m.src)}" alt="${label}" loading="lazy" ${m.w ? `width="${+m.w}" height="${+m.h}"` : ''}>`;
    return `<button class="ov-frame" data-act="ov-open" data-id="${esc(m.id)}" aria-label="Open: ${label}">${pic}${tag}</button>`;
  }
  const left = m => m.was ? (m.was === 'audio' ? 'sound, not in this copy' : 'clip, one frame in this copy') : '';
  const cap = m => `<figcaption class="ov-cap"><span>${esc(name(m))}</span><span>${[left(m), m.lane && m.lane !== 'lead' ? esc(laneName(m.lane)) : '', T(m.t) ? fmt.dayTime(T(m.t)) : '', m.sec ? len(m.sec) : ''].filter(Boolean).join(' · ')}</span></figcaption>`;
  const head = (b, extra = '') => `<div class="ov-h"><h2>${rich(b.title)}${fresh(b.at)}</h2>${extra}</div>${b.note ? `<p class="ov-note">${rich(b.note)}</p>` : ''}`;
  const value = (v, u) => { const n = typeof v === 'number' ? v.toLocaleString('en-AU', { maximumFractionDigits: 3 }) : txt(v); return !u || !/\d$/.test(n) ? n : u === '%' ? n + '%' : /^(US|A)?\$$/.test(u) ? u + n : `${n} ${u}`; };

  function autoFacts() {
    const c = P.counts || {}, out = [], from = T(P.run && P.run.start) || R.start, to = done() ? T(P.run && P.run.end) || R.end : clockNow();
    out.push({ value: mins((to - from) / 6e4), since: done() ? 0 : from, label: done() ? 'from the first message to the end' : 'running so far' });
    const helpers = arr(P.lanes).filter(l => !l.lead).length;
    if (helpers) out.push({ value: helpers, label: done() ? 'helpers took part' : `helpers, ${arr(P.lanes).filter(l => !l.lead && l.state === 'running').length} working now` });
    if (c.commits) out.push({ value: c.commits, label: c.commits === 1 ? 'commit' : 'commits' });
    const pics = (c.image || 0) + (c.video || 0) + (c.audio || 0);
    if (pics) out.push({ value: pics.toLocaleString('en-AU'), label: 'pictures, clips and sounds backed up' });
    return out.slice(0, 4);
  }

  function hero() {
    const h = F.hero || {}, ids = arr(h.media).map(media).filter(Boolean), m = ids[0] || best(), over = done();
    const lead = arr(P.lanes).find(l => l.lead), word = lead && lead.now ? gist(lead.now.text, 300) : '';
    const st = R.headline.status || {};
    const title = txt(h.headline) || (st.text && st.text !== 'Starting' ? txt(st.text) : '') || R.run.title;
    const lede = txt(h.lede) || R.digest.join(' ') || txt(st.note && st.note !== 'Timeline set up' ? st.note : '') || word;
    const facts = arr(h.facts).filter(f => f && f.label).slice(0, 5).map(({ value, from, label }) => ({ value, from, label }));
    const links = [...arr(h.links), ...(h.links ? [] : arr(P.run && P.run.prs).map(u => ({ label: 'Pull request ' + (/\d+$/.exec(txt(u.url || u)) || [''])[0], url: u.url || u })))].map(l => ({ label: txt(l && l.label), url: web(l && l.url) })).filter(l => l.label && l.url).slice(0, 5);
    const at = (over && (T(P.run && P.run.end) || T(P.run && P.run.last) || R.end)) || T(F.asOf) || T(P.asOf) || R.updated || R.end;
    return `<section class="ov-hero ${m ? '' : 'solo'}" id="ov-top">
<div class="ov-head"><p class="ov-eye ${over ? 'done' : ''}"><b${stopped() ? ' class="bad"' : ''}>${over ? stopped() ? `Stopped: ${esc(stopped())}` : 'The result' : 'So far'}</b><span class="num">${fmt.date(at)} ${fmt.time(at)}</span>${h.headline || st.text !== 'Starting' ? `<span>${esc(clip(R.run.title, 60))}</span>` : ''}</p><h1>${rich(title)}</h1></div>
${m ? `<figure class="ov-hm">${frame(m, true)}${cap(m)}${ids.length > 1 ? `<div class="ov-more">${ids.slice(1, 7).map(x => frame(x)).join('')}</div>` : ''}</figure>` : ''}
<div class="ov-rest">${lede ? `<p class="ov-lede">${rich(lede)}</p>` : ''}
${links.length ? `<p class="ov-links">${links.map((l, i) => `<a class="btn ${i ? '' : 'pri'}" href="${l.url}" target="_blank" rel="noopener">${esc(l.label)} ${ICON.ext}</a>`).join('')}</p>` : ''}
<dl class="ov-facts">${(facts.length ? facts : autoFacts()).map(f => `<div><dt>${f.from != null && f.from !== '' ? `<s>${esc(value(f.from))} →</s>` : ''}${f.since ? LT.since(f.since) : esc(value(f.value))}</dt><dd>${esc(txt(f.label))}</dd></div>`).join('')}</dl>${newer()}</div></section>`;
  }

  function newer() {
    const at = T(F.asOf);
    if (!at || done() && T(P.run && P.run.last) - at < 36e5 || !P.lanes) return '';
    const after = v => T(v) > at + 6e4, ends = P.lanes.filter(x => x.end && after(x.end) && !x.lead), broke = ends.filter(x => x.state === 'failed'), why = [...new Set(broke.map(x => txt(x.why)))], l = ends.length - broke.length, c = arr(P.ships).filter(s => s.kind === 'commit' && after(s.t)).length;
    const m = M.filter(x => after(x.t)).length, y = arr(P.you).filter(x => after(x.t)).length;
    const bits = [y && plural(y, 'message') + ' from you', broke.length && plural(broke.length, 'helper') + ' stopped' + (why.length === 1 && why[0] ? `: ${esc(why[0])}` : ' with an error'), l && plural(l, 'helper') + ' finished', c && plural(c, 'commit'), m && plural(m, 'new picture')].filter(Boolean);
    return bits.length ? `<p class="ov-since"><b>Since this was written at ${fmt.time(at)}</b><span>${bits.join(' · ')}</span></p>` : '';
  }

  const PHASES = ['starting', 'building', 'steady', 'finishing', 'done'], PHASE = { starting: 'Starting', building: 'Building', steady: 'Steady', finishing: 'Finishing', done: 'Done' };
  const STOP = m => `Please time-box this. You have ${mins(m)} from now. Start nothing new. Finish what is close, park the rest on a branch, run the checks, and leave the result ready to look at. Then tell me what is in, what is left out and what you would do next.`;
  const WRAP = 'Please wrap up now with what already works. Start nothing new. Merge only what is finished and checked, note what is left out, and show me the result.';
  function outlook() {
    if (done()) return '';
    // An outlook whose last minute has passed was wrong: the recorder's own range takes over, and of the outlook only the choices stay.
    const told = F.outlook || {}, p = P.pace || {}, over = +told.high > 0 && clockNow() >= (T(told.at || F.asOf) || clockNow()) + told.high * 6e4, o = over ? { options: told.options } : told;
    const at = T(o.low ? o.at || F.asOf : P.asOf) || clockNow(), gone = Math.max(0, (clockNow() - at) / 6e4);
    let low = +o.low || +p.low || 0, high = +o.high || +p.high || 0;
    if (!low && !high && !o.why && !p.phase) return '';
    const range = low && high;
    low = Math.max(5, low - gone); high = Math.max(low * 1.3, 15, high - gone);
    const raw = o.phase || p.phase, phase = PHASE[raw] ? raw : raw === 'waiting' || raw === 'quiet' ? 'steady' : 'building', i = PHASES.indexOf(phase);
    const clock = m => { const t = clockNow() + m * 6e4, d = fmt.dayKey(t) === fmt.dayKey(clockNow()); return d ? fmt.time(t) : fmt.dayTime(t); };
    const lo = Math.log(5), hi = Math.log(Math.max(1440, high * 1.25)), x = m => Math.max(0, Math.min(100, (Math.log(Math.max(5, m)) - lo) / (hi - lo) * 100));
    const ticks = [15, 60, 180, 480, 1440, 2880].filter(m => x(m) < 99 && x(m) > 3), a = x(low), b = x(high);
    const wait = arr(P.asks).length || R.asks.length || raw === 'waiting';
    const says = wait ? 'It is waiting on you.' : raw === 'quiet' ? `Nothing recorded for ${mins((clockNow() - T(P.run.last)) / 6e4)}.` : !range ? over ? 'It takes longer than expected.' : 'Too early for a guess.' : `Done in ${loose(low).replace(/ /g, '\u00a0')} to ${loose(high).replace(/ /g, '\u00a0')}, as a loose guess.`;
    const basis = arr(p.basis).slice(0, 4), opt = o.options || {}, pick = txt(o.advice);
    const box = opt.box || {}, wrap = opt.wrap || {}, run = opt.run || {}, steer = arr(opt.steer).filter(s => s && s.say).slice(0, 3);
    const card = (id, title, body) => `<div class="ov-opt ${pick === id ? 'pick' : ''}"><h3>${title}${pick === id ? '<span class="ov-tag">Suggested</span>' : ''}</h3>${body}</div>`;
    const get = (g, s) => `${g ? `<p><b>You get</b> ${rich(g)}</p>` : ''}${s ? `<p><b>You give up</b> ${rich(s)}</p>` : ''}`;
    if (+box.minutes > 0 && !S.touched) S.minutes = +box.minutes;
    const t3 = R.t3();
    return `<section class="ov-out ${wait ? 'wait' : ''}" id="ov-outlook" aria-label="Outlook">
<ol class="ov-track">${PHASES.map((k, n) => `<li class="${n < i ? 'past' : n === i ? 'now' : ''}" ${n === i ? 'aria-current="step"' : ''}>${PHASE[k]}</li>`).join('')}</ol>
<div class="ov-eta"><div><h2>${esc(says)}</h2>${o.why ? `<p class="why">${rich(o.why)}</p>` : ''}${o.heading ? `<p class="why"><b>Where it is heading:</b> ${rich(o.heading)}</p>` : ''}
${basis.length && !o.why ? `<ul>${basis.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</div>
${range ? `<div class="ov-range" role="img" aria-label="Loose finish range: from ${clock(low)} to ${clock(high)}"><span class="rail"></span><span class="band" style="left:${a}%;width:${Math.max(3, b - a)}%"></span>
<span class="end" style="left:${Math.max(7, a)}%">${clock(low)}</span>${b - a > 14 ? `<span class="end" style="left:${Math.min(91, b)}%">${clock(high)}</span>` : ''}
${ticks.map(m => `<span class="tk" style="left:${x(m)}%">${m < 60 ? m + ' min' : m / 60 + ' h'}</span>`).join('')}<span class="fine">${esc(o.low && p.low && (o.low > p.low * 1.05 || o.high < p.high * .95) ? `About 3 in 4 runs still had ${loose(p.low)} to ${loose(p.high)} to go at this point. What was said in this one narrows it.` : 'From how long finished runs still had at this point; about 3 in 4 ended inside.')}</span></div>` : ''}</div>
${arr(o.left).length ? `<ul class="ov-left">${arr(o.left).filter(l => l && l.text).slice(0, 12).map(l => `<li class="${/^(done|doing|next|maybe)$/.test(l.state) ? l.state : 'next'}"><i></i><span>${rich(l.text)}</span></li>`).join('')}</ul>` : ''}
<div class="ov-opts" aria-label="What you can do">
${card('run', 'Let it run', `${get(run.get, run.cost || run.skip)}${run.get ? '' : '<p>Everything it has planned, whenever it gets there.</p>'}`)}
${card('box', 'Time-box it', `${get(box.get, box.skip)}<div class="ov-mins" role="group" aria-label="Minutes">${[...new Set([15, 30, 60, 120, +box.minutes || 30])].sort((m, n) => m - n).slice(0, 5).map(m => `<button data-act="ov-min" data-m="${m}" aria-pressed="${m === S.minutes}">${m < 60 ? m + ' m' : m / 60 + ' h'}</button>`).join('')}</div><button class="btn" data-act="ov-copy" data-say="${esc(STOP(S.minutes))}">${ICON.copy}Copy the message</button>`)}
${card('wrap', 'Wrap it up now', `${get(wrap.get, wrap.skip)}<button class="btn" data-act="ov-copy" data-say="${esc(txt(wrap.say) || WRAP)}">${ICON.copy}Copy the message</button>`)}
${card('steer', 'Steer it', steer.length ? steer.map(s => `<div class="ov-say"><span>${rich(s.why || clip(s.say, 90))}</span><button class="ib" data-act="ov-copy" data-say="${esc(s.say)}" aria-label="Copy: ${esc(clip(s.say, 80))}" title="${esc(s.say)}">${ICON.copy}</button></div>`).join('') : `<p>Tell it what to change. What it made so far is below.</p>${t3 ? `<a class="btn" href="${esc(t3)}">Open the thread ${ICON.ext}</a>` : ''}`)}
</div></section>`;
  }

  /* the owner's calls */
  const EFFECT = { further: 'Pushed it further', fixed: 'Fixed', new: 'Added', kept: 'Kept it on course', waiting: 'Waits for you', pending: 'Still being built', not: 'Not done' };
  function calls() {
    const raw = arr(P.you), told = Object.create(null), rows = [];
    arr(F.calls).forEach(c => { if (c && c.id) told[c.id] = c; });
    // One message can hold several asks: y1.1, y1.2 and so on each get a row.
    const part = (c, y) => txt(c && c.id).startsWith(y.id + '.');
    raw.forEach(y => {
      const ps = arr(F.calls).filter(c => part(c, y));
      (ps.length ? ps : [told[y.id] || {}]).forEach((c, i) => rows.push({ ...y, ...c, id: c.id || y.id, full: i ? '' : y.text, after0: ps.length ? null : y.after, t: T(y.t), sub: i }));
    });
    arr(F.calls).forEach(c => { if (c && !raw.some(y => y.id === c.id || part(c, y))) rows.push({ ...c, t: T(c.at) }); });
    if (!rows.length) R.events.filter(e => e.kind === 'nudge').forEach(e => rows.push({ id: e.id, t: e.t, said: e.title, full: e.summary !== e.title ? e.summary : '', did: e.effects.filter(x => x.kind !== 'start').map(x => x.title).slice(0, 3).join('. '), pushed: e.effects.some(x => x.outcome === 'worked') ? 'further' : '' }));
    return rows.filter(c => (c.t || c.said) && c.pushed !== 'skip').sort((a, b) => (a.t || 0) - (b.t || 0));
  }
  function callsHTML(b) {
    const rows = calls();
    if (!rows.length) return '';
    const n = {}; rows.forEach(c => { if (EFFECT[c.pushed]) n[c.pushed] = (n[c.pushed] || 0) + 1; });
    const sum = Object.keys(EFFECT).filter(k => n[k]).map(k => `<span class="eff-${k}"><i></i><em>${n[k]} ${esc(EFFECT[k].toLowerCase())}</em></span>`).join('');
    const auto = a => a ? [a.lanes && plural(a.lanes, 'helper') + ' started', a.commits && plural(a.commits, 'commit'), a.files && plural(a.files, 'picture or clip', 'pictures and clips')].filter(Boolean) : [];
    return `<section class="ov-s wide" id="ov-calls">${head({ title: b.title || `What ${you() === 'you' ? 'your' : you() + "'s"} feedback did`, note: b.note, at: null })}
${sum ? `<p class="ov-tally">${sum}</p>` : ''}
<ol class="ov-calls">${rows.map(c => {
      const k = EFFECT[c.pushed] ? c.pushed : 'raw', then = auto(c.after0), p = media(c.proof), x = media(c.before), y = media(c.after), f = c.fact;
      const pair = x && y, side = pair ? `<figure class="ov-proof two"><span>${frame(x)}<figcaption>Before</figcaption></span><span>${frame(y)}<figcaption>After</figcaption></span></figure>` : p || y ? `<figure class="ov-proof">${frame(p || y)}</figure>` : '';
      const short = txt(c.said) || clip(c.full, 180), more = c.full && plain(c.full).length > plain(short).length + 12;
      return `<li class="ov-call ${c.sub ? 'sub' : ''}" id="call-${esc(c.id)}"><div class="ov-said">${c.sub ? '' : `<p class="ov-when">${c.t ? fmt.dayTime(c.t) : ''}${fresh(c.updated)}</p>`}<q>${rich(short)}</q>${more ? `<details><summary>Whole message</summary><p>${esc(c.full)}</p></details>` : ''}</div>
<span class="ov-arrow">${ARROW}</span>
<div class="ov-did"><div class="${side ? '' : 'solo'}"><span class="ov-eff eff-${k}"><i></i>${EFFECT[k] || 'Then'}</span>${c.did ? `<p>${rich(c.did)}</p>` : `<p class="mut">${then.length ? esc(then.join(', ')) + (c.last ? ' so far.' : ' before your next message.') : 'Not told yet.'}</p>`}
${f && f.to != null ? `<p class="ov-ft">${f.from != null && f.from !== '' ? `<s>${esc(value(f.from))}</s>${TO.replace('<svg', '<svg width="18" height="10"')}` : ''}<b>${esc(value(f.to))}</b> ${esc(txt(f.label))}</p>` : ''}</div>${side}</div></li>`;
    }).join('')}</ol></section>`;
  }

  /* blocks a model can choose from */
  const ratio = m => m && m.w && m.h ? m.w / m.h : 0;
  const BLOCK = {
    moment: b => { const m = arr(b.media).map(media).filter(Boolean); return m.length ? `<figure class="ov-hm ov-v">${frame(m[0], true)}${cap(m[0])}${m.length > 1 ? `<div class="ov-more">${m.slice(1, 7).map(x => frame(x)).join('')}</div>` : ''}</figure>` : ''; },
    watch: b => BLOCK.moment(b),
    gallery: b => `<div class="ov-made">${arr(b.media).map(media).filter(Boolean).map(tile).join('')}</div>`,
    compare(b) {
      const x = media(b.before), y = media(b.after), [l, r] = [txt(arr(b.labels)[0]) || 'Before', txt(arr(b.labels)[1]) || 'After'];
      if (!x || !y) return '';
      // A slider needs two pictures of the same shape. Phone screens read better side by side.
      const tall = ratio(x) && ratio(x) < .8 && ratio(y) < .8;
      if (x.kind !== 'image' || y.kind !== 'image' || !ratio(x) || Math.abs(ratio(x) / ratio(y) - 1) > .04 || b.view === 'side' || (tall && b.view !== 'slide'))
        return `<div class="ov-side ov-v ${tall ? 'tall' : ''}">${[[x, l], [y, r]].map(([m, t]) => `<figure>${frame(m, m.kind !== 'image')}<figcaption><b>${esc(t)}</b> ${esc(said(m))}</figcaption></figure>`).join('')}</div>`;
      return `<div class="ov-cmp ov-v" data-cmp style="--r:${ratio(y).toFixed(4)}"><img src="${esc(y.src)}" alt="${esc(r)}: ${esc(name(y))}" width="${+y.w}" height="${+y.h}"><img class="a" src="${esc(x.src)}" alt="${esc(l)}: ${esc(name(x))}"><span class="lb l">${esc(l)}</span><span class="lb r">${esc(r)}</span><span class="bar"></span><input type="range" min="0" max="100" value="50" aria-label="Slide between ${esc(l)} and ${esc(r)}"></div>`;
    },
    evolution(b) {
      const fs = arr(b.frames).filter(f => f && media(f.media)); if (fs.length < 2) return '';
      return `<div class="ov-evo ov-v" data-evo="${esc(b.id)}">${evo(b.id, fs)}</div>`;
    },
    numbers: b => `<ul class="ov-nums ov-v">${arr(b.items).filter(n => n && n.to != null).slice(0, 8).map(n => {
      const a = parseFloat(n.from), z = parseFloat(n.to), both = Number.isFinite(a) && Number.isFinite(z) && a >= 0 && z >= 0 && Math.max(a, z) > 0, mx = both ? Math.max(a, z) : 1;
      const good = both && n.better && a !== z ? (n.better === 'down') === (z < a) ? 'good' : 'bad' : '';
      return `<li><div class="ov-nr"><span class="l">${rich(n.label)}</span><span class="v">${n.from != null && n.from !== '' ? `<s>${esc(value(n.from, n.unit))}</s>${TO}` : ''}${esc(value(n.to, n.unit))}</span></div>${both ? `<div class="ov-bars"><i style="--w:${a / mx * 100}"></i><i class="to ${good}" style="--w:${z / mx * 100}"></i></div>` : ''}${n.note ? `<small>${rich(n.note)}</small>` : ''}</li>`;
    }).join('')}</ul>`,
    trend: b => points(b).length > 1 ? `<div class="ov-trend ov-v" data-trend="${esc(b.id)}"></div>` : '',
    decision(b) {
      const os = arr(b.options).filter(o => o && o.label).slice(0, 6), shot = os.filter(o => media(o.media)), big = shot.length === 1 && os.length > 1 ? shot[0] : null; // one picture: its card gets the room
      const card = (o, i, tag) => `<${tag} class="ov-op ${o.chosen ? 'on' : ''}" style="--i:${i}">${media(o.media) ? frame(media(o.media), o === big && media(o.media).kind !== 'image') : ''}${o.chosen ? '<span class="pk">Chosen</span>' : ''}<b>${rich(o.label)}</b>${rich(o.note)}</${tag}>`;
      const why = b.why || b.effect || b.by ? `<dl class="ov-why">${b.why ? `<dt>Why</dt><dd>${rich(b.why)}</dd>` : ''}${b.effect ? `<dt>What it led to</dt><dd>${rich(b.effect)}</dd>` : ''}${b.by ? `<dt>Decided by</dt><dd>${esc(txt(b.by))}</dd>` : ''}</dl>` : '';
      return big ? `<div class="ov-dec ov-v ov-step"><ul class="ov-ch">${os.filter(o => o !== big).map((o, i) => card(o, i, 'li')).join('')}</ul>${card(big, os.length - 1, 'div')}${why}</div>`
        : `<ul class="ov-ch ov-v ov-step">${os.map((o, i) => card(o, i, 'li')).join('')}</ul>${why}`;
    },
    hunt(b) {
      const V = { cause: 'The cause', part: 'Part of it', cleared: 'Ruled out', unknown: 'Not known' }, sus = arr(b.suspects).filter(s => s && s.text), m = media(b.media);
      const step = (t, c, body, i) => body ? `<li style="--c:${c};--i:${i}"><h3>${t}</h3>${body}</li>` : '';
      return `<ol class="ov-hunt ov-v ov-step">${step('What was wrong', 'var(--k-fail)', b.symptom && `<p>${rich(b.symptom)}</p>`, 0)}
${step(sus.some(s => /cleared|unknown/.test(s.verdict)) ? 'What it could have been' : 'Why it happened', 'var(--k-breakthrough)', sus.length && `<ul class="sus">${sus.map(s => { const k = V[s.verdict] ? s.verdict : 'unknown'; return `<li class="${k}"><b class="mk">${sus.filter(x => x.verdict === 'cause').length > 1 && k === 'cause' ? 'A cause' : V[k]}</b><span>${rich(s.text)}</span>${s.how ? `<small>${rich(s.how)}</small>` : ''}</li>`; }).join('')}</ul>`, 1)}
${step('The cause', 'var(--sig)', b.cause && `<p>${rich(b.cause)}</p>`, 2)}${step('The fix', 'var(--accent)', b.fix && `<p>${rich(b.fix)}</p>`, 3)}${step('How we know', 'var(--k-success)', (b.proof || m) && `${b.proof ? `<p>${rich(b.proof)}</p>` : ''}${m ? `<figure class="ov-hm ov-v" style="max-width:640px">${frame(m, true)}</figure>` : ''}`, 4)}</ol>`;
    },
    steps: b => `<ol class="ov-steps ov-v ov-step">${arr(b.steps).filter(s => s && s.title).slice(0, 8).map((s, i) => `<li class="${/^(done|doing)$/.test(s.state) ? s.state : ''}" style="--i:${i}">${media(s.media) ? frame(media(s.media)) : ''}<b>${rich(s.title)}</b>${rich(s.note)}</li>`).join('')}</ol>`,
    table: b => `<div class="ov-tw ov-v"><table class="ov-t ${arr(b.rows).every(r => txt(arr(r)[arr(r).length - 1]).length < 16) ? 'tight' : ''}"><thead><tr>${arr(b.cols).map(c => `<th scope="col">${rich(c)}</th>`).join('')}</tr></thead><tbody>${arr(b.rows).slice(0, 30).map((r, i) => `<tr class="${arr(b.best).includes(i) ? 'best' : ''}">${arr(r).map(c => `<td class="${/^(✓|yes)$/i.test(txt(c)) ? 'y' : /^(✗|✕|no)$/i.test(txt(c)) ? 'n' : ''}">${rich(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
    open: b => `<ul class="ov-open ov-v">${arr(b.items).filter(i => i && i.text).slice(0, 12).map(i => { const k = { risk: 'Risk', todo: 'To do', ask: 'Your call', unknown: 'Not checked' }[i.kind] ? i.kind : 'todo'; return `<li class="is-${k}"><b>${{ risk: 'Risk', todo: 'To do', ask: 'Your call', unknown: 'Not checked' }[k]}</b><span>${rich(i.text)}</span></li>`; }).join('')}</ul>`,
    code: b => `<div class="ov-code ov-v">${[['before', 'Before', 'was'], ['after', b.before ? 'After' : txt(b.file) || 'Code', 'is']].filter(([k]) => b[k]).map(([k, t, c]) => `<figure><figcaption>${esc(t)}${b.file && b.before ? ` · ${esc(txt(b.file))}` : ''}</figcaption><pre><code>${lined(paint(txt(b[k])), b.before && b.after ? odd(txt(b[k]), txt(b[k === 'before' ? 'after' : 'before'])) : null, c)}</code></pre></figure>`).join('')}</div>`,
    diagram: b => arr(b.nodes).length ? `<div class="ov-dia ov-v" data-dia="${esc(b.id)}"></div>` : '',
    html: b => /^live\/front\/[\w-]+\.html$/.test(b.src || '') ? `<iframe class="ov-own ov-v" sandbox="allow-scripts" loading="lazy" title="${esc(plain(b.title))}" ${frozen && LT.extra.html && LT.extra.html[b.src] ? `srcdoc="${esc(LT.extra.html[b.src])}"` : `src="${esc(b.src)}#${dark() ? 'dark' : 'light'}"`} style="height:${Math.max(120, Math.min(1200, +b.height || 420))}px"></iframe>` : ''
  };
  const WIDE = /^(compare|evolution|decision|hunt|diagram|steps|gallery|html|code)$/;
  const dark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : !matchMedia('(prefers-color-scheme:light)').matches; };

  function paint(src) {
    return esc(src.replace(/\t/g, '  ')).replace(/(\/\/[^\n]*|#(?![0-9a-f]{3,8}\b)[^\n{]*$|\/\*[\s\S]*?\*\/|&lt;!--[\s\S]*?--&gt;)|(&quot;(?:[^&\n]|&(?!quot;))*&quot;|&#39;(?:[^&\n]|&(?!#39;))*&#39;|`[^`]*`)|\b(const|let|var|function|return|if|else|for|while|await|async|import|from|export|class|new|public|private|static|void|def|self|None|True|False|null|true|false|try|catch|except|throw|throws|raise|guard|func|case|switch|break|continue|do|defer|extends|implements|override|enum|protocol|mut|match|impl|use|package|elif|with|as|yield|lambda|pass|assert|in|of|using|namespace|fn|pub|struct|type|interface|select|where|join|group|order|by|insert|update|delete)\b|\b(\d+(?:\.\d+)?)\b/gim,
      (m, c, s, k, d) => c ? `<span class="c">${c}</span>` : s ? `<span class="s">${s}</span>` : k ? `<span class="k">${k}</span>` : `<span class="d">${d}</span>`);
  }

  // Which lines of a are not in b, by the longest common run of lines.
  function odd(a, b) {
    const x = a.split('\n').slice(0, 90), y = b.split('\n').slice(0, 90), n = y.length, L = Array.from({ length: x.length + 1 }, () => new Array(n + 1).fill(0)), out = new Set();
    for (let i = x.length - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = x[i].trim() === y[j].trim() ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    for (let i = 0, j = 0; i < x.length;) { if (j < n && x[i].trim() === y[j].trim()) { i++; j++; } else if (j < n && L[i][j + 1] >= L[i + 1][j]) j++; else out.add(i++); }
    return out;
  }
  function lined(html, marks, cls) {
    let open = '';
    return html.split('\n').map((l, i) => { const s = open + l, last = s.lastIndexOf('<span class="'); open = last > s.lastIndexOf('</span>') ? s.slice(last, s.indexOf('>', last) + 1) : ''; return `<span class="l ${marks && marks.has(i) ? cls : ''}">${s || '\u200b'}${open ? '</span>' : ''}</span>`; }).join('');
  }

  function evo(id, fs) {
    const i = Math.min(S.evo[id] ?? S.auto[id] ?? 0, fs.length - 1), f = fs[i], m = media(f.media);
    return `<div class="ov-evo-m">${frame(m, true)}</div><div class="ov-evo-t"><b>${rich(f.label || name(m))}</b><span>${[f.note ? rich(f.note) : '', f.at || m.t ? fmt.dayTime(T(f.at || m.t)) : ''].filter(Boolean).join(' · ')}</span></div>
<div class="ov-film" role="group" aria-label="Versions">${fs.map((x, n) => `<button data-act="ov-evo" data-id="${esc(id)}" data-n="${n}" aria-pressed="${n === i}"><img src="${esc(media(x.media).thumb || media(x.media).src)}" alt="" loading="lazy"><span>${rich(x.label || `Version ${n + 1}`)}</span></button>`).join('')}</div>`;
  }

  function points(b) {
    if (b.metric) { const m = R.metrics.find(x => x.name === b.metric); return m ? m.points.map(p => ({ y: p.of ? p.value / p.of * 100 : +p.value, x: fmt.time(p.t), k: p.t, note: p.note })).filter(p => Number.isFinite(p.y)) : []; }
    const ps = arr(b.points).map(p => ({ y: +p.y, x: txt(p.x) || (T(p.at) ? fmt.dayTime(T(p.at)) : ''), k: T(p.at) || (/^\d\d:\d\d$/.test(txt(p.x)) ? +p.x.slice(0, 2) * 60 + +p.x.slice(3) : null), note: txt(p.label) })).filter(p => Number.isFinite(p.y));
    return ps.every((p, i) => p.k != null && (!i || p.k >= ps[i - 1].k)) ? ps : ps.map(p => ({ ...p, k: null }));
  }
  function drawTrend(el, b) {
    const ps = points(b);
    if (ps.length < 2) return;
    const w = Math.max(280, el.clientWidth), h = w < 500 ? 230 : 270, L = 8, r = 74, t = 34, bt = 30, unit = b.unit || (b.metric && R.metrics.find(m => m.name === b.metric)?.first.of ? '%' : b.metric && R.metrics.find(m => m.name === b.metric)?.unit) || '';
    const ys = ps.map(p => p.y).concat(b.target ? [+b.target.y] : []), lo0 = Math.min(...ys), hi0 = Math.max(...ys), pad = (hi0 - lo0 || Math.abs(hi0) || 1) * .16, lo = lo0 >= 0 && lo0 - pad < 0 ? 0 : lo0 - pad, hi = hi0 + pad;
    const few = ps.length <= 7, span = ps[ps.length - 1].k - ps[0].k, X = i => L + (span > 0 ? (ps[i].k - ps[0].k) / span : i / (ps.length - 1)) * (w - L - r), Y = v => t + (hi - v) / (hi - lo) * (h - t - bt), last = ps.length - 1;
    const above = (a, z) => { let m = h; for (let i = 0; i < last; i++) { const p = X(i), q = X(i + 1); if (q < a || p > z) continue; const at = x => Y(ps[i].y) + (Y(ps[i + 1].y) - Y(ps[i].y)) * (Math.max(p, Math.min(q, x)) - p) / (q - p || 1); m = Math.min(m, at(a), at(z)); } return m; };
    // Labels sit above the line and above each other; one that finds no room is left out.
    const placed = [], marks = ps.map((p, i) => ({ ...p, i })).filter(p => p.note).reverse().map(p => {
      const s = clip(p.note, w < 500 ? 26 : 44), long = s.length * 6.7, end = X(p.i) > w * .6, a = end ? X(p.i) - long : X(p.i) - 4, z = end ? X(p.i) + 4 : X(p.i) + long;
      let y = Math.min(Y(p.y) - (few ? 34 : 22), above(a, z) - (few ? 26 : 12));
      for (let k = 0; k < 6; k++) { const o = placed.find(o => a < o.z + 8 && z > o.a - 8 && Math.abs(y - o.y) < 16); if (!o) break; y = o.y - 17; }
      if (y < 10) return null; placed.push({ a, z, y }); return { ...p, s, end, ly: y };
    }).filter(Boolean).slice(0, 6);
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" height="${h}" role="img" aria-label="${esc(plain(b.title))}: from ${esc(value(ps[0].y, unit))} to ${esc(value(ps[last].y, unit))}"><line class="ax" x1="${L}" x2="${w - r}" y1="${h - bt}" y2="${h - bt}"/>
${b.target ? `<line class="tg" x1="${L}" x2="${w - r}" y1="${Y(+b.target.y)}" y2="${Y(+b.target.y)}"/><text x="${L}" y="${Y(+b.target.y) - 7}">${esc(txt(b.target.label) || 'Target')}</text>` : ''}
<path class="ln" d="M${ps.map((p, i) => X(i).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('L')}"/>
${marks.map(p => `<line class="lead" x1="${X(p.i)}" x2="${X(p.i)}" y1="${p.ly + 4}" y2="${Y(p.y) - 6}"/>`).join('')}${marks.map(p => `<text x="${X(p.i) + (p.end ? 4 : -4)}" y="${p.ly}" text-anchor="${p.end ? 'end' : 'start'}">${esc(p.s)}</text>`).join('')}
${ps.map((p, i) => `<circle class="${p.note ? 'mk' : ''}" cx="${X(i)}" cy="${Y(p.y)}" r="${p.note || i === last ? 5 : 3.2}"/>${few && i < last ? `<text class="pv" x="${X(i)}" y="${Y(p.y) - 12}" text-anchor="${i ? 'middle' : 'start'}">${esc(value(+p.y.toFixed(2), unit))}</text>` : ''}${few && i && i < last && w / ps.length > 58 ? `<text x="${X(i)}" y="${h - 9}" text-anchor="middle">${esc(p.x)}</text>` : ''}`).join('')}
<text class="val" x="${X(last) + 11}" y="${Y(ps[last].y) + 5}">${esc(value(+ps[last].y.toFixed(2), unit))}</text><text x="${L}" y="${h - 9}">${esc(ps[0].x)}</text><text x="${w - r}" y="${h - 9}" text-anchor="end">${esc(ps[last].x)}</text>${few || marks.some(p => p.i === 0) ? '' : `<text x="${L}" y="${Y(ps[0].y) + (ps[1].y > ps[0].y ? 20 : -11)}">${esc(value(+ps[0].y.toFixed(2), unit))}</text>`}</svg>`;
  }

  function drawDiagram(el, b) {
    const ns = arr(b.nodes).filter(n => n && n.id).slice(0, 24).map(n => ({ ...n, id: txt(n.id), label: txt(n.label) || txt(n.id) })), at = Object.fromEntries(ns.map(n => [n.id, n]));
    const es = arr(b.edges).filter(e => e && at[e.from] && at[e.to]).slice(0, 48), tall = el.clientWidth < 620;
    const groups = [...new Set(ns.map(n => txt(n.group)).filter(Boolean))];
    if (groups.length) ns.forEach(n => { n.col = Math.max(0, groups.indexOf(txt(n.group))); });
    else { ns.forEach(n => { n.col = 0; }); for (let k = 0; k < ns.length; k++) { let moved = false; es.forEach(e => { if (at[e.to].col < at[e.from].col + 1 && at[e.from].col + 1 < ns.length) { at[e.to].col = at[e.from].col + 1; moved = true; } }); if (!moved) break; } }
    const cols = []; ns.forEach(n => { (cols[n.col] = cols[n.col] || []).push(n); });
    const cs = cols.filter(Boolean), wrap = s => { const out = ['']; s.split(/\s+/).forEach(w => { if ((out[out.length - 1] + ' ' + w).trim().length > 20 && out[out.length - 1]) out.push(w); else out[out.length - 1] = (out[out.length - 1] + ' ' + w).trim(); }); return out.slice(0, 3); };
    const NW = 172, NH = 62, GX = tall ? 18 : 92, GY = tall ? 66 : 26;
    cs.forEach((c, i) => c.forEach((n, j) => { n.at = i; n.row = j; }));
    const far = e => !tall && Math.abs(at[e.from].at - at[e.to].at) > 1, top = (groups.length ? 30 : 6) + (es.some(far) ? 34 : 0);
    const most = Math.max(...cs.map(c => c.length)), W = tall ? most * (NW + GX) - GX + 8 : cs.length * (NW + GX) - GX + 8, Hh = tall ? cs.length * (NH + GY) - GY + top + 8 : most * (NH + GY) - GY + top + 8;
    cs.forEach((c, i) => c.forEach((n, j) => { const off = (most - c.length) / 2; if (tall) { n.x = 4 + (j + off) * (NW + GX); n.y = top + i * (NH + GY); } else { n.x = 4 + i * (NW + GX); n.y = top + (j + off) * (NH + GY); } n.lines = wrap(n.label); }));
    const st = v => /^(new|changed|gone)$/.test(v) ? v : '', path = e => {
      const a = at[e.from], z = at[e.to];
      if (tall) { const x1 = a.x + NW / 2, x2 = z.x + NW / 2, down = z.y > a.y, y1 = down ? a.y + NH : a.y, y2 = down ? z.y - 7 : z.y + NH + 7, m = (y1 + y2) / 2; return { d: `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`, x: (x1 + x2) / 2, y: m + 4 }; }
      if (a.col === z.col && Math.abs(a.row - z.row) === 1) { const x = a.x + NW / 2, down = z.row > a.row, y1 = down ? a.y + NH : a.y, y2 = down ? z.y - 7 : z.y + NH + 7; return { d: `M${x} ${y1}L${x} ${y2}`, x: x + 8, y: (y1 + y2) / 2 + 4 }; }
      if (a.col === z.col) { const x = a.x + NW, y1 = a.y + NH / 2, y2 = z.y + NH / 2; return { d: `M${x} ${y1}C${x + 40} ${y1} ${x + 40} ${y2} ${x + 7} ${y2}`, x: x + 38, y: (y1 + y2) / 2 }; }
      const fwd = z.x > a.x, x1 = fwd ? a.x + NW : a.x, x2 = fwd ? z.x - 7 : z.x + NW + 7, y1 = a.y + NH / 2, y2 = z.y + NH / 2, m = (x1 + x2) / 2;
      if (far(e)) { const d = fwd ? 1 : -1, h = top - 16; return { d: `M${x1} ${y1 - 14}C${x1 + 40 * d} ${y1 - 14} ${x1 + 30 * d} ${h} ${x1 + 90 * d} ${h}L${x2 - 90 * d} ${h}C${x2 - 30 * d} ${h} ${x2 - 44 * d} ${y2 - 14} ${x2} ${y2 - 14}`, x: m, y: h - 7 }; }
      return { d: `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`, x: m, y: (y1 + y2) / 2 - 7 };
    };
    const states = new Set([...ns, ...es].map(x => st(x.state)).filter(Boolean)), id = 'ah-' + txt(b.id).replace(/\W/g, '');
    const arrow = (k, c) => `<marker id="${id}${k}" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 .6 7 4 0 7.4z" fill="${c}"/></marker>`;
    const key = [['new', 'var(--k-success)', 'New'], ['changed', 'var(--accent)', 'Changed'], ['gone', 'var(--k-fail)', 'Removed']].filter(([k]) => states.has(k));
    const both = states.has('new') || states.has('gone'), side = S.side[b.id] || 'both';
    el.className = `ov-dia ov-v is-${side}`;
    el.innerHTML = `${key.length ? `<div class="ov-dkey">${both ? `<span class="seg" role="group" aria-label="Show">${[['before', txt(b.beforeLabel) || 'Before'], ['both', 'Both'], ['after', txt(b.afterLabel) || 'After']].map(([k, l]) => `<button data-act="ov-side" data-id="${esc(b.id)}" data-k="${k}" aria-pressed="${side === k}">${esc(l)}</button>`).join('')}</span>` : ''}${key.map(([k, c, l]) => `<span><i class="${k === 'gone' ? 'd' : ''}" style="--c:${c}"></i>${l}</span>`).join('')}</div>` : ''}
<svg viewBox="0 0 ${W} ${Hh}" style="max-width:${Math.round(W * 1.12)}px" role="img" aria-label="${esc(plain(b.title))}"><defs>${arrow('', 'var(--line2)')}${arrow('new', 'var(--k-success)')}${arrow('changed', 'var(--accent)')}${arrow('gone', 'var(--k-fail)')}</defs>
${groups.length && !tall ? cs.map(c => `<text class="gp" x="${c[0].x + NW / 2}" y="12">${esc(txt(c[0].group))}</text>`).join('') : ''}
${es.map(e => { const p = path(e), k = st(e.state); return `<g data-st="${k}"><path class="eg ${k}" d="${p.d}" marker-end="url(#${id}${k})"/>${e.label ? `<text class="el" x="${p.x}" y="${p.y}">${esc(clip(e.label, 26))}</text>` : ''}</g>`; }).join('')}
${ns.map(n => `<g class="nd ${st(n.state)}" data-st="${st(n.state)}">${n.note ? `<title>${esc(txt(n.note))}</title>` : ''}<rect x="${n.x}" y="${n.y}" width="${NW}" height="${NH}" rx="11"/>${n.lines.map((l, i) => `<text x="${n.x + NW / 2}" y="${n.y + NH / 2 + 5 + (i - (n.lines.length - 1) / 2) * 17}">${esc(l)}</text>`).join('')}</g>`).join('')}</svg>`;
  }

  /* everything made, who worked when, chapters */
  const tile = m => `<figure>${frame(m)}<figcaption>${esc(name(m))}${fresh(m.t)}</figcaption><small class="num">${[left(m), m.lane && m.lane !== 'lead' ? esc(laneName(m.lane)) : '', T(m.t) ? fmt.dayTime(T(m.t)) : ''].filter(Boolean).join(' · ')}</small></figure>`;
  function made() {
    const kept = +(LT.extra.media && LT.extra.media.backedUp) || 0, away = P.left || {}, out = (+away.outside || 0) + (+away.big || 0);
    if (!M.length && !out) return '';
    const K = [['all', 'Everything'], ['video', 'Clips'], ['image', 'Pictures'], ['audio', 'Sound']].map(([k, l]) => [k, l, k === 'all' ? M.length : M.filter(m => m.kind === k).length]).filter(x => x[2]);
    if (!K.some(k => k[0] === S.kind)) S.kind = 'all';
    // What was made for the owner first. While it runs, an hour of age costs a point, so new work rises.
    const till = T(P.asOf) || Date.now(), worth = m => (m.score || 0) - (done() ? 0 : (till - T(m.t)) / 36e5 || 0);
    const list = M.filter(m => S.kind === 'all' || m.kind === S.kind).sort((a, b) => !!a.odd - !!b.odd || worth(b) - worth(a) || T(b.t) - T(a.t)), cut = S.all ? list : list.slice(0, 12);
    const says = [kept > M.length ? `${plural(M.length, 'pick')} here; ${plural(kept, 'file')} backed up` : '',
      out ? `${plural(out, 'file')} not backed up: ${[+away.outside ? `${+away.outside} outside its folders` : '', +away.big ? `${+away.big} over the size limits` : ''].filter(Boolean).join(', ')}` : ''].filter(Boolean).join(' · ');
    return `<section class="ov-s wide" id="ov-made">${head({ title: 'Everything it made' }, says ? `<span class="mut">${says}</span>` : '')}
${K.length > 2 ? `<div class="ov-fl" role="group" aria-label="Show">${K.map(([k, l, n]) => `<button class="chip" data-act="ov-kind" data-k="${k}" aria-pressed="${S.kind === k}">${l} <span class="n">${n}</span></button>`).join('')}</div>` : ''}
<div class="ov-made">${cut.map(tile).join('')}</div>${list.length > cut.length ? `<p class="ov-links"><button class="btn" data-act="ov-all">Show all ${list.length}</button></p>` : ''}</section>`;
  }
  function lanes() {
    const every = arr(P.lanes), beat = P.beat;
    if (!every.length || !beat || !beat.lanes) return '';
    // A long run has dozens of helpers. The lead, those at work and those that stopped stay, and of the others the five latest and the eight longest. One press shows them all.
    const stays = every.filter(l => l.lead || /^(running|failed)$/.test(l.state)), others = every.filter(l => !stays.includes(l)), most = (of, n) => [...others].sort((a, b) => of(b) - of(a)).slice(0, n);
    const kept = new Set([...stays, ...most(l => T(l.start) || 0, 5), ...most(l => T(l.end) - T(l.start) || 0, 8)]);
    const ls = S.team || every.length - kept.size < 4 ? every : every.filter(l => kept.has(l)), rest = every.length - ls.length;
    const n = Math.max(1, ...Object.values(beat.lanes).map(b => b.length)), from = beat.from * 1e3, step = beat.step * 1e3, end = from + n * step, X = t => Math.max(0, Math.min(100, (t - from) / (end - from) * 100)), mx = Math.max(1, ...Object.values(beat.lanes).flat());
    const marks = [...new Set(calls().map(c => c.t).filter(Boolean))].map(t => `<span class="ov-you" style="left:${X(t)}%"></span>`).join('');
    const hours = (end - from) / 36e5, gap = [1, 2, 3, 6, 12, 24, 48].find(g => hours / g <= 7) || 72, ax = [];
    if (hours < 1.6) ax.push(from, (from + end) / 2, end); else for (let t = Math.ceil(from / 36e5) * 36e5; t <= end; t += gap * 36e5) ax.push(t);
    return `<section class="ov-s wide" id="ov-lanes">${head({ title: done() ? 'Who worked when' : 'Who is working on what' }, rest ? `<span class="mut num">${ls.length} of ${every.length} shown</span>` : '')}
<p class="ov-key"><span><i style="--c:var(--live)"></i>working now</span><span><i style="--c:var(--accent)"></i>finished</span>${ls.some(l => l.state === 'failed') ? '<span><i style="--c:var(--k-fail)"></i>stopped with an error</span>' : ''}${marks ? '<span><i class="dm" style="--c:var(--k-nudge)"></i>a message from you</span>' : ''}<span class="dim">stronger colour means more happened</span></p>
<div class="ov-lanes">${ls.map(l => { const b = beat.lanes[l.id] || [], cls = l.state === 'running' ? 'run' : l.state === 'failed' ? 'failed' : '', now = l.now ? gist(l.now.text, 190) : '';
      return `<div class="ov-ln ${cls}"><div class="nm"><b>${esc(l.short || l.name || l.id)}</b><small class="num">${[l.model ? esc(model(l.model)) : '', l.start ? (l.state === 'running' && !done() ? LT.since(T(l.start)) : mins(((T(l.end) || T(P.run.last)) - T(l.start)) / 6e4)) : '', l.commits ? plural(l.commits, 'commit') : '', cls === 'failed' ? `<span class="bad">stopped: ${esc(txt(l.why) || 'an error')}</span>` : ''].filter(Boolean).join(' · ')}</small></div>
<div class="st" title="${esc(l.name || '')}">${b.map((v, i) => v ? `<i style="left:${(i / n * 100).toFixed(2)}%;width:max(2px,${(100 / n).toFixed(2)}%);opacity:${(.28 + .72 * Math.sqrt(v / mx)).toFixed(2)}"></i>` : '').join('')}</div>${cls === 'run' && now ? `<p>${esc(now)}</p>` : ''}</div>`; }).join('')}
<div class="ov-axis num">${ax.map(t => `<span style="left:${X(t)}%">${hours > 30 ? fmt.dayTime(t) : fmt.time(t)}</span>`).join('')}</div><div class="ov-lines"></div></div>${rest ? `<p class="ov-links"><button class="btn" data-act="ov-team">Show all ${every.length}</button></p>` : ''}</section>`.replace('<div class="ov-lines"></div>', marks ? `<div class="ov-over" data-over>${marks}</div>` : '');
  }
  function chapters() {
    const cs = R.chapters.filter(c => c.id !== '_');
    if (cs.length < 2) return '';
    return `<section class="ov-s wide" id="ov-chapters">${head({ title: 'How it got here' })}<ol class="ov-chs">${cs.map(c => `<li><button data-act="ov-ch" data-id="${esc(c.id)}">${c.hero ? `<img src="${esc(c.hero.images[0].path)}" alt="" loading="lazy">` : ''}<span class="n">${c.n} · ${fmt.dayTime(c.first)}</span><b>${esc(c.title)}</b><p>${esc(c.digest || c.summary || c.outcomeText)}</p></button></li>`).join('')}</ol></section>`;
  }
  const AUTO = { calls: callsHTML, made, lanes, chapters };

  function order() {
    const mine = arr(F.blocks).filter(b => b && b.type && (AUTO[b.type] || BLOCK[b.type])), has = k => mine.some(b => b.type === k), add = k => ({ id: k, type: k });
    const out = [...mine];
    if (!mine.some(b => !AUTO[b.type])) {
      const twins = M.filter(m => m.side === 'after' && media(m.mate)).slice(-2).reverse();
      out.push(...twins.map((m, i) => ({ id: 'pair-' + m.id, type: 'compare', before: m.mate, after: m.id, title: `Before and after: ${name(m).replace(/\b(before|after|new|old)\b/gi, '').trim() || 'the same view'}`, nav: i ? '' : 'Before and after' })));
    }
    if (!has('calls')) out.splice(done() ? Math.min(2, out.filter(b => !AUTO[b.type]).length) : 0, 0, add('calls'));
    for (const k of done() ? ['made', 'chapters', 'lanes'] : ['made', 'lanes', 'chapters']) if (!has(k)) out.push(add(k));
    return out;
  }
  function blocks() {
    const out = [];
    for (const b of order()) {
      if (AUTO[b.type]) { const h = AUTO[b.type](b); if (h) out.push({ h, wide: true, id: 'ov-' + b.type, nav: { calls: 'Your calls', made: 'Made', lanes: 'Who', chapters: 'Chapters' }[b.type] }); continue; }
      const v = BLOCK[b.type](b), id = 'b-' + txt(b.id || b.type).replace(/[^\w-]/g, '-');
      if (!v && !b.note) continue;
      out.push({ id, wide: b.wide != null ? !!b.wide : WIDE.test(b.type), cls: 'ov-s', h: `${head(b)}${v}`, nav: txt(b.nav) });
    }
    out.forEach((b, i) => { if (!b.wide && !b.paired) { const n = out[i + 1]; if (n && !n.wide) n.paired = b.paired = true; else b.wide = true; } });
    return out;
  }

  function build() {
    const list = blocks(), out = outlook(), links = [['ov-top', done() ? 'Result' : 'Now'], out && ['ov-outlook', 'Outlook'], ...list.filter(b => b.nav).map(b => [b.id, b.nav])].filter(Boolean);
    if (list.some(b => !b.nav) && !list.some(b => b.nav === 'What changed')) { const f = list.find(b => !b.nav); links.splice(out ? 2 : 1, 0, [f.id, 'What changed']); }
    const at = list.map(b => b.id), rank = id => id === 'ov-top' ? -2 : id === 'ov-outlook' ? -1 : at.indexOf(id);
    links.sort((a, b) => rank(a[0]) - rank(b[0]));
    const asks = arr(P.asks).filter(a => a && a.text), feedAsks = R.asks;
    const told = F.told && F.told.passes ? `Told in ${plural(+F.told.passes, 'pass', 'passes')} by ${esc(txt(F.told.by))}${F.told.tokens ? `, ${Math.round(F.told.tokens / 1000).toLocaleString('en-AU')}k tokens` : ''}` : F.by ? `Written by ${esc(txt(F.by))}` : P.asOf ? 'Recorded by a script, no tokens used' : '';
    return `<main class="ov">${hero()}
${asks.length || feedAsks.length ? `<section class="ov-wait" id="ov-wait">${feedAsks.map(e => askCard(e, R)).join('')}${feedAsks.length ? '' : asks.map(a => `<div class="ask"><div class="ask-h">${glyph('blocked')}<span>Waits on you</span><span class="mut num">${LT.since(T(a.t))}</span></div><div class="ask-q">${esc(clip(plain(a.text), 400))}</div>${R.t3() ? `<div class="ask-c"><a class="btn pri t3" href="${esc(R.t3())}">Answer in T3 ${ICON.ext}</a></div>` : ''}</div>`).join('')}</section>` : ''}
${out}
${links.length > 3 ? `<nav class="ov-nav" aria-label="On this page">${links.map(([id, l], i) => `<a href="#${id}" data-act="ov-go" data-id="${id}" ${i ? '' : 'aria-current="true"'}>${esc(l)}</a>`).join('')}</nav>` : ''}
<div class="ov-grid">${list.map(b => b.cls ? `<section class="${b.cls} ${b.wide ? 'wide' : ''}" id="${b.id}">${b.h}</section>` : b.h).join('')}</div>
<footer class="ov-foot"><span>${told}</span>${F.asOf ? `<span>Overview as of ${fmt.date(T(F.asOf))} ${fmt.time(T(F.asOf))}</span>` : ''}${arr(F.lenses).length ? `<span>Work: ${esc(arr(F.lenses).join(', '))}</span>` : ''}${R.run.footer ? `<span>${esc(R.run.footer)}</span>` : ''}</footer></main>`;
  }

  /* wiring */
  const block = (id, type) => arr(F.blocks).find(b => b && txt(b.id) === id && b.type === type) || {};
  function settle() { watchers.forEach(w => w.disconnect()); timers.forEach(clearInterval); watchers = []; timers = []; }
  function wire() {
    settle();
    const draw = () => { $$('[data-trend]', B).forEach(el => drawTrend(el, block(el.dataset.trend, 'trend'))); $$('[data-dia]', B).forEach(el => drawDiagram(el, block(el.dataset.dia, 'diagram'))); place(); };
    draw();
    let w = B.clientWidth;
    const ro = new ResizeObserver(() => { if (Math.abs(B.clientWidth - w) > 8) { w = B.clientWidth; draw(); } });
    ro.observe(B); watchers.push(ro);
    $$('[data-cmp]', B).forEach(el => { const i = $('input', el), set = () => el.style.setProperty('--x', i.value + '%'); i.addEventListener('input', set); set(); });
    const steps = $$('.ov-step', B), io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
    steps.forEach(s => io.observe(s)); watchers.push(io);
    const spy = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) $$('.ov-nav a', B).forEach(a => { if (a.dataset.id === e.target.id) { $$('.ov-nav a[aria-current]', B).forEach(x => x.removeAttribute('aria-current')); a.setAttribute('aria-current', 'true'); } }); }), { rootMargin: '-15% 0px -75% 0px' });
    if (!wire.print) { wire.print = true; addEventListener('beforeprint', () => $$('.ov-step').forEach(s => s.classList.add('in'))); }
    $$('.ov-nav a', B).forEach(a => { const t = document.getElementById(a.dataset.id); if (t) spy.observe(t); }); watchers.push(spy);
    $$('[data-evo]', B).forEach(el => {
      const id = el.dataset.evo, fs = arr(block(id, 'evolution').frames).filter(f => f && media(f.media));
      if (calm.matches || S.evo[id] != null || S.auto[id] >= fs.length - 1 || fs.some(f => media(f.media).kind === 'video')) return;
      const eo = new IntersectionObserver(es => es.forEach(e => {
        if (!e.isIntersecting || el.dataset.on) return;
        el.dataset.on = 1;
        const t = setInterval(() => { const n = (S.auto[id] || 0) + 1; if (S.evo[id] != null || !el.isConnected || n >= fs.length) return clearInterval(t); S.auto[id] = n; const x = $('.ov-film', el).scrollLeft; el.innerHTML = evo(id, fs); $('.ov-film', el).scrollLeft = x; }, 2600);
        timers.push(t);
      }), { threshold: .55 });
      eo.observe(el); watchers.push(eo);
    });
  }
  function place() { // the owner's messages run through every lane row
    const o = $('[data-over]', B), first = $('.ov-ln .st', B), ax = $('.ov-axis', B);
    if (!o || !first || !ax) return;
    Object.assign(o.style, { left: first.offsetLeft + 'px', width: first.offsetWidth + 'px', right: 'auto', top: first.offsetTop + 'px', bottom: 'auto', height: ax.offsetTop - first.offsetTop + 'px' });
  }
  function print(r) { R = r; compose(); return build(); }
  // Clocks and the outlook move by themselves; everything else is worth a redraw. Trends and diagrams are drawn after the page, so their data counts too.
  const drawn = () => JSON.stringify(arr(F.blocks).filter(b => b && /^(trend|diagram)$/.test(b.type)).map(b => [b, points(b)]));
  const essence = h => drawn() + h.replace(/data-since="\d+">[^<]*/g, '').replace(/<section class="ov-out[\s\S]*?<\/section>/, '').replace(/<b>So far<\/b><span class="num">[^<]*/, '');
  function paintPage(html) { B.innerHTML = html; sig = essence(html); wire(); }
  function render(r, body) { B = body; settle(); paintPage(print(r)); }
  function refresh(r) {
    const html = print(r);
    if (essence(html) === sig) return clock();
    const playing = $$('video,audio', B).some(v => !v.paused && !v.ended);
    if (playing || (S.box && S.box.open)) { S.stale = true; return; }
    const y = scrollY, open = $$('.ov-call details[open]', B).map(d => d.closest('.ov-call').id);
    const slid = Object.fromEntries($$('[data-cmp]', B).map(e => [$('img', e).src, $('input', e).value])); // where the reader left each slider
    paintPage(html);
    $$('[data-cmp]', B).forEach(e => { const v = slid[$('img', e).src], i = $('input', e); if (v != null) { i.value = v; i.dispatchEvent(new Event('input')); } });
    open.forEach(id => { const d = document.getElementById(id); if (d && $('details', d)) $('details', d).open = true; });
    $$('.ov-step', B).forEach(s => s.classList.add('in'));
    scrollTo(0, y);
  }

  function clock() { const o = $('#ov-outlook', B); if (o && !done() && !o.contains(document.activeElement)) o.outerHTML = outlook(); }

  function lightbox(id) {
    const list = M.filter(m => m.kind !== 'audio' || m.id === id), i = list.findIndex(m => m.id === id), m = list[i];
    if (!m) return;
    if (!S.box || !S.box.isConnected) {
      S.box = document.createElement('dialog'); S.box.className = 'ov-box'; LT.app.appendChild(S.box);
      S.box.addEventListener('click', ev => { if (ev.target === S.box) S.box.close(); });
      S.box.addEventListener('close', () => { S.box.innerHTML = ''; if (S.stale) { S.stale = false; refresh(state.R); } });
      S.box.addEventListener('keydown', ev => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d && !ev.target.closest('video,audio')) { const b = $(`[data-act="ov-open"][data-d="${d}"]`, S.box); if (b && !b.disabled) b.click(); } });
    }
    const p = list[i - 1], n = list[i + 1], label = esc(name(m));
    const body = m.kind === 'video' ? `<video controls autoplay playsinline src="${esc(m.src)}" ${m.thumb ? `poster="${esc(m.thumb)}"` : ''} aria-label="${label}"></video>` : m.kind === 'audio' ? `<audio controls autoplay src="${esc(m.src)}" aria-label="${label}"></audio>` : `<img src="${esc(m.src)}" alt="${label}">`;
    S.box.setAttribute('aria-label', name(m));
    S.box.innerHTML = `<div class="im">${body}</div><div class="bx"><button class="ib" data-act="ov-open" data-d="-1" data-id="${p ? esc(p.id) : ''}" ${p ? '' : 'disabled'} aria-label="Previous">${ICON.back}</button><button class="ib" data-act="ov-open" data-d="1" data-id="${n ? esc(n.id) : ''}" ${n ? '' : 'disabled'} aria-label="Next">${ICON.fwd}</button><p><b>${label}</b><span class="num">${[m.lane ? esc(laneName(m.lane)) : '', T(m.t) ? fmt.dayTime(T(m.t)) : '', m.w ? `${+m.w} × ${+m.h}` : '', m.sec ? len(m.sec) : ''].filter(Boolean).join(' · ')}</span></p><button class="ib" data-act="ov-close" aria-label="Close">${ICON.close}</button></div>`;
    if (!S.box.open) S.box.showModal();
    ($('video,audio', S.box) || $('[data-act="ov-close"]', S.box)).focus({ preventScroll: true });
  }

  function onAct(a, t, ev) {
    if (a === 'ov-open') return t.dataset.id && lightbox(t.dataset.id);
    if (a === 'ov-close') return S.box.close();
    if (a === 'ov-copy') return void copy(t.dataset.say).then(ok => toast(ok ? 'Copied. Paste it in the thread.' : 'Copying is blocked here. Select the text instead.'));
    if (a === 'ov-min') { S.minutes = +t.dataset.m; S.touched = true; const c = t.closest('.ov-opt'); $$('.ov-mins button', c).forEach(b => b.setAttribute('aria-pressed', b === t)); $('[data-act="ov-copy"]', c).dataset.say = STOP(S.minutes); return; }
    if (a === 'ov-kind' || a === 'ov-all') { if (a === 'ov-all') S.all = true; else { S.kind = t.dataset.k; S.all = false; } const y = scrollY; $('#ov-made', B).outerHTML = made(); scrollTo(0, y); return; }
    if (a === 'ov-team') { S.team = true; const y = scrollY; $('#ov-lanes', B).outerHTML = lanes(); place(); scrollTo(0, y); return; }
    if (a === 'ov-evo') { S.evo[t.dataset.id] = +t.dataset.n; const el = t.closest('[data-evo]'), b = block(t.dataset.id, 'evolution'), x = $('.ov-film', el).scrollLeft; el.innerHTML = evo(b.id, arr(b.frames).filter(f => f && media(f.media))); $('.ov-film', el).scrollLeft = x; $$('.ov-film button', el)[S.evo[b.id]].focus({ preventScroll: true }); return; }
    if (a === 'ov-side') { S.side[t.dataset.id] = t.dataset.k; const el = t.closest('[data-dia]'); drawDiagram(el, block(t.dataset.id, 'diagram')); return; }
    if (a === 'ov-go') { ev.preventDefault(); document.getElementById(t.dataset.id)?.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' }); return; }
    if (a === 'ov-ch') { LT.setView('story'); LT.markChapter(t.dataset.id); setTimeout(() => { const c = document.querySelector(`[data-ch="${CSS.escape(t.dataset.id)}"]`); if (c) c.scrollIntoView({ block: 'start' }); }, 60); }
  }
  LT.register('overview', { render, refresh, onAct, onClock: clock, leave: settle, onEvent: id => LT.sheet.event(id) });
})();
