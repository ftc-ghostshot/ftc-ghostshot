// Assembles docs/index.html from docs-src/ (template.html, facts.json, snippets.json, heat.json, heatmap.js, core.js, scene/*, ui.js, still-*.webp).
//   node check/build.mjs          write docs/index.html
//   node check/build.mjs --check  exit 1 if docs/index.html is not what the sources build (stale page)
// Needs `npm ci` once (esbuild and three, pinned in package.json).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const src = f => fs.readFileSync(path.join(root, 'docs-src', f), 'utf8');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* three.js is bundled with esbuild. Its MIT notice is kept at the top of the script. */
function threeNotice() {
  const lic = fs.readFileSync(path.join(root, 'node_modules', 'three', 'LICENSE'), 'utf8').trim();
  const ver = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'three', 'package.json'), 'utf8')).version;
  return `/*! three.js r${ver.split('.')[1]} (https://threejs.org), bundled below. License:\n${lic.replace(/\*\//g, '* /')}\n*/`;
}
export function bundleScene() {
  const esbuild = createRequire(import.meta.url)(path.join(root, 'node_modules', 'esbuild'));
  const r = esbuild.buildSync({
    entryPoints: [path.join(root, 'docs-src', 'scene', 'entry.js')], bundle: true, minify: true, format: 'iife', target: 'es2020',
    legalComments: 'none', write: false, logLevel: 'warning', banner: { js: threeNotice() }, absWorkingDir: root
  });
  return r.outputFiles[0].text;
}

/* a few colours for the code block; the page ships the highlighted text, not a highlighter */
function highlight(line) {
  const re = /(\/\/.*$)|\b(import|if|val|else|double|boolean|new)\b|\b([A-Z][A-Za-z0-9_]*)\b|\b(\d+(?:\.\d+)?)\b/g;
  let out = '', i = 0;
  for (const m of line.matchAll(re)) {
    out += esc(line.slice(i, m.index));
    const cls = m[1] ? 'c' : m[2] ? 'k' : m[3] ? 't' : 'n';
    out += `<span class="${cls}">${esc(m[0])}</span>`; i = m.index + m[0].length;
  }
  return out + esc(line.slice(i));
}
/* each line is its own block, so a long one wraps with a hanging indent; the newline stays inside it, so selecting and copying by hand gives the exact text */
const code = rows => rows.map((r, i) => `<span class="ln">${highlight(r[0])}${i < rows.length - 1 ? '\n' : ''}</span>`).join('');
const b64 = f => { const p = path.join(root, 'docs-src', f); return fs.existsSync(p) ? 'data:image/webp;base64,' + fs.readFileSync(p).toString('base64') : 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='; };

/* the score the page shows before and without JavaScript: the same first pass the live scene starts with (GhostShot off, then on) */
export function staticScore(coreText, facts) {
  const C = vm.runInContext(coreText + '\n;Core', vm.createContext({ Math, console }));
  const s = facts.scene, r = C.createRun({ lane: C.laneAt(s.speed, s.dir, s.at[0], s.at[1]), rule: true, seed: s.seed }); r.finish();
  return { off: r.tally[0].inn, on: r.tally[1].inn, offFired: r.tally[0].fired, onFired: r.tally[1].fired, run: r, goalX: C.GOAL.x };
}

/* the numbers in the Limits lines, from the bench output (docs-src/bursts.json); never typed by hand */
export function limitLines(F, B) {
  const L = B.levels, q = L[B.quoted].all, hard = String(Math.max(...Object.keys(L).map(Number))), p = (a, b) => Math.round(100 * a / b);
  const h = [L[hard].up, L[hard].braking].map(r => p(r.on.made, r.on.fired)), v = { accel: B.quoted, hard, hardLow: Math.min(...h), hardHigh: Math.max(...h),
    onScored: p(q.on.made, q.on.fired), offScored: p(q.off.made, q.off.fired) };
  return F.limits.map(l => l.replace(/\{\{(\w+)\}\}/g, (m, k) => { if (!(k in v)) throw new Error('unknown number in a limits line: ' + m); return v[k]; }));
}

export function build() {
  let t = src('template.html');
  const parts = { FACTS: src('facts.json').trim(), SNIPPETS: src('snippets.json').trim(), HEAT: src('heat.json').trim(), HEATMAP: src('heatmap.js').trimEnd(), CORE: src('core.js').trimEnd(), STORY: src('story.js').trimEnd(), UI: src('ui.js').trimEnd() };
  const F = JSON.parse(parts.FACTS), SN = JSON.parse(parts.SNIPPETS);
  const scene = bundleScene().replace(/<\/script/gi, '<\\/script');
  for (const [k, v] of Object.entries({ ...parts, SCENE: scene })) {
    if (v.includes('</script')) throw new Error(k + ' contains a closing script tag');
    t = t.replace('/*' + k + '*/', () => v);
  }
  const sc = staticScore(parts.CORE, F);
  // the maps the page shows before any script runs, and the exact numbers, from docs-src/heat.json
  const H = JSON.parse(parts.HEAT), HM = vm.runInContext(parts.HEATMAP + '\n;HeatMap', vm.createContext({ Math, String })), k0 = HM.key(F.scene.speed, F.scene.dir);
  // the ghost-bot story of the opening case: the finished drawings and the four captions, for the page before (or without) any script
  const { C2, Story } = vm.runInContext(parts.CORE + '\n' + parts.STORY + '\n;({ C2: Core, Story })', vm.createContext({ Math, console })), tale = Story.make(C2, F.scene), A0 = HM.total(H, k0);
  const hd = HM.headline(H, k0), cell = v => v === null ? 'none' : v;
  const rows = Object.keys(H.map).map(k => { const c = HM.split(k), A = HM.total(H, k); return `<tr data-key="${k}"><th scope="row">${c.speed ? c.speed + ' ' + c.dir : 'Parked'}</th><td>${A.from[1]}%</td><td data-m="0">${cell(A.score[0])}</td><td data-m="1">${cell(A.score[1])}</td><td data-m="0">${A.made[0]}</td><td data-m="1">${A.made[1]}</td><td>${HM.sign(A.worst)}</td></tr>`; }).join('');
  const limits = limitLines(F, JSON.parse(src('bursts.json')));
  const fill = {
    STILL_LIGHT: b64('still-light.webp'), STILL_DARK: b64('still-dark.webp'),
    STATIC_STEPS: Story.captions(C2, tale).map(c => `<li>${esc(c)}</li>`).join(''), PLAN: Story.plan(C2, tale, Story.DONE, 340, 290), TABLE: Story.table(C2, tale, Story.DONE, 340),
    PAYOFF: `Simulated, ${F.scene.speed} in/s: <b>${A0.score[1]} of 100 fired shots score,</b> ${A0.score[0]} without.`,
    MAP: HM.svg(H, k0, F.scene.at, sc.goalX), HEADLINE: `${hd[0]}<b>${hd[1]}</b>${hd[2]}`,
    NEED: esc(SN.need), USE_TITLE: esc(SN.use.title), USE_HEAD: esc(SN.use.head), USE_NOTE: esc(SN.use.note),
    CODE_JAVA: code(SN.use.java), CODE_KOTLIN: code(SN.use.kotlin),
    INIT_JAVA: code(SN.init.java), INIT_KOTLIN: code(SN.init.kotlin),
    GRADLE: esc(F.gradleDep), GRADLE_REPO: esc(F.gradleRepo), ROWS: rows, LIMITS: limits.map(l => `<li>${esc(l)}</li>`).join(''),
    RAW_URL: F.repo.replace('github.com', 'raw.githubusercontent.com') + '/' + F.branch + '/' + F.filePath, REPO: F.repo
  };
  for (const [k, v] of Object.entries(fill)) t = t.split('/*' + k + '*/').join(v);
  // plain-text facts, filled in the static HTML so the page reads right with JavaScript off
  const facts = { version: F.version, heatShots: H.shots };
  for (const [k, v] of Object.entries(facts)) t = t.replace(new RegExp('(data-fact="' + k + '">)(</)'), (m, a, z) => a + esc(v) + z);
  return t;
}
const out = process.env.PAGE ? path.resolve(process.env.PAGE) : path.join(root, 'docs', 'index.html');   // PAGE=/some/file.html: build or check there, and leave the live page alone
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = build();
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    if (cur !== html) { console.log('FAIL docs/index.html is stale: run node check/build.mjs'); process.exit(1); }
    console.log('PASS docs/index.html equals the build of docs-src/ (' + Buffer.byteLength(html) + ' bytes)');
  } else { fs.writeFileSync(out, html); console.log('wrote ' + path.relative(root, out) + ', ' + Buffer.byteLength(html) + ' bytes'); }
}
