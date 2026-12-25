// Runs the library's bench/run.sh and parses its tables.
//   node check/bench.mjs            print the parsed tables as JSON
//   node check/bench.mjs --readme   put the tables of bench/heat.sh and bench/bursts.sh into the library's README
//   node check/bench.mjs --write    copy the HIVE tables and the version into docs-src/facts.json (hive.*, version) and the heat map into docs-src/heat.json
// Env: GHOSTSHOT_LIB = the library repo folder (default: the folder above this one), JAVA_HOME = a JDK 11+.
// The HIVE part of the output has two made-up shooters (1: the wheel keeps up, 2: one fixed wheel speed). The line "the page uses shooter N" is the bench's own rule, decided on parked shots only.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const LIB = process.env.GHOSTSHOT_LIB || path.join(here, '..');
export const HIVE_IDS = { 'parked': 'parked', '20 in/s across': 'across20', '40 in/s across': 'across40', '40 in/s toward the HIVE': 'toward40', '40 in/s away from the HIVE': 'away40' };
function parseShooter(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^(.*\S)\s+(\d+)\s+(\d+)$/);
    if (m && HIVE_IDS[m[1].trim()]) rows.push({ case: m[1].trim(), id: HIVE_IDS[m[1].trim()], off: +m[2], on: +m[3] });
  }
  const tableLine = (text.match(/^table \(distance in:.*$/m) || [''])[0];
  const info = (text.match(/^table: (\d+) distances (\d+)\.\.(\d+) in; flight time ([\d.]+) to ([\d.]+) s across the table, GhostShot\.flightSeconds = ([\d.]+) /m) || []);
  const wheel = (text.match(/one fixed wheel speed \((\d+) in\/s\)/) || [])[1];
  return { rows, tableLine, n: +info[1], lo: +info[2], hi: +info[3], flightMin: +info[4], flightMax: +info[5], flight: +info[6], wheel: wheel ? +wheel : null };
}
/* the heat map: bench/heat.sh --json, word for word (docs-src/heat.json is exactly this output) */
const script = (name, ...args) => {
  const env = { ...process.env }; if (process.env.JAVA_HOME) env.PATH = path.join(process.env.JAVA_HOME, 'bin') + path.delimiter + env.PATH;
  return execFileSync('bash', [path.join(LIB, 'bench', name), ...args], { env, maxBuffer: 1 << 24 }).toString();
};
export const runHeat = () => script('heat.sh', '--json');
/* stop-and-go: bench/bursts.sh --json, word for word (docs-src/bursts.json) */
export const runBursts = () => script('bursts.sh', '--json');
/* the two benches' printed tables, which the README quotes word for word */
export const runTables = () => [script('heat.sh'), script('bursts.sh')];
export function runBench() {
  const env = { ...process.env };
  if (process.env.JAVA_HOME) env.PATH = path.join(process.env.JAVA_HOME, 'bin') + path.delimiter + env.PATH;
  const text = execFileSync('bash', [path.join(LIB, 'bench', 'run.sh')], { env, maxBuffer: 1 << 24 }).toString();
  const cut = text.indexOf('HIVE benchmark:'), generic = cut < 0 ? text : text.slice(0, cut), hiveText = cut < 0 ? '' : text.slice(cut);
  const i1 = hiveText.indexOf('SHOOTER 1:'), i2 = hiveText.indexOf('SHOOTER 2:'), iu = hiveText.indexOf('parked row of shooter 2');
  const shooters = { 1: parseShooter(hiveText.slice(i1, i2 < 0 ? undefined : i2)), 2: i2 < 0 ? null : parseShooter(hiveText.slice(i2, iu < 0 ? undefined : iu)) };
  const used = +((hiveText.match(/the page uses shooter (\d)/) || [0, 1])[1]);
  const check = (hiveText.match(/^check: .*$/m) || [''])[0];
  const checkDiff = (check.match(/largest difference ([\d.e+-]+) in, ([\d.e+-]+) rad/) || []).slice(1).map(Number);
  const shots = +((generic.match(/^(\d+) shots per cell/m) || [0, 0])[1]);
  const hiveShots = +((hiveText.match(/^(\d+) shots per cell/m) || [0, 0])[1]);
  let commit = '', version = '';
  try { commit = execFileSync('git', ['-C', LIB, 'rev-parse', '--short', 'HEAD']).toString().trim(); } catch (e) { /* not a git folder */ }
  try { version = (fs.readFileSync(path.join(LIB, 'build.gradle'), 'utf8').match(/version\s*=\s*findProperty\('pubVersion'\)\s*\?:\s*'([^']+)'/) || [])[1] || ''; } catch (e) { /* none */ }
  return { text, hiveText, shooters, used, check, checkDiff, shots, hiveShots, commit, version };
}
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--readme')) {   // puts the two benches' tables, word for word, into the README's fences that start with their first words
  const f = path.join(LIB, 'README.md'); let t = fs.readFileSync(f, 'utf8');
  for (const out of runTables()) { const head = '```text\n' + out.slice(0, 12), i = t.indexOf(head), j = t.indexOf('\n```', i + 8); if (i < 0 || j < 0) throw new Error('no fence starting with ' + out.slice(0, 12)); t = t.slice(0, i + 8) + out.trimEnd() + t.slice(j); }
  fs.writeFileSync(f, t); console.log('README tables updated: bench/heat.sh, bench/bursts.sh');
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = runBench();
  if (process.argv.includes('--write')) {
    const f = path.join(here, '..', 'docs-src', 'facts.json');
    const facts = JSON.parse(fs.readFileSync(f, 'utf8'));
    const pick = s => s && { wheel: s.wheel, lo: s.lo, hi: s.hi, flightMin: s.flightMin, flightMax: s.flightMax, flight: s.flight, rows: s.rows.map(x => ({ id: x.id, off: x.off, on: x.on })) };
    const U = r.shooters[r.used];
    facts.hive = { ...facts.hive, used: r.used, lo: U.lo, hi: U.hi, wheel: U.wheel, flight: U.flight, flightMin: U.flightMin, flightMax: U.flightMax, shooters: { 1: pick(r.shooters[1]), 2: pick(r.shooters[2]) }, rows: r.shooters[r.used].rows.map(x => ({ id: x.id, off: x.off, on: x.on })), shots: r.hiveShots, commit: r.commit };
    if (r.version) facts.version = r.version;
    fs.writeFileSync(f, JSON.stringify(facts, null, 2) + '\n');
    fs.writeFileSync(path.join(here, '..', 'docs-src', 'heat.json'), runHeat()); fs.writeFileSync(path.join(here, '..', 'docs-src', 'bursts.json'), runBursts()); console.log('heat.json and bursts.json updated: bench/heat.sh --json, bench/bursts.sh --json');
    console.log(`facts.json updated: shooter ${r.used} used, ${r.shooters[r.used].rows.length} HIVE rows, ${r.hiveShots} shots per cell, commit ${r.commit}, version ${facts.version}`);
  } else console.log(JSON.stringify({ shooters: r.shooters, used: r.used, check: r.check, shots: r.shots, hiveShots: r.hiveShots, commit: r.commit, version: r.version }, null, 1));
}
