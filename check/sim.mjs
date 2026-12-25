// Acceptance 1. Runs the page's own simulator code headless.
//  a) pairing: with the lead switched off, On equals Off bit for bit; the same seed gives the same pass; both settings fire the same shots
//  b) the scene against the table: hit share of the page's lanes (50 seeds x 4 shots) next to the benchmark's own numbers, same lanes and the same made-up world
//  b2) the firing rule: shots outside the table or not led are held, never counted; every drive stays on the field; the scene's own makes against the Java map
//  c) the JS port against the Java library: adjust, lead, and the HIVE benchmark's own code (table, aim point, rim distance, what each setting commands, where the ball goes through the opening)
// Env: JAVA_HOME (PATH if unset), GHOSTSHOT_JAVA_SRC (folder holding ghostshot/GhostShot.java; default ../src/main/java), GHOSTSHOT_LIB (library repo folder, for bench/)
import vm from 'node:vm';
import { loadCore, jbin, LIB_SRC, LIB_ROOT, jsonBlock, scriptText, here_ as here } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const C = loadCore(), FACTS = jsonBlock('facts');
let failed = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) failed++; };
const ids = C.CASE_IDS;

console.log('--- a) pairing and determinism');
for (const id of ids) {
  let same = 0, n = 0, shotsCompared = 0;
  for (let s = 0; s < 12; s++) {
    const r = C.createRun({ caseId: id, seed: 500 + s, leadEnabled: false }); r.finish();
    r.shots.forEach(x => { shotsCompared++; if ([1].every(m => x.land[m].x === x.land[0].x && x.land[m].y === x.land[0].y && x.land[m].z === x.land[0].z && x.land[m].hit === x.land[0].hit)) same++; });
    const a = C.createRun({ caseId: id, seed: 500 + s }), b = C.createRun({ caseId: id, seed: 500 + s }); a.finish(); b.finish(); n++;
    if (JSON.stringify(a.shots.map(x => x.land)) !== JSON.stringify(b.shots.map(x => x.land))) { failed++; console.log('FAIL not deterministic', id, s); }
  }
  ok(same === shotsCompared, `${id}: lead switched off, ${shotsCompared} shots: On equals Off bit for bit in ${same}; ${n} passes repeat exactly from the same seed`);
}
{
  const r = C.createRun({ caseId: 'across40', seed: 3 }); r.finish();
  ok(r.shots.length === C.N_SHOTS && r.shots.every(s => s.mode.length === 2 && s.scatter.length === 3 && s.origin.length === 2), `each pass fires ${C.N_SHOTS} shots, each from one origin with one set of scatter numbers shared by both settings`);
  // same shots in every setting: every ball of one shot starts at that shot's origin, 12 in up, with the same scatter applied to a different command only
  let launched = true;
  for (const b of r.landed) { const s = r.shots[b.k]; if (b.sx !== s.origin[0] || b.sy !== s.origin[1]) launched = false; }
  ok(launched && r.landed.length === 2 * C.N_SHOTS, `all ${r.landed.length} balls (${C.N_SHOTS} shots x 2 settings) start at their shot's origin`);
  const times = r.shots.map(s => s.t); ok(times.every((t, k) => Math.abs(t - (C.SHOT_T0 + C.SHOT_DT * k)) < 1e-9), `the shots leave at ${times.map(t => t.toFixed(2)).join(', ')} s in every setting`);
}

console.log('--- b) the scene against the benchmark: hit share, 50 passes x 4 shots per cell');
const rows = {}; for (const r of FACTS.hive.rows) rows[r.id] = r;
console.log('case        setting:   off   on   (page lane / bench)');
for (const id of ids) {
  const tot = [0, 0]; let n = 0;
  for (let s = 0; s < 50; s++) { const r = C.createRun({ caseId: id, seed: 4000 + s }); r.finish(); r.tally.forEach((t, m) => { tot[m] += t.inn; }); n += r.total; }
  const mine = tot.map(v => 100 * v / n), bench = [rows[id].off, rows[id].on];
  console.log(`${id.padEnd(11)}           ${mine.map((v, m) => `${v.toFixed(0).padStart(4)}/${bench[m]}`).join(' ')}`);
  ok(mine.every((v, m) => Math.abs(v - bench[m]) <= 14), `${id}: off and on each within 14 points of the benchmark (200 shots a cell: sampling noise is about 7 points either way)`);
}

console.log('--- b2) the firing rule: in the table, and led unless GhostShot is off or the robot is parked');
{
  const HEAT = jsonBlock('heat'), HM = vm.runInNewContext(scriptText('heatmap') + '\n;HeatMap', { Math, String }), lo = C.TABLE.d[0], hi = C.TABLE.d[C.TABLE.d.length - 1];
  let held = 0, fired = 0, bad = 0, counted = 0, wouldHit = 0, lanes = 0, outside = 0, unled = 0, refused = 0, moved = 0, silent = 0; const sums = {}, rooms = [0, 0, 0, 0, 0];
  const G = 9, inField = p => p[0] >= G - 0.01 && p[0] <= C.FIELD.w - G + 0.01 && p[1] >= G - 0.01 && p[1] <= C.FIELD.h - G + 0.01 && !(Math.abs(p[0] - C.FIELD.w / 2) < C.HIVE.frameW / 2 + G && Math.abs(p[1] - C.FIELD.h / 2) < C.HIVE.frameD / 2 + G);   // an 18 in robot, worked out here, not with the page's own code
  // every spot of the map, at every speed and direction
  for (const speed of HEAT.speeds) for (const dir of speed ? HEAT.dirs : ['right']) for (let j = 0; j < HEAT.ny; j++) for (let i = 0; i < HEAT.nx; i++) {
    const [x, y] = HM.center(HEAT, i, j); if (!C.openSpot(x, y)) continue;
    const L = C.laneAt(speed, dir, x, y), r = C.createRun({ lane: L, rule: true, seed: 100 + (i * 7 + j) % 40 }), k = HM.key(speed, dir); r.finish(); lanes++; rooms[L.exact ? r.total : 0]++;
    for (let t = 0; t < 4; t += 0.02) if (!inField(r.posAt(t))) { outside++; break; }
    if (L.exact !== (Math.hypot(L.at[0] - x, L.at[1] - y) < 1e-9)) silent++; if (!L.exact) moved++;
    if (r.total < 1 || r.total > 4 || r.shots.length !== r.total) bad++;
    const mid = [0, 1].map(a => (r.shots[0].origin[a] + r.shots[r.total - 1].origin[a]) / 2); if (Math.hypot(mid[0] - L.at[0], mid[1] - L.at[1]) > 0.01) bad++;   // the pass really is centred on the spot it says
    for (const m of [0, 1]) {
      const T = r.tally[m]; if (T.fired + T.held !== r.total || T.landed !== T.fired || T.inn > T.fired || r.onBoard(m) !== 4 - T.fired) bad++;
      r.shots.forEach(s => { const d = s.mode[m].dist, may = d >= lo && d <= hi && (m === 0 || s.loop.valid || speed === 0); if (may === s.held[m]) bad++;
        if (m === 1 && speed > 0 && !s.loop.valid) { refused++; if (!s.held[1]) unled++; }
        if (s.held[m]) { held++; if (s.land[m] !== null || r.landed.some(b => b.mode === m && b.k === s.k)) counted++; if (s.would[m].land.hit) wouldHit++; } else { fired++; if (s.land[m] === null) bad++; }
        const ix = HM.indexOf(HEAT, s.origin[0], s.origin[1]), sp = HM.spot(HEAT, k, ix[0], ix[1]); if (sp.open) { const o = sums[k] = sums[k] || [[0, 0, 0], [0, 0, 0]]; o[m][0]++; o[m][1] += !s.held[m] && s.land[m].hit ? 100 : 0; o[m][2] += m ? sp.on : sp.off; } });
    }
  }
  ok(outside === 0 && lanes === 25 * 552, `every pass stays on the field: ${lanes} drives (each of the map's 552 spots, 0 to 60 in/s, four directions; start and stop included) keep an 18 in robot inside the walls and out of the HIVE's frame`);
  ok(silent === 0, `no silent moves: at ${moved} spots no drive fits at that speed, and each says so (exact is false); the others run at the picked spot with room for 4 shots (${rooms[4]}), 3 (${rooms[3]}), 2 (${rooms[2]}) or 1 (${rooms[1]})`);
  ok(unled === 0 && refused > 200, `the scene never fires a refused moving shot: GhostShot gave no lead at ${refused} shots of a moving robot, ${unled} of them were fired`);
  ok(bad === 0 && held > 200 && fired > 200, `the firing rule: ${fired} shots with the distance inside ${lo} to ${hi} in, and led if GhostShot is on and the robot moves, were fired; the other ${held} were held; the hopper keeps every ball that was not fired; exceptions ${bad}`);
  ok(counted === 0, `held shots are never counted: none of the ${held} held shots has a landing, a hit or a miss (worked out on paper only: ${wouldHit} of them would have scored)`);
  const off = Object.entries(sums).flatMap(([k, o]) => o.map((v, m) => [k, m, v[1] / v[0], v[2] / v[0], v[0]])), far = off.filter(v => Math.abs(v[2] - v[3]) > 12);
  ok(far.length === 0, `the scene against the map: over those drives, the makes per 100 chances in the page's own simulation are within 12 points of the Java map at the same spots, for all ${off.length} speed, direction and setting pairs (worst ${Math.max(...off.map(v => Math.abs(v[2] - v[3]))).toFixed(1)}, about ${Math.round(off[0][4])} shots each)` + (far.length ? ' ' + JSON.stringify(far) : ''));
  const def = FACTS.scene, r = C.createRun({ lane: C.laneAt(def.speed, def.dir, def.at[0], def.at[1], 1), rule: true, seed: def.seed }); r.finish();
  ok(r.tally[0].fired === 1 && r.tally[1].fired === 1 && r.tally[0].inn === 0 && r.tally[1].inn === 1, `the shot the page opens with is fired in both settings: off ${r.tally[0].inn} of 1, on ${r.tally[1].inn} of 1 (typical: the map says ${HM.tell(HM.spot(HEAT, HM.key(def.speed, def.dir), ...HM.indexOf(HEAT, ...def.at)))})`);
}

console.log('--- c1) JS port against GhostShot.java');
const work = path.join(process.env.TMPDIR || '/tmp', 'ghostshot-port-check'); fs.mkdirSync(work, { recursive: true });
execFileSync(jbin('javac'), ['--release', '8', '-d', work, path.join(LIB_SRC, 'ghostshot/GhostShot.java'), path.join(LIB_SRC, 'ghostshot/GhostFit.java'), path.join(LIB_ROOT, 'bench/ghostshot/Bench.java'), path.join(LIB_ROOT, 'bench/ghostshot/BenchHive.java'), path.join(here, 'Port.java'), path.join(here, 'LeadPort.java'), path.join(here, 'HivePort.java')], { stdio: 'inherit' });
let seed = 12345; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const U = (a, b) => a + (b - a) * rnd();
const near = (v, w) => (Number.isNaN(v) && Number.isNaN(w)) || v === w || Math.abs(v - w) <= 1e-6;
// d1: adjust
{
  const lines = [], cases = [];
  for (let k = 0; k < 1000; k++) {
    const form = rnd() < 0.5 ? 6 : 8, kind = Math.floor(rnd() * 3);
    let x = U(-100, 100), y = U(-100, 100), h = U(-3.2, 3.2), vx = U(-80, 80), vy = U(-80, 80), om = U(-4, 4), tx = U(-100, 100), ty = U(-100, 100);
    const rd = rnd() < 0.5 ? 0 : U(0, 0.3), of = rnd() < 0.5 ? 0 : U(-8, 8), ol = rnd() < 0.5 ? 0 : U(-8, 8);
    if (form === 6) { h = 0; om = 0; }
    const odd = rnd();
    if (odd < 0.03) vx = NaN; else if (odd < 0.05) x = NaN; else if (odd < 0.07) tx = Infinity; else if (odd < 0.09) { vx = 5000; vy = 0; }
    if (rnd() < 0.1) { vx = 0; vy = 0; om = 0; }
    if (rnd() < 0.25) { tx = x + U(-30, 30); ty = y + U(-30, 30); }   // goal near the robot: exercises the refusal rules
    let param, fn;
    if (kind === 0) { const T = U(0, 1.2); param = [T]; fn = T; }
    else if (kind === 1) { const n = 2 + Math.floor(rnd() * 5); const D = [], T = []; let d = U(5, 30); for (let q = 0; q < n; q++) { D.push(d); T.push(U(0.1, 1.5)); d += U(5, 40); } param = [n]; D.forEach((v, q) => param.push(v, T[q])); fn = { d: D, t: T }; }
    else { const a = U(0.1, 0.5), b = U(0, 0.006); param = [a, b]; fn = d => a + b * d; }
    cases.push({ form, kind, x, y, h, vx, vy, om, tx, ty, rd, of, ol, fn });
    lines.push([form, kind, x, y, h, vx, vy, om, tx, ty, rd, of, ol, ...param].map(String).join(' '));
  }
  const javaOut = execFileSync(jbin('java'), ['-cp', work, 'Port'], { input: lines.join('\n') + '\n', maxBuffer: 1 << 24 }).toString().trim().split('\n');
  let worst = 0, bad = 0, nValid = 0, refusedByRule = 0;
  cases.forEach((c, k) => {
    const s = new C.GhostShot(c.fn).releaseDelay(c.rd).launcherOffset(c.of, c.ol);
    const r = c.form === 6 ? s.adjust6(c.x, c.y, c.vx, c.vy, c.tx, c.ty) : s.adjust8(c.x, c.y, c.h, c.vx, c.vy, c.om, c.tx, c.ty);
    const j = javaOut[k].split(' '), jv = j[0] === 'true', jn = j.slice(1).map(Number);
    if (jv !== r.valid) { bad++; console.log('valid mismatch', k, lines[k], javaOut[k]); return; }
    if (jv) nValid++;
    [r.x, r.y, r.distance, r.angle, r.flightTime, r.iterations].forEach((v, q) => { if (!near(v, jn[q])) { bad++; console.log('value mismatch', k, q, v, jn[q], lines[k]); } else if (Number.isFinite(v) && Number.isFinite(jn[q])) worst = Math.max(worst, Math.abs(v - jn[q])); });
  });
  ok(bad === 0, `adjust, 1000 random cases: validity agrees on all, ${nValid} shifted, ${1000 - nValid} fell back; worst abs difference ${worst.toExponential(2)}; mismatches ${bad}`);
}
// d2: lead, random call sequences
{
  const cmds = [], expect = [];
  const seqs = 300;
  for (let q = 0; q < seqs; q++) {
    const L = new C.Lead(); const flight = U(0.2, 1.0), gx = U(60, 140), gy = U(60, 140), kind = q % 6;
    L.flightSeconds = flight; cmds.push('R', `E 1 ${flight}`);
    let t = 5, px = U(0, 100), py = U(0, 100), vx = U(-70, 70), vy = U(-70, 70), enabled = true, calls = 70;
    const noise = [0, 0.01, 0.05, 0.1][Math.floor(rnd() * 4)], quant = rnd() < 0.7, every = kind === 2 ? 2 + Math.floor(rnd() * 3) : 1;
    let lastX = px, lastY = py;
    for (let i = 0; i < calls; i++) {
      let dt = 0.02 * (0.5 + rnd()) * (kind === 1 ? 0.25 : 1);
      if (kind === 3 && rnd() < 0.05) dt = 0.3;                        // a gap
      if (kind === 3 && rnd() < 0.03) dt = -0.1;                       // clock goes backwards
      if (kind === 4 && i % 25 === 24) { vx = 0; vy = 0; }             // robot stops
      if (kind === 4 && i % 25 === 10) { vx = U(-70, 70); vy = U(-70, 70); }
      if (kind === 5 && rnd() < 0.5) dt = rnd() < 0.5 ? 0 : 0.0004;    // calls inside one loop
      t += dt; px += vx * Math.max(dt, 0); py += vy * Math.max(dt, 0);
      let x = px + noise * (rnd() + rnd() + rnd() - 1.5) * 1.6, y = py + noise * (rnd() + rnd() + rnd() - 1.5) * 1.6;
      if (quant) { x = Math.round(x / 0.01) * 0.01; y = Math.round(y / 0.01) * 0.01; }
      if (every > 1 && i % every !== 0) { x = lastX; y = lastY; } else { lastX = x; lastY = y; }
      if (kind === 3) { const e = rnd(); if (e < 0.03) x += U(-8, 8); else if (e < 0.05) x = NaN; else if (e < 0.06) y = Infinity; else if (e < 0.08) { enabled = !enabled; cmds.push(`E ${enabled ? 1 : 0} ${flight}`); L.enabled = enabled; } }
      const nanos = Math.round(t * 1e9) + 1000000000;
      cmds.push(`L ${x} ${y} ${gx} ${gy} ${nanos}`);
      const r = L.lead(x, y, gx, gy, nanos);
      expect.push({ v: r.valid, o: [r.x, r.y, r.distance, r.angle, r.flightTime, r.iterations, L.velocityX, L.velocityY] });
    }
  }
  const javaOut = execFileSync(jbin('java'), ['-cp', work, 'ghostshot.LeadPort'], { input: cmds.join('\n') + '\n', maxBuffer: 1 << 26 }).toString().trim().split('\n');
  let bad = 0, nValid = 0, worst = 0;
  expect.forEach((e, k) => {
    const j = javaOut[k].split(' '), jv = j[0] === 'true', jn = j.slice(1).map(Number);
    if (jv !== e.v) { bad++; if (bad < 6) console.log('lead valid mismatch', k, javaOut[k]); return; }
    if (jv) nValid++;
    e.o.forEach((v, q) => { if (!near(v, jn[q])) { bad++; if (bad < 6) console.log('lead value mismatch', k, q, v, jn[q]); } else if (Number.isFinite(v) && Number.isFinite(jn[q])) worst = Math.max(worst, Math.abs(v - jn[q])); });
  });
  ok(bad === 0 && expect.length === javaOut.length, `lead, ${seqs} random call sequences (${expect.length} calls: noise, stops, gaps, jumps, NaN, switch off, repeats): validity and every field agree, ${nValid} shifted; worst abs difference ${worst.toExponential(2)}; mismatches ${bad}`);
}

// c2: the HIVE benchmark's own code
{
  const cmds = ['T'], cases = [];
  const R = (a, b) => a + (b - a) * rnd();
  for (let k = 0; k < 600; k++) {
    const mode = Math.floor(rnd() * 2), x = R(30, 90), y = R(4, 52), vx = R(-40, 40), vy = R(-40, 40), d0 = Math.hypot(C.GOAL.x - x, C.GOAL.y - y), az0 = Math.atan2(C.GOAL.y - y, C.GOAL.x - x);
    const dS = d0 + R(-30, 30), azS = az0 + R(-0.5, 0.5), g = [rnd() * 4 - 2, rnd() * 4 - 2, rnd() * 4 - 2];
    cases.push({ mode, x, y, vx, vy, d0, az0, dS, azS, g }); cmds.push(`M ${mode} ${d0} ${az0} ${dS} ${azS}`, `X ${mode} ${d0} ${az0} ${dS} ${azS} ${g[0]} ${g[1]} ${g[2]} ${x} ${y} ${vx} ${vy}`);
  }
  const polyPts = []; for (let k = 0; k < 300; k++) { const u = R(-14, 14), v = R(-4, 18); polyPts.push([u, v]); cmds.push(`C ${u} ${v}`); }
  const out = execFileSync(jbin('java'), ['-cp', work, 'ghostshot.HivePort'], { input: cmds.join('\n') + '\n', maxBuffer: 1 << 24 }).toString().trim().split('\n');
  const head = out[0].split(' ').map(Number), rowsJ = out.slice(1, 1 + C.TABLE.d.length).map(l => l.split(' ').map(Number));
  ok(near(head[0], C.GOAL.x) && near(head[1], C.GOAL.y) && near(head[2], C.GOAL.z) && near(head[3], C.AIM_V) && near(head[4], C.FLIGHT), `aim point (${head.slice(0, 3).map(v => v.toFixed(3)).join(', ')} in), where on the opening to aim (${head[3].toFixed(2)} in up it) and flightSeconds (${head[4].toFixed(4)} s) equal the Java benchmark's`);
  let worst = 0; const tableOk = rowsJ.every((r, i) => [C.TABLE.d[i], C.TABLE.speed[i], C.TABLE.elev[i], C.TABLE.time[i]].every((v, q) => { worst = Math.max(worst, Math.abs(v - r[q])); return near(v, r[q]); }));
  ok(tableOk, `the page's ${C.TABLE.d.length}-row shot table (distance, wheel speed, hood angle, flight time) equals the one the Java benchmark solves; worst abs difference ${worst.toExponential(2)}`);
  let o = 1 + C.TABLE.d.length, bad = 0, nullBoth = 0, hits = 0, worstM = 0, worstX = 0;
  cases.forEach(c => {
    const m = out[o++].split(' ').map(Number), xj = out[o++];
    const cmd = C.command(c.mode, c.d0, c.az0, c.dS, c.azS);
    [cmd.dist, cmd.az, cmd.wheel, cmd.elev].forEach((v, q) => { worstM = Math.max(worstM, Math.abs(v - m[q])); if (!near(v, m[q])) bad++; });
    const r = C.launchCalc(c.mode, c.d0, c.az0, c.dS, c.azS, c.g[0], c.g[1], c.g[2], [c.x, c.y, c.vx, c.vy]);
    if ((r === null) !== (xj === 'null')) { bad++; return; }
    if (r === null) { nullBoth++; return; }
    const j = xj.split(' ').map(Number); r.forEach((v, q) => { worstX = Math.max(worstX, Math.abs(v - j[q])); if (!near(v, j[q])) bad++; }); if (r[4] >= C.HIVE.ballR) hits++;
  });
  ok(bad === 0, `each setting: ${cases.length} random shots, the lookup distance, aim, wheel speed and hood angle (worst ${worstM.toExponential(2)}) and where the ball goes through the opening (worst ${worstX.toExponential(2)}; ${hits} in, ${cases.length - hits - nullBoth} out, ${nullBoth} never arrive) equal the Java benchmark's; mismatches ${bad}`);
  let badC = 0; polyPts.forEach(([u, v], k) => { if (!near(C.clearance(u, v), Number(out[o++]))) badC++; });
  ok(badC === 0, `the distance to the rim of the opening equals the Java benchmark's at 300 random points; mismatches ${badC}`);
}
// c3: a whole pass replayed: the readings the scene gave GhostShot.lead, fed to the Java library, give the same lead; each setting then commands what Java commands
{
  const cmds = [], exp = []; let calls = 0;
  for (const id of ids) for (const seed of [11, 12]) {
    const r = C.createRun({ caseId: id, seed, log: true }); r.finish();
    cmds.push('R', `E 1 ${C.FLIGHT}`);
    r.log.forEach(l => { cmds.push(`L ${l.rx} ${l.ry} ${C.GOAL.x} ${C.GOAL.y} ${l.nanos}`); exp.push(l); calls++; });
  }
  const javaOut = execFileSync(jbin('java'), ['-cp', work, 'ghostshot.LeadPort'], { input: cmds.join('\n') + '\n', maxBuffer: 1 << 26 }).toString().trim().split('\n');
  let bad = 0, shifted = 0, worstL = 0; const mc = [], me = [];
  exp.forEach((l, k) => {
    const j = javaOut[k].split(' '), jv = j[0] === 'true', dJ = +j[3], aJ = +j[4];
    if (jv !== l.valid || !near(l.dS, dJ) || !near(l.azS, aJ)) bad++; else { worstL = Math.max(worstL, Math.abs(l.dS - dJ), Math.abs(l.azS - aJ)); if (jv) shifted++; }
    if (k % 7 === 0) for (let m = 0; m < 2; m++) { mc.push(`M ${m} ${l.d0} ${l.az0} ${dJ} ${aJ}`); me.push([m, l]); }
  });
  ok(bad === 0, `${calls} loop calls of 10 recorded passes (every drive case): the position the page gave GhostShot.lead gives the same validity, s.distance and s.angle in the Java library (worst ${worstL.toExponential(2)}); ${shifted} calls shifted the spot; mismatches ${bad}`);
  const mj = execFileSync(jbin('java'), ['-cp', work, 'ghostshot.HivePort'], { input: mc.join('\n') + '\n', maxBuffer: 1 << 24 }).toString().trim().split('\n');
  let badM = 0, moved = 0; me.forEach(([m, l], q) => { const j = mj[q].split(' ').map(Number), c = C.command(m, l.d0, l.az0, l.dS, l.azS); if (![c.dist, c.az, c.wheel, c.elev].every((v, i) => near(v, j[i]))) badM++; if (m === 1 && Math.abs(c.dist - l.d0) > 1e-9) moved++; });
  ok(badM === 0 && moved > 0, `${me.length} settings of those loops: what each commands (lookup distance, aim, wheel, hood) equals the Java benchmark's; On moved the lookup distance in ${moved} of them; mismatches ${badM}`);
  // the drop-in: your own lookup and aim run on s.x, s.y give the same command as on s.distance and s.angle; off uses the real position
  let leak = 0, same = 0, checked = 0;
  exp.forEach(l => {
    if (!Number.isFinite(l.sd)) return; checked++;
    const spot = C.command(1, l.d0, l.az0, l.dS, l.azS), field = C.command(1, l.d0, l.az0, l.sd, l.sa), off = C.command(0, l.d0, l.az0, l.dS, l.azS);
    if (spot.dist === field.dist && spot.az === field.az && spot.wheel === field.wheel && spot.elev === field.elev) same++;
    if (off.dist !== l.d0 || off.az !== l.az0) leak++;
  });
  ok(checked > 0 && same === checked && leak === 0, `the drop-in: your lookup and aim run on s.x, s.y give exactly the command that s.distance and s.angle give (${same} of ${checked} recorded loops); off uses the real position in all of them`);
}
console.log(failed ? `\n${failed} FAILED` : '\nsim.mjs: all passed');
process.exit(failed ? 1 : 0);
