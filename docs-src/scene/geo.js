// Small geometry helpers. Parts are collected per material and merged, so a whole sub-assembly is a few draw calls.
import { Color, BoxGeometry, BufferGeometry, Matrix4, Euler, Vector2, Vector3, Quaternion, Mesh, Shape, ExtrudeGeometry, CylinderGeometry, TorusGeometry, LatheGeometry, SphereGeometry, Path, TubeGeometry, CatmullRomCurve3, Float32BufferAttribute } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(), _s = new Vector3(), _p = new Vector3();

/* Collects geometry by material key; build() returns one merged Mesh per key. */
export class Bag {
  constructor() { this.by = {}; }
  add(key, geo, pos, rot, scale) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n);
    if (!g.attributes.uv) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    _p.set(...(pos || [0, 0, 0])); _e.set(...(rot || [0, 0, 0])); _q.setFromEuler(_e); _s.set(...(scale || [1, 1, 1]));
    _m.compose(_p, _q, _s); g.applyMatrix4(_m);
    (this.by[key] = this.by[key] || []).push(g);
    return this;
  }
  /* same as add, with a full Matrix4 */
  addM(key, geo, m4) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n);
    if (!g.attributes.uv) g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(m4); (this.by[key] = this.by[key] || []).push(g); return this;
  }
  build(mats, opts) {
    const out = [];
    for (const k of Object.keys(this.by)) {
      const g = mergeGeometries(this.by[k]);
      const m = new Mesh(g, mats[k]);
      m.name = k; m.castShadow = !(opts && opts.noShadow && opts.noShadow.includes(k)); m.receiveShadow = true;
      out.push(m);
    }
    return out;
  }
}

export const box = (w, h, d, r = 0.12) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
/* cylinder with its axis along x, y or z */
export function cyl(r, len, axis = 'y', seg = 24, r2) {
  const g = new CylinderGeometry(r, r2 == null ? r : r2, len, seg, 1);
  if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}
export function torus(R, r, axis = 'y', seg = 32) {
  const g = new TorusGeometry(R, r, 10, seg);   // lies in the xy plane, axis z
  if (axis === 'y') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateY(Math.PI / 2);
  return g;
}
export const sphere = (r, w = 28, h = 20) => new SphereGeometry(r, w, h);

export function rrect(w, h, r) {
  const s = new Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
export function hole(s, cx, cy, r, seg = 14) { const p = new Path(); p.absarc(cx, cy, r, 0, Math.PI * 2, true); s.holes.push(p); return s; }
export function slot(s, cx, cy, w, h) { const p = new Path(), r = Math.min(w, h) / 2 - 1e-3, x = cx - w / 2, y = cy - h / 2; p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.absarc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2, false); p.lineTo(x + r, y + h); p.absarc(x + r, y + h - r, r, Math.PI / 2, 3 * Math.PI / 2, false); s.holes.push(p); return s; }
export function poly(pts) { const s = new Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); return s; }
/* shape in xy extruded t along z, centred on z=0 */
export function plate(shape, t, bevel = 0.04) {
  const g = new ExtrudeGeometry(shape, { depth: t - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -(t - 2 * bevel) / 2); return g;
}
/* horizontal plate: shape x -> x, shape y -> z (up is +y), thickness t */
export function deckPlate(shape, t, bevel = 0.04) { const g = plate(shape, t, bevel); g.rotateX(-Math.PI / 2); return g; }
export function lathe(profile, seg = 14) { return new LatheGeometry(profile.map(p => new Vector2(p[0], p[1])), seg); }
export function tube(points, r, seg = 40, rad = 8) { return new TubeGeometry(new CatmullRomCurve3(points.map(p => new Vector3(...p)), false, 'catmullrom', 0.2), seg, r, rad, false); }

/* a plain box with sharp edges: for small repeated parts such as gear teeth (12 triangles) */
export const brick = (w, h, d) => new BoxGeometry(w, h, d);

/* Like Bag, but every part carries its colour in the vertices and falls into one of two finishes, 'metal' or 'matte': a whole sub-assembly is two draw calls.
   PAINT: name -> [finish, colour]. */
export class Kit {
  constructor(paint) { this.paint = paint; this.bag = new Bag(); }
  add(name, geo, pos, rot, scale) {
    const [finish, hex] = this.paint[name], key = finish, list = this.bag.by[key] ? this.bag.by[key].length : 0;
    this.bag.add(key, geo, pos, rot, scale);
    const g = this.bag.by[key][list], n = g.attributes.position.count, c = new Color(hex), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new Float32BufferAttribute(a, 3)); return this;
  }
  build(mats) { return this.bag.build(mats); }
}
/* a straight round bar from a to b */
export function rod(a, b, r, seg = 10) {
  const A = new Vector3(...a), d = new Vector3(...b).sub(A), len = d.length(), g = new CylinderGeometry(r, r, len, seg, 1), q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
  g.applyQuaternion(q); g.translate(A.x + d.x * len / 2, A.y + d.y * len / 2, A.z + d.z * len / 2); return g;
}
/* an annular sector in the xy plane, r0..r1, from angle a0 to a1 (radians) */
export function sector(r0, r1, a0, a1, n = 24) {
  const sh = new Shape();
  for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; k ? sh.lineTo(r1 * Math.cos(a), r1 * Math.sin(a)) : sh.moveTo(r1 * Math.cos(a), r1 * Math.sin(a)); }
  for (let k = n; k >= 0; k--) { const a = a0 + (a1 - a0) * k / n; sh.lineTo(r0 * Math.cos(a), r0 * Math.sin(a)); }
  sh.closePath(); return sh;
}
