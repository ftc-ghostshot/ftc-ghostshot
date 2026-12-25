// The 13 firing-rule cases, once, for the Java and the Kotlin on the page (check/snippets.mjs, check/kotlin.mjs). The code under test is the page's own text; the only change is a fixed
// clock, passed to GhostShot's test overload of lead(), so every run is the same. Goal at 0, 0; table 30 to 50 in; loops 20 ms apart.
//   drive: [x, vx, y, vy], 13 loops that end at x, y. one: [x, y, k], a single call at loop k. off: when the switch goes off ('start', or 'one': after the drive, before the single call).
//   valid, fire: what must come out. at: the spot the shooter and turret must be set from when it may shoot (null: nothing may be sent to them).
export const CASES = [
  { name: 'moving at the goal, the shift would pass it (refused)', drive: [34, -50, 0, 0], valid: false, fire: false, at: null },
  { name: 'the same drive, switch now off', drive: [34, -50, 0, 0], one: [33, 0, 13], off: 'one', valid: false, fire: true, at: [33, 0] },
  { name: 'parked, first loop', one: [40, 0, 0], parked: true, valid: false, fire: true, at: [40, 0] },
  { name: 'parked, the same position again and again', drive: [40, 0, 0, 0], parked: true, valid: false, fire: true, at: [40, 0] },
  { name: 'moving, first loop (no history)', one: [40, 0, 0], valid: false, fire: false, at: null },
  { name: 'moving, position stuck', drive: [40, 0, 0, 0], valid: false, fire: false, at: null },
  { name: 'moving, led, in the table', drive: [40, 0, 0, 20], valid: true, fire: true, at: [40, 14.66] },
  { name: 'moving, led, outside the table', drive: [40, 0, 0, 50], valid: true, fire: false, at: null },
  { name: 'moving, led, in the table, own checks say no', drive: [40, 0, 0, 20], ready: false, valid: true, fire: false, at: [40, 14.66] },
  { name: 'parked outside the table', drive: [70, 0, 0, 0], parked: true, valid: false, fire: false, at: null },
  { name: 'switch off, outside the table', drive: [70, 0, 0, 20], off: 'start', valid: false, fire: false, at: null },
  { name: 'NaN position', one: [NaN, 0, 0], parked: true, valid: false, fire: false, at: null },
  { name: 'NaN flight time, moving', drive: [40, 0, 0, 20], flight: NaN, valid: false, fire: false, at: null }
];
const T0 = 1000000000, DT = 20000000;
/* every loop of a case as [x, y, nanos, enabled], the last one is the one looked at */
export function loops(c) {
  const out = []; let on = c.off !== 'start';
  if (c.drive) for (let i = 0; i < 13; i++) out.push([c.drive[0] - (12 - i) * 0.02 * c.drive[1], c.drive[2] - (12 - i) * 0.02 * c.drive[3], T0 + i * DT, on]);
  if (c.one) { if (c.off === 'one') on = false; out.push([c.one[0], c.one[1], T0 + c.one[2] * DT, on]); }
  return out;
}
/* puts the fixed clock into the page's text; exactly one call may be there */
export function withClock(text, nanos) {
  const re = /GhostShot\.lead\(x, y, goalX, goalY\)/g; if ((text.match(re) || []).length !== 1) throw new Error('expected one GhostShot.lead(x, y, goalX, goalY) call');
  return text.replace(re, `GhostShot.lead(x, y, goalX, goalY, ${nanos})`);
}
/* the output of a harness: one line per case, "valid fired sent speed/2 hood/3 aim"; returns the cases that went wrong */
export function judge(out) {
  const L = out.trim().split('\n');
  return CASES.map((c, k) => {
    const [valid, fired, sent, v, h, a] = (L[k] || '').split(' '), want = c.at && [Math.hypot(...c.at), Math.atan2(-c.at[1], -c.at[0])];
    const turn = (p, q) => Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q)));
    const ok = valid === String(c.valid) && +fired === (c.fire ? 1 : 0) && (c.at ? +sent === 3 && Math.abs(v - want[0]) < 0.1 && Math.abs(h - want[0]) < 0.1 && turn(+a, want[1]) < 0.01 : +sent === 0);
    return ok ? null : `${c.name}: got "${L[k]}"`;
  }).filter(Boolean);
}
