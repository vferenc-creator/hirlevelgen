// Partnerek: források, partnerhalmaz (szinkron, szűrők, kizárás, mentett halmaz), betöltés, keresés,
// kijelölés, lista bezárása és visszatöltése, célcsoport-váltás.
'use strict';
const H = require('../helpers');
const { B2B_TOKENS } = require('../lib');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const src = g => `${fakes.base}/export.json?group=${g}&action=export&token=${B2B_TOKENS[g]}`;
  const ps = () => h.modal();
  const count = async () => Number(await ps().locator('.ps-count b').first().innerText());
  const settle = async () => { await page.waitForTimeout(450); await page.waitForLoadState('networkidle'); };

  await runner.step('Források: hibás szöveg hibát ad, a helyes kettő mentődik, token nem látszik', async () => {
    await h.tab('adatok');
    await h.pane('adatok').getByRole('button', { name: 'Források…' }).click();
    const m = h.modal();
    await m.locator('textarea').fill('ez nem forrás');
    await m.getByRole('button', { name: 'Felismerés és mentés' }).click();
    await h.waitToast(/./);
    await m.locator('textarea').fill(`B2B HU: ${src('B2B_HU')}\nB2B SK: ${src('B2B_SK')}`);
    await m.getByRole('button', { name: 'Felismerés és mentés' }).click();
    await h.waitToast(/Mentve:/, 'ok');
    const text = await m.innerText();
    h.assert.ok(!text.includes(B2B_TOKENS.B2B_HU), 'a token kiíródott a felületre');
    h.assert.ok(/0123…cdef/.test(text), 'a rövidített token nem látszik: ' + text.slice(0, 300));
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noModal();
    await h.toasts();
  });

  await runner.step('Partnerhalmaz: letöltés (Frissítés most), a halmaz kitöltődik', async () => {
    await h.pane('adatok').getByRole('button', { name: 'Partnerhalmaz összeállítása…' }).click();
    await ps().getByRole('button', { name: 'Frissítés most' }).click();
    await h.waitToast(/./, 'ok', 20000);
    await ps().locator('.ps-count b').waitFor();
    h.assert.ok(await count() > 500, 'partnerek: ' + await count());
    await h.noErrorToasts();
  });

  await runner.step('Partnerhalmaz: szűrés képviselőre, „kivéve”, keresés, besorolás, majd minden feltétel törlése', async () => {
    const all = await count();
    await ps().locator('.ps-facet').filter({ hasText: 'Területi képviselő' }).locator('.ps-val').first().click();
    await settle();
    const one = await count();
    h.assert.ok(one > 0 && one < all, `képviselő-szűrés: ${one} / ${all}`);
    await ps().locator('.ps-facet').filter({ hasText: 'Területi képviselő' }).locator('.ps-not input').check();
    await settle();
    h.assert.strictEqual(await count(), all - one, '„kivéve” után');
    await ps().getByRole('button', { name: 'Minden feltétel törlése' }).click();
    await settle();
    h.assert.strictEqual(await count(), all);
    await ps().getByRole('searchbox').pressSequentially('partner01', { delay: 30 });
    await settle();
    const found = await count();
    h.assert.ok(found >= 1 && found < 20, 'keresés: ' + found);
    h.assert.strictEqual(await ps().getByRole('searchbox').inputValue(), 'partner01', 'a keresőből karakter veszett el');
    await ps().getByRole('searchbox').fill('');
    await settle();
    await ps().locator('.ps-facet').filter({ hasText: 'Besorolás' }).locator('.ps-val').first().click();
    await settle();
    h.assert.ok(await count() < all);
    await ps().getByRole('button', { name: 'Minden feltétel törlése' }).click();
    await settle();
    h.assert.strictEqual(await count(), all);
    await h.noErrorToasts();
  });

  await runner.step('Partnerhalmaz: egy partner kizárása, a „kizárva” fülön visszavétele', async () => {
    const all = await count();
    await ps().locator('.ps-table tbody tr').first().getByRole('button', { name: 'Kizárás ebből a halmazból' }).click();
    await settle();
    h.assert.strictEqual(await count(), all - 1);
    await ps().locator('.ps-tabs button').filter({ hasText: 'Egyenként kizárva (1)' }).click();
    await settle();
    await ps().locator('.ps-table tbody tr').first().getByRole('button', { name: 'Visszavétel a halmazba' }).click();
    await settle();
    await ps().locator('.ps-tabs button').filter({ hasText: /^Halmaz/ }).click();
    await settle();
    h.assert.strictEqual(await count(), all);
    await h.noErrorToasts();
  });

  await runner.step('Partnerhalmaz: mentés névvel, majd betöltés a hírlevélhez', async () => {
    await ps().getByRole('button', { name: 'A jelenlegi feltételek mentése névvel' }).click();
    const f = h.modal();
    await f.locator('input').first().fill('Minden aktív (UI-teszt)');
    await f.locator('input').first().press('Enter');
    await h.waitToast(/elmentve/, 'ok');
    const opts = await ps().locator('.ps-presets select').innerText();
    h.assert.ok(opts.includes('Minden aktív (UI-teszt)'), 'a mentett halmaz nincs a listában: ' + opts);
    await ps().getByRole('button', { name: /Betöltés a hírlevélhez/ }).click();
    await h.noModal();
    await h.waitToast(/Betöltve: \d+ partner/);
    const n = await page.locator('.stat.accent b').innerText();
    h.assert.ok(Number(n) > 500, 'partnerek száma: ' + n);
    await h.noErrorToasts();
  });

  await runner.step('Partnerlista: keresés, sorra kattintva az előnézet partnere, kijelölés ki-be', async () => {
    const pane = h.pane('adatok');
    await pane.getByRole('searchbox').fill('partner005');
    await page.waitForTimeout(300);
    const rows = pane.locator('#ptBody tr.row');
    h.assert.strictEqual(await rows.count(), 1, 'a keresés nem egy sort hagyott');
    await rows.first().click();
    await page.waitForFunction(() => S.pv >= 0 && S.excel.partners[S.pv].email.includes('partner005'));
    await pane.getByRole('searchbox').fill('');
    await page.waitForTimeout(300);
    const sel = await page.locator('#selInfo').innerText();
    await pane.locator('#selAll').uncheck();
    h.assert.notStrictEqual(await page.locator('#selInfo').innerText(), sel);
    await pane.locator('#selAll').check();
    h.assert.strictEqual(await page.locator('#selInfo').innerText(), sel);
    await h.noErrorToasts();
  });

  await runner.step('Lista bezárása (megerősítéssel), majd a mentett halmaz visszatöltése', async () => {
    await h.pane('adatok').getByRole('button', { name: 'Lista bezárása' }).click();
    await h.modal().getByRole('button', { name: 'Bezárás' }).last().click();
    await h.pane('adatok').getByRole('button', { name: 'Partnerhalmaz összeállítása…' }).click();
    await ps().locator('.ps-presets select').selectOption({ label: /Minden aktív \(UI-teszt\)/ }).catch(async () => {
      const v = await ps().locator('.ps-presets select option').filter({ hasText: 'Minden aktív (UI-teszt)' }).getAttribute('value');
      await ps().locator('.ps-presets select').selectOption(v);
    });
    await settle();
    await ps().getByRole('button', { name: /Betöltés a hírlevélhez/ }).click();
    await h.noModal();
    await h.waitToast(/Betöltve/);
    await h.noErrorToasts();
  });

  await runner.step('Célcsoport-váltás: B2B SK letöltése és betöltése, majd vissza a HU halmazra', async () => {
    await h.pane('adatok').getByRole('button', { name: 'Halmaz módosítása…' }).click();
    await ps().locator('select.ps-group').selectOption('B2B_SK');
    await settle();
    await ps().getByRole('button', { name: /Partnertörzs letöltése|Frissítés most/ }).first().click();
    await h.waitToast(/./, 'ok', 20000);
    await ps().getByRole('button', { name: /Betöltés a hírlevélhez/ }).click();
    await h.noModal();
    await h.waitToast(/Betöltve/);
    h.assert.ok(/SK/.test(await h.pane('adatok').innerText()));
    await h.pane('adatok').getByRole('button', { name: 'Halmaz módosítása…' }).click();
    const v = await ps().locator('.ps-presets select option').filter({ hasText: 'Minden aktív (UI-teszt)' }).getAttribute('value');
    await ps().locator('.ps-presets select').selectOption(v);
    await settle();
    await ps().getByRole('button', { name: /Betöltés a hírlevélhez/ }).click();
    await h.noModal();
    await h.waitToast(/Betöltve/);
    h.assert.ok(/HU/.test(await h.pane('adatok').innerText()));
    await h.noErrorToasts();
  });
};
