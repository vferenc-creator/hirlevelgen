// Fájlok behúzása az ablakba: partnerforrás-lista (.txt), partnertörzs-export (.json), sablon (.html, .zip),
// elutasított fájlok (.xlsx, ismeretlen); sablon hozzáadása zip-csomagból a fájlválasztóval.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');
const { TESTDATA, B2B_TOKENS } = require('../lib');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  // valódi DragEvent-ek, mint amikor az Intézőből húznak be fájlt
  const drop = async (name, data) => {
    const b64 = Buffer.from(data).toString('base64');
    const shown = await page.evaluate(({ name, b64 }) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name));
      const fire = t => document.querySelector('#editor').dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
      fire('dragenter'); fire('dragover');
      const on = document.querySelector('#dropOverlay').classList.contains('on');
      const text = document.querySelector('#dropOverlay').textContent;
      fire('drop');
      return { on, text, off: !document.querySelector('#dropOverlay').classList.contains('on') };
    }, { name, b64 });
    h.assert.ok(shown.on && shown.off, 'a behúzási felirat nem jelent meg vagy ott maradt');
    h.assert.ok(!/xlsx/.test(shown.text), 'a felirat Excelt kínál, pedig az már nem tölthető be: ' + shown.text);
  };
  const builtins = await page.evaluate(() => S.templates.filter(t => !t.custom).length);
  const customs = () => page.evaluate(() => S.templates.filter(t => t.custom).map(t => t.id).sort());
  const zip = path.join(TESTDATA, 'tervezo-csomag-1.1.zip');
  const removeCustoms = async () => {
    await h.tab('generalas');
    for (let i = 0; i < 6 && (await customs()).length; i++) {
      const n = (await customs()).length;
      await h.pane('generalas').locator('.tpl-card .tpl-actions').first().getByRole('button', { name: /^Törlés/ }).click();
      await h.modal().getByRole('button', { name: 'Törlés' }).click();
      await page.waitForFunction(n => S.templates.filter(t => t.custom).length === n - 1, n);
    }
    h.assert.deepStrictEqual(await customs(), []);
  };

  await runner.step('Behúzás: partnerforrás-lista (.txt) – a források titkosítva mentve', async () => {
    await h.tab('adatok');
    await drop('forrasok.txt', Object.keys(B2B_TOKENS).map(g => `${g.replace('_', ' ')}: ${fakes.base}/export.json?group=${g}&action=export&token=${B2B_TOKENS[g]}`).join('\r\n'));
    await h.waitToast(/Partnerforrások titkosítva elmentve: B2B COM, B2B HU, B2B SK/, 'ok');
    await h.pane('adatok').locator('.b2b-groups .pill', { hasText: 'HU' }).waitFor();
    const raw = fs.readFileSync(path.join(ctx.app.cfg, 'partnerforrasok.dat'));
    h.assert.ok(!raw.includes(Buffer.from(B2B_TOKENS.B2B_HU)), 'nyílt token a fájlban');
    await h.noErrorToasts();
  });

  await runner.step('Behúzás: partnertörzs-export (.json) – célcsoport-választás, Mégse, majd betöltés', async () => {
    const data = fs.readFileSync(path.join(TESTDATA, 'webgalamb-lista-anon.json'));
    await drop('export.json', data);
    await h.modal().getByRole('button', { name: 'Mégse' }).click();
    await h.noModal();
    h.assert.ok(await page.evaluate(async () => !(await api('/api/b2b/state')).groups.some(g => g.syncedAt)), 'Mégse után is betöltött');
    await drop('export.json', data);
    await h.modal().locator('select').selectOption('B2B_HU');
    await h.modal().getByRole('button', { name: 'Betöltés' }).click();
    await h.waitToast(/export\.json: 567 rekord/, 'ok');
    await h.pane('adatok').locator('.b2b-groups .pill.ok', { hasText: /HU · \d{3}/ }).waitFor();
    await drop('hibas.json', '{ez nem json');
    await h.modal().getByRole('button', { name: 'Betöltés' }).click();
    await h.waitToast(/hibas\.json/, 'err');
    h.assert.ok(await page.evaluate(async () => (await api('/api/b2b/state')).groups.find(g => g.id === 'B2B_HU').mailable > 500), 'a hibás fájl elrontotta a partnertörzset');
    await h.noErrorToasts();
  });

  await runner.step('Behúzás: sablon (.html), majd tervezői csomag (.zip) – a beépítettek frissülnek, az új bekerül', async () => {
    await drop('uj-sablon.html', fs.readFileSync(path.join(TESTDATA, 'kerdes-sablon.html')));
    await h.modal().getByText('1 sablon hozzáadva').waitFor();
    await h.modal().getByRole('button', { name: 'Rendben' }).click();
    h.assert.strictEqual((await customs()).length, 1);
    await removeCustoms();
    await drop('csomag.zip', fs.readFileSync(zip));
    await h.modal().getByText('3 sablon hozzáadva').waitFor();
    await h.modal().getByRole('button', { name: 'Rendben' }).click();
    h.assert.deepStrictEqual((await customs()).length, 3);
    await removeCustoms();
    h.assert.strictEqual(await page.evaluate(() => S.templates.length), builtins, 'a beépített sablonok nem tértek vissza');
    await h.toasts();
  });

  await runner.step('Sablon hozzáadása zip-csomagból a fájlválasztóval; hibás zip érthető hibát ad', async () => {
    h.answer(zip);
    await h.pane('generalas').locator('.tpl-card.add').click();
    await h.modal().getByText('3 sablon hozzáadva').waitFor();
    await h.modal().getByRole('button', { name: 'Rendben' }).click();
    const v4 = h.pane('generalas').locator('.tpl-card').filter({ has: page.locator('.pill', { hasText: 'hozzáadott' }) }).first();
    await v4.click();
    await page.waitForFunction(() => /v4/.test(S.state.template));
    await page.waitForFunction(() => document.querySelector('#pvFrame').contentDocument.body.innerText.length > 200);
    await removeCustoms();
    await drop('rossz.zip', 'ez nem zip');
    await h.modal().getByText('A sablon nem adható hozzá').waitFor();
    await h.modal().getByRole('button', { name: 'Rendben' }).click();
    await h.toasts();
  });

  await runner.step('Behúzás: .xlsx és ismeretlen fájl – figyelmeztetés, semmi nem változik', async () => {
    const before = await page.evaluate(() => JSON.stringify(S.state) + S.templates.length);
    await drop('partnerek.xlsx', 'x');
    await h.waitToast(/Excel-fájlból már nem lehet/, 'warn');
    await drop('kep.bmp', 'x');
    await h.waitToast(/Ez a fájl nem tölthető be: kep\.bmp/, 'warn');
    h.assert.strictEqual(await page.evaluate(() => JSON.stringify(S.state) + S.templates.length), before);
    await h.noErrorToasts();
  });
};
