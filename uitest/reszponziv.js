// Részletes reszponzivitásteszt: minden beépített sablon × 3 tartalom (minta, nagyon hosszú, szinte üres) ×
// a levelezők viselkedése × sok szélesség, valódi böngészőmotorokban. A leveleket a program tölti ki.
//
// Használat:  node uitest/reszponziv.js <EnergofishHirlevel.exe> [kimeneti mappa] [--bongeszo=chromium,firefox]
// Kilépési kód: 0 = nincs hiba. Részletek: <kimeneti mappa>/reszponziv.json és reszponziv.md
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const L = require('./lib');

const DATA = path.join(L.ROOT, 'internal', 'hirlevel', 'testdata');
const WIDTHS = [280, 300, 320, 344, 360, 375, 384, 390, 393, 412, 430, 460, 481, 500, 520, 540, 560, 591, 600, 620, 641, 700, 768, 820, 1024, 1025, 1280, 1600];

// A levelezők viselkedése. Forrás: docs/RESZPONZIV-SZABALYOK.md 1. pont, caniemail.com.
const CALC = /[a-z-]+\s*:\s*[^;"{}]*calc\((?:[^()]|\([^()]*\))*\)[^;"{}]*;?/gi;
const noStyle = s => s.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
const noMedia = s => s.replace(/@media\b/gi, '@media (min-width:100000px) and');
const zoom = k => s => s.replace(/font-size:(\d+(?:\.\d+)?)px/gi, (m, n) => (+n < 3 ? m : `font-size:${(+n * k).toFixed(2)}px`)); // az Android betűméret-beállítása csak a betűt nagyítja
const CLIENTS = [
  { id: 'teljes', name: 'Teljes támogatás: iPhone / Mac Mail, Samsung Email, Gmail (Google-fiók)', fn: s => s },
  { id: 'lusta', name: 'Lusta Android: Gmail app céges (nem Google) fiókkal – nincs stílus, nincs calc', fn: s => noStyle(s).replace(CALC, '') },
  { id: 'nostyle', name: 'Stílusblokk nélkül, calc-kal: egyes androidos IMAP-levelezők', fn: noStyle },
  { id: 'nomedia', name: 'Média-lekérdezés nélkül: Thunderbird, keskeny olvasópanel', fn: noMedia },
  { id: 'panel', name: 'Outlook web / új Outlook / Outlook mobil, Yahoo: nincs média-lekérdezés és calc', fn: s => noMedia(s).replace(CALC, '') },
  { id: 'nagybetu', name: 'Nagyított betű (130%), teljes támogatással', fn: zoom(1.3) },
  { id: 'lusta-nagybetu', name: 'Nagyított betű (130%) lusta Androidon', fn: s => zoom(1.3)(noStyle(s).replace(CALC, '')) },
  { id: 'kepnelkul', name: 'Letiltott képek lusta Androidon', fn: s => noStyle(s).replace(CALC, '').replace(/(<img\b[^>]*?)\ssrc="[^"]*"/gi, '$1 src=""') },
];

// --- a levelek kitöltése a programmal

async function letters(page) {
  const samples = {};
  for (const f of fs.readdirSync(DATA)) { const m = f.match(/^tartalom-(v\d.*)\.json$/); if (m) samples[m[1]] = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8').replaceAll('../assets', '{assets}')); }
  const base = JSON.parse(fs.readFileSync(path.join(DATA, 'tartalom-minta.json'), 'utf8').replaceAll('../assets', '{assets}'));
  return page.evaluate(async ({ samples, base }) => {
    const flat = o => { const r = {}; (function go(v, k) { if (v && typeof v === 'object') { for (const x in v) go(v[x], x === 'text' && 'url' in v && Object.keys(v).length === 2 ? k : (k ? k + '.' : '') + x); } else r[k] = String(v == null ? '' : v); })(o, ''); return r; };
    const start = JSON.stringify(S.state);
    const LONG = 'Megszentségteleníthetetlenségeskedéseitekért';
    const fit = (n, w) => { let s = w; while (Array.from(s).length < n) s += ' hosszabb szöveg ' + w; return Array.from(s).slice(0, n).join('').trim(); };
    const res = [];
    for (const t of S.templates.filter(x => !x.custom)) for (const content of ['minta', 'hosszu', 'ures']) {
      S.state = JSON.parse(start);
      const c = S.state.content, raw = samples[t.id] || base, f = flat(raw);
      for (const x of S.fields) if (x.key in f && !/^(assets|note\.greeting)/.test(x.key)) c[x.key] = f[x.key];
      const items = Object.values((raw.offer && raw.offer.items) || base.offer.items);
      S.state.products = items.map(x => Object.assign({ on: true }, x));
      if (content === 'hosszu') {
        for (const x of S.fields) {
          if (x.group === 'halado' || x.group === 'kapcsolo' || x.key === 'promo.theme' || /\.on$/.test(x.key)) continue;
          if (x.kind === 'text' || x.kind === 'textarea') c[x.key] = fit(Math.max(x.soft || 40, 12), LONG);
          if (x.kind === 'image' && x.key !== 'note.signer.portrait') c[x.key] = '{assets}/cover-balaton-1200x660.jpg';
          if (x.kind === 'url' && x.key !== 'assets.base') c[x.key] = 'https://energofish.hu/hosszu';
        }
        for (let n = 1; n <= 8; n++) c[`news.items.${n}.on`] = '1';
        S.state.products = Array.from({ length: 7 }, (_, i) => ({ on: true, code: 'T82753-204-HOSSZU-KOD-' + i, name: fit(60, LONG), desc: fit(70, LONG), price: '1 234 567 Ft + áfa', oldPrice: '2 345 678 Ft + áfa', deal: '−50% december 31-ig, kifutó', cta: 'Megrendelés azonnal', image: items[0].image, url: 'https://energofish.hu/p' }));
      }
      if (content === 'ures') {
        for (const x of S.fields) if (!x.required && x.group !== 'kapcsolo' && x.key !== 'promo.theme') c[x.key] = '';
        c['news.items.1.on'] = '1'; c['news.items.1.title'] = 'Egyetlen hír';
        S.state.products = t.hasPromo ? [] : S.state.products.slice(0, 1);
      }
      S.state.template = t.id;
      await syncNow(); await S.syncing;
      const html = await (await fetch('/api/preview?p=-1&tpl=' + t.id, { headers: { 'X-Token': TOKEN } })).text();
      res.push({ tpl: t.id, content, html });
    }
    S.state = JSON.parse(start);
    return res;
  }, { samples, base });
}

// Tudatosan elfogadott: egy hosszú szó kettétörhet, ha fizikailag nem fér ki (320 px alatti kijelző, vagy nagyított
// betű 412 px alatt) – ilyenkor sem lóghat ki. A szélsőségesen hosszú próbaszövegnél a pár képpontnyi eltolódás sem hiba.
function turheto(type, j, W) {
  if (type === 'szó közepén tör') return W < (/nagybetu/.test(j.client) ? 412 : 320);
  return type === 'nem középen' && j.content === 'hosszu' && W < 320;
}

function prepare(list) {
  const jobs = [];
  for (const l of list) {
    let html = l.html.replace(/https:\/\/images\.energofish\.hu\/[^"]+/g, '/assets/portre-helyettesito.png'); // hálózat nélkül fut
    if (l.content === 'hosszu') html = html.replaceAll('nagy.attila@energofish.hu', 'nagyon.hosszunevu.teruletikepviselo@energofish.hu').replaceAll('Nagy Attila', 'Megszentségteleníthetetlen-Kovácsházy Bartholoméusz');
    for (const c of CLIENTS) jobs.push({ id: `${l.tpl}~${l.content}~${c.id}.html`, tpl: l.tpl, content: l.content, client: c.id, html: c.fn(html) });
  }
  return jobs;
}

// --- böngészők

function browsers(only) {
  const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
  const find = rel => pf.map(d => path.join(d, rel)).find(p => fs.existsSync(p));
  const chromeArgs = (dir, url) => ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', `--user-data-dir=${dir}`, '--window-size=1700,1000', url];
  const all = [
    { id: 'chromium', exe: L.findBrowser(), args: chromeArgs },
    { id: 'chrome', exe: find('Google\\Chrome\\Application\\chrome.exe'), args: chromeArgs },
    { id: 'edge', exe: find('Microsoft\\Edge\\Application\\msedge.exe'), args: chromeArgs },
    { id: 'firefox', exe: find('Mozilla Firefox\\firefox.exe'), args: (dir, url) => ['-headless', '-no-remote', '-profile', dir, url] },
  ];
  return all.filter(b => b.exe && (!only || only.includes(b.id)));
}

async function run(b, jobs) {
  const byId = new Map(jobs.map(j => [j.id, j]));
  let done;
  const result = new Promise(r => { done = r; });
  const srv = http.createServer((q, r) => {
    const send = (type, body) => { r.setHeader('Content-Type', type); r.end(body); };
    const u = decodeURIComponent(q.url.split('?')[0]);
    if (u === '/') return send('text/html; charset=utf-8', '<!DOCTYPE html><meta charset="utf-8"><title>Reszponzivitás</title><body><script src="/meres.js"></script>');
    if (u === '/meres.js') return send('text/javascript; charset=utf-8', fs.readFileSync(path.join(__dirname, 'reszponziv-meres.js')));
    if (u === '/feladatok') return send('application/json', JSON.stringify({ widths: WIDTHS, parallel: 6, jobs: jobs.map(({ html, ...j }) => j) }));
    if (u.startsWith('/level/') && byId.has(u.slice(7))) return send('text/html; charset=utf-8', byId.get(u.slice(7)).html);
    if (u === '/eredmeny') { const parts = []; q.on('data', d => parts.push(d)); q.on('end', () => { r.end('ok'); done(JSON.parse(Buffer.concat(parts).toString('utf8'))); }); return undefined; }
    const f = path.join(L.ROOT, 'assets', path.basename(u));
    if (u.startsWith('/assets/') && fs.existsSync(f)) return send(f.endsWith('.png') ? 'image/png' : 'image/jpeg', fs.readFileSync(f));
    r.statusCode = 404; return r.end();
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hirlevelgen-ui-resz-')); // saját, ideiglenes profil
  const p = spawn(b.exe, b.args(dir, `http://127.0.0.1:${srv.address().port}/`), { stdio: 'ignore' });
  const timer = setTimeout(() => done({ ok: false, error: 'időtúllépés' }), 240000);
  const t0 = Date.now();
  const res = await result;
  clearTimeout(timer);
  try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) { /* már kilépett */ }
  srv.closeAllConnections(); srv.close();
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { /* a profil még zárolt: a TEMP-ben marad */ }
  return Object.assign(res, { browser: b.id, seconds: (Date.now() - t0) / 1000 });
}

(async () => {
  const args = process.argv.slice(2), exe = args.find(a => !a.startsWith('--'));
  const outDir = args.filter(a => !a.startsWith('--'))[1] || path.join(os.tmpdir(), 'hirlevelgen-reszponziv');
  const only = (args.find(a => a.startsWith('--bongeszo=')) || '').slice(11).split(',').filter(Boolean);
  if (!exe) throw new Error('használat: node uitest/reszponziv.js <exe> [mappa] [--bongeszo=…]');
  fs.mkdirSync(outDir, { recursive: true });
  const fakes = await L.startFakes(), work = fs.mkdtempSync(path.join(os.tmpdir(), 'hirlevelgen-ui-'));
  const app = await L.startApp(path.resolve(exe), work, fakes);
  let jobs;
  try {
    const pw = await L.loadPlaywright(), br = await pw.chromium.launch({ executablePath: L.findBrowser() });
    const page = await br.newPage();
    await page.goto(app.url);
    await page.waitForFunction(() => typeof S !== 'undefined' && S.fields && document.querySelector('.pane.active'));
    jobs = prepare(await letters(page));
    await br.close();
  } finally { await L.stopApp(app); }
  const levelek = path.join(outDir, 'levelek');
  fs.mkdirSync(levelek, { recursive: true });
  for (const j of jobs) fs.writeFileSync(path.join(levelek, j.id), j.html);

  const list = browsers(only.length ? only : null);
  if (!list.length) throw new Error('nincs használható böngésző');
  const results = await Promise.all(list.map(b => run(b, jobs)));
  const byId = new Map(jobs.map(j => [j.id, j]));
  const found = new Map(), perRow = {};
  let views = 0, failed = 0, tolerated = 0;
  for (const r of results) {
    const want = jobs.length * WIDTHS.length;
    if (!r.ok || r.out.length !== want) { console.log(`HIBA ${r.browser}: ${r.error || `${r.out.length} nézet készült el, ${want} kellene`}`); failed++; continue; }
    views += r.out.length;
    for (const v of r.out) {
      const j = byId.get(v.id);
      if (v.perRow) { const k = `${j.client}|${v.W}`; (perRow[k] = perRow[k] || new Set()).add(v.perRow); }
      if (j.content !== 'ures' && v.perRow) {
        // telefonon egymás alatt, asztali méretben három egymás mellett
        if (v.W <= 480 && ['teljes', 'nagybetu', 'nostyle', 'nomedia'].includes(j.client) && v.perRow !== 1) v.bad.push(['rács', `${v.perRow} termék egy sorban`]);
        if (v.W <= 360 && v.perRow !== 1) v.bad.push(['rács', `${v.perRow} termék egy sorban`]);
        if (v.W >= 641 && v.perRow !== 3) v.bad.push(['rács', `${v.perRow} termék egy sorban`]);
      }
      for (const [type, what] of v.bad) {
        if (turheto(type, j, v.W)) { tolerated++; continue; }
        const k = [j.tpl, j.content, j.client, type, what.replace(/\d+ px/g, '').trim()].join(' | ');
        const e = found.get(k) || { tpl: j.tpl, content: j.content, client: j.client, type, what, widths: new Set(), browsers: new Set() };
        e.widths.add(v.W); e.browsers.add(r.browser); found.set(k, e);
      }
    }
  }
  const rows = [...found.values()].map(e => ({ ...e, widths: [...e.widths].sort((a, b) => a - b), browsers: [...e.browsers] })).sort((a, b) => (a.type + a.tpl).localeCompare(b.type + b.tpl));
  fs.writeFileSync(path.join(outDir, 'reszponziv.json'), JSON.stringify({ views, clients: CLIENTS.map(({ id, name }) => ({ id, name })), widths: WIDTHS, browsers: results.map(r => ({ id: r.browser, agent: r.agent, seconds: r.seconds })), found: rows, perRow: Object.fromEntries(Object.entries(perRow).map(([k, v]) => [k, [...v]])) }, null, 1));
  for (const e of rows) console.log(`${e.type}: ${e.tpl} · ${e.content} · ${e.client} · ${e.what} · ${e.widths.length > 4 ? e.widths[0] + '–' + e.widths[e.widths.length - 1] : e.widths.join(', ')} px · ${e.browsers.join(', ')}`);
  for (const r of results) if (r.ok) console.log(`OK   ${r.browser}: ${r.out.length} nézet, ${r.seconds.toFixed(0)} s`);
  console.log(`${views} nézet (${new Set(jobs.map(j => j.tpl)).size} sablon × 3 tartalom × ${CLIENTS.length} levelező × ${WIDTHS.length} szélesség × ${results.length} böngésző), ${rows.length} hiba, ${tolerated} elfogadott szótörés a legkisebb kijelzőkön – részletek: ${outDir}`);
  process.exit(rows.length || failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
