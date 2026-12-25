// The practice field: a 12 ft square of 24 in foam tiles with low walls. Units are inches.
// Field x runs 0..144 (left to right), field y runs 0..144 (from the robots' side, at the camera, to the far wall) and becomes scene z = -y.
import { Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, PlaneGeometry, CanvasTexture, SRGBColorSpace } from 'three';
import { Bag, box } from './geo.js';

export const FIELD = { w: 144, h: 144 };

const THEMES = {
  light: { floorA: '#a4afb9', floorB: '#97a3ae', seam: '#74818d', wall: '#7f8b96', cap: '#d3dae0', ground: '#c6ced5' },
  dark: { floorA: '#434a50', floorB: '#3b4248', seam: '#2b3035', wall: '#23282c', cap: '#6f7a82', ground: '#15181b' }
};

function paintFloor(cv, P) {
  const ppi = cv.width / FIELD.w, g = cv.getContext('2d'), T = 24;
  g.fillStyle = P.floorA; g.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) { g.fillStyle = P.floorB; g.fillRect(i * T * ppi, j * T * ppi, T * ppi, T * ppi); }
  // fine foam-tile grain: deterministic, so builds and screenshots repeat
  let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  g.globalAlpha = 0.05; for (let k = 0; k < 9000; k++) { g.fillStyle = rnd() > 0.5 ? '#000' : '#fff'; const x = rnd() * cv.width, y = rnd() * cv.height; g.fillRect(x, y, 2 + rnd() * 6, 1 + rnd() * 2); } g.globalAlpha = 1;
  g.strokeStyle = P.seam; g.lineWidth = Math.max(1.5, ppi * 0.16);
  for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(i * T * ppi, 0); g.lineTo(i * T * ppi, cv.height); g.stroke(); g.beginPath(); g.moveTo(0, i * T * ppi); g.lineTo(cv.width, i * T * ppi); g.stroke(); }
}

export function buildField(mats, maxAniso) {
  const group = new Group(); group.name = 'field';
  const cv = document.createElement('canvas'); cv.width = 1152; cv.height = 1152;
  const tex = new CanvasTexture(cv); tex.colorSpace = SRGBColorSpace; tex.anisotropy = Math.min(8, maxAniso || 1);
  const floorMat = new MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0, envMapIntensity: 0.35 });
  const floor = new Mesh(new PlaneGeometry(FIELD.w, FIELD.h), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(FIELD.w / 2, 0, -FIELD.h / 2); floor.receiveShadow = true; group.add(floor);
  // soft drop shadow under the whole field, so it sits in the room instead of floating
  { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.filter = 'blur(14px)'; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(52, 52, 152, 152);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; const sh = new Mesh(new PlaneGeometry(FIELD.w + 70, FIELD.h + 70), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false })); sh.rotation.x = -Math.PI / 2; sh.position.set(FIELD.w / 2 + 6, -0.4, -FIELD.h / 2 - 6); sh.renderOrder = 0; group.add(sh); }
  const groundMat = new MeshStandardMaterial({ color: 0xe8eaeb, roughness: 1, metalness: 0, envMapIntensity: 0.2 });
  const ground = new Mesh(new PlaneGeometry(1600, 1600), groundMat); ground.rotation.x = -Math.PI / 2; ground.position.set(FIELD.w / 2, -0.6, -FIELD.h / 2); ground.receiveShadow = true; group.add(ground);

  const wallMat = new MeshStandardMaterial({ color: 0x868f96, roughness: 0.6, metalness: 0.1, envMapIntensity: 0.6 });
  const capMat = new MeshStandardMaterial({ color: 0xeceff1, roughness: 0.5, metalness: 0.0, envMapIntensity: 0.6 });
  // walls: drawn low (4 in, and 2.5 in on the camera's side), so they never stand in front of the robot
  const W = new Bag(), C = new Bag(), t = 2, H = 4, w = FIELD.w, d = FIELD.h;
  W.add('w', box(w + 2 * t, H, t, 0.35), [w / 2, H / 2, -d - t / 2]); W.add('w', box(t, H, d + t, 0.35), [-t / 2, H / 2, -d / 2 + t / 2]); W.add('w', box(t, H, d + t, 0.35), [w + t / 2, H / 2, -d / 2 + t / 2]);
  W.add('w', box(w + 2 * t, 2.5, t, 0.35), [w / 2, 1.25, t / 2]);
  C.add('c', box(w + 2 * t + 0.2, 0.5, t + 0.3, 0.2), [w / 2, H + 0.1, -d - t / 2]); C.add('c', box(t + 0.3, 0.5, d + t + 0.3, 0.2), [-t / 2, H + 0.1, -d / 2 + t / 2]); C.add('c', box(t + 0.3, 0.5, d + t + 0.3, 0.2), [w + t / 2, H + 0.1, -d / 2 + t / 2]);
  C.add('c', box(w + 2 * t + 0.2, 0.5, t + 0.3, 0.2), [w / 2, 2.6, t / 2]);
  const wm = { w: wallMat, c: capMat };
  for (const m of W.build(wm)) group.add(m); for (const m of C.build(wm)) group.add(m);

  function setTheme(name) {
    const P = THEMES[name]; paintFloor(cv, P); tex.needsUpdate = true;
    groundMat.color.set(P.ground); wallMat.color.set(P.wall); capMat.color.set(P.cap);
  }
  setTheme('light');
  return { group, setTheme, themes: THEMES, floorTex: tex };
}
