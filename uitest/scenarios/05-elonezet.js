// Előnézet: sablonváltás, az öt nézet (a két szimulációnál a „rendben” sávval), partnerléptetés
// a nyilakkal és a listából, frissítés, megnyitás a böngészőben (a tesztben csak feljegyezve).
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner } = ctx;
  const h = H(ctx);
  const body = () => page.frameLocator('#pvFrame').locator('body');

  await runner.step('Sablonváltás az előnézetben: mind az öt beépített sablon betölt', async () => {
    await h.tab('tartalom');
    const btns = page.locator('#tplSeg button');
    const n = await btns.count();
    h.assert.ok(n >= 5, 'sablonok: ' + n);
    for (let i = 0; i < n; i++) {
      await btns.nth(i).click();
      await page.waitForFunction(i => document.querySelectorAll('#tplSeg button')[i].classList.contains('on'), i);
      await page.waitForTimeout(400);
      h.assert.ok((await body().innerText()).length > 200, 'üres előnézet: ' + await btns.nth(i).innerText());
    }
    await btns.first().click();
    await page.waitForTimeout(300);
    await h.noErrorToasts();
  });

  await runner.step('Nézetek: asztal, tablet, mobil, és a két szimuláció „rendben” jelzéssel', async () => {
    const dev = id => page.locator(`#devSeg button[data-dev="${id}"]`);
    for (const id of ['tablet', 'mobile']) {
      await dev(id).click();
      await page.waitForFunction(id => S.device === id && document.querySelector('#pvStage').classList.contains('device'), id);
      await page.waitForTimeout(300);
    }
    for (const id of ['nostyle', 'pane']) {
      await dev(id).click();
      await page.locator('#pvSim.on').waitFor({ timeout: 10000 });
      const cls = await page.locator('#pvSim').getAttribute('class');
      h.assert.ok(cls.includes('ok'), `${id}: a szimuláció nem „rendben”: ` + await page.locator('#pvSim').innerText());
    }
    await dev('desktop').click();
    await page.waitForFunction(() => S.device === 'desktop' && !document.querySelector('#pvStage').classList.contains('device'));
    await h.noErrorToasts();
  });

  await runner.step('Partnerléptetés: Következő / Előző nyíl és kiválasztás a listából', async () => {
    const pv = () => page.evaluate(() => S.pv);
    const start = await pv();
    await page.getByRole('button', { name: 'Következő partner' }).click();
    h.assert.strictEqual(await pv(), start + 1);
    await page.waitForTimeout(300);
    const name = await page.evaluate(() => S.excel.partners[S.pv].name);
    for (let i = 0; i < 40; i++) {
      if ((await body().innerText()).includes(name.split(' ')[0])) break;
      if (i === 39) throw new Error('az előnézet nem a következő partneré: ' + name);
      await page.waitForTimeout(150);
    }
    await page.getByRole('button', { name: 'Előző partner' }).click();
    h.assert.strictEqual(await pv(), start);
    await page.locator('#pvSel').selectOption('3');
    h.assert.strictEqual(await pv(), 3);
    await page.getByRole('button', { name: 'Előnézet frissítése' }).click();
    await page.waitForTimeout(400);
    await h.noErrorToasts();
  });

  await runner.step('Megnyitás a böngészőben: a program a tokenes előnézeti címet nyitná meg', async () => {
    const before = h.opened().length;
    await page.getByRole('button', { name: 'Megnyitás a böngészőben' }).click();
    for (let i = 0; i < 30 && h.opened().length === before; i++) await page.waitForTimeout(100);
    const last = h.opened().slice(-1)[0] || '';
    h.assert.ok(/^http:\/\/127\.0\.0\.1:\d+\//.test(last), 'megnyitott cím: ' + last);
    await h.noErrorToasts();
  });

  await runner.step('Az előnézetben a leiratkozó link helyettesítő, nem a partneré', async () => {
    const hrefs = await page.frameLocator('#pvFrame').locator('a').evaluateAll(as => as.map(a => a.getAttribute('href') || ''));
    const bad = hrefs.filter(u => /energofish\.hu\/leiratkozas\.html\?&c=[0-9a-f]{20}/.test(u));
    h.assert.strictEqual(bad.length, 0, 'valódi leiratkozó link az előnézetben: ' + bad[0]);
  });
};
