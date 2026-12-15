// Generálás: sablonválasztás, sablon hozzáadása / átnevezése / törlése, kimeneti mappa, fájlnév-minta,
// EML, generálás a kijelöltekre és mindenkire, a fájlok ellenőrzése a lemezen.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');
const { TESTDATA } = require('../lib');

module.exports = async ctx => {
  const { page, runner, work } = ctx;
  const h = H(ctx);
  const out = path.join(work, 'kimenet ékezettel');
  const pane = () => h.pane('generalas');

  await runner.step('Sablon választása kártyára kattintva (az előnézet és a választó is követi)', async () => {
    await h.tab('generalas');
    const cards = pane().locator('.tpl-card:not(.add)');
    await cards.nth(1).click();
    await page.waitForFunction(() => S.state.template === S.templates[1].id);
    h.assert.ok((await cards.nth(1).getAttribute('class')).includes('sel'));
    h.assert.ok((await page.locator('#tplSeg button').nth(1).getAttribute('class')).includes('on'));
    await cards.nth(0).click();
    await page.waitForFunction(() => S.state.template === S.templates[0].id);
    await h.noErrorToasts();
  });

  await runner.step('Sablon hozzáadása fájlból, átnevezése, majd törlése', async () => {
    const n0 = await pane().locator('.tpl-card:not(.add)').count();
    h.answer(path.join(TESTDATA, 'kerdes-sablon.html'));
    await pane().locator('.tpl-card.add').click();
    await page.waitForFunction(n => document.querySelectorAll('.pane[data-pane="generalas"] .tpl-card:not(.add)').length === n + 1, n0, { timeout: 15000 });
    if (await page.locator('.modal-bg').count()) await h.modal().getByRole('button').last().click();
    await h.toasts();
    const card = pane().locator('.tpl-card').filter({ has: page.locator('.pill', { hasText: 'hozzáadott' }) }).first();
    await card.getByRole('button', { name: 'Átnevezés' }).click();
    const f = h.modal();
    await f.locator('input').first().fill('UI-teszt sablon');
    await f.getByRole('button', { name: 'Mentés' }).click();
    await pane().locator('.tpl-card .tn', { hasText: 'UI-teszt sablon' }).waitFor();
    await pane().locator('.tpl-card').filter({ hasText: 'UI-teszt sablon' }).getByRole('button', { name: 'Törlés' }).click();
    await h.modal().getByRole('button', { name: 'Törlés' }).click();
    await h.waitToast(/A sablon törölve/, 'ok');
    await page.waitForFunction(n => document.querySelectorAll('.pane[data-pane="generalas"] .tpl-card:not(.add)').length === n, n0);
    await page.waitForFunction(() => S.templates.some(t => t.id === S.state.template));
    await h.noErrorToasts();
  });

  await runner.step('Kimeneti mappa: Tallózás… (ékezetes mappa), fájlnév-minta és példa', async () => {
    fs.mkdirSync(out, { recursive: true });
    h.answer(out);
    await pane().getByRole('button', { name: 'Tallózás…' }).click();
    await page.waitForFunction(o => S.state.output.dir === o, out);
    const pat = pane().locator('input[placeholder="{sorszam}_{email}"]');
    await pat.fill('{sorszam}_{nev}');
    await pane().locator('.example').filter({ hasText: /001_/ }).waitFor();
    h.assert.ok(!/\{nev\}/.test(await pane().locator('.example').innerText()));
    await pat.fill('{sorszam}_{email}');
    await pane().getByRole('checkbox', { name: /EML piszkozatok is/ }).check();
    await page.waitForFunction(() => S.state.output.eml === true);
    await h.noErrorToasts();
  });

  await runner.step('Generálás 3 kijelölt partnerre: 3 HTML és 3 EML, áttekintő, küldési lista', async () => {
    await h.tab('adatok');
    await h.pane('adatok').locator('#selAll').uncheck();
    const rows = h.pane('adatok').locator('#ptBody tr.row');
    for (let i = 0; i < 3; i++) await rows.nth(i).locator('td.c-chk input').check();
    h.assert.ok(/^3 \//.test(await page.locator('#selInfo').innerText()));
    await h.tab('generalas');
    await pane().getByRole('button', { name: 'Generálás' }).click();
    await pane().locator('#genResult .result').waitFor({ timeout: 60000 });
    const head = await pane().locator('#genResult h3').innerText();
    h.assert.ok(/^3 hírlevél elkészült/.test(head), head);
    await h.toasts();
    const folder = await pane().locator('#genResult .path').innerText();
    h.assert.ok(folder.startsWith(out), folder);
    const html = fs.readdirSync(path.join(folder, 'html')).filter(f => f.endsWith('.html'));
    const eml = fs.readdirSync(path.join(folder, 'eml')).filter(f => f.endsWith('.eml'));
    h.assert.strictEqual(html.length, 3);
    h.assert.strictEqual(eml.length, 3);
    h.assert.ok(fs.existsSync(path.join(folder, 'kuldesi-lista.csv')));
    const one = fs.readFileSync(path.join(folder, 'html', html[0]), 'utf8');
    h.assert.ok(!/leiratkozas\.html\?&c=0{0}/.test('') && one.length > 5000);
    await pane().getByRole('button', { name: 'Mappa megnyitása' }).last().click();
    await page.waitForTimeout(300);
    h.assert.ok(h.opened().some(p => p === folder), 'a mappa megnyitása nem a kimeneti mappát nyitotta');
    await h.noErrorToasts();
  });

  await runner.step('Generálás minden partnerre (újra mind kijelölve)', async () => {
    await h.tab('adatok');
    await h.pane('adatok').locator('#selAll').check();
    const total = Number(await page.locator('.stat.accent b').innerText());
    await h.tab('generalas');
    await pane().getByRole('button', { name: 'Generálás' }).click();
    await page.waitForFunction(() => !S.genBusy && S.lastResult && S.lastResult.generated > 3, null, { timeout: 120000 });
    const r = await page.evaluate(() => S.lastResult);
    h.assert.strictEqual(r.generated + (r.skipped || []).length, total, `generált ${r.generated} + kimaradt ${(r.skipped || []).length} ≠ ${total}`);
    h.assert.strictEqual(fs.readdirSync(path.join(r.folder, 'html')).length, r.generated);
    await h.toasts();
    await h.noErrorToasts();
  });
};
