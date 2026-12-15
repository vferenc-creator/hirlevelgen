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
const B2B_TOKENS = { B2B_HU: '0123456789abcdef0123456789abcdef', B2B_SK: 'fedcba9876543210fedcba9876543210' }; // kitalált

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

function startFakes() {
  const state = { requests: [], sent: [], streamHandling: 'Custom', failFeed: new Set(), badFeed: new Set(), b2bDown: false };
  const png = fs.readFileSync(path.join(ASSETS, 'energofish-mark-light.png'));
  const jpg = fs.readFileSync(path.join(ASSETS, 'cover-balaton-1200x660.jpg'));
  const b2b = {
    B2B_HU: fs.readFileSync(path.join(TESTDATA, 'webgalamb-lista-anon.json')),
    B2B_SK: fs.readFileSync(path.join(TESTDATA, 'b2b-minta.json')),
  };
  let feed = null;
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
      if (state.b2bDown) return send(503, 'text/plain', 'karbantartás');
      if (!B2B_TOKENS[g] || u.searchParams.get('token') !== B2B_TOKENS[g]) return send(403, 'text/plain', 'forbidden');
      return send(200, 'application/json', b2b[g]);
    }
    let m = u.pathname.match(/^\/feed\/termekadatok_([a-z]+)\.xml$/);
    if (m) {
      if (state.failFeed.has(m[1])) return send(404, 'text/plain', 'nincs');
      if (state.badFeed.has(m[1])) return send(200, 'application/xml', '<?xml version="1.0"?><products><item/></products>');
      return send(200, 'application/xml; charset=utf-8', feed);
    }
    if (u.pathname.startsWith('/img/') || u.pathname.startsWith('/kepek/')) {
      if (/\.jpe?g$/i.test(u.pathname)) return send(200, 'image/jpeg', jpg);
      return send(200, 'image/png', png);
    }
    if (u.pathname.startsWith('/pm/')) {
      if (req.headers['x-postmark-server-token'] !== PM_TOKEN && req.headers['x-postmark-server-token'] !== 'POSTMARK_API_TEST') {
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
          state.sent.push(...msgs);
          send(200, 'application/json', JSON.stringify(msgs.map((x, i) => ({ ErrorCode: 0, Message: 'OK', MessageID: 'm-' + state.sent.length + '-' + i, To: x.To, SubmittedAt: new Date().toISOString() }))));
        });
        return;
      }
      return send(404, 'application/json', '{"ErrorCode":404,"Message":"nincs"}');
    }
    send(404, 'text/plain', 'nincs');
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    const base = 'http://127.0.0.1:' + server.address().port;
    feed = buildFeed(base);
    resolve({ server, base, state, close: () => new Promise(r => server.close(r)) });
  }));
}

// ---------------------------------------------------------------- a program

function freePort() {
  return new Promise(resolve => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function startApp(exe, work, fakes) {
  const port = await freePort();
  const cfg = path.join(work, 'beallitasok');
  const pick = path.join(work, 'valaszto');
  fs.mkdirSync(cfg, { recursive: true });
  fs.mkdirSync(pick, { recursive: true });
  const env = Object.assign({}, process.env, { EF_UITESZT_VALASZTO: pick, POSTMARK_API_URL: fakes.base + '/pm' });
  delete env.WEBGALAMB_TOKEN_B2B_HU;
  const proc = spawn(exe, ['-bongeszo', '-nem-nyit', '-port', String(port), '-beallitasok', cfg], { env, windowsHide: true });
  let out = '';
  proc.stdout.on('data', d => { out += d; });
  proc.stderr.on('data', d => { out += d; });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    try {
      await new Promise((res, rej) => http.get(url, r => { r.resume(); r.statusCode === 200 ? res() : rej(new Error('' + r.statusCode)); }).on('error', rej));
      return { proc, url, port, cfg, pick, log: () => out, naplo: () => { try { return fs.readFileSync(path.join(cfg, 'naplo.txt'), 'utf8'); } catch (e) { return ''; } } };
    } catch (e) {
      if (proc.exitCode !== null) throw new Error('a program kilépett: ' + out);
      await new Promise(r => setTimeout(r, 150));
    }
  }
  proc.kill();
  throw new Error('a program nem indult el: ' + out);
}

// ---------------------------------------------------------------- tesztfuttató

class Runner {
  constructor(outDir) {
    this.outDir = outDir;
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
    const r = { name, ok, ms: Date.now() - t0, error: err ? String(err.message || err).split('\n').slice(0, 6).join('\n') : '', problems: extra };
    if (!ok && this.page) {
      const f = path.join(this.outDir, `hiba-${String(this.results.length + 1).padStart(2, '0')}.png`);
      await this.page.screenshot({ path: f, fullPage: false }).catch(() => {});
      r.screenshot = f;
    }
    this.results.push(r);
    console.log(`${ok ? 'OK  ' : 'HIBA'} ${name} (${r.ms} ms)` + (ok ? '' : `\n     ${r.error}${extra.length ? '\n     ' + extra.join('\n     ') : ''}`));
    return ok;
  }
}

module.exports = { loadPlaywright, findBrowser, startFakes, startApp, Runner, PM_TOKEN, B2B_TOKENS, ROOT, TESTDATA };
