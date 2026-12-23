// Hírek sablon: termékek nélküli levél. A 3. lépés Hírek lesz; hírek felvétele, sorrendje, kikapcsolása,
// törlése, ellenőrzése; újraindítás, kampány, generálás és küldés termék nélkül.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes, work } = ctx;
  const h = H(ctx);
  const st = fakes.state;
  const p3 = () => h.pane('termekek');
  const cards = () => p3().locator('.ncard');
  const inp = (n, k) => page.locator(`#f-news\\.items\\.${n}\\.${k}`);
  const titles = () => page.evaluate(() => newsList().map(x => x.title));
  const label = () => page.locator('.step[data-step="termekek"] .lbl').innerText();
  const type = async name => { await h.tab('adatok'); await page.locator('#typeCard').getByRole('radio', { name }).click(); };
  const synced = async () => { await page.waitForTimeout(450); await page.evaluate(() => syncNow()); };
  const frame = () => page.frameLocator('#pvFrame');

  await runner.step('Hírlevél típusa az Adatok lépésben: a 3. lépés Hírek, a Tartalom a híres mezőket mutatja, vissza is váltható', async () => {
    h.assert.strictEqual(await label(), 'Termékek');
    await type(/^Hírek/);
    h.assert.strictEqual(await label(), 'Hírek');
    h.assert.strictEqual(await page.locator('#typeCard .type-opt.on .t').innerText(), 'Hírek');
    h.assert.deepStrictEqual(await page.locator('#tplSeg button').allInnerTexts().then(l => l.filter(x => /Sötét/.test(x))), [], 'más típus sablonja is látszik');
    await h.tab('termekek');
    h.assert.strictEqual(await cards().count(), 3);
    await cards().nth(0).getByText('Kiemelt hír').waitFor();
    await p3().getByText(/ez még a program mintahíre/).first().waitFor();
    await frame().getByText('Mintahír: megérkezett').first().waitFor();
    await h.tab('tartalom');
    h.assert.ok(await page.locator('.group[data-group="hirek"]').isVisible());
    h.assert.ok(!await page.locator('.group[data-group="ajanlat"]').isVisible(), 'termék nélküli sablonnál is látszik az Ajánlat');
    await type(/^Termékajánló/);
    await h.tab('tartalom');
    h.assert.strictEqual(await label(), 'Termékek');
    h.assert.ok(await page.locator('.group[data-group="ajanlat"]').isVisible());
    h.assert.ok(!await page.locator('.group[data-group="hirek"]').isVisible());
    await type(/^Hírek/);
    await h.tab('termekek');
    await h.noErrorToasts();
  });

  await runner.step('Hír írása, felvétele, sorrendje: az előnézet követi', async () => {
    await inp(1, 'title').fill('Első saját hír');
    await inp(1, 'text').fill('Egy sor\nmásik sor');
    await inp(2, 'title').fill('Második saját hír');
    await inp(3, 'title').fill('Harmadik saját hír');
    await frame().getByText('Harmadik saját hír').waitFor();
    await p3().getByRole('button', { name: 'Új hír' }).click();
    h.assert.strictEqual(await cards().count(), 4);
    await page.waitForFunction(() => /hiányzik a címe/.test(document.querySelector('.ncard[data-i="3"]').innerText));
    await inp(4, 'title').fill('Negyedik saját hír');
    await inp(4, 'text').fill('Szöveg');
    await cards().nth(3).getByRole('button', { name: 'Feljebb' }).click();
    h.assert.deepStrictEqual(await titles(), ['Első saját hír', 'Második saját hír', 'Negyedik saját hír', 'Harmadik saját hír']);
    await cards().nth(0).getByRole('button', { name: 'Lejjebb' }).click();
    h.assert.strictEqual((await titles())[0], 'Második saját hír');
    await frame().locator('.n-lead', { hasText: 'Második saját hír' }).waitFor();
    h.assert.ok(await cards().nth(0).getByRole('button', { name: 'Feljebb' }).isDisabled());
    h.assert.ok(await cards().nth(3).getByRole('button', { name: 'Lejjebb' }).isDisabled());
    await h.noErrorToasts();
  });

  await runner.step('Hír kikapcsolása, törlése, visszavonása; legfeljebb 8 hír', async () => {
    await cards().nth(0).getByRole('checkbox', { name: 'A levélben' }).uncheck();
    await frame().locator('.n-lead', { hasText: 'Első saját hír' }).waitFor(); // a következő lesz a kiemelt
    h.assert.strictEqual(await page.locator('.step[data-step="termekek"] .badge').innerText(), '3');
    await cards().nth(0).getByRole('checkbox', { name: 'A levélben' }).check();
    const before = await titles();
    await cards().nth(1).getByRole('button', { name: 'Hír törlése' }).click();
    h.assert.strictEqual(await cards().count(), 3);
    await page.locator('.toast').getByRole('button', { name: 'Visszavonás' }).click();
    h.assert.deepStrictEqual(await titles(), before);
    for (let n = 4; n < 8; n++) await p3().getByRole('button', { name: 'Új hír' }).click();
    h.assert.strictEqual(await cards().count(), 8);
    h.assert.ok(await p3().getByRole('button', { name: 'Új hír' }).isDisabled());
    for (let n = 8; n > 4; n--) await cards().nth(n - 1).getByRole('button', { name: 'Hír törlése' }).click();
    h.assert.deepStrictEqual(await titles(), before);
    await synced();
    await h.toasts();
  });

  await runner.step('Ellenőrzés: a hír hibája a Hírek csoportban, az Ugrás a mezőre visz; termék nem kell', async () => {
    await inp(2, 'url').fill('nem link');
    await synced();
    await h.tab('ellenorzes');
    const pane = h.pane('ellenorzes');
    const row = pane.locator('.issue').filter({ hasText: '2. hír' }).filter({ hasText: 'link' }).first();
    await row.getByRole('button', { name: 'Ugrás' }).click();
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'f-news.items.2.url');
    await inp(2, 'url').fill('');
    await inp(2, 'cta').fill('');
    await synced();
    h.assert.strictEqual(await page.evaluate(() => S.issues.content.filter(i => i.level === 'error').length), 0);
    h.assert.strictEqual(await page.evaluate(() => S.state.products.length), 0, 'a próba termék nélkül értelmes');
    await h.noErrorToasts();
  });

  await runner.step('Újraindítás és kampány: a hírek megmaradnak, a kampánylista hírt ír ki', async () => {
    const before = await titles();
    await ctx.restart();
    h.assert.deepStrictEqual(await titles(), before);
    h.assert.strictEqual(await label(), 'Hírek');
    await page.click('#campaignBtn');
    const m = page.locator('.modal.camp');
    await m.getByRole('button', { name: 'Mentés új kampányként…' }).click();
    await h.modal().locator('input').fill('Hírek-próba');
    await h.modal().locator('input').press('Enter');
    await h.waitToast(/A kampány elmentve/, 'ok');
    await m.locator('tr').filter({ hasText: 'Hírek-próba' }).getByText(/4 hír/).waitFor();
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noErrorToasts();
  });

  await runner.step('Generálás és belső teszt küldés termék nélkül: a hírek a levélben vannak', async () => {
    await h.tab('generalas');
    await h.pane('generalas').locator('.gen-box').getByText(/4 hír/).waitFor();
    await h.pane('generalas').locator('.gen-box').getByRole('button', { name: 'Generálás' }).click();
    await page.waitForFunction(() => !S.genBusy && document.querySelector('#genResult').childElementCount > 0, null, { timeout: 60000 });
    const files = fs.readdirSync(path.join(work, 'kimenet'), { recursive: true }).map(String).filter(f => f.endsWith('.html'));
    h.assert.ok(files.length > 500, 'levelek: ' + files.length);
    await h.tab('kuldes');
    await h.send.campaign('hirek-proba');
    await h.send.mode(/^Belső teszt/);
    const before = st.sent.length;
    const r = await h.send.check();
    h.assert.ok(r.ok && r.n > 0, r.text.slice(0, 600));
    await h.send.start();
    await h.send.done();
    const mail = st.sent[before];
    for (const t of ['Első saját hír', 'Második saját hír', 'Harmadik saját hír', 'Negyedik saját hír']) {
      h.assert.ok(mail.HtmlBody.includes(t) && mail.TextBody.includes(t), 'hiányzik a levélből: ' + t);
    }
    h.assert.ok(!/Mintahír|class="tile"|\{\{/.test(mail.HtmlBody));
    await h.toasts();
  });
};
