// Felületi (UI) tesztek: a program böngészőmódban, elszigetelt demó-beállításokkal és hamis külső
// szolgáltatásokkal fut, a tesztek a felületet kattintgatják végig, oda-vissza.
//
// Használat:  node uitest/run.js <EnergofishHirlevel.exe> [kimeneti mappa]
// Kilépési kód: 0 = minden rendben, 1 = hiba (a részletek és képernyőképek a kimeneti mappában).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('./lib');

async function main() {
  const exe = process.argv[2];
  if (!exe || !fs.existsSync(exe)) throw new Error('add meg a program exe-jét: node uitest/run.js <exe> [kimenet]');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = process.argv[3] || path.join(os.tmpdir(), 'hirlevelgen-uiteszt-' + stamp);
  fs.mkdirSync(outDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hirlevelgen-ui-'));
  const fakes = await L.startFakes();
  const app = await L.startApp(path.resolve(exe), work, fakes);
  const { chromium } = L.loadPlaywright();
  const browser = await chromium.launch({ executablePath: L.findBrowser() });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'hu-HU', acceptDownloads: true });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  // a hibaüzenetek (toast) gyűjtése a lapon – csak a fő lapon (a minta-levelek iframe-jei homokozóban
  // futnak, oda nem kerülhet szkript); minden betöltés (pl. kampány megnyitása) után újra
  const watchToasts = () => page.evaluate(() => {
    if (window.__toastsWatched) return;
    window.__toastsWatched = true;
    window.__toasts = window.__toasts || [];
    const box = document.getElementById('toasts');
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
      if (n.classList && n.classList.contains('toast')) {
        const kind = ['err', 'warn', 'ok', 'info'].find(k => n.classList.contains(k)) || 'info';
        window.__toasts.push({ kind, text: n.innerText });
      }
    }))).observe(box, { childList: true });
  }).catch(() => {});
  page.on('load', () => { watchToasts(); });
  // a leiratkozó link a böngészőből sem hívható meg
  await page.route(/leiratkozas/i, route => { runner.problems.push('a böngésző leiratkozó linket hívott: ' + route.request().url()); route.abort(); });
  const runner = new L.Runner(outDir);
  runner.attach(page);
  const ctx = { page, app, fakes, work, outDir, runner, L };
  const t0 = Date.now();
  try {
    await page.goto(app.url);
    await page.waitForFunction(() => typeof S !== 'undefined' && S.fields && document.querySelector('.pane.active'));
    await watchToasts();
    for (const mod of ['./scenarios/01-indulas', './scenarios/02-partnerek', './scenarios/03-tartalom', './scenarios/04-termekek',
      './scenarios/05-elonezet', './scenarios/06-ellenorzes', './scenarios/07-generalas', './scenarios/08-kuldes',
      './scenarios/09-kampanyok', './scenarios/10-beallitasok', './scenarios/11-zaras']) {
      await require(mod)(ctx);
    }
  } finally {
    const failed = runner.results.filter(r => !r.ok);
    const report = { started: stamp, ms: Date.now() - t0, total: runner.results.length, failed: failed.length, results: runner.results,
      unsubCalled: fakes.state.unsubCalled || 0, naplo: app.naplo().split('\n').slice(-60) };
    fs.writeFileSync(path.join(outDir, 'eredmeny.json'), JSON.stringify(report, null, 2));
    await browser.close().catch(() => {});
    app.proc.kill();
    await fakes.close();
    console.log(`\n${runner.results.length} lépés, ${failed.length} hibás, ${(report.ms / 1000).toFixed(1)} s – részletek: ${outDir}`);
    if (fakes.state.unsubCalled) console.log('KRITIKUS: a leiratkozó linket meghívták!');
    process.exitCode = failed.length || fakes.state.unsubCalled ? 1 : 0;
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
