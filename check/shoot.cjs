// Screenshots into shots/v5/look/ (or SHOTS_DIR): the four steps of the story, finished, at three sizes, light and dark; the first screen as a visitor sees it; every drive case;
// close-ups of the hood at two angles, the hopper at 4 and 3 balls, and the HIVE.
//   node check/shoot.cjs [file]     env: SIZES=desktop,phone  SCHEMES=light  SETS=steps,first,cases,closeups
// The story is stepped with the page's own clock, so the frames are the same on every machine. It only ever writes new files into its own folder.
const { start } = require('./server.cjs'), { launch } = require('./browser.cjs'), path = require('path'), fs = require('fs');
const SIZES = [['desktop', 1280, 900, false], ['tablet', 820, 1180, true], ['phone', 393, 852, true]];
const FULL = { speed: 30, dir: 'right' };
const DRIVES = Object.assign({ parked: { speed: 0 }, 'no-room-right-60': { speed: 60, dir: 'right', at: [10.5, 19.5] } }, ...[30, 60].flatMap(speed => ['right', 'left', 'toward', 'away'].map(dir => ({ [`${dir}-${speed}`]: { speed, dir } }))));
const SETTINGS = [['off', false], ['on', true]];
const csv = (v, d) => (v || d).split(',').filter(Boolean);
(async () => {
  const { srv, url } = await start(process.argv[2]); const { browser } = await launch();
  const out = path.join(__dirname, '..', 'shots', process.env.SHOTS_DIR || 'v5/look'); fs.mkdirSync(out, { recursive: true });
  const only = csv(process.env.SIZES, ''), schemes = csv(process.env.SCHEMES, 'light,dark'), sets = csv(process.env.SETS, 'steps,first,closeups');
  const setCase = (p, d, on, t) => p.evaluate(([d, on, t]) => { const P = window.__ghostshotPage; P.set({ speed: d.speed, dir: d.dir || 'right', at: d.at || [31.5, 19.5] }); P.S.only = !on; P.restart(); if (t !== null) { if (t >= 0) { P.go(on ? 3 : 0, false); P.sc.seek(t, false); } else P.go(-1 - t, true); } P.sc.render(); P.placeTags(); }, [d, on, t]);
  for (const [name, w, h, touch] of SIZES) { if (only.length && !only.includes(name)) continue; for (const scheme of schemes) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, isMobile: name === 'phone', hasTouch: touch, deviceScaleFactor: name === 'phone' || process.env.HIDPI ? 2 : 1 });
    const p = await ctx.newPage(); const errs = []; p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PE ' + e.message));
    await p.goto(url); await p.waitForFunction(() => document.documentElement.classList.contains('gl') || document.documentElement.classList.contains('nogl'), null, { timeout: 30000 }); await p.waitForTimeout(1200);
    console.log(name, scheme, 'html class:', await p.evaluate(() => document.documentElement.className), 'console:', JSON.stringify(errs.slice(0, 5)));
    if (sets.includes('first')) { await p.screenshot({ path: `${out}/${name}-${scheme}-first-screen.png` }); await p.screenshot({ path: `${out}/${name}-${scheme}-full.png`, fullPage: true }); }
    await p.evaluate(() => { window.__ghostshotPage.S.playing = false; });
    if (sets.includes('steps')) for (const [i, tag] of ['alone', 'ghost', 'copy', 'fire'].entries()) {
      await setCase(p, FULL, true, -1 - i); await p.waitForTimeout(200);
      await (await p.$('.demo')).screenshot({ path: `${out}/${name}-${scheme}-right-30-step${i + 1}-${tag}.png` });
    }
    if (sets.includes('cases')) for (const [id, d] of Object.entries(DRIVES)) for (const [lab, on] of SETTINGS) {
      await setCase(p, d, on, null); await p.waitForTimeout(150); await (await p.$('#stage')).screenshot({ path: `${out}/${name}-${scheme}-${id}-${lab}.png` });
    }
    if (sets.includes('closeups') && name === 'desktop') {
      const cu = async (file, d, on, t, az, el, dist, ty, at) => { await setCase(p, d, on, t); await p.evaluate(([a, e, d, y, at]) => { const P = window.__ghostshotPage; P.sc.closeUp(a, e, d, y, at); P.sc.render(); }, [az, el, dist, ty, at || null]); await p.waitForTimeout(250); await (await p.$('#scene')).screenshot({ path: `${out}/${file}-${scheme}.png` }); };
      // the hood at the two ends of the made-up table (69 and 79 degrees) from the side, and the hopper before and after the shot from behind, with the turret turned square to the camera
      const bot = async (file, t, az, el, dist, ty, hood) => { await setCase(p, { speed: 0 }, true, t); await p.evaluate(([az, el, dist, ty, hood]) => { const P = window.__ghostshotPage, R = P.sc.robot.userData; P.sc.closeUp(az, el, dist, ty); P.sc.robot.rotation.y = 0; R.turret.rotation.y = 0; R.setSide(1); if (hood) R.setHood(hood * Math.PI / 180); P.sc.render(); }, [az, el, dist, ty, hood]); await p.waitForTimeout(150); await (await p.$('#scene')).screenshot({ path: `${out}/${file}-${scheme}.png` }); };
      for (const deg of [69, 79]) await bot(`hood-${deg}deg`, 0.03, 0, 9, 25, 10.5, deg);
      for (const [n, t] of [[4, 0.0], [3, 0.7]]) await bot(`hopper-${n}`, t, 38, 22, 31, 9.5, 0);
      await bot('feeding', 0.1, 0, 9, 25, 10.5, 0); await bot('robot-rear', 0.0, -40, 24, 32, 9, 0);
      // the HIVE: the front, to put beside the manual's figure, and the raised CELL
      await cu('hive-front', FULL, true, null, 0, 8, 175, 30, [72, 0, -72]);
      await cu('hive-three-quarter', FULL, true, null, 35, 20, 150, 30, [72, 0, -72]);
      await cu('hive-cell', FULL, true, null, 18, 16, 60, 52, [59.25, 0, -56]);
      await p.evaluate(() => window.__ghostshotPage.sc.endCloseUp());
    }
    await ctx.close();
  } }
  await browser.close(); srv.close(); console.log('shots written to ' + out);
})();
