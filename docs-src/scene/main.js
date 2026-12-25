// GhostShot 3D scene. Renders a Core.createRun() pass: the robot, its turret and hood, the hopper, every ball and the HIVE.
// Nothing here decides a shot: balls are drawn where Core puts them; after the opening's plane the picture lets a ball carry on under the same drag and
// gravity (into the CELL and to rest in it, or off the rim, the frame and the floor). That part is for show and changes no score.
// Scene frame: x = field x, y up, z = -(field y). The robots are at the camera's end, the HIVE's raised CELL faces them.
import { WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, Fog, Color, NeutralToneMapping, PCFSoftShadowMap, BasicShadowMap, PMREMGenerator,
  InstancedMesh, SphereGeometry, MeshStandardMaterial, MeshBasicMaterial, BufferGeometry, BufferAttribute, Mesh, Object3D, Matrix4, Vector3, DoubleSide, CanvasTexture, PlaneGeometry, SRGBColorSpace,
  DynamicDrawUsage, Sprite, SpriteMaterial, Group, CylinderGeometry, ConeGeometry, Quaternion, ShaderMaterial } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { makeMats, buildRobot, MUZZLE, BALL_R } from './robot.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildField, FIELD } from './field.js';
import { buildHive } from './hive.js';

const TAU = Math.PI * 2, MAXREC = 16, TRAIL_PTS = 150;
const LOOK = {
  light: { bg: '#d3dae0', bgTop: '#a9b6c2', env: 0.62, hemi: 0.14, key: 4.1, fill: 0.3, rim: 1.0, exposure: 1.0, on: 0x00927a, ghost: 0x6a4be0, no: 0xb80f45, hold: 0x8f5500, off: 0x3c4650, hemiG: 0x8a949c },
  dark: { bg: '#1b2025', bgTop: '#0b0d10', env: 0.5, hemi: 0.14, key: 3.0, fill: 0.5, rim: 2.2, exposure: 1.0, on: 0x4fe3c1, ghost: 0xa793ff, no: 0xff7a9c, hold: 0xffc23d, off: 0xd3dbe0, hemiG: 0x3a4248 }
};
const HEADING = { right: 0, left: 180, toward: 90, away: 90 }, PARKED = 35;   // which way the chassis points, degrees from +x (the turret does the aiming)
const DEG = Math.PI / 180;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function create(canvas, opts) {
  opts = opts || {};
  const Core = opts.core, HV = Core.HIVE, G = Core.PHYS.g, DR = Core.PHYS.drag, GOAL = Core.GOAL;
  const coarse = window.matchMedia && window.matchMedia('(pointer:coarse)').matches;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve });
  let prCap = opts.pixelRatioCap || (coarse ? 1.5 : 2);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prCap));
  renderer.toneMapping = NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  const cam = new PerspectiveCamera(40, 1.1, 10, 1600);
  const pm = new PMREMGenerator(renderer), envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();

  const hemi = new HemisphereLight(0xffffff, 0x9aa3aa, 0.55); scene.add(hemi);
  const key = new DirectionalLight(0xfff6ea, 2.6); key.position.set(-60, 210, 60); key.target.position.set(66, 0, -50);
  const smap = coarse || opts.smallShadow ? 1024 : 2048;
  key.castShadow = true; key.shadow.mapSize.set(smap, smap); const scam = key.shadow.camera; scam.left = -96; scam.right = 96; scam.top = 92; scam.bottom = -92; scam.near = 60; scam.far = 560;
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.35; scene.add(key, key.target);
  const rim = new DirectionalLight(0xcfe0ff, 1.2); rim.position.set(80, 80, -230); rim.target.position.set(66, 12, -50); scene.add(rim, rim.target);
  const fill = new DirectionalLight(0xdfe9ff, 0.55); fill.position.set(240, 90, 60); fill.target.position.set(66, 0, -50); scene.add(fill, fill.target);

  const mats = makeMats();
  const field = buildField(mats, renderer.capabilities.getMaxAnisotropy()); scene.add(field.group);
  const hive = buildHive(HV, Core.POLY); scene.add(hive.group);
  const robot = buildRobot(mats); scene.add(robot);
  const R = robot.userData;
  // the CELL frames in field coordinates (x, y, z up): origin = bottom middle of the opening, u across, v up its plane, n out of the CELL
  const toField = v => [v.x, -v.z, v.y], dirField = v => [v.x, -v.z, v.y];
  const cells = hive.cells.map(c => ({ hive: c.hive, end: c.end, raised: c.raised, o: toField(c.origin), u: dirField(c.u), v: dirField(c.v), n: dirField(c.n) }));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const local = (c, x, y, z) => { const d = [x - c.o[0], y - c.o[1], z - c.o[2]]; return [dot(d, c.u), dot(d, c.v), -dot(d, c.n)]; };   // u, v, w (depth into the CELL)
  const world = (c, u, v, w) => [c.o[0] + c.u[0] * u + c.v[0] * v - c.n[0] * w, c.o[1] + c.u[1] * u + c.v[1] * v - c.n[1] * w, c.o[2] + c.u[2] * u + c.v[2] * v - c.n[2] * w];
  const vlocal = (c, x, y, z) => [dot([x, y, z], c.u), dot([x, y, z], c.v), -dot([x, y, z], c.n)];
  const vworld = (c, u, v, w) => [c.u[0] * u + c.v[0] * v - c.n[0] * w, c.u[1] * u + c.v[1] * v - c.n[1] * w, c.u[2] * u + c.v[2] * v - c.n[2] * w];
  const BODY = (() => { const o = hive.outerP.map(p => [p[0], p[1] - HV.v0]); o[0][1] = -1.68; o[1][1] = -1.68; return o; })();   // the CELL's outline, with the rails under the floor
  const POLY = Core.POLY, DEEP = HV.deep;
  const edgeDist = (P, u, v) => { let best = Infinity; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], ex = b[0] - a[0], ey = b[1] - a[1]; best = Math.min(best, (ex * (v - a[1]) - ey * (u - a[0])) / Math.hypot(ex, ey)); } return best; };
  const closestPoly = (P, u, v) => { let bd = Infinity, bu = u, bv = v; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], ex = b[0] - a[0], ey = b[1] - a[1], t = Math.max(0, Math.min(1, ((u - a[0]) * ex + (v - a[1]) * ey) / (ex * ex + ey * ey))), cu = a[0] + t * ex, cv = a[1] + t * ey, d = Math.hypot(u - cu, v - cv); if (d < bd) { bd = d; bu = cu; bv = cv; } } return [bu, bv, bd]; };

  /* contact shadow: a soft dark pad under the robot, so the wheels sit on the floor */
  const pad = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 8, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; const m = new Mesh(new PlaneGeometry(26, 26), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.renderOrder = 1; scene.add(m); return m; })();

  /* landing markers: where each ball went through the opening's plane (or where it came down): a ring for a ball that went in, a cross for a miss (shape, not just colour) */
  const glyph = kind => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.lineCap = 'round';
    const draw = (w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); if (kind === 'hit') g.arc(64, 64, 34, 0, Math.PI * 2); else { g.moveTo(30, 30); g.lineTo(98, 98); g.moveTo(98, 30); g.lineTo(30, 98); } g.stroke(); };
    draw(24, 'rgba(8,12,16,.92)'); draw(12, '#fff'); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t; };
  const glyphs = { hit: glyph('hit'), miss: glyph('miss') };
  const marks = []; for (let i = 0; i < 10; i++) { const m = new Sprite(new SpriteMaterial({ map: glyphs.hit, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.visible = false; m.renderOrder = 6; scene.add(m); marks.push({ spr: m, used: false }); }
  let markList = [];
  const wouldMarks = [0, 1, 2, 3].map(() => { const s = new Sprite(new SpriteMaterial({ map: glyphs.miss, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); s.visible = false; s.renderOrder = 6; scene.add(s); return s; });
  function addMark(r) {
    const free = marks.find(m => !m.used); if (!free) return; free.used = true;
    const c = r.b.cross; markList.push({ m: free, mode: r.mode, hit: r.hit, x: c ? c.x : r.apex[0], y: c ? c.y : r.apex[1], z: c ? c.z : r.apex[2], t0: now });
  }

  /* balls in the air and on the ground: one instanced mesh (the balls still in the hopper belong to the robot) */
  const ballMat = mats.ball.clone();
  const balls = new InstancedMesh(new SphereGeometry(BALL_R, 28, 18), ballMat, MAXREC); balls.castShadow = true; balls.receiveShadow = true; balls.frustumCulled = false; balls.instanceMatrix.setUsage(DynamicDrawUsage); balls.count = 0; scene.add(balls);

  /* trails: camera-facing ribbons, one dynamic mesh. Two ribbons per ball: a soft wide halo and a crisp core. */
  const SEGV = 6, CAP = MAXREC * 3 * TRAIL_PTS * SEGV;
  const tPos = new Float32Array(CAP * 3), tCol = new Float32Array(CAP * 4);
  const tGeo = new BufferGeometry(); tGeo.setAttribute('position', new BufferAttribute(tPos, 3).setUsage(DynamicDrawUsage)); tGeo.setAttribute('color', new BufferAttribute(tCol, 4).setUsage(DynamicDrawUsage)); tGeo.setDrawRange(0, 0);
  const trailMesh = new Mesh(tGeo, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false })); trailMesh.frustumCulled = false; trailMesh.renderOrder = 3; scene.add(trailMesh);

  /* state */
  let ghostOn = false, low = false, run = null, mode = 0, theme = 'light', persist = false, look = LOOK.light, loadFrac = -1;
  let would = [], pre = null, recs = new Map(), now = 0, wheelAngle = 0, flyAngle = 0, turretYaw = null, hoodNow = null, lastRobot = null, rpath = [], rpathT = 0, inCount = 0;
  const hits = [];
  const view = { az: 0, el: 0, dAz: 0, dEl: 0, home: { az: 0, el: 0 }, drag: false, close: null };   // az, el: how far the visitor has turned the view from the chosen one, degrees
  const dummy = new Object3D(), tmp = new Vector3();

  function resetTracking() { rpath = []; rpathT = 0; for (const k of markList) { k.m.used = false; k.m.spr.visible = false; } markList = []; recs = new Map(); would = []; now = 0; turretYaw = null; hoodNow = null; lastRobot = null; inCount = 0; loadFrac = -1; }
  /* a new pass. The same pass is also run to its end at once (pre): the feed has to start moving a ball a moment before it is released, so the picture must know which shots will be held */
  function setRun(r, glideIn) {
    run = r; resetTracking(); pre = Core.createRun({ lane: r.lane, rule: r.rule, seed: r.seed }); pre.finish(); wheelAngle = 0; frameLane();
    syncRobot(0); if (glideIn) { glide = 1.0; follow(0.016); } else follow(0); drawHopper();
  }

  /* ---- tracking of balls ---- */
  function observe(h) {
    now += h;
    rpathT += h; if (rpathT >= 0.03) { rpathT = 0; rpath.push(now, run.robot.x, run.robot.y); if (!persist && rpath.length > 3 * 40) rpath.splice(0, 3); }
    // a held shot: the ball stays in the hopper; a thin dotted line shows where it would have gone
    for (const s of run.shots) if (s.held[mode] && !would.some(w => w.k === s.k)) would.push({ k: s.k, path: s.would[mode].path, hit: s.would[mode].land.hit, t0: now });
    const live = new Set(run.balls);
    for (const r of recs.values()) r.age = now - r.t0;
    for (const b of run.balls) {
      if (b.mode !== mode && !(ghostOn && b.mode === 0)) continue;
      let r = recs.get(b);
      if (!r) { r = { b, mode: b.mode, k: b.k, pts: [], state: 'air', t0: now, lastPt: -1, hit: false, willHit: !!(pre && pre.shots[b.k] && pre.shots[b.k].land[b.mode] && pre.shots[b.k].land[b.mode].hit), apex: [b.x, b.y, b.z], ghost: b.mode !== mode, tailT: 0, rest: 0, inT: 0, slot: -1, vel: null }; recs.set(b, r); }
      if (b.z > r.apex[2]) r.apex = [b.x, b.y, b.z];
      r.x = b.x; r.y = b.y; r.z = b.z; r.vx = b.vx; r.vy = b.vy; r.vz = b.vz;
      if (now - r.lastPt >= 0.01 || r.lastPt < 0) { r.pts.push(b.x, b.z, -b.y); r.lastPt = now; }
    }
    for (const r of recs.values()) {
      if (r.state === 'air' && !live.has(r.b)) {   // went through the opening's plane (or hit the floor): the simulation is done with it
        const land = run.shots[r.k] && run.shots[r.k].land[r.mode]; r.hit = !!(land && land.hit);
        if (r.b.cross) r.pts.push(r.b.cross.x, r.b.cross.z, -r.b.cross.y);
        r.state = r.ghost ? 'gone' : 'tail'; r.tailT = 0; r.landAt = now; addMark(r);
        if (r.hit && !r.ghost) { r.slot = inCount++; hits.forEach(f => f(r.mode, r.k)); }
        if (!r.ghost) startTail(r);
      }
      if (r.state === 'tail') tail(r, h);
    }
  }

  /* ---- the ball after the plane: for show only. A ball that went in is held in the CELL (it settles at the back, on the floor, and stays: bounce-outs are not drawn);
         a ball that missed hits the rim, the CELLs, the frame or the floor and the walls and comes to rest. ---- */
  const FRAME_CAPS = (() => { const L = [], FW = HV.frameW / 2, FD = HV.frameD / 2, cx = HV.hx + HV.pitch / 2, cy = HV.hy; for (const sx of [-1, 1]) for (const sz of [-1, 1]) L.push([[cx + sx * (FW - 1.2), cy + sz * FD, 0.4], [cx + sx * (FW - 1.2), cy, HV.pivotZ], 0.9]); L.push([[cx - FW, cy, HV.pivotZ], [cx + FW, cy, HV.pivotZ], 0.85]); return L; })();
  function startTail(r) {
    r.vel = [r.b.vx, r.b.vy, r.b.vz];
    const c = cells[0], q = local(c, r.b.x, r.b.y, r.b.z);
    if (!r.hit) {   // a clip of the rim or the front of the CELL: the ball bounces off the face and comes back out (a miss, as the score says)
      if (q[2] > -1.0 && q[2] < 3 && edgeDist(BODY, q[0], q[1]) > -BALL_R) { const vn = -dot(r.vel, c.n); if (vn > 0) { const k = (1 + 0.38) * vn; r.vel = [r.vel[0] + c.n[0] * k, r.vel[1] + c.n[1] * k, r.vel[2] + c.n[2] * k]; const p = world(c, q[0], q[1], -0.4 - BALL_R * 0.2); r.x = p[0]; r.y = p[1]; r.z = p[2]; r.vx = r.vel[0] * 0.8; r.vy = r.vel[1] * 0.8; r.vz = r.vel[2] * 0.8; r.vel = [r.vx, r.vy, r.vz]; } }
    }
  }
  function collideBody(c, r) {   // a ball outside a CELL against its shell
    const q = local(c, r.x, r.y, r.z), u = q[0], v = q[1], w = q[2];
    const [cu, cv, d2] = closestPoly(BODY, u, v), inside = edgeDist(BODY, u, v) > 0, cw = Math.max(-0.6, Math.min(DEEP + 0.2, w));
    if (inside && w >= -0.6 && w <= DEEP + 0.2) return;     // in the opening: handled elsewhere
    const du = inside ? 0 : u - cu, dv = inside ? 0 : v - cv, dw = w - cw, dist = Math.hypot(du, dv, dw);
    if (dist >= BALL_R || dist < 1e-6) return;
    const n = [du / dist, dv / dist, dw / dist], pen = BALL_R - dist, p = world(c, u + n[0] * pen, v + n[1] * pen, w + n[2] * pen);
    const lv = vlocal(c, r.vel[0], r.vel[1], r.vel[2]), vn = lv[0] * n[0] + lv[1] * n[1] + lv[2] * n[2];
    r.x = p[0]; r.y = p[1]; r.z = p[2];
    if (vn < 0) { const k = (1 + 0.4) * vn, nl = [lv[0] - k * n[0], lv[1] - k * n[1], lv[2] - k * n[2]]; const wv = vworld(c, nl[0] * 0.92, nl[1] * 0.92, nl[2] * 0.92); r.vel = wv; }
  }
  function collideCap(cap, r) {
    const a = cap[0], b = cap[1], rad = cap[2] + BALL_R, ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [r.x - a[0], r.y - a[1], r.z - a[2]];
    const t = Math.max(0, Math.min(1, dot(ap, ab) / dot(ab, ab))), cp = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t], d = [r.x - cp[0], r.y - cp[1], r.z - cp[2]], dist = Math.hypot(d[0], d[1], d[2]);
    if (dist >= rad || dist < 1e-6) return;
    const n = [d[0] / dist, d[1] / dist, d[2] / dist], vn = dot(r.vel, n); r.x = cp[0] + n[0] * rad; r.y = cp[1] + n[1] * rad; r.z = cp[2] + n[2] * rad;
    if (vn < 0) r.vel = [r.vel[0] - 1.4 * vn * n[0], r.vel[1] - 1.4 * vn * n[1], r.vel[2] - 1.4 * vn * n[2]];
  }
  const SLOT_U = [-7.2, -2.4, 2.4, 7.2];
  function tail(r, h) {
    r.tailT += h;
    const n = Math.max(1, Math.round(h / 0.002)), dt = h / n;
    for (let i = 0; i < n; i++) {
      const v = r.vel, sp = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
      v[0] += -DR * sp * v[0] * dt; v[1] += -DR * sp * v[1] * dt; v[2] += (-G - DR * sp * v[2]) * dt;
      r.x += v[0] * dt; r.y += v[1] * dt; r.z += v[2] * dt;
      if (r.hit) { inCell(r, dt); continue; }
      for (const c of cells) collideBody(c, r);
      for (const cap of FRAME_CAPS) collideCap(cap, r);
      if (r.x < BALL_R) { r.x = BALL_R; v[0] = Math.abs(v[0]) * 0.4; } if (r.x > FIELD.w - BALL_R) { r.x = FIELD.w - BALL_R; v[0] = -Math.abs(v[0]) * 0.4; }
      if (r.y < BALL_R) { r.y = BALL_R; v[1] = Math.abs(v[1]) * 0.4; } if (r.y > FIELD.h - BALL_R) { r.y = FIELD.h - BALL_R; v[1] = -Math.abs(v[1]) * 0.4; }
      if (r.z <= BALL_R) { r.z = BALL_R; if (Math.abs(v[2]) > 14) { v[2] = -v[2] * 0.38; v[0] *= 0.82; v[1] *= 0.82; } else { v[2] = 0; v[0] *= 0.93; v[1] *= 0.93; r.grounded = true; } }
    }
    if (r.grounded && Math.hypot(r.vel[0], r.vel[1]) < 6) r.rest += h;
  }
  function inCell(r, dt) {
    const c = cells[0], q = local(c, r.x, r.y, r.z); let [u, v, w] = q, lv = vlocal(c, r.vel[0], r.vel[1], r.vel[2]); r.inT += dt;
    const e = 0.3, push = (nx, ny, d) => { if (d < BALL_R) { u += nx * (BALL_R - d); v += ny * (BALL_R - d); const vn = lv[0] * nx + lv[1] * ny; if (vn < 0) { lv[0] -= (1 + e) * vn * nx; lv[1] -= (1 + e) * vn * ny; lv[0] *= 0.97; lv[1] *= 0.97; lv[2] *= 0.97; } } };
    for (let it = 0; it < 2; it++) for (let i = 0; i < POLY.length; i++) { const a = POLY[i], b = POLY[(i + 1) % POLY.length], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey); push(-ey / l, ex / l, (ex * (v - a[1]) - ey * (u - a[0])) / l); }
    if (w > DEEP - BALL_R) { w = DEEP - BALL_R; if (lv[2] > 0) lv[2] = -e * lv[2]; }
    if (w < BALL_R && lv[2] < 0) { w = BALL_R; lv[2] = -e * lv[2]; }
    if (r.inT > 0.45) {   // settle: it rolls to the back and takes its place along the back wall
      const k = 1 - Math.exp(-dt / 0.1), tu = SLOT_U[r.slot % 4], tv = BALL_R + 0.02, tw = DEEP - BALL_R; u += (tu - u) * k; v += (tv - v) * k; w += (tw - w) * k; lv = [0, 0, 0]; r.grounded = true;
    }
    const p = world(c, u, v, w), vw = vworld(c, lv[0], lv[1], lv[2]); r.x = p[0]; r.y = p[1]; r.z = p[2]; r.vel = vw;
    if (r.inT > 0.8) r.rest += dt;
  }


  /* ---- the parked spot: what GhostShot hands back as s.x, s.y. A see-through violet robot stands there, an arrow on the floor runs from the real robot to it, and a thin line
     runs from it to the HIVE: the shot your own code then looks up and aims, as if parked there. It is always violet; amber is kept for shots the rule holds.
     Only the nearest surface of the ghost is drawn (a depth pass first), so it reads as one robot, not as a cloud, and the camera keeps it beside or behind the real one. ---- */
  const spot = new Group(); spot.visible = false; scene.add(spot);
  const ghostDepth = new MeshBasicMaterial({ colorWrite: false }), ghostSkin = new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new Color(0x6a4be0) }, a: { value: 1 } },
    vertexShader: 'varying vec3 n; varying vec3 v; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 c; uniform float a; varying vec3 n; varying vec3 v; void main(){ float f = 1.0 - abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(c, a * mix(0.3, 0.95, pow(f, 1.4))); }' });   // darker towards every edge, like glass
  const lineMat = new MeshBasicMaterial({ color: 0x6a4be0, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false });
  const ghostTurret = new Group(), ghostBody = []; spot.add(ghostTurret);
  for (const [kit, parent] of [[R.ghost.chassis, spot], [R.ghost.turret, ghostTurret]]) {
    const geo = mergeGeometries(kit.bag.by.ghost); geo.deleteAttribute('color');
    const d = new Mesh(geo, ghostDepth), s = new Mesh(geo, ghostSkin); d.renderOrder = 1.5; s.renderOrder = 1.6; parent.add(d, s); ghostBody.push(d, s);
  }
  const mkBar = (geo, order) => { const m = new Mesh(geo, lineMat); m.visible = false; m.renderOrder = order; scene.add(m); return m; };
  const linkBar = mkBar(new CylinderGeometry(0.55, 0.55, 1, 10), 1.4), linkTip = mkBar(new ConeGeometry(1.5, 3.6, 14), 1.4), aimBar = mkBar(new CylinderGeometry(0.15, 0.15, 1, 6), 2);
  const foot = (() => { const L = []; for (const s of [-1, 1]) { const g = new PlaneGeometry(18.6, 0.6); g.rotateX(-Math.PI / 2); g.translate(0, 0, s * 9); const h = new PlaneGeometry(0.6, 18.6); h.rotateX(-Math.PI / 2); h.translate(s * 9, 0, 0); L.push(g, h); } const f = new Mesh(mergeGeometries(L), lineMat); f.position.y = 0.14; f.renderOrder = 1.4; spot.add(f); return f; })();   // an 18 in square on the floor: shows at any speed
  const Y = new Vector3(0, 1, 0), va = new Vector3(), vb = new Vector3(), vd = new Vector3();
  function between(mesh, a, b) { vd.subVectors(b, a); const len = vd.length() || 1e-6; vd.normalize(); mesh.position.copy(a).addScaledVector(vd, len / 2); mesh.scale.set(1, len, 1); mesh.quaternion.setFromUnitVectors(Y, vd); }
  let spotA = 0, spotNow = null;
  /* ---- the ghost-bot story (docs-src/story.js) ---- the page says how far along it is (k); the ghost, its line, its ball and the memory of the miss are drawn from that.
     The real robot's ball is always the run's own ball (observe); nothing here moves it. */
  let story = null, K = { ghost: 0, row: 0, copy: 0, t: -1, shot: 0 };
  const mix = (a, b, f) => a + (b - a) * f;
  const gBall = new Mesh(new SphereGeometry(BALL_R, 24, 16), ghostSkin.clone()); gBall.visible = false; gBall.renderOrder = 4; gBall.frustumCulled = false; scene.add(gBall);
  const memMark = new Sprite(new SpriteMaterial({ map: glyphs.miss, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); memMark.visible = false; memMark.renderOrder = 5; scene.add(memMark);
  function storySpot() {
    const G = story.ghost, vis = !!G && K.ghost > 0.01; spot.visible = vis; linkBar.visible = linkTip.visible = false; aimBar.visible = vis && K.row > 0.02; gBall.visible = false;
    const c = look.ghost; for (const m of [ghostSkin, gBall.material]) { m.uniforms.c.value.set(c).convertLinearToSRGB(); m.uniforms.a.value = theme === 'dark' ? 1.4 : 1; } lineMat.color.set(c); lineMat.opacity = 0.85;
    if (!vis) { spotNow = null; spotA = 0; return; }
    const x = mix(story.me.ox, G.x, K.ghost), y = mix(story.me.oy, G.y, K.ghost); spotA = 1; spotNow = { x, y, dist: G.shift, inTable: story.on.why !== 'table' };
    ghostBody.forEach(b => { b.visible = G.shift > 11; });
    spot.position.set(x, 0, -y); spot.rotation.y = heading(); ghostTurret.scale.z = side; ghostTurret.rotation.y = wrap(mix(story.off.aim, story.on.aim, K.row) * DEG - heading());
    if (aimBar.visible) { va.set(x, MUZZLE.y, -y); vb.set(mix(x, GOAL.x, K.row), mix(MUZZLE.y, GOAL.z, K.row), -mix(y, GOAL.y, K.row)); between(aimBar, va, vb); }
    if (K.shot && K.t >= 0 && K.t < G.ball.T && !story.on.held) { const q = opts.ballAt(G.ball, K.t); gBall.position.set(q[0], q[2], -q[1]); gBall.visible = true; }
  }
  function syncSpot(dt) {
    if (story) { storySpot(); return; }
    const L = run && run.loop, rb = robotPose(); let want = 0;
    if (L && mode === 1 && loadFrac < 0) { const dist = Math.hypot(L.sx - rb.x, L.sy - rb.y); if (dist > 3) { want = 1; spotNow = { x: L.sx, y: L.sy, dist, inTable: L.inTable[1] || allFired() }; } }
    spotA = dt <= 0 ? want : spotA + (want - spotA) * (1 - Math.exp(-dt / 0.1)); if (spotA < 0.02 && !want) spotNow = null;
    const vis = spotA > 0.02 && !!spotNow; spot.visible = aimBar.visible = vis; linkBar.visible = linkTip.visible = vis && spotNow.dist > 20;
    if (!vis) return;
    ghostBody.forEach(b => { b.visible = spotNow.dist > 11; });       // closer than that it would stand inside the real robot: the square on the floor says it
    const c = look.ghost; ghostSkin.uniforms.c.value.set(c).convertLinearToSRGB(); lineMat.color.set(c); ghostSkin.uniforms.a.value = spotA; lineMat.opacity = 0.7 * spotA;
    spot.position.set(spotNow.x, 0, -spotNow.y); spot.rotation.y = heading(); ghostTurret.scale.z = side; ghostTurret.rotation.y = wrap(Math.atan2(GOAL.y - spotNow.y, GOAL.x - spotNow.x) - heading());
    va.set(rb.x, 0.8, -rb.y); vb.set(spotNow.x, 0.8, -spotNow.y); vd.subVectors(vb, va).normalize(); va.addScaledVector(vd, 9.5); vb.addScaledVector(vd, -12.5);
    if (linkBar.visible) { between(linkBar, va, vb); linkTip.position.copy(vb).addScaledVector(vd, 1.6); linkTip.quaternion.setFromUnitVectors(Y, vd); }
    va.set(spotNow.x, MUZZLE.y, -spotNow.y); vb.set(GOAL.x, GOAL.z, -GOAL.y); between(aimBar, va, vb);
  }
  const allFired = () => run.taken === run.total && run.tally[mode].held === 0;      // nothing left to hold: where the spot goes while the robot brakes no longer matters
  const heading = () => (run.lane.speed > 0 ? HEADING[run.lane.dirName] : PARKED) * DEG;

  /* ---- robot: pose, turret, hood, flywheel, hopper ---- */
  const FEED = Core.SHOT_DT;      // a ball takes this long from the rollers to the lip; the next one moves up in the same time
  function drawHopper() {
    const list = [], t = run ? run.t : 0;
    if (loadFrac >= 0) {   // refill: the balls that were fired drop in from the top, one after another
      const left = N - run.tally[mode].fired, gone = N - left;
      for (let i = 0; i < N; i++) { const p = i < left ? 1 : Math.max(0, Math.min(1, loadFrac * (gone + 0.4) - (i - left))), s0 = R.stackPos(i); list.push([s0[0], s0[1] + (1 - p) * 6, s0[2], p > 0 ? 0.25 + 0.75 * p : 0]); }
      R.setHopper(list); return;
    }
    const leaves = pre ? pre.shots.filter(s => !s.held[mode]).map(s => s.t) : [];                    // when each ball leaves, first to last
    const p = j => j < leaves.length ? Math.max(0, Math.min(1, (t - (leaves[j] - FEED)) / FEED)) : 0;   // how far ball j is along the path, 0 on the rollers, 1 at the lip
    for (let i = 0; i < N; i++) {
      if (!run || i < run.tally[mode].fired) { list.push(null); continue; }
      const pi = p(i); if (pi > 0) { list.push([...R.feedPos(pi * pi * (3 - pi) / 2, hoodNow == null ? 74 * DEG : hoodNow), 1]); continue; }
      let lvl = i; for (let j = 0; j < i; j++) lvl -= j < run.tally[mode].fired ? 1 : Math.min(1, p(j) * 1.6);
      list.push([...R.stackPos(lvl), 1]);
    }
    R.setHopper(list); let turns = 0; for (let j = 0; j < leaves.length; j++) turns += p(j); R.setFeed(turns * 3.9);   // 2.8 in of ball travel per shot
  }
  const N = Core.N_SHOTS, boardCount = () => run ? N - (loadFrac >= 0 ? Math.max(0, run.tally[mode].fired - Math.floor(loadFrac * (run.tally[mode].fired + 0.4) + 0.999)) : run.tally[mode].fired) : N;
  const ease = f => f * f * (3 - 2 * f);
  function robotPose() {   // while the hopper reloads the robot drives back to the start of its lane
    if (loadFrac < 0) return run.robot;
    const a = run.posAt(1e9), b = run.lane.start, e = ease(Math.min(1, loadFrac * 1.15));
    return { x: a[0] + (b[0] - a[0]) * e, y: a[1] + (b[1] - a[1]) * e };
  }
  function syncRobot(dt) {
    const rb = robotPose(), head = heading();
    if (lastRobot) wheelAngle -= ((rb.x - lastRobot.x) * Math.cos(head) + (rb.y - lastRobot.y) * Math.sin(head)) / R.WHEEL_R; lastRobot = { x: rb.x, y: rb.y };
    robot.position.set(rb.x, 0, -rb.y); robot.rotation.y = head; pad.position.x = rb.x; pad.position.z = -rb.y;
    R.setWheels(wheelAngle);
    const cm = story && mode === 1 ? { az: mix(story.off.aim, story.on.aim, K.copy) * DEG, elev: mix(story.off.hood, story.on.hood, K.copy) * DEG } : run.cmd[mode], az = cm.az, tgt = wrap(az - head);
    if (turretYaw === null || dt <= 0) turretYaw = tgt; else { const d = wrap(tgt - turretYaw); turretYaw += d * (1 - Math.exp(-dt / 0.05)); }
    R.setTurretYaw(turretYaw); R.setSide(side);
    if (hoodNow === null || dt <= 0) hoodNow = cm.elev; else hoodNow += (cm.elev - hoodNow) * (1 - Math.exp(-dt / 0.06));
    R.setHood(hoodNow);
    flyAngle += dt * 14; R.fly.rotation.z = -flyAngle;   // slower than life, so the turning shows
    drawHopper(); syncSpot(dt);
  }
  function advance(dt) {
    if (!run) return;
    let left = dt;
    while (left > 1e-9) { const h = Math.min(left, 0.004); run.step(h); observe(h); left -= h; }
    syncRobot(dt); follow(dt);
  }
  /* run the whole pass at once (still image, reduced motion, tests) */
  function fastForward(extra) {
    let guard = 0; while (!run.done && guard++ < 5000) { run.step(0.004); observe(0.004); }
    const keep = persist; for (let i = 0; i < Math.round((extra == null ? 2.2 : extra) / 0.004); i++) observe(0.004); persist = keep;
    syncRobot(0); follow(0);
  }
  function seek(t, keepGlide) { let guard = 0; while (run.t < t && guard++ < 20000) { run.step(0.004); observe(0.004); } syncRobot(0); if (keepGlide) { lastRobot = null; syncRobot(0); follow(0.016); rs.x = run.robot.x; rs.z = -run.robot.y; place(); } else follow(0); }

  /* ---- drawing of balls and trails ---- */
  function trailAlpha(r) {
    if (loadFrac >= 0) return Math.max(0, 1 - loadFrac * 6) * 0.9;
    if (persist || r.state === 'air') return r.state === 'air' ? 1 : 0.85;
    const since = now - r.landAt; return since < 1.4 ? 0.9 : Math.max(0.35, 0.9 - (since - 1.4) / 2.5);
  }
  const white = new Color(1, 1, 1);
  function drawBalls() {
    let n = 0;
    for (const r of recs.values()) {
      if (r.ghost && r.state !== 'air') continue;
      let sc = 1;
      if (!persist && r.state === 'tail' && !r.hit && r.rest > 0.6) sc = Math.max(0, 1 - (r.rest - 0.6) / 0.3);
      if (!persist && r.state === 'tail' && !r.hit && r.age > 3.4) sc = 0;
      if (sc <= 0 || n >= MAXREC) continue;
      dummy.position.set(r.x, r.z, -r.y); dummy.scale.setScalar(sc); dummy.rotation.set(r.x * 0.2, 0, r.y * 0.2); dummy.updateMatrix(); balls.setMatrixAt(n, dummy.matrix); balls.setColorAt(n, white); n++;
    }
    balls.count = n; balls.instanceMatrix.needsUpdate = true; if (balls.instanceColor) balls.instanceColor.needsUpdate = true;
  }
  const cOn = new Color(), cOff = new Color(), cNo = new Color(), cGhost = new Color();
  function drawTrails() {
    let v = 0; const eye = cam.position;
    { // speed streaks: thin pale lines trailing the robot at wheel height, so the drive reads even in one frame
      const n = rpath.length / 3, rb = run.robot;
      for (const [yy, w, amp] of [[2.4, 0.7, 0.8], [6.2, 0.55, 0.6]]) for (let i = 0; i < n; i++) {
        const t0 = rpath[i * 3], x0 = rpath[i * 3 + 1], z0 = -rpath[i * 3 + 2];
        const x1 = i + 1 < n ? rpath[i * 3 + 4] : rb.x, z1 = i + 1 < n ? -rpath[i * 3 + 5] : -rb.y; if (Math.abs(x1 - x0) + Math.abs(z1 - z0) < 1e-4) continue;
        const age = persist ? (n - i) / n : Math.min(1, (now - t0) / 0.7), al = (persist ? 0.45 * (1 - age) : amp * 0.7 * (1 - age)) * (look === LOOK.dark ? 0.8 : 1); if (al <= 0.01) continue;
        const sx = (x0 + x1) / 2, sz = (z0 + z1) / 2, tx = x1 - x0, tz = z1 - z0, vx = eye.x - sx, vy = eye.y - yy, vz = eye.z - sz;
        let rx = -tz * vy, ry = tz * vx - tx * vz, rz = tx * vy; const rl = Math.hypot(rx, ry, rz) || 1; rx = rx / rl * w; ry = ry / rl * w; rz = rz / rl * w;
        const k = v * 3, kc = v * 4;
        tPos.set([x0 - rx, yy - ry, z0 - rz, x0 + rx, yy + ry, z0 + rz, x1 + rx, yy + ry, z1 + rz, x0 - rx, yy - ry, z0 - rz, x1 + rx, yy + ry, z1 + rz, x1 - rx, yy - ry, z1 - rz], k);
        for (let q = 0; q < 6; q++) { tCol[kc + q * 4] = 1; tCol[kc + q * 4 + 1] = 1; tCol[kc + q * 4 + 2] = 1; tCol[kc + q * 4 + 3] = al; }
        v += 6; if (v + 6 > CAP) break;
      }
    }
    for (const r of recs.values()) {
      const ghost = r.ghost, dash = !r.willHit, col = dash ? cOff : cOn;
      const a0 = (persist ? trailAlpha(r) : trailAlpha(r)) * (ghost ? 0.9 : 1); if (a0 <= 0.01) continue;
      const P = r.pts.slice(); if (r.state === 'air') P.push(r.x, r.z, -r.y);
      const n = P.length / 3; if (n < 2) continue;
      const last = Math.max(0, n - TRAIL_PTS);
      for (let pass = (dash || low) ? 1 : 0; pass < 2; pass++) {
        const wMax = pass === 2 ? 0.8 : pass ? (dash ? 1.2 : 1.1) : 2.0, aMul = pass === 2 ? 0.25 : pass ? 1.0 : 0.25; let s = 0;
        for (let i = last; i < n - 1; i++) {
          const ax = P[i * 3], ay = pass === 2 ? 0.12 : P[i * 3 + 1], az = P[i * 3 + 2], bx = P[i * 3 + 3], by = pass === 2 ? 0.12 : P[i * 3 + 4], bz = P[i * 3 + 5];
          const tx = bx - ax, ty = by - ay, tz = bz - az, len = Math.hypot(tx, ty, tz) || 1e-6;
          const vx = eye.x - (ax + bx) / 2, vy = eye.y - (ay + by) / 2, vz = eye.z - (az + bz) / 2;
          let rx = ty * vz - tz * vy, ry = tz * vx - tx * vz, rz = tx * vy - ty * vx; if (pass === 2) { rx = -(bz - az); ry = 0; rz = bx - ax; } const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
          const u0 = (i - last) / (n - 1 - last), u1 = (i + 1 - last) / (n - 1 - last);
          const w0 = wMax * (0.35 + 0.65 * u0) / 2, w1 = wMax * (0.35 + 0.65 * u1) / 2;
          let al = Math.min(1, u1 * 2.6) * a0 * aMul;   // fades out towards the robot, so it does not read as a pole standing on the floor
          if (dash && pass === 1) { const ph = (s % 9); if (ph > 5.2) al = 0; }
          s += len;
          const k = v * 3, kc = v * 4;
          tPos.set([ax - rx * w0, ay - ry * w0, az - rz * w0, ax + rx * w0, ay + ry * w0, az + rz * w0, bx + rx * w1, by + ry * w1, bz + rz * w1,
            ax - rx * w0, ay - ry * w0, az - rz * w0, bx + rx * w1, by + ry * w1, bz + rz * w1, bx - rx * w1, by - ry * w1, bz - rz * w1], k);
          for (let q = 0; q < 6; q++) { const cr = pass === 2 ? 0.02 : col.r, cg = pass === 2 ? 0.03 : col.g, cb = pass === 2 ? 0.05 : col.b; tCol[kc + q * 4] = cr; tCol[kc + q * 4 + 1] = cg; tCol[kc + q * 4 + 2] = cb; tCol[kc + q * 4 + 3] = al; }
          v += 6; if (v + 6 > CAP) break;
        }
      }
    }
    for (const w of would) {   // held shots: dotted, thin, amber, drawn out as the ball would have flown
      const n = Math.min(w.path.length / 3, persist ? 1e9 : Math.floor((now - w.t0) / 0.012)), fade = loadFrac >= 0 ? Math.max(0, 1 - loadFrac * 6) : 1; if (n < 2 || fade <= 0) continue; let s = 0;
      for (let i = 0; i < n - 1; i++) {
        const ax = w.path[i * 3], ay = w.path[i * 3 + 2], az = -w.path[i * 3 + 1], bx = w.path[i * 3 + 3], by = w.path[i * 3 + 5], bz = -w.path[i * 3 + 4], tx = bx - ax, ty = by - ay, tz = bz - az, len = Math.hypot(tx, ty, tz); s += len;
        if (s % 4.4 > 1.5 || v + 6 > CAP) continue;
        const vx = eye.x - ax, vy = eye.y - ay, vz = eye.z - az; let rx = ty * vz - tz * vy, ry = tz * vx - tx * vz, rz = tx * vy - ty * vx; const q = 0.45 / (Math.hypot(rx, ry, rz) || 1); rx *= q; ry *= q; rz *= q;
        tPos.set([ax - rx, ay - ry, az - rz, ax + rx, ay + ry, az + rz, bx + rx, by + ry, bz + rz, ax - rx, ay - ry, az - rz, bx + rx, by + ry, bz + rz, bx - rx, by - ry, bz - rz], v * 3);
        for (let k = 0; k < 6; k++) tCol.set([cNo.r, cNo.g, cNo.b, 0.95 * fade], (v + k) * 4);
        v += 6;
      }
    }
    /* the story's own lines: the ghost's ball (violet, dashed) and the miss, kept as a faint grey memory while the second shot is told */
    const thin = (p, upto, w, col, al, on, off) => { const n = Math.min(p.length / 3 - 1, Math.floor(upto / 0.004)); let s = 0;
      for (let i = 0; i + 3 <= n; i += 3) {
        const ax = p[i * 3], ay = p[i * 3 + 2], az = -p[i * 3 + 1], bx = p[i * 3 + 9], by = p[i * 3 + 11], bz = -p[i * 3 + 10], tx = bx - ax, ty = by - ay, tz = bz - az; s += Math.hypot(tx, ty, tz);
        if (s % (on + off) > on || v + 6 > CAP) continue;
        const vx = eye.x - ax, vy = eye.y - ay, vz = eye.z - az; let rx = ty * vz - tz * vy, ry = tz * vx - tx * vz, rz = tx * vy - ty * vx; const q = w / 2 / (Math.hypot(rx, ry, rz) || 1); rx *= q; ry *= q; rz *= q;
        tPos.set([ax - rx, ay - ry, az - rz, ax + rx, ay + ry, az + rz, bx + rx, by + ry, bz + rz, ax - rx, ay - ry, az - rz, bx + rx, by + ry, bz + rz, bx - rx, by - ry, bz - rz], v * 3);
        for (let k = 0; k < 6; k++) tCol.set([col.r, col.g, col.b, al], (v + k) * 4); v += 6;
      } };
    memMark.visible = false;
    if (story && K.shot) {
      if (!story.off.held && !story.off.hit) { thin(story.off.ball.p, 9, 0.7, cOff, 0.5, 4, 4); const c = story.off.ball.cross; if (c) { memMark.visible = true; memMark.position.set(c.x, c.z + 1.5, -c.y); memMark.scale.setScalar(6.5); memMark.material.color.set(look.no); memMark.material.opacity = 0.7; } }
      if (story.ghost && !story.on.held && K.t >= 0) thin(story.ghost.ball.p, K.t, 0.9, cGhost, 0.95, 5, 3);
    }
    tGeo.setDrawRange(0, v); tGeo.attributes.position.needsUpdate = true; tGeo.attributes.color.needsUpdate = true;
  }

  /* ---- camera: over the robot's shoulder ----
     It stands behind the robot and to one side (the side it is driving away from, so the parked spot is beside or behind the robot, never in front of it) and looks past it at the raised
     CELL. The robot is close to the lens and the HIVE is behind it, so the robot is big. For a given direction of view the nearest place from which every point of content() is in the
     picture has a closed form (solve), so the camera is worked out afresh each frame. frameLane() picks the direction of view, once per pass, that makes the robot biggest.
     view.az, view.el: what the visitor added by dragging or with the arrow keys. ---- */
  const C = { side: [32, 38, 44, 50, 56, 62, 68, 74], wide: [14, 20, 26, 80, 86, 92, 98, 104], all: Array.from({ length: 46 }, (_, i) => i * 4), fov: 62, PX: 0.97, TOP: 0.97, BOT: 0.97, CARDS: 0.8, minY: 12, yaw: 0, pitch: 8 };
  let rs = { x: 72, z: -20 }, glide = 0, lastDt = 0.016, side = 1, wantGhost = 0, ghostK = 0;
  const cpos = new Vector3(), cdir = new Vector3(0, 0, -1), dpos = new Vector3(), ddir = new Vector3(), ctgt = new Vector3();
  const V = (x, y, z) => new Vector3(x, y, z);
  /* what must be in the picture with the robot at (x, z): the robot, the whole opening of the raised CELL with a little room, and the ghost when it is shown (k: 0 .. 1) */
  function content(x, z, k) {
    const c = cells[0], pts = [], bx = (cx, cz, r, h) => { for (const sx of [-r, r]) for (const sz of [-r, r]) pts.push(V(cx + sx, 0, cz + sz), V(cx + sx * 0.75, h, cz + sz * 0.75)); };
    bx(x, z, 9.4, 17.8);
    for (const [u, v] of POLY) pts.push(V(c.o[0] + c.u[0] * u + c.v[0] * v, c.o[2] + c.u[2] * u + c.v[2] * v, -(c.o[1] + c.u[1] * u + c.v[1] * v)));
    pts.push(V((x + GOAL.x) / 2, 67, (z - GOAL.y) / 2));                    // the top of the arcs
    if (story) { const G = story.ghost; if (G && k > 0.01) bx(x + (G.x - x) * k, z + (-G.y - z) * k, 9.4, 17.8); return pts; }   // the ghost stands still while your bot drives on
    const g = run.lane.speed * Core.FLIGHT * k; if (g > 3) bx(x + run.lane.dir[0] * g, z - run.lane.dir[1] * g, 9.4, 17.8);
    return pts;
  }
  const vR = new Vector3(), vU = new Vector3(), vD = new Vector3();
  function axes(yaw, pitch) { const a = yaw * DEG, b = pitch * DEG; vD.set(Math.sin(a) * Math.cos(b), -Math.sin(b), -Math.cos(a) * Math.cos(b)); vR.set(Math.cos(a), 0, Math.sin(a)); vU.crossVectors(vR, vD); }   // yaw 0 looks up the field; pitch > 0 looks down
  function solve(pts, yaw, pitch, out) {
    /* CARDS: with the story on, the robots stand clear of the cards under them */
    axes(yaw, pitch); const ty = Math.tan(C.fov * DEG / 2), tx = ty * (cam.aspect || 1) * C.PX, tu = ty * C.TOP, tb = ty * (story ? C.CARDS : C.BOT); let a = -1e9, b = -1e9, c = -1e9, d = -1e9;
    for (const p of pts) { const x = p.dot(vR), y = p.dot(vU), z = p.dot(vD); a = Math.max(a, x - tx * z); b = Math.max(b, -x - tx * z); c = Math.max(c, y - tu * z); d = Math.max(d, -y - tb * z); }
    const dx = -(a + b) / (2 * tx), dy = -(c + d) / (tu + tb), z = Math.min(dx, dy), x = ((a + tx * z) + (-b - tx * z)) / 2, y = ((c + tu * z) + (-d - tb * z)) / 2;
    out.set(0, 0, 0).addScaledVector(vR, x).addScaledVector(vU, y).addScaledVector(vD, z); return out;
  }
  /* how much of the picture's width a robot at (x, z) fills from there */
  function spanFrom(pos, x, z, top) { let lo = 1e9, hi = -1e9; const ty = Math.tan(C.fov * DEG / 2) * (cam.aspect || 1); for (const y of top ? [0, top] : [3]) for (const sx of [-8.3, 8.3]) for (const sz of [-8.3, 8.3]) { tmp.set(x + sx, y, z + sz).sub(pos); const q = tmp.dot(vR) / (tmp.dot(vD) * ty); lo = Math.min(lo, q); hi = Math.max(hi, q); } return [lo, hi]; }
  /* how much of the robot a ghost standing nearer the camera hides from there, 0 to 1 (with the story on: how much the two overlap, whichever is nearer, so that they read as two robots) */
  let ghostFront = false;
  function hiddenFrom(pos, x, z, r) { if (story) { const G = story.ghost; if (!G || story.ghost.shift < 11) return 0; const s = spanFrom(pos, G.x, -G.y, 17), far = Math.hypot(G.x - pos.x, 9 - pos.y, -G.y - pos.z) > Math.hypot(x - pos.x, 9 - pos.y, z - pos.z) + 0.5; r = spanFrom(pos, x, z, 17); ghostFront = !far; return Math.max(0, Math.min(r[1], s[1]) - Math.max(r[0], s[0])) / (r[1] - r[0]); } const g = run.lane.speed * Core.FLIGHT, gx = x + run.lane.dir[0] * g, gz = z - run.lane.dir[1] * g; if (g < 11 || !(story && g > 18) && Math.hypot(gx - pos.x, 9 - pos.y, gz - pos.z) >= Math.hypot(x - pos.x, 9 - pos.y, z - pos.z)) return 0; const s = spanFrom(pos, gx, gz); return Math.max(0, Math.min(r[1], s[1]) - Math.max(r[0], s[0])) / (r[1] - r[0]); }
  let frameKey = '';
  function frameLane() {
    const L = run.lane, at = L.at, fx = GOAL.x - at[0], fy = GOAL.y - at[1], fl = Math.hypot(fx, fy) || 1, lat = (L.dir[0] * fy - L.dir[1] * fx) / fl;     // lat > 0: driving to the right as seen from behind
    const s = lat > 0.25 ? -1 : lat < -0.25 ? 1 : (at[0] > GOAL.x + 12 ? 1 : -1), base = Math.atan2(fx, fy) / DEG, key = [at, L.speed, L.dirName, cam.aspect.toFixed(3), !!story].join();
    if (key === frameKey) return; frameKey = key; side = s; let best = -1, bestHid = 0;
    const look = (sides, offs, avoid) => { for (const sd of sides) for (const off of offs) for (let pitch = -12; pitch <= 24; pitch += 2) {
      let w = 1, y = 1e9, hid = 0; for (const t of [Core.SHOT_T0, run.tLast]) { const p = run.posAt(t); solve(content(p[0], -p[1], 1), base - sd * off, pitch, dpos); const r = spanFrom(dpos, p[0], -p[1]); w = Math.min(w, (r[1] - r[0]) / 2); y = Math.min(y, dpos.y); if (!story || t === Core.SHOT_T0) hid = Math.max(hid, hiddenFrom(dpos, p[0], -p[1], r)); }
      if (avoid && story && w < (L.speed <= 20 ? 0.31 : 0.265)) w *= 0.05;   // never by making your bot small
      if (avoid && hid > (story ? 0.06 : 0.1)) w *= story ? 0.7 * Math.exp(-6 * hid) * (ghostFront && hid > 0.09 ? 0.1 : 1) : 0.2 * (1 - hid);
      if (y < C.minY) continue; if (w > best) { best = w; bestHid = hid; side = sd; C.yaw = base - sd * off; C.pitch = pitch; }
    } };
    look([s], C.side, false); if (story ? bestHid > 0.06 || best < 0.3 : bestHid > 0.1) { best = -1; look([s, -s], story ? C.all : C.side.concat(C.wide), true); }   // (this estimate reads up to 0.12 low: it takes the robot for a box). The ghost would hide the robot: try both sides and wider angles, and avoid that
  }
  function place() {
    if (view.close) { const k = view.close, ce = Math.cos(k.el * DEG), se = Math.sin(k.el * DEG), a = k.az * DEG;
      ctgt.set(k.x, k.ty, k.z); cam.position.set(k.x + k.dist * Math.sin(a) * ce, k.ty + k.dist * se, k.z + k.dist * Math.cos(a) * ce); cam.lookAt(ctgt); cam.updateMatrixWorld(); return; }
    if (!run) return;
    solve(content(rs.x, rs.z, ghostK), C.yaw - view.az, C.pitch + view.el, dpos); ddir.copy(vD);
    if (dpos.y < 3) dpos.y = 3;
    if (glide > 0) { const f = 1 - Math.exp(-lastDt / 0.2); cpos.lerp(dpos, f); cdir.lerp(ddir, f).normalize(); } else { cpos.copy(dpos); cdir.copy(ddir); }
    cam.position.copy(cpos); cam.lookAt(ctgt.copy(cpos).add(cdir)); cam.updateMatrixWorld();
  }
  function follow(dt) {
    if (!run) return; lastDt = dt > 0 ? dt : 0.016;
    const rp = robotPose(), tx = rp.x, tz = -rp.y; wantGhost = story ? (story.ghost ? 1 : 0) : mode === 1 ? 1 : 0;   // the story keeps room for the ghost from the start, so the camera never jumps
    if (dt > 0) { const f = 1 - Math.exp(-dt / 0.08); rs.x += (tx - rs.x) * f; rs.z += (tz - rs.z) * f; ghostK += (wantGhost - ghostK) * (1 - Math.exp(-dt / 0.15)); } else { rs.x = tx; rs.z = tz; ghostK = wantGhost; }
    if (glide > 0) glide = Math.max(0, glide - dt);
    place();
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, prCap));
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = C.fov; cam.updateProjectionMatrix(); if (run) { frameLane(); syncRobot(0); follow(0); }
  }

  /* ---- orbit: drag with a pointer, arrow keys on the focused canvas. Vertical touch moves scroll the page (touch-action: pan-y). ---- */
  let px = 0, py = 0, pid = -1, moved = 0;
  canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; pid = e.pointerId; px = e.clientX; py = e.clientY; moved = 0; view.drag = true; view.dAz = view.dEl = 0; try { canvas.setPointerCapture(pid); } catch (x) { /* ignore */ } opts.wake && opts.wake(); });
  canvas.addEventListener('pointermove', e => {
    if (!view.drag || e.pointerId !== pid) return;
    const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    view.az -= dx * 0.35; if (e.pointerType === 'mouse') view.el += dy * 0.25; view.dAz = -dx * 0.35; view.dEl = e.pointerType === 'mouse' ? dy * 0.25 : 0; clampView(); place(); opts.wake && opts.wake();
  });
  const endDrag = e => { if (e.pointerId === pid) { view.drag = false; pid = -1; if (opts.reduced) view.dAz = view.dEl = 0; opts.wake && opts.wake(); } };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('dblclick', () => { resetView(); opts.wake && opts.wake(); });
  canvas.addEventListener('keydown', e => {
    const k = e.key, st = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 4], ArrowDown: [0, -4] }[k];
    if (st) { view.az += st[0]; view.el += st[1]; clampView(); place(); e.preventDefault(); opts.wake && opts.wake(); }
    else if (k === 'Home' || k === 'Escape') { resetView(); e.preventDefault(); opts.wake && opts.wake(); }
  });
  function clampView() { view.az = Math.max(-150, Math.min(150, view.az)); view.el = Math.max(-10, Math.min(55, view.el)); }
  function resetView() { view.az = view.home.az; view.el = view.home.el; view.dAz = view.dEl = 0; place(); }
  function inertia(dt) { if (view.drag || (Math.abs(view.dAz) < 0.02 && Math.abs(view.dEl) < 0.02)) return false; const f = Math.exp(-dt / 0.25); view.dAz *= f; view.dEl *= f; view.az += view.dAz * Math.min(dt * 60, 3); view.el += view.dEl * Math.min(dt * 60, 3); clampView(); place(); return true; }

  /* ---- theme ---- */
  let bgTex = null; const envBase = new Map();
  function applyEnv() {
    scene.traverse(o => { const ms = o.material ? [].concat(o.material) : []; for (const m of ms) if (m.isMeshStandardMaterial) { if (!envBase.has(m)) envBase.set(m, m.envMapIntensity); m.envMap = envTex; m.envMapIntensity = envBase.get(m) * look.env; m.needsUpdate = true; } });
  }
  function setTheme(name) {
    theme = name === 'dark' ? 'dark' : 'light'; look = LOOK[theme]; field.setTheme(theme);
    { const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, look.bgTop); gr.addColorStop(0.55, look.bg); gr.addColorStop(1, look.bg); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
      if (bgTex) bgTex.dispose(); bgTex = new CanvasTexture(c); bgTex.colorSpace = SRGBColorSpace; scene.background = bgTex; }
    scene.fog = new Fog(new Color(look.bg), 55, 340);
    applyEnv(); hemi.intensity = look.hemi; hemi.groundColor.set(look.hemiG); key.intensity = look.key; fill.intensity = look.fill; rim.intensity = look.rim; renderer.toneMappingExposure = look.exposure;
    cOn.set(look.on); cOff.set(look.off); cNo.set(look.hold); cGhost.set(look.ghost); mats.metal.color.set(theme === 'dark' ? 0xffffff : 0xf2f4f6);
    ballMat.emissive.set(0x3a2a00); ballMat.emissiveIntensity = theme === 'dark' ? 0.3 : 0.1; mats.ball.emissive.set(0x3a2a00); mats.ball.emissiveIntensity = theme === 'dark' ? 0.3 : 0.1;
  }

  function drawMarks() {
    for (const k of markList) {
      const age = now - k.t0, sp = k.m.spr, ghost = k.mode !== mode;
      let a = loadFrac >= 0 ? Math.max(0, 1 - loadFrac * 6) : 1, pop = persist ? 1 : Math.min(1, age / 0.14), sz = (k.hit ? 6.5 : 9) * (ghost ? 0.8 : 1) * (0.4 + 0.6 * (1 - Math.pow(1 - pop, 3)));
      if (!persist) sz *= 1 + 0.12 * Math.max(0, 1 - age / 0.4);
      if (a <= 0 || (ghost && !ghostOn)) { sp.visible = false; continue; }
      sp.visible = true; sp.material.map = k.hit ? glyphs.hit : glyphs.miss; if (k.hit) sp.material.color.copy(cOn); else sp.material.color.set(look.no); sp.material.opacity = a;
      sp.position.set(k.x, k.z + 1.5, -k.y); sp.scale.set(sz, sz, 1);
    }
    wouldMarks.forEach((sp, i) => {   // the end of a held shot's dotted line: a small cross or ring
      const w = would[i], shown = w && loadFrac < 0 && (persist || now - w.t0 > 0.012 * w.path.length / 3); sp.visible = !!shown; if (!shown) return;
      const n = w.path.length; sp.material.map = w.hit ? glyphs.hit : glyphs.miss; sp.material.color.copy(cNo); sp.position.set(w.path[n - 3], w.path[n - 1] + 1, -w.path[n - 2]); sp.scale.setScalar(4.6);
    });
  }
  function render() {
    if (!run) return;
    drawBalls(); drawTrails(); drawMarks();
    renderer.render(scene, cam);
  }
  function busy(dt) { return inertia(dt || 0.016) || (recs.size > 0 && !persist && !story) || (story ? glide > 0 : mode === 1 ? spotA < 0.98 && !!spotNow : spotA > 0.02); }
  function info() { const i = renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, pixelRatio: renderer.getPixelRatio(), width: canvas.width, height: canvas.height, shadowMap: smap }; }
  function setPixelRatioCap(c) { prCap = c; resize(); }
  /* last resort on a slow device: hard-edged shadows, no halo around the trails */
  function setLowQuality(on) { low = !!on; renderer.shadowMap.type = low ? BasicShadowMap : PCFSoftShadowMap; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(x => { x.needsUpdate = true; }); }); }

  setTheme(opts.dark ? 'dark' : 'light');
  return {
    setRun, N, setMode: (m, quiet) => { mode = m; if (run && !quiet) syncRobot(0); }, pose: () => robotPose(), get mode() { return mode; }, advance, fastForward, seek, render, resize, setTheme, busy, info, setPixelRatioCap, setLowQuality,
    setPersist: p => { persist = !!p; }, setGhost: g => { ghostOn = !!g; }, view, resetView, setView: (az, el) => { view.az = az; view.el = el; clampView(); place(); },
    setStory: (s, k) => { story = s; if (k) K = k; }, setK: k => { K = k; }, ghostBall: () => gBall.visible ? gBall.position.toArray() : null,
    /* time stands still: the run is not advanced, only the turret, the ghost and the camera follow */
    hold: dt => { syncRobot(0); follow(dt); },
    setReload: f => { loadFrac = f; syncRobot(0.016); follow(0.016); drawHopper(); }, boardCount, drawHopper,
    onHit: f => hits.push(f), debugRecs: () => [...recs.values()].map(r => ({ mode: r.mode, k: r.k, p0: r.pts.slice(0, 3), state: r.state, hit: r.hit, x: r.x, y: r.y, z: r.z, ghost: r.ghost })), get theme() { return theme; }, renderer, camera: cam, scene, robot, hive, cells, get now() { return now; },
    crosses: () => { drawMarks(); return markList.filter(k => !k.hit && k.m.spr.visible).length; }, rings: () => { drawMarks(); return markList.filter(k => k.hit && k.m.spr.visible).length; }, spotInfo: () => spotNow && { x: spotNow.x, y: spotNow.y, dist: spotNow.dist, inTable: spotNow.inTable, alpha: spotA, visible: spot.visible }, spotObject: spot, closeUp: (az, el, dist, ty, at) => { const p = at || [run.robot.x, 0, -run.robot.y]; view.close = { x: p[0], z: p[2], ty: ty == null ? 12 : ty, dist: dist || 50, az: az == null ? 38 : az, el: el == null ? 24 : el }; place(); },
    endCloseUp: () => { view.close = null; follow(0); },
    hoodAngle: () => hoodNow * 180 / Math.PI, turretYawDeg: () => turretYaw * 180 / Math.PI, headingDeg: () => heading() / DEG, wouldShown: () => { drawMarks(); return wouldMarks.filter(s => s.visible).length; },
    /* where the page's text labels go: canvas pixels of the HIVE's raised CELL, the parked spot and the robot */
    anchors: () => { const w = canvas.clientWidth, h = canvas.clientHeight, at = (x, y, z) => { tmp.set(x, y, z).project(cam); return [(tmp.x + 1) / 2 * w, (1 - tmp.y) / 2 * h]; }, o = cells[0];
      return { miss: story && K.shot && !story.off.held && !story.off.hit && story.off.ball.cross ? at(story.off.ball.cross.x, story.off.ball.cross.z + 1.5, -story.off.ball.cross.y) : null, me: at(robotPose().x, 0, -robotPose().y), hive: at(o.o[0], o.o[2], -o.o[1]), spot: spot.visible && spotNow ? at(spotNow.x, 19.5, -spotNow.y) : null, spotFloor: spot.visible && spotNow ? at(spotNow.x, 0, -spotNow.y) : null,
        held: (() => { const l = would[0]; if (!l || loadFrac >= 0) return null; const n = l.path.length / 3, i = Math.floor(n * 0.3), p = l.path; return persist || now - l.t0 > 0.012 * i ? at(p[i * 3], p[i * 3 + 2], -p[i * 3 + 1]) : null; })() }; },   // held: a point on the first dotted path, for its label
    camera2: () => ({ yaw: C.yaw, pitch: C.pitch, side, pos: cam.position.toArray() }), tune: o => { Object.assign(C, o); frameKey = ''; resize(); },
    /* how much of the frame the robot fills: projects its real vertices (wheels included) and returns the width and height as a share of the canvas */
    measure: () => { cam.updateMatrixWorld(); robot.updateMatrixWorld(true); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; const v = new Vector3();
      const add = (pos, mw) => { for (let i = 0; i < pos.count; i += 3) { v.fromBufferAttribute(pos, i).applyMatrix4(mw).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } };
      robot.traverse(o => { if (!o.isMesh || o === R.hopper) return; if (!o.isInstancedMesh) { add(o.geometry.attributes.position, o.matrixWorld); return; } const im = new Matrix4(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); add(o.geometry.attributes.position, im.premultiply(o.matrixWorld)); } });
      return { robotW: (x1 - x0) / 2, robotH: (y1 - y0) / 2, robot: [x0, x1, y0, y1] }; },
    dispose: () => { renderer.dispose(); }
  };
}
