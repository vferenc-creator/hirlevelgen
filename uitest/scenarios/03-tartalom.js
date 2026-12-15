// Tartalom: csoportok nyitása-zárása, gépelés és az élő előnézet, változó beszúrása, karakterszámláló,
// kötelező mező hibája (a Generálás tiltása), tartalom mentése fájlba és betöltése, visszaállítás a mintára.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, work } = ctx;
  const h = H(ctx);
  const field = key => page.locator(`#f-${key.replace(/\./g, '\\.')}`);
  const openGroup = async g => {
    const card = page.locator(`.group[data-group="${g}"]`);
    if (!(await card.getAttribute('class')).includes('open')) await card.locator('.group-head').click();
  };
  const preview = () => page.frameLocator('#pvFrame').locator('body');
  const waitPreview = async re => {
    for (let i = 0; i < 60; i++) {
      if (re.test(await preview().innerText().catch(() => ''))) return;
      await page.waitForTimeout(150);
    }
    throw new Error('az előnézetben nem jelent meg: ' + re);
  };

  await runner.step('Csoport nyitása és zárása (a választás megmarad)', async () => {
    await h.tab('tartalom');
    const card = page.locator('.group[data-group="borito"]');
    const was = (await card.getAttribute('class')).includes('open');
    await card.locator('.group-head').click();
    h.assert.strictEqual((await card.getAttribute('class')).includes('open'), !was);
    await card.locator('.group-head').click();
    h.assert.strictEqual((await card.getAttribute('class')).includes('open'), was);
  });

  await runner.step('Gépelés: a borító címe azonnal megjelenik az előnézetben', async () => {
    await openGroup('borito');
    await field('cover.headline').fill('UI-teszt címsor');
    await waitPreview(/UI-teszt címsor/i);
    await h.noErrorToasts();
  });

  await runner.step('Változó beszúrása a megszólításba: a {nev} helyén a partner neve', async () => {
    await openGroup('level');
    const g = field('note.greeting');
    await g.fill('Szia ');
    await g.click();
    await g.press('End');
    await page.locator('.field[data-key="note.greeting"] .tokenbar .chip', { hasText: '{nev}' }).click();
    h.assert.strictEqual(await g.inputValue(), 'Szia {nev}');
    await g.fill('Szia {nev}!');
    const name = await page.evaluate(() => S.excel.partners[Math.max(0, S.pv)].name);
    await waitPreview(new RegExp('Szia ' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split(' ')[0]));
  });

  await runner.step('Karakterszámláló: a túl hosszú tárgysor figyelmeztet, majd rendbe jön', async () => {
    await openGroup('alap');
    const subj = field('meta.subject');
    const orig = await subj.inputValue();
    await subj.fill('X'.repeat(140));
    await page.waitForTimeout(700);
    h.assert.ok(await page.locator('.field[data-key="meta.subject"] .counter.over').count() === 1, 'a számláló nem jelez');
    await subj.fill(orig);
    await page.waitForTimeout(700);
    h.assert.strictEqual(await page.locator('.field[data-key="meta.subject"] .counter.over').count(), 0);
  });

  await runner.step('Kötelező mező üresen: hiba a mezőnél, az Ellenőrzésben és tiltott Generálás; visszaírva rendben', async () => {
    const subj = field('meta.subject');
    const orig = await subj.inputValue();
    await subj.fill('');
    await page.waitForFunction(() => document.querySelector('.field[data-key="meta.subject"]').classList.contains('has-err'));
    await h.tab('ellenorzes');
    h.assert.ok(/hiba javítandó/.test(await h.pane('ellenorzes').innerText()));
    await h.tab('generalas');
    h.assert.ok(await h.pane('generalas').getByRole('button', { name: 'Generálás' }).isDisabled(), 'hibával is generálható');
    await h.tab('tartalom');
    await subj.fill(orig);
    await page.waitForFunction(() => !document.querySelector('.field[data-key="meta.subject"]').classList.contains('has-err'));
    await h.noErrorToasts();
  });

  await runner.step('Tartalom mentése fájlba és visszatöltése (menü)', async () => {
    const file = path.join(work, 'tartalom-ui.json');
    h.answer(file);
    await page.click('#menuBtn');
    await page.locator('#menu').getByText('Tartalom mentése fájlba…').click();
    await h.waitToast(/A tartalom elmentve/, 'ok');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    h.assert.ok(JSON.stringify(saved).includes('UI-teszt címsor'), 'a mentett fájlban nincs benne a címsor');
    await field('cover.headline').fill('átírt cím');
    await page.waitForTimeout(500);
    h.answer(file);
    await page.click('#menuBtn');
    await page.locator('#menu').getByText('Tartalom betöltése fájlból…').click();
    const c = h.modal();
    if (await c.isVisible().catch(() => false)) await c.getByRole('button').last().click();
    await page.waitForFunction(() => document.querySelector('#f-cover\\.headline').value === 'UI-teszt címsor', null, { timeout: 10000 });
    await h.toasts();
    await h.noErrorToasts();
  });

  await runner.step('Mégse a fájlválasztóban: nem történik semmi, hibaüzenet sincs', async () => {
    h.answer();
    await page.click('#menuBtn');
    await page.locator('#menu').getByText('Tartalom betöltése fájlból…').click();
    await page.waitForTimeout(700);
    const c = h.modal();
    if (await c.isVisible().catch(() => false)) await c.getByRole('button', { name: 'Mégse' }).click().catch(() => {});
    h.assert.strictEqual(await field('cover.headline').inputValue(), 'UI-teszt címsor');
    await h.noErrorToasts();
  });

  await runner.step('Közös tartalom visszaállítása a mintára (megerősítéssel)', async () => {
    await page.click('#menuBtn');
    await page.locator('#menu').getByText('Közös tartalom visszaállítása a mintára…').click();
    await h.modal().getByRole('button').last().click();
    await page.waitForFunction(() => document.querySelector('#f-cover\\.headline').value !== 'UI-teszt címsor', null, { timeout: 10000 });
    await field('assets.base').waitFor({ state: 'attached' });
    // a képtár webcíme a teszthez újra a hamis képtárra
    await openGroup('alap');
    await field('assets.base').fill(ctx.fakes.base + '/kepek');
    await field('assets.base').press('Tab');
    await page.waitForTimeout(500);
    await h.toasts();
    await h.noErrorToasts();
  }, { allow: /betöltési hiba 404: .*\/assets\/[a-z]+\.png/ }); // üres képtár-webcímnél a képviselőfotó helyben nincs meg
};
