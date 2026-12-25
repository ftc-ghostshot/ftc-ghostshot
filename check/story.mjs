// The ghost-bot story against the simulation it is drawn from.     node check/story.mjs
//   1. at every speed and direction, over the whole map: the ghost stands at the run's own x, y for the shot; the settings your bot copies are what the robot's own table and aim give
//      from there; your bot's ball is the run's ball, point for point (never moved to meet the ghost's); the ghost's ball starts parked at the ghost and is not one of the run's balls
//   2. every number in the captions and the two drawings is a number of that run
//   3. prints how far apart the two balls land
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs-src'), rd = f => fs.readFileSync(path.join(src, f), 'utf8');
const { Core, Story, HeatMap } = vm.runInNewContext(rd('core.js') + rd('story.js') + rd('heatmap.js') + ';({ Core, Story, HeatMap })', { Math, console, String });
const H = JSON.parse(rd('heat.json')), F = JSON.parse(rd('facts.json')), DEG = 180 / Math.PI; let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e, q = (a, p) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : NaN; };
let n = 0, spot = 0, set = 0, ball = 0, parked = 0, counted = 0, nums = 0; const rows = [], allowed = [];
function check(S, seed) {
  n++; const run = Core.createRun({ lane: S.lane, rule: true, seed }), seen = [[], []]; let guard = 0, G = S.ghost;
  while (!run.done && guard++ < 1e5) { run.step(0.001); for (const b of run.balls) seen[b.mode].push([b.t, b.x, b.y, b.z]); }
  const s = run.shots[0], L = s.loop, T = run.tally; if (T[0].fired + T[1].fired + T[0].held + T[1].held !== 2 || T[1].inn !== +(S.on.hit) || T[0].inn !== +(S.off.hit)) counted++;
  if (G) { if (!near(G.x, L.sx) || !near(G.y, L.sy)) spot++;
    const d = Math.hypot(Core.GOAL.x - G.x, Core.GOAL.y - G.y), hood = Core.lookup(Core.TABLE.elev, d);   // the robot's own table, from the ghost's spot
    if (!near(S.on.dist, d, 1e-6) || !near(S.on.aim, Math.atan2(Core.GOAL.y - G.y, Core.GOAL.x - G.x) * DEG, 1e-6) || !near(S.on.hood, hood * DEG, 1e-6)) set++;
    if (!near(G.ball.p[0], G.x, 1e-9) || !near(G.ball.p[1], G.y, 1e-9)) parked++; }
  for (const [m, o] of [[0, S.off], [1, S.on]]) if (!o.held) { for (const [t, x, y, z] of seen[m]) { const k = Math.round(t / 0.004); if (Math.abs(t - k * 0.004) > 1e-7 || k * 3 + 5 >= o.ball.p.length) continue; if (!near(o.ball.p[k * 3], x, 1e-6) || !near(o.ball.p[k * 3 + 1], y, 1e-6) || !near(o.ball.p[k * 3 + 2], z, 1e-6)) { ball++; break; } } if (!seen[m].length) ball++; }
  // the numbers a visitor reads
  const near1 = (v, list, e) => list.some(w => near(v, w, e)), t = [S.off.dist, S.on.dist, S.off.hood, S.on.hood, S.gap, 12, 30, 35, 40, 45, 50, ...Core.TABLE.elev.map(e => e * DEG), ...(G ? [G.shift, G.shift / S.T, S.T] : []), Math.abs(Core.angDiff(S.on.aim / DEG, Story.front(S) / DEG)) * DEG, Math.abs(Core.angDiff(S.off.aim / DEG, Story.front(S) / DEG)) * DEG];
  for (const K of [{ ghost: 0, row: 0, copy: 0, t: 0, shot: 0 }, Story.DONE]) { const words = [Story.plan(Core, S, K, 550, 330), Story.table(Core, S, K, 550)].flatMap(v => [...v.matchAll(/<text[^>]*>([^<]*)</g)].map(x => x[1])).concat(Story.captions(Core, S)).join(' | ');
    for (const w of words.match(/\d+(\.\d+)?/g) || []) if (!near1(+w, t, w.includes('.') ? 0.0501 : 0.501)) { nums++; if (nums < 4) console.log('  not a number of the run:', w, 'in', words.slice(0, 400)); } }
}
for (const speed of [0, 10, 20, 30, 40, 50, 60]) for (const dir of speed ? ['right', 'left', 'toward', 'away'] : ['right']) { const gaps = [], fired = [];
  for (let j = 0; j < H.ny; j += 1) for (let i = 0; i < H.nx; i += 1) { const [x, y] = HeatMap.center(H, i, j); if (!Core.openSpot(x, y)) continue; const S = Story.make(Core, { speed, dir, at: [x, y], seed: F.scene.seed }); if ((i + j) % 4 === 0) check(S, F.scene.seed); if (S.ghost && !S.on.held && S.lane.exact) { fired.push(1); if (S.gap === S.gap) gaps.push(S.gap); } }
  if (speed) { rows.push([speed, dir, fired.length, q(gaps, .5), q(gaps, .95), q(gaps, 1), fired.length - gaps.length]); allowed.push(...gaps); } }
ok(spot === 0, `${n} shots, every speed and direction: the ghost stands exactly at the x, y the simulation handed back for that shot`);
ok(set === 0, 'the settings your bot copies are what the robot\u2019s own table and aim give from the ghost\u2019s spot');
ok(ball === 0, 'your bot\u2019s ball on the drawings is the run\u2019s ball at every step: never moved to meet the ghost\u2019s');
ok(parked === 0 && counted === 0, 'the ghost\u2019s ball leaves from the ghost, and never counts: the run has one shot per setting and its score is your ball\u2019s alone');
ok(nums === 0, 'every number in the captions, the field map and the shot table is a number of that run');
// the reason in the captions: what the motion does to a ball fired with the copied settings, against the same ball fired parked; and where those settings point from your bot
{ const DIR = { right: [1, 0, 'right', 'to the right', 'left of'], left: [-1, 0, 'left', 'to the left', 'right of'], toward: [0, 1, 'forward', 'ahead', 'short of'], away: [0, -1, 'back', 'behind', 'past'] }; let k = 0, dirBad = 0, textBad = 0; const off = [], aimOff = [];
  for (const speed of [10, 20, 30, 40, 50, 60]) for (const dir of Object.keys(DIR)) for (let j = 0; j < H.ny; j += 2) for (let i = 0; i < H.nx; i += 2) { const [x, y] = HeatMap.center(H, i, j); if (!Core.openSpot(x, y)) continue; const S = Story.make(Core, { speed, dir, at: [x, y], seed: F.scene.seed }), D = DIR[dir]; if (!S.ghost || S.on.why === 'table') continue; k++;
    const run = Core.createRun(S.opt); run.finish(); const s = run.shots[0], still = Story.trace(Core, s.origin[0], s.origin[1], s.mode[1], s.scatter, 0, 0), n = Math.min(still.p.length, S.on.ball.p.length, S.ghost.ball.p.length) / 3 - 1, t = Math.min(n, Math.round(S.T / 0.004)), px = S.on.ball.p[t * 3] - still.p[t * 3], py = S.on.ball.p[t * 3 + 1] - still.p[t * 3 + 1], push = Math.hypot(px, py);
    if ((px * D[0] + py * D[1]) / push < 0.98) dirBad++; off.push(Math.abs(push - S.ghost.shift * Math.min(1, t * 0.004 / S.T)));   // a ball that lands sooner was pushed for less time
     const ax = still.p[t * 3] - S.ghost.ball.p[t * 3], ay = still.p[t * 3 + 1] - S.ghost.ball.p[t * 3 + 1]; aimOff.push(Math.hypot(ax + D[0] * S.ghost.shift, ay + D[1] * S.ghost.shift));   // the copied settings, fired parked from your bot, land one push the other way from the ghost's ball
    const c = Story.captions(Core, S), d = Math.round(S.ghost.shift) + ' in '; if (!c[1].includes(d + D[3]) || !c[2].includes(d + D[4] + ' the HIVE') || S.on.hit && !c[3].includes(d + D[2])) textBad++; }
  ok(dirBad === 0, `the push goes the way the caption says in all ${k} shots, every direction`); ok(textBad === 0, 'each caption names the ghost\u2019s side, the side of the HIVE it makes you aim, and the push, with the same inches');
  ok(q(off, .5) < 1 && q(off, .95) < 2.5 && q(aimOff, .5) < 1 && q(aimOff, .95) < 2.5, `the inches are right: the push measures within ${q(off, .5).toFixed(1)} in of the caption (95%: ${q(off, .95).toFixed(1)}, worst ${q(off, 1).toFixed(1)}), the copied aim points that far to the other side within ${q(aimOff, .5).toFixed(1)} in (95%: ${q(aimOff, .95).toFixed(1)}, worst ${q(aimOff, 1).toFixed(1)})`); }
const ui = rd('ui.js'), main = rd('scene/main.js'); ok(!/recs\.set\([^)]*[gG]host|run\.balls\.push/.test(main + ui), 'the scene adds no ball to the run or to the balls it draws for your bot');
const O = Story.make(Core, { ...F.scene }); ok(!O.off.hit && O.on.hit && O.ghost && O.gap < 6, `opening case: misses ${Story.way(Core, O.off.land)} off, scores on; the two balls land ${O.gap.toFixed(2)} in apart (aim ${Story.turn(O, O.off.aim)} to ${Story.turn(O, O.on.aim)}, hood ${O.off.hood.toFixed(1)} to ${O.on.hood.toFixed(1)})`);
console.log('\ninches between the two balls at the HIVE\nin/s dir     shots  median  95%    worst  ghost ball never crosses'); for (const r of rows) console.log(String(r[0]).padEnd(5) + r[1].padEnd(8) + String(r[2]).padEnd(7) + (r[2] ? r[3].toFixed(1).padEnd(8) + r[4].toFixed(1).padEnd(7) + r[5].toFixed(1).padEnd(7) : 'none allowed here     ') + r[6]);
console.log(`all: ${allowed.length} shots, median ${q(allowed, .5).toFixed(1)}, 95% ${q(allowed, .95).toFixed(1)}, worst ${q(allowed, 1).toFixed(1)}`);
console.log(bad ? bad + ' FAILED' : 'story.mjs: all passed'); process.exit(bad ? 1 : 0);
