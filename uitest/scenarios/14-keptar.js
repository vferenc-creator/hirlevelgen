// Képtár egy hamis FTP-szerverrel: kapcsolatpróba, feltöltés, kihagyás, felülírás, saját képek mappája, a
// „Képtár…” képválasztó, a Képviselő-fotók ablak (feltöltés, választás, alapértelmezett), automatikus feltöltés.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');
const { ROOT } = require('../lib');
const { startFtp, USER, PASS } = require('../ftp');

const DIR = '/public_html/kepek/';
const pngSize = b => [b.readUInt32BE(16), b.readUInt32BE(20)];

module.exports = async ctx => {
  const { page, runner, fakes, work } = ctx;
  const h = H(ctx);
  const ftp = await startFtp();
  fakes.state.files = ftp.state.files;
  const pub = fakes.base + '/tarhely';
  const ASSETS = path.join(ROOT, 'assets');
  const own = path.join(work, 'saját képek');
  const field = label => page.locator('.modal.pm-modal .field').filter({ has: page.locator('label', { hasText: new RegExp('^' + label) }) }).locator('input, select').first();
  const openFtp = async () => {
    await h.tab('kuldes');
    await h.send.pane().getByRole('button', { name: /^FTP beállít/ }).click();
    await page.locator('.modal.pm-modal').waitFor();
    return page.locator('.modal.pm-modal');
  };
  // Mentés és feltöltés; visszaadja az eredmény szövegét
  const upload = async m => {
    await m.getByRole('button', { name: 'Mentés és feltöltés' }).click();
    // a gomb a feltöltés végéig foglalt; az eredmény csak utána a friss
    await page.waitForFunction(() => !document.querySelector('.pm-modal .mf .btn:disabled') && document.querySelector('.ftp-out .note'), null, { timeout: 30000 });
    return m.locator('.ftp-out').innerText();
  };

  // a képviselőfotók eleinte nincsenek a képtárban: a program ezt a levélen és az ablakban is próbálja
  const missing = { allow: /^betöltési hiba 404: http:\/\/127\.0\.0\.1:\d+\/tarhely\/tk[a-z]\.png$/ };

  try {
    await runner.step('FTP: hibás jelszóra érthető hiba, a jóval „Kapcsolat rendben”', async () => {
      const m = await openFtp();
      await field('FTP szerver').fill('127.0.0.1');
      await field('Port').fill(String(ftp.port));
      await field('Felhasználó').fill(USER);
      await field('Jelszó').fill('rossz');
      await field('A képtár mappája a szerveren').fill(DIR);
      await field('A képtár webcíme').fill(pub);
      await m.getByRole('button', { name: 'Kapcsolat ellenőrzése' }).click();
      await m.locator('.ftp-out .note.err').filter({ hasText: 'hibás felhasználónév vagy jelszó' }).waitFor();
      await field('Jelszó').fill(PASS);
      await m.getByRole('button', { name: 'Kapcsolat ellenőrzése' }).click();
      await m.locator('.ftp-out .note.ok').waitFor();
      h.assert.ok(/Kapcsolat rendben.*titkosítás nélküli.*0 fájl/.test(await m.locator('.ftp-out').innerText()), await m.locator('.ftp-out').innerText());
      await h.noErrorToasts();
    }, missing);

    await runner.step('FTP: első feltöltés – minden kép felkerül (mappával együtt), a képtár webcíme beáll', async () => {
      const m = page.locator('.modal.pm-modal');
      await m.getByRole('checkbox', { name: /A képtár webcímének beállítása/ }).check();
      const t = await upload(m);
      const local = fs.readdirSync(ASSETS).filter(f => /\.(png|jpe?g|gif|webp|svg)$/i.test(f));
      h.assert.ok(local.length > 10);
      for (const f of local) {
        const up = ftp.state.files.get(DIR + f);
        h.assert.ok(up && up.equals(fs.readFileSync(path.join(ASSETS, f))), 'nem (vagy hibásan) került fel: ' + f);
      }
      h.assert.ok(t.includes(`${ftp.state.files.size} új kép feltöltve`) && /A képek elérhetők a megadott webcímen/.test(t), t);
      h.assert.strictEqual(await page.evaluate(() => S.state.content['assets.base']), pub);
      h.assert.ok(!(await m.innerText()).includes(PASS) && !fs.readFileSync(path.join(ctx.app.cfg, 'ftp.json'), 'utf8').includes(PASS), 'nyílt jelszó');
      await h.noErrorToasts();
    }, missing);

    await runner.step('FTP: második feltöltés – semmit nem tölt fel újra', async () => {
      const m = page.locator('.modal.pm-modal');
      const n = ftp.state.stored.length;
      const t = await upload(m);
      await page.waitForFunction(() => /0 új kép feltöltve/.test(document.querySelector('.ftp-out').innerText));
      h.assert.ok(new RegExp(`${n} már fent volt`).test(await m.locator('.ftp-out').innerText()), t);
      h.assert.strictEqual(ftp.state.stored.length, n);
      await h.noErrorToasts();
    }, missing);

    await runner.step('FTP: eltérő kép csak a „felülírás” kapcsolóval cserélődik; visszautasított fájl a Hibák között', async () => {
      const m = page.locator('.modal.pm-modal');
      const f = DIR + 'tel-marker.png', g = DIR + 'kiar-tape.png';
      ftp.state.files.set(f, Buffer.from('regi'));
      await upload(m);
      await page.waitForFunction(() => /1 eltérő méretű/.test(document.querySelector('.ftp-out').innerText));
      h.assert.strictEqual(ftp.state.files.get(f).toString(), 'regi', 'kapcsoló nélkül is felülírta');
      await m.getByRole('checkbox', { name: /A módosított képek felülírása/ }).check();
      ftp.state.files.delete(g);
      ftp.state.denyStor = /kiar-tape/;
      await upload(m);
      await page.waitForFunction(() => /1 felülírva/.test(document.querySelector('.ftp-out').innerText));
      h.assert.ok(/1 hiba/.test(await m.locator('.ftp-out').innerText()));
      h.assert.ok(/kiar-tape\.png/.test(await m.locator('.ftp-list.err').textContent()));
      h.assert.ok(ftp.state.files.get(f).equals(fs.readFileSync(path.join(ASSETS, 'tel-marker.png'))));
      ftp.state.denyStor = null;
      await upload(m);
      await page.waitForFunction(() => /1 új kép feltöltve/.test(document.querySelector('.ftp-out').innerText));
      await h.noErrorToasts();
    }, missing);

    await runner.step('FTP: a saját képek mappája (Tallózás…) is felkerül', async () => {
      const m = page.locator('.modal.pm-modal');
      fs.mkdirSync(own);
      fs.copyFileSync(path.join(ASSETS, 'energofish-mark.png'), path.join(own, 'sajat-kep.png'));
      h.answer(own);
      await m.getByRole('button', { name: 'Tallózás…' }).click();
      await page.waitForFunction(d => [...document.querySelectorAll('.pm-modal .path-row input')].some(i => i.value === d), own);
      await upload(m);
      await page.waitForFunction(() => /1 új kép feltöltve/.test(document.querySelector('.ftp-out').innerText));
      h.assert.ok(ftp.state.files.has(DIR + 'sajat-kep.png'));
      await m.getByRole('button', { name: 'Bezárás' }).last().click();
      await h.noModal();
      await h.noErrorToasts();
    }, missing);

    await runner.step('Képtár…: a termékkép kiválasztása (szűrők, keresés), a kártya és az előnézet is követi', async () => {
      ftp.state.files.set(DIR + 'csak-fent.png', fs.readFileSync(path.join(ASSETS, 'energofish-mark.png')));
      fs.copyFileSync(path.join(ASSETS, 'energofish-mark.png'), path.join(own, 'csak-helyben.png'));
      await h.tab('termekek');
      await page.locator('.pcard').first().getByRole('button', { name: 'Képtár…' }).click();
      const m = page.locator('.ap-modal');
      await m.locator('.ap-tile').first().waitFor();
      const names = () => m.locator('.ap-name').allInnerTexts();
      h.assert.ok((await names()).includes('csak-fent.png') && (await names()).includes('csak-helyben.png'));
      await m.getByRole('button', { name: 'Csak helyben', exact: true }).click();
      h.assert.deepStrictEqual(await names(), ['csak-helyben.png']);
      await m.getByRole('button', { name: 'Webes képtár', exact: true }).click();
      h.assert.ok(!(await names()).includes('csak-helyben.png'));
      await m.getByRole('searchbox').fill('CSAK');
      await page.waitForFunction(() => document.querySelectorAll('.ap-tile').length === 1);
      await m.locator('.ap-tile').click();
      await h.noModal();
      await page.waitForFunction(() => S.state.products[0].image === '{assets}/csak-fent.png');
      h.assert.strictEqual(await page.locator('.pcard .field[data-k="image"] input').first().inputValue(), '{assets}/csak-fent.png');
      await page.frameLocator('#pvFrame').locator('img[src$="/csak-fent.png"]').first().waitFor();
      await h.noErrorToasts();
    }, missing);

    await runner.step('Képtár…: a borítókép mezőjénél is működik, Esc-re nem változik semmi', async () => {
      await h.tab('tartalom');
      const group = page.locator('.group[data-group="borito"]');
      if (!(await group.getAttribute('class')).includes('open')) await group.locator('.group-head').click();
      const inp = page.locator('#f-cover\\.image');
      const orig = await inp.inputValue();
      const pick = () => page.locator('.field[data-key="cover.image"]').getByRole('button', { name: 'Képtár…' }).click();
      await pick();
      await page.locator('.ap-tile').first().waitFor();
      await page.keyboard.press('Escape');
      await h.noModal();
      h.assert.strictEqual(await inp.inputValue(), orig);
      await pick();
      await page.locator('.ap-tile[title^="cover-tel-1200x660.jpg"]').click();
      await page.waitForFunction(() => S.state.content['cover.image'] === '{assets}/cover-tel-1200x660.jpg');
      await h.noErrorToasts();
    }, missing);

    const repRow = mono => page.locator(`.rep-row[data-mono="${mono}"]`);
    await runner.step('Képviselő-fotók: feltöltés (192×192 PNG a képtárba), a levélben megjelenik, a kijelölés marad', async () => {
      await h.tab('adatok');
      await h.pane('adatok').locator('#ptBody tr[data-i="5"] td.c-chk input').uncheck();
      const sel = await page.locator('#selInfo').innerText();
      await h.pane('adatok').getByRole('button', { name: 'Képviselő-fotók…' }).click();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), repRow('TKA').getByRole('button', { name: 'Fotó…' }).click()]);
      await chooser.setFiles(path.join(ASSETS, 'cover-balaton-1200x660.jpg'));
      await repRow('TKA').locator('.rep-st').filter({ hasText: 'Feltöltve: képtár/tka.png' }).waitFor();
      const up = ftp.state.files.get(DIR + 'tka.png');
      h.assert.ok(up, 'a fotó nincs a képtárban');
      h.assert.deepStrictEqual(pngSize(up), [192, 192]);
      h.assert.ok(fs.readFileSync(path.join(own, 'tka.png')).equals(up), 'a saját képek mappájában nem ugyanaz a fotó van');
      // nem kép: érthető hiba
      const [ch2] = await Promise.all([page.waitForEvent('filechooser'), repRow('TKB').getByRole('button', { name: 'Fotó…' }).click()]);
      await ch2.setFiles({ name: 'nem-kep.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
      await h.waitToast(/Ez nem képfájl/, 'err');
      // választás a képtárból: azonnal mentődik
      await repRow('TKB').getByRole('button', { name: 'Képtár…' }).click();
      await page.locator('.ap-tile[title^="sajat-kep.png"]').click();
      await h.waitToast(/a fotó mentve \(sajat-kep\.png\)/, 'ok');
      await repRow('TKB').locator('.rep-st').filter({ hasText: 'Képtárból választva: sajat-kep.png' }).waitFor();
      await h.modal().getByRole('button', { name: 'Mentés' }).click();
      await h.noModal();
      await page.waitForFunction(() => S.excel.partners.some(p => /TKB|Képviselő B/.test(p.repName) && /sajat-kep\.png$/.test(p.repPhoto)));
      await page.waitForTimeout(300);
      h.assert.strictEqual(await page.locator('#selInfo').innerText(), sel, 'a fotó mentése visszajelölte a kivett partnert');
      const i = await page.evaluate(() => S.excel.partners.findIndex(p => /Képviselő B/.test(p.repName)));
      await page.evaluate(i => setPreviewPartner(i), i);
      await page.frameLocator('#pvFrame').locator('img[src$="/sajat-kep.png"]').first().waitFor();
      await h.toasts();
    }, missing);

    await runner.step('Képviselő-fotók: Alapértelmezett visszaáll a monogram szerinti fájlra; a halmaz megszólítása megmarad', async () => {
      await h.pane('adatok').getByRole('button', { name: 'Halmaz módosítása…' }).click();
      const ps = page.locator('.modal.pset');
      await ps.locator('details.ps-opts summary').click();
      await ps.getByRole('button', { name: 'Mindenkinek tartalék' }).click();
      if (!(await ps.locator('details.ps-opts').getAttribute('open') !== null)) await ps.locator('details.ps-opts summary').click();
      await ps.getByRole('button', { name: 'Képviselő-fotók…' }).click();
      await repRow('TKB').getByRole('button', { name: 'Alapértelmezett' }).click();
      await h.waitToast(/visszaállítva az alapértelmezett fotóra \(tkb\.png\)/, 'ok');
      h.assert.ok(!(await repRow('TKB').getByRole('button', { name: 'Alapértelmezett' }).isVisible()));
      await h.modal().getByRole('button', { name: 'Mégse' }).click();
      await ps.getByRole('button', { name: /Betöltés a hírlevélhez/ }).click();
      await h.noModal();
      await page.waitForFunction(() => S.excel.partners.some(p => /Képviselő B/.test(p.repName) && !/sajat-kep/.test(p.repPhoto || '')));
      const fallback = await page.evaluate(() => S.state.content['note.greetingFallback']);
      await page.evaluate(() => setPreviewPartner(1));
      await page.frameLocator('#pvFrame').getByText(fallback, { exact: false }).first().waitFor();
      await h.toasts();
    }, missing);

    await runner.step('Automatikus feltöltés: a küldés előtti ellenőrzés pótolja a képtárból hiányzó képet', async () => {
      const m = await openFtp();
      await m.getByRole('checkbox', { name: /Automatikus feltöltés/ }).check();
      await m.getByRole('button', { name: 'Mentés', exact: true }).click();
      await h.waitToast(/Az FTP beállítások mentve/, 'ok');
      await m.getByRole('button', { name: 'Bezárás' }).last().click();
      ftp.state.files.delete(DIR + 'cover-tel-1200x660.jpg');
      await h.send.mode(/^Validálás/);
      const r = await h.send.check();
      h.assert.ok(ftp.state.files.has(DIR + 'cover-tel-1200x660.jpg'), 'a hiányzó kép nem került fel');
      h.assert.ok(/Képtár feltöltése \(FTP\)/i.test(r.text) && /új kép feltöltve/.test(r.text), r.text.slice(0, 500));
      await h.noErrorToasts();
    }, missing);
  } finally {
    await ftp.close();
  }
};
