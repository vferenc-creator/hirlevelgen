// Felületi (UI) tesztek: a program böngészőmódban, elszigetelt demó-beállításokkal és hamis külső
// szolgáltatásokkal fut, a tesztek a felületet kattintgatják végig, oda-vissza.
// A forgatókönyvek független csoportokban, egymás mellett futnak: minden csoportnak saját programja,
// portja, beállítás-mappája, hamis szolgáltatásai és böngésző-munkamenete van.
//
// Használat:  node uitest/run.js <EnergofishHirlevel.exe> [kimeneti mappa] [--csoport=a,b]
// Kilépési kód: 0 = minden rendben, 1 = hiba (a részletek és képernyőképek a kimeneti mappában).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('./lib');

const MAX_PARALLEL = Number(process.env.UITESZT_PARHUZAM) || 5;

// lepes: ennyi lépésnek kell lefutnia (új lépésnél ezt is át kell írni – így egy sem veszhet el);
// mp: nagyjábóli futásidő, a leghosszabb csoport indul elsőként; seed: előkészítés (lásd elokeszites.js)
const GROUPS = [
  { id: 'szerkesztes', lepes: 34, mp: 47, files: ['01-indulas', '02-partnerek', '03-tartalom', '04-termekek', '11-zaras'] },
  { id: 'kuldes', lepes: 35, mp: 65, seed: { groups: ['B2B_HU', 'B2B_SK'], products: 4 },
    files: ['05-elonezet', '06-ellenorzes', '07-generalas', '08-kuldes', '09-kampanyok', '10-beallitasok', '11-zaras'] },
  { id: 'hibak', lepes: 13, mp: 50, seed: { groups: ['B2B_HU'], products: 4, tab: 'generalas', postmark: true }, files: ['12-hibak', '11-zaras'] },
  { id: 'postmark', lepes: 10, mp: 42, seed: { groups: ['B2B_HU'], products: 2, tab: 'kuldes', postmark: true }, files: ['13-postmark-hibak', '11-zaras'] },
  { id: 'keptar', lepes: 15, mp: 30, seed: { groups: ['B2B_HU'], products: 1, tab: 'kuldes', postmark: true }, files: ['19-szerverhiba', '14-keptar', '11-zaras'] },
  { id: 'behuzas', lepes: 15, mp: 29, seed: {}, files: ['15-behuzas', '16-halmaz', '11-zaras'] },
  { id: 'idozites', lepes: 10, mp: 50, seed: { groups: ['B2B_HU'], products: 3, tab: 'kuldes', postmark: true }, files: ['17-idozites', '11-zaras'] },
  { id: 'kornyezet', lepes: 15, mp: 50, seed: { groups: ['B2B_HU'], products: 3, tab: 'adatok', postmark: true }, files: ['18-kornyezet', '11-zaras'] },
  { id: 'vpn', lepes: 5, mp: 30, files: ['25-vpn', '11-zaras'] },
  { id: 'mintaor', lepes: 9, mp: 40, seed: { groups: ['B2B_HU'], tab: 'tartalom', postmark: true, sample: true }, files: ['24-mintaor', '11-zaras'] },
  { id: 'akcio', lepes: 10, mp: 40, seed: { groups: ['B2B_HU'], products: 0, tab: 'termekek', postmark: true }, files: ['22-akcio', '23-tajekoztato', '11-zaras'] },
  { id: 'hirek', lepes: 13, mp: 45, seed: { groups: ['B2B_HU'], products: 0, tab: 'termekek', postmark: true }, files: ['20-hirek', '21-bejelentes', '11-zaras'] },
];

async function runGroup(g, env) {
  const { exe, outDir, browser } = env;
  const runner = new L.Runner(outDir, g.id);
  const t0 = Date.now();
  const cleanup = [];
  let work = '';
  try {
    work = fs.mkdtempSync(path.join(os.tmpdir(), 'hirlevelgen-ui-'));
    const fakes = await L.startFakes();
    cleanup.push(() => fakes.close());
    const ctx = { app: null, fakes, work, outDir, runner, L };
    cleanup.push(() => { if (ctx.app) ctx.app.proc.kill(); });
    ctx.app = await L.startApp(exe, work, fakes);
    const context = await browser.newContext(Object.assign({ viewport: { width: 1600, height: 1000 }, locale: 'hu-HU', acceptDownloads: true }, g.context || {}));
    cleanup.push(() => context.close());
    context.setDefaultTimeout(8000);
    const page = ctx.page = await context.newPage();
    // a hibaüzenetek (toast) gyűjtése a lapon – csak a fő lapon (a minta-levelek iframe-jei homokozóban
    // futnak, oda nem kerülhet szkript); minden betöltés (pl. kampány megnyitása) után újra
    const watchToasts = () => page.evaluate(() => {
      if (window.__toastsWatched) return;
      const box = document.getElementById('toasts');
      if (!box) return;
      window.__toastsWatched = true;
      window.__toasts = window.__toasts || [];
      const add = n => {
        if (n.classList && n.classList.contains('toast')) {
          const kind = ['err', 'warn', 'ok', 'info'].find(k => n.classList.contains(k)) || 'info';
          window.__toasts.push({ kind, text: n.innerText });
        }
      };
      box.childNodes.forEach(add); // ami már a figyelő előtt megjelent
      new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(add))).observe(box, { childList: true });
    }).catch(() => {});
    page.on('load', () => { watchToasts(); });
    ctx.watchToasts = watchToasts; // a segédfüggvények is hívják: újratöltés után a figyelő még hiányozhat
    // a leiratkozó link a böngészőből sem hívható meg
    await page.route(/leiratkozas/i, route => { runner.problems.push('a böngésző leiratkozó linket hívott: ' + route.request().url()); route.abort(); });
    runner.attach(page);
    ctx.open = async () => {
      await page.goto(ctx.app.url);
      await page.waitForFunction(() => typeof S !== 'undefined' && S.fields && document.querySelector('.pane.active'));
      await watchToasts();
    };
    // a program újraindítása ugyanazzal a beállítás-mappával és porttal; between: teendő a két futás között
    ctx.restart = async between => {
      await page.goto('about:blank');
      await L.stopApp(ctx.app);
      if (between) await between();
      ctx.app = await L.startApp(exe, work, fakes, ctx.app.port);
      await ctx.open();
    };
    await ctx.open();
    if (g.seed) await require('./elokeszites')(ctx, g.seed);
    for (const f of g.files) await require('./scenarios/' + f)(ctx);
    if (fakes.state.unsubCalled) runner.fail('KRITIKUS: a leiratkozó linket meghívták!', `${fakes.state.unsubCalled} hívás`);
  } catch (e) {
    runner.fail('A csoport futása megszakadt', e.stack || String(e));
  } finally {
    for (const f of cleanup.reverse()) await Promise.resolve().then(f).catch(() => {});
  }
  if (runner.results.length !== g.lepes) runner.fail('Lépések száma', `${runner.results.length} lépés futott le, ${g.lepes} kellene`);
  // sikeres csoport munkamappája nem marad ott; hiba esetén megmarad a vizsgálathoz
  if (runner.results.every(r => r.ok)) { try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { /* az ideiglenes mappában maradhat */ } }
  return { id: g.id, ms: Date.now() - t0, results: runner.results };
}

async function main() {
  const args = process.argv.slice(2);
  const only = args.filter(a => a.startsWith('--csoport=')).flatMap(a => a.slice(10).split(','));
  const [exe, out] = args.filter(a => !a.startsWith('--'));
  if (!exe || !fs.existsSync(exe)) throw new Error('add meg a program exe-jét: node uitest/run.js <exe> [kimenet]');
  for (const id of only) if (!GROUPS.some(g => g.id === id)) throw new Error('nincs ilyen csoport: ' + id);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = out || path.join(os.tmpdir(), 'hirlevelgen-uiteszt-' + stamp);
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (/^hiba-.*\.png$|^eredmeny\.json$/.test(f)) fs.unlinkSync(path.join(outDir, f)); // az előző futásé
  const queue = GROUPS.filter(g => !only.length || only.includes(g.id)).sort((a, b) => b.mp - a.mp);
  const expected = queue.reduce((n, g) => n + g.lepes, 0);
  const t0 = Date.now();
  const { chromium } = L.loadPlaywright();
  const browser = await chromium.launch({ executablePath: L.findBrowser() });
  const done = [];
  const env = { exe: path.resolve(exe), outDir, browser };
  const worker = async () => { while (queue.length) done.push(await runGroup(queue.shift(), env)); };
  try {
    await Promise.all(Array.from({ length: MAX_PARALLEL }, worker));
  } finally {
    await browser.close().catch(() => {});
  }
  const results = done.flatMap(g => g.results);
  const failed = results.filter(r => !r.ok);
  const steps = results.filter(r => !r.extra).length; // a csoport-szintű hibák nem lépések
  const ms = Date.now() - t0;
  fs.writeFileSync(path.join(outDir, 'eredmeny.json'), JSON.stringify({ started: stamp, ms, total: steps, expected, failed: failed.length,
    groups: done.map(g => ({ id: g.id, ms: g.ms, steps: g.results.filter(r => !r.extra).length })), results }, null, 2));
  console.log('\nCsoportok: ' + done.map(g => `${g.id} ${(g.ms / 1000).toFixed(0)} s`).join(', '));
  const bad = failed.length || steps !== expected;
  console.log(`${steps} lépés, ${failed.length} hibás, ${(ms / 1000).toFixed(1)} s (várt: ${expected} lépés) – részletek: ${outDir}`);
  process.exitCode = bad ? 1 : 0;
}

main().catch(e => { console.error(e); console.log('HIBA a tesztfuttató leállt: ' + e.message); process.exitCode = 1; });
