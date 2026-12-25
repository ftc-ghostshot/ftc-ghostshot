// The words on the two drawings, measured in the browser: none on another, none cut by the frame, none missing, none crossed by a line of the shot. At EVERY open square of the gain map, every
// speed and direction, at the laptop, desktop and phone sizes, at three moments: your bot alone, the ghost before the copy, the end.
//   node check/labels.cjs      env: STEP=6 (every 6th square, for a quick look; the full run takes minutes)  SIZE=phone  PAGE=file
const { start } = require('./server.cjs'), { launch } = require('./browser.cjs');
const STEP = +process.env.STEP || 1, PARTS = STEP > 1 ? 1 : 4;
(async () => { const { srv, url } = await start(), { browser } = await launch(); let bad = 0, n = 0, missing = 0; const jobs = [], seen = new Set();
  for (const [name, w, h] of [['laptop', 1224, 735], ['desktop', 1280, 900], ['phone', 393, 852]]) if (!process.env.SIZE || process.env.SIZE === name) for (let part = 0; part < PARTS; part++) jobs.push([name, w, h, part]);
  const run = async ([name, w, h, part]) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }), p = await ctx.newPage(); await p.goto(url); await p.waitForFunction(() => document.documentElement.classList.contains('gl')); await p.waitForTimeout(500);
    for (const speed of [0, 10, 20, 30, 40, 50, 60]) for (const dir of speed ? ['right', 'left', 'toward', 'away'] : ['right']) {
      const r = await p.evaluate(([speed, dir, part, PARTS, STEP]) => {
        const H = JSON.parse(document.getElementById('heat').textContent), F = JSON.parse(document.getElementById('facts').textContent), out = { n: 0, spots: [], bad: [] }, real = ['plan', 'table'].map(id => document.getElementById(id));
        const size = window.__lab || (window.__lab = real.map(e => { const v = e.querySelector('svg').viewBox.baseVal; return [v.width, v.height]; })); let q = -1;
        for (let j = 0; j < H.ny; j++) for (let i = 0; i < H.nx; i++) { const [x, y] = HeatMap.center(H, i, j); if (!Core.openSpot(x, y)) continue; q++; if (q % STEP || (q / STEP | 0) % PARTS !== part) continue; out.spots.push(x + ',' + y);
          const S = Story.make(Core, { speed, dir, at: [x, y], seed: F.scene.seed });
          for (const [when, K] of [['alone', { ghost: 0, row: 0, copy: 0, t: 9, shot: 0 }], ['ghost', { ghost: 1, row: 1, copy: 0, t: -1, shot: 1 }], ['end', Story.DONE]]) { out.n++; const o = [];
            real[0].innerHTML = Story.plan(Core, S, K, ...size[0]); real[1].innerHTML = Story.table(Core, S, K, size[1][0]);
            const words = real[0].textContent, want = ['Your bot', 'HIVE', '12 in', (Math.round(S.off.dist * 10) / 10) + ' in'].concat(S.speed ? [Story.turn(S, when === 'end' ? S.on.aim : S.off.aim)] : [], S.ghost && when !== 'alone' ? ['Ghost bot', (Math.round(S.on.dist * 10) / 10) + ' in'] : []); for (const s of want) if (!words.includes(s)) o.push('missing: ' + s);
            for (const e of real) { const svg = e.firstChild, s = svg.getBoundingClientRect(), z = s.width / svg.viewBox.baseVal.width, T = [...svg.querySelectorAll('text')].map(t => { const r = t.getBoundingClientRect(); return { s: t.textContent, l: r.left + 1, r: r.right - 1, t: r.top + 4, b: r.bottom - 4 }; });
              T.forEach((a, i) => { if (a.l < s.left - 1 || a.r > s.right + 1 || a.t < s.top - 1 || a.b > s.bottom + 1) o.push('cut: ' + a.s); T.slice(i + 1).forEach(b => { if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) o.push(a.s + ' on ' + b.s); }); });
              const paper = svg.querySelector('.paper'), strip = paper ? paper.getBoundingClientRect().top : 1e9;   // an opaque strip under the map: what runs behind it is not seen
              for (const g of svg.querySelectorAll('.wall,.maim,.gaim,.mdist,.vec,.missp,.mball,.gball,.mr,.gr')) { const d = g.getAttribute('d'); if (/A/.test(d)) continue; const P = d.match(/-?[\d.]+ -?[\d.]+/g).map(v => v.split(' ').map(Number)); let hit = null;
                for (let a = 1; a < P.length && !hit; a++) { const [x0, y0] = P[a - 1], [x1, y1] = P[a], m = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5) || 1; for (let c = 0; c <= m && !hit; c++) { const u = s.left + z * (x0 + (x1 - x0) * c / m), v = s.top + z * (y0 + (y1 - y0) * c / m); hit = v < strip && T.find(t => u > t.l && u < t.r && v > t.t && v < t.b); } }
                if (hit) o.push('line .' + g.getAttribute('class') + ' through ' + hit.s); } }
            if (o.length) out.bad.push(`${x},${y} ${when}: ${[...new Set(o)].join('; ')}`); } }
        return out; }, [speed, dir, part, PARTS, STEP]);
      n += r.n; bad += r.bad.length; r.spots.forEach(s => seen.add(s)); r.bad.slice(0, 3).forEach(b => console.log(`FAIL ${name} ${speed} ${dir} ${b}`)); if (r.bad.length > 3) console.log(`     and ${r.bad.length - 3} more like it`); }
    await ctx.close(); };
  await Promise.all(Array.from({ length: Math.min(6, require('os').cpus().length) }, async () => { while (jobs.length) await run(jobs.shift()); }));
  console.log(`${bad ? 'FAIL' : 'PASS'} ${n - bad} of ${n} drawings (${seen.size} spots${STEP > 1 ? ', every ' + STEP + 'th square only' : ', every open square'}, 25 drives, 3 moments) have every word there, whole, and clear of the other words and of the shot's lines`); await browser.close(); srv.close(); process.exit(bad ? 1 : 0); })();
