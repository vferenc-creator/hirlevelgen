// Időzített küldés: valóban elindul, a rögzített tartalommal; újraindítás után az elmaradt időzítés azonnal
// látszik. Újraindítás: a munka megmarad. Forrás törlése, teljes visszaállítás alapállapotba.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const st = fakes.state;
  const file = path.join(ctx.app.cfg, 'idozites.json');
  const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  // Az ütemező minden körben a fájlból olvas: az időpont átírásával nem kell perceket várni. A program ugyanazt
  // az utat járja be, mint amikor az idő magától letelik.
  const moveTo = at => {
    const s = saved();
    s.at = at.toISOString();
    fs.writeFileSync(file + '.uj', JSON.stringify(s));
    fs.renameSync(file + '.uj', file);
  };
  const card = () => page.locator('#pmSched .card');
  const schedule = async campaign => {
    await h.tab('kuldes');
    await h.send.campaign(campaign);
    await h.send.mode(/^Belső teszt/);
    const r = await h.send.check();
    await page.locator('#pmActions').getByRole('button', { name: 'Időzítés…' }).click();
    await h.modal().getByRole('button', { name: 'Beütemezés' }).click();
    await h.waitToast(/Beütemezve/, 'ok');
    await card().filter({ hasText: 'Időzített küldés:' }).waitFor();
    return r;
  };

  await runner.step('Időzített küldés: a megadott időben magától elindul, a beütemezéskor rögzített tartalommal', async () => {
    const r = await schedule('idozitett');
    h.assert.strictEqual(r.n, 3);
    const subject = await page.evaluate(() => S.state.content['meta.subject']);
    await page.evaluate(() => { S.state.content['meta.subject'] = 'Már a következő kampány tárgya'; return syncNow(); });
    h.assert.strictEqual(st.sent.length, 0);
    moveTo(new Date(Date.now() - 2000));
    // az ütemező és a lap is 15 másodpercenként néz rá
    await card().filter({ hasText: 'Az időzített küldés lefutott' }).waitFor({ timeout: 50000 });
    h.assert.ok(/3 sikeres, 0 hibás/.test(await card().innerText()), await card().innerText());
    h.assert.strictEqual(st.sent.length, 3);
    for (const m of st.sent) {
      h.assert.ok(m.To === 'teszt@energofish.hu' && m.Subject.startsWith('[TESZT] ') && !/következő kampány/.test(m.Subject), m.To + ' · ' + m.Subject);
    }
    h.assert.ok(!/következő kampány/.test(subject));
    await card().getByRole('button', { name: 'Rendben' }).click();
    await card().waitFor({ state: 'detached' });
    h.assert.ok(!fs.existsSync(file));
    await h.noErrorToasts();
  });

  await runner.step('Elmaradt időzítés: a program nem futott – újraindításkor azonnal jelzi, és nem küld', async () => {
    await schedule('elmaradt');
    await ctx.restart(() => moveTo(new Date(Date.now() - 3600e3)));
    await h.waitToast(/nem futott \(vagy a gép aludt\)/, 'err', 5000);
    await h.tab('kuldes');
    await card().filter({ hasText: 'Az időzített küldés elmaradt' }).waitFor();
    h.assert.strictEqual(saved().status, 'missed'); // az ütemező csak a várakozó („waiting”) időzítést indítja el
    h.assert.strictEqual(st.sent.length, 3, 'az elmaradt küldés mégis elindult');
    await card().getByRole('button', { name: 'Rendben' }).click();
    await card().waitFor({ state: 'detached' });
    await h.noErrorToasts();
  });

  await runner.step('Várakozó időzítés újraindítás után is megvan', async () => {
    await schedule('varakozo');
    const at = saved().at;
    await ctx.restart();
    await h.waitToast(/Időzített küldés: .* a programnak akkor futnia kell/, 'info', 5000);
    await h.tab('kuldes');
    await card().filter({ hasText: 'varakozo' }).waitFor();
    h.assert.strictEqual(saved().at, at);
    await card().getByRole('button', { name: 'Időzítés törlése' }).click();
    await h.modal().getByRole('button', { name: 'Törlés' }).click();
    await card().waitFor({ state: 'detached' });
    await h.noErrorToasts();
  });

  await runner.step('Újraindítás: a tartalom, a termékek, a sablon, a partnerhalmaz és a beállítások megmaradnak', async () => {
    await h.tab('tartalom');
    const group = page.locator('.group[data-group="borito"]');
    if (!(await group.getAttribute('class')).includes('open')) await group.locator('.group-head').click();
    await page.locator('#f-cover\\.headline').fill('Újraindítás után is');
    await h.tab('termekek');
    await page.locator('.pcard').nth(0).getByRole('button', { name: 'Lejjebb' }).click();
    await page.locator('.pcard').nth(2).getByRole('checkbox', { name: 'A levélben' }).uncheck();
    await page.locator('#tplSeg button').nth(2).click();
    await page.waitForTimeout(600); // a felület 350 ms után küldi a módosítást
    const snap = () => page.evaluate(() => JSON.stringify({ c: S.state.content, p: S.state.products.map(p => [p.code, p.on, p.price]), t: S.state.template, o: S.state.output,
      f: S.state.feed, n: S.excel.partners.length, s: S.excel.b2b.summary, pm: null }));
    const before = await snap();
    await ctx.restart();
    h.assert.strictEqual(await snap(), before);
    await h.tab('tartalom');
    h.assert.strictEqual(await page.locator('#f-cover\\.headline').inputValue(), 'Újraindítás után is');
    await page.frameLocator('#pvFrame').getByText('Újraindítás után is').first().waitFor();
    await h.tab('kuldes');
    await h.send.pane().getByText('aaaa…eeee').waitFor(); // a Postmark-token (maszkolva)
    h.assert.strictEqual(await h.send.pane().locator('input[placeholder^="partnerbrief-"]').inputValue(), 'idozitett', 'az utoljára használt kampánynév');
    await h.noErrorToasts();
  });

  await runner.step('Kivett partnerek: újraindítás és kampány megnyitása után is kivéve maradnak', async () => {
    const off = () => page.evaluate(() => S.excel.partners.map((p, i) => (S.sel.has(i) ? null : p.email)).filter(Boolean));
    const box = i => h.pane('adatok').locator(`#ptBody tr[data-i="${i}"] td.c-chk input`);
    await h.tab('adatok');
    h.assert.deepStrictEqual(await off(), []);
    await box(1).uncheck();
    await box(3).uncheck();
    const want = await off();
    h.assert.strictEqual(want.length, 2);
    await page.waitForTimeout(600); // a felület 350 ms után küldi a módosítást
    await ctx.restart();
    h.assert.deepStrictEqual(await off(), want);
    await h.tab('adatok');
    h.assert.strictEqual(await box(1).isChecked(), false);
    h.assert.strictEqual(await box(2).isChecked(), true);
    // a pipa után azonnal mentett kampány is a friss kijelölést viszi
    await box(5).uncheck();
    const saved = await off();
    await page.click('#campaignBtn');
    await page.locator('.modal.camp').getByRole('button', { name: 'Mentés új kampányként…' }).click();
    await h.modal().locator('input').fill('Kijelölés-próba');
    await h.modal().locator('input').press('Enter');
    await h.waitToast(/A kampány elmentve/, 'ok');
    // (a megnyitott kampánynál nincs Megnyitás gomb: a másolatát nyitjuk meg)
    await page.locator('.modal.camp').getByRole('button', { name: 'Duplikálás' }).click();
    await h.modal().locator('input').fill('Kijelölés-másolat');
    await h.modal().locator('input').press('Enter');
    await h.waitToast(/Elkészült a másolat/, 'ok');
    await page.locator('.modal.camp').getByRole('button', { name: 'Kész' }).click();
    for (const i of [1, 3, 5]) await box(i).check();
    h.assert.deepStrictEqual(await off(), []);
    await page.click('#campaignBtn');
    await page.locator('.modal.camp tr').filter({ hasText: 'Kijelölés-másolat' }).getByRole('button', { name: 'Megnyitás' }).click();
    await Promise.all([page.waitForEvent('load'), h.modal().getByRole('button', { name: 'Megnyitás' }).click()]);
    await page.waitForFunction(() => typeof S !== 'undefined' && S.fields && S.excel && document.querySelector('.pane.active'));
    h.assert.deepStrictEqual(await off(), saved);
    const dir = path.join(ctx.app.cfg, 'kampanyok');
    for (const f of fs.readdirSync(dir)) {
      const raw = fs.readFileSync(path.join(dir, f), 'utf8');
      for (const e of saved) h.assert.ok(!raw.includes(e), 'e-mail cím a kampányfájlban');
    }
    await h.noErrorToasts();
  });

  await runner.step('Forrás törlése: megerősítés után eltűnik, a letöltött partnertörzs megmarad', async () => {
    await page.click('#menuBtn');
    await page.locator('#menu').getByText('Partnertörzs-források (linkek)…').click();
    const m = page.locator('.modal.src');
    const row = m.locator('.src-row').filter({ hasText: 'B2B HU' });
    await row.getByRole('button', { name: 'A mentett forrás törlése' }).click();
    await h.modal().getByRole('button', { name: 'Mégse' }).click();
    h.assert.ok(/0123…cdef/.test(await row.innerText()));
    await row.getByRole('button', { name: 'A mentett forrás törlése' }).click();
    await h.modal().getByRole('button', { name: 'Törlés' }).click();
    await row.getByText('nincs megadva').waitFor();
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noModal();
    h.assert.ok(await page.evaluate(async () => (await api('/api/b2b/state')).groups.find(g => g.id === 'B2B_HU').mailable > 500));
    await h.tab('adatok');
    await h.pane('adatok').getByRole('button', { name: 'Frissítés most' }).click();
    await h.waitToast(/nincs megadva forrás/, 'err');
    h.assert.ok(await page.evaluate(() => S.excel.partners.length > 500));
    await h.noErrorToasts();
  });

  await runner.step('Visszaállítás alapállapotba: Mégse, majd teljes törlés; a régi beállításokról másolat készül', async () => {
    await page.evaluate(() => api('/api/b2b/presets', { action: 'save', name: 'Törlendő', group: 'B2B_HU', filter: {} }));
    const open = async () => {
      await page.click('#menuBtn');
      await page.locator('#menu').getByText('Visszaállítás alapállapotba…').click();
      return h.modal();
    };
    let m = await open();
    await m.getByRole('button', { name: 'Mégse' }).click();
    await h.noModal();
    h.assert.strictEqual(await page.evaluate(() => S.state.content['cover.headline']), 'Újraindítás után is');
    m = await open();
    await m.getByRole('checkbox', { name: /mentett partnerhalmazok/ }).check();
    await Promise.all([page.waitForEvent('load'), m.getByRole('button', { name: 'Visszaállítás' }).click()]);
    await page.waitForFunction(() => typeof S !== 'undefined' && S.fields && document.querySelector('.pane.active'));
    const r = await page.evaluate(async () => ({ same: S.state.content['cover.headline'] === S.defaults['cover.headline'], excel: !!S.excel, products: S.state.products.length,
      base: S.state.content['assets.base'], tpl: S.state.template, tab: S.tab, presets: ((await api('/api/b2b/state')).settings.presets || []).length }));
    h.assert.deepStrictEqual(r, { same: true, excel: false, products: 6, base: '', tpl: 'v1-sotet-lemez', tab: 'adatok', presets: 0 });
    const backup = fs.readdirSync(ctx.app.cfg).filter(f => f.startsWith('beallitasok-mentes-'));
    h.assert.strictEqual(backup.length, 1);
    h.assert.ok(fs.readFileSync(path.join(ctx.app.cfg, backup[0]), 'utf8').includes('Újraindítás után is'));
    await h.noErrorToasts();
  });
};
