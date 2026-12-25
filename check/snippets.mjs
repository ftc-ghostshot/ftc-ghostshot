// The Java on the page is compiled against the real GhostShot.java, with stand-ins for the robot parts a team would already have, and then RUN through the 13 firing-rule cases in
// check/cases.mjs: it has to set the shooter from s.x, s.y and fire when it may, and hold fire (and send nothing) when the distance is outside the table, when the robot moves and the shot
// is not led, and on a bad position. Every block of the README and the guide that fires (feeder.fire()) goes through the same cases. The old, distance-only rule is the negative control.
import { jsonBlock, jbin, LIB_SRC, LIB_ROOT } from './lib.mjs';
import { CASES, loops, withClock, judge } from './cases.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const facts = jsonBlock('facts'), snip = jsonBlock('snippets');
const work = path.join(process.env.TMPDIR || '/tmp', 'ghostshot-snippets'); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
const text = rows => rows.map(r => r[0]).join('\n    ');
const J = v => Number.isNaN(v) ? 'Double.NaN' : String(v);
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };

function run(name, use) {   // returns the cases that go wrong, or the compiler's words
  const src = `package ghostshot;
public class ${name} {
  static final double TABLE_MIN = 30, TABLE_MAX = 50, FLIGHT_SECONDS = 0.733;
  static int sent, fired; static double v, h, a; static boolean valid;
  static class Shooter { void setTarget(double x) { sent++; v = x; } }
  static class Hood { void set(double x) { sent++; h = x; } }
  static class Turret { void aimFieldAngle(double x) { sent++; a = x; } }
  static class Feeder { void fire() { fired++; } }
  static Shooter shooter = new Shooter(); static Hood hood = new Hood(); static Turret turret = new Turret(); static Feeder feeder = new Feeder();
  static double speedFor(double d) { return 2 * d; }
  static double hoodFor(double d) { return 3 * d; }
  static double x, y, goalX = 0, goalY = 0; static boolean readyToShoot, parked;
  static void init() {
    ${text(snip.init.java)}
  }
  static void loop(long nanos) {
    ${withClock(use, 'nanos')}
    valid = ghost.valid;
  }
  static void asShown() {
    ${use}
  }
  static void theLine() { ${facts.codeLine} }
  static void start(double flight) { init(); GhostShot.flightSeconds = flight; readyToShoot = false; parked = false; }
  static void last(boolean ready, boolean stopped) { sent = 0; fired = 0; v = h = a = Double.NaN; readyToShoot = ready; parked = stopped; }
  static void step(double px, double py, long t, boolean on) { GhostShot.enabled = on; x = px; y = py; loop(t); }
  static void out() { System.out.println(valid + " " + fired + " " + sent + " " + v / 2 + " " + h / 3 + " " + a); }
  public static void main(String[] args) {
${CASES.map(c => { const L = loops(c); return `    start(${J('flight' in c ? c.flight : 0.733)}); ` + L.map((l, i) => (i === L.length - 1 ? `last(${c.ready !== false}, ${!!c.parked}); ` : '') + `step(${J(l[0])}, ${J(l[1])}, ${l[2]}L, ${l[3]});`).join(' ') + ' out();'; }).join('\n')}
  }
}
`;
  const file = path.join(work, name + '.java'), out = path.join(work, name); fs.writeFileSync(file, src);
  try {
    execFileSync(jbin('javac'), ['-Xlint:all', '-d', out, path.join(LIB_SRC, 'ghostshot', 'GhostShot.java'), file], { stdio: 'pipe' });
    return judge(execFileSync(jbin('java'), ['-cp', out, 'ghostshot.' + name]).toString());
  } catch (e) { return ['does not compile or run: ' + String(e.stderr || e.message).slice(0, 700)]; }
}
const say = bad => bad.length ? ' NOT ' + JSON.stringify(bad) : '';
const page = run('PageSnippet', text(snip.use.java));
ok(page.length === 0, `the page's Java init and use blocks compile against GhostShot.java and get all ${CASES.length} firing-rule cases right` + say(page));
for (const c of CASES) if (page.length === 0) console.log(`     ${c.fire ? 'fires' : 'holds'}  ${c.name}`);
let blocks = 0;
for (const f of ['README.md', 'docs/GUIDE.md']) for (const m of fs.readFileSync(path.join(LIB_ROOT, f), 'utf8').matchAll(/```java\n([\s\S]*?)```/g)) if (m[1].includes('feeder.fire()')) {
  blocks++; const bad = run('Doc' + blocks, m[1]); ok(bad.length === 0, `${f}: the block that fires (number ${blocks}) gets all ${CASES.length} cases right` + say(bad)); }
ok(blocks >= 2, `the README and the guide each show the firing rule (${blocks} blocks that fire)`);
const old = run('OldRule', text(snip.use.java).replace(/\n\s*&& \(!GhostShot\.enabled \|\| ghost\.valid \|\| parked\);/, ';'));
ok(old.length === 4 && old.every(s => /^moving|flight/.test(s) || /NaN flight/.test(s)), `negative control: without the second half of the rule, ${old.length} cases go wrong, each an unled shot fired while moving`);
const undef = [...snip.init.java, ...snip.use.java].map(r => r[0]).join('\n');
ok(!/0\.733|\b(30|50)\b/.test(undef), 'the code blocks show none of the made-up shooter\'s numbers: a team has to put in FLIGHT_SECONDS, TABLE_MIN and TABLE_MAX');
console.log(failed ? `\n${failed} FAILED` : 'snippets.mjs: all passed');
process.exit(failed ? 1 : 0);
