// Renders the page's own 3D scene into the still pictures the page falls back to (no JavaScript, no WebGL, and the first paint),
// and into docs/og.png (1280x640). Run after any change to docs-src/scene/ or core.js, then `node check/build.mjs`.
//   node check/stills.cjs         write docs-src/still-light.webp, docs-src/still-dark.webp and docs/og.png
// Needs: docs/index.html built (node check/build.mjs), PLAYWRIGHT_CORE, CHROMIUM_PATH (see check/browser.cjs), python3 with Pillow (WebP encoder).
const { launch } = require('./browser.cjs'), { start } = require('./server.cjs'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), tmp = process.env.TMPDIR || '/tmp';
const toWebp = (png, out, q) => execFileSync('python3', ['-I', '-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],"WEBP",quality=int(sys.argv[3]),method=6)', png, out, String(q)]);

// the scene fills the window. Every still, and the share card, shows how the ghost-bot story ends: your bot, the ghost, both balls at the HIVE, and the first shot's miss as a faint trail
async function poster(browser, url, scheme, w, h, file) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(url); await p.waitForTimeout(400);
  await p.addStyleTag({ content: 'html,body{margin:0;overflow:hidden;background:transparent}body *{visibility:hidden!important}.stage,.stage .view,.stage canvas{visibility:visible!important}.stage{position:fixed!important;inset:0;margin:0;border:0!important;border-radius:0!important;box-shadow:none!important}.view{position:fixed!important;inset:0;height:100vh!important;aspect-ratio:auto!important}' });
  await p.evaluate(() => { const P = window.__ghostshotPage; P.S.playing = false; P.go(3, true); });
  await p.waitForTimeout(200);
  await p.evaluate(() => { const P = window.__ghostshotPage; P.sc.resize(); P.sc.render(); });
  await p.waitForTimeout(300);
  await p.screenshot({ path: file });
  await ctx.close();
}
(async () => {
  const { srv, url } = await start(); const { browser } = await launch();
  for (const scheme of ['light', 'dark']) {
    const png = path.join(tmp, `still-${scheme}.png`);
    await poster(browser, url, scheme, 960, 880, png);
    toWebp(png, path.join(root, 'docs-src', `still-${scheme}.webp`), 76);
    console.log('wrote docs-src/still-' + scheme + '.webp', fs.statSync(path.join(root, 'docs-src', `still-${scheme}.webp`)).size, 'bytes');
  }
  // share card: the scene full width, the title on a fade at the left
  const scenePng = path.join(tmp, 'og-scene.png'); await poster(browser, url, 'light', 720, 640, scenePng);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 }); const p = await ctx.newPage();
  const img = 'data:image/png;base64,' + fs.readFileSync(scenePng).toString('base64');
  await p.setContent(`<!doctype html><body style="margin:0;width:1280px;height:640px;background:#d3dae0;font-family:system-ui,'Segoe UI',Roboto,Arial,sans-serif;color:#14181c;position:relative;overflow:hidden">
    <img src="${img}" style="position:absolute;right:0;top:0;width:720px;height:640px">
    <div style="position:absolute;left:559px;top:0;width:170px;height:640px;background:linear-gradient(90deg,#d3dae0,rgba(211,218,224,0))"></div>
    <div style="position:absolute;left:64px;top:56px;font-weight:800;font-size:38px;letter-spacing:-.01em">FTC GhostShot</div>
    <div style="position:absolute;left:64px;top:170px;font-weight:800;font-size:96px;line-height:.98;letter-spacing:-.035em">Score<br>on the<br>Move.</div>
    <div style="position:absolute;left:64px;top:520px;width:440px;font-size:30px;line-height:1.3;color:#2c3540">Experimental. Simulation only,<br>not yet run on a robot.</div></body>`);
  await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(root, 'docs', 'og.png') }); console.log('wrote docs/og.png', fs.statSync(path.join(root, 'docs', 'og.png')).size, 'bytes');
  await browser.close(); srv.close();
})();
