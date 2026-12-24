// A felületi tesztek közös része: hamis külső szolgáltatások (partnertörzs-export, cikktörzsek,
// képtár, Postmark), a program indítása elszigetelt beállításokkal, és a böngésző.
// Valódi külső szolgáltatást a tesztek nem hívnak; a program minden fájlválasztó ablakát és
// megnyitását a tesztkapcsoló (EF_UITESZT_VALASZTO) szolgálja ki.
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { startFtp } = require('./ftp');

const ROOT = path.resolve(__dirname, '..');
const TESTDATA = path.join(ROOT, 'internal', 'hirlevel', 'testdata');
const ASSETS = path.join(ROOT, 'assets');

function loadPlaywright() {
  const cands = [process.env.PLAYWRIGHT_CORE, 'C:/Github/programok/playwright/node_modules/playwright-core', 'playwright-core'].filter(Boolean);
  for (const c of cands) {
    try { return require(c); } catch (e) { /* következő */ }
  }
  throw new Error('playwright-core nem található (PLAYWRIGHT_CORE környezeti változó, vagy C:\\Github\\programok\\playwright)');
}

function findBrowser() {
  const cands = [process.env.UITESZT_BONGESZO,
    'C:/Github/programok/ms-playwright/chromium-1194/chrome-win/chrome.exe',
    path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft/Edge/Application/msedge.exe'),
    path.join(process.env.ProgramFiles || '', 'Microsoft/Edge/Application/msedge.exe')].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  throw new Error('nincs Chromium / Edge a tesztekhez');
}

// ---------------------------------------------------------------- hamis szolgáltatások

const PM_TOKEN = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'; // kitalált
const PM_SANDBOX = 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff'; // kitalált
const B2B_TOKENS = { B2B_HU: '0123456789abcdef0123456789abcdef', B2B_SK: 'fedcba9876543210fedcba9876543210', B2B_COM: '00112233445566778899aabbccddeeff' }; // kitalált

// A cikktörzs: a minta 3 cikkéből 36 változat (más cikkszám és név), a képek a hamis szerverről.
function buildFeed(base) {
  const xml = fs.readFileSync(path.join(TESTDATA, 'feed-minta.xml'), 'utf8')
    .replace(/https:\/\/images\.energofish\.hu/g, base + '/img');
  const items = xml.match(/<Termek>[\s\S]*?<\/Termek>/g) || [];
  const colors = ['RED', 'BLUE', 'GREEN', 'YELLOW', 'BLACK', 'WHITE', 'ORANGE', 'PINK', 'BROWN', 'SILVER', 'GOLD', 'OLIVE'];
  const out = [];
  items.forEach((it, i) => {
    colors.forEach((c, k) => {
      const n = String(i * 100 + k + 1).padStart(3, '0');
      out.push(it
        .replace(/<Cikkszam>(.*?)<\/Cikkszam>/, (m, v) => `<Cikkszam>${v}${n}</Cikkszam>`)
        .replace(/<CikkszamK>(.*?)<\/CikkszamK>/, (m, v) => `<CikkszamK>${v}-${n}</CikkszamK>`)
        .replace(/<Termeknev><!\[CDATA\[(.*?)\]\]><\/Termeknev>/, (m, v) => `<Termeknev><![CDATA[${v} ${c} ${n}]]></Termeknev>`));
    });
  });
  return xml.replace(/<Termek>[\s\S]*<\/Termek>/, out.join('\n'));
}

// Külföldi cikktörzs (angol mezőnevek, tizedesvesszős árak) – ugyanaz a szerkezet, mint a valódiaké.
function buildForeignFeed(base, code) {
  const out = [];
  for (let i = 1; i <= 5; i++) {
    out.push(`<Product><Item_code>7000${i}</Item_code><Item_codeK>7000-${i}</Item_codeK><Product_name><![CDATA[${code.toUpperCase()} REEL ${i}]]></Product_name>
<Main_product id="700${i}"><![CDATA[REEL]]></Main_product><Product_link>https://example.com/${code}/700${i}/</Product_link>
<Category id="1"><![CDATA[Reels]]></Category><Subcategory id="2"><![CDATA[Spin]]></Subcategory><Brand_manufacturer><![CDATA[Teszt]]></Brand_manufacturer>
<Wholesale_net_price>1${i},50</Wholesale_net_price><Wholesale_discount_net_price>0,00</Wholesale_discount_net_price><Retail_gross_price>2${i},90</Retail_gross_price>
<Retail_discount_gross_price>0,00</Retail_discount_gross_price><On_stock>1</On_stock><Images><Image id="code">${base}/img/K${i}.JPG</Image></Images></Product>`);
  }
  return '<?xml version="1.0" encoding="utf-8"?>\n<xml>\n' + out.join('\n') + '\n</xml>';
}

function startFakes() {
  const state = {
    requests: [], sent: [], streamHandling: 'Custom', failFeed: new Set(), badFeed: new Set(), b2bDown: false,
    b2bStatus: 0, // ha nem 0: a partnertörzs-export ezzel a HTTP-kóddal válaszol
    foreignFeed: new Set(), // ezek az országok a külföldi szerkezetű cikktörzset kapják
    b2bLimit: 0, // ha nem 0: csak ennyi partner jön az exportban
    b2bRemove: new Set(), // ezek az e-mail címek kimaradnak az exportból (leiratkoztak)
    badImage: null, // RegExp: ezek a képek 404-et adnak
    batches: [], // a Postmarkhoz érkezett kötegek: { n, token, action }
    pmActions: [], // a következő kötegekre adott válasz: { status } = HTTP-hiba, { drop: true } = kapcsolatbontás
    pmErrors: new Map(), // címzett → { code, message }: ennél a levélnél hibát ad
    pmDelay: 0, // ennyi ms-ig tart egy köteg
    files: null, // a /tarhely/ webcím fájljai (az FTP-szerver tartalma): út → Buffer
  };
  const png = fs.readFileSync(path.join(ASSETS, 'energofish-mark-light.png'));
  const jpg = fs.readFileSync(path.join(ASSETS, 'cover-balaton-1200x660.jpg'));
  const b2b = {
    B2B_HU: fs.readFileSync(path.join(TESTDATA, 'webgalamb-lista-anon.json')),
    B2B_SK: fs.readFileSync(path.join(TESTDATA, 'b2b-minta.json')),
  };
  // nemzetközi célcsoport: a „Megye” mezőben ország áll
  const lands = ['Germany', 'Germany', 'France', 'Brazil']; // a legtöbb Németországban: a földgömb afelé fordulva indul
  b2b.B2B_COM = Buffer.from(JSON.stringify(JSON.parse(b2b.B2B_HU).slice(0, 40)
    .map((p, i) => Object.assign({}, p, { Email_cim: `com${i + 1}@example.com`, Megye: lands[i % 4] }))));
  const exportFor = g => {
    if (!state.b2bLimit && !state.b2bRemove.size) return b2b[g];
    const list = JSON.parse(b2b[g]).filter(p => !state.b2bRemove.has(p.Email_cim));
    return Buffer.from(JSON.stringify(state.b2bLimit ? list.slice(0, state.b2bLimit) : list));
  };
  let feed = null, base = '';
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    state.requests.push(req.method + ' ' + u.pathname);
    if (/leiratkozas/i.test(u.pathname)) {
      state.unsubCalled = (state.unsubCalled || 0) + 1; // KRITIKUS_1: soha nem lehet
      res.writeHead(500); res.end(); return;
    }
    const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
    if (u.pathname === '/export.json') {
      const g = u.searchParams.get('group');
      if (state.b2bStatus) return send(state.b2bStatus, 'text/plain', 'hiba');
      if (state.b2bDown) return send(503, 'text/plain', 'karbantartás');
      if (!B2B_TOKENS[g] || u.searchParams.get('token') !== B2B_TOKENS[g]) return send(403, 'text/plain', 'forbidden');
      return send(200, 'application/json', exportFor(g));
    }
    let m = u.pathname.match(/^\/feed\/termekadatok_([a-z]+)\.xml$/);
    if (m) {
      if (state.failFeed.has(m[1])) return send(404, 'text/plain', 'nincs');
      if (state.badFeed.has(m[1])) return send(200, 'application/xml', '<?xml version="1.0"?><products><item/></products>');
      return send(200, 'application/xml; charset=utf-8', state.foreignFeed.has(m[1]) ? buildForeignFeed(base, m[1]) : feed);
    }
    if (u.pathname.startsWith('/tarhely/')) { // csak az látszik a weben, ami az FTP-re valóban felkerült
      const f = state.files && state.files.get('/public_html/kepek/' + decodeURIComponent(u.pathname.slice(9)));
      if (!f) return send(404, 'text/plain', 'nincs');
      return send(200, /\.jpe?g$/i.test(u.pathname) ? 'image/jpeg' : 'image/png', f);
    }
    if (state.badImage && state.badImage.test(u.pathname)) return send(404, 'text/plain', 'nincs');
    if (u.pathname.startsWith('/img/') || u.pathname.startsWith('/kepek/')) {
      if (/\.jpe?g$/i.test(u.pathname)) return send(200, 'image/jpeg', jpg);
      return send(200, 'image/png', png);
    }
    if (u.pathname.startsWith('/pm/')) {
      const token = req.headers['x-postmark-server-token'];
      if (![PM_TOKEN, PM_SANDBOX, 'POSTMARK_API_TEST'].includes(token)) {
        return send(401, 'application/json', '{"ErrorCode":10,"Message":"Bad token"}');
      }
      const p = u.pathname.slice(3);
      if (p === '/message-streams/broadcast') {
        return send(200, 'application/json', JSON.stringify({ ID: 'broadcast', Name: 'Broadcasts', MessageStreamType: 'Broadcasts',
          SubscriptionManagementConfiguration: { UnsubscribeHandlingType: state.streamHandling } }));
      }
      if (p === '/message-streams/broadcast/suppressions/dump') {
        return send(200, 'application/json', JSON.stringify({ Suppressions: [
          { EmailAddress: state.suppressed || 'partner002@example.com', SuppressionReason: 'HardBounce', Origin: 'Recipient', CreatedAt: '2026-10-01T10:00:00Z' }] }));
      }
      if (p === '/email/batch' && req.method === 'POST') {
        let body = '';
        req.on('data', c => { body += c; });
        req.on('end', () => {
          const msgs = JSON.parse(body || '[]');
          const act = state.pmActions.shift() || {};
          state.batches.push({ n: msgs.length, token, action: act });
          if (act.drop) return req.socket.destroy(); // a kérés megérkezett, a válasz elveszett
          if (act.status) return send(act.status, 'application/json', JSON.stringify({ ErrorCode: act.code || 0, Message: act.message || 'Internal error' }));
          setTimeout(() => {
            const res = msgs.map((x, i) => {
              const e = state.pmErrors.get(x.To);
              if (e) return { ErrorCode: e.code, Message: e.message };
              state.sent.push(x);
              return { ErrorCode: 0, Message: 'OK', MessageID: 'm-' + state.sent.length + '-' + i, To: x.To, SubmittedAt: new Date().toISOString() };
            });
            send(200, 'application/json', JSON.stringify(res));
          }, state.pmDelay);
        });
        return;
      }
      return send(404, 'application/json', '{"ErrorCode":404,"Message":"nincs"}');
    }
    send(404, 'text/plain', 'nincs');
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    base = 'http://127.0.0.1:' + server.address().port;
    feed = buildFeed(base);
    resolve({ server, base, state, close: () => new Promise(r => { server.close(r); server.closeAllConnections(); }) });
  }));
}

// ---------------------------------------------------------------- a program

function freePort() {
  return new Promise(resolve => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function startApp(exe, work, fakes, samePort) {
  const port = samePort || await freePort();
  const cfg = path.join(work, 'beallitasok');
  const pick = path.join(work, 'valaszto');
  fs.mkdirSync(cfg, { recursive: true });
  fs.mkdirSync(pick, { recursive: true });
  const env = Object.assign({}, process.env, { EF_UITESZT_VALASZTO: pick, POSTMARK_API_URL: fakes.base + '/pm' });
  delete env.WEBGALAMB_TOKEN_B2B_HU;
  // hamis VPN (mindig megadva, hogy a teszt a gép valódi OpenVPN-jéhez soha ne nyúljon); profil nélkül nem látszik
  const vpn = env.EF_UITESZT_VPN = path.join(work, 'vpn');
  fs.mkdirSync(vpn, { recursive: true });
  const proc = spawn(exe, ['-bongeszo', '-nem-nyit', '-port', String(port), '-beallitasok', cfg], { env, windowsHide: true });
  let out = '';
  proc.stdout.on('data', d => { out += d; });
  proc.stderr.on('data', d => { out += d; });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    try {
      await new Promise((res, rej) => http.get(url, r => { r.resume(); r.statusCode === 200 ? res() : rej(new Error('' + r.statusCode)); }).on('error', rej));
      return { proc, url, port, cfg, pick, vpn, log: () => out, naplo: () => { try { return fs.readFileSync(path.join(cfg, 'naplo.txt'), 'utf8'); } catch (e) { return ''; } } };
    } catch (e) {
      if (proc.exitCode !== null) throw new Error('a program kilépett: ' + out);
      await new Promise(r => setTimeout(r, 150));
    }
  }
  proc.kill();
  throw new Error('a program nem indult el: ' + out);
}

// A program szabályos leállítása (mint a „Kilépés a programból”), a folyamat végét megvárva.
async function stopApp(app) {
  const html = await fetch(app.url).then(r => r.text());
  const token = html.match(/name="api-token" content="([^"]+)"/)[1];
  await fetch(app.url + 'api/quit', { method: 'POST', headers: { 'X-Token': token, 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
  for (let i = 0; i < 100 && app.proc.exitCode === null; i++) await new Promise(r => setTimeout(r, 100));
  if (app.proc.exitCode === null) { app.proc.kill(); throw new Error('a program nem állt le'); }
}

// ---------------------------------------------------------------- tesztfuttató

class Runner {
  constructor(outDir, group) {
    this.outDir = outDir;
    this.group = group;
    this.results = [];
    this.problems = []; // konzolhiba, lapfuttatási hiba, váratlan hibaüzenet, szerverhiba
    this.expectErrors = 0; // ennyi hibaüzenet (toast) várható a következő lépésben
  }
  attach(page) {
    this.page = page;
    page.on('pageerror', e => this.problems.push('JS-hiba: ' + e.message));
    page.on('console', m => {
      if (m.type() !== 'error' || /Failed to load resource/.test(m.text())) return; // a betöltési hibát a válaszfigyelő írja ki, címmel
      const loc = m.location() || {};
      this.problems.push('konzolhiba: ' + m.text() + (loc.url ? ` (${loc.url}:${loc.lineNumber})` : ''));
    });
    page.on('response', r => { if (r.status() >= 400 && !r.url().includes('/api/')) this.problems.push(`betöltési hiba ${r.status()}: ${r.url()}`); });
    page.on('response', r => { if (r.status() >= 500 && r.url().includes('/api/')) this.problems.push(`szerverhiba ${r.status()}: ${r.url()}`); });
    page.on('dialog', d => { this.problems.push('váratlan böngészőablak: ' + d.message()); d.dismiss().catch(() => {}); });
  }
  // hiba egy lépésen kívül (a csoport megszakadt, hiányzó lépés)
  fail(name, error) {
    this.results.push({ group: this.group, name, ok: false, ms: 0, error, problems: [], extra: true });
    console.log(`HIBA [${this.group}] ${name}\n     ${String(error).split('\n').slice(0, 6).join('\n     ')}`);
  }
  // opts.allow: ezek a (várt) problémák ennél a lépésnél nem hibák
  async step(name, fn, opts = {}) {
    const t0 = Date.now();
    const before = this.problems.length;
    let err = null;
    try {
      await fn();
    } catch (e) {
      err = e;
    }
    await new Promise(r => setTimeout(r, 150)); // a lépés utolsó betöltései is beérjenek
    const extra = this.problems.slice(before).filter(p => !(opts.allow && opts.allow.test(p)));
    const ok = !err && extra.length === 0;
    const r = { group: this.group, name, ok, ms: Date.now() - t0, error: err ? String(err.message || err).split('\n').slice(0, 6).join('\n') : '', problems: extra };
    if (!ok && this.page) {
      const f = path.join(this.outDir, `hiba-${this.group}-${String(this.results.length + 1).padStart(2, '0')}.png`);
      await this.page.screenshot({ path: f, fullPage: false }).catch(() => {});
      r.screenshot = f;
      // a nyitva maradt ablakok ne buktassák meg a következő lépéseket is
      for (let i = 0; i < 5 && await this.page.locator('.modal-bg').count().catch(() => 0); i++) {
        await this.page.locator('.modal-bg').last().locator('.mf button').first().click({ timeout: 2000 }).catch(() => {});
        await this.page.waitForTimeout(200);
      }
    }
    this.results.push(r);
    console.log(`${ok ? 'OK  ' : 'HIBA'} [${this.group}] ${name} (${r.ms} ms)` + (ok ? '' : `\n     ${r.error.replace(/\n/g, '\n     ')}${extra.length ? '\n     ' + extra.join('\n     ') : ''}`));
    return ok;
  }
}

module.exports = { loadPlaywright, findBrowser, startFakes, startFtp, startApp, stopApp, Runner, PM_TOKEN, PM_SANDBOX, B2B_TOKENS, ROOT, TESTDATA };
