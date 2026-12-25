// An original, generic FTC-style robot, modelled in code: mecanum wheels with rollers, a plate chassis, and on it the shooter in turret.js (a turntable with a ring gear,
// a flywheel, a curved hood that turns about the flywheel, and an open four-ball hopper). Not a copy of any team's robot or CAD. Units are inches; it fits an 18 in cube.
// Local axes: x forward, y up, z right.
import { Group, MeshStandardMaterial, MeshPhysicalMaterial, InstancedMesh, Object3D, Quaternion, Vector3, Euler, DoubleSide, CanvasTexture, SRGBColorSpace } from 'three';
import { Kit, box, brick, cyl, rrect, hole, slot, plate, deckPlate, lathe, tube } from './geo.js';
import { buildTurret } from './turret.js';

/* the ball: a 2.8 in perforated yellow ball (rows of round holes; the holes are stretched towards the poles so they look round on the sphere) */
function ballTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#f2c617'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = 'rgba(122,88,0,.85)'; const rows = 9, ry = 8;
  for (let r = 0; r < rows; r++) {
    const lat = ((r + 0.5) / rows - 0.5) * Math.PI, cl = Math.cos(lat), y = (r + 0.5) / rows * 256, n = Math.max(1, Math.round(18 * cl));
    for (let i = 0; i < n; i++) { const x = (i + (r % 2) * 0.5) / n * 512; for (const dx of [-512, 0, 512]) { g.beginPath(); g.ellipse(x + dx, y, Math.min(60, ry / Math.max(0.2, cl)), ry, 0, 0, Math.PI * 2); g.fill(); } }
  }
  g.strokeStyle = 'rgba(120,90,0,.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); g.stroke();   // the seam
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}

/* part colours: name -> [finish, colour]. Two finishes, so each moving part of the robot is two draw calls */
export const PAINT = {
  alu: ['metal', 0xc9ced3], dark: ['metal', 0x4d5761], chassis: ['metal', 0x8d99a5], steel: ['metal', 0x8f979e], brass: ['metal', 0xb8923a],
  hood: ['matte', 0xff6b00], rubber: ['matte', 0x17191c], grip: ['matte', 0x33383d], white: ['matte', 0xf4f5f5], batt: ['matte', 0x2c5fa8], hub: ['matte', 0x4a535b], wire: ['matte', 0xb3261e]
};
export function makeMats() {
  return {
    metal: new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.5, roughness: 0.4 }),
    matte: new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0, roughness: 0.5 }),
    sheet: new MeshPhysicalMaterial({ color: 0xff7a1a, metalness: 0, roughness: 0.25, transparent: true, opacity: 0.6, side: DoubleSide, depthWrite: false }),   // the hood's bent sheet: tinted, so the ball shows through it
    ball: new MeshPhysicalMaterial({ map: ballTexture(), color: 0xffffff, roughness: 0.36, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.25 })
  };
}

const PI = Math.PI;
export const BALL_R = 1.4;   // a 2.8 in ball
const WHEEL_R = 1.9, WX = 6.25, WZ = 7.85;     // wheel radius, wheel centre x and z
export const MUZZLE = { x: 0, y: 12 };           // where the ball leaves, on the turret axis: the simulation's launch point (12 in up)
export const HOOD_REF = 74;                       // hood degrees at which the hood model is drawn; the hood group turns about the flywheel axle from there

/* one mecanum wheel, axle along z. hand = +1 / -1 mirrors the roller angle */
function wheelGeometry(hand) {
  const B = new Kit(PAINT), N = 9, Rc = 1.42, prof = [[0, -0.96], [0.25, -0.94], [0.42, -0.7], [0.51, -0.3], [0.52, 0], [0.51, 0.3], [0.42, 0.7], [0.25, 0.94], [0, 0.96]];
  const rg = lathe(prof, 10);
  for (let i = 0; i < N; i++) {
    const th = i / N * 2 * PI + (hand > 0 ? 0 : PI / N), c = Math.cos(th), s = Math.sin(th);
    const t = new Vector3(-s, c, 0), ax = t.clone().multiplyScalar(Math.SQRT1_2).add(new Vector3(0, 0, hand * Math.SQRT1_2)).normalize();
    const e = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), ax));
    B.add('grip', rg, [Rc * c, Rc * s, 0], [e.x, e.y, e.z]);
  }
  for (const z of [-0.78, 0.78]) {
    const sh = rrect(3.0, 3.0, 1.5); hole(sh, 0, 0, 0.32, 12); for (let k = 0; k < 6; k++) hole(sh, 0.92 * Math.cos(k * PI / 3), 0.92 * Math.sin(k * PI / 3), 0.27, 10);
    B.add('alu', plate(sh, 0.14, 0.02), [0, 0, z]);
  }
  B.add('dark', cyl(0.5, 1.9, 'z', 18)); B.add('steel', cyl(0.17, 2.2, 'z', 10));
  return B;
}

export function buildRobot(mats) {
  const root = new Group(); root.name = 'robot';
  /* ---- wheels (instanced: two roller hands) ---- */
  const wheelMeshes = [], slots = [[WX, WZ, 1], [WX, -WZ, -1], [-WX, WZ, -1], [-WX, -WZ, 1]], _o = new Object3D();   // front right, front left, rear right, rear left
  for (const hand of [1, -1]) {
    const mine = slots.filter(s => s[2] === hand);
    for (const m of wheelGeometry(hand).build(mats)) {
      const im = new InstancedMesh(m.geometry, m.material, mine.length); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      im.userData.slots = mine; root.add(im); wheelMeshes.push(im);
    }
  }
  function setWheels(angle) {
    for (const im of wheelMeshes) im.userData.slots.forEach((s, i) => { _o.position.set(s[0], WHEEL_R, s[1]); _o.rotation.set(0, 0, angle); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); im.instanceMatrix.needsUpdate = true; });
  }
  setWheels(0);

  /* ---- chassis: two side plates, two cross plates, a belly pan and a top deck the turntable stands on ---- */
  const C = new Kit(PAINT), DECK = 4.0;
  for (const sz of [-1, 1]) {
    const sh = rrect(16.8, 3.0, 0.6); for (let k = -3; k <= 3; k++) hole(sh, k * 2.1, 0.1, 0.55, 12);
    C.add('chassis', plate(sh, 0.3, 0.04), [0, 2.4, sz * 6.55]);
    for (const a of [-7.3, -3.15, 3.15, 7.3]) C.add('alu', cyl(0.2, 0.16, 'z', 6), [a, 3.55, sz * 6.75]);
  }
  for (const sx of [-1, 1]) { const sh = rrect(12.8, 2.6, 0.45); slot(sh, 0, 0, 7.4, 1.0); C.add('chassis', plate(sh, 0.3, 0.04), [sx * 8.2, 2.4, 0], [0, PI / 2, 0]); }
  C.add('dark', deckPlate(rrect(16.2, 12.8, 0.8), 0.2, 0.03), [0, 0.95, 0]);
  C.add('chassis', deckPlate(rrect(16.6, 13.2, 1.0), 0.28, 0.04), [0, DECK - 0.14, 0]);
  // a degree ring on the deck: a mark every 15 degrees, so the turret can be seen to turn
  for (let k = 0; k < 24; k++) { const a = k * PI / 12, r = k % 6 ? 6.25 : 6.15; C.add('white', brick(k % 6 ? 0.35 : 0.6, 0.05, k % 6 ? 0.1 : 0.2), [r * Math.cos(a), DECK + 0.03, -r * Math.sin(a)], [0, a, 0]); }
  // four drive motors, a battery and a hub in the open sides, a power switch
  for (const [a, b] of slots) { const s = Math.sign(b); C.add('dark', cyl(1.0, 3.2, 'z', 20), [a, WHEEL_R, s * 4.6]); C.add('brass', cyl(1.02, 0.2, 'z', 20), [a, WHEEL_R, s * 3.1]); C.add('steel', cyl(0.18, 1.6, 'z', 8), [a, WHEEL_R, s * 7.1]); }
  for (const sz of [-1, 1]) {
    C.add('batt', box(4.4, 1.9, 1.3, 0.2), [-1.6, 2.1, sz * 7.4]); C.add('white', box(2.4, 0.8, 0.05, 0.02), [-1.6, 2.2, sz * 8.06]);
    C.add('hub', box(2.6, 1.7, 1.1, 0.15), [2.4, 2.1, sz * 7.3]); C.add('white', box(1.3, 0.5, 0.05, 0.02), [2.4, 2.3, sz * 7.86]);
    C.add('wire', tube([[0.7, 2.6, sz * 7.4], [1.0, 3.3, sz * 7.4], [1.5, 2.6, sz * 7.4]], 0.11, 12, 6));
  }
  for (const m of C.build(mats)) root.add(m);
  return buildTurret(root, mats, { _o, setWheels, WHEEL_R, wheelMeshes, MUZZLE, HOOD_REF, BALL_R, DECK });
}

/* the ghost at the parked spot: the same robot in outline shapes, one geometry for the chassis and one for the turret, one colour */
export function ghostParts() {
  const paint = { g: ['ghost', 0xffffff] }, A = new Kit(paint);
  A.add('g', box(16.6, 3.0, 13.2, 0.4), [0, 2.6, 0]);
  for (const [x, z] of [[WX, WZ], [WX, -WZ], [-WX, WZ], [-WX, -WZ]]) A.add('g', cyl(WHEEL_R, 1.9, 'z', 24), [x, WHEEL_R, z]);
  return { chassis: A, paint };
}
