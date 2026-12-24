// Automatikus VPN (OpenVPN) hamis meghajtóval: kapcsolódás induláskor, jelzés, FTP előtti újrakapcsolódás,
// beállítások, bontás kilépéskor. A gép valódi OpenVPN-jéhez a teszt nem nyúl.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner } = ctx;
  const h = H(ctx);
  const dir = ctx.app.vpn;
  const put = (f, s) => fs.writeFileSync(path.join(dir, f), s);
  const cmds = () => { try { return fs.readFileSync(path.join(dir, 'parancsok.txt'), 'utf8').trim().split('\n').filter(Boolean); } catch (e) { return []; } };
  const btn = () => page.locator('#vpnBtn');
  const until = async (fn, what) => { for (let i = 0; i < 60; i++) { if (await fn()) return; await page.waitForTimeout(100); } throw new Error(what); };
  const poll = () => page.evaluate(() => vpnPoll());

  await runner.step('OpenVPN nélkül nincs VPN gomb; energofish profilnál induláskor magától kapcsolódik', async () => {
    h.assert.ok(!await btn().isVisible());
    put('profilok.txt', 'masik energofish');
    await ctx.restart();
    await until(() => cmds().length === 1, 'nem kért kapcsolódást');
    h.assert.deepStrictEqual(cmds(), ['connect energofish']);
    put('allapot.txt', 'connecting');
    await poll();
    h.assert.ok(/connecting/.test(await btn().getAttribute('class')) && /kapcsolódik/.test(await btn().getAttribute('title')));
    put('allapot.txt', 'connected');
    await page.waitForFunction(() => document.querySelector('#vpnBtn').classList.contains('connected'), null, { timeout: 5000 });
    // a gomb kisebb ablakban sem tolhatja ki a Beállításokat és a menüt
    const size = page.viewportSize();
    for (const width of [1600, 1366, 1280, 1100, 900]) {
      await page.setViewportSize({ width, height: 800 });
      const over = await page.evaluate(() => document.querySelector('.topbar').scrollWidth - innerWidth);
      h.assert.ok(over <= 0, `${width} px: a fejléc ${over} képponttal kilóg`);
    }
    await page.setViewportSize(size);
    await h.noErrorToasts();
  });

  await runner.step('FTP előtt a megszakadt VPN-t visszakapcsolja; ha nem sikerül, a hibaüzenet megmondja', async () => {
    put('allapot.txt', 'off');
    const test = () => page.evaluate(async () => { try { await api('/api/ftp/test', { settings: { host: '127.0.0.1', port: 9, user: 'x', tls: 'none', remoteDir: '/a' }, password: 'x' }); return ''; } catch (e) { return e.message; } });
    const n = cmds().length;
    let p = test();
    await until(() => cmds().length === n + 1, 'FTP előtt nem kapcsolódott');
    put('allapot.txt', 'connected');
    let msg = await p;
    h.assert.ok(msg && !/VPN/.test(msg), 'élő VPN mellett is a VPN-t okolja: ' + msg);
    put('allapot.txt', 'off');
    msg = await test();
    h.assert.ok(/a VPN nincs kapcsolódva/.test(msg), msg);
    h.assert.strictEqual(cmds().length, n + 2);
    await poll();
    h.assert.ok(/failed/.test(await btn().getAttribute('class')));
    await h.toasts();
  }, { allow: /400/ });

  await runner.step('VPN gomb és beállítások: kézi kapcsolódás, bontás, kikapcsolás; kilépéskor bont, ha kérték', async () => {
    let n = cmds().length;
    await btn().click();
    await until(() => cmds().length === n + 1, 'a gomb nem kapcsolódik');
    put('allapot.txt', 'connected');
    await poll();
    await btn().click(); // kapcsolódva a beállítást nyitja meg
    const sec = page.locator('#set-vpn');
    await sec.getByText('kapcsolódva', { exact: true }).waitFor();
    await sec.getByRole('checkbox', { name: /Bontás kilépéskor/ }).check();
    await page.waitForFunction(() => S.vpn.settings.disconnect);
    await h.closeModals();
    n = cmds().length;
    await ctx.restart(async () => { h.assert.strictEqual(cmds().slice(n).join(), 'disconnect energofish'); put('allapot.txt', 'off'); });
    await until(() => cmds().length === n + 2, 'újraindítás után nem kapcsolódott');
    put('allapot.txt', 'connected');
    await poll();
    await btn().click();
    await sec.getByRole('checkbox', { name: /Automatikus kapcsolódás/ }).uncheck();
    await page.waitForFunction(() => !S.vpn.settings.auto);
    await sec.getByRole('button', { name: 'Bontás' }).click();
    await until(() => cmds().slice(-1)[0] === 'disconnect energofish', 'a Bontás nem működik');
    put('allapot.txt', 'off');
    await h.closeModals();
    n = cmds().length;
    await ctx.restart();
    await page.waitForTimeout(800);
    h.assert.strictEqual(cmds().length, n, 'kikapcsolva is kapcsolódott');
    h.assert.ok(!await btn().isVisible());
    await h.toasts();
  });
};
