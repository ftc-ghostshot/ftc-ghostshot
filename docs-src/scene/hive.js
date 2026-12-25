// The HIVE, modelled in code from the published dimensions (game manual section 9.6, inches): a frame 49.46 in wide and 38.95 in deep at the base,
// two A-frames joined by a crossbar, pivots 43.95 in up, a red and a blue HIVE 25.5 in apart, each HIVE two CELLS 18.84 in apart on a bar that
// rotates about the pivot, tipped 30 degrees so one CELL faces up and out. Each CELL opening is a 20 x 14 in pentagon, 12.04 in deep.
// Side panels are plain: no logos. The AprilTag clusters are plain markers, not real tags. Nothing here is traced from the manual's figures.
// The scene's frame: x = field x, y up, z = -(field y), so +z comes towards the robots. The HIVE is static: balls do not tip it, so it is not drawn tipping.
import { Group, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, Matrix4, Quaternion, Vector3, Shape, Path, PlaneGeometry, CanvasTexture, SRGBColorSpace, DoubleSide } from 'three';
import { Bag, box, cyl, plate } from './geo.js';

/* the outline of a convex counter-clockwise polygon, moved out by d */
function offsetPoly(P, d) {
  const n = P.length, L = [];
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey), nx = ey / l, ny = -ex / l; L.push([a[0] + nx * d, a[1] + ny * d, ex, ey]); }
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = L[(i + n - 1) % n], q = L[i], det = p[2] * q[3] - p[3] * q[2], t = ((q[0] - p[0]) * q[3] - (q[1] - p[1]) * q[2]) / det;
    out.push([p[0] + p[2] * t, p[1] + p[3] * t]);
  }
  return out;
}
const shapeOf = P => { const s = new Shape(); s.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) s.lineTo(P[i][0], P[i][1]); s.closePath(); return s; };

function bannerTexture() {   // a plain yellow banner with a honeycomb pattern: no logo, no lettering
  const c = document.createElement('canvas'); c.width = 768; c.height = 190; const g = c.getContext('2d'); g.fillStyle = '#f0c02a'; g.fillRect(0, 0, 768, 190);
  g.strokeStyle = '#c99510'; g.lineWidth = 5; const r = 34, dx = r * Math.sqrt(3);
  for (let row = -1; row < 6; row++) for (let col = -1; col < 12; col++) { const x = col * dx + (row % 2 ? dx / 2 : 0), y = row * r * 1.5; g.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } g.closePath(); g.stroke(); }
  g.strokeStyle = '#8a6a08'; g.lineWidth = 10; g.strokeRect(5, 5, 758, 180);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}
function tagTexture() {   // a 2 x 2 cluster of plain square markers (not real tags)
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, 256, 256);
  let s = 77; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let q = 0; q < 4; q++) { const ox = (q % 2) * 128 + 12, oy = Math.floor(q / 2) * 128 + 12, S = 104; g.fillStyle = '#111'; g.fillRect(ox, oy, S, S);
    for (let i = 1; i < 5; i++) for (let j = 1; j < 5; j++) { g.fillStyle = rnd() > 0.5 ? '#f4f4f2' : '#111'; g.fillRect(ox + i * S / 6, oy + j * S / 6, S / 6, S / 6); } }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildHive(HV, POLY) {
  const S = (color, metalness, roughness, extra) => new MeshStandardMaterial(Object.assign({ color, metalness, roughness }, extra || {}));
  const mats = {
    steel: S(0xaeb5bb, 0.85, 0.34), dark: S(0x23272b, 0.6, 0.45), red: S(0xd23b2f, 0.0, 0.42), blue: S(0x2f62d6, 0.0, 0.42), panel: S(0xe9bc2a, 0.0, 0.62),
    clear: new MeshPhysicalMaterial({ color: 0xdfe9ef, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.26, side: DoubleSide, depthWrite: false }),
    tag: new MeshBasicMaterial({ map: tagTexture(), toneMapped: false })
  };
  const D = HV.deep, LO = HV.lout, LI = LO - D, V0 = HV.v0, RIM = 0.55, T = HV.tilt;
  const outer = offsetPoly(POLY, RIM), shift = P => P.map(p => [p[0], V0 + p[1]]);
  const clearP = shift(POLY), outerP = shift(outer);
  const bag = new Bag();
  const M4 = new Matrix4(), Q = new Quaternion(), Y = new Vector3(0, 1, 0);
  const placed = (key, geo, m) => bag.addM(key, geo, m);
  /* a straight part from a to b, w wide (x) and h high (y) when it runs along z */
  const segment = (m0, key, a, b, w, h) => { const A = new Vector3(...a), B = new Vector3(...b), dir = B.clone().sub(A), len = dir.length(); Q.setFromUnitVectors(new Vector3(0, 0, 1), dir.normalize());
    const m = new Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), Q, new Vector3(1, 1, 1)); placed(key, box(w, h, len, Math.min(0.2, w / 2.2, h / 2.2)), m0.clone().multiply(m)); };
  const cyl3 = (m0, key, a, b, r) => { const A = new Vector3(...a), B = new Vector3(...b), dir = B.clone().sub(A), len = dir.length(); Q.setFromUnitVectors(Y, dir.normalize());
    placed(key, cyl(r, len, 'y', 10), m0.clone().multiply(new Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), Q, new Vector3(1, 1, 1)))); };
  const T4 = (x, y, z) => new Matrix4().makeTranslation(x, y, z);

  /* ---- the frame: two A-frames (legs, feet strips, a brace, an apex plate, a plain side panel) and the crossbar through the pivots ---- */
  const FW = HV.frameW / 2, FD = HV.frameD / 2, PZ = HV.pivotZ, I = new Matrix4();
  for (const sx of [-1, 1]) {
    const x = sx * (FW - 1.2);
    for (const sz of [-1, 1]) segment(I, 'steel', [x, 0.4, sz * FD], [x, PZ, 0], 1.6, 1.6);
    segment(I, 'dark', [x, 0.2, -FD - 1.6], [x, 0.2, FD + 1.6], 2.4, 0.5);                                   // the strip that goes under the tiles
    segment(I, 'steel', [x, 9, -FD * (1 - 9 / PZ)], [x, 9, FD * (1 - 9 / PZ)], 1.2, 1.2);
    placed('dark', box(3.2, 3.2, 3.2, 0.3), T4(x, PZ, 0));
    for (const sz of [-1, 1]) placed('dark', box(2.6, 0.7, 3.4, 0.2), T4(x, 0.35, sz * FD));
  }
  cyl3(I, 'steel', [-FW - 0.2, PZ, 0], [FW + 0.2, PZ, 0], 0.8);

  /* ---- one CELL, drawn for the end at +z: the opening faces +z; its plane is z = LO and it reaches back to z = LI ---- */
  const cellParts = (colorKey, hiveM) => {
    const col = colorKey, zc = (LO + LI) / 2;
    const ring = shapeOf(outerP); ring.holes.push((() => { const p = new Path(); const c = clearP.slice().reverse(); p.moveTo(c[0][0], c[0][1]); for (let i = 1; i < c.length; i++) p.lineTo(c[i][0], c[i][1]); p.closePath(); return p; })());
    placed(col, plate(ring, 0.6, 0.05), hiveM.clone().multiply(T4(0, 0, LO - 0.3)));              // the rim of the opening
    placed(col, plate(ring, 0.6, 0.05), hiveM.clone().multiply(T4(0, 0, LI + 0.3)));              // the rim at the back
    placed('clear', plate(shapeOf(clearP), 0.15, 0.02), hiveM.clone().multiply(T4(0, 0, LI + 0.55)));   // the back
    const vs = clearP;
    for (let i = 0; i < vs.length; i++) {                                                          // the five walls
      const a = vs[i], b = vs[(i + 1) % vs.length]; if (i === 4 && false) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (len < 2) continue;                                                                       // the flat at the apex is left open: the walls meet there
      const m = hiveM.clone().multiply(T4((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zc)).multiply(new Matrix4().makeRotationZ(ang));
      placed('clear', box(len, 0.16, D - 1.2, 0.02), m);
    }
    for (const v of vs) cyl3(hiveM, col, [v[0], v[1], LO - 0.3], [v[0], v[1], LI + 0.3], 0.3);       // corner posts
    for (const sx of [-1, 1]) placed('dark', box(2.2, 1.5, D - 0.4, 0.25), hiveM.clone().multiply(T4(sx * 7, V0 - 0.18 - 0.75, zc)));   // rails under the floor: the lowest part of the HIVE
    const tag = new PlaneGeometry(8, 8); tag.rotateX(Math.PI / 2); placed('tag', tag, hiveM.clone().multiply(T4(0, V0 - 0.2, zc)));       // the marker cluster under the CELL
  };
  const hives = [{ cx: -HV.pitch / 2, key: 'red', tip: -T }, { cx: HV.pitch / 2, key: 'blue', tip: T }];   // the red HIVE's +z end is raised: tipped by -30 deg about x
  const cells = [];
  const out = new Vector3();
  for (const h of hives) {
    const tilt = new Matrix4().makeRotationX(h.tip), hM = T4(h.cx, PZ, 0).multiply(tilt);
    // bar: the chevron to each end, the pivot hub, a damper each side
    for (const sz of [-1, 1]) {
      segment(hM, 'steel', [0, 0.2, sz * 1.2], [0, V0 - 1.6, sz * (LI + 1.2)], 2.6, 0.6);
      cyl3(hM, 'steel', [-1.0, -0.4, sz * 3.4], [1.0, -0.4, sz * 3.4], 0.32);
      for (const sx of [-1, 1]) segment(hM, 'dark', [sx * 7, V0 - 0.9, sz * (LI + 0.6)], [sx * 7, V0 - 0.9, sz * (LI + 2.8)], 1.4, 1.0);
    }
    placed('dark', cyl(1.5, 4.2, 'x', 24), hM);
    const ry = new Matrix4().makeRotationY(Math.PI);
    cellParts(h.key, hM);                                   // the +z cell
    cellParts(h.key, hM.clone().multiply(ry));              // the -z cell: the same CELL turned half way about y
    // frames for the physics-side checks and the ball's tail: origin = bottom middle of the opening, u across, v up its plane, n out of the CELL
    for (const [end, sgn] of [['near', 1], ['far', -1]]) {
      const m = hM.clone().multiply(sgn > 0 ? I : ry), o = new Vector3(0, V0, LO).applyMatrix4(m), u = new Vector3(1, 0, 0).transformDirection(m), v = new Vector3(0, 1, 0).transformDirection(m), n = new Vector3(0, 0, 1).transformDirection(m);
      cells.push({ hive: h.key, end, origin: o, u, v, n, raised: (h.key === 'red') === (sgn > 0) });
    }
  }
  const group = new Group(); group.name = 'hive';
  { const bw = HV.frameW - 6, ban = new Mesh(new PlaneGeometry(bw, bw * 190 / 768), new MeshStandardMaterial({ map: bannerTexture(), roughness: 0.7, metalness: 0, side: DoubleSide })); ban.position.set(0, PZ, 0); ban.castShadow = true; ban.receiveShadow = true; group.add(ban); }   // the banner is a strip across the frame at the height of the pivots, between the two A-frames (the manual's front view)
  for (const m of bag.build(mats, { noShadow: ['clear', 'tag'] })) { if (m.name === 'clear') m.renderOrder = 2; group.add(m); }
  group.position.set(HV.hx + HV.pitch / 2, 0, -HV.hy);        // the middle of the frame
  for (const c of cells) { c.origin.add(group.position); }
  return { group, cells, mats, offsetPoly, outerP, clearP };
}
