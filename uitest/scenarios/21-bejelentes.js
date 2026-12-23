// Bejelentés / meghívó: típusválasztás, mezők, ürítés és visszavonás, ellenőrzés, küldés termék nélkül.
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const st = fakes.state;
  const p3 = () => h.pane('termekek');
  const inp = k => page.locator('#f-' + ('ann.' + k).replace(/\./g, '\\.'));
  const synced = async () => { await page.waitForTimeout(450); await page.evaluate(() => syncNow()); };
  const mail = () => page.frameLocator('#pvFrame').locator('body');

  await runner.step('Bejelentés típus: a 3. lépés mezői, a mintaszövegre figyelmeztet', async () => {
    await h.tab('adatok');
    await page.locator('#typeCard').getByRole('radio', { name: /^Bejelentés/ }).click();
    h.assert.strictEqual(await page.locator('.step[data-step="termekek"] .lbl').innerText(), 'Bejelentés');
    await h.tab('termekek');
    await p3().getByText(/ez még a program mintaszövege/).first().waitFor();
    await h.tab('tartalom');
    h.assert.ok(!await page.locator('.group[data-group="hirek"]').isVisible() && !await page.locator('.group[data-group="ajanlat"]').isVisible());
    await h.tab('termekek');
    await h.noErrorToasts();
  });

  await runner.step('Meghívó kitöltése, az esemény ürítése és visszavonása: az előnézet követi', async () => {
    await inp('cta').fill('Jelentkezem');
    await inp('cta.url').fill('https://energofish.hu/partnernap');
    await inp('closing').fill('Várjuk!');
    await inp('when').fill('január 22., 10:00');
    await inp('where').fill('Bemutatóterem');
    await inp('deadline').fill('január 15-ig');
    await inp('points.1.title').fill('Köszöntő');
    await inp('points.2.title').fill('');
    await inp('points.2.text').fill('');
    await inp('points.3.title').fill('Közös ebéd');
    await synced();
    await mail().getByText('január 22., 10:00').waitFor();
    h.assert.ok(/2\s+Közös ebéd/.test(await mail().innerText()), 'a kihagyott pont sorszáma nem tűnt el');
    h.assert.strictEqual(await mail().getByRole('link', { name: 'Jelentkezem' }).count(), 2);
    await p3().locator('.acard').filter({ hasText: 'Esemény adatai' }).getByRole('button', { name: 'Ürítés' }).click();
    await mail().getByText('január 22., 10:00').waitFor({ state: 'detached' });
    h.assert.ok(!/Bemutatóterem/.test(await mail().innerText()));
    await page.locator('.toast').getByRole('button', { name: 'Visszavonás' }).click();
    await mail().getByText('január 22., 10:00').waitFor();
    await h.toasts();
  });

  await runner.step('Ellenőrzés: cím nélküli pont hiba, az Ugrás a mezőre visz', async () => {
    await inp('points.4.text').fill('Cím nélkül');
    await synced();
    await h.tab('ellenorzes');
    await h.pane('ellenorzes').locator('.issue').filter({ hasText: '4. pontnak' }).getByRole('button', { name: 'Ugrás' }).click();
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'f-ann.points.4.title');
    await inp('points.4.text').fill('');
    await synced();
    h.assert.strictEqual(await page.evaluate(() => S.issues.content.filter(i => i.level === 'error').length), 0);
    await h.noErrorToasts();
  });

  await runner.step('Újraindítás után is Bejelentés; belső teszt küldés termék nélkül', async () => {
    await ctx.restart();
    await h.tab('adatok');
    h.assert.strictEqual(await page.locator('#typeCard .type-opt.on .t').innerText(), 'Bejelentés, meghívó');
    await h.tab('kuldes');
    await h.send.campaign('bejelentes-proba');
    await h.send.mode(/^Belső teszt/);
    const before = st.sent.length;
    const r = await h.send.check();
    h.assert.ok(r.ok && r.n > 0, r.text.slice(0, 600));
    await h.send.start();
    await h.send.done();
    const m = st.sent[before];
    for (const t of ['Jelentkezem', 'január 22., 10:00', 'Közös ebéd']) h.assert.ok(m.HtmlBody.includes(t) && m.TextBody.includes(t), 'hiányzik: ' + t);
    h.assert.ok(!/Minta:|Mintapont|class="tile"|\{\{/.test(m.HtmlBody));
    await h.toasts();
  });
};
