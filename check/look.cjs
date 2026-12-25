// Stills of the "How it works" story, on the page's own clock, at both sizes and themes; and the quick page checks: console errors, outside requests, sideways scroll, clipped or small text,
// cards that collide or leave the picture.     node check/look.cjs     env: LOOK_DIR=v5 (its own variable, so it never writes into an earlier round's folder)  AT=1,3,6,8,10  ONLY=desktop  SCHEMES=light
const { start } = require('./server.cjs'), { launch } = require('./browser.cjs'), path = require('path'), fs = require('fs');
const out = path.join(__dirname, '..', 'shots', process.env.LOOK_DIR || 'v5'); fs.mkdirSync(out, { recursive: true });
const AT = (process.env.AT || '1,3,6,8,10').split(',').map(Number); let bad = 0; const note = (ok, m) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  const { srv, url } = await start(); const { browser } = await launch();
  for (const [name, w, h, touch] of [['desktop', 1280, 900, false], ['phone', 393, 852, true]]) for (const scheme of (process.env.SCHEMES || 'light,dark').split(',')) {
    if (process.env.ONLY && process.env.ONLY !== name) continue;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, hasTouch: touch, isMobile: touch }), p = await ctx.newPage(), errs = [], outside = [], tag = name + ' ' + scheme;
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push(String(e))); p.on('request', r => { if (!r.url().startsWith(new URL(url).origin) && !r.url().startsWith('data:')) outside.push(r.url()); });
    await p.goto(url); await p.waitForFunction(() => document.documentElement.classList.contains('gl') || document.documentElement.classList.contains('nogl'), null, { timeout: 30000 });
    note(await p.evaluate(() => document.documentElement.classList.contains('gl')), tag + ': the 3D scene runs');
    await p.evaluate(() => { const P = window.__ghostshotPage; P.S.playing = false; P.go(0, false); });
    let t = 0; const seen = new Set(); let hits = [];
    const cards = () => p.evaluate(() => { const v = document.getElementById('view').getBoundingClientRect(), L = ['tagHive', 'hold', 'tagMe', 'tagSpot', 'tagMiss', 'tagIf'].map(i => [i, document.getElementById(i)]).filter(e => !e[1].hidden).map(([i, e]) => [i, e.getBoundingClientRect()]), o = [];
      for (const [i, r] of L) if (r.left < v.left - 1 || r.right > v.right + 1 || r.top < v.top - 1 || r.bottom > v.bottom + 1) o.push(i + ' outside');
      L.forEach(([i, a], x) => L.slice(x + 1).forEach(([j, b]) => { if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) o.push(i + ' on ' + j); })); return o; });
    for (const at of AT) {
      while (t < at - 1e-6) { await p.evaluate(n => { const P = window.__ghostshotPage; P.S.playing = true; for (let i = 0; i < n; i++) P.step(0.025); P.tick(0); P.S.playing = false; }, 10); t += 0.25; (await cards()).forEach(c => hits.push(t + 's ' + c)); }
      const st = await p.evaluate(() => { const P = window.__ghostshotPage; P.sc.render(); return [P.S.step + 1, P.S.p.toFixed(2), document.getElementById('cap').textContent]; }); seen.add(st[0]);
      if (name === 'phone') await p.evaluate(() => document.getElementById('h-how').scrollIntoView({ behavior: 'instant' }));
      await p.screenshot({ path: `${out}/${name}-${scheme}-${at}s.png` }); console.log(`  ${tag} ${at}s: step ${st.join(' | ')}`);
    }
    note(hits.length === 0, `${tag}: the cards stay in the picture and clear of each other` + (hits.length ? ': ' + [...new Set(hits)].slice(0, 8).join('; ') : ''));
    const r = await p.evaluate(() => { const small = [], clip = []; document.querySelectorAll('#how svg text').forEach(e => { if (e.closest('#map')) return; const s = e.closest('svg'), k = s.getBoundingClientRect(), b = e.getBoundingClientRect(), z = k.width / s.viewBox.baseVal.width; if (parseFloat(getComputedStyle(e).fontSize) * z < 13.9) small.push(e.textContent); if (b.left < k.left - 1 || b.right > k.right + 1 || b.top < k.top - 1 || b.bottom > k.bottom + 1) clip.push(e.textContent); });
      const T = [...document.querySelectorAll('#plan text, #table text')].map(e => [e.textContent, e.getBoundingClientRect(), e.closest('svg')]), hit = []; T.forEach((a, i) => T.slice(i + 1).forEach(b => { if (a[2] === b[2] && a[1].left < b[1].right - 2 && b[1].left < a[1].right - 2 && a[1].top < b[1].bottom - 5 && b[1].top < a[1].bottom - 5) hit.push(a[0] + '/' + b[0]); }));
      return { sw: document.documentElement.scrollWidth, small, clip, hit }; });
    note(r.sw <= w, `${tag}: no sideways scroll (${r.sw})`); note(!r.small.length && !r.clip.length && !r.hit.length, `${tag}: the drawings' text is 14 px or more, whole, and none on another ${JSON.stringify([r.small, r.clip, r.hit])}`);
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await p.screenshot({ path: `${out}/${name}-${scheme}-full.png`, fullPage: true });
    note(!errs.length && !outside.length, `${tag}: console errors ${errs.length}, outside requests ${outside.length} ${errs.concat(outside).slice(0, 3).join(' | ')}`); await ctx.close();
  }
  await browser.close(); srv.close(); console.log(bad ? bad + ' FAILED' : 'look.cjs: all passed'); process.exit(bad ? 1 : 0);
})();
