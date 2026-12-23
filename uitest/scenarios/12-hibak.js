// Hibahelyzetek: elérhetetlen partnertörzs (generálás és küldés előtt, folytatás a régi adatokkal vagy
// mégse), gyanúsan kevés partner, elérhetetlen és hibás cikktörzs, hibás kép, túl nagy levél, hibás jelszó.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes, work } = ctx;
  const h = H(ctx);
  const out = path.join(work, 'kimenet');
  const folders = () => fs.readdirSync(out).filter(f => fs.existsSync(path.join(out, f, 'html')));
  const gen = () => h.pane('generalas').getByRole('button', { name: 'Generálás' });
  const partners = () => page.evaluate(() => S.excel.partners.length);
  const active = () => page.evaluate(async () => (await api('/api/b2b/query', { group: 'B2B_HU', filter: {}, options: {}, list: '', limit: 1 })).mailable);
  // csak az első három partner marad kijelölve
  const selectThree = async () => {
    await h.tab('adatok');
    await h.pane('adatok').locator('#selAll').check(); // részleges kijelölésnél előbb mind
    await h.pane('adatok').locator('#selAll').uncheck();
    for (let i = 0; i < 3; i++) await h.pane('adatok').locator('#ptBody tr.row').nth(i).locator('td.c-chk input').check();
  };

  await runner.step('Generálás elérhetetlen partnertörzzsel: Mégse után semmi nem készül, és újra indítható', async () => {
    await selectThree();
    await h.tab('generalas');
    fakes.state.b2bDown = true;
    await gen().click();
    const m = h.modal();
    await m.getByText('A partnertörzs nem frissíthető').waitFor({ timeout: 40000 }); // a letöltés többször próbálkozik
    h.assert.ok(/HTTP 503/.test(await m.innerText()), await m.innerText());
    await m.getByRole('button', { name: 'Mégse' }).click();
    await h.noModal();
    await page.waitForFunction(() => !S.genBusy);
    h.assert.deepStrictEqual(folders(), [], 'mégse után is készült kimenet');
    h.assert.ok(await gen().isEnabled(), 'a Generálás tiltva maradt');
    fakes.state.b2bDown = false;
    await h.noErrorToasts();
  });

  await runner.step('Generálás elérhetetlen partnertörzzsel: a régi adatokkal elkészül a 3 levél', async () => {
    fakes.state.b2bStatus = 403;
    await gen().click();
    await h.modal().getByRole('button', { name: 'Generálás a régi adatokkal' }).click();
    await page.waitForFunction(() => !S.genBusy && S.lastResult, null, { timeout: 30000 });
    h.assert.strictEqual(folders().length, 1);
    h.assert.strictEqual(fs.readdirSync(path.join(out, folders()[0], 'html')).length, 3);
    await h.noErrorToasts();
  });

  await runner.step('Küldés előtti ellenőrzés elérhetetlen partnertörzzsel: Mégse, majd folytatás a régi adatokkal', async () => {
    await h.tab('kuldes');
    await h.send.mode(/^Validálás/);
    await h.send.checkButton().click();
    await h.modal().getByText('A partnertörzs nem frissíthető').waitFor();
    await h.modal().getByRole('button', { name: 'Mégse' }).click();
    await page.waitForFunction(() => !S.pmBusy);
    h.assert.ok(await h.send.button().isDisabled(), 'ellenőrzés nélkül küldhető');
    h.assert.ok(await h.send.checkButton().isEnabled(), 'az Ellenőrzés tiltva maradt');
    await h.send.checkButton().click();
    await h.modal().getByRole('button', { name: 'Ellenőrzés a régi adatokkal' }).click();
    await page.waitForFunction(() => S.pmCheck && !S.pmBusy);
    h.assert.strictEqual(await page.evaluate(() => S.pmCheck.r.plan.recipients), 3);
    h.assert.ok(await h.send.button().isEnabled());
    fakes.state.b2bStatus = 0;
    await h.noErrorToasts();
  });

  await runner.step('Gyanúsan kevés partner: figyelmeztet, Mégse után senki nem lesz inaktív', async () => {
    const before = await partners(), act = await active();
    fakes.state.b2bLimit = 100;
    await h.tab('adatok');
    await h.pane('adatok').getByRole('button', { name: 'Frissítés most' }).click();
    const m = h.modal();
    await m.locator('.mh', { hasText: 'Gyanúsan kevés partner' }).waitFor();
    h.assert.ok(/80%/.test(await m.innerText()) && /senki nem lett inaktív/.test(await m.innerText()), await m.innerText());
    await m.getByRole('button', { name: 'Mégse' }).click();
    await h.noModal();
    h.assert.strictEqual(await active(), act, 'az aktív partnerek száma megváltozott');
    h.assert.strictEqual(await partners(), before);
    // a generálás sem inaktivál: ugyanúgy rákérdez
    await h.tab('generalas');
    await gen().click();
    await h.modal().getByText(/gyanúsan kevés partner/).waitFor();
    await h.modal().getByRole('button', { name: 'Mégse' }).click();
    await page.waitForFunction(() => !S.genBusy);
    h.assert.strictEqual(await active(), act);
    await h.noErrorToasts();
  });

  await runner.step('Gyanúsan kevés partner: „Mégis frissítem” után a hiányzók inaktívak, a teljes exporttal visszatérnek', async () => {
    const act = await active();
    await h.tab('adatok');
    const refresh = h.pane('adatok').getByRole('button', { name: 'Frissítés most' });
    await refresh.click();
    await h.modal().getByRole('button', { name: 'Mégis frissítem' }).click();
    await page.waitForFunction(() => S.excel.partners.length <= 100, null, { timeout: 15000 });
    h.assert.ok(await active() <= 100, 'aktív: ' + await active());
    fakes.state.b2bLimit = 0;
    await page.waitForTimeout(500);
    await refresh.click();
    await page.waitForFunction(n => S.excel.partners.length === n, act, { timeout: 15000 });
    h.assert.strictEqual(await active(), act);
    await h.noErrorToasts();
  });

  await runner.step('Új termék: a cikktörzs frissítése nem sikerül, a korábban letöltöttből tovább kereshet', async () => {
    await h.tab('termekek');
    fakes.state.failFeed.add('hu');
    await h.pane('termekek').getByRole('button', { name: 'Új termék' }).click();
    const m = page.locator('.modal.picker');
    await m.locator('.pk-ok').getByRole('button', { name: 'Frissítés' }).click();
    await m.locator('.note.warn').filter({ hasText: 'A frissítés nem sikerült' }).waitFor();
    h.assert.ok(/404/.test(await m.locator('.note.warn').innerText()));
    await m.locator('input.pk-q').fill('crab');
    await m.locator('.pk-row').first().waitFor();
    fakes.state.failFeed.clear();
    await h.noErrorToasts();
  });

  await runner.step('Új termék: elérhetetlen, majd hibás cikktörzs – érthető üzenet, és ha megjavul, használható', async () => {
    const m = page.locator('.modal.picker');
    const country = m.locator('.pk-country select');
    fakes.state.failFeed.add('cz');
    fakes.state.badFeed.add('sk');
    await country.selectOption('cz');
    const err = m.locator('.pk-status .note.err');
    await err.filter({ hasText: '404' }).waitFor();
    h.assert.ok(/A cikktörzs nem érhető el/.test(await err.innerText()));
    h.assert.strictEqual(await m.locator('.pk-row').count(), 0, 'a másik ország találatai láthatók maradtak');
    await country.selectOption('sk');
    await err.filter({ hasNotText: '404' }).waitFor();
    h.assert.ok((await err.innerText()).length > 60, await err.innerText());
    fakes.state.failFeed.clear();
    fakes.state.badFeed.clear();
    fakes.state.foreignFeed.add('cz');
    await country.selectOption('cz');
    await m.locator('.pk-ok').filter({ hasText: '5 cikk' }).waitFor();
    await country.selectOption('');
    await m.locator('.pk-ok').filter({ hasText: '36 cikk' }).waitFor();
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noModal();
    await h.noErrorToasts();
  });

  const allowImg = { allow: /^betöltési hiba 404: http:\/\/127\.0\.0\.1:\d+\/kepek\/cover-/ };
  await runner.step('Képek ellenőrzése: a hiányzó borító hibaként látszik, élesben tiltja a küldést', async () => {
    fakes.state.badImage = /\/kepek\/cover-/;
    await h.tab('ellenorzes');
    await h.pane('ellenorzes').getByRole('button', { name: /Képek ellenőrzése|Újraellenőrzés/ }).click();
    const card = h.pane('ellenorzes').locator('.card').filter({ hasText: 'Képek ellenőrzése (online)' });
    await card.locator('.note.err').filter({ hasText: '1 hibás' }).waitFor({ timeout: 20000 });
    h.assert.ok(/404/.test(await card.locator('tr').filter({ hasText: /cover-/ }).innerText()));
    await h.tab('kuldes');
    await h.send.mode(/^Éles/);
    const r = await h.send.check();
    h.assert.ok(!r.ok && /1 kép nem érhető el/.test(r.text), r.text.slice(0, 400));
    h.assert.ok(await h.send.button().isDisabled(), 'hiányzó képpel élesben küldhető');
    fakes.state.badImage = null;
    h.assert.ok((await h.send.check()).ok, 'a kép javítása után sem küldhető');
    await h.noErrorToasts();
  }, allowImg);

  await runner.step('Túl nagy levél (100 KB fölött): az Ellenőrzés, a Generálás és a Küldés is figyelmeztet', async () => {
    await h.tab('tartalom');
    const group = page.locator('.group[data-group="level"]');
    if (!(await group.getAttribute('class')).includes('open')) await group.locator('.group-head').click();
    const body = page.locator('#f-note\\.body');
    const orig = await body.inputValue();
    await body.fill('Hosszú levél. '.repeat(8000));
    await page.waitForFunction(() => S.issues.content.some(i => i.key === 'note.body'), null, { timeout: 10000 });
    await h.tab('adatok');
    await selectThree();
    await h.tab('ellenorzes');
    await h.pane('ellenorzes').getByRole('button', { name: /Levélméret ellenőrzése|Újramérés/ }).click();
    const card = h.pane('ellenorzes').locator('.card').filter({ hasText: 'Levélméret (Gmail-levágás)' });
    await card.locator('.note.err').waitFor({ timeout: 20000 });
    h.assert.ok(/3 levél nagyobb 100 KB-nál/.test(await card.innerText()), await card.locator('.note').innerText());
    h.assert.strictEqual(await card.locator('.pill', { hasText: 'levágja' }).count(), 3);
    await h.tab('generalas');
    await page.evaluate(() => { S.lastResult = null; });
    await gen().click();
    await page.waitForFunction(() => !S.genBusy && S.lastResult, null, { timeout: 30000 });
    h.assert.ok(/3 levél nagyobb 100 KB-nál/.test(await page.locator('#genResult').innerText()), await page.locator('#genResult').innerText());
    await h.tab('kuldes');
    await h.send.mode(/^Validálás/);
    const r = await h.send.check();
    h.assert.ok(/3 levél nagyobb 100 KB-nál/.test(r.text), r.text.slice(0, 500));
    await h.tab('tartalom');
    await body.fill(orig);
    await page.waitForTimeout(800);
    await h.noErrorToasts();
  });

  await runner.step('Beállítások importja hibás jelszóval: hibaüzenet az ablakban, semmi nem változik, jó jelszóval megnyílik', async () => {
    const file = path.join(work, 'atvitel.efbeall');
    h.answer(file);
    const x = await h.api('/api/transfer/export', { password: 'Helyes-jelszo-1' });
    h.assert.ok(fs.existsSync(file), JSON.stringify(x));
    const before = await page.evaluate(() => JSON.stringify(S.state));
    await page.click('#settingsBtn');
    await page.locator('.modal.settings').getByRole('button', { name: 'Importálás fájlból…' }).click();
    const d = h.modal();
    await d.locator('input[type=password]').fill('Hibas-jelszo-1');
    h.answer(file);
    await d.getByRole('button', { name: 'Fájl megnyitása…' }).click();
    await page.waitForFunction(() => /jelszó/.test((document.querySelector('.tr-msg') || {}).textContent || ''), null, { timeout: 15000 });
    await d.locator('input[type=password]').fill('Helyes-jelszo-1');
    h.answer(file);
    await d.getByRole('button', { name: 'Fájl megnyitása…' }).click();
    await page.locator('.modal').filter({ hasText: 'Beállítások átvétele' }).waitFor();
    await h.modal().getByRole('button', { name: 'Mégse' }).click();
    await h.closeModals();
    h.assert.strictEqual(await page.evaluate(() => JSON.stringify(S.state)), before);
    h.assert.ok(!fs.readdirSync(ctx.app.cfg).some(f => f.startsWith('mentes-atvitel-')), 'mégse után is történt átvétel');
    await h.noErrorToasts();
  });
};
