/* Draws the gain map: at each spot, how many more shots go in per 100 chances with GhostShot on than with it off, both under the firing rule. A chance the rule skips is no make
   and no miss. No DOM: returns SVG text, so check/build.mjs draws the first map into the page (it shows with JavaScript off) and ui.js redraws it. The numbers are the library's own:
   docs-src/heat.json is the output of bench/heat.sh --json (see check/bench.mjs). A spot has 50 chances, so its counts times 2 are exact shots per 100 and On minus Off is
   always the gain shown. Field inches; the HIVE is at the top. */
const HeatMap = (function () {
  'use strict';
  var W = 144, H = 62;
  var WAY = { right: [1, 0], left: [-1, 0], toward: [0, 1], away: [0, -1] }, SAY = { right: 'right', left: 'left', toward: 'toward the HIVE', away: 'away from the HIVE' };
  function key(speed, dir) { return speed > 0 ? speed + dir : '0'; }
  function split(k) { var q = /^(\d+)(\w*)$/.exec(k); return { speed: +q[1], dir: q[2] }; }
  function n(v) { return String(Math.round(v * 100) / 100); }
  function sign(g) { return g > 0 ? '+' + g : g < 0 ? '\u2212' + -g : '0'; }
  /* one spot, per 100 chances: off, on (shots that go in), offFired, onFired (shots the rule lets through), gain (on - off), can (On fires at least half its chances), kind (the look) */
  function spot(D, k, i, j) {
    if (i < 0 || j < 0 || i >= D.nx || j >= D.ny) return { open: false };
    var q = j * D.nx + i, M = D.map[k]; if (M.off.f.charAt(q) === '.') return { open: false };
    var per = 100 / D.shots, v = function (s) { return D.digits.indexOf(s.charAt(q)) * per; }, r = { open: true, off: v(M.off.m), on: v(M.on.m), offFired: v(M.off.f), onFired: v(M.on.f) };
    r.gain = r.on - r.off; r.can = r.onFired >= 50; r.kind = kind(r); return r;
  }
  /* l2 l1: fewer go in; g1..g4: more; no change is ho (On holds fire), sc (it scores either way) or mi (it misses either way). Any loss gets a loss colour, however small. */
  function kind(r) { var g = r.gain; return g <= -25 ? 'l2' : g < 0 ? 'l1' : g > 0 ? 'g' + Math.min(4, 1 + Math.floor(g / 25)) : !r.can ? 'ho' : r.on >= 50 ? 'sc' : 'mi'; }
  function indexOf(D, x, y) { return [Math.round((x - D.x0) / D.step), Math.round((y - D.y0) / D.step)]; }
  function center(D, i, j) { return [D.x0 + i * D.step, D.y0 + j * D.step]; }
  /* over the whole map. score: of 100 shots the rule lets through, how many go in (null when it lets none through); from: share of the spots where at least half the chances are fired;
     made: shots that go in per 100 chances. Each is [off, on]. worst: the biggest loss at one spot. */
  function total(D, k) {
    var M = D.map[k], T = [M.off, M.on], all = M.spots * D.shots, w = 0;
    for (var j = 0; j < D.ny; j++) for (var i = 0; i < D.nx; i++) { var q = spot(D, k, i, j); if (q.open && q.gain < w) w = q.gain; }
    return { score: T.map(function (t) { return t.fired ? Math.round(100 * t.made / t.fired) : null; }), from: T.map(function (t) { return Math.round(100 * t['in'] / M.spots); }), made: T.map(function (t) { return Math.round(100 * t.made / all); }), worst: w };
  }
  /* the words over the map, worked out from the data: [lead, the main fact, the rest] */
  function headline(D, k) {
    var c = split(k), A = total(D, k), s = A.score;
    if (!c.speed) return ['Parked: ', 'GhostShot makes no real difference.', ' No drift to correct: ' + s[0] + ' of 100 allowed shots score without it, ' + s[1] + ' with it.'];
    return [c.speed + ' in/s, ' + SAY[c.dir] + ': ', (s[0] === null ? 'none' : s[0]) + ' of 100 allowed shots score without GhostShot, ' + (s[1] === null ? 'none' : s[1]) + ' with it.',
      ' Shoot from ' + (A.from[1] ? A.from[1] + '% of this map.' : 'almost nowhere here.') + (A.worst <= -5 ? ' Worst spot: ' + sign(A.worst) + '.' : '')];
  }
  function cells(D, k) {                                                                      // one path per look, neighbours in a row joined
    var s = D.step, d = {};
    function lay(at) { for (var j = 0; j < D.ny; j++) { var y = n(H - (D.y0 + j * s + s / 2));
      for (var i = 0; i < D.nx;) { var c = at(i, j), e = i + 1; if (!c) { i++; continue; } while (e < D.nx && at(e, j) === c) e++;
        d[c] = (d[c] || '') + 'M' + n(D.x0 + i * s - s / 2) + ' ' + y + 'h' + n((e - i) * s) + 'v' + s + 'h-' + n((e - i) * s) + 'z'; i = e; } } }
    lay(function (i, j) { var q = spot(D, k, i, j); return q.open ? q.kind : ''; });
    lay(function (i, j) { var q = spot(D, k, i, j); return q.open && !q.can && q.kind !== 'ho' ? 'zh' : ''; });   // On holds fire here too, but the makes differ: hatching over the colour (zh sorts last, so it is on top)
    return Object.keys(d).sort().map(function (c) { return '<path class="' + c + '" d="' + d[c] + '"/>'; }).join('');
  }
  function edge(D, k) {                                                                       // the line round the spots you can shoot from
    var s = D.step, d = '', inn = function (i, j) { return spot(D, k, i, j).can === true; };
    for (var j = 0; j < D.ny; j++) for (var i = 0; i < D.nx; i++) if (inn(i, j)) { var x = D.x0 + i * s - s / 2, y = H - (D.y0 + j * s + s / 2);
      if (!inn(i - 1, j)) d += 'M' + n(x) + ' ' + n(y) + 'v' + s; if (!inn(i + 1, j)) d += 'M' + n(x + s) + ' ' + n(y) + 'v' + s; if (!inn(i, j + 1)) d += 'M' + n(x) + ' ' + n(y) + 'h' + s; if (!inn(i, j - 1)) d += 'M' + n(x) + ' ' + n(y + s) + 'h' + s; }
    return d ? '<path class="edge0" d="' + d + '"/><path class="edge" d="' + d + '"/>' : '';
  }
  /* the printed numbers: [x, y, gain, i, j]. A number is the gain at the spot it stands on. Every patch of two or more spots that lose shots gets one, first (its worst spot that fits);
     then a regular grid. Hatched spots carry no number: the hatching already says the robot holds fire. boxes: what the numbers must not touch, [x0, y0, x1, y1]. */
  function numbers(D, k, boxes) {
    var out = [], used = boxes.slice(), seen = {}, s = D.step;
    function put(i, j) { var q = spot(D, k, i, j), x = D.x0 + i * s, y = D.y0 + j * s, w = q.open ? 1.6 * sign(q.gain).length + 0.5 : 0, b = [x - w, y - 2.6, x + w, y + 2.6];
      if (!q.open || q.kind === 'ho' || b[0] < 1 || b[2] > W - 1 || used.some(function (u) { return b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]; })) return false; used.push(b); out.push([x, y, q.gain, i, j]); return true; }
    var loss = function (i, j) { var q = spot(D, k, i, j); return q.open && q.gain < 0; };
    for (var j = 0; j < D.ny; j++) for (var i = 0; i < D.nx; i++) if (loss(i, j) && !seen[i + ',' + j]) { var todo = [[i, j]], patch = []; seen[i + ',' + j] = 1;
      while (todo.length) { var c = todo.pop(); patch.push(c); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (o) { var p = c[0] + o[0], r = c[1] + o[1]; if (loss(p, r) && !seen[p + ',' + r]) { seen[p + ',' + r] = 1; todo.push([p, r]); } }); }
      if (patch.length > 1) patch.sort(function (a, b) { return spot(D, k, a[0], a[1]).gain - spot(D, k, b[0], b[1]).gain; }).some(function (c) { return put(c[0], c[1]); }); }
    for (j = 1; j < D.ny; j += 3) for (i = 1; i < D.nx; i += 5) put(i, j);
    return out;
  }
  function text(x, y, g) { return '<text x="' + n(x) + '" y="' + n(H - y + 1.8) + '">' + sign(g) + '</text>'; }
  function square(c, x, y) { return '<rect class="' + c + '" x="' + n(x - 9) + '" y="' + n(H - y - 9) + '" width="18" height="18" rx="2"/>'; }
  /* at: the picked spot (its gain stands inside its outline). shown: where the scene's robot is, when the drive does not fit at the picked spot: a dashed square */
  function svg(D, k, at, goalX, shown) {
    var ix = indexOf(D, at[0], at[1]), q = spot(D, k, ix[0], ix[1]), w = WAY[split(k).dir], x = at[0], y = at[1], box = [[x - 9.6, y - 9.6, x + 9.6, y + 9.6]], arrow = '', h = headline(D, k).join('');
    if (shown) { x = shown[0]; y = shown[1]; box.push([x - 9.6, y - 9.6, x + 9.6, y + 9.6]); }   // the arrow belongs to the drive, so it starts where the drive runs
    if (w) { var tx = x + w[0] * 18, ty = y + w[1] * 18, a = function (u, v) { return n(tx - w[0] * u - w[1] * v) + ' ' + n(H - (ty - w[1] * u + w[0] * v)); }, p = 'M' + a(8, 0) + 'L' + a(0.6, 0) + 'M' + a(4, 3.4) + 'L' + a(0, 0) + 'L' + a(4, -3.4);
      box.push([Math.min(x, tx) - 4, Math.min(y, ty) - 4, Math.max(x, tx) + 4, Math.max(y, ty) + 4]); arrow = '<path class="way0" d="' + p + '"/><path class="way" d="' + p + '"/>'; }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Field from above, HIVE at the top. ' + h + '"><defs><pattern id="hatch" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path class="hl" d="M0 0V2.2"/></pattern><pattern id="hatch2" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path class="hm" d="M0 0V2.2"/></pattern></defs>' +
      '<g class="cells" shape-rendering="crispEdges">' + cells(D, k) + '</g>' + edge(D, k) +
      '<rect class="frame" x="47.3" y="-2" width="49.4" height="11.5"/><rect class="cellr" x="' + n(goalX - 10) + '" y="4" width="20" height="5.500"/><rect class="cellb" x="' + n(goalX + 15.5) + '" y="0" width="20" height="2.500"/><text class="hv" x="83" y="8">HIVE</text>' +
      '<g class="nums">' + numbers(D, k, box).map(function (t) { return text(t[0], t[1], t[2]); }).join('') + '</g>' + arrow + square('bot0', at[0], at[1]) + square('bot', at[0], at[1]) +
      (shown ? square('ghostbot0', x, y) + square('ghostbot', x, y) : '') + (q.open ? '<g class="nums me">' + text(at[0], at[1], q.gain) + '</g>' : '') + '<rect class="pt" width="3" height="3" visibility="hidden"/></svg>';
  }
  function tell(q) { return q.off + ' of 100 off, ' + q.on + ' on: ' + sign(q.gain) + '.' + (q.onFired < 100 ? ' GhostShot holds fire ' + (q.onFired ? (100 - q.onFired) + ' times.' : 'here.') : ''); }
  return { W: W, H: H, key: key, split: split, spot: spot, indexOf: indexOf, center: center, total: total, headline: headline, numbers: numbers, sign: sign, tell: tell, svg: svg, cells: cells };
})();
