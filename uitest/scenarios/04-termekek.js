// Termékek: cikktörzs-címek (Beállítások), az „Új termék” ablak (keresés, Enter, Hozzáadás, „már a
// listában”), a termékkártya mezői, ár-formázás, ki-be kapcsolás, sorrend, törlés és visszavonás,
// Cikk / Főtermék, képméret-váltó, üres termék kézzel, automatikus bejelentkezés.
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const cards = () => h.pane('termekek').locator('.pcard');
  const cardField = (i, k) => cards().nth(i).locator(`.field[data-k="${k}"] input`);
  const badge = async () => (await page.locator('.step[data-step="termekek"] .badge').innerText()).trim();

  await runner.step('Beállítások › Cikktörzs: mind a 7 ország címe a (hamis) cikktörzsre', async () => {
    await page.click('#settingsBtn');
    const m = h.modal();
    const rows = m.locator('.feed-rows input[type=url]');
    await rows.first().waitFor();
    const n = await rows.count();
    h.assert.strictEqual(n, 7, 'országok száma: ' + n);
    const codes = await page.evaluate(() => S.feedCountries.map(c => c.code));
    for (let i = 0; i < n; i++) {
      await rows.nth(i).fill(`${fakes.base}/feed/termekadatok_${codes[i]}.xml`);
      await rows.nth(i).locator('xpath=following-sibling::button[1]').click();
      await page.waitForTimeout(150);
    }
    await page.waitForFunction(() => Object.keys((S.state.feed || {}).urls || {}).length === 7);
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noModal();
    await h.toasts();
    await h.noErrorToasts();
  });

  await runner.step('Összes törlése (megerősítéssel): üres lista, a Generálás tiltva', async () => {
    await h.tab('termekek');
    await h.pane('termekek').getByRole('button', { name: 'Összes törlése' }).click();
    await h.modal().getByRole('button', { name: 'Törlés' }).click();
    await h.noModal();
    await page.waitForFunction(() => document.querySelectorAll('.pcard').length === 0);
    await h.tab('generalas');
    h.assert.ok(await h.pane('generalas').getByRole('button', { name: 'Generálás' }).isDisabled());
    await h.tab('termekek');
    await h.toasts();
  });

  await runner.step('Új termék: a cikktörzs letöltődik, keresés névre, Enterrel és gombbal hozzáadás', async () => {
    await h.pane('termekek').getByRole('button', { name: 'Új termék' }).click();
    const m = page.locator('.modal.picker');
    await m.locator('.pk-ok').waitFor({ timeout: 20000 });
    h.assert.ok(/36 cikk/.test(await m.locator('.pk-ok').innerText()), await m.locator('.pk-ok').innerText());
    await m.locator('input.pk-q').fill('crab red');
    await m.locator('.pk-row').first().waitFor();
    await m.locator('input.pk-q').press('Enter');
    await page.waitForFunction(() => S.state.products.length === 1);
    await m.locator('.pk-row').first().locator('.pill', { hasText: 'már a listában' }).waitFor();
    await m.locator('input.pk-q').fill('kamasaki');
    await m.locator('.pk-row').first().waitFor();
    await page.waitForTimeout(300);
    const n = await m.locator('.pk-row').count();
    h.assert.strictEqual(n, 12, 'kamasaki találatok: ' + n);
    for (let i = 0; i < 3; i++) await m.locator('.pk-row').nth(i).getByRole('button', { name: 'Hozzáadás' }).click();
    await page.waitForFunction(() => S.state.products.length === 4);
    await h.noErrorToasts();
  });

  await runner.step('Új termék: keresés kötőjel nélküli cikkszámra, nincs találat, Esc bezárja', async () => {
    const m = page.locator('.modal.picker');
    await m.locator('input.pk-q').fill('10000327005');
    await m.locator('.pk-row').first().waitFor();
    await page.waitForTimeout(300);
    // a pontos cikkszám (kötőjel nélkül is) az első találat
    h.assert.strictEqual(await m.locator('.pk-row').first().locator('.pk-code b').innerText(), '10000-327-005');
    await m.locator('.pk-row').first().getByRole('button', { name: 'Hozzáadás' }).click();
    await page.waitForFunction(() => S.state.products.length === 5);
    await m.locator('input.pk-q').fill('nincsilyentermek');
    await m.getByText('Nincs találat erre').waitFor();
    await page.keyboard.press('Escape');
    await h.noModal();
    h.assert.strictEqual(await cards().count(), 5);
    h.assert.strictEqual(await badge(), '5');
    await h.noErrorToasts();
  });

  await runner.step('Termékkártya: a név átírása az előnézetben, az ár formázása kilépéskor', async () => {
    await cardField(0, 'name').fill('UI teszt csali');
    await cardField(0, 'price').fill('3090');
    await cardField(0, 'price').press('Tab');
    h.assert.strictEqual((await cardField(0, 'price').inputValue()).replace(/\s/g, ' '), '3 090 Ft');
    for (let i = 0; i < 60; i++) {
      if (/UI teszt csali/i.test(await page.frameLocator('#pvFrame').locator('body').innerText())) break;
      if (i === 59) throw new Error('a termék neve nem jelent meg az előnézetben');
      await page.waitForTimeout(150);
    }
    await h.noErrorToasts();
  });

  await runner.step('Ki-be kapcsolás és sorrend: a jelvény és a sorszám követi', async () => {
    await cards().nth(1).locator('.p-toggle').click();
    await page.waitForTimeout(300);
    h.assert.strictEqual(await badge(), '4');
    await cards().nth(1).locator('.p-toggle').click();
    await page.waitForTimeout(300);
    h.assert.strictEqual(await badge(), '5');
    const second = await cardField(1, 'code').inputValue();
    await cards().nth(1).getByRole('button', { name: 'Feljebb' }).click();
    h.assert.strictEqual(await cardField(0, 'code').inputValue(), second);
    await cards().nth(0).getByRole('button', { name: 'Lejjebb' }).click();
    h.assert.strictEqual(await cardField(1, 'code').inputValue(), second);
    h.assert.ok(await cards().nth(0).getByRole('button', { name: 'Feljebb' }).isDisabled());
  });

  await runner.step('Törlés és visszavonás a toastból', async () => {
    const code = await cardField(2, 'code').inputValue();
    await cards().nth(2).getByRole('button', { name: 'Termék törlése' }).click();
    h.assert.strictEqual(await cards().count(), 4);
    await page.locator('.toast').filter({ hasText: 'Törölve' }).getByRole('button', { name: 'Visszavonás' }).click();
    h.assert.strictEqual(await cards().count(), 5);
    h.assert.strictEqual(await cardField(2, 'code').inputValue(), code);
    await h.toasts();
  });

  await runner.step('Cikk / Főtermék váltó és képméret-váltó a cikktörzsből jött terméken', async () => {
    const card = cards().nth(3);
    const sw = card.locator('details.famsw');
    await sw.locator('summary').click();
    const before = await cardField(3, 'name').inputValue();
    const code0 = await cardField(3, 'code').inputValue();
    await sw.getByRole('button', { name: 'Mind a főtermékre' }).click();
    await page.waitForTimeout(300);
    const fam = await cardField(3, 'name').inputValue();
    h.assert.notStrictEqual(fam, before, 'a főtermékre váltás nem változtatta a nevet');
    h.assert.notStrictEqual(await cardField(3, 'code').inputValue(), code0, 'a főtermékre váltás nem változtatta az azonosítót');
    h.assert.strictEqual(await cards().nth(3).locator('.fs-state').innerText(), 'Főtermék');
    await cards().nth(3).locator('details.famsw').getByRole('button', { name: 'Mind vissza a cikkre' }).click();
    await page.waitForTimeout(300);
    h.assert.strictEqual(await cardField(3, 'name').inputValue(), before);
    h.assert.strictEqual(await cardField(3, 'code').inputValue(), code0);
    const imgBtns = cards().nth(3).locator('.imgsw button.sw:not(.on):not(.more):not(.fill)');
    h.assert.ok(await imgBtns.count() >= 1, 'nincs választható képméret');
    {
      const img0 = await cardField(3, 'image').inputValue();
      await imgBtns.first().click();
      await page.waitForTimeout(200);
      h.assert.notStrictEqual(await cardField(3, 'image').inputValue(), img0, 'a képméret-váltó nem cserélte a képet');
    }
    await h.noErrorToasts();
  });

  await runner.step('Üres termék kézzel: kötelező mezők hibája, majd törlés', async () => {
    await h.pane('termekek').getByRole('button', { name: 'Új termék' }).click();
    await page.locator('.modal.picker').getByRole('button', { name: 'Üres termék kézzel' }).click();
    await h.noModal();
    h.assert.strictEqual(await cards().count(), 6);
    await page.waitForFunction(() => document.querySelectorAll('.pcard')[5].querySelector('.field.has-err'), null, { timeout: 8000 });
    await cards().nth(5).getByRole('button', { name: 'Termék törlése' }).click();
    h.assert.strictEqual(await cards().count(), 5);
    await h.toasts();
  });

  await runner.step('Automatikus bejelentkezés kapcsoló be-ki', async () => {
    const box = h.pane('termekek').getByRole('checkbox', { name: /Automatikus bejelentkezés a linkekben/ });
    await box.check();
    await page.waitForFunction(() => S.state.content['offer.autoLogin'] === '1');
    await box.uncheck();
    await page.waitForFunction(() => S.state.content['offer.autoLogin'] !== '1');
    await h.noErrorToasts();
  });
};
