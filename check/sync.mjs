// Fails if anything on the page that is also stated by the library differs from the library.
//   1 page is built from docs-src (not stale)           5 HIVE numbers equal the rerun bench/run.sh output (and the README's, if it has them)
//   2 every README-sourced snippet line is in the README  6 static links and the code block shown without JavaScript match FACTS and SNIPPETS
//   3 the limits lines and the Gradle line: against the README  7 the result on the first screen is the opening pass's own
//   4 version equals build.gradle (and README states it)  8 the page's shot table equals the benchmark's table   9 the 3D HIVE equals the simulation's HIVE
// Env: GHOSTSHOT_LIB (library repo folder; default: the folder above this one), JAVA_HOME (JDK 11+ for bench/run.sh)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { jsonBlock, html, loadCore, scriptText, LIB_ROOT, here_ as here } from './lib.mjs';
import { runBench, runHeat, runBursts, runTables } from './bench.mjs';
import { build } from './build.mjs';

let failed = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) failed++; };
const note = msg => console.log('NOTE ' + msg);
const page = html(), facts = jsonBlock('facts'), snip = jsonBlock('snippets');
const readme = fs.readFileSync(path.join(LIB_ROOT, 'README.md'), 'utf8');
const source = fs.readFileSync(path.join(LIB_ROOT, 'src/main/java/ghostshot/GhostShot.java'), 'utf8');
let commit = ''; try { commit = execFileSync('git', ['-C', LIB_ROOT, 'rev-parse', '--short', 'HEAD']).toString().trim(); } catch (e) { /* no git */ }
console.log(`library: ${LIB_ROOT} at ${commit || 'unknown'}`);

// 1
ok(build() === page, 'docs/index.html equals the build of docs-src/');

// README helpers
const norm = s => s.replace(/`/g, '').replace(/\s+/g, ' ').trim();
const stripComment = s => s.replace(/\s+\/\/.*$/, '').trim();
const codeLines = new Set(); let inFence = false;
for (const l of readme.split('\n')) { if (/^```/.test(l)) { inFence = !inFence; continue; } if (inFence) { const t = stripComment(l); if (t) codeLines.add(t.replace(/\s+/g, ' ')); } }
const inReadme = t => codeLines.has(stripComment(t).replace(/\s+/g, ' ').trim());

// 2
const checked = [], eye = [];
for (const r of snip.init.java) if (r[1] === 'readme') checked.push(['init/java', r[0]]);
for (const lg of ['java', 'kotlin']) for (const r of snip.use[lg]) { if (r[1] === 'readme') checked.push([`use/${lg}`, r[0]]); else eye.push(`use/${lg}`); }
checked.push(['facts.codeLine', facts.codeLine], ['facts.codeLineKotlin', facts.codeLineKotlin]);
const readmeText = readme.replace(/`/g, '');
const missing = checked.filter(c => !inReadme(c[1]) && !readmeText.includes(c[1]));
ok(missing.length === 0, `${checked.length} page code lines marked "readme" are in the README (a code line, or the import named in its prose)` + (missing.length ? ': MISSING ' + JSON.stringify(missing) : ''));
note(`not compared with the README (your own shooter and turret lines, ${eye.length} rows): the page shows them as an example`);
// 3 (limits lines are page wording; reported against the README, and the key numbers must be in it)
const rd = norm(readme);
for (const l of facts.limits) note(rd.includes(norm(l).replace(/\.$/, '')) ? `limit "${l}" is word for word in the README` : `limit "${l}" is page wording (not verbatim in the README)`);
ok(/\*\*Shoot on a straight, steady stretch\.\*\*/.test(rd) && /Shoot on a straight, steady stretch/.test(page), 'the README and the page both say "Shoot on a straight, steady stretch"');
ok(readme.includes('`' + facts.gradleDep + '`') && facts.gradleDep === `implementation '${(fs.readFileSync(path.join(LIB_ROOT, 'build.gradle'), 'utf8').match(/group\s*=\s*'([^']+)'/) || [])[1]}:ftc-ghostshot:v${facts.version}'`, 'the Gradle line equals the README line and build.gradle group, artifact and version');

// 4
const gradleVersion = (fs.readFileSync(path.join(LIB_ROOT, 'build.gradle'), 'utf8').match(/version\s*=\s*findProperty\('pubVersion'\)\s*\?:\s*'([^']+)'/) || [])[1];
ok(facts.version === gradleVersion, `page version ${facts.version} equals build.gradle ${gradleVersion}`);
const readmeVer = (readme.match(/version\s+(\d+\.\d+(?:\.\d+)?)/i) || [])[1];
ok(readmeVer && (readmeVer === facts.version || facts.version.startsWith(readmeVer + '.')), `README states version ${readmeVer || 'none'}; page says ${facts.version}`);

// 5 facts.json's HIVE rows (quoted in the README, not on the page) equal the rerun bench/run.sh output (the library's own, generic benchmark is not on the page)
const b = runBench(), U = b.shooters[b.used];
ok(b.used === 2 && U && U.rows.length === facts.hive.rows.length && U.rows.length > 0, `bench printed ${U ? U.rows.length : 0} HIVE rows for the shooter the page uses (shooter ${b.used}); FACTS has ${facts.hive.rows.length}`);
const wrong = [];
for (const r of U.rows) { const f = facts.hive.rows.find(x => x.id === r.id); if (!f || f.off !== r.off || f.on !== r.on) wrong.push([r.case, f || null, r]); }
ok(wrong.length === 0, 'every FACTS.hive row (off, on) equals the rerun bench/run.sh output for the shooter the page uses' + (wrong.length ? ': ' + JSON.stringify(wrong) : ''));
ok(b.hiveShots === facts.hive.shots, `shots per cell ${facts.hive.shots} equals bench ${b.hiveShots}`);
ok(facts.hive.lo === U.lo && facts.hive.hi === U.hi && facts.hive.wheel === U.wheel, `the page's table range (${facts.hive.lo} to ${facts.hive.hi} in) and wheel speed (${facts.hive.wheel}) equal the bench's`);
ok(b.checkDiff.length === 2 && b.checkDiff.every(v => v < 1e-9), `the bench itself confirms that s.x, s.y in the same lookup and aim give the same distance and angle as s.distance and s.angle (${b.check.slice(0, 40)}...)`);
if (facts.hive.commit !== commit) note(`FACTS.hive was taken at ${facts.hive.commit}, library is at ${commit}: numbers still equal, rerun node check/bench.mjs --write to refresh the stamp`);
// the README carries the bench output verbatim: every row of both shooters must be in it, in order
const hiveReadme = readme.slice(Math.max(0, readme.indexOf('### A HIVE scenario')));
const rm = [];
for (const k of [1, 2]) { const sh = b.shooters[k]; const at = hiveReadme.indexOf('SHOOTER ' + k + ':'); if (at < 0) { rm.push(['shooter ' + k + ' missing']); continue; } let from = at;
  for (const r of sh.rows) { const re = new RegExp('^' + r.case.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '\\s+' + r.off + '\\s+' + r.on + '\\s*$', 'm'), m = re.exec(hiveReadme.slice(from)); if (!m) rm.push([k, r.case, r.off, r.on]); else from += m.index + m[0].length; } }
if (hiveReadme.includes('SHOOTER 1:')) ok(rm.length === 0, 'the README prints both shooters\' HIVE rows, equal to the bench output' + (rm.length ? ': ' + JSON.stringify(rm) : '')); else note('README has no copy of the HIVE table');
// every number the page quotes in prose comes from those rows (the limits lines are filled in at build time from facts.hive.rows)
ok(!/\{\{/.test(page.replace(/<script type="application\/json"[\s\S]*?<\/script>/g, '')), 'no unfilled {{placeholder}} on the page');
// 5b the heat map: the page's data is, byte for byte, what a fresh bench/heat.sh --json prints; the numbers shown come from it; the README's table is bench/heat.sh's
const C0 = loadCore(), HM = vm.runInNewContext(scriptText('heatmap') + '\n;HeatMap', { Math, String }), fresh = runHeat(), H = JSON.parse(fresh), onPage = jsonBlock('heat');
ok(fresh === fs.readFileSync(path.join(here, '..', 'docs-src', 'heat.json'), 'utf8') && JSON.stringify(H) === JSON.stringify(onPage), `the page's heat map equals a fresh run of bench/heat.sh --json, byte for byte (${Object.keys(H.map).length} maps of ${H.map['0'].spots} spots, ${H.shots} shots each, both settings)`);
ok(H.lo === C0.TABLE.d[0] && H.hi === C0.TABLE.d[C0.TABLE.d.length - 1] && H.speeds.join() === '0,10,20,30,40,50,60' && Object.keys(H.map).length === 25, `the map's table range (${H.lo} to ${H.hi} in) is the simulation's, and every speed from 0 to 60 in/s has its own bench run (${H.speeds.join(', ')})`);
{ let wrong = 0, n = 0; for (let j = 0; j < H.ny; j++) for (let i = 0; i < H.nx; i++) { const x = H.x0 + i * H.step, y = H.y0 + j * H.step; n++; if ((H.map['0'].off.f.charAt(j * H.nx + i) !== '.') !== C0.openSpot(x, y) || x < 9 || x > 135 || y < 9) wrong++; }
  ok(wrong === 0, `places a robot cannot be are left out: the map's ${n} grid points are blank exactly where an 18 in robot would touch the HIVE's frame, and none is in a wall`); }
{ // worked out here from the fresh run, not with the page's own code
  const num = c => H.digits.indexOf(c), keys = Object.keys(H.map), at = (k, q) => { const M = H.map[k]; return M.off.f[q] === '.' ? null : { f: [num(M.off.f[q]), num(M.on.f[q])], m: [num(M.off.m[q]), num(M.on.m[q])] }; };
  const sum = k => { const S = [...H.map[k].off.f].map((c, q) => at(k, q)).filter(Boolean), t = f => S.reduce((s, v) => s + f(v), 0), pc = (a, b) => b ? Math.round(100 * a / b) : null;
    return { can: pc(S.filter(v => 2 * v.f[1] >= H.shots).length, S.length), score: [0, 1].map(m => pc(t(v => v.m[m]), t(v => v.f[m]))), made: [0, 1].map(m => pc(t(v => v.m[m]), S.length * H.shots)), worst: Math.min(0, ...S.map(v => 2 * (v.m[1] - v.m[0]))) }; };
  ok(H.shots === 50 && keys.every(k => ['off', 'on'].every(m => H.map[k][m].fired === [...H.map[k][m].f].reduce((s, c) => s + Math.max(0, num(c)), 0) && H.map[k][m].made === [...H.map[k][m].m].reduce((s, c) => s + Math.max(0, num(c)), 0))), 'the totals in the data are the sums of its spots; 50 chances a spot, so one shot is exactly 2 per 100 and nothing is rounded');
  const rows = [...page.matchAll(/<tr data-key="(\w+)"><th scope="row">[^<]*<\/th>((?:<td[^>]*>[^<]*<\/td>)+)<\/tr>/g)].map(r => [r[1], [...r[2].matchAll(/>([^<]*)<\/td>/g)].map(c => c[1].replace('\u2212', '-')).join()]);
  const bad = rows.filter(([k, t]) => { const A = sum(k); return t !== [A.can + '%', ...A.score, ...A.made, A.worst].join(); });
  ok(rows.length === keys.length && bad.length === 0, `the "Exact numbers" table (${rows.length} rows: where you can shoot, scored of 100 allowed, makes of 100 chances, worst spot) equals the fresh run` + (bad.length ? ': ' + JSON.stringify(bad.map(b => [b, sum(b[0])])) : ''));
  const say = { right: 'right', left: 'left', toward: 'toward the HIVE', away: 'away from the HIVE' }, wrong = keys.filter(k => { const [, s, d] = /^(\d+)(\w*)$/.exec(k), A = sum(k), t = HM.headline(H, k).join('');
    return t !== (k === '0' ? `Parked: GhostShot makes no real difference. No drift to correct: ${A.score[0]} of 100 allowed shots score without it, ${A.score[1]} with it.` : `${s} in/s, ${say[d]}: ${A.score[0]} of 100 allowed shots score without GhostShot, ${A.score[1]} with it. Shoot from ${A.can ? A.can + '% of this map.' : 'almost nowhere here.'}${A.worst <= -5 ? ` Worst spot: \u2212${-A.worst}.` : ''}`); });
  ok(wrong.length === 0, `the headline over the map is right for all ${keys.length} speeds and directions, worked out from the fresh run (e.g. "${HM.headline(H, '30right').join('')}")` + (wrong.length ? ' NOT: ' + wrong : ''));
  ok(Math.abs(sum('0').made[1] - sum('0').made[0]) < 1 && sum('0').worst >= -4, `parked really makes no real difference: makes ${sum('0').made.join(' and ')} of 100 chances, worst single spot ${sum('0').worst}`);
  ok(!/\d of 100 allowed shots/.test(fs.readFileSync(path.join(here, '..', 'docs-src', 'template.html'), 'utf8')), 'the headline is not typed into the template');
  let cells = 0, off = 0, losses = 0, patches = 0, blind = [];
  for (const k of keys) { const label = HM.numbers(H, k, []), g = (i, j) => i < 0 || j < 0 || i >= H.nx || j >= H.ny ? null : at(k, j * H.nx + i), gain = v => 2 * v.m[1] - 2 * v.m[0], done = new Set();
    if (label.some(t => t[2] !== gain(g(t[3], t[4])))) off++;
    for (let j = 0; j < H.ny; j++) for (let i = 0; i < H.nx; i++) { const v = g(i, j); if (!v) continue; cells++; const d = gain(v), s = HM.spot(H, k, i, j), want = d < 0 ? 'l' : d > 0 ? 'g' : 2 * v.f[1] < H.shots ? 'h' : v.m[1] * 2 >= H.shots ? 's' : 'm';
      if (s.kind[0] !== want || s.off !== 2 * v.m[0] || s.on !== 2 * v.m[1] || s.on - s.off !== s.gain || s.gain !== d || s.onFired !== 2 * v.f[1]) off++;
      if (d < 0) { losses++; if (!done.has(i + ',' + j)) { const todo = [[i, j]], patch = []; done.add(i + ',' + j); while (todo.length) { const c = todo.pop(); patch.push(c); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = [c[0] + a, c[1] + b], w = g(...q); if (w && gain(w) < 0 && !done.has(q.join())) { done.add(q.join()); todo.push(q); } } }
        if (patch.length > 1) { patches++; if (!label.some(t => t[2] < 0 && patch.some(c => c[0] === t[3] && c[1] === t[4]))) blind.push([k, patch[0]]); } } } } }
  ok(off === 0 && cells === 25 * 552, `gain equals On minus Off in every one of the ${cells} map squares; each has the look of its own numbers (more, fewer, same, holds fire), and every printed number is the gain at its square` + (off ? ` NOT: ${off}` : ''));
  ok(losses > 50 && blind.length === 0, `losses are not hidden: all ${losses} squares that lose any makes have a loss colour, and each of the ${patches} patches of two or more has a minus number printed on it` + (blind.length ? ' NOT: ' + JSON.stringify(blind) : '')); }
{ // the README quotes both benches' tables word for word; the stop-and-go numbers on the page come from a fresh run
  const [heatT, burstT] = runTables(), freshB = runBursts(), B = JSON.parse(freshB), pc = (a, b) => Math.round(100 * a / b), L = B.levels, q = L['120'].all, h = L['240'];
  ok(readme.includes('```text\n' + heatT.trimEnd() + '\n```'), 'the README\'s firing-rule table is, word for word, what a fresh bench/heat.sh prints'); ok(readme.includes('```text\n' + burstT.trimEnd() + '\n```'), 'the README\'s stop-and-go table is, word for word, what a fresh bench/bursts.sh prints');
  ok(freshB === fs.readFileSync(path.join(here, '..', 'docs-src', 'bursts.json'), 'utf8') && B.quoted === '120' && Object.keys(L).join() === '60,120,240', 'the page\'s stop-and-go data equals a fresh run of bench/bursts.sh --json, byte for byte; the quoted level is the one chosen beforehand (120 in/s\u00b2)');
  const S = [h.up, h.braking].map(r => pc(r.on.made, r.on.fired)), line = `Short bursts, assumed 120 in/s\u00b2: ${pc(q.on.made, q.on.fired)}% of fired shots scored, ${pc(q.off.made, q.off.fired)}% without. Accelerating or braking at 240: ${Math.min(...S)} to ${Math.max(...S)}%.`;
  ok(page.includes('<li>' + line + '</li>'), `the Limits line on short bursts is right: "${line}"`); }
{ const guide = fs.readFileSync(path.join(LIB_ROOT, 'docs/GUIDE.md'), 'utf8'), rule = /&& \(!(ghostshot\.)?GhostShot\.enabled \|\| ghost\.valid \|\| parked\)|\(!ghostshot\.GhostShot\.enabled \|\| ghost\.valid \|\| parked\)/, prompt = readme.slice(readme.indexOf('**Paste-ready AI prompt.**'));
  ok(['java', 'kotlin'].every(l => rule.test(snip.use[l].map(r => r[0]).join('\n'))) && rule.test(readme.slice(0, readme.indexOf('## Common shapes'))) && rule.test(guide) && rule.test(prompt), 'the firing rule (in the table, and led, off or parked) is in the page\'s Java and Kotlin, the README, its AI prompt and the guide');
  ok(!/hypot\(GhostShot\.velocityX/.test(readme + guide) && /Outside your table, or no lead\? Don't shoot\./.test(page), 'nothing tells a team to judge "parked" from GhostShot\'s own velocity any more; the page says "Outside your table, or no lead? Don\'t shoot."'); }

// 6
const hrefs = [...page.matchAll(/href="(https:\/\/[^"]+)"/g)].map(m => m[1]);
const raw = facts.repo.replace('github.com', 'raw.githubusercontent.com') + '/' + facts.branch + '/' + facts.filePath;
const allowed = [facts.repo, facts.repo + '#readme', facts.repo + '#name-and-credits', raw, facts.repo + '/blob/' + facts.branch + '/' + facts.filePath, facts.repo + '/archive/refs/heads/' + facts.branch + '.zip',
  facts.repo + '/issues/new?template=robot-test.yml', facts.repo + '/blob/' + facts.branch + '/CONTRIBUTING.md', facts.repo + '/blob/' + facts.branch + '/LICENSE', facts.repo + '/blob/' + facts.branch + '/docs/GUIDE.md'];
const badLinks = hrefs.filter(h => !allowed.includes(h));
ok(badLinks.length === 0, `${hrefs.length} static https links all derive from FACTS.repo/branch/filePath` + (badLinks.length ? ': ' + JSON.stringify(badLinks) : ''));
const unesc = t => t.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const javaPre = (page.match(/<pre[^>]*data-lang="java" data-blk="use"[^>]*><code>([\s\S]*?)<\/code><\/pre>/) || [])[1];   // each line is a block that wraps; its newline is inside it
ok(javaPre && unesc(javaPre) === snip.use.java.map(r => r[0]).join('\n'), 'the Java code block in the static HTML (what shows with JavaScript off) equals SNIPPETS.use.java');
ok(snip.use.java.some(r => r[0] === facts.codeLine), 'the code block holds FACTS.codeLine');
for (const f of ['docs/GUIDE.md', 'CONTRIBUTING.md', 'LICENSE', '.github/ISSUE_TEMPLATE/robot-test.yml']) ok(fs.existsSync(path.join(LIB_ROOT, f)) || fs.existsSync(path.join(here, '..', f)), `footer link target ${f} exists in the library repo or this repo` + '');
ok(page.includes('og:url" content="' + facts.pagesUrl + '"') && page.includes(facts.pagesUrl + 'og.png'), 'share-card URLs use FACTS.pagesUrl');

// 7 the result on the first screen is the map's, worked out, and says it is a simulation
{ const S = facts.scene, A = HM.total(H, HM.key(S.speed, S.dir)), line = `Simulated, ${S.speed} in/s: ${A.score[1]} of 100 fired shots score, ${A.score[0]} without.`;
  ok(page.replace(/<\/?b>/g, '').includes(line) && /<a href="#res">Every spot<\/a>/.test(page) && S.speed === 30 && S.dir === 'right', `the first screen states the map's result for the opening speed and direction, from the fresh bench run ("${line}") and links to the map`); }

// 6b every README anchor the page links to must be a heading in the README (GitHub's slug: lower case, punctuation dropped, spaces to hyphens)
const slug = h => h.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-');
const headings = new Set(readme.split('\n').filter(l => /^#{1,6}\s/.test(l)).map(l => slug(l.replace(/^#+\s*/, ''))));
const anchors = [...new Set([...page.matchAll(/href="https:\/\/github\.com\/[^"#]+#([^"]+)"/g)].map(m => m[1]))];
const missingAnchors = anchors.filter(a => a !== 'readme' && !headings.has(a));
ok(missingAnchors.length === 0, `README anchors used on the page (${anchors.join(', ')}) all exist as README headings` + (missingAnchors.length ? ': MISSING ' + missingAnchors.join(', ') : ''));

// 8
const C = loadCore();
const mine = '[' + C.TABLE.d.map((d, i) => `${d}: ${Math.round(C.TABLE.speed[i])}, ${(C.TABLE.elev[i] * 180 / Math.PI).toFixed(1)}, ${C.TABLE.time[i].toFixed(2)}]`).join(' [');
ok(U.tableLine.includes(mine), `the page's shot table (${C.TABLE.d.length} rows: speed, hood angle, flight time) equals the one bench/run.sh prints for shooter ${b.used}`);
ok(Math.abs(C.FLIGHT - U.flight) < 0.0006, `the page's flightSeconds (${C.FLIGHT.toFixed(4)}) rounds to the benchmark's ${U.flight}`);
ok(snip.init.java.some(r => /flightSeconds = FLIGHT_SECONDS;$/.test(r[0])) && !/0\.733/.test(snip.init.java.concat(snip.use.java).map(r => r[0]).join()), 'the init snippet asks for the team\'s own flight time and does not show the made-up shooter\'s');
// 9 the HIVE the scene draws is the one the simulation shoots at (the scene is built from Core.HIVE, so these can only drift if someone hard-codes a number)
const fieldSrc = fs.readFileSync(path.join(here, '..', 'docs-src', 'scene', 'field.js'), 'utf8'), hiveSrc = fs.readFileSync(path.join(here, '..', 'docs-src', 'scene', 'hive.js'), 'utf8');
const fm = fieldSrc.match(/export const FIELD = \{ w: (\d+), h: (\d+) \}/);
ok(fm && +fm[1] === C.FIELD.w && +fm[2] === C.FIELD.h, `scene/field.js field size equals core.js FIELD (${C.FIELD.w} x ${C.FIELD.h})`);
const robotSrc = fs.readFileSync(path.join(here, '..', 'docs-src', 'scene', 'robot.js'), 'utf8');
ok(new RegExp('MUZZLE = \\{ x: 0, y: ' + C.PHYS.z0 + ' \\}').test(robotSrc), `the robot's muzzle height equals the launch height in core.js (PHYS.z0 = ${C.PHYS.z0} in)`);
ok(new RegExp('BALL_R = ' + C.HIVE.ballR + ';').test(robotSrc), `the scene's ball radius equals the simulation's (${C.HIVE.ballR} in)`);
const hv = C.HIVE, need = { frameW: 49.46, frameD: 38.95, pivotZ: 43.95, pitch: 25.5, openW: 20, openH: 14, deep: 12.04 };
ok(Object.entries(need).every(([k, v]) => Math.abs(hv[k] - v) < 1e-9) && Math.abs(hv.bottomZ - 53.5) < 1e-9, 'core.js HIVE holds the published dimensions: frame 49.46 x 38.95, pivots 43.95 up, 25.5 between HIVEs, opening 20 x 14, 12.04 deep, bottom of the opening 53.5 in');
ok(/buildHive\(HV, POLY\)/.test(hiveSrc) && !/\b49\.46\b|\b38\.95\b|\b43\.95\b/.test(hiveSrc.replace(/\/\/.*$/gm, '')), 'scene/hive.js is built from the simulation\'s HIVE numbers, with none of them hard-coded in code');
console.log(failed ? `\n${failed} FAILED` : '\nsync.mjs: all passed');
process.exit(failed ? 1 : 0);
