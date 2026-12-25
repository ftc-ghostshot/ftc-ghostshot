/* The ghost-bot story: one shot, fired twice. No DOM: check/build.mjs draws the finished drawings into the page with this file, ui.js redraws them as the scene moves.
   Every number comes from one Core.createRun() pass. The ghost stands at s.x, s.y of that pass, parked, and fires the release your bot fires with GhostShot on (same settings, same
   scatter) at the same moment, under the same drag and gravity. Its ball is worked out here, apart from the run, so it can never be counted; neither ball is ever steered. */
const Story = (function () {
  'use strict';
  var DEG = 180 / Math.PI, STEP = 0.004;
  /* a ball from (x, y) with one shot's release: { p: x, y, z every 4 ms, cross, hit, T: when it ends } */
  function trace(Core, x, y, m, g, vx, vy) {
    var N = Core.NOISE, b = Core.newBall(x, y, m.wheel * (1 + N.speed * g[0]), m.elev + N.elev * g[1], m.az + N.az * g[2], vx, vy), p = [b.x, b.y, b.z], r = 0, n = 0, every = Math.round(STEP / Core.PHYS.dt);
    while (!r && b.t < 4) { r = Core.stepBall(b, Core.PHYS.dt); if (++n % every === 0 && !r) p.push(b.x, b.y, b.z); }
    if (r === 1) p.push(b.cross.x, b.cross.y, b.cross.z);
    return { p: p, cross: r === 1 ? b.cross : null, hit: r === 1 && b.cross.hit, T: r === 1 ? b.cross.t : b.t };
  }
  /* the ball t seconds after it left */
  function ballAt(tr, t) { var n = tr.p.length / 3 - 1, i = Math.max(0, Math.min(n, t / STEP)), k = Math.min(n - 1, Math.floor(i)), f = i - k; return [0, 1, 2].map(function (a) { return tr.p[k * 3 + a] + (tr.p[k * 3 + 3 + a] - tr.p[k * 3 + a]) * f; }); }

  function make(Core, o) {
    var lane = Core.laneAt(o.speed, o.dir, o.at[0], o.at[1], 1); lane.cruise = 0;   // brakes once the ball has left, so it does not end up inside the ghost
    var opt = { lane: lane, rule: true, seed: o.seed }, run = Core.createRun(opt); run.finish();
    var s = run.shots[0], L = s.loop, side = function (m) { var c = s.mode[m]; return { aim: c.az * DEG, hood: c.elev * DEG, dist: c.dist, held: s.held[m], why: s.why[m], hit: !s.held[m] && s.land[m].hit, land: s.held[m] ? s.would[m].land : s.land[m], ball: trace(Core, s.origin[0], s.origin[1], c, s.scatter, s.vel[0], s.vel[1]) }; };
    var S = { opt: opt, lane: lane, speed: o.speed, dir: o.dir, t: s.t, me: { x: L.rx, y: L.ry, ox: s.origin[0], oy: s.origin[1] }, off: side(0), on: side(1), ghost: null, gap: NaN, T: Core.FLIGHT };
    if (L.valid) {
      var tr = trace(Core, L.sx, L.sy, s.mode[1], s.scatter, 0, 0);
      S.ghost = { x: L.sx, y: L.sy, shift: Math.hypot(L.sx - L.rx, L.sy - L.ry), ball: tr };
      if (tr.cross && S.on.ball.cross) S.gap = Math.hypot(tr.cross.x - S.on.ball.cross.x, tr.cross.y - S.on.ball.cross.y, tr.cross.z - S.on.ball.cross.z);
    }
    return S;
  }
  /* 'right', 'left', 'long', 'short', 'the rim' or 'over': where a missed ball went, seen from the robot */
  function way(Core, l) {
    if (l.u === null || l.u !== l.u) return 'over the top';
    var P = Core.POLY, bd = 1e9, bu = 0, bv = 0;
    for (var i = 0; i < P.length; i++) { var a = P[i], b = P[(i + 1) % P.length], ex = b[0] - a[0], ey = b[1] - a[1], t = Math.max(0, Math.min(1, ((l.u - a[0]) * ex + (l.v - a[1]) * ey) / (ex * ex + ey * ey))), cu = a[0] + t * ex, cv = a[1] + t * ey, d = Math.hypot(l.u - cu, l.v - cv); if (d < bd) { bd = d; bu = cu; bv = cv; } }
    if (l.clr > 0) return 'on the rim';
    var du = l.u - bu, dv = l.v - bv; return Math.abs(du) > Math.abs(dv) ? (du > 0 ? 'right' : 'left') : (dv > 0 ? 'long' : 'short');
  }
  /* the turret's angle, from the robot's front: the number a turret is set to. The ghost faces the way your bot does, so the same number means the same shot on both */
  var FRONT = { right: 0, left: 180, toward: 90, away: 90 };
  function front(S) { return S.speed ? FRONT[S.dir] : 35; }
  function turn(S, aim) { var d = Math.round(((aim - front(S)) % 360 + 540) % 360 - 180); return d === 0 ? '0\u00b0' : Math.abs(d) + '\u00b0 ' + (d > 0 ? 'left' : 'right') + ' of front'; }
  function inch(v) { return Math.round(v) + ' in'; }
  /* Which way the motion pushes the ball, and where that makes you aim. The ghost stands one push away along the drive, aiming at the HIVE; the same aim from your bot points one push the other way
     from the HIVE. That holds as a vector for every drive and spot, so the words go by the drive: driving at or from the HIVE it is mostly distance, so mostly the hood. check/story.mjs measures it. */
  var PUSH = { right: ['right', 'to the right', 'left of'], left: ['left', 'to the left', 'right of'], toward: ['forward', 'ahead', 'short of'], away: ['back', 'behind', 'past'] };
  /* one caption per step, true for this run whatever happens in it */
  function captions(Core, S) {
    var a = S.off, b = S.on, G = S.ghost, w = PUSH[S.dir], one, two, three, four;
    if (!S.speed) return ['Parked, your own aim and hood score. No motion, no drift.', 'No motion, so the ghost would stand right on your bot.', 'Nothing to copy: your settings are already right.', 'Same settings, same shot.'];
    one = a.held ? 'Without GhostShot: this spot is outside your shot table, so your bot holds fire.' : a.hit ? 'Without GhostShot: this one goes in anyway.' : 'Without GhostShot: you aim at the HIVE (the goal), but your motion pushes the ball ' + w[0] + '.';
    if (!G) return [one, 'No clear motion to work with, so there is no ghost bot here.', 'No ghost bot, nothing to copy.', 'Your bot holds fire: moving, but no lead.'];
    two = 'GhostShot imagines a ghost bot parked ' + inch(G.shift) + ' ' + w[1] + ', as far as motion pushes the ball.';
    if (b.why === 'table') return [one, two, 'That spot is outside your shot table, so there are no settings to copy.', 'Your bot holds fire.'];
    three = 'Your shot table sets the ghost\u2019s shot. Copying it aims your bot ' + inch(G.shift) + ' ' + w[2] + ' the HIVE.';
    four = b.hit ? 'Motion pushes your ball ' + inch(G.shift) + ' ' + w[0] + '. It scores' + (S.gap === S.gap ? ', ' + S.gap.toFixed(1) + ' in from the ghost\u2019s' : '') + '.' : 'Both fire, but this one misses ' + way(Core, b.land) + '.';
    return [one, two, three, four];
  }

  /* ---------- the drawings ----------
     k says how far the story is: { ghost: 0..1 the ghost has slid to its spot, row: 0..1 its look-up is drawn, copy: 0..1 your bot has its settings, t: seconds since the shot (-1: not fired), shot: 0 off, 1 on } */
  function n1(v) { return (Math.round(v * 10) / 10).toString(); }
  function deg(v) { return Math.round(v) + '\u00b0'; }
  function mix(a, b, f) { return a + (b - a) * f; }
  function txt(x, y, s, cls, anchor) { return '<text x="' + n1(x) + '" y="' + n1(y) + '"' + (cls ? ' class="' + cls + '"' : '') + (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + s + '</text>'; }
  function line(x1, y1, x2, y2, cls) { return '<path class="' + cls + '" d="M' + n1(x1) + ' ' + n1(y1) + 'L' + n1(x2) + ' ' + n1(y2) + '"/>'; }
  function head(x, y, a, cls, s) { s = s || 7; var p = function (d) { return n1(x - s * Math.cos(a + d)) + ' ' + n1(y - s * Math.sin(a + d)); }; return '<path class="' + cls + '" d="M' + n1(x) + ' ' + n1(y) + 'L' + p(0.38) + 'L' + p(-0.38) + 'Z"/>'; }

  /* about how wide a word is at 14 px bold, a little on the safe side */
  function wide(s) { for (var w = 2, i = 0; i < s.length; i++) w += /[ilft.,' \u00b0]/.test(s[i]) ? 5.6 : /[mwMW]/.test(s[i]) ? 13 : /[A-Z]/.test(s[i]) ? 10.4 : 8.7; return w; }
  var RINGS = []; (function () { for (var y = -240; y <= 240; y += 6) for (var x = -300; x <= 300; x += 6) RINGS.push([x, y, Math.hypot(x, y * 1.2) / 10]); RINGS.sort(function (a, b) { return a[2] - b[2]; }); })();
  /* the speed GhostShot worked out from the robot's own (noisy) positions, times the flight time; with as many digits as it takes for the sum to be right as printed */
  function sum(shift, T) { for (var a = 1; a < 4; a++) for (var b = 2; b < 5; b++) { var v = (shift / T).toFixed(a), t = T.toFixed(b); if ((v * t).toFixed(1) === shift.toFixed(1)) return v + ' in/s measured \u00d7 ' + t + ' s = ' + shift.toFixed(1) + ' in'; } return ''; }

  /* the field map: a plan view to scale, W x H pixels, HIVE at the top. It frames your bot, the ghost and the HIVE; the scale bar says how big it is */
  function plan(Core, S, k, W, H) {
    var G = S.ghost, goal = Core.GOAL, hv = Core.HIVE, me = S.me, gx = G ? G.x : me.x, gy = G ? G.y : me.y, R = 9;
    var tip1 = [me.x + S.on.dist * Math.cos(S.on.aim / DEG), me.y + S.on.dist * Math.sin(S.on.aim / DEG)], x0 = Math.min(me.x, gx, goal.x, tip1[0] + 13) - 15, x1 = Math.max(me.x, gx, goal.x + 14, tip1[0] - 13) + 15, y0 = Math.min(me.y - R, gy - R, tip1[1] - 1), y1 = 74, narrow = W < 440, foot = narrow ? 66 : 46;
    var z = Math.min(W / (x1 - x0), (H - 8 - foot) / (y1 - y0)), ox = W / 2 - z * (x0 + x1) / 2, X = function (x) { return ox + z * x; }, Y = function (y) { return 8 + z * (y1 - y); };
    var o = '', i, az0 = S.off.aim / DEG, az1 = S.on.aim / DEG;
    // tiles are 24 in; the walls
    for (i = 0; i <= 144; i += 24) o += line(X(i), Y(Math.min(144, y1 + 20)), X(i), Y(0), i % 144 ? 'grid' : 'wall') + (i < y1 ? line(X(0), Y(i), X(144), Y(i), i ? 'grid' : 'wall') : '');
    // the HIVE: its frame, the raised CELL seen from above, the aim point
    o += '<rect class="hiveb" x="' + n1(X(72 - hv.frameW / 2)) + '" y="' + n1(Y(72 + hv.frameD / 2)) + '" width="' + n1(z * hv.frameW) + '" height="' + n1(z * hv.frameD) + '"/>';
    o += '<rect class="cell" x="' + n1(X(goal.x - hv.openW / 2)) + '" y="' + n1(Y(goal.y + 9)) + '" width="' + n1(z * hv.openW) + '" height="' + n1(z * 9) + '"/>';
    var mark = function (x, y, cls) { return line(x - 5, y, x + 5, y, cls) + line(x, y - 5, x, y + 5, cls); }; o += mark(X(goal.x), Y(goal.y), 'ink');
    function path(tr, upto, cls) { var d = '', n = tr.p.length / 3, m = Math.min(n - 1, Math.max(0, Math.floor(upto / STEP))); for (var j = 0; j <= m; j += 6) d += (j ? 'L' : 'M') + n1(X(tr.p[j * 3])) + ' ' + n1(Y(tr.p[j * 3 + 1])); d += 'L' + n1(X(tr.p[m * 3])) + ' ' + n1(Y(tr.p[m * 3 + 1])); return '<path class="' + cls + '" d="' + d + '"/>'; }
    function bot(x, y, cls) { return '<rect class="' + cls + '" x="' + n1(X(x) - z * R) + '" y="' + n1(Y(y) - z * R) + '" width="' + n1(z * 2 * R) + '" height="' + n1(z * 2 * R) + '" rx="3"/>'; }
    // the miss, kept as a memory once the second shot is on
    var shotOff = k.shot ? 9 : k.t; if (shotOff >= 0 && !S.off.held && S.speed) { o += path(S.off.ball, shotOff, 'missp'); if (shotOff >= S.off.ball.T && S.off.ball.cross && !S.off.hit) { var c = S.off.ball.cross, u = X(c.x), v = Y(c.y); o += line(u - 5, v - 5, u + 5, v + 5, 'missx') + line(u - 5, v + 5, u + 5, v - 5, 'missx'); } }
    // the ghost: v x T, its footprint, its line to the HIVE
    if (G && k.ghost > 0) {
      var qx = mix(me.x, G.x, k.ghost), qy = mix(me.y, G.y, k.ghost), a = Math.atan2(Y(G.y) - Y(me.y), X(G.x) - X(me.x)); o += bot(qx, qy, 'gbot');
      o += line(X(me.x), Y(me.y), X(qx) - 5 * Math.cos(a), Y(qy) - 5 * Math.sin(a), 'vec') + head(X(qx), Y(qy), a, 'vech', 9);
      if (k.row > 0) { o += line(X(G.x), Y(G.y), mix(X(G.x), X(goal.x), k.row), mix(Y(G.y), Y(goal.y), k.row), 'gaim'); }
    }
    // your bot and its line: to the HIVE with its own aim, parallel to the ghost's once it has copied it
    o += bot(me.x, me.y, 'mbot'); var am = mix(az0, az1, k.copy), len = mix(S.off.dist, S.on.dist, k.copy), ex = me.x + len * Math.cos(am), ey = me.y + len * Math.sin(am);
    if (S.speed) o += line(X(me.x), Y(me.y), X(goal.x), Y(goal.y), 'mdist'); o += line(X(me.x), Y(me.y), X(ex), Y(ey), 'maim');
    if (S.speed) { var fr = front(S) / DEG, dl = Core.angDiff(am, fr), q0 = z * R + 9, ax = X(me.x), ay = Y(me.y), sw = dl > 0 ? 0 : 1; o += line(ax, ay, ax + (q0 + 6) * Math.cos(fr), ay - (q0 + 6) * Math.sin(fr), 'ink') + '<path class="ink" d="M' + n1(ax + q0 * Math.cos(fr)) + ' ' + n1(ay - q0 * Math.sin(fr)) + 'A' + n1(q0) + ' ' + n1(q0) + ' 0 0 ' + sw + ' ' + n1(ax + q0 * Math.cos(am)) + ' ' + n1(ay - q0 * Math.sin(am)) + '"/>'; }
    o += '<circle class="dot" cx="' + n1(X(me.x)) + '" cy="' + n1(Y(me.y)) + '" r="3"/>';
    // the balls, as they are now
    if (k.shot && k.t >= 0 && !S.on.held) { if (G) o += path(G.ball, k.t, 'gball'); o += path(S.on.ball, k.t, 'mball'); var end = S.on.ball.cross; if (k.t >= S.on.ball.T && end) o += '<circle class="' + (S.on.hit ? 'in' : 'missx') + '" cx="' + n1(X(end.x)) + '" cy="' + n1(Y(end.y)) + '" r="7"/>'; }
    if (k.t >= 0) { var now = k.shot ? S.on : S.off; if (!now.held && k.t < now.ball.T) { var q = ballAt(now.ball, k.t); o += '<circle class="ball" cx="' + n1(X(q[0])) + '" cy="' + n1(Y(q[1])) + '" r="4.5"/>'; } }
    // the words: each takes the first place, of a few beside what it names, that is clear of the other words and of every line of the finished drawing. So they do not move while the story plays
    var segs = [], seg = function (a, b, c, d) { segs.push([X(a), Y(b), X(c), Y(d)]); }, sq = function (x, y) { seg(x - R, y - R, x + R, y - R); seg(x + R, y - R, x + R, y + R); seg(x + R, y + R, x - R, y + R); seg(x - R, y + R, x - R, y - R); };
    seg(0, 0, 0, 144); seg(144, 0, 144, 144); seg(0, 0, 144, 0);   // the walls
    sq(me.x, me.y); seg(me.x, me.y, goal.x, goal.y); [az0, az1].forEach(function (q) { seg(me.x, me.y, me.x + S.on.dist * Math.cos(q), me.y + S.on.dist * Math.sin(q)); }); if (G) { sq(G.x, G.y); seg(G.x, G.y, goal.x, goal.y); seg(me.x, me.y, G.x, G.y); }
    var chord = function (tr) { var p = tr.p, n = p.length / 3, m = Math.min(n - 1, Math.floor(tr.T / STEP)), q = 0; for (var j = 1; j <= 6; j++) { var e = Math.round(m * j / 6); seg(p[q * 3], p[q * 3 + 1], p[e * 3], p[e * 3 + 1]); q = e; } };   // the balls' own paths
    if (!S.off.held && S.speed) chord(S.off.ball); if (!S.on.held) { chord(S.on.ball); if (G) chord(G.ball); }
    if (S.speed) seg(me.x, me.y, me.x + (R + 6) * Math.cos(front(S) / DEG), me.y + (R + 6) * Math.sin(front(S) / DEG)); seg(goal.x - 10, goal.y, goal.x + 10, goal.y); seg(goal.x - 10, goal.y + 9, goal.x + 10, goal.y + 9); seg(goal.x - 10, goal.y, goal.x - 10, goal.y + 9); seg(goal.x + 10, goal.y, goal.x + 10, goal.y + 9);
    function hits(s, b) { var t0 = 0, t1 = 1, dx = s[2] - s[0], dy = s[3] - s[1], p = [-dx, dx, -dy, dy], q = [s[0] - b[0], b[2] - s[0], s[1] - b[1], b[3] - s[1]]; for (var i = 0; i < 4; i++) { if (Math.abs(p[i]) < 1e-9) { if (q[i] < 0) return false; } else { var r = q[i] / p[i]; if (p[i] < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); } } return t0 <= t1; }
    var key = W + 'x' + H, kept = S.places && S.places.key === key ? S.places : null, asked = [];   // worked out once per story and size: this runs at every redraw
    function label(s, cls, show, cands, also) { asked.push({ s: s, cls: cls, show: show, c: cands, w: Math.max(wide(s), also ? wide(also) : 0) }); }   // also: another text that will stand here later in the story
    function place(L, taken) {   // the first of its usual places that is clear, else the nearest clear one, else the least bad
      var best = null, bs = 1e9, tryAt = function (c, p) {
        var x = c[2] === 'end' ? c[0] - L.w : c[2] === 'middle' ? c[0] - L.w / 2 : c[0], b = [x - 4, c[1] - 13, x + L.w + 4, c[1] + 5]; if (b[0] < 2 || b[2] > W - 2 || b[1] < 1 || b[3] > H - foot + 24) return false;
        for (var t = 0; t < taken.length; t++) if (b[0] < taken[t][2] && taken[t][0] < b[2] && b[1] < taken[t][3] && taken[t][1] < b[3]) return false;
        for (var g = 0; g < segs.length; g++) if (hits(segs[g], b)) { p += 100; if (p >= bs) return false; } if (p < bs) { bs = p; best = [[x, c[1]], b]; } return p < 100; };
      if (!L.c.some(function (c, i) { return tryAt(c, i * 0.06); })) RINGS.some(function (q) { return tryAt([L.c[0][0] + q[0], L.c[0][1] + q[1], L.c[0][2]], 1 + q[2]); });
      if (best) taken.push(best[1]); return [best && best[0], bs >= 100 ? 1 : 0];
    }
    function settleLabels() {
      if (!kept) { var order = asked.map(function (_, i) { return i; }), top = null, tries = 0;   // when one finds no clear place it goes first the next time
        for (; tries < 8; tries++) { var taken = [], at = [], bad = -1, n = 0; order.forEach(function (i) { var r = place(asked[i], taken); at[i] = r[0]; if (r[1]) { n++; if (bad < 0) bad = i; } }); if (!top || n < top.n) top = { n: n, at: at }; if (!n) break; order.splice(order.indexOf(bad), 1); order.unshift(bad); }
        kept = S.places = { key: key, at: top.at }; }
      asked.forEach(function (L, i) { var c = kept.at[i]; if (L.show && c) o += txt(c[0], c[1], L.s, L.cls); });
    }
    function round(x, y, d) { return [[x, y + d + 13, 'middle'], [x, y - d - 5, 'middle'], [x - d - 6, y + 5, 'end'], [x + d + 6, y + 5], [x - d, y + d + 13, 'end'], [x + d, y + d + 13]]; }
    function along(x, y) { var L = []; [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].forEach(function (f) { var px = mix(X(x), X(goal.x), f), py = mix(Y(y), Y(goal.y), f) + 5; [9, 16, 26].forEach(function (g) { L.push([px - g, py, 'end'], [px + g, py]); }); }); return L; }
    var bh = z * R; label('Your bot', 'mt', true, round(X(me.x), Y(me.y), bh)); if (G) label('Ghost bot', 'gt', k.ghost > 0.6, round(X(G.x), Y(G.y), bh));
    label('HIVE', 'lab', true, [[X(goal.x) + z * 10 + 7, Y(goal.y) - 4], [X(goal.x) - z * 10 - 7, Y(goal.y) - 4, 'end'], [X(goal.x) + z * 10 + 7, Y(goal.y + 9) + 12]]);
    if (!S.off.held && !S.off.hit && S.off.ball.cross && S.speed) { var mx = X(S.off.ball.cross.x), my = Y(S.off.ball.cross.y); if (mx > 8 && mx < W - 8) label('alone: missed', 'xt', k.shot || k.t >= S.off.ball.T, [[mx + 11, my + 5], [mx - 11, my + 5, 'end'], [mx, my + 24, 'middle'], [mx, my - 12, 'middle']]); }
    label(n1(S.off.dist) + ' in', 'mt', true, along(me.x, me.y)); if (G) label(n1(S.on.dist) + ' in', 'gt', k.row > 0.9, along(G.x, G.y));
    if (S.speed) { var aq = z * R + 14, mxx = X(me.x), myy = Y(me.y); label(turn(S, k.copy > 0.98 ? S.on.aim : S.off.aim), 'mt', true, [[mxx - 8, myy - aq, 'end'], [mxx + 8, myy - aq], [mxx - aq, myy - 6, 'end'], [mxx + aq, myy - 6], [mxx - 8, myy - aq - 18, 'end'], [mxx + 8, myy - aq - 18], [mxx - aq, myy + 18, 'end'], [mxx + aq, myy + 18], [mxx, myy + bh + 32, 'middle'], [mxx - aq, myy - 30, 'end'], [mxx + aq, myy - 30], [mxx, myy + bh + 50, 'middle']], [S.off, S.on].map(function (q) { return turn(S, q.aim); }).sort(function (a, b) { return wide(b) - wide(a); })[0]); }
    settleLabels();
    o += '<rect class="paper" x="0" y="' + (H - foot + 24) + '" width="' + W + '" height="' + (foot - 24) + '"/>';   // the strip under the map, for the scale and the sum
    if (G && k.ghost > 0.9 && S.speed) o += txt(narrow ? 10 : W - 10, H - 5, sum(G.shift, S.T), 'gt', narrow ? 'start' : 'end');
    var sy = narrow ? H - 28 : H - 10; o += line(10, sy, 10 + 12 * z, sy, 'ink') + line(10, sy - 4, 10, sy + 4, 'ink') + line(10 + 12 * z, sy - 4, 10 + 12 * z, sy + 4, 'ink') + txt(16 + 12 * z, sy + 5, '12 in', 'sm');
    return svg(W, H, 'Field map, seen from above, to scale. Your bot is ' + n1(S.off.dist) + ' inches from the HIVE.' + (G ? ' The ghost bot stands ' + inch(G.shift).replace(' in', ' inches') + ' ahead, ' + n1(S.on.dist) + ' inches from the HIVE.' : ''), o);
  }
  function svg(W, H, label, body) { return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + label + '">' + body + '</svg>'; }

  /* the shot table: your own five rows, drawn to scale down the page, so a distance between two rows points between them; and the hood angle each gives, drawn as an angle */
  function table(Core, S, k, W) {
    var T = Core.TABLE, n = T.d.length, top = 28, gap = 20, c1 = W < 380 ? 122 : 134, c2 = W < 380 ? 186 : 210, H = top + gap * n + 4, o = '', Y = function (d) { return top + gap / 2 + gap * (Math.max(T.d[0] - 1.6, Math.min(T.d[n - 1] + 1.6, d)) - T.d[0]) / (T.d[1] - T.d[0]); };
    // each robot's distance points at its place in the table; the hood it gives is on the right. Labels closer than a line apart are pushed apart
    var ym = Y(S.off.dist), yg = Y(S.on.dist), pm = Math.max(0, 34 - ym), pg = 0; if (S.ghost) { var up = yg < ym || yg === ym && S.on.dist < S.off.dist, hi = up ? yg : ym, lo = up ? ym : yg, need = Math.max(0, 18 - (lo - hi)), a = hi - need / 2, b = a + Math.max(18, lo - hi), over = Math.max(0, b - (H - 9)) - Math.max(0, 34 - a); a -= over; b -= over; pm = (up ? b : a) - ym; pg = (up ? a : b) - yg; }
    function row(s, cls, a, dy) { var y = Y(s.dist), out = !Core.inTable(s.dist); return '<g opacity="' + n1(a) + '">' + (out ? '' : line(c1 + 5, y, c2 - 46, y, cls + 'r')) + line(54, y, 66, y, cls + 'r') + head(72, y, 0, cls + 'h', 9) + txt(49, y + 5 + dy, Math.round(s.dist) + ' in', cls + 't', 'end') + txt(c2 + 16, y + 5 + dy, (out ? 'not in table' : deg(s.hood) + (cls === 'm' ? ', yours alone' : ', ghost')), cls + 't') + '</g>'; }
    o += row(S.off, 'm', 1, pm); if (S.ghost && k.row > 0) o += row(S.on, 'g', k.row, pg);
    o += txt(c1, 18, 'Distance', 'sm', 'end') + txt(c2 - 34, 18, 'Hood angle', 'sm') + line(64, top, c2 + 8, top, 'ink');
    for (var i = 0; i < n; i++) o += txt(c1, top + gap / 2 + 5 + gap * i, T.d[i] + ' in', 'cellt', 'end') + txt(c2, top + gap / 2 + 5 + gap * i, (T.elev[i] * DEG).toFixed(1) + '\u00b0', 'cellt', 'end') + line(64, top + gap * (i + 1), c2 + 8, top + gap * (i + 1), 'grid');
    // the hood, as an angle from level: same scale for both, so the difference is the real one
    var bx = c2 + 176, by = H - 12, r = Math.min(W - bx - 46, H - 40), e0 = S.off.hood / DEG, e1 = S.on.hood / DEG;
    if (r > 60) {
      o += line(bx, by, bx + Math.min(r * 0.62, W - bx - 8), by, 'ink');
      var ray = function (e, cls, len) { return line(bx, by, bx + len * Math.cos(e), by - len * Math.sin(e), cls); }, arc = function (e, q, cls) { return '<path class="' + cls + '" d="M' + n1(bx + q) + ' ' + n1(by) + 'A' + n1(q) + ' ' + n1(q) + ' 0 0 0 ' + n1(bx + q * Math.cos(e)) + ' ' + n1(by - q * Math.sin(e)) + '"/>'; };
      var tip = function (e, cls, left) { var s = Math.abs(e0 - e1) < 0.2 && left ? -1 : 1; return txt(bx + r * Math.cos(e) + 5 * s, by - r * Math.sin(e) + 4, deg(e * DEG), cls, s < 0 ? 'end' : 'start'); };
      var mine = Core.inTable(S.off.dist); if (mine) o += ray(e0, 'maim', r) + arc(e0, r * 0.34, 'maim'); if (S.ghost && k.row > 0.5 && S.on.why !== 'table') o += ray(e1, 'gaim', r) + arc(e1, r * 0.5, 'gaim') + tip(e1, 'gt', e1 > e0);
      if (mine) o += tip(e0, 'mt', S.ghost && S.on.why !== 'table' && e0 > e1);
    }
    return svg(W, H, 'Your shot table. Your distance, ' + n1(S.off.dist) + ' inches, gives hood ' + deg(S.off.hood) + '.' + (S.ghost && S.on.why !== 'table' ? ' The ghost\u2019s, ' + n1(S.on.dist) + ' inches, gives ' + deg(S.on.hood) + '.' : ''), o);
  }
  var DONE = { ghost: 1, row: 1, copy: 1, t: 9, shot: 1 };
  return { make: make, trace: trace, ballAt: ballAt, captions: captions, way: way, turn: turn, front: front, plan: plan, table: table, deg: deg, DONE: DONE };
})();
