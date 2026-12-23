// Tájékoztató / köszöntő: mezők, ürítés, borítókép nélküli küldés; mind az öt típus végigváltása.
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const st = fakes.state;
  const p3 = () => h.pane('termekek');
  const inp = k => page.locator('#f-' + ('info.' + k).replace(/\./g, '\\.'));
  const synced = async () => { await page.waitForTimeout(450); await page.evaluate(() => syncNow()); };
  const mail = () => page.frameLocator('#pvFrame').locator('body');

  await runner.step('Mind az öt hírlevéltípus: a 3. lépés neve követi, a beírt adatok váltás után megmaradnak', async () => {
    const want = [[/^Tájékoztató/, 'Tájékoztató'], [/^Termékajánló/, 'Termékek'], [/^Akció/, 'Akció'], [/^Hírek/, 'Hírek'], [/^Bejelentés/, 'Bejelentés'], [/^Tájékoztató/, 'Tájékoztató']];
    for (const [i, [name, label]] of want.entries()) {
      await h.tab('adatok');
      await page.locator('#typeCard').getByRole('radio', { name }).click();
      h.assert.strictEqual(await page.locator('.step[data-step="termekek"] .lbl').innerText(), label);
      if (i === 0) { await h.tab('termekek'); await inp('key').fill('Pénteken zárva tartunk.'); await synced(); }
    }
    await h.tab('termekek');
    h.assert.strictEqual(await inp('key').inputValue(), 'Pénteken zárva tartunk.');
    await h.tab('tartalom');
    h.assert.ok(!await page.locator('.field[data-key="cover.image"]').isVisible(), 'a borítókép itt nem használt mező');
    await h.noErrorToasts();
  });

  await runner.step('Táblázat, gomb, kép: az előnézet követi; a táblázat üríthető', async () => {
    await h.tab('termekek');
    await inp('rows.1.label').fill('Csütörtök');
    await inp('rows.1.value').fill('8:00–12:00');
    await inp('rows.2.label').fill('Péntek');
    await inp('rows.2.value').fill('zárva');
    await inp('cta').fill('Rendelés leadása');
    await inp('cta.url').fill('https://b2b.energofish.hu/');
    await inp('image').fill('{assets}/cover-tel-1200x660.jpg');
    await synced();
    await mail().getByText('8:00–12:00').waitFor();
    h.assert.strictEqual(await mail().locator('img[src*="cover-tel"]').count(), 1);
    const table = p3().locator('.acard').filter({ hasText: 'Kis táblázat' });
    await table.getByRole('button', { name: 'Ürítés' }).click();
    await mail().getByText('8:00–12:00').waitFor({ state: 'detached' });
    await page.locator('.toast').getByRole('button', { name: 'Visszavonás' }).click();
    await mail().getByText('8:00–12:00').waitFor();
    await h.toasts();
  });

  await runner.step('Belső teszt küldés borítókép és termék nélkül', async () => {
    await page.evaluate(() => { S.state.content['cover.image'] = ''; });
    await inp('image').fill('');
    await synced();
    await h.tab('kuldes');
    await h.send.campaign('tajekoztato-proba');
    await h.send.mode(/^Belső teszt/);
    const before = st.sent.length;
    const r = await h.send.check();
    h.assert.ok(r.ok && r.n > 0, r.text.slice(0, 600));
    await h.send.start();
    await h.send.done();
    const m = st.sent[before];
    for (const t of ['Pénteken zárva tartunk.', 'Csütörtök', '8:00–12:00', 'Rendelés leadása']) h.assert.ok(m.HtmlBody.includes(t) && m.TextBody.includes(t), 'hiányzik: ' + t);
    h.assert.ok(!/Minta:|src=""|\{\{/.test(m.HtmlBody));
    await h.toasts();
  });
};
