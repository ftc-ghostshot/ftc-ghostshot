// Launch headless Chromium through playwright-core.
// Config by environment: PLAYWRIGHT_CORE (path or name of playwright-core, default "playwright-core"),
// CHROMIUM_PATH (a chrome or chrome-headless-shell binary; Playwright's own browser is used if unset).
exports.launch = async () => {
  const pw = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
  const opts = { args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] };
  if (process.env.CHROMIUM_PATH) opts.executablePath = process.env.CHROMIUM_PATH;
  const browser = await pw.chromium.launch(opts);
  return { pw, browser };
};
