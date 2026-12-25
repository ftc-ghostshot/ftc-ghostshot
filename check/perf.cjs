// Frame cost of the 3D scene: draw calls, triangles, pixel ratio, and per-frame time, phone size and desktop.
// Headless Chromium has no GPU: WebGL runs in software (SwiftShader), so the render time and the frame rate printed here are far slower than a phone's GPU.
// What carries over to a phone: draw calls, triangles, canvas pixels, and the JavaScript time of the simulation step (advance).   node check/perf.cjs
const { start } = require('./server.cjs'), { launch } = require('./browser.cjs');
(async () => {
  const { srv, url } = await start(); const { browser } = await launch();
  for (const [name, w, h, mobile] of [['phone 393x852 (pointer: coarse, DPR 3 device)', 393, 852, true], ['desktop 1280x900', 1280, 900, false]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 3 : 1 });
    const p = await ctx.newPage(); await p.goto(url); await p.waitForFunction(() => document.documentElement.classList.contains('gl'), null, { timeout: 30000 }); await p.waitForTimeout(1500);
    const r = await p.evaluate(async () => {
      const P = window.__ghostshotPage, sc = P.sc; P.S.playing = false; P.go(3, false); P.S.playing = true; for (let i = 0; i < 24; i++) P.step(0.05); P.S.playing = false; sc.render();   // both robots, both balls in the air, the first miss's trail
      const info = sc.info(), tri = info.triangles, calls = info.calls;
      const t = f => { const a = performance.now(); f(); return performance.now() - a; };
      let adv = 0; for (let i = 0; i < 300; i++) adv += t(() => sc.advance(1 / 60)); adv /= 300;
      P.go(3, true); let ren = 0; for (let i = 0; i < 20; i++) ren += t(() => sc.render()); ren /= 20;
      // live frame rate over 4 s with the real loop
      P.go(0, false); document.getElementById('play').click(); let n = 0; const t0 = performance.now(); await new Promise(res => { const f = () => { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      const fps = n / ((performance.now() - t0) / 1000);
      const c = document.getElementById('scene');
      return { calls, tri, info, adv, ren, fps, css: [c.clientWidth, c.clientHeight], dpr: devicePixelRatio, coarse: matchMedia('(pointer:coarse)').matches };
    });
    console.log(`${name}: ${r.calls} draw calls, ${r.tri} triangles per frame (shadow pass included in the count), ${r.info.geometries} geometries, ${r.info.textures} textures`);
    console.log(`   canvas ${r.css[0]}x${r.css[1]} css px at pixel ratio ${r.info.pixelRatio} (device ${r.dpr}, cap ${r.coarse ? 1.5 : 2}) = ${r.info.width}x${r.info.height} px; shadow map ${r.info.shadowMap}`);
    console.log(`   simulation step ${r.adv.toFixed(3)} ms/frame (JavaScript, carries over to a phone); render call ${r.ren.toFixed(1)} ms/frame and ${r.fps.toFixed(1)} fps in SOFTWARE WebGL (not a phone GPU)`);
    await ctx.close();
  }
  await browser.close(); srv.close();
})();
