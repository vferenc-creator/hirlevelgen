// Környezet: kis (1024×768) és keskeny ablak, billentyűzet (Esc, Tab, Enter), dupla kattintás a gombokon,
// a mezők neve (címke) a segédeszközöknek.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes, work, outDir } = ctx;
  const h = H(ctx);
  const steps = ['adatok', 'tartalom', 'termekek', 'ellenorzes', 'generalas', 'kuldes'];
  // UITESZT_KEPEK=1: minden nézetről kép készül szemrevételezéshez (kimenet\kepek)
  const shot = async name => {
    if (!process.env.UITESZT_KEPEK) return;
    fs.mkdirSync(path.join(outDir, 'kepek'), { recursive: true });
    await page.screenshot({ path: path.join(outDir, 'kepek', name.replace(/ /g, '-') + '.png') });
  };
  const modals = () => page.locator('.modal-bg').count();
  const waitModals = n => page.waitForFunction(n => document.querySelectorAll('.modal-bg').length === n, n, { timeout: 8000 });

  // A látható gombok és mezők elérhetők-e: odagörgetve az ablakon belül vannak, és nem takarja őket semmi.
  const unreachable = sel => page.evaluate(sel => {
    const bad = [];
    for (const e of document.querySelectorAll(sel)) {
      if (!e.checkVisibility({ visibilityProperty: true }) || e.type === 'file') continue;
      e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const name = (e.getAttribute('title') || e.innerText || e.placeholder || e.id || e.className || e.tagName).trim().split('\n')[0].slice(0, 50);
      if (r.left < -1 || r.right > innerWidth + 1 || y < 0 || y > innerHeight) { bad.push(`${name}: kilóg (${Math.round(r.left)}–${Math.round(r.right)}, ${Math.round(r.top)}–${Math.round(r.bottom)})`); continue; }
      const top = document.elementFromPoint(x, y);
      if (top && top !== e && !e.contains(top) && !(e.labels && [...e.labels].some(l => l.contains(top)))) bad.push(`${name}: takarja ${top.className || top.tagName}`);
    }
    return [...new Set(bad)];
  }, sel);
  const CONTROLS = ['button', 'input', 'select', 'textarea', '.tpl-card'];
  const within = root => CONTROLS.map(c => `${root} ${c}`).join(', ');

  const checkPanes = async label => {
    for (const s of steps) {
      await h.tab(s);
      await page.waitForTimeout(250);
      const bad = await unreachable(within('.pane.active'));
      await shot(`${label}-${s}`);
      h.assert.deepStrictEqual(bad, [], `${label} / ${s}`);
    }
    // a fejléc nem görgethető: görgetés nélkül kell teljes szélességében látszania
    const head = await page.evaluate(() => {
      const was = S.campaign;
      S.campaign = { name: 'Nagyon hosszú nevű kampány a fejlécben, 2026. decemberi ajánlat' };
      renderCampaignBtn();
      setTimeout(() => { S.campaign = was; renderCampaignBtn(); });
      document.querySelectorAll('html, body, .topbar').forEach(e => { e.scrollLeft = 0; });
      return [...document.querySelectorAll('.topbar button')].map(b => [b, b.getBoundingClientRect()])
        .filter(([, r]) => r.left < 0 || r.right > innerWidth).map(([b, r]) => `${b.title || b.innerText}: ${Math.round(r.left)}–${Math.round(r.right)}`);
    });
    h.assert.deepStrictEqual(head, [], label + ' / fejléc');
    h.assert.deepStrictEqual(await unreachable('.topbar button'), [], label + ' / fejléc');
  };
  const checkDialogs = async label => {
    const open = {
      Beállítások: () => page.click('#settingsBtn'),
      Kampányok: () => page.click('#campaignBtn'),
      Partnerhalmaz: async () => { await h.tab('adatok'); await h.pane('adatok').getByRole('button', { name: 'Halmaz módosítása…' }).click(); await page.locator('.ps-count b').waitFor(); },
      'Képviselő-fotók': async () => { await h.tab('adatok'); await h.pane('adatok').getByRole('button', { name: 'Képviselő-fotók…' }).click(); },
      'Új termék': async () => { await h.tab('termekek'); await h.pane('termekek').getByRole('button', { name: 'Új termék' }).click(); await page.locator('.pk-ok').waitFor(); },
      Képtár: async () => { await h.tab('termekek'); await page.locator('.pcard').first().getByRole('button', { name: 'Képtár…' }).click(); await page.locator('.ap-tile').first().waitFor(); },
      Postmark: async () => { await h.tab('kuldes'); await h.send.pane().getByRole('button', { name: 'Postmark beállítások…' }).click(); },
      FTP: async () => { await h.tab('kuldes'); await h.send.pane().getByRole('button', { name: 'FTP beállítása…' }).click(); },
    };
    for (const [name, fn] of Object.entries(open)) {
      await fn();
      await waitModals(1);
      await page.waitForTimeout(250);
      await shot(`${label}-ablak-${name}`);
      const bad = await unreachable(within('.modal-bg .mh') + ', ' + within('.modal-bg .mf') + ', ' + within('.modal-bg .modal'));
      h.assert.deepStrictEqual(bad, [], `${label} / ${name}`);
      await page.keyboard.press('Escape');
      await h.noModal();
    }
  };

  await runner.step('1024×768 és a legkisebb ablak (960×600): minden lépés gombjai és mezői elérhetők, nem lógnak ki', async () => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await checkPanes('1024');
    await page.setViewportSize({ width: 960, height: 600 });
    await checkPanes('960');
    await h.noErrorToasts();
  });
  await runner.step('1024×768 és 960×600: az ablakok gombjai és mezői is elérhetők', async () => {
    await checkDialogs('960');
    await page.setViewportSize({ width: 1024, height: 768 });
    await checkDialogs('1024');
    await h.noErrorToasts();
  });
  await runner.step('Kis ablak: az Előnézet gomb megnyitja és bezárja az előnézetet', async () => {
    const inView = () => page.evaluate(() => { const r = document.querySelector('#preview').getBoundingClientRect(); return r.left < innerWidth - 50 && r.right <= innerWidth + 1; });
    h.assert.ok(!(await inView()), 'az előnézet eleve takarja a szerkesztőt');
    await page.locator('#pvToggle').click();
    await page.waitForTimeout(400);
    h.assert.ok(await inView(), 'az előnézet nem jelent meg');
    h.assert.ok((await page.frameLocator('#pvFrame').locator('body').innerText()).length > 200);
    h.assert.deepStrictEqual(await unreachable('#preview .pv-top button, #preview .pv-bar button, #preview .pv-bar select'), []);
    await shot('1024-elonezet');
    await page.locator('#pvToggle').click();
    await page.waitForTimeout(400);
    h.assert.ok(!(await inView()), 'az előnézet nem zárult be');
    await h.noErrorToasts();
  });
  await runner.step('Keskeny ablak (640×720): a lépések és az ablakok használhatók', async () => {
    await page.setViewportSize({ width: 640, height: 720 });
    await checkPanes('640');
    await checkDialogs('640');
    await page.setViewportSize({ width: 1600, height: 1000 });
    await h.noErrorToasts();
  });

  await runner.step('Esc: egymásra nyitott ablakoknál mindig csak a legfelső záródik', async () => {
    await page.click('#settingsBtn');
    await waitModals(1);
    await page.locator('.modal.settings').getByRole('button', { name: 'FTP beállítások és feltöltés…' }).click();
    await waitModals(2);
    await page.keyboard.press('Escape');
    await waitModals(1);
    await h.stays(async () => await modals() === 1, 400);
    await page.locator('.modal.settings').getByRole('button', { name: 'Visszaállítás…' }).click();
    await waitModals(2);
    await page.keyboard.press('Escape');
    await waitModals(1);
    await page.keyboard.press('Escape');
    await waitModals(0);
    // három szint: partnerhalmaz › képviselő-fotók › képtár
    await h.tab('adatok');
    await h.pane('adatok').getByRole('button', { name: 'Halmaz módosítása…' }).click();
    await page.locator('details.ps-opts summary').click();
    await page.locator('details.ps-opts').getByRole('button', { name: 'Képviselő-fotók…' }).click();
    await waitModals(2);
    await page.locator('.rep-row').first().getByRole('button', { name: 'Képtár…' }).click();
    await waitModals(3);
    for (const n of [2, 1, 0]) { await page.keyboard.press('Escape'); await waitModals(n); await h.stays(async () => await modals() === n, 300); }
    await h.noErrorToasts();
  });
  await runner.step('Esc: a Források, az Időzítés és az éles küldés ablaka is bezárható, és nem történik semmi', async () => {
    await page.click('#menuBtn');
    await page.locator('#menu').getByText('Partnertörzs-források (linkek)…').click();
    await waitModals(1);
    await page.keyboard.press('Escape');
    await waitModals(0);
    await h.tab('kuldes');
    await h.send.campaign('esc-proba');
    await h.send.mode(/^Éles/);
    await h.send.check();
    await page.locator('#pmActions').getByRole('button', { name: 'Időzítés…' }).click();
    await waitModals(1);
    await page.keyboard.press('Escape');
    await waitModals(0);
    await h.send.button().click();
    await waitModals(1);
    await page.locator('.modal .mh').click(); // a fókusz nem a mezőben van
    await page.keyboard.press('Escape');
    await waitModals(0);
    await page.waitForTimeout(500);
    h.assert.strictEqual(fakes.state.batches.length, 0);
    h.assert.ok(!fs.existsSync(path.join(ctx.app.cfg, 'idozites.json')));
    await h.noErrorToasts();
  });
  await runner.step('Időzítés: a felajánlott időpont az óra utolsó perceiben is elfogadható (legalább 3 perccel későbbi)', async () => {
    for (const min of [0, 30, 54, 56, 58, 59]) {
      await page.evaluate(min => {
        const t = new Date();
        t.setMinutes(min, 30, 0);
        window.__now = Date.now;
        Date.now = () => t.getTime();
      }, min);
      await page.locator('#pmActions').getByRole('button', { name: 'Időzítés…' }).click();
      const inp = page.locator('.modal input[type="datetime-local"]');
      const ahead = await inp.evaluate(i => (new Date(i.value) - Date.now()) / 6e4);
      const valid = await inp.evaluate(i => i.checkValidity());
      await page.evaluate(() => { Date.now = window.__now; });
      h.assert.ok(valid && ahead >= 3 && ahead <= 65, `${min}. percben: ${ahead} perc múlva`);
      await page.keyboard.press('Escape');
      await waitModals(0);
    }
    await h.noErrorToasts();
  });
  await runner.step('Tab az ablakon belül marad; Enter a kiemelt gombot nyomja meg, a mögötte lévőt nem', async () => {
    await page.click('#settingsBtn');
    await waitModals(1);
    await page.keyboard.press('Enter'); // a fogaskerékről a fókusz az ablakba került
    await h.stays(async () => await modals() === 1, 500);
    await page.keyboard.press('Escape');
    await page.click('#campaignBtn');
    await waitModals(1);
    const inside = () => page.evaluate(() => document.querySelector('.modal-bg').contains(document.activeElement) && document.activeElement !== document.body);
    for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); h.assert.ok(await inside(), `a fókusz kilépett az ablakból (${i + 1}. Tab)`); }
    for (let i = 0; i < 8; i++) { await page.keyboard.press('Shift+Tab'); h.assert.ok(await inside(), 'a fókusz visszafelé kilépett az ablakból'); }
    await page.locator('.modal.camp').getByRole('button', { name: 'Mentés új kampányként…' }).focus();
    await page.keyboard.press('Enter');
    await waitModals(2);
    await page.keyboard.type('Billentyűzettel');
    await page.keyboard.press('Enter');
    await waitModals(1);
    await page.locator('.camp-list tr').filter({ hasText: 'Billentyűzettel' }).getByRole('button', { name: 'Törlés' }).focus();
    await page.keyboard.press('Enter');
    await waitModals(2);
    await page.keyboard.press('Enter'); // a „Törlés” gombon van a fókusz
    await page.locator('.camp-list').waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
    await waitModals(0);
    await h.toasts();
  });

  await runner.step('Dupla kattintás: egy ablak nyílik (és nyitva marad), egy termék kerül be, egy törlődik', async () => {
    for (const id of ['#settingsBtn', '#campaignBtn']) {
      await page.dblclick(id);
      await waitModals(1);
      await h.stays(async () => await modals() === 1, 600);
      await page.keyboard.press('Escape');
      await waitModals(0);
    }
    await h.tab('termekek');
    const n = await page.evaluate(() => S.state.products.length);
    await h.pane('termekek').getByRole('button', { name: 'Új termék' }).dblclick();
    await waitModals(1);
    await h.stays(async () => await modals() === 1, 400);
    const m = page.locator('.modal.picker');
    await m.locator('input.pk-q').fill('crab red');
    await m.locator('.pk-row').first().waitFor();
    await m.locator('.pk-row').first().getByRole('button', { name: 'Hozzáadás' }).dblclick();
    await page.waitForTimeout(600);
    h.assert.strictEqual(await page.evaluate(() => S.state.products.length), n + 1, 'a „Hozzáadás” dupla kattintásra többször vette fel');
    await m.locator('.pk-row .pk-name').nth(1).dblclick(); // a sorra duplán kattintva is egyszer
    await page.waitForTimeout(600);
    h.assert.strictEqual(await page.evaluate(() => S.state.products.length), n + 2);
    await page.keyboard.press('Escape');
    await waitModals(0);
    await page.locator('.pcard').first().getByRole('button', { name: 'Termék törlése' }).dblclick();
    await page.waitForTimeout(500);
    h.assert.strictEqual(await page.evaluate(() => S.state.products.length), n + 1, 'a dupla kattintás két terméket törölt');
    await h.toasts();
  });
  await runner.step('Dupla kattintás: a Generálás, az Ellenőrzés és a küldés egyszer indul', async () => {
    const out = path.join(work, 'kimenet');
    const folders = () => fs.readdirSync(out).filter(f => fs.existsSync(path.join(out, f, 'html')));
    await h.tab('adatok');
    await h.pane('adatok').locator('#selAll').uncheck();
    for (let i = 0; i < 3; i++) await h.pane('adatok').locator('#ptBody tr.row').nth(i).locator('td.c-chk input').check();
    await h.tab('generalas');
    const requests = [];
    const onReq = r => { if (/\/api\/(generate|postmark\/(check|send))$/.test(r.url())) requests.push(r.url().split('/api/')[1]); };
    page.on('request', onReq);
    await h.pane('generalas').getByRole('button', { name: 'Generálás' }).dblclick();
    await page.waitForFunction(() => !S.genBusy && S.lastResult, null, { timeout: 30000 });
    await page.waitForTimeout(300);
    h.assert.strictEqual(folders().length, 1);
    await h.tab('kuldes');
    await h.send.campaign('dupla');
    await h.send.mode(/^Belső teszt/);
    await h.send.checkButton().dblclick();
    await page.waitForFunction(() => S.pmCheck && S.pmCheck.sig === pmSig() && !S.pmBusy);
    await h.send.button().dblclick();
    await h.send.done();
    await page.waitForTimeout(500);
    page.off('request', onReq);
    h.assert.deepStrictEqual(requests, ['generate', 'postmark/check', 'postmark/send']);
    h.assert.strictEqual(fakes.state.sent.length, 3);
    await h.noErrorToasts();
  });
  await runner.step('Szövegkijelölés közben az ablak mellé csúszó egér nem zárja be az ablakot', async () => {
    await page.click('#campaignBtn');
    await page.locator('.modal.camp').getByRole('button', { name: 'Mentés új kampányként…' }).click();
    const b = await h.modal().locator('input').boundingBox();
    await page.mouse.move(b.x + b.width - 20, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x - 200, b.y + b.height / 2, { steps: 5 });
    await page.mouse.up();
    await h.stays(async () => await modals() === 2, 400);
    await page.mouse.click(20, 500); // valódi kattintás az ablak mellé: bezárja
    await waitModals(1);
    await page.keyboard.press('Escape');
    await waitModals(0);
    await h.noErrorToasts();
  });
  await runner.step('Címkék: a termékkártya mezői, a „kivéve” és a dátummezők névvel is elérhetők', async () => {
    await h.tab('termekek');
    const card = page.locator('.pcard').nth(1);
    for (const l of ['Cikkszám', 'Ár', 'Cikknév', 'Rövid leírás', 'Akció (opcionális)', 'Gombfelirat', 'Cikk kép link', 'Gomb link']) {
      h.assert.strictEqual(await card.getByLabel(l).count(), 1, l);
    }
    await card.locator('label', { hasText: 'Cikknév' }).click();
    h.assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.k), 'name', 'a címkére kattintva nem a mező kap fókuszt');
    await h.tab('adatok');
    await h.pane('adatok').getByRole('button', { name: 'Halmaz módosítása…' }).click();
    const ps = page.locator('.modal.pset');
    for (const l of ['Területi képviselő: a kijelöltek kivételével', 'Feliratkozás dátumától', 'Feliratkozás dátumáig']) await ps.getByLabel(l).waitFor();
    await page.keyboard.press('Escape');
    await waitModals(0);
    await h.noErrorToasts();
  });
};
