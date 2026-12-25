// How big is the robot in the main view while it shoots, and does everything that matters stay in the picture? Steps passes at several spots, speeds and directions, with GhostShot off
// and on, from the first shot to the last, and projects every vertex of the robot, the corners of the raised CELL's opening and the parked spot through the live camera.
// Exit 1 if the robot fills less than 30% of the picture's width on a desktop, 28% elsewhere (25% from 30 in/s up, where the ghost is far off, except in the opening pass) at any of those moments, if the robot, the opening or the ghost leaves the picture, or if the
// ghost covers more than a fifth of the robot. Also checks the robot's build: inside an 18 in cube, hood concentric with the wheel, a ball pinched between them, exit path clear of the hopper.
//   node check/robotshare.cjs
const { start } = require('./server.cjs'), { launch } = require('./browser.cjs');
const SIZES = [['phone 393x852', 393, 852, true], ['tablet 820x1180', 820, 1180, true], ['desktop 1280x900', 1280, 900, false], ['desktop 1440x900', 1440, 900, false]];
(async () => {
  const { srv, url } = await start(); const { browser } = await launch(); let fail = 0; const note = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
  for (const [name, w, h, touch] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch && w < 500, hasTouch: touch, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); await p.goto(url); await p.waitForFunction(() => document.documentElement.classList.contains('gl'), null, { timeout: 30000 }); await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const P = window.__ghostshotPage, sc = P.sc, cv = document.getElementById('scene'), V = sc.camera.position.constructor; P.S.playing = false;
      const W = [], F = [], out = { robot: 0, opening: 0, ghost: 0 }; let cover = 0, n = 0, low = null, worst = '';
      for (const at of [[31.5, 19.5], [46.5, 19.5], [59, 28], [75, 22], [30, 30]]) for (const [speed, dir] of [[0, 'right'], [20, 'right'], [30, 'right'], [30, 'left'], [30, 'toward'], [30, 'away'], [40, 'right'], [40, 'left'], [40, 'toward'], [40, 'away'], [60, 'right'], [60, 'left'], [60, 'toward'], [60, 'away']]) for (const on of [false, true]) {
        P.set({ speed, dir, at: at.slice() }); P.restart(); P.go(on ? 3 : 0, false);
        const t0 = P.story.t; for (const t of [t0 - 0.004, t0 + 0.1, t0 + 0.3]) {   // at the shot, and while the robot brakes
          sc.seek(t, false); const m = sc.measure(); n++; const main = speed <= 20 || (speed === 30 && dir === 'right' && at[0] === 31.5); (main ? W : F).push(m.robotW); if (main && (!low || m.robotW < low[0])) low = [m.robotW, at.join(), speed + dir, on];
          const [x0, x1, y0, y1] = m.robot; if (x0 < -1.001 || x1 > 1.001 || y0 < -1.001 || y1 > 1.001) out.robot++;
          const c = sc.cells[0]; for (const [u, v] of [[-10, 0], [10, 0], [-10, 7.61], [10, 7.61], [0, 14]]) { const q = new V(c.o[0] + c.u[0] * u + c.v[0] * v, c.o[2] + c.u[2] * u + c.v[2] * v, -(c.o[1] + c.u[1] * u + c.v[1] * v)).project(sc.camera); if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1) { out.opening++; break; } }
          const s = sc.spotInfo(); if (on && s && s.visible) {
            let gx0 = 9, gx1 = -9; for (const dx of [-8, 8]) for (const dz of [-8, 8]) for (const y of [0, 17]) { const q = new V(s.x + dx, y, -s.y + dz).project(sc.camera); if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1) out.ghost += 1 / 8; gx0 = Math.min(gx0, q.x); gx1 = Math.max(gx1, q.x); }
            const rp = sc.pose(), d = (x, y) => sc.camera.position.distanceTo(new V(x, 9, -y)); if (d(s.x, s.y) < d(rp.x, rp.y)) { const cv1 = Math.max(0, Math.min(x1, gx1) - Math.max(x0, gx0)) / (x1 - x0); if (cv1 > cover) { cover = cv1; worst = at.join() + ' ' + speed + dir + ' t=' + t; } }   // only a ghost nearer the camera can hide the robot
          }
        }
      }
      return { canvas: [cv.clientWidth, cv.clientHeight], min: Math.min(...W), mean: W.reduce((a, b) => a + b) / W.length, max: Math.max(...W), fast: [Math.min(...F), Math.max(...F)], out, cover, worst, n, low };
    });
    const need = w >= 1000 ? 0.30 : 0.28;
    note(r.min >= need, `${name}: canvas ${r.canvas.join('x')}, the robot fills ${(100 * r.min).toFixed(1)}% to ${(100 * r.max).toFixed(1)}% of the picture's width while it shoots, mean ${(100 * r.mean).toFixed(1)}% (${r.n} moments: 5 spots, 14 drives, off and on; needs ${(100 * need).toFixed(0)}% up to 20 in/s and in the pass the page opens with; smallest at ${r.low.slice(1).join(' ')})`);
    note(r.fast[0] >= 0.25, `${name}: in the other drives at 30, 40 and 60 in/s, where the ghost stands 22 to 44 in away and has to fit too, the robot fills ${(100 * r.fast[0]).toFixed(1)}% to ${(100 * r.fast[1]).toFixed(1)}% (needs 25%)`);
    note(!r.out.robot && !r.out.opening && !r.out.ghost, `${name}: the whole robot, the whole raised opening and the ghost stay in the picture (moments outside: ${JSON.stringify(r.out)})`);
    note(r.cover <= 0.2, `${name}: a ghost nearer the camera overlaps at most ${(100 * r.cover).toFixed(0)}% of the robot's width (${r.worst || 'never'})`);
    if (w === 1280) {
      const b = await p.evaluate(() => {
        const P = window.__ghostshotPage, sc = P.sc, R = sc.robot.userData, V = sc.camera.position.constructor, D = Math.PI / 180; P.set({ speed: 0 }); P.restart(); P.go(0, false);
        R.turret.rotation.y = 0; R.setSide(1); sc.robot.position.set(0, 0, 0); sc.robot.rotation.y = 0; const lo = new V(99, 99, 99), hi = new V(-99, -99, -99), v = new V();
        const ends = [Core.TABLE.elev[0], Core.TABLE.elev[Core.TABLE.elev.length - 1]]; for (const e of ends) { R.setHood(e); sc.robot.updateMatrixWorld(true); sc.robot.traverse(o => { if (!o.isMesh || o.isInstancedMesh) return; const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); lo.min(v); hi.max(v); } }); }
        const ball = 1.4, out = { size: hi.clone().sub(lo).toArray().map(x => +x.toFixed(2)), gap: R.RI - R.RW, clear: 99, path: 99, launch: [] };
        for (const e of ends) { const lip = R.feedPos(1, e); out.launch.push([+lip[0].toFixed(2), +lip[1].toFixed(2)]); for (let s = 0; s < 14; s += 0.1) { const x = lip[0] + s * Math.cos(e), y = lip[1] + s * Math.sin(e); for (const b of R.SLOTS) out.clear = Math.min(out.clear, Math.hypot(x - b[0], y - b[1]) - 2 * ball); }
          for (let k = 0; k <= 50; k++) { const q = R.feedPos(k / 50, e); out.path = Math.min(out.path, Math.hypot(q[0] - R.FLY.x, q[1] - R.FLY.y)); } }
        return out;
      });
      note(b.size.every(s => s <= 18.05), `the robot fits an 18 in cube: ${b.size.join(' x ')} in, hood at both ends of its range`);
      note(b.gap < 2.8 && b.gap > 2.4 && b.path > 3.1, `the hood is concentric with the wheel, ${b.gap.toFixed(2)} in from it: a 2.8 in ball is pinched all the way round`);
      note(b.clear > 0.2 && b.launch.every(l => Math.abs(l[0]) < 0.6 && Math.abs(l[1] - 12) < 0.3), `the ball leaves at the hood's lip, at ${JSON.stringify(b.launch)} from the turret axis (the simulation launches at 0, 12), and passes the hopper with ${b.clear.toFixed(1)} in to spare`);
    }
    await ctx.close();
  }
  await browser.close(); srv.close(); console.log(fail ? `${fail} FAILED` : 'robotshare.cjs: all passed'); process.exit(fail ? 1 : 0);
})();
