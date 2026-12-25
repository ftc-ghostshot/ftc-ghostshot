// The shooter of the generic robot: an original design, modelled in code (inches; x forward, y up, z right).
//   - a turntable: a ring gear (60 teeth) on the chassis deck, turned by a pinion on a motor fixed to the chassis;
//   - on it a flywheel, and a curved hood behind and under the wheel. The hood turns about the wheel's axle: a servo pinion drives the rack on its edge. The ball leaves at the
//     hood's top edge (the white lip), tangent to the wheel, so moving the lip changes the launch angle;
//   - an open four-ball hopper in front: three balls stacked, the fourth on three driven feed rollers. They push it back under the wheel; it is pinched between wheel and hood, goes up
//     round the back of the wheel and leaves at the lip; the others drop one place.
// Nothing here is traced from a team's robot; do not paste team CAD or mesh data into this repo.
import { Group, Mesh, InstancedMesh, SphereGeometry, Vector3, DynamicDrawUsage } from 'three';
import { Kit, box, brick, cyl, torus, rrect, hole, plate, deckPlate, rod, sector } from './geo.js';
import { PAINT, ghostParts } from './robot.js';

const PI = Math.PI, DEG = PI / 180;

export function buildTurret(root, mats, K) {
  const { _o, setWheels, WHEEL_R, wheelMeshes, MUZZLE, HOOD_REF, BALL_R, DECK } = K;
  /* The flywheel axle F sits so that at the middle hood angle the ball leaves on the turret axis, 12 in up: the simulation's launch point.
     A lip at angle (90 + e) degrees from +x sends the ball out e degrees above horizontal. RB: the ball's path round the axle; RI: the hood's inner face. */
  const RW = 2.0, RB = 3.2, RI = 4.55, RO = 4.75, LIP = (90 + HOOD_REF) * DEG, ARC = 108 * DEG;
  const F = { x: MUZZLE.x - RB * Math.cos(LIP), y: MUZZLE.y - RB * Math.sin(LIP) }, ENTRY = 266 * DEG;
  const add = (kit, parent) => { for (const m of kit.build(mats)) parent.add(m); };

  /* ---- turntable ---- */
  const turret = new Group(); turret.name = 'turret'; root.add(turret);
  const T = new Kit(PAINT), RG = 5.35, TEETH = 60, BASE = DECK + 1.35;
  T.add('dark', cyl(4.9, 0.3, 'y', 56), [0, DECK + 0.15, 0]);                        // the bearing it runs on
  T.add('alu', cyl(RG, 0.62, 'y', 72), [0, DECK + 0.62, 0]);
  for (let k = 0; k < TEETH; k++) { const a = k / TEETH * 2 * PI; T.add('alu', brick(0.42, 0.62, 0.3), [(RG + 0.16) * Math.cos(a), DECK + 0.62, -(RG + 0.16) * Math.sin(a)], [0, a, 0]); }
  T.add('dark', cyl(RG - 0.25, 0.08, 'y', 56), [0, DECK + 0.96, 0]);
  T.add('hood', brick(1.5, 0.12, 0.34), [RG - 0.55, DECK + 0.99, 0]);                 // the mark that shows where the turret points
  { const sh = rrect(13.2, 6.4, 1.2); for (const [a, b] of [[-5.2, 2.1], [-5.2, -2.1], [-2.6, 2.3], [-2.6, -2.3], [5.4, 2.4], [5.4, -2.4]]) hole(sh, a, b, 0.42, 12); T.add('dark', deckPlate(sh, 0.24, 0.04), [2.1, BASE - 0.12, 0]); }

  /* the pinion and its motor are fixed to the chassis; the pinion spins as the turret turns */
  const pinion = new Group(), PR = RG + 0.16 + 0.72, PA = 135 * DEG; root.add(pinion);
  const pins = [1, -1].map(s => { const p = new Group(), P = new Kit(PAINT); p.position.set(PR * Math.cos(PA), DECK + 0.62, -s * PR * Math.sin(PA));
    P.add('brass', cyl(0.55, 0.7, 'y', 16)); for (let k = 0; k < 10; k++) { const a = k / 10 * 2 * PI; P.add('brass', brick(0.34, 0.7, 0.24), [0.66 * Math.cos(a), 0, -0.66 * Math.sin(a)], [0, a, 0]); } P.add('dark', cyl(0.24, 0.25, 'y', 8), [0, 0.45, 0]); P.add('dark', cyl(1.05, 0.22, 'y', 24), [0, -0.51, 0]);
    add(P, p); pinion.add(p); return p; });

  /* ---- the fixed part of the shooter: what holds the axle, the flywheel's motor, the feed ---- */
  const S = new Kit(PAINT), ZA = 2.75;
  const Q0 = [6.15, 8.05], HX = 7.1, FLOOR = Q0[1] - BALL_R, RR = 0.72, ROLL = [4.35, 6.05, 7.75];
  // far side: a full A-frame with the bearing and the motor. The near end of the axle hangs from a bridge over the wheel, so nothing stands between the feed and the wheel
  for (const [bx, w] of [[6.2, 0.9], [0.4, 0.9]]) { const dx = F.x - bx, dy = F.y - BASE, len = Math.hypot(dx, dy); S.add('alu', box(len, w, 0.24, 0.06), [(F.x + bx) / 2, (F.y + BASE) / 2, -ZA], [0, 0, Math.atan2(dy, dx)]); }
  S.add('alu', box(7.4, 0.8, 0.3, 0.06), [3.3, BASE + 0.35, -ZA]);
  { const top = [F.x + 0.95, 14.35], dx = top[0] - F.x, dy = top[1] - F.y, len = Math.hypot(dx, dy);
    for (const sz of [-1, 1]) S.add('alu', box(len + 0.5, 0.8, 0.24, 0.06), [F.x + dx / 2, F.y + dy / 2, sz * ZA], [0, 0, Math.atan2(dy, dx)]);
    S.add('alu', box(0.75, 0.5, 2 * ZA + 0.24, 0.08), [top[0], top[1], 0]); }
  S.add('dark', cyl(0.5, 1.3, 'z', 16), [7.75, FLOOR - RR, 2.85]); S.add('brass', cyl(0.52, 0.16, 'z', 16), [7.75, FLOOR - RR, 2.3]);   // the feed's own small motor
  for (const sz of [-1, 1]) { S.add('alu', cyl(0.72, 0.26, 'z', 24), [F.x, F.y, sz * ZA]); S.add('dark', cyl(0.36, 0.34, 'z', 16), [F.x, F.y, sz * ZA]); }
  S.add('steel', cyl(0.16, 5.8, 'z', 10), [F.x, F.y, 0]);
  S.add('dark', cyl(1.0, 2.6, 'z', 22), [F.x, F.y, -4.25]); S.add('brass', cyl(1.02, 0.18, 'z', 22), [F.x, F.y, -3.05]);
  for (const sz of [-1, 1]) { S.add('alu', box(4.9, 0.34, 0.16, 0.05), [6.05, FLOOR - RR, sz * 2.12]); for (const x of [4.0, 8.0]) S.add('alu', box(0.34, FLOOR - RR - BASE, 0.16, 0.04), [x, (FLOOR - RR + BASE) / 2, sz * 2.12]); }
  // the hood's servo and bracket
  const SA = 222 * DEG, RS = RO + 0.88 + 0.5, SV = [F.x + RS * Math.cos(SA), F.y + RS * Math.sin(SA)], ZR = 2.02;
  S.add('dark', box(1.7, 1.2, 1.2, 0.12), [SV[0] - 0.3, SV[1] - 0.2, ZR - 1.1]); S.add('alu', box(1.9, 0.9, 1.4, 0.08), [SV[0] - 0.3, (SV[1] - 0.8 + BASE) / 2, ZR - 1.1]);

  /* ---- hopper: four corner rails and three collars, no walls, so every ball shows ---- */
  const topY = 17.45;
  for (const [px, pz] of [[1.55, 1.3], [1.55, -1.3], [-1.38, 1.66], [-1.38, -1.66]]) S.add('steel', rod([HX + px, BASE, pz], [HX + px, topY, pz], 0.17, 8));
  for (const y of [9.55, 14.9, topY]) { for (const sz of [-1, 1]) S.add('alu', rod([HX - 1.38, y, sz * 1.66], [HX + 1.55, y, sz * 1.3], 0.13, 8)); S.add('alu', rod([HX + 1.55, y, -1.3], [HX + 1.55, y, 1.3], 0.13, 8)); if (y > 10) S.add('alu', rod([HX - 1.38, y, -1.66], [HX - 1.38, y, 1.66], 0.13, 8)); }
  S.add('dark', box(3.4, 0.3, 4.0, 0.08), [HX + 0.1, BASE + 0.15, 0]);
  add(T, turret); add(S, turret);

  /* ---- the feed: three driven rollers under the first ball. They turn only while a ball is on its way to the wheel ---- */
  const rollers = ROLL.map(x => { const r = new Group(), P = new Kit(PAINT); r.position.set(x, FLOOR - RR, 0); P.add('alu', cyl(RR, 3.6, 'z', 20)); for (const z of [-1.0, 0, 1.0]) P.add('grip', cyl(RR + 0.05, 0.4, 'z', 20), [0, 0, z]); for (const z of [-1.82, 1.82]) P.add('white', brick(0.9, 0.2, 0.04), [0, 0, z]); add(P, r); turret.add(r); return r; });
  const setFeed = turn => { for (const r of rollers) r.rotation.z = turn; };

  /* ---- flywheel (spins) ---- */
  const fly = new Group(); fly.position.set(F.x, F.y, 0); turret.add(fly);
  { const W = new Kit(PAINT); W.add('grip', cyl(RW, 1.7, 'z', 44));
    for (const z of [-0.9, 0.9]) { const sh = rrect(RW * 1.74, RW * 1.74, RW * 0.87); hole(sh, 0, 0, 0.3, 12); for (let k = 0; k < 5; k++) hole(sh, 1.02 * Math.cos(k * 2 * PI / 5), 1.02 * Math.sin(k * 2 * PI / 5), 0.42, 14); W.add('alu', plate(sh, 0.14, 0.02), [0, 0, z]); W.add('white', brick(1.1, 0.24, 0.04), [0.95 * Math.cos(PI / 5), 0.95 * Math.sin(PI / 5), z * 1.1], [0, 0, PI / 5]); }
    add(W, fly); }

  /* ---- hood: a bent sheet round the back and the underside of the wheel, between two ribs, on arms from the axle. Drawn for HOOD_REF, turned about the axle ---- */
  const hood = new Group(); hood.position.set(F.x, F.y, 0); turret.add(hood);
  { const H = new Kit(PAINT), A1 = LIP + ARC;
    for (const sz of [-1, 1]) {
      H.add('hood', plate(sector(RI - 0.08, RO + 0.62, LIP - 0.03, A1, 36), 0.26, 0.03), [0, 0, sz * 1.75]);
      for (const a of sz < 0 ? [LIP + 14 * DEG, A1 - 26 * DEG] : [LIP + 14 * DEG]) H.add('hood', box(RI - 0.5, 0.28, 0.2, 0.05), [(RI + 0.4) / 2 * Math.cos(a), (RI + 0.4) / 2 * Math.sin(a), sz * (1.75 + 0.27)], [0, 0, a]);
      H.add('hood', cyl(0.62, 0.22, 'z', 20), [0, 0, sz * (1.75 + 0.27)]);
    }
    for (let k = 0; k <= 4; k++) { const a = LIP + 0.03 + (A1 - LIP - 0.06) * k / 4; if (k) H.add('hood', brick(0.2, 0.42, 3.4), [(RO + 0.12) * Math.cos(a), (RO + 0.12) * Math.sin(a), 0], [0, 0, a]); }
    H.add('white', box(0.62, 0.3, 3.9, 0.06), [(RI + 0.2) * Math.cos(LIP), (RI + 0.2) * Math.sin(LIP), 0], [0, 0, LIP]);           // the lip: the edge the ball leaves from
    for (let k = 0; k < 20; k++) { const a = LIP + (18 + k * 4.2) * DEG; H.add('steel', brick(0.34, 0.2, 0.3), [(RO + 0.75) * Math.cos(a), (RO + 0.75) * Math.sin(a), 1.75], [0, 0, a]); }   // the rack the servo drives
    add(H, hood);
    const sheet = new Mesh(plate(sector(RI, RO, LIP, A1, 36), 3.3, 0), mats.sheet); sheet.renderOrder = 2; sheet.castShadow = true; hood.add(sheet); }
  const servo = new Group(); servo.position.set(SV[0], SV[1], 1.75); turret.add(servo);
  { const P = new Kit(PAINT); P.add('brass', cyl(0.42, 0.4, 'z', 14)); for (let k = 0; k < 9; k++) { const a = k / 9 * 2 * PI; P.add('brass', brick(0.26, 0.2, 0.4), [0.5 * Math.cos(a), 0.5 * Math.sin(a), 0], [0, 0, a]); } add(P, servo); }
  const setHood = elev => { hood.rotation.z = elev - HOOD_REF * DEG; servo.rotation.z = -(elev - HOOD_REF * DEG) * (RO + 0.88) / 0.5; };
  setHood(HOOD_REF * DEG);

  /* ---- where balls wait, and the path of a ball that is fired: s = 0 on the rollers, s = 1 at the lip ---- */
  const SLOTS = [[Q0[0], Q0[1], 0]]; { const dy = Math.sqrt(4 * BALL_R * BALL_R - (HX - Q0[0]) ** 2); for (let i = 0; i < 3; i++) SLOTS.push([HX, Q0[1] + dy + i * 2 * BALL_R, 0]); }
  const stackPos = lvl => { const i = Math.max(0, Math.min(3, lvl)), a = SLOTS[Math.floor(i)], b = SLOTS[Math.min(3, Math.floor(i) + 1)], f = i - Math.floor(i); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 0]; };
  const E0 = [F.x + RB * Math.cos(ENTRY), F.y + RB * Math.sin(ENTRY)];
  const feedPos = (p, elev) => {
    const l1 = Math.hypot(Q0[0] - E0[0], Q0[1] - E0[1]), l2 = RB * (ENTRY - (90 * DEG + elev)), d = p * (l1 + l2);
    if (d <= l1) { const q = d / l1; return [Q0[0] + (E0[0] - Q0[0]) * q, Q0[1] + (E0[1] - Q0[1]) * q, 0]; }
    const a = ENTRY - (d - l1) / RB; return [F.x + RB * Math.cos(a), F.y + RB * Math.sin(a), 0];
  };
  const hopper = new InstancedMesh(new SphereGeometry(BALL_R, 28, 18), mats.ball, 4); hopper.castShadow = true; hopper.receiveShadow = true; hopper.frustumCulled = false; hopper.instanceMatrix.setUsage(DynamicDrawUsage); turret.add(hopper);
  /* each entry: [x, y, z, scale] in the turret frame; the scene says where each of the four balls is */
  const setHopper = list => {
    for (let i = 0; i < 4; i++) { const b = list[i]; if (b && b[3] > 0) { _o.position.set(b[0], b[1], b[2]); _o.scale.setScalar(b[3]); } else { _o.position.set(0, -50, 0); _o.scale.setScalar(0.001); } _o.rotation.set(0.4, 0.3 * i, 0); _o.updateMatrix(); hopper.setMatrixAt(i, _o.matrix); }
    hopper.instanceMatrix.needsUpdate = true;
  };
  setHopper(SLOTS.map(s => [...s, 1]));
  const setTurretYaw = yaw => { turret.rotation.y = yaw; pins.forEach(p => { p.rotation.y = -yaw * (RG + 0.16) / 0.66; }); };
  /* the open side of the shooter (no motor) faces the camera: side = 1 for the robot's right, -1 for its left */
  const setSide = side => { turret.scale.z = side; };

  /* the ghost robot, in the same proportions */
  const { chassis, paint } = ghostParts(), G = new Kit(paint);
  G.add('g', cyl(RG, 0.9, 'y', 40), [0, DECK + 0.6, 0]); G.add('g', box(13.2, 0.3, 6.4, 0.1), [2.1, BASE, 0]);
  G.add('g', plate(sector(RI, RO + 0.3, LIP, LIP + ARC, 30), 3.7, 0.02), [F.x, F.y, 0]); G.add('g', cyl(RW, 1.9, 'z', 32), [F.x, F.y, 0]);
  for (const sz of [-1, 1]) for (const bx of [5.6, 0.9]) G.add('g', rod([bx, BASE, sz * ZA], [F.x, F.y, sz * ZA], 0.35, 8));
  for (const [px, pz] of [[1.55, 1.3], [1.55, -1.3], [-1.38, 1.66], [-1.38, -1.66]]) G.add('g', rod([HX + px, BASE, pz], [HX + px, topY, pz], 0.2, 6));
  for (const s of SLOTS) G.add('g', new SphereGeometry(BALL_R, 18, 12), s);

  root.userData = { setWheels, turret, fly, hood, setHood, setHopper, hopper, SLOTS, stackPos, feedPos, FLY: F, RW, RI, LIP, ARC, WHEEL_R, BASE, muzzleLocal: new Vector3(MUZZLE.x, MUZZLE.y, 0), wheelMeshes, setTurretYaw, setSide, setFeed, pinion, ghost: { chassis, turret: G } };
  return root;
}
