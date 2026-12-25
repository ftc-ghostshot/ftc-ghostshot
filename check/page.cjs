// Acceptance 2. Opens the page over http in headless Chromium (software WebGL) at 393x852, 820x1180 and 1280x900, light and dark.
// Per layout: console errors, requests off the page's origin, sideways scroll, headline + status + scene + switch + score on the first screen,
// text >= 14 px, every control >= 44 px, contrast >= 4.5:1, the scene really draws (not blank), light/dark scene colours.
// Once: the fairness check (same shot off and on), keyboard path, copy, clipboard denied, JavaScript off, no WebGL, reduced motion,
// links, page size, draw calls and frame cost.  node check/page.cjs [--perf]   (ONLY=first runs just the first-impression, ghost and miss checks)   Env: see check/browser.cjs.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { start } = require('./server.cjs'), { launch } = require('./browser.cjs');
const html = fs.readFileSync(process.env.PAGE || path.join(__dirname, '..', 'docs', 'index.html'), 'utf8');
const SHOTS = path.join(__dirname, '..', 'shots', process.env.LOOK_DIR || 'v5'); fs.mkdirSync(SHOTS, { recursive: true });   // never write into an earlier round's folder
const block = id => JSON.parse(html.match(new RegExp('<script type="application/json" id="' + id + '">([\\s\\S]*?)</script>'))[1]);
const FACTS = block('facts'), SNIP = block('snippets');
const SIZES = [['phone', 393, 852, true], ['tablet', 820, 1180, true], ['desktop', 1280, 900, false]];
let fails = 0; const note = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails++; };
const javaText = SNIP.use.java.map(r => r[0]).join('\n'), kotlinText = SNIP.use.kotlin.map(r => r[0]).join('\n');

async function open(browser, url, o) {
  const ctx = await browser.newContext(Object.assign({ colorScheme: 'light' }, o));
  const p = await ctx.newPage(); p.errors = []; p.outside = [];
  const origin = new URL(url).origin;
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') p.errors.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', e => p.errors.push('pageerror: ' + e.message));
  p.on('request', r => { const u = r.url(); if (!(u.startsWith(origin) || u.startsWith('data:'))) p.outside.push(u); });
  await p.goto(url, { waitUntil: 'load' });
  return { ctx, p, origin };
}
const waitGL = p => p.waitForFunction(() => document.documentElement.classList.contains('gl') || document.documentElement.classList.contains('nogl'), null, { timeout: 30000 });
const freeze = p => p.evaluate(() => { const P = window.__ghostshotPage; P.S.playing = false; });

(async () => {
  const { srv, url } = await start(); const { browser } = await launch();
  const bytes = Buffer.byteLength(html), gz = zlib.gzipSync(html).length;
  note(bytes < 1000 * 1000, `page size ${(bytes / 1024).toFixed(1)} KB raw, ${(gz / 1024).toFixed(1)} KB gzip (limit 1 MB raw; og.png not counted)`);
  note(/three\.js r\d+ \(https:\/\/threejs\.org\)[\s\S]{0,200}The MIT License/.test(html) && /Permission is hereby granted, free of charge/.test(html), "three.js's MIT notice is in the page");

  for (const [name, w, h, touch] of (process.env.ONLY ? [] : SIZES)) for (const scheme of ['light', 'dark']) {
    const tag = `${name} ${w}x${h} ${scheme}`;
    const { ctx, p } = await open(browser, url, { viewport: { width: w, height: h }, colorScheme: scheme, isMobile: name === 'phone', hasTouch: touch, deviceScaleFactor: name === 'phone' ? 2 : 1 });
    await waitGL(p); await p.waitForTimeout(1200);
    note(await p.evaluate(() => document.documentElement.classList.contains('gl')), `${tag}: WebGL scene is running (html.gl)`);
    note(p.errors.length === 0, `${tag}: console errors/warnings: ${p.errors.length}${p.errors.length ? ' ' + JSON.stringify(p.errors) : ''}`);
    note(p.outside.length === 0, `${tag}: requests outside the page's own origin: ${p.outside.length}${p.outside.length ? ' ' + JSON.stringify(p.outside) : ''}`);
    const sw = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    note(sw.sw <= sw.iw, `${tag}: no sideways scroll (scrollWidth ${sw.sw} <= ${sw.iw})`);

    // the headline is on the first screen; after one scroll to the simulator, the whole scene, caption, steps and settings are in view together (the owner's text section sits above it)
    const h1 = await p.evaluate(() => { const r = document.querySelector('h1').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }); note(h1, `${tag}: the headline is on the first screen`);
    await p.evaluate(() => scrollTo({ top: document.querySelector('.demo').getBoundingClientRect().top + scrollY - (innerWidth < 980 ? 40 : 4), behavior: 'instant' })); await p.waitForTimeout(300);
    const sel = ['#scene', '#cap', '#steps', '#play', '#swOn'].concat(name === 'phone' ? [] : ['#speed', '#dirSeg']);
    const vis = await p.evaluate(sel => { const o = {}; for (const s of sel) { const r = document.querySelector(s).getBoundingClientRect(); o[s] = [Math.round(r.top), Math.round(r.bottom)]; } o.h = innerHeight; return o; }, sel);
    const out = sel.filter(s => !(vis[s][0] >= 0 && vis[s][1] <= vis.h));
    note(out.length === 0, `${tag}: ${sel.join(', ')} all inside ${vis.h} px after a scroll to the simulator` + (out.length ? ' NOT: ' + JSON.stringify(out.map(s => [s, vis[s]])) : ` (lowest bottom ${Math.max(...sel.map(s => vis[s][1]))})`));
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    if (name === 'phone') { const lo = await p.evaluate(() => Math.round(document.getElementById('dirSeg').getBoundingClientRect().bottom)); note(lo <= 1.25 * 852, `${tag}: the speed and direction controls end ${lo} px down (within 1.25 screens)`); }
    // both settings and the drive: the current map and table column follow the switch, the maps and the table row follow speed and direction
    {
      const r = await p.evaluate(() => { const P = window.__ghostshotPage, o = []; P.S.playing = false;
        for (const [speed, dir] of [[30, 'right'], [60, 'toward'], [0, 'right'], [50, 'left']]) for (const on of [0, 1]) { P.set({ speed, dir }); P.S.only = !on; P.restart(); P.sc.render(); const k = HeatMap.key(speed, dir), H = JSON.parse(document.getElementById('heat').textContent);
          const paths = s => [...s.matchAll(/class="(\w+)" d="([^"]*)"/g)].map(q => q[1] + q[2]).join(), tr = document.querySelectorAll('#outcomes tr.rowcur');
          o.push([document.querySelector('#outcomes .colcur').dataset.m === String(on), tr.length === 1 && tr[0].dataset.key === k, document.getElementById('gain').textContent === HeatMap.headline(H, k).join(''),
            [...document.querySelectorAll('#map .cells path')].map(e => e.getAttribute('class') + e.getAttribute('d')).join() === paths(HeatMap.cells(H, k)), document.querySelectorAll('#map svg').length === 1 && document.querySelectorAll('#map .edge').length === 1]); }
        P.S.only = false; P.set({ speed: 30, dir: 'right' }); P.restart(); return o; });
      note(r.every(q => q.every(Boolean)), `${tag}: one set of controls: in 4 drives x 2 settings the one gain map, its headline, the outline and the current table row and column all follow the speed, the direction and the switch` + (r.every(q => q.every(Boolean)) ? '' : ' ' + JSON.stringify(r)));
      const clip = await p.evaluate(() => [...document.querySelectorAll('pre:not([hidden]), .line code')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.id || e.dataset.blk)); note(clip.length === 0, `${tag}: no code or Gradle line is cut off or needs sideways scrolling` + (clip.length ? ' NOT: ' + clip : ''));
      const col = await p.evaluate(() => { const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return Object.fromEntries(['kg1', 'kg2', 'kg3', 'kg4', 'kl1', 'kl2', 'ksc'].map(c => { cv.fillStyle = getComputedStyle(document.querySelector('.' + c)).backgroundColor; cv.fillRect(0, 0, 1, 1); return [c, [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3).map(lin)]; })); });
      const lab = ([r, g, b]) => { const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
      const SIM = { normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], deuteranopia: [[0.367, 0.861, -0.228], [0.280, 0.673, 0.047], [-0.012, 0.043, 0.969]], protanopia: [[0.152, 1.053, -0.205], [0.115, 0.786, 0.099], [-0.004, -0.048, 1.052]] };   // Machado 2009, linear RGB
      const see = (c, m) => lab(m.map(r => Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2])))), apart = Object.entries(SIM).map(([n, m]) => [n, Math.round(Math.min(...['kg1', 'kg2', 'kg3', 'kg4'].flatMap(g => ['kl1', 'kl2'].map(l => { const a = see(col[g], m), b = see(col[l], m); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }))))]);
      const plain = Math.round(Math.min(...Object.values(SIM).flatMap(m => ['kg1', 'kg2', 'kg3', 'kg4', 'kl1', 'kl2'].map(c => { const a = see(col[c], m), b = see(col.ksc, m); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); })))); note(plain >= 12, `${tag}: "no change, scores" is told apart from every gain and loss colour, also with red-green colour blindness (smallest distance ${plain}; needs 12)`);
      const Ls = ['kg1', 'kg2', 'kg3', 'kg4'].map(c => Math.round(lab(col[c])[0])), st = Ls.slice(1).map((v, i) => v - Ls[i]);
      note(st.every(v => Math.sign(v) === Math.sign(st[0]) && Math.abs(v) >= 9), `${tag}: the gain colours are ordered by lightness (L* ${Ls.join(', ')}), so a bigger gain also reads in greyscale; the sign is printed on the map`);
      note(apart.every(a => a[1] >= 20), `${tag}: no gain colour can be taken for a loss colour, also with red-green colour blindness (smallest colour distance ${apart.map(a => a.join(' ')).join(', ')}; needs 20)`);
      const nums = await p.evaluate(() => { const t = [...document.querySelectorAll('#map .nums text')], b = t.map(e => e.getBoundingClientRect()), s = document.querySelector('#map svg').getBoundingClientRect(); let hit = 0, out = 0; b.forEach((q, i) => { if (q.left < s.left || q.right > s.right || q.top < s.top || q.bottom > s.bottom) out++; b.forEach((w, k) => { if (k > i && q.left < w.right && w.left < q.right && q.top + 3 < w.bottom - 3 && w.top + 3 < q.bottom - 3) hit++; }); }); return { n: t.length, px: Math.round(5.2 * s.width / 144 * 10) / 10, hit, out }; });
      note(nums.n >= 8 && /* hatched spots carry no number: about a third of this map can shoot */ nums.px >= 11 && !nums.hit && !nums.out, `${tag}: ${nums.n} numbers printed on the map at ${nums.px} px, none touching another or cut off` + (nums.hit || nums.out ? ' NOT ' + JSON.stringify(nums) : ''));
    }
    // the scene draws: not blank, and its colours follow the scheme (corner pixel of the canvas vs the page)
    const px = await p.evaluate(() => { const P = window.__ghostshotPage; P.S.playing = false; P.sc.render(); const c = document.getElementById('scene'), t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d'); g.drawImage(c, 0, 0);
      const at = (x, y) => { const d = g.getImageData(Math.floor(x * c.width), Math.floor(y * c.height), 1, 1).data; return [d[0], d[1], d[2]]; };
      const grid = []; for (let i = 1; i < 12; i++) for (let j = 1; j < 8; j++) grid.push(at(i / 12, j / 8).join(','));
      return { corner: at(0.02, 0.02), distinct: new Set(grid).size, theme: P.sc.theme, w: c.width, h: c.height }; });
    const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    note(px.distinct >= 20 && (scheme === 'dark' ? lum(px.corner) < 60 : lum(px.corner) > 120) && px.theme === scheme, `${tag}: the canvas draws a real scene (${px.distinct} distinct colours in a 11x7 grid), ${scheme} backdrop (corner rgb ${px.corner}), theme ${px.theme}, ${px.w}x${px.h} px`);
    // the finished picture, so that both cards, both drawings and the scored label are there to be measured
    await p.evaluate(() => { const P = window.__ghostshotPage; P.go(3, true); P.sc.render(); P.placeTags(); });

    // text size, touch targets, contrast
    const audit = await p.evaluate(() => {
      const out = { small: [], targets: [], contrast: [], minFont: 99 };
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const parse = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; };
      const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0.5) return c; } return parse(getComputedStyle(document.body).backgroundColor); };
      const visible = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[hidden]') && !e.closest('.sr') && !e.closest('canvas'); };
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), seen = new Set();
      while (walker.nextNode()) {
        const n = walker.currentNode; if (!n.nodeValue.trim()) continue; const e = n.parentElement;
        if (!e || seen.has(e) || !visible(e) || e.closest('script,style,noscript,.map,.brand')) continue; seen.add(e);
        if (e.closest('.skip')) continue;
        const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize); out.minFont = Math.min(out.minFont, fs);
        if (fs < 14) out.small.push(e.tagName + ':' + n.nodeValue.trim().slice(0, 30) + ' ' + fs);
        const inSvg = !!e.closest('svg'), fg = parse(inSvg ? cs.fill : cs.color), bg = bgOf(e);
        const l1 = lum(fg), l2 = lum(bg), cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); out.contrast.push([cr, e.tagName + ':' + n.nodeValue.trim().slice(0, 28)]);
      }
      document.querySelectorAll('a[href], button, summary, .seg label, .speed input, textarea:not([hidden])').forEach(e => {
        if (!visible(e) || e.classList.contains('skip')) return;
        const r = e.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5) out.targets.push(e.tagName + ':' + (e.textContent || e.id).trim().slice(0, 24) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
      });
      out.contrast.sort((a, b) => a[0] - b[0]); return out;
    });
    note(audit.small.length === 0, `${tag}: no text under 14 px (smallest ${audit.minFont.toFixed(1)}px)${audit.small.length ? ' ' + JSON.stringify(audit.small.slice(0, 5)) : ''}`);
    note(audit.targets.length === 0, `${tag}: every link, button and choice is at least 44 px high and wide${audit.targets.length ? ' ' + JSON.stringify(audit.targets.slice(0, 8)) : ''}`);
    const bad = audit.contrast.filter(c => c[0] < 4.5);
    note(bad.length === 0, `${tag}: text contrast >= 4.5:1 (lowest ${audit.contrast[0][0].toFixed(2)} ${audit.contrast[0][1]})${bad.length ? ' ' + JSON.stringify(bad.slice(0, 5)) : ''}`);

    // dragging the scene must not trap page scrolling: the canvas allows vertical panning, and a vertical swipe on it scrolls the page (touch layouts)
    const ta = await p.evaluate(() => getComputedStyle(document.getElementById('scene')).touchAction);
    note(/pan-y/.test(ta), `${tag}: the canvas has touch-action: ${ta} (a vertical swipe on the scene scrolls the page)`);
    if (name === 'phone') {
      const cdp = await ctx.newCDPSession(p);
      const drag = async (x0, y0, x1, y1, steps = 12) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
        for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps }] }); await new Promise(r => setTimeout(r, 16)); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(500);
      };
      const box = await p.evaluate(() => { scrollTo({ top: document.querySelector('.demo').getBoundingClientRect().top + scrollY - (innerWidth < 980 ? 40 : 4), behavior: 'instant' }); const r = document.getElementById('scene').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, y0: scrollY }; });
      await drag(box.x, box.y + 100, box.x, box.y - 150);
      const y = await p.evaluate(() => window.scrollY) - box.y0; note(y > 100, `${tag}: a vertical touch swipe that starts on the scene scrolled the page by ${y} px`);
      await p.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), box.y0); await p.waitForTimeout(300);
      const az0 = await p.evaluate(() => window.__ghostshotPage.sc.view.az);
      await drag(box.x + 60, box.y, box.x - 60, box.y, 10);
      const az1 = await p.evaluate(() => ({ az: window.__ghostshotPage.sc.view.az, y: window.scrollY }));
      note(az1.az !== az0 && az1.y === box.y0, `${tag}: a horizontal touch drag on the scene turns the view (azimuth ${az0.toFixed(1)} -> ${az1.az.toFixed(1)}) without scrolling the page`);
    }
    await ctx.close();
  }

  // ---- fairness: the same shots in every setting, the page's pass equals the independent run, held shots are not counted ----
  {
    const { ctx, p } = await open(browser, url, { viewport: { width: 1280, height: 900 } }); await waitGL(p); await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const P = window.__ghostshotPage, out = { launch: true, balls: 0, sigs: [], hop: true, wrong: [], held: 0, chances: 0 }; P.S.playing = false; const $ = i => document.getElementById(i);
      for (const at of [[46.5, 19.5], [58.5, 28.5], [90, 25], [31.5, 19.5]]) for (const [speed, dir] of [[0, 'right'], [20, 'right'], [40, 'right'], [40, 'left'], [20, 'toward'], [40, 'toward'], [30, 'away'], [40, 'away'], [60, 'right'], [60, 'toward'], [60, 'away']]) {
        const sigs = new Set();
        for (const on of [0, 1]) {
          P.set({ speed, dir, at: at.slice() }); P.S.only = !on; P.restart();
          const run = P.run, again = Core.createRun({ lane: run.lane, rule: true, seed: run.seed }); again.finish(); sigs.add(JSON.stringify(run.shots.map(s => [s.origin, s.scatter, s.t])));
          P.sc.render(); P.placeTags(); const s = again.shots[0], held = s.held[on], hit = !held && s.land[on].hit, tag = $('tagHive').textContent, T = again.tally[on]; out.chances++; out.held += +held;
          if (run.shots.length !== 1 || T.fired + T.held !== 1 || (held ? tag !== 'HIVE' : tag !== (hit ? 'HIVE: scored \u2713' : 'HIVE: missed ' + Story.way(Core, s.land[on]))) || $('hold').hidden !== !held || $('tagIf').hidden !== !held || P.sc.boardCount() !== 4 - T.fired || P.sc.crosses() + P.sc.rings() !== T.fired) out.wrong.push([at, speed, dir, on, tag, T, P.sc.boardCount(), $('hold').hidden, $('tagIf').hidden, P.sc.crosses(), P.sc.rings()]);
          if (P.sc.debugRecs().length !== T.fired) out.launch = false;
          P.sc.debugRecs().forEach(x => { const o = run.shots[x.k].origin; out.balls++; if (!(Math.hypot(x.p0[0] - o[0], x.p0[2] + o[1]) < 3 && Math.abs(x.p0[1] - 12) < 3)) out.launch = false; });
          for (let k = on ? 1 : 0; k <= (on ? 3 : 0); k++) { P.go(k, false); P.S.playing = true; for (let i = 0; i < 40 && P.S.playing && P.S.step === k; i++) { P.step(0.05); const f = P.run.tally[on].fired; if (P.sc.boardCount() !== 4 - f) out.hop = false; } P.S.playing = false; }
        }
        out.sigs.push(sigs.size);
      }
      P.S.only = false; return out;
    });
    note(r.sigs.every(n => n === 1), `fairness: in ${r.sigs.length} drives both settings get the same moment to shoot (spot, time and scatter numbers identical)`);
    note(r.launch && r.balls > 0, `fairness: ${r.balls} balls drawn, one per fired shot and none for a held one, all from within 3 in of the shot's launch point, 12 in up`);
    note(r.wrong.length === 0 && r.held > 20, `${r.chances} chances, ${r.held} held: the label on the HIVE says what an independent run of the same shot says (scored, or which way it missed), one mark per fired shot, and a held shot shows the banner and "if fired" and no score` + (r.wrong.length ? ' ' + JSON.stringify(r.wrong.slice(0, 3)) : ''));
    note(r.hop, 'the hopper holds 4 minus the shots fired at every step of every story; a held shot keeps its ball');
    note(!/keyframe/i.test(fs.readFileSync(path.join(__dirname, '..', 'docs-src', 'scene', 'main.js'), 'utf8')), 'fairness: the scene code has no keyframed or nudged ball path (balls come from Core.createRun; after the opening they continue under the same drag and gravity, for show only)');
    // the map moves the robot: a click, and the arrow keys
    const box = await p.evaluate(() => { const P = window.__ghostshotPage; P.set({ speed: 20, dir: 'right', at: [46.5, 19.5] }); P.restart(); const s = document.querySelector('#map svg'); s.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = s.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    await p.mouse.click(box[0] + 100 / 144 * box[2], box[1] + (62 - 25) / 62 * box[3]); const at1 = await p.evaluate(() => window.__ghostshotPage.S.at.slice());
    await p.mouse.move(box[0] + 46.5 / 144 * box[2], box[1] + (62 - 19.5) / 62 * box[3]); const point = await p.evaluate(() => [document.getElementById('here').textContent, 'That spot: ' + (() => { const H = JSON.parse(document.getElementById('heat').textContent); return HeatMap.tell(HeatMap.spot(H, '20right', 12, 3)); })()]); await p.mouse.move(2, 2);
    note(point[0] === point[1] && /\d+ of 100 off, \d+ on: [+\u2212]?\d+\./.test(point[0]), `pointing at a spot gives off, on and the gain there without moving the robot ("${point[0]}")`);
    await p.focus('#map'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowDown'); const at2 = await p.evaluate(() => [window.__ghostshotPage.S.at.slice(), document.getElementById('here').textContent, window.__ghostshotPage.sc.pose().x]);
    note(Math.abs(at1[0] - 100) <= 1.5 && Math.abs(at1[1] - 25) <= 1.5, `tapping the map picks exactly the square tapped (tapped 100, 25; its middle is ${at1.map(v => v.toFixed(1))})`);
    note(Math.abs(at2[0][0] - at1[0] + 3) < 0.01 && Math.abs(at2[0][1] - at1[1] + 3) < 0.01 && /^This spot: \d+ of 100 off, \d+ on: [+\u2212]?\d+\./.test(at2[1]), `keyboard: arrow keys on the map move the picked spot 3 in at a time and the exact numbers for the spot are in text ("${at2[1]}")`);
    await ctx.close();
  }

  // ---- the first impression, the parked spot, the misses ----
  {
    const { ctx, p } = await open(browser, url, { viewport: { width: 1280, height: 900 } }); await waitGL(p); await p.waitForTimeout(400);
    const first = await p.evaluate(() => { const P = window.__ghostshotPage; return { on: P.S.on, chk: document.getElementById('swOn').getAttribute('aria-checked'), step: P.S.step, playing: P.S.playing }; });
    note(first.on === false && first.chk === 'false' && first.step === 0 && first.playing, `first impression: the page opens on step 1 with GhostShot off, and plays (${JSON.stringify(first)})`);
    const run = await p.evaluate(() => { const P = window.__ghostshotPage, seen = []; for (let i = 0; i < 1200 && P.S.playing; i++) { P.step(0.05); const s = P.S.step + 1 + (P.S.on ? 'on' : 'off'); if (seen[seen.length - 1] !== s) seen.push(s); } return { seen, playing: P.S.playing, chk: document.getElementById('swOn').getAttribute('aria-checked'), cur: document.querySelector('#steps [aria-current]').textContent }; });
    note(run.seen.join() === '1off,2on,3on,4on' && !run.playing && run.chk === 'true' && /4 Fire/.test(run.cur), `first impression: the story switches GhostShot on by itself after step 1, goes on to step 4 and stays there (${JSON.stringify(run)})`);
    await p.evaluate(() => { const P = window.__ghostshotPage; P.S.playing = true; P.go(0, false); P.step(0.05); }); await p.click('#swOn');
    const after = await p.evaluate(() => { const P = window.__ghostshotPage, a = [P.S.on, P.S.step, P.S.playing]; for (let i = 0; i < 400; i++) P.step(0.05); return [a.join(), [P.S.on, P.S.step, P.S.playing].join()]; });
    note(after[0] === after[1] && after[0] === 'true,3,false', `first impression: touching a control ends the automatic story for good and shows the settled answer (${after[0]})`);
    const g = await p.evaluate(() => { const P = window.__ghostshotPage, o = {}; for (const on of [false, true]) { P.set({ speed: 40, dir: 'right', at: [46.5, 19.5] }); P.S.only = !on; P.restart(); P.sc.render(); const si = P.sc.spotInfo(); o[on ? 'on' : 'off'] = !!(si && si.visible && si.alpha > 0.9) && !!document.querySelector('#plan .gbot'); } P.S.only = false; return o; });
    note(g.on === true && g.off === false, 'the ghost bot is drawn, in the scene and on the field map, with GhostShot on and gone with it off');
    const hv = await p.evaluate(() => { const P = window.__ghostshotPage; P.set({ speed: 40, dir: 'toward', at: [46.5, 24] }); P.restart(); P.sc.render(); P.placeTags(); const si = P.sc.spotInfo(), t = document.getElementById('hold'), r = document.getElementById('tagHive').getBoundingClientRect(), v = document.getElementById('view').getBoundingClientRect(), tg = document.getElementById('tagIf');
      return { tag: tg.hidden ? '' : tg.textContent, inTable: si && si.inTable, text: t.textContent, shown: !t.hidden, cap: document.getElementById('cap').textContent, table: document.getElementById('table').textContent.includes('not in table'), hive: r.width > 0 && r.left >= v.left && r.right <= v.right, lines: P.sc.wouldShown(), rings: P.sc.rings(), crosses: P.sc.crosses(), board: P.sc.boardCount() }; });
    note(hv.inTable === false && hv.shown && hv.text === 'Holding fire: spot outside your table' && hv.cap === 'Your bot holds fire.' && hv.table && hv.lines === 1 && hv.rings === 0 && hv.crosses === 0 && hv.board === 4 && hv.tag === 'if fired', `held: driving at the HIVE the page says "${hv.text}" and "${hv.cap}", the shot table says "not in table", all 4 balls stay on board, no hit or miss is marked, and the dotted path is labelled "${hv.tag}" ` + JSON.stringify(hv));
    const nr = await p.evaluate(() => { const P = window.__ghostshotPage; P.set({ speed: 60, dir: 'right', at: [46.5, 19.5] }); P.restart(); const none = !document.querySelector('#map .ghostbot'); P.moveTo(10.5, 19.5); return { at: P.S.at.slice(), exact: P.run.lane.exact, text: document.getElementById('here').textContent, dashed: !!document.querySelector('#map .ghostbot'), none, max: document.getElementById('speed').max }; });
    note(nr.at.join() === '10.5,19.5' && !nr.exact && nr.none && nr.dashed && nr.max === '60' && /^This spot: \d+ of 100 off.*No room to drive here: the preview runs at the dashed square\.$/.test(nr.text), `a spot where the drive does not fit stays picked, and the page says so (${JSON.stringify(nr)})`);
    note(hv.hive, 'the HIVE is labelled in the scene, inside the frame');
    const m = await p.evaluate(() => { const P = window.__ghostshotPage, out = {}, look = () => { P.restart(); P.sc.render(); P.placeTags(); return { crosses: P.sc.crosses(), rings: P.sc.rings(), tag: document.getElementById('tagHive').textContent, memory: !document.getElementById('tagMiss').hidden }; }; P.set({ speed: 30, dir: 'right', at: [31.5, 19.5] }); P.S.only = true; out.off = look(); P.S.only = false; out.on = look(); return out; });
    note(m.off.crosses === 1 && m.off.rings === 0 && m.off.tag === 'HIVE: missed right', `misses: with GhostShot off the missed ball gets a cross in the scene and the label says which way (${JSON.stringify(m.off)})`);
    note(m.on.crosses === 0 && m.on.rings === 1 && /scored/.test(m.on.tag) && m.on.memory, `misses: with it on the scoring ball gets a ring and no cross, and the first shot's mark stays, named as the shot alone (${JSON.stringify(m.on)})`);
    await ctx.close();
  }

  if (process.env.ONLY === 'first') { await browser.close(); srv.close(); console.log(fails ? `\n${fails} FAILED` : '\nonly the first-impression and miss checks ran: passed'); process.exit(fails ? 1 : 0); }
  // ---- keyboard ----
  {
    const { ctx, p } = await open(browser, url, { viewport: { width: 1280, height: 900 } }); await waitGL(p); await p.waitForTimeout(500);
    await p.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
    const order = []; for (let i = 0; i < 34; i++) { await p.keyboard.press('Tab'); order.push(await p.evaluate(() => { const a = document.activeElement; return ((a.closest('#steps') ? 'step ' + a.textContent : a.id) || (a.name ? a.name + '=' + a.value : '') || a.textContent || a.tagName).toString().trim().slice(0, 18); })); }
    const need = ['scene', 'swOn', 'speed', 'dir=right', 'step 1 Alone', 'step 4 Fire', 'play', 'map', 'langI=java', 'copyInit', 'langU=java', 'copyUse', 'copyGradle'];
    note(need.every(n => order.includes(n)) && order.some(o => /Download/.test(o)) && order.some(o => /Guide/.test(o)), `keyboard: Tab reaches the scene, the switch, the speed and direction, the four steps, Pause, the map, both language choices, the Copy buttons, the download and the footer links: ${order.join(' > ')}`);
    await p.evaluate(() => { const P = window.__ghostshotPage; P.S.only = true; P.restart(); document.getElementById('swOn').focus(); }); await p.keyboard.press('Space');
    const sw = await p.evaluate(() => ({ on: window.__ghostshotPage.S.on, mode: window.__ghostshotPage.sc.mode, chk: document.getElementById('swOn').getAttribute('aria-checked') }));
    note(sw.on === true && sw.mode === 1 && sw.chk === 'true', `keyboard: Space on the GhostShot switch turns it on and the scene follows (${JSON.stringify(sw)})`);
    await p.evaluate(() => document.getElementById('speed').focus()); await p.keyboard.press('ArrowLeft'); await p.evaluate(() => document.querySelector('input[name=dir][value=right]').focus()); await p.keyboard.press('ArrowRight');
    const m = await p.evaluate(() => ({ speed: window.__ghostshotPage.S.speed, out: document.getElementById('speedOut').textContent, dir: window.__ghostshotPage.S.dir, lane: window.__ghostshotPage.run.lane.dirName + window.__ghostshotPage.run.speed, row: document.querySelector('#outcomes tr.rowcur').dataset.key }));
    note(m.speed === 20 && m.out === '20 in/s' && m.dir === 'toward' && m.lane === 'toward20' && m.row === '20toward', `keyboard: the arrow keys change the speed and the direction, and the scene, the maps and the table follow (${JSON.stringify(m)})`);
    await p.evaluate(() => { const P = window.__ghostshotPage; P.set({ speed: 30, dir: 'right' }); P.restart(); });
    await p.focus('#steps button:nth-child(2)'); await p.keyboard.press('Enter'); const st = await p.evaluate(() => [window.__ghostshotPage.S.step, document.querySelector('#steps [aria-current]').textContent, document.getElementById('cap').textContent]); note(st[0] === 1 && /2 Ghost/.test(st[1]) && /imagines a ghost bot/.test(st[2]), `keyboard: Enter on a step shows that step (${JSON.stringify(st)})`);
    await p.evaluate(() => document.getElementById('scene').focus()); const a0 = await p.evaluate(() => window.__ghostshotPage.sc.view.az);
    await p.keyboard.press('ArrowRight'); const a1 = await p.evaluate(() => window.__ghostshotPage.sc.view.az); await p.keyboard.press('Home'); const a2 = await p.evaluate(() => window.__ghostshotPage.sc.view.az);
    note(a1 > a0 && a2 === a0, `keyboard: arrow keys turn the view on the focused scene (${a0} -> ${a1}), Home puts it back (${a2})`);
    const pl = await p.evaluate(() => { document.getElementById('play').focus(); return document.getElementById('play').textContent; }); await p.keyboard.press('Enter');
    const pl2 = await p.evaluate(() => ({ t: document.getElementById('play').textContent, playing: window.__ghostshotPage.S.playing }));
    await p.keyboard.press('Enter'); const pl3 = await p.evaluate(() => ({ t: document.getElementById('play').textContent, playing: window.__ghostshotPage.S.playing }));
    note(pl === 'Replay story' && pl2.t === 'Pause story' && pl2.playing && pl3.t === 'Play story' && !pl3.playing, `keyboard: Enter on Play plays the story and Enter again pauses it (${pl}, ${pl2.t}, ${pl3.t})`);
    // copy
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin });
    const clip = async (selector, expected, label) => { await p.evaluate(() => navigator.clipboard.writeText('(empty)')); await p.locator(selector).scrollIntoViewIfNeeded(); await p.locator(selector).click(); await p.waitForTimeout(150); const got = await p.evaluate(() => navigator.clipboard.readText()); note(got === expected, `copy: ${label} puts the exact text on the clipboard${got === expected ? '' : ' got ' + JSON.stringify(got)}`); };
    await clip('#copyUse', javaText, 'Copy on the Java block');
    note(/Copied/.test(await p.textContent('#statUse')), `copy: success is announced in the status region ("${await p.textContent('#statUse')}")`);
    await p.locator('#langUse label:has(input[value=kotlin])').click();
    note(await p.evaluate(() => document.querySelector('pre[data-blk=use][data-lang=java]').hidden && !document.querySelector('pre[data-blk=use][data-lang=kotlin]').hidden), 'copy: choosing Kotlin shows the Kotlin block and hides the Java one');
    await clip('#copyUse', kotlinText, 'Copy on the Kotlin block'); await clip('#copyGradle', FACTS.gradleDep, 'Copy on the Gradle line');
    await clip('#copyRepo', await p.evaluate(() => document.getElementById('copyRepo').parentElement.querySelector('code').textContent), 'Copy on the JitPack line'); await clip('#copyInit', SNIP.init.java.map(r => r[0]).join('\n'), 'Copy on the init block');
    const f = await p.evaluate(() => { document.querySelector('#langUse input[value=java]').focus(); return null; }); await p.keyboard.press('ArrowRight');
    const foc = await p.evaluate(() => { const a = document.activeElement; return { tag: a.tagName, val: a.value }; });
    note(foc.tag === 'INPUT' && foc.val === 'kotlin', `keyboard: after choosing Kotlin with the arrow key, focus stays on the Kotlin choice (${JSON.stringify(foc)})`);
    await ctx.close();
  }
  // ---- clipboard denied ----
  {
    const { ctx, p } = await open(browser, url, { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }); await waitGL(p); await p.waitForTimeout(300);
    await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true }); document.execCommand = () => false; });
    await p.locator('#copyUse').scrollIntoViewIfNeeded(); await p.click('#copyUse'); await p.waitForTimeout(300);
    const d = await p.evaluate(() => { const t = document.getElementById('fbUse'); return { shown: !t.hidden && t.getBoundingClientRect().height > 0, focused: document.activeElement === t, sel: t.value.substring(t.selectionStart, t.selectionEnd), val: t.value, stat: document.getElementById('statUse').textContent }; });
    note(d.shown && d.focused && d.sel === d.val && d.val === javaText && /blocked/i.test(d.stat), `clipboard denied: a visible read-only box holds the whole code, focused and selected, and the status says "${d.stat}"`);
    await ctx.close();
  }

  // ---- JavaScript off ----
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, javaScriptEnabled: false, isMobile: true, hasTouch: true, colorScheme: scheme, deviceScaleFactor: 2 });
    const p = await ctx.newPage(); const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); await p.goto(url); await p.waitForTimeout(400);
    const r = await p.evaluate(() => {
      const vis = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
      const img = document.querySelector('.still img');
      return { dead: ['#scene', '#bar', '#here', '.live', '#copyUse', '#langUse', '#copyGradle'].filter(s => { const e = document.querySelector(s); return e && vis(e); }), still: vis(img) && img.naturalWidth > 100, stillW: img.naturalWidth, maps: document.querySelectorAll('#map svg .cells path').length, big: document.getElementById('gain').textContent, rows: document.querySelectorAll('#outcomes tbody tr').length, score: [...document.querySelectorAll('#staticScore li')].map(e => e.textContent), draw: document.querySelectorAll('#plan svg, #table svg').length, vis: vis(document.getElementById('staticScore')),
        code: document.querySelector('pre[data-blk=use][data-lang=java]').textContent, h1: document.querySelector('h1').textContent, intro: document.querySelector('.sub').textContent, sw: document.documentElement.scrollWidth };
    });
    note(r.dead.length === 0, `JavaScript off (${scheme}): no dead controls are shown (visible JS-only elements: ${JSON.stringify(r.dead)})`);
    note(r.still && r.vis && r.score.length === 4 && /pushes the ball right/.test(r.score[0]) && /It scores/.test(r.score[3]) && r.draw === 2, `JavaScript off (${scheme}): the rendered still is shown (${r.stillW} px wide) with all four captions and both drawings ("${r.score[3]}")`);
    note(r.maps >= 4 && /\d+ of 100 allowed shots score without GhostShot, \d+ with it/.test(r.big) && r.rows === 25, `JavaScript off (${scheme}): the gain map is drawn under its headline ("${r.big}") and the exact-numbers table has all ${r.rows} rows`);
    note(r.code === javaText && /Score on the Move/.test(r.h1) && /Currently in alpha, open source always\./.test(r.intro) && r.sw <= 393, `JavaScript off (${scheme}): headline, the owner's intro with the alpha sentence and the whole Java block are there, no sideways scroll`);
    await p.screenshot({ path: path.join(SHOTS, `nojs-phone-${scheme}.png`), fullPage: false });
    note(errs.length === 0, `JavaScript off (${scheme}): console errors ${errs.length}`);
    await ctx.close();
  }
  // ---- no WebGL ----
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, colorScheme: scheme, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t) { if (/webgl/i.test(t)) return null; return g.apply(this, arguments); }; });
    const p = await ctx.newPage(); const errs = []; p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); }); p.on('pageerror', e => errs.push(e.message)); await p.goto(url); await p.waitForTimeout(800);
    const r = await p.evaluate(() => { const vis = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0'; }; return { nogl: document.documentElement.classList.contains('nogl'), still: vis(document.querySelector('.still img')), canvas: vis(document.getElementById('scene')), bar: vis(document.getElementById('bar')), score: vis(document.getElementById('staticScore')), copy: vis(document.getElementById('copyUse')), sw: document.documentElement.scrollWidth }; });
    note(r.nogl && r.still && !r.canvas && !r.bar && r.score && r.copy && r.sw <= 393 && errs.length === 0, `no WebGL (${scheme}): the rendered still and the four captions replace the scene, no dead controls, copy still works, no sideways scroll, console errors ${errs.length}` + (errs.length ? ' ' + JSON.stringify(errs) : '') + ' ' + JSON.stringify(r));
    await p.screenshot({ path: path.join(SHOTS, `nogl-phone-${scheme}.png`) });
    await ctx.close();
  }
  // ---- reduced motion ----
  for (const [name, w, h, touch] of [['phone', 393, 852, true], ['desktop', 1280, 900, false]]) {
    const { ctx, p } = await open(browser, url, { viewport: { width: w, height: h }, reducedMotion: 'reduce', isMobile: name === 'phone', hasTouch: touch }); await waitGL(p); await p.waitForTimeout(900);
    const a = await p.evaluate(() => ({ state: document.getElementById('stage').dataset.state, btn: document.getElementById('play').textContent, now: window.__ghostshotPage.sc.now, t: window.__ghostshotPage.run.tally.map(x => x.inn), done: window.__ghostshotPage.run.done, playing: window.__ghostshotPage.S.playing }));
    await p.waitForTimeout(1200); const b = await p.evaluate(() => window.__ghostshotPage.sc.now);
    const st = await p.evaluate(() => [document.getElementById('cap').textContent, document.querySelector('#staticScore li:last-child').textContent, document.getElementById('tagHive').textContent]);
    note(a.state === 'still' && a.btn === 'Replay story' && a.done && !a.playing && a.now === b && a.t.join() === '0,1' && st[0] === st[1] && /scored/.test(st[2]), `reduced motion ${name}: a still (the finished story) and a Replay button, nothing moves (scene clock ${a.now.toFixed(2)} = ${b.toFixed(2)}), the caption equals the one without JavaScript ("${st[0]}")`);
    await p.screenshot({ path: path.join(SHOTS, `reduced-${name}.png`) });
    await p.click('#play'); await p.waitForFunction(() => window.__ghostshotPage.sc.now > 0.05, null, { timeout: 15000 }).catch(() => {});
    const c = await p.evaluate(() => ({ state: document.getElementById('stage').dataset.state, btn: document.getElementById('play').textContent, now: window.__ghostshotPage.sc.now }));
    note(c.state === 'running' && c.btn === 'Pause story' && c.now > 0.05, `reduced motion ${name}: Replay tells the story once (scene clock ${c.now.toFixed(2)} s, button "${c.btn}")`);
    await ctx.close();
  }

  // ---- links, files ----
  console.log('--- links');
  const ctxL = await browser.newContext(); const pl = await ctxL.newPage(); await pl.goto(url);
  const links = await pl.evaluate(() => [...document.querySelectorAll('a[href]')].map(a => ({ href: a.getAttribute('href'), abs: a.href })));
  await ctxL.close();
  const ids = new Set((html.match(/\bid="([^"]+)"/g) || []).map(x => x.slice(4, -1)));
  const inPage = links.filter(l => l.href.startsWith('#')), after = links.filter(l => l.abs.startsWith(FACTS.repo) || l.abs.startsWith('https://raw.githubusercontent.com/ftc-ghostshot/')), other = links.filter(l => !l.href.startsWith('#') && !after.includes(l));
  note(inPage.every(l => ids.has(l.href.slice(1))), `${inPage.length} in-page links all point at an element that exists`);
  console.log(`LIVE AFTER RELEASE (${new Set(after.map(l => l.abs)).size} distinct links into ${FACTS.repo}; they cannot resolve until the repo is public):`);
  [...new Set(after.map(l => l.abs))].forEach(l => console.log('   ' + l));
  note(other.length === 0, `no other links (third-party links: ${other.length})`);
  ['favicon.svg', 'og.png', '.nojekyll', 'MAINTAINING.md'].forEach(f => note(fs.existsSync(path.join(__dirname, '..', 'docs', f)), `docs/${f} exists`));
  console.log('og:image points at ' + html.match(/<meta property="og:image" content="([^"]+)"/)[1] + ' (live after release)');
  await browser.close(); srv.close();
  console.log(fails ? `\n${fails} FAILED` : '\npage.cjs: all passed');
  process.exit(fails ? 1 : 0);
})();
