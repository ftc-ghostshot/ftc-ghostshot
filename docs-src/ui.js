(function () {
  'use strict';
  var FACTS = JSON.parse(document.getElementById('facts').textContent);
  var HEAT = JSON.parse(document.getElementById('heat').textContent);
  var SNIP = JSON.parse(document.getElementById('snippets').textContent);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var html = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var dm = window.matchMedia('(prefers-color-scheme: dark)');

  /* ---------- segmented controls: the checked radio gets .sel (the tick is drawn in CSS) ---------- */
  function syncSel(group) { group.querySelectorAll('label').forEach(function (l) { l.classList.toggle('sel', l.querySelector('input').checked); }); }
  ['#dirSeg', '#langInit', '#langUse'].forEach(function (id) { syncSel($(id)); });

  /* ---------- copy: the clipboard, then execCommand, then the text selected in a box ---------- */
  function copyFlow(text, stat, fb) {
    fb.hidden = true;
    function ok() { stat.classList.remove('bad'); stat.textContent = 'Copied.'; }
    function blocked() { fb.hidden = false; fb.value = text; fb.focus(); fb.select(); stat.classList.add('bad'); stat.textContent = 'Copy blocked. Selected: press Ctrl+C.'; }
    function legacy() {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-999px;top:0';
      document.body.appendChild(ta); ta.select(); var good = false; try { good = document.execCommand('copy'); } catch (e) { good = false; }
      document.body.removeChild(ta); if (good) ok(); else blocked();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { try { navigator.clipboard.writeText(text).then(ok, legacy); } catch (e) { legacy(); } } else legacy();
  }
  var lang = { init: 'java', use: 'java' };
  var text = function (blk) { return SNIP[blk][lang[blk]].map(function (r) { return r[0]; }).join('\n'); };
  $('#copyUse').addEventListener('click', function () { copyFlow(text('use'), $('#statUse'), $('#fbUse')); });
  $('#copyInit').addEventListener('click', function () { copyFlow(text('init'), $('#statInit'), $('#fbInit')); });
  $('#copyRepo').addEventListener('click', function () { copyFlow(FACTS.gradleRepo, $('#statGradle'), $('#fbGradle')); });
  $('#copyGradle').addEventListener('click', function () { copyFlow(FACTS.gradleDep, $('#statGradle'), $('#fbGradle')); });
  [['#langInit', 'init', '#statInit', '#fbInit'], ['#langUse', 'use', '#statUse', '#fbUse']].forEach(function (g) {
    $(g[0]).addEventListener('change', function (e) {
      lang[g[1]] = e.target.value; syncSel($(g[0]));
      $$('pre[data-blk=' + g[1] + ']').forEach(function (p) { p.hidden = p.dataset.lang !== lang[g[1]]; });
      $(g[2]).textContent = ''; $(g[3]).hidden = true;
    });
  });

  /* ---------- the 3D scene and the ghost-bot story ---------- */
  var stage = $('#stage'), canvas = $('#scene'), view = $('#view');
  function hasGL() {
    try { var c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) return false; var x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return true; } catch (e) { return false; }
  }
  var sc = null, run = null, T = null, CAP = [], raf = 0, last = 0, visible = true, frames = 0, acc = 0, cap = 0, drawT = 1;
  var TS = 0.5;                        // flight is shown at half speed
  /* step: 0 your bot alone, 1 the ghost, 2 the copy, 3 both fire. p: seconds into the step. only: the visitor switched GhostShot off, so only step 0 plays */
  var S = { on: false, only: false, speed: FACTS.scene.speed, dir: FACTS.scene.dir, at: FACTS.scene.at.slice(), playing: !reduce, step: 0, p: 0, low: false };
  var K = { ghost: 0, row: 0, copy: 0, t: -1, shot: 0 };
  var modeOf = function () { return S.on ? 1 : 0; };

  /* the drawings work without WebGL too: they are redrawn at the size they are shown, so their text is never scaled down */
  function drawings() {
    var a = $('#plan'), b = $('#table'), w = a.clientWidth, wide = innerWidth >= 980, h = Math.round(wide ? Math.max(180, Math.min(w * 0.8, stage.clientHeight - 241)) : Math.max(270, Math.min(330, w * 0.8)));   // wide: as tall as leaves both cards level with the scene
    if (!w) return; a.innerHTML = Story.plan(Core, T, K, w, h); b.innerHTML = Story.table(Core, T, K, b.clientWidth);
  }
  function makeStory() { view.classList.remove('tight'); T = Story.make(Core, { speed: S.speed, dir: S.dir, at: S.at, seed: FACTS.scene.seed }); CAP = Story.captions(Core, T); }
  makeStory();
  if (typeof GhostShotScene === 'undefined' || !hasGL()) { html.classList.add('nogl'); K = Story.DONE; drawings(); return; }
  try {
    canvas.hidden = false;
    sc = GhostShotScene.create(canvas, { core: Core, ballAt: Story.ballAt, dark: dm.matches, reduced: reduce, wake: wake });
  } catch (e) { canvas.hidden = true; sc = null; html.classList.add('nogl'); K = Story.DONE; drawings(); return; }
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); html.classList.remove('gl'); html.classList.add('nogl'); canvas.hidden = true; });
  cap = sc.info().pixelRatio;

  /* ---------- the gain map ---------- */
  function mapKey() { return HeatMap.key(S.speed, S.dir); }
  function drawMap() {
    var k = mapKey(), h = HeatMap.headline(HEAT, k);
    $('#map').innerHTML = HeatMap.svg(HEAT, k, S.at, Core.GOAL.x, T.lane.exact ? null : T.lane.at); mapSwitch(); here();
    $$('#outcomes tbody tr').forEach(function (r) { r.classList.toggle('rowcur', r.dataset.key === k); });
  }
  /* the number for the setting now chosen is the bold one */
  function headline(h) { var p = h[1].split(', '), b = function (s, on) { var e = document.createElement(on ? 'b' : 'span'); e.textContent = s; return e; }; $('#gain').textContent = ''; $('#gain').append(h[0]); if (p.length < 2) $('#gain').append(b(h[1], true)); else $('#gain').append(b(p[0], !S.on), ', ', b(p[1], S.on)); $('#gain').append(h[2]); }
  function mapSwitch() { headline(HeatMap.headline(HEAT, mapKey())); $$('#outcomes [data-m]').forEach(function (e) { e.classList.toggle('colcur', +e.dataset.m === modeOf()); }); }
  /* Off, On and the gain at one spot: the one pointed at, else the picked one. The picked spot stays picked even when the scene's drive does not fit there; the text then says so. */
  function here(x, y) {
    var on = x !== undefined, a = on ? [x, y] : S.at, ix = HeatMap.indexOf(HEAT, a[0], a[1]), q = HeatMap.spot(HEAT, mapKey(), ix[0], ix[1]), pt = $('#map .pt');
    if (on && !q.open) { here(); return; }
    pt.setAttribute('visibility', on ? 'visible' : 'hidden'); if (on) { pt.setAttribute('x', HEAT.x0 + ix[0] * HEAT.step - 1.5); pt.setAttribute('y', HeatMap.H - HEAT.y0 - ix[1] * HEAT.step - 1.5); }
    $('#here').textContent = (on ? 'That spot: ' : 'This spot: ') + HeatMap.tell(q) + (on || T.lane.exact ? '' : ' No room to drive here: the preview runs at the dashed square.');
  }
  /* pick a spot: always the middle of the map square that was tapped, never a nearby one. Where a robot cannot be, nothing happens. */
  function moveTo(x, y) { var i = HeatMap.indexOf(HEAT, x, y), c = HeatMap.center(HEAT, i[0], i[1]); if (!HeatMap.spot(HEAT, mapKey(), i[0], i[1]).open || (c[0] === S.at[0] && c[1] === S.at[1])) return; S.at = c; restart(); announce($('#here').textContent); }

  /* ---------- the four steps ---------- */
  var ease = function (f) { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };
  /* flight in page seconds: from the start of the picture to the ball's end, and a moment to look */
  function lengths() { return [(T.t + T.off.ball.T) / TS + 0.6, 1.9, 2.9, T.on.ball.T / TS + 3.2]; }
  /* seconds since the shot; once the run says the ball is down, its whole flight */
  function flown() { var m = modeOf(), s = run.shots[0]; return !s ? -1 : s.land[m] || run.done ? 9 : run.t - T.t; }
  function progress() {
    var p = S.p; K = { ghost: 0, row: 0, copy: 0, t: -1, shot: S.step ? 1 : 0 };
    if (S.step === 0) K.t = flown();
    if (S.step > 0) K.ghost = S.step > 1 ? 1 : ease(p / 0.9);
    if (S.step > 1) { K.row = S.step > 2 ? 1 : ease(p / 0.7); K.copy = !T.ghost || T.on.why === 'table' ? 0 : S.step > 2 ? 1 : ease((p - 1.1) / 0.9); }
    if (S.step > 2) K.t = Math.max(0, flown());
    sc.setK(K);
  }
  function setSwitch(on) { var was = S.on; S.on = !!on; if (was !== S.on) mapSwitch(); $('#swOn').setAttribute('aria-checked', S.on ? 'true' : 'false'); }
  /* go to a step. still: its finished picture, at once (reduced motion, and the step buttons while paused) */
  function go(step, still) {
    var fresh = step === 0 || step === 3 && still || !run || !S.on || S.step > step; S.step = step; S.p = still ? 99 : 0; setSwitch(step > 0); sc.setPersist(!!still); sc.setMode(modeOf(), true);
    if (fresh || step === 1) {
      run = Core.createRun(T.opt); sc.setStory(T, { ghost: 0, row: 0, copy: 0, t: -1, shot: step ? 1 : 0 }); sc.setRun(run, step > 0 && !still);
      if (step > 0) sc.seek(T.t - 0.004, !still);                                     // time stands at the shot
    }
    progress(); if (still && (step === 0 || step === 3)) { sc.fastForward(); progress(); }
    sc.hold(0.016); words(); drawings(); placeTags(); stage.dataset.step = step + 1; stage.dataset.state = still ? 'still' : 'running';
    if (still) announce(CAP[step]);
  }
  function words() {
    $('#cap').textContent = CAP[S.step];
    $$('#steps button').forEach(function (b, i) { if (i === S.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); b.style.setProperty('--p', i < S.step && !S.only ? 1 : i === S.step ? Math.min(1, S.p / lengths()[i]).toFixed(3) : 0); });
    var copied = K.copy > 0.98, now = function (id, a, b) { var e = $(id); e.innerHTML = copied && a !== b ? '<s>' + a + '</s> <b>' + b + '</b>' : '<b>' + a + '</b>'; };
    var A = Story.turn(T, T.off.aim), B = Story.turn(T, T.on.aim); now('#meAim', copied && A !== B && A.replace(/^\S+/, '') === B.replace(/^\S+/, '') ? A.split(' ')[0] : A, B); now('#meHood', Story.deg(T.off.hood), Story.deg(T.on.hood));
    var got = K.row > 0.9, out = T.on.why === 'table'; $('#ghAim').textContent = got ? Story.turn(T, T.on.aim) : '\u2026'; $('#ghHood').textContent = got ? (out ? 'not in table' : Story.deg(T.on.hood)) : '\u2026'; $('#ghSet').hidden = K.row === 0;
    var cur = S.on ? T.on : T.off, landed = K.t >= cur.ball.T && !cur.held;
    $('#tagHive').textContent = landed ? (cur.hit ? 'HIVE: scored \u2713' : 'HIVE: missed ' + Story.way(Core, cur.land)) : 'HIVE'; $('#tagHive').dataset.r = landed ? (cur.hit ? 'in' : 'out') : '';
    var why = cur.held && (S.step === 0 || S.step === 3 || S.step === 2 && K.row > 0.9) ? cur.why : ''; $('#hold').hidden = !why; if (why) $('#hold').textContent = why === 'table' ? 'Holding fire: spot outside your table' : 'Holding fire: moving, but no lead';
  }
  /* the cards on the robots and the HIVE's name, kept inside the frame and clear of each other */
  function placeTags() {
    if (view.clientWidth === 0) return; var a = sc.anchors(), W = view.clientWidth, H = view.clientHeight, h = $('#tagHive'), g = $('#tagSpot'), m = $('#tagMe'), f = $('#tagIf'), x = $('#tagMiss'), fly = $('#tagFly');
    function put(e, x, y) { var w = e.offsetWidth, k = e.offsetHeight; x = Math.max(8, Math.min(W - w - 8, x)); y = Math.max(8, Math.min(H - k - 8, y)); e.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; return [x, y, w, k]; }
    h.hidden = m.hidden = false; g.hidden = !a.spot || K.ghost < 0.5; f.hidden = !a.held;
    var hd = $('#hold'), low = hd.hidden ? 8 : hd.offsetTop + hd.offsetHeight + 4, ph = put(h, a.hive[0] - h.offsetWidth / 2, Math.max(a.hive[1] + 5, low));
    // under the wheels, side by side: the one further left stays left. When both do not fit on one line, each takes half the width and wraps, until the settings change
    if (!g.hidden && !view.classList.contains('tight') && m.offsetWidth + g.offsetWidth + 24 > W) view.classList.add('tight');
    var mw = m.offsetWidth, gw = g.offsetWidth, mx = a.me[0] - mw / 2, gx = a.spot ? a.spotFloor[0] - gw / 2 : 0;
    if (!g.hidden) { var left = a.me[0] < a.spotFloor[0], l = left ? mx : gx, lw = left ? mw : gw, r = left ? gx : mx, rw = left ? gw : mw, over = l + lw + 8 - r; if (over > 0) { l -= over / 2; r += over / 2; } if (l < 8) { r += Math.max(0, 8 - l - Math.max(0, r - l - lw - 8)); l = 8; } if (r + rw > W - 8) { r = W - 8 - rw; l = Math.min(l, r - 8 - lw); } if (left) { mx = l; gx = r; } else { gx = l; mx = r; } }
    var y = H - 8 - Math.max(m.offsetHeight, g.hidden ? 0 : g.offsetHeight), pm = put(m, mx, H), pg = g.hidden ? null : put(g, gx, H);
    var pf = null; if (a.held) [[a.held[0] - f.offsetWidth - 8, Math.max(a.held[1], low)], [a.held[0] + 10, Math.max(a.held[1], low)], [a.held[0] - f.offsetWidth - 8, ph[1] + ph[3] + 6], [a.held[0] + 10, ph[1] + ph[3] + 6]].some(function (c) { pf = put(f, c[0], c[1]); return pf[0] >= ph[0] + ph[2] + 2 || ph[0] >= pf[0] + pf[2] + 2 || pf[1] >= ph[1] + ph[3] + 2 || ph[1] >= pf[1] + pf[3] + 2; });
    // the first shot's mark, named while the second is told: above it, beside it or below it, wherever there is room
    x.hidden = !a.miss; if (a.miss) { var xw = x.offsetWidth, xh = x.offsetHeight, u = a.miss[0], v = a.miss[1], busyAt = [ph, pm].concat(pf ? [pf] : []).concat(hd.hidden ? [] : [[hd.offsetLeft, hd.offsetTop, hd.offsetWidth, hd.offsetHeight]], pg ? [pg] : []);
      var ok = [[u - xw / 2, v - xh - 12], [u + 14, v - xh / 2], [u - xw - 14, v - xh / 2], [u - xw / 2, v + 14], [u - xw / 2, ph[1] + ph[3] + 6]].some(function (c) { var b = put(x, c[0], c[1]); return busyAt.every(function (o) { return b[0] >= o[0] + o[2] + 2 || o[0] >= b[0] + b[2] + 2 || b[1] >= o[1] + o[3] + 2 || o[1] >= b[1] + b[3] + 2; }); }); if (!ok) x.hidden = true; }
    // the ghost's settings on their way to your bot
    var moving = pg && S.step === 2 && K.copy > 0.02 && K.copy < 0.98; fly.hidden = !moving;
    if (moving) put(fly, pg[0] + (pm[0] - pg[0]) * K.copy, y - fly.offsetHeight - 4);
  }
  function announce(msg) { var a = $('#announce'); a.textContent = ''; setTimeout(function () { a.textContent = msg; }, 50); }
  function setPlayLabel() {
    var b = $('#play'); b.innerHTML = (S.playing ? 'Pause' : S.step === 3 || S.only ? 'Replay' : 'Play') + '<span class="w"> story</span>'; b.classList.toggle('is-play', !S.playing);
    b.setAttribute('aria-label', b.textContent);
  }

  function step(dt) {   // one tick of the page's clock (the frame loop calls it; checks call it with a fixed dt); returns true while something is still moving
    if (S.playing) {
      S.p += dt; if (S.step === 0 || S.step === 3) sc.advance(dt * TS);
      if (S.p >= lengths()[S.step]) { if (S.only || S.step === 3) { settle(); return false; } go(S.step + 1, false); }
      progress(); if (S.step === 1 || S.step === 2) sc.hold(dt);
      // keep the frame rate honest: step the pixel ratio down on a slow device
      frames++; acc += dt; if (frames === 90) { if (acc / frames > 0.032) { if (cap > 1) { cap = Math.max(1, cap - 0.25); sc.setPixelRatioCap(cap); } else if (!S.low) { S.low = true; sc.setLowQuality(true); } } frames = 0; acc = 0; }
      drawT += dt; if (drawT > 0.033) { drawT = 0; words(); drawings(); }
    }
    return sc.busy(dt) || S.playing;
  }
  /* the story starts when the whole scene can be seen, clear of a floating bar (in a window too small for that: as much of it as fits) */
  function sceneSeen() { var r = view.getBoundingClientRect(), b = $('#bar').getBoundingClientRect(), top = wideQ.matches ? Math.max(0, b.bottom < r.top + 60 ? b.bottom : 0) : 0, end = wideQ.matches ? innerHeight : Math.min(innerHeight, b.top), room = Math.min(r.height, end - top); return Math.min(end, r.bottom) - Math.max(top, r.top) >= room - 6; }
  var began = false;
  function frame(ts) {
    raf = 0; if (!visible || S.playing && !began && !(began = sceneSeen())) { return; }
    var dt = Math.min(0.05, Math.max(0, (ts - last) / 1000)); last = ts;
    var busy = step(dt); sc.render(); placeTags();
    if (busy) raf = requestAnimationFrame(frame);
  }
  function wake() { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  /* the answer for the settings as they are, at once, in every area: the last step finished (or, with GhostShot off, your bot's shot alone). The story is told once, and again when asked for */
  function settle() { S.playing = false; setPlayLabel(); go(S.only ? 0 : 3, true); sc.render(); placeTags(); }
  function restart() { makeStory(); settle(); drawMap(); wake(); }
  $('#play').addEventListener('click', function () { began = true; S.playing = !S.playing; if (S.playing && S.p >= 99) go(S.step === 3 || S.only ? 0 : S.step + 1, false); setPlayLabel(); if (S.playing && !visible) stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); wake(); });
  $('#swOn').addEventListener('click', function () { S.only = S.on; settle(); wake(); });
  /* the steps and Play drive the scene and both drawings: on a wide screen they are in the bar with everything else; on a phone the bar has no room for a third row, so they stand under the scene */
  var wideQ = window.matchMedia('(min-width:980px)'); function home() { (wideQ.matches ? $('#bar') : $('#storyHome')).appendChild($('#story')); } home(); wideQ.addEventListener('change', home);
  $$('#steps button').forEach(function (b, i) { b.addEventListener('click', function () { S.playing = false; S.only = false; setPlayLabel(); go(i, true); sc.render(); placeTags(); wake(); }); });
  function syncDrive() { $('#speedOut').textContent = S.speed ? S.speed + ' in/s' : 'Parked'; $('#speed').value = S.speed; $('#speed').setAttribute('aria-valuetext', S.speed ? S.speed + ' inches per second' : 'Parked'); $('#dirSet').disabled = !S.speed; $$('#dirSeg input').forEach(function (i) { i.checked = i.value === S.dir; }); syncSel($('#dirSeg')); }
  $('#speed').addEventListener('input', function (e) { if (+e.target.value === S.speed) return; S.speed = +e.target.value; syncDrive(); restart(); });
  $('#dirSeg').addEventListener('change', function (e) { S.dir = e.target.value; syncDrive(); restart(); });
  var map = $('#map'); map.tabIndex = 0; map.setAttribute('role', 'application'); map.setAttribute('aria-label', 'Field map. Arrow keys pick a spot; Off, On and the gain there are read out.');
  function field(e) { var r = map.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * HeatMap.W, HeatMap.H - (e.clientY - r.top) / r.height * HeatMap.H]; }
  map.addEventListener('click', function (e) { var p = field(e); moveTo(p[0], p[1]); });
  map.addEventListener('pointermove', function (e) { if (e.pointerType === 'touch') return; var p = field(e); here(p[0], p[1]); });
  map.addEventListener('pointerleave', function () { here(); });
  map.addEventListener('keydown', function (e) { var d = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, 3], ArrowDown: [0, -3] }[e.key]; if (!d) return; e.preventDefault(); moveTo(S.at[0] + d[0], S.at[1] + d[1]); });
  dm.addEventListener('change', function () { sc.setTheme(dm.matches ? 'dark' : 'light'); wake(); });
  var seen = false; window.addEventListener('scroll', function () { if (!began && S.playing) wake(); }, { passive: true });   // scrolled away in the middle of the story: the drawings below show the finished answer, not a frozen half
  new ResizeObserver(function () { sc.resize(); drawings(); wake(); }).observe(view);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { var r = e[e.length - 1].intersectionRatio; visible = r > 0.02; if (r < 0.12 && S.playing && seen && began) settle(); if (r > 0.3) seen = true; if (visible) wake(); }, { threshold: [0, 0.03, 0.12, 0.3] }).observe(view);
  document.addEventListener('visibilitychange', function () { visible = !document.hidden; if (visible) wake(); });

  /* on a phone the bar floats over the page: whatever gets the focus is moved clear of it */
  $('.demo').addEventListener('focusin', function (e) { var b = $('#bar'); if (wideQ.matches || b.contains(e.target)) return; var clear = function () { if (document.activeElement !== e.target) return; var r = e.target.getBoundingClientRect(), q = b.getBoundingClientRect(); if (r.bottom > q.top - 6 && r.top < q.bottom && r.height < q.top) window.scrollBy({ top: r.bottom - q.top + 10, behavior: 'instant' }); }; requestAnimationFrame(clear); setTimeout(clear, 350); });   // twice: the browser's own smooth scroll may still be under way

  /* for the checks: the page's own clock, and the story it is telling */
  window.__ghostshotPage = { S: S, sc: sc, go: go, step: step, restart: restart, moveTo: moveTo, lengths: lengths, placeTags: placeTags, get run() { return run; }, get story() { return T; }, get K() { return K; },
    set: function (o) { for (var k in o) S[k] = o[k]; syncDrive(); }, tick: function (dt) { var b = step(dt); words(); drawings(); sc.render(); placeTags(); return b; } };

  syncDrive(); sc.resize(); go(reduce ? 3 : 0, reduce); drawMap(); sc.render(); placeTags(); setPlayLabel(); html.classList.add('gl');
  if (S.playing) wake();
})();
