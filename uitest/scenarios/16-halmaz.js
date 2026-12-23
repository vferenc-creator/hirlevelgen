// Partnerhalmaz: megyetérkép, bizományos és belső szűrő, dátum, megszólítás, mentett halmaz törlése,
// nemzetközi célcsoport földgömbbel; a cikktörzs országának és pénznemének váltása.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');
const { TESTDATA } = require('../lib');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const ps = () => page.locator('.modal.pset');
  const list = JSON.parse(fs.readFileSync(path.join(TESTDATA, 'webgalamb-lista-anon.json'), 'utf8'));
  const count = async () => Number(await ps().locator('.ps-count b').first().innerText());
  const waitCount = async fn => {
    let n;
    for (let i = 0; i < 80; i++) { n = await count(); if (fn(n)) return n; await page.waitForTimeout(100); }
    throw new Error('a halmaz mérete nem az elvárt: ' + n);
  };
  const reset = async all => { await ps().getByRole('button', { name: 'Minden feltétel törlése' }).click(); await waitCount(n => n === all); };
  const tri = (title, opt) => ps().locator('.ps-left .ps-tri').filter({ hasText: title }).getByRole('button', { name: opt, exact: true }).click();
  let all = 0;

  await runner.step('Megyetérkép: kattintásra szűr a megyére, újra kattintva kiveszi; elrejthető', async () => {
    await h.tab('adatok');
    await h.pane('adatok').getByRole('button', { name: 'Partnerhalmaz összeállítása…' }).click();
    await ps().locator('.ps-count b').waitFor();
    all = await count();
    h.assert.ok(all > 500);
    const heves = () => ps().locator('.cm-svg path').filter({ hasText: /^Heves/ });
    await heves().click();
    const n = await waitCount(n => n < all);
    h.assert.ok(n > 0 && n <= list.filter(p => p.Megye === 'Heves').length, 'Heves: ' + n);
    h.assert.ok(/Szűrés: Heves/i.test(await ps().locator('.cm-cap').innerText()));
    h.assert.ok(await ps().locator('.ps-val.on', { hasText: 'Heves' }).count() === 1, 'a megyelista nem követi a térképet');
    await heves().click();
    await waitCount(n => n === all);
    await ps().getByRole('button', { name: 'Térkép elrejtése' }).click();
    h.assert.strictEqual(await ps().locator('.cm-svg').count(), 0);
    await ps().getByRole('button', { name: 'Térkép', exact: true }).click();
    await ps().locator('.cm-svg').waitFor();
    await h.noErrorToasts();
  });

  await runner.step('Bizományos és belső címek: „Csak ők” és „Nélkülük” kiegészítik egymást', async () => {
    for (const t of ['Bizományosok', 'Belső másolati címek']) {
      await tri(t, 'Csak ők');
      const only = await waitCount(n => n < 50);
      h.assert.ok(only > 0, t);
      await tri(t, 'Nélkülük');
      h.assert.strictEqual(await waitCount(n => n > 50 && n < all), all - only, t);
      await tri(t, 'Mind');
      await waitCount(n => n === all);
    }
    await h.noErrorToasts();
  });

  await runner.step('Feliratkozás dátuma: a két határ közti partnerek, a kezdő- és zárónap is számít', async () => {
    await ps().getByLabel('Feliratkozás dátumától').fill('2024-06-24');
    const from = await waitCount(n => n < all);
    h.assert.ok(from <= list.filter(p => p.Feliratkozas_datum >= '2024-06-24').length && from > 0, 'kezdődátum: ' + from);
    await ps().getByLabel('Feliratkozás dátumáig').fill('2024-06-24');
    const day = list.filter(p => p.Feliratkozas_datum.startsWith('2024-06-24')).length;
    const n = await waitCount(n => n < from);
    h.assert.ok(day > 0 && n > 0 && n <= day, `egy nap: ${n}, az exportban ${day}`);
    await reset(all);
    h.assert.strictEqual(await ps().getByLabel('Feliratkozás dátumától').inputValue(), '');
    await h.noErrorToasts();
  });

  await runner.step('Mentett halmaz: mentés, Esc csak a névablakot zárja, törlés megerősítéssel', async () => {
    const save = ps().getByRole('button', { name: 'A jelenlegi feltételek mentése névvel' });
    await tri('Bizományosok', 'Csak ők');
    const n = await waitCount(n => n < 50);
    await save.click();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelectorAll('.modal-bg').length === 1, null, { timeout: 3000 });
    h.assert.strictEqual(await count(), n, 'az összeállított feltételek elvesztek');
    await save.click();
    await h.modal().locator('input').fill('Bizományosok');
    await h.modal().getByRole('button', { name: 'Mentés' }).click();
    await h.waitToast(/A halmaz elmentve/, 'ok');
    await ps().getByRole('button', { name: 'A mentett halmaz törlése' }).click();
    await h.modal().getByRole('button', { name: 'Mégse' }).click();
    h.assert.ok(/Bizományosok/.test(await ps().locator('.ps-presets select').innerText()));
    await ps().getByRole('button', { name: 'A mentett halmaz törlése' }).click();
    await h.modal().getByRole('button', { name: 'Törlés' }).click();
    await ps().getByRole('button', { name: 'A mentett halmaz törlése' }).waitFor({ state: 'detached' });
    h.assert.ok(/nincs mentett halmaz/.test(await ps().locator('.ps-presets select').innerText()));
    await reset(all);
    await h.noErrorToasts();
  });

  await runner.step('Megszólítás: „Mindenkinek tartalék”, majd vissza a névre – a levél követi', async () => {
    const load = async opt => {
      const d = ps().locator('details.ps-opts');
      if (await d.getAttribute('open') === null) await d.locator('summary').click();
      await ps().getByRole('button', { name: opt }).click();
      await ps().getByRole('button', { name: /Betöltés a hírlevélhez/ }).click();
      await h.noModal();
      await h.waitToast(/Betöltve/);
    };
    const fallback = await page.evaluate(() => S.state.content['note.greetingFallback']);
    const letter = page.frameLocator('#pvFrame').locator('body');
    await load('Mindenkinek tartalék');
    await letter.getByText(fallback, { exact: false }).first().waitFor();
    await h.pane('adatok').getByRole('button', { name: 'Halmaz módosítása…' }).click();
    await load('A partner nevével');
    const name = await page.evaluate(() => S.excel.partners[0].name);
    await letter.getByText(name, { exact: false }).first().waitFor();
    await h.noErrorToasts();
  });

  await runner.step('Nemzetközi célcsoport: földgömb, kattintás egy országra, a betöltött kártya felirata', async () => {
    // mozgáscsökkentéssel a gömb nem forog el az egér alól: ugyanott mindig ugyanaz az ország van
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // a HU halmaz válasza csak a célcsoport váltása után érkezik meg (lassú gép): nem jelenhet meg a COM alatt
    let release, held = false;
    const gate = new Promise(r => { release = r; });
    const hold = async route => {
      if (held) return route.continue();
      held = true;
      const response = await route.fetch();
      await gate;
      await route.fulfill({ response });
    };
    await page.route('**/api/b2b/query', hold);
    await h.pane('adatok').getByRole('button', { name: 'Halmaz módosítása…' }).click();
    await ps().locator('select.ps-group').selectOption('B2B_COM');
    const late = page.waitForResponse(r => r.url().endsWith('/api/b2b/query') && r.request().postData().includes('B2B_HU'));
    release();
    await late;
    await ps().getByRole('button', { name: 'Partnertörzs letöltése' }).click();
    await page.unroute('**/api/b2b/query', hold);
    const globe = ps().locator('canvas.cm-globe');
    await globe.waitFor();
    const n = await waitCount(n => n > 30 && n <= 40);
    // a gömb Németország hosszúsági köre felé fordulva indul: a középvonalon felfelé haladva megtaláljuk
    const box = await globe.boundingBox();
    let hit = false;
    for (let dy = 0; dy <= 60 && !hit; dy += 4) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - dy);
      hit = await globe.evaluate(c => c.style.cursor === 'pointer');
    }
    h.assert.ok(hit, 'nem található kattintható ország a földgömbön');
    await page.mouse.down();
    await page.mouse.up();
    const one = await waitCount(c => c < n);
    h.assert.ok(one > 0 && /Szűrés: Germany/i.test(await ps().locator('.cm-cap').innerText()));
    await ps().getByRole('button', { name: /Betöltés a hírlevélhez/ }).click();
    await h.noModal();
    await h.waitToast(/Betöltve/);
    // a kis földgömb a kártyán: szűrés nélkül „országonként” a felirata
    await h.pane('adatok').getByRole('button', { name: 'Halmaz módosítása…' }).click();
    await reset(n);
    await ps().getByRole('button', { name: /Betöltés a hírlevélhez/ }).click();
    await h.noModal();
    await h.pane('adatok').locator('.b2b-mini .cm-cap').waitFor();
    const cap = await h.pane('adatok').locator('.b2b-mini .cm-cap').innerText();
    h.assert.ok(/országonként/.test(cap), 'felirat: ' + cap);
    await page.emulateMedia({ reducedMotion: null });
    await h.toasts();
  });

  await runner.step('Cikktörzs országa: automatikusan a célcsoporté, kézzel váltható, saját pénznem-jellel', async () => {
    fakes.state.foreignFeed.add('en').add('cz');
    await page.evaluate(b => { for (const c of S.feedCountries) setFeedUrl(c.code, `${b}/feed/termekadatok_${c.code}.xml`); return syncNow(); }, fakes.base);
    await h.tab('termekek');
    await h.pane('termekek').getByRole('button', { name: 'Új termék' }).click();
    const m = page.locator('.modal.picker');
    await m.locator('.pk-ok').filter({ hasText: 'Nemzetközi (EN)' }).waitFor({ timeout: 15000 });
    const q = m.locator('input.pk-q');
    await q.fill('reel 1');
    await m.locator('.pk-row').first().waitFor();
    h.assert.ok(/21,90 €|€21\.90/.test((await m.locator('.pk-row').first().innerText()).replace(/\u00a0/g, ' ')), await m.locator('.pk-row').first().innerText());
    await m.locator('.pk-country select').selectOption('cz');
    await m.locator('.pk-ok').filter({ hasText: 'Cseh (CZ)' }).waitFor({ timeout: 15000 });
    await m.locator('.pk-row').filter({ hasText: 'CZ REEL 1' }).waitFor();
    h.assert.ok(/21,90 Kč/.test((await m.locator('.pk-row').first().innerText()).replace(/\u00a0/g, ' ')), await m.locator('.pk-row').first().innerText());
    const cur = m.locator('input.pk-cur');
    await cur.fill('CZK');
    await cur.press('Tab');
    await page.waitForFunction(() => /21,90.CZK/.test((document.querySelector('.pk-row') || {}).innerText || ''));
    const before = await page.evaluate(() => S.state.products.length);
    await m.locator('.pk-row').first().getByRole('button', { name: 'Hozzáadás' }).click();
    await page.waitForFunction(n => S.state.products.length === n + 1, before);
    const p = await page.evaluate(() => S.state.products[S.state.products.length - 1]);
    h.assert.ok(/^21,90.CZK$/.test(p.price) && p.url === 'https://example.com/cz/7001/', JSON.stringify([p.price, p.url]));
    await m.locator('.pk-country select').selectOption('');
    await m.locator('.pk-ok').filter({ hasText: 'Nemzetközi (EN)' }).waitFor();
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noModal();
    await h.noErrorToasts();
  });
};
