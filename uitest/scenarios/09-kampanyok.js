// Kampányok: mentés, átnevezés, duplikálás, megnyitás (újratöltés), törlés.
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner } = ctx;
  const h = H(ctx);
  const open = async () => { await page.click('#campaignBtn'); await page.locator('.modal.camp').waitFor(); return page.locator('.modal.camp'); };
  const prompt = async v => { const m = h.modal(); await m.locator('input').fill(v); await m.locator('input').press('Enter'); };

  await runner.step('Kampány: mentés új kampányként, a fejléc mutatja a nevét', async () => {
    let m = await open();
    await m.getByRole('button', { name: 'Mentés új kampányként…' }).click();
    await prompt('UI-teszt kampány');
    await h.waitToast(/A kampány elmentve/, 'ok');
    h.assert.strictEqual(await page.locator('#campaignBtn').innerText(), 'UI-teszt kampány');
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noErrorToasts();
  });

  await runner.step('Kampány: duplikálás, átnevezés, a másolat megnyitása (újratöltés után is ugyanaz a munka)', async () => {
    const subject = await page.evaluate(() => S.state.content['meta.subject']);
    let m = await open();
    await m.locator('tr').filter({ hasText: 'UI-teszt kampány' }).getByRole('button', { name: 'Duplikálás' }).click();
    await prompt('UI-teszt másolat');
    await m.locator('tr').filter({ hasText: 'UI-teszt másolat' }).getByRole('button', { name: 'Átnevezés' }).click();
    await prompt('UI-teszt másolat 2');
    await m.locator('tr').filter({ hasText: 'UI-teszt másolat 2' }).getByRole('button', { name: 'Megnyitás' }).click();
    await h.modal().getByRole('button', { name: 'Megnyitás' }).click();
    await page.waitForFunction(() => typeof S !== 'undefined' && S.fields && S.campaign && S.campaign.name === 'UI-teszt másolat 2', null, { timeout: 20000 });
    h.assert.strictEqual(await page.evaluate(() => S.state.content['meta.subject']), subject);
    h.assert.ok(await page.evaluate(() => S.excel && S.excel.partners.length > 500), 'a partnerhalmaz nem állt vissza');
    await h.noErrorToasts();
  });

  await runner.step('Kampány: törlés megerősítéssel', async () => {
    const m = await open();
    await m.locator('tr').filter({ hasText: 'UI-teszt kampány' }).filter({ hasNotText: 'másolat' }).getByRole('button', { name: 'Törlés' }).click();
    await h.modal().getByRole('button', { name: 'Törlés' }).click();
    await page.waitForTimeout(400);
    h.assert.strictEqual(await m.locator('tr').filter({ hasText: 'UI-teszt kampány' }).filter({ hasNotText: 'másolat' }).count(), 0);
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noErrorToasts();
  });
};
