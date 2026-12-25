// Counts the words a visitor can read on the whole page, in each state: scene running (JavaScript on), JavaScript off, no WebGL,
// reduced motion. Code blocks, table numbers, the numbers printed on the map and the measurements on the two drawings (numbers, in, s, in/s) are left out; everything else counts, including the live score and the skip link.
// Prints the count per state and the largest. Exit 1 above the limit (default 170).   node check/words.cjs [limit]
const { launch } = require('./browser.cjs'), { start } = require('./server.cjs');
const limit = +process.argv[2] || 170;
const STATES = [['scene running, JavaScript on', {}], ['JavaScript off', { javaScriptEnabled: false }], ['no WebGL', { nogl: true }], ['reduced motion', { reducedMotion: 'reduce' }]];
(async () => {
  const { srv, url } = await start(); const { browser } = await launch(); let max = 0, text = '';
  for (const [name, o] of STATES) {
    const nogl = o.nogl; delete o.nogl;
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 } }, o));
    if (nogl) await ctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t) { if (/webgl/i.test(t)) return null; return g.apply(this, arguments); }; });
    const p = await ctx.newPage(); await p.goto(url); await p.waitForTimeout(1200);
    const r = await p.evaluate(() => {
      const words = []; const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (tw.nextNode()) {
        const n = tw.currentNode, e = n.parentElement; if (!n.nodeValue.trim() || !e || e.closest('script,style,noscript,pre,textarea,.line code')) continue;
        const cs = getComputedStyle(e), r = e.getBoundingClientRect(); if (cs.visibility === 'hidden' || cs.display === 'none' || e.closest('[hidden]') || e.closest('#map .nums') || (e.closest('details:not([open])') && !e.closest('summary')) || r.width <= 2 || r.height <= 2 || cs.opacity === '0') continue;
        const inTable = !!e.closest('td, th');
        const drawn = !!e.closest('#plan, #table'); for (const w of n.nodeValue.split(/\s+/).filter(Boolean)) { if (drawn && /^([\d.]+\u00b0?|in|s|in\/s|\u00d7|=)$/.test(w)) continue; if (inTable && /^\d+%?$/.test(w)) continue; words.push(w); }
      }
      return words;
    });
    console.log(`${name}: ${r.length} words`); if (r.length >= max) { max = r.length; text = r.join(' '); } await ctx.close();
  }
  await browser.close(); srv.close();
  console.log(`most: ${max} (limit ${limit}) ${max <= limit ? 'PASS' : 'FAIL'}`); console.log('words in the largest state:\n' + text);
  process.exit(max <= limit ? 0 : 1);
})();
