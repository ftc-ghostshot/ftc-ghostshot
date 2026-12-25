// Shared: pull the page's own scripts and data blocks out of docs/index.html and evaluate them headless.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const PAGE = path.join(here, '..', 'docs', 'index.html');
export const html = () => fs.readFileSync(PAGE, 'utf8');
export function scriptText(id) {
  const m = html().match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'));
  if (!m) throw new Error('no script ' + id);
  return m[1];
}
export function loadCore() {
  const ctx = vm.createContext({ Math, console });
  return vm.runInContext(scriptText('core') + '\n;Core', ctx);
}
export function jsonBlock(id) {
  const m = html().match(new RegExp('<script type="application/json" id="' + id + '">([\\s\\S]*?)</script>'));
  return JSON.parse(m[1]);
}
// Java tools: JAVA_HOME (PATH if unset); library source folder GHOSTSHOT_JAVA_SRC (default ../src/main/java)
export const jbin = n => (process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', n) : n);
export const LIB_SRC = process.env.GHOSTSHOT_JAVA_SRC || path.join(here, '..', 'src', 'main', 'java');
export const LIB_ROOT = process.env.GHOSTSHOT_LIB || path.join(here, '..');
export const here_ = here;
