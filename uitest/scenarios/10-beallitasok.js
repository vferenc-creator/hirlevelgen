// Beállítások: állapot-ellenőrzés (és PDF), FTP-beállítás hibás szerverrel, átvitel (export → import),
// képviselő-fotók ablak, termékek/partnerek törlése (Alaphelyzet).
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, work } = ctx;
  const h = H(ctx);
  const settings = async id => { await page.click('#settingsBtn'); const m = page.locator('.modal.settings'); await m.locator('#set-' + id).waitFor(); return m; };

  await runner.step('Állapot-ellenőrzés: minden (hamis) forrás rendben, PDF mentése', async () => {
    const m = await settings('diag');
    await m.getByRole('button', { name: 'Ellenőrzés indítása' }).click();
    await m.locator('.diag-sum').waitFor({ timeout: 60000 });
    const t = await m.locator('.diag').innerText();
    h.assert.ok(/0 hiba/.test(t), t.slice(0, 600));
    h.assert.ok(/B2B HU/.test(t) && /Magyar \(HU\)/.test(t) && /\/feed\/termekadatok_hu\.xml/.test(t), 'hiányzó tétel vagy cím');
    const pdf = path.join(work, 'allapot.pdf');
    h.answer(pdf);
    await m.getByRole('button', { name: 'Mentés PDF-be…' }).click();
    await h.waitToast(/Mentve:|HTML/, null, 60000);
    h.assert.ok(fs.existsSync(pdf) && fs.statSync(pdf).size > 10000, 'nincs PDF');
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noErrorToasts();
  });

  await runner.step('Átvitel: export jelszóval, majd import ugyanebből a fájlból', async () => {
    let m = await settings('transfer');
    const file = path.join(work, 'atvitel.efbeall');
    await m.getByRole('button', { name: 'Exportálás fájlba…' }).click();
    let d = h.modal();
    const pw = d.locator('input[type=password]');
    await pw.nth(0).fill('UiTeszt-2026');
    await pw.nth(1).fill('UiTeszt-2026');
    h.answer(file);
    await d.getByRole('button', { name: /Mentés fájlba/ }).click();
    await page.waitForFunction(f => true, null);
    for (let i = 0; i < 50 && !fs.existsSync(file); i++) await page.waitForTimeout(200);
    h.assert.ok(fs.existsSync(file), 'nincs exportfájl');
    h.assert.ok(!fs.readFileSync(file).includes(Buffer.from('aaaaaaaa-bbbb')), 'nyílt token az exportban');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    while (await page.locator('.modal-bg').count()) { await page.locator('.modal-bg').last().locator('button').last().click().catch(() => {}); await page.waitForTimeout(200); if (!(await page.locator('.modal-bg').count())) break; await page.keyboard.press('Escape'); }
    m = await settings('transfer');
    await m.getByRole('button', { name: 'Importálás fájlból…' }).click();
    d = h.modal();
    await d.locator('input[type=password]').first().fill('UiTeszt-2026');
    h.answer(file);
    await d.getByRole('button', { name: /Fájl megnyitása/ }).click();
    await h.modal().getByRole('button', { name: 'Átvétel' }).click();
    await page.getByRole('button', { name: 'Rendben' }).click();
    await page.waitForFunction(() => typeof S !== 'undefined' && S.fields, null, { timeout: 20000 });
    await page.waitForTimeout(800);
    await h.noErrorToasts();
  });

  await runner.step('FTP-beállítás elérhetetlen szerverrel: érthető hibaüzenet, a program fut tovább', async () => {
    const m = await settings('ftp');
    await m.getByRole('button', { name: 'FTP beállítások és feltöltés…' }).click();
    const d = h.modal();
    const inputs = d.locator('input.inp:visible');
    await inputs.nth(0).fill('127.0.0.1');
    await inputs.nth(1).fill('1');
    const before = await d.innerText();
    await d.getByRole('button', { name: /Kapcsolat ellenőrzése|Ellenőrzés/ }).first().click();
    // a hiba a toastban vagy az ablakban jelenik meg
    let ok = false;
    for (let i = 0; i < 300 && !ok; i++) {
      const t = await page.evaluate(() => window.__toasts.filter(x => x.kind === 'err').length);
      const txt = await d.innerText().catch(() => '');
      ok = t > 0 || (txt !== before && /nem|hiba|sikertelen|refused|elutasít/i.test(txt));
      if (!ok) await page.waitForTimeout(250);
    }
    h.assert.ok(ok, 'nincs hibaüzenet az elérhetetlen FTP-re');
    await h.toasts();
    await h.closeModals();
  });

  await runner.step('Alaphelyzet: a termékek és partnerek törlése, majd üres lépések', async () => {
    await h.closeModals();
    const m = await settings('reset');
    await m.getByRole('button', { name: /Termékek és partnerek törlése|Partnerek törlése/ }).first().click();
    await h.modal().getByRole('button', { name: 'Törlés' }).click();
    await page.waitForFunction(() => !S.excel);
    await h.closeModals();
    await h.tab('adatok');
    await h.pane('adatok').getByRole('button', { name: 'Partnerhalmaz összeállítása…' }).waitFor();
    await h.noErrorToasts();
  });
};
