// Compiles every Kotlin snippet the page shows (docs-src/snippets.json) and every ```kotlin fence in the library's README.md and docs/GUIDE.md,
// against the real library source, with the Kotlin compiler that every Gradle distribution already carries (Gradle's own lib/ folder holds kotlin-compiler-embeddable).
// A contributor needs: a JDK 11+ (JAVA_HOME, or javac and java on PATH) and any Gradle distribution that has been downloaded once (./gradlew in any project does it).
// The page's use block is also RUN through the 13 firing-rule cases (check/cases.mjs).
// Also a negative control: `Double.isFinite(s.distance)` must FAIL to compile in Kotlin (it was in the public README once).
//   node check/kotlin.mjs        Env: GHOSTSHOT_LIB (library folder), JAVA_HOME, GRADLE_LIB (a Gradle lib/ folder; found in ~/.gradle/wrapper/dists if unset), TMPDIR
// Exit 0 all compile, 1 a snippet fails, 2 no Gradle distribution found (nothing was compiled: say so, do not count it as a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { LIB_ROOT, here_ as here } from './lib.mjs';
import { CASES, loops, withClock, judge } from './cases.mjs';

let failed = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) failed++; };
const bin = n => process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', n) : n;

function findGradleLib() {
  const cands = [];
  if (process.env.GRADLE_LIB) cands.push(process.env.GRADLE_LIB);
  const roots = [path.join(os.homedir(), '.gradle', 'wrapper', 'dists')];
  for (const r of roots) {
    if (!fs.existsSync(r)) continue;
    for (const d of fs.readdirSync(r)) {
      const a = path.join(r, d); if (!fs.statSync(a).isDirectory()) continue;
      for (const h of fs.readdirSync(a)) {
        const b = path.join(a, h); if (!fs.statSync(b).isDirectory()) continue;
        for (const g of fs.readdirSync(b)) if (/^gradle-/.test(g)) cands.push(path.join(b, g, 'lib'));
      }
    }
  }
  for (const c of cands) if (fs.existsSync(c) && fs.readdirSync(c).some(f => /^kotlin-compiler-embeddable-.*\.jar$/.test(f))) return c;
  return null;
}
const lib = findGradleLib();
if (!lib) { console.log('SKIP no Gradle distribution with kotlin-compiler-embeddable found (set GRADLE_LIB to a Gradle lib/ folder); the Kotlin snippets were NOT compiled'); process.exit(2); }
console.log('Kotlin compiler from ' + lib);
const jar = re => { const f = fs.readdirSync(lib).filter(x => re.test(x)).sort().pop(); if (!f) throw new Error('missing in ' + lib + ': ' + re); return path.join(lib, f); };
const kcp = [/^kotlin-compiler-embeddable-/, /^kotlin-stdlib-\d/, /^kotlin-script-runtime-/, /^kotlin-reflect-/, /^kotlin-daemon-embeddable-/, /^annotations-/, /^kotlinx-coroutines-core-jvm-/].map(jar).join(path.delimiter);
const stdlib = jar(/^kotlin-stdlib-\d/);

const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'ktchk-'));
const classes = path.join(work, 'classes'); fs.mkdirSync(classes);
execFileSync(bin('javac'), ['--release', '8', '-d', classes, path.join(LIB_ROOT, 'src', 'main', 'java', 'ghostshot', 'GhostShot.java')], { stdio: 'pipe' });

const STUBS = `
object shooter { fun setTarget(v: Double) {} }
object hood { fun set(v: Double) {} }
object turret { fun aimFieldAngle(v: Double) {} }
fun speedFor(d: Double): Double = d
fun hoodFor(d: Double): Double = d
object feeder { fun fire() {} }
const val TABLE_MIN = 30.0; const val TABLE_MAX = 50.0; const val FLIGHT_SECONDS = 0.6
val readyToShoot = true; val parked = false
`;
const compiler = (file, out) => execFileSync(bin('java'), ['-cp', kcp, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', '-no-stdlib', '-no-reflect', '-jvm-target', '17', '-cp', classes + path.delimiter + stdlib, '-d', out, file], { stdio: 'pipe', timeout: 110000 });
let n = 0;
function compile(body) {
  n++;
  const dir = path.join(work, 'k' + n); fs.mkdirSync(dir);
  const file = path.join(dir, 'W' + n + '.kt');
  fs.writeFileSync(file, `import ghostshot.GhostShot\n${STUBS}\nclass W${n} {\n var x = 0.0; var y = 0.0; var turretX = 0.0; var turretY = 0.0; val goalX = 57.7; val goalY = 55.0\n fun f() {\n${body}\n }\n}\n`);
  try {
    compiler(file, path.join(dir, 'out'));
    return { ok: true, err: '' };
  } catch (e) { return { ok: false, err: String(e.stderr || e.stdout || e.message).split('\n').filter(l => /error:/.test(l)).slice(0, 2).join(' | ') }; }
}

const snippets = JSON.parse(fs.readFileSync(path.join(here, '..', 'docs-src', 'snippets.json'), 'utf8'));
for (const blk of ['init', 'use']) {
  const r = compile(snippets[blk].kotlin.map(x => x[0]).join('\n'));
  ok(r.ok, `the page's Kotlin "${blk}" block compiles against GhostShot.java${r.ok ? '' : ': ' + r.err}`);
}
{ // the page's Kotlin, run through the 13 firing-rule cases
  const K = v => Number.isNaN(v) ? 'Double.NaN' : Number.isInteger(v) ? v + '.0' : String(v), text = b => snippets[b].kotlin.map(x => x[0]).join('\n');
  const file = path.join(work, 'Cases.kt'), out = path.join(work, 'cases');
  fs.writeFileSync(file, `package ghostshot
var sent = 0; var fired = 0; var speed = Double.NaN; var angle = Double.NaN; var aim = Double.NaN; var valid = false
object shooter { fun setTarget(v: Double) { sent++; speed = v } }
object hood { fun set(v: Double) { sent++; angle = v } }
object turret { fun aimFieldAngle(v: Double) { sent++; aim = v } }
object feeder { fun fire() { fired++ } }
fun speedFor(d: Double) = 2 * d
fun hoodFor(d: Double) = 3 * d
const val TABLE_MIN = 30.0; const val TABLE_MAX = 50.0; const val FLIGHT_SECONDS = 0.733
val goalX = 0.0; val goalY = 0.0; var x = 0.0; var y = 0.0; var readyToShoot = false; var parked = false; var nanos = 0L
fun init() {
${text('init')}
}
fun loop() {
${withClock(text('use'), 'nanos')}
 valid = ghost.valid
}
fun main() {
${CASES.map(c => { const L = loops(c); return ` init(); GhostShot.flightSeconds = ${K('flight' in c ? c.flight : 0.733)}; readyToShoot = false; parked = false\n` + L.map((l, i) => (i === L.length - 1 ? ` sent = 0; fired = 0; speed = Double.NaN; angle = Double.NaN; aim = Double.NaN; readyToShoot = ${c.ready !== false}; parked = ${!!c.parked}\n` : '') + ` GhostShot.enabled = ${l[3]}; x = ${K(l[0])}; y = ${K(l[1])}; nanos = ${l[2]}L; loop()\n`).join('') + ' println("$valid $fired $sent ${speed / 2} ${angle / 3} $aim")'; }).join('\n')}
}
`);
  let bad; try { compiler(file, out); bad = judge(execFileSync(bin('java'), ['-cp', [out, classes, stdlib].join(path.delimiter), 'ghostshot.CasesKt']).toString()); } catch (e) { bad = [String(e.stderr || e.message).slice(0, 600)]; }
  ok(bad.length === 0, `the page's Kotlin, run: ${CASES.length} of ${CASES.length} firing-rule cases come out right (fires, holds, and sends nothing to shooter, hood or turret when it may not shoot)` + (bad.length ? ' NOT ' + JSON.stringify(bad) : ''));
}
for (const f of ['README.md', 'docs/GUIDE.md']) {
  const text = fs.readFileSync(path.join(LIB_ROOT, f), 'utf8'), fences = [...text.matchAll(/```kotlin\n([\s\S]*?)```/g)].map(m => m[1]);
  fences.forEach((b, i) => { const r = compile(b); ok(r.ok, `${f}: Kotlin block ${i + 1} of ${fences.length} compiles${r.ok ? '' : ': ' + r.err}`); });
  console.log(`NOTE ${f}: ${fences.length} Kotlin block(s)`);
}
const bad = compile('val s = GhostShot.lead(x, y, goalX, goalY)\nval usable = Double.isFinite(s.distance)');
ok(!bad.ok, `negative control: Double.isFinite(s.distance) is rejected by the Kotlin compiler (${bad.err.slice(0, 100)})`);
console.log(failed ? `\n${failed} FAILED` : '\nkotlin.mjs: all passed');
process.exit(failed ? 1 : 0);
