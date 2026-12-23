// Akció: színvilág, kedvezmény, kuponkód, határidő, áthúzott ár; küldés termékkel és termék nélkül.
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const st = fakes.state;
  const p3 = () => h.pane('termekek');
  const inp = k => page.locator('#f-' + ('promo.' + k).replace(/\./g, '\\.'));
  const synced = async () => { await page.waitForTimeout(450); await page.evaluate(() => syncNow()); };
  const mail = () => page.frameLocator('#pvFrame').locator('body');
  const send = async name => {
    await h.tab('kuldes');
    await h.send.campaign(name);
    await h.send.mode(/^Belső teszt/);
    const before = st.sent.length;
    const r = await h.send.check();
    h.assert.ok(r.ok && r.n > 0, r.text.slice(0, 600));
    await h.send.start();
    await h.send.done();
    return st.sent[before];
  };

  await runner.step('Akció típus: a 3. lépésben az akció mezői és alattuk a termékek', async () => {
    await h.tab('adatok');
    await page.locator('#typeCard').getByRole('radio', { name: /^Akció/ }).click();
    h.assert.strictEqual(await page.locator('.step[data-step="termekek"] .lbl').innerText(), 'Akció');
    await h.tab('termekek');
    await p3().getByText(/ez még a program mintaszövege/).first().waitFor();
    h.assert.strictEqual(await p3().locator('.theme-opt').count(), 5);
    await p3().getByRole('button', { name: 'Új termék' }).waitFor();
    await h.noErrorToasts();
  });

  await runner.step('Színvilág, kedvezmény, kuponkód, határidő: az előnézet követi', async () => {
    await p3().getByRole('radio', { name: 'Karácsony' }).click();
    h.assert.strictEqual(await p3().getByRole('radio', { name: 'Karácsony' }).getAttribute('aria-checked'), 'true');
    await inp('discount').fill('−35%');
    await inp('discountNote').fill('minden téli kesztyűre');
    await inp('deadline').fill('december 20-ig');
    await inp('code').fill('TELAPO35');
    await inp('terms').fill('A készlet erejéig.');
    await synced();
    await mail().getByText('TELAPO35').waitFor();
    h.assert.strictEqual(await mail().locator('.big').evaluate(e => getComputedStyle(e.closest('td')).backgroundColor), 'rgb(122, 22, 32)');
    await p3().locator('.acard').filter({ hasText: 'Kedvezmény és határidő' }).getByRole('button', { name: 'Ürítés' }).click();
    await mail().getByText('TELAPO35').waitFor({ state: 'detached' });
    h.assert.strictEqual(await mail().locator('.big').count(), 0);
    await page.locator('.toast').getByRole('button', { name: 'Visszavonás' }).click();
    await mail().getByText('TELAPO35').waitFor();
    await h.toasts();
  });

  await runner.step('Küldés termék nélkül: csak az akció megy ki', async () => {
    h.assert.strictEqual(await page.evaluate(() => S.state.products.length), 0);
    const m = await send('akcio-termek-nelkul');
    for (const t of ['−35%', 'december 20-ig', 'TELAPO35', 'A készlet erejéig.']) h.assert.ok(m.HtmlBody.includes(t) && m.TextBody.includes(t), 'hiányzik: ' + t);
    h.assert.ok(!/Minta:|class="tile"|\{\{/.test(m.HtmlBody));
    await h.toasts();
  });

  await runner.step('Termék áthúzott árral; a termékajánlóban az eredeti ár mezője nem látszik', async () => {
    await page.evaluate(() => { S.state.products = [{ on: true, code: 'P-1', name: 'Próbatermék', desc: '', price: '3 090 Ft', deal: '−30%', image: 'https://kep.example.com/a.jpg', url: 'https://energofish.hu/p1' }]; renderProducts(); });
    await h.tab('termekek');
    const old = p3().locator('.pcard .field[data-k="oldPrice"] input');
    await old.fill('4390');
    await old.blur();
    h.assert.strictEqual((await old.inputValue()).replace(/\s/g, ' '), '4 390 Ft');
    await synced();
    h.assert.strictEqual((await mail().locator('[style*="line-through"]').innerText()).replace(/\s/g, ' '), '4 390 Ft');
    await ctx.restart();
    h.assert.strictEqual(await page.evaluate(() => S.state.content['promo.theme'] + S.state.products[0].oldPrice.replace(/\s/g, ' ')), 'karacsony4 390 Ft');
    await h.tab('adatok');
    await page.locator('#typeCard').getByRole('radio', { name: /^Termékajánló/ }).click();
    await h.tab('termekek');
    h.assert.strictEqual(await p3().locator('.pcard .field[data-k="oldPrice"]').count(), 0);
    h.assert.strictEqual(await p3().locator('.theme-opt').count(), 0);
    await h.toasts();
  });
};
