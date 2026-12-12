// Frame-addressed illustrations for Field Notes. No HTML interpolation, clocks or external assets.
(() => {
  'use strict';
  const PI = Math.PI, TAU = 2 * PI, {sin, cos} = Math;
  const paper = '#fff6de', mint = '#82f3d5', orange = '#ffac72', ice = '#b5e3ff';
  const canvas = document.querySelector('canvas'), c = canvas.getContext('2d', {alpha: false});
  let W, H, tall, edit, index, sky, hills, dust, images;
  const clamp = n => Math.min(1, Math.max(0, n));
  const ease = n => 1 - (1 - clamp(n)) ** 3;
  const smooth = n => (1 - cos(PI * clamp(n))) / 2;
  const two = n => String(n).padStart(2, '0');
  const tint = s => ({eclipse: orange, compass: '#ffcf78', orbits: '#d0bbff', plates: ice}[s.art] || mint);
  const sans = (n, weight = 600) => weight + ' ' + n + 'px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  const serif = (n, italic = false) => (italic ? 'italic ' : '') + 'bold ' + n + 'px Georgia, "Times New Roman", serif';
  const pt = (r, a) => [r * cos(a), r * sin(a)];
  function random(seed) {
    let x = seed;
    return () => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296;
  }
  function layer(w, h, paint) {
    const surface = document.createElement('canvas');
    surface.width = w; surface.height = h;
    paint(surface.getContext('2d'));
    return surface;
  }
  function gradient(g, coords, colors) {
    const ramp = g.createLinearGradient(...coords);
    colors.forEach((color, n) => ramp.addColorStop(n / (colors.length - 1), color));
    return ramp;
  }
  function glow(g, x, y, radius, color) {
    const light = g.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, color); light.addColorStop(1, color.slice(0, 7) + '00');
    g.fillStyle = light; g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  function disc(g, x, y, r, color) {
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = color; g.fill();
  }
  function polygon(g, points, fill) {
    g.beginPath(); points.forEach(([x, y]) => g.lineTo(x, y));
    g.closePath(); g.fillStyle = fill; g.fill();
  }
  function line(g, x, y, xx, yy, color, width = 2) {
    g.beginPath(); g.moveTo(x, y); g.lineTo(xx, yy); g.strokeStyle = color; g.lineWidth = width; g.stroke();
  }
  function arc(r, color, width = 2, from = 0, to = TAU) {
    c.beginPath(); c.arc(0, 0, r, from, to); c.strokeStyle = color; c.lineWidth = width; c.stroke();
  }
  function star(g, x, y, r, color) {
    polygon(g, [[x, y-r*1.35], [x+r*.2, y-r*.22], [x+r, y], [x+r*.2, y+r*.22],
                [x, y+r*1.35], [x-r*.2, y+r*.22], [x-r, y], [x-r*.2, y-r*.22]], color);
  }
  function type(text, x, y, font, color = paper, align = 'left', spacing = 0) {
    c.font = font; c.textAlign = align; c.textBaseline = 'middle';
    c.fillStyle = color; c.letterSpacing = spacing + 'px';
    c.fillText(text, x, y);
    c.letterSpacing = '0px';
  }
  function fit(text, max, min, width, lines, font = sans) {
    for (let size = max; size >= min; size -= 2) {
      c.font = font(size);
      const rows = [''];
      for (const word of text.split(/\s+/)) {
        const next = (rows.at(-1) + ' ' + word).trim();
        if (rows.at(-1) && c.measureText(next).width > width) rows.push(word);
        else rows[rows.length - 1] = next;
      }
      if (rows.length <= lines && rows.every(s => c.measureText(s).width <= width)) {
        // Balance the rag on short display copy. Keep words intact.
        for (let i = rows.length - 1; i > 0; i--) {
          const words = rows[i - 1].split(' ');
          while (words.length > 1) {
            const newLine = words.pop() + ' ' + rows[i], lead = words.join(' ');
            const gap = (a,b) => Math.abs(c.measureText(a).width - c.measureText(b).width);
            if (c.measureText(newLine).width > width || gap(lead,newLine) >= gap(rows[i-1],rows[i])) break;
            rows[i-1] = lead; rows[i] = newLine;
          }
        }
        return {size, rows};
      }
    }
    throw Error('layout exceeds shot ' + (index + 1));
  }
  function textLine(text, x, y, max, min, width, color, align = 'left', font = sans) {
    const {size} = fit(text, max, min, width, 1, font);
    type(text, x, y, font(size), color, align);
  }
  function makeSky(s) {
    const rng = random(137 + index);
    const dawn = s.art === 'horizon', hero = s.art === 'cover' || dawn || s.art === 'trails';
    const colors = dawn ? ['#141a38','#38496b','#a66b76','#ffbc78','#e49964'] :
      hero ? ['#05132c','#092c47','#16646e','#f6a96b','#7d484b'] :
      ['#060e21','#0b2039','#103049','#0a2136','#071526'];
    sky = layer(W + 96, H + 96, g => {
      g.fillStyle = gradient(g, [0, 0, 0, H + 96], colors); g.fillRect(0, 0, W+96, H+96);
      g.save();
      g.translate(W * .52, H * .39); g.rotate(-.46);
      for (let i = 0; i < 62; i++) {
        const x = (rng()-.5)*W*1.6, y = (rng()-.5)*245;
        glow(g, x, y, rng()*290 + 75, i % 3 ? '#87eae80b' : '#a89fff14');
      }
      for (let i = 0; i < 7800; i++) {
        const x = (rng()-.5)*W*1.9, y = (rng()+rng()+rng()-1.5)*235 + sin(x/150)*55;
        g.globalAlpha = rng()*.56;
        disc(g, x, y, .25 + rng()*.93, i % 4 ? paper : ice);
      }
      g.restore();
      for (let i = 0; i < 2100; i++) {
        const x = rng()*(W+96), y = rng()*H*(hero ? .76 : 1);
        g.globalAlpha = .18 + rng()*.8;
        disc(g, x, y, rng()**4 * 2.1 + .35, i % 7 ? '#eef6ff' : '#ffd8a0');
        if (i % 125 === 0) {
          glow(g, x, y, 26, '#bceaeb45');
          star(g, x, y, 4 + rng()*6, paper);
        }
      }
    });
    hills = hero ? [0,1,2].map(k => layer(W + 170, H, g => {
      const rng = random(725 + k), land = [];
      const color = (dawn ? ['#553650','#29273e','#0f192b'] : ['#254058','#122c42','#071827'])[k];
      for (let x = 0; x <= W+220; x += 22) {
        const u = x / W;
        const y = H*(.73 + k*.095) + 52*sin(8*u+1.3*k) + 28*sin(26*u+k) -
                  88*Math.max(0, sin(u*15 + 1.4*k)) - 32*rng();
        land.push([x,y]);
      }
      polygon(g, [[0,H], ...land, [W+210,H]], color);
      for (const [j, [x,y]] of land.entries()) {
        if (!j) continue;
        const [px,py] = land[j-1];
        if (k === 0 && py > y)
          polygon(g, [[px,py],[x,y],[x-4,y+8],[x+13,y+12],[px-18,py+26]], '#f3bc9363');
        if (k === 1 && rng() > .54) disc(g,x,y+23,1.7,'#ffcb7b');
        if (k === 2) {
          for (let m = 0; m < 4; m++) {
            const a = x-rng()*24, height = 22 + rng()**3 * 118;
            for (let j = 0; j < 4; j++) {
              const b = y - height + j * height * .22, d = height*(.08 + j*.034);
              polygon(g, [[a,b], [a-d,b+height*.48], [a+d,b+height*.48]], color);
            }
          }
        }
      }
    })) : [];
  }
  function observatory(x, y, scale, t) {
    c.save(); c.translate(x,y); c.scale(scale,scale);
    const dark = '#102032', metal = '#376375';
    polygon(c, [[-360,180],[-250,130],[-105,84],[42,78],[204,90],[340,160],[380,360],[-440,360]], '#071827');
    c.fillStyle = dark; c.fillRect(-147,-8,294,147);
    c.fillStyle = metal; c.fillRect(-145,0,26,120); c.fillRect(-109,0,10,120);
    c.fillStyle = '#263c4d'; c.fillRect(-144,8,288,10); c.fillRect(-144,83,288,6);
    for (let i = -4; i <= 4; i++) {
      c.fillStyle = i === 2 ? '#537583' : '#ffbf69'; c.fillRect(i*28-7,38,14,21);
      glow(c,i*28,46,30,'#ffb85835');
    }
    c.save(); c.beginPath(); c.arc(0,0,144,PI,TAU); c.clip();
    c.fillStyle = gradient(c, [-140,-145,130,10], ['#ffcd8b','#ca8c66','#4a6273','#1a384e','#0e1e35']);
    c.fillRect(-150,-150,300,150);
    for (let n = -4; n <= 4; n++) {
      c.beginPath(); c.moveTo(-28, -148); c.quadraticCurveTo(n*42,-96,n*36,2);
      c.strokeStyle = '#142e4288'; c.lineWidth = 3; c.stroke();
    }
    polygon(c,[[-11,-150],[58,-146],[121,-20],[36,-20]],dark);
    c.restore();
    c.save(); c.translate(38,-54); c.rotate(-.84 + .11 * sin(.46*t));
    c.fillStyle = dark; c.fillRect(-18,-20,195,40);
    c.fillStyle = '#557384'; c.fillRect(34,-20,133,9);
    c.fillStyle = '#14253c'; c.fillRect(143,-28,41,56);
    c.fillStyle = '#f3ac61'; c.fillRect(173,-28,7,56);
    c.restore();
    c.fillStyle = '#101e32'; c.fillRect(-158,-12,316,18);
    c.fillStyle = '#eeaa6f'; c.fillRect(-158,-12,165,4);
    c.restore();
  }
  function landscape(s, t, u) {
    const dawn = s.art === 'horizon', x = W * (tall ? .61 : .758);
    const y = H * (tall ? .53 : .365);
    c.save(); c.translate(x,y);
    if (s.art === 'trails') {
      const rng = random(284);
      for (let i = 0; i < 165; i++) {
        const a = rng()*TAU + t*.08;
        arc(rng()*535 + 42, i%5 ? '#aefff181' : '#ffeea4cd', .6+rng()*1.5, a, a+.06+rng()*ease(t/4)*1.1);
      }
      star(c,0,0,36,paper); glow(c,0,0,110,'#aefff175');
    } else {
      const r = tall ? 182 : 150;
      c.translate(0,-u*35);
      glow(c,0,0,420,dawn?'#ffd678ab':'#ffbc624a');
      c.save(); c.rotate(-.23);
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.ellipse(0,0,365+i*34,112+i*12,0,0,TAU);
        c.lineWidth = i === 0 ? 2.3 : 1.1; c.strokeStyle = '#ffdfab94'; c.stroke();
      }
      c.restore();
      disc(c,0,0,r,gradient(c,[0,-r,0,r], ['#ffedb1','#ffbe6a','#ed765d']));
      c.save(); c.beginPath(); c.arc(0,0,r,0,TAU); c.clip();
      const rng = random(13);
      for (let i = 0; i < 210; i++) {
        const yy = (rng()-.5)*r*2;
        line(c, -r, yy, r, yy - 7, i%2 ? '#fffbcc16':'#ac505114',rng()*3);
      }
      if (!dawn) disc(c,48+16*u,-34,r*.94,'#10324a');
      c.restore();
      c.save(); c.rotate(-.23);
      c.beginPath(); c.ellipse(0,0,365,112,0,0,PI); c.strokeStyle = '#ffe1a8'; c.lineWidth = 3; c.stroke();
      const angle = 2.79 - t*.37;
      star(c,365*cos(angle),112*sin(angle),15,paper);
      c.restore();
    }
    c.restore();
    hills.forEach((h,i) => {
      c.drawImage(h, -30 - u*(i+1)*29, 30 - 10*smooth(u));
      if (i === 1) observatory(x+38-55*u,H*.735,tall?1.46:1.13,t);
    });
  }
  function instrument(s, t, u) {
    const accent = tint(s);
    glow(c,0,0,499,accent + '30');
    c.save(); c.rotate(t*.022 - .4);
    arc(321,accent+'65',2); arc(300,accent+'49',1);
    for (let i = 0; i < 120; i++) {
      const a = i*TAU/120;
      line(c,...pt(i%5? 312:291,a),...pt(321,a),i%5?accent+'81':accent,i%5?1.5:3);
    }
    c.restore();
    if (s.art === 'sweep') {
      for (let k = 1; k < 5; k++) arc(65*k,'#a2ecc780',1.5);
      for (let k = 0; k < 12; k++) line(c,0,0,...pt(272,k*PI/6),'#86ecd265');
      const a = -PI/2 + u*TAU;
      for (let k = 0; k < 60; k++) {
        c.globalAlpha = (60-k)/190;
        line(c,0,0,...pt(269,a-k*.012),accent,4);
      }
      c.globalAlpha = 1;
      line(c,0,0,...pt(270,a),paper,4);
      for (let k = 0; k < 12; k++) {
        const angle = k*TAU/12-PI/2;
        const [x,y] = pt(165+cos(k*2.17)*78,angle);
        if (angle <= a) { glow(c,x,y,50,accent+'73'); star(c,x,y,15,paper); }
        else disc(c,x,y,6,accent+'9f');
      }
      disc(c,0,0,13,paper);
    } else if (s.art === 'eclipse') {
      const r = 222;
      glow(c,-70,0,350,'#ff7c4778');
      disc(c,0,0,r,gradient(c,[-r,-r,r,r],['#fff6bb','#ff924d','#ec544a']));
      disc(c,76 - 108*smooth(u),-28 + 59*smooth(u),r*.965,'#081529');
      arc(r,'#ffdc9987',3);
      for (let j = 0; j < 18; j++) {
        const a = j*.8+t*.12;
        arc(r+14+j*2,j%2?'#f2985e99':'#fde0a174',2,a,a+.28);
      }
      star(c,...pt(r,-2.6+u*2.8),21,paper);
    } else if (s.art === 'compass') {
      for (let i = 0; i < 8; i++) {
        c.save(); c.rotate(i*PI/4);
        const r = i%2 ? 134 : 242;
        polygon(c, [[0,-r],[-28,0],[0,-20]],'#618493');
        polygon(c, [[0,-r],[28,0],[0,-20]],'#294a61');
        c.restore();
      }
      for (const d of [-1,1]) {
        c.save(); c.rotate(d * (1.2*(1-smooth((u-.06)/.63))));
        polygon(c,[[-19,0],[0,-245],[19,0]],d < 0 ? ice : orange);
        polygon(c,[[-16,0],[0,194],[16,0]],'#c39b72');
        c.restore();
      }
      disc(c,0,0,30,'#172331'); arc(29,paper,3); disc(c,0,0,12,accent);
      glow(c,0,-250,115,'#ffcf7d65'); star(c,0,-249,17,paper);
      type('N',0,-364,serif(52),paper,'center');
    } else {
      for (const d of [-1,1]) {
        const merge = smooth(u/.82);
        c.save(); c.rotate(d*.76*(1-merge));
        c.beginPath(); c.ellipse(0,0,277,137,0,0,TAU);
        c.strokeStyle = d < 0 ? ice : accent; c.lineWidth = 3; c.stroke();
        const a = PI + d * PI * (.12 + .88*merge);
        const x = 277*cos(a), y = 137*sin(a);
        glow(c,x,y,87,accent+'90'); disc(c,x,y,19,paper); c.restore();
      }
      glow(c,0,0,123,accent+'6c'); star(c,0,0,38,paper);
    }
  }
  function plates(t, u) {
    for (let i = 0; i < 3; i++) {
      const out = ease((t-i*.17)/.84);
      c.save(); c.translate((i-1)*(97 + u*24), (i-1)*78 + (1-out)*175);
      c.rotate((i-1)*.21 + .048*cos(t*.43));
      c.shadowColor = '#01081ae6'; c.shadowBlur = 36;
      c.fillStyle = i===2 ? '#ffedcb':'#7ba1b0'; c.fillRect(-230,-167,460,336);
      c.shadowBlur = 0;
      c.drawImage(sky,150+i*220,98+i*60,465,330,-218,-155,436,308);
      const rng = random(223+i);
      let prev;
      for (let j = 0; j < 6; j++) {
        const p = [j*66 - 170, rng()*180-90];
        const light = smooth((t - .8 - j*.71)/.71);
        if (prev && light) line(c,...prev,prev[0]+(p[0]-prev[0])*light,prev[1]+(p[1]-prev[1])*light,ice+'cb',2);
        glow(c,...p,15+light*27,'#fff4bd77'); star(c,...p,4+light*8+6*rng(),paper); prev=p;
      }
      c.restore();
    }
  }
  function evidence(s) {
    const img = images[s.image.sha256], scale = Math.min(736/img.width, 640/img.height);
    const w = img.width*scale, h = img.height*scale;
    c.fillStyle = '#f5ebd7'; c.fillRect(-w/2-5,-h/2-5,w+10,h+10);
    c.drawImage(img,-w/2,-h/2,w,h);
  }
  function rail(s, n) {
    const x = tall ? 74 : 106, y = tall ? 117 : 91, accent = tint(s);
    c.save(); c.translate(x+25,y);
    arc(24,accent,2.4); star(c,0,0,21,accent); c.restore();
    const cls = s.art === 'image' ? 'IMAGE' : s.art === 'measure' ? 'MEASURE' : 'ILLUSTRATION';
    const source = (edit.recipe.synthetic ? 'SYNTHETIC' : 'TIMELINE') + '  /  ' + cls;
    const label = s.part ? (s.chapter ? two(s.part) + '   ' + s.chapter : 'Chapter ' + two(s.part)) : 'FIELD NOTES';
    textLine(label,x+72,y,40,34,tall ? W-240 : 966,paper);
    if (tall) type(source,x,y+76,sans(34),accent,'left',2);
    else type(source,W-x,y,sans(34),accent,'right',2);
    const gap = 12, len = (W - 2*x + gap) / edit.shots.length;
    edit.shots.forEach((shot,i) => {
      const start = x + i*len, progress = clamp((n-shot.start)/shot.frames);
      line(c,start,H-66,start+len-gap,H-66,'#c3dce144',4);
      if (progress) line(c,start,H-66,start+(len-gap)*progress,H-66,i === index ? accent:'#e7ede1bd',5);
    });
  }
  function cover(s, t) {
    const x = tall ? 98 : 175, w = tall ? W-196 : 876;
    const words = s.title.split(' ');
    const end = words.pop(), lead = words.join(' ');
    const a = fit(lead, tall ? 139 : 133,82,w,2,serif);
    const b = fit(end, tall ? 182 : 207,84,w*.95,1,n=>serif(n,true));
    const h = lead ? a.rows.length*a.size*1.12 : 0;
    const y = (tall ? H*.286 : H*.472) - (h + b.size)/2;
    c.save();
    c.shadowColor = '#09132977'; c.shadowBlur = 22;
    if (lead) a.rows.forEach((l,i) => type(l,x,y+(i+.5)*a.size*1.12+(1-ease(t/.75))*33,serif(a.size)));
    const py = y+h+b.size*.55;
    type(end,x+28*(1-ease((t-.12)/.8)),py,serif(b.size,true),'#ffcc86');
    c.restore();
    const xx = x+w*.61*ease(t/1.6), yy = py+b.size*.77;
    line(c,x,yy,xx,yy,'#ffcc86',2.5); star(c,xx,yy,10,'#ffcc86');
  }
  function link(s,t) {
    if (!s.from.length) return;
    const prev = edit.shots[s.from[0]], x = tall ? 94 : 166, y = H - (tall ? 212 : 157);
    const progress = smooth((t-.7)/1.75);
    c.save(); c.translate(x,y);
    disc(c,0,0,9,paper);
    c.beginPath(); c.moveTo(0,0); c.bezierCurveTo(47,-58,94,-58,141,0);
    c.lineWidth = 3; c.strokeStyle = tint(s); c.stroke();
    const px = progress*141, py = -174*progress*(1-progress);
    glow(c,px,py,36,tint(s)+'a3'); star(c,px,py,15,paper); disc(c,141,0,7,tint(s));
    c.restore();
    if (tall) {
      type('CAME FROM',x+185,y-12,sans(34),tint(s),'left',3);
      textLine(prev.title,x,y+61,44,34,W-2*x,paper);
    } else {
      type('CAME FROM',x+189,y-6,sans(34),tint(s),'left',2);
      textLine(prev.title,x+448,y-6,41,34,W-x*2-448,paper);
    }
  }
  function beat(s,t,right) {
    const x = tall ? 92 : right ? 940 : 161;
    const w = tall ? W-184 : 835;
    let headline, copy, titleHeight, h;
    for (let k = 0; k <= 18; k++) {
      headline = fit(s.title,116-2*k,80,w,3,n=>sans(n,750));
      copy = fit(s.copy,Math.max(40,54-2*k),40,w,4,n=>sans(n,450));
      titleHeight = headline.rows.length*headline.size*1.06;
      h = titleHeight + (s.copy ? copy.rows.length*copy.size*1.22 + 33 : 0);
      if (h <= (tall ? 522 : 560)) break;
      if (k === 18) throw Error('layout exceeds shot ' + (index + 1));
    }
    const y = (tall ? 571 : s.from.length ? 501 : 534) - h/2 + 22;
    const names = {fail: 'Setback', nudge: 'Intervention', start: 'Starting point', blocked: 'Blocker',
      review: 'Review', breakthrough: 'Discovery', update: 'Update', decision: 'Decision', success: 'Result'};
    const label = (names[s.kind] || 'Record') + (s.kind === 'blocked' && s.state ? '  /  '+s.state : '');
    const a = tint(s);
    line(c,x,y-50,x+62*ease(t/.65),y-50,a,5);
    type(label.toUpperCase(),x+86,y-52,sans(36,650),a,'left',4);
    headline.rows.forEach((text,i) => {
      const f = ease((t-i*.095)/.68);
      type(text,x,y+headline.size*(.46+i*1.06)+29*(1-f),sans(headline.size,750));
    });
    if (s.copy) {
      c.save(); c.globalAlpha = ease((t-.23)/.59);
      copy.rows.forEach((text,i) => type(text,x,y+titleHeight+32+copy.size*(.5+i*1.22),
                                        sans(copy.size,450),'#d9e8ed'));
      c.restore();
    }
    link(s,t);
  }
  function measure(s,t,u) {
    const pair = s.values.length === 2;
    const title = fit(s.title,tall?84:94,72,tall?885:1550,2,n=>sans(n,750));
    title.rows.forEach((text,i) => type(text,W/2,(tall?332:225)+(i-(title.rows.length-1)/2)*title.size*1.09,
                                            sans(title.size,750),paper,'center'));
    const accent = s.delta ? mint : ice;
    if (pair && s.delta) {
      const f = smooth((t-.3)/1.49);
      c.save(); c.translate(W/2,tall?984:545);
      if (tall) c.rotate(PI/2);
      const offset = tall ? 68 : 124;
      line(c,-offset,0,offset,0,'#859eae',4);
      line(c,-offset,0,(2*f-1)*offset,0,accent,6);
      const xx = (2*f-1)*offset;
      line(c,xx-24,-21,xx+1,0,accent,6); line(c,xx-24,21,xx+1,0,accent,6);
      c.restore();
    }
    s.values.forEach((v,i) => {
      const x = pair && !tall ? W*(i ? .713 : .287) : W/2;
      const y = pair && tall ? 676+i*618 : H*.514;
      c.save(); c.translate(x,y);
      glow(c,0,0,279,i? '#4edcb929':'#67acda23');
      const r = tall ? 193 : 205, color = i && s.delta ? mint : ice;
      arc(r,color+'34',2);
      for (let k = 0; k < 48; k++) {
        const a = TAU*k/48+t*.06;
        line(c,...pt(r+6,a),...pt(r+(k%4?11:22),a),color+'65',2);
      }
      const ratio = /^(\d+)\/(\d+)$/.exec(v), fraction = ratio ? Number(ratio[1])/Number(ratio[2]) : null;
      if (fraction !== null && fraction <= 1) {
        const angle = TAU*fraction*ease((t-.21-i*.5)/2.9);
        arc(r,color,7,-PI/2,angle-PI/2);
        star(c,...pt(r,angle-PI/2),14,paper);
      } else arc(r,color,3,-PI/2+u,PI/5+u);
      if (pair) type((s.delta ? ['BEFORE','AFTER'] : ['FIRST','LAST'])[i],0,-111,sans(37),color,'center',3);
      textLine(v,0,15,134,54,tall?816:655,paper,'center',n=>sans(n,750));
      if (s.notes[i]) {
        const note = fit(s.notes[i],40,34,tall?744:645,2);
        note.rows.forEach((l,j) => type(l,0,118+j*note.size*1.1,sans(note.size),paper,'center'));
      }
      c.restore();
    });
    const label = s.delta || s.reason;
    const y = tall ? 1670 : 888;
    textLine(label,W/2,y,90,62,W*.79,accent,'center',n=>sans(n,750));
    if (label.endsWith(' pp')) type('percentage points',W/2,y+69,sans(36),'#c7deea','center');
  }
  window.prepare = async args => {
    edit = args.edit; [W,H] = edit.size; tall = H>W;
    canvas.width=W; canvas.height=H;
    dust = layer(240,240,g => {
      const rng=random(373);
      const noise=g.createImageData(240,240);
      for (let i=0; i<noise.data.length; i+=4) {
        const tone=rng()>.5?255:0;
        noise.data.set([tone,tone,tone,rng()*5],i);
      }
      g.putImageData(noise,0,0);
    });
    images = Object.create(null);
    for (const s of edit.shots) {
      if (!s.image) continue;
      const key = s.image.sha256, img = new Image();
      img.src='data:'+s.image.type+';base64,'+args.images[key];
      await img.decode();
      if (img.naturalWidth*img.naturalHeight !== s.image.width*s.image.height) throw Error('Image changed');
      images[key]=img;
    }
    await document.fonts.ready;
  };
  window.frame = (n, quality = .93) => {
    const i = edit.shots.findIndex(s=>s.start+s.frames>n), s = edit.shots[i];
    if (i !== index) { index=i; makeSky(s); }
    const t=(n-s.start)/edit.fps, u=(n-s.start)/s.frames;
    const right = !tall && ['eclipse','orbits','image'].includes(s.art);
    const landscapeShot = ['cover','horizon','trails'].includes(s.art);
    c.save();
    c.drawImage(sky,-u*76,-40+u*32);
    for (let k=0; k<41; k++) {
      const x=(W+116)*((k*.618 + .013*t)%1)-58, y=H*(.13 + .65*((k*.73)%1)) + 20*sin(t+k);
      const f=(1+sin(t*1.65+k))/2;
      glow(c,x,y,12+f*13,'#b9ebff2a'); star(c,x,y,1+f*5,'#fff5d6db');
    }
    if (landscapeShot) landscape(s,t,u);
    if (!landscapeShot && s.art !== 'measure') {
      c.save(); c.translate(tall ? W/2 : right ? 494 : 1415,tall ? 1234 : 531);
      const scale = (tall ? .963 : 1)*(.86+.14*ease(t/.8));
      c.scale(scale,scale);
      if (s.art==='plates') plates(t,u);
      else if (s.art!=='image') instrument(s,t,u);
      c.restore();
    }
    if (s.art !== 'measure') {
      const coords=tall?[0,0,0,1030]:(right?[W,0,739,0]:[0,0,1198,0]);
      c.fillStyle=gradient(c,coords,['#061325e0','#081529d4','#071326ba','#07142600']); c.fillRect(0,0,W,H);
    }
    c.fillStyle=gradient(c,[0,H-330,0,H],['#040f2000','#040f20c7','#040f20ee']); c.fillRect(0,H-330,W,330);
    c.fillStyle=c.createPattern(dust,'repeat'); c.fillRect(0,0,W,H);
    if (s.art==='image') {
      c.save(); c.translate(tall?W/2:494,tall?1234:531);
      evidence(s); c.restore();
    }
    if (s.art==='cover') cover(s,t);
    else if (s.art==='measure') measure(s,t,u);
    else beat(s,t,right);
    rail(s,n);
    c.restore();
    return canvas.toDataURL('image/jpeg',quality).split(',')[1];
  };
})();
