// Mintaszöveg-őr, az Ellenőrzés utáni változás, a kampányok küldési neve, több cikkszám egyszerre, az éles
// küldés összefoglalója. (Az előkészítés itt a program eredeti mintatartalmát hagyja meg.)
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const st = fakes.state;
  const fld = k => page.locator('#f-' + k.replace(/\./g, '\\.'));
  const synced = async () => { await page.waitForTimeout(450); await page.evaluate(() => syncNow()); };
  const samples = () => page.evaluate(() => S.issues.content.filter(i => i.sample).map(i => i.key));
  const camp = async () => { await page.click('#campaignBtn'); await page.locator('.modal.camp').waitFor(); return page.locator('.modal.camp'); };
  const prompt = async v => { await h.modal().locator('input').fill(v); await h.modal().locator('input').press('Enter'); };
  const sendName = () => h.send.pane().locator('input[placeholder^="partnerbrief-"]').inputValue();

  await runner.step('Mintaszöveg: a mezőnél jelzi, „Így jó” gombbal elfogadható; élesben tilt, tesztnél figyelmeztet', async () => {
    await h.tab('tartalom');
    h.assert.ok((await samples()).includes('meta.subject'));
    const msg = page.locator('.field[data-key="meta.preheader"] .msg');
    await msg.getByText(/mintaszövege/).waitFor();
    await msg.getByRole('button', { name: 'Így jó' }).click();
    await page.waitForFunction(() => !S.issues.content.some(i => i.key === 'meta.preheader'));
    h.assert.strictEqual(await page.locator('.field[data-key="footer.address"] .ok-sample').count(), 0, 'a helyőrzős lábléc elfogadható');
    await h.tab('kuldes');
    await h.send.campaign('minta');
    await h.send.mode(/^Belső teszt/);
    let r = await h.send.check();
    h.assert.ok(r.ok && /Még a program mintaszövege van a levélben/.test(r.text), r.text.slice(0, 500));
    await h.send.mode(/^Éles/);
    r = await h.send.check();
    h.assert.ok(!r.ok && /mintaszövege van a levélben/.test(r.text) && /Tárgysor/.test(r.text), r.text.slice(0, 500));
    h.assert.ok(await h.send.button().isDisabled());
    await h.toasts();
  });

  await runner.step('Több cikkszám egyszerre: beillesztés sortörésekkel, hiányzó és már felvett kód', async () => {
    await h.tab('termekek');
    await page.evaluate(() => { S.state.products = []; renderProducts(); syncSoon(0); });
    await h.pane('termekek').getByRole('button', { name: 'Új termék' }).click();
    const m = page.locator('.modal.picker'), q = m.locator('input.pk-q');
    await m.locator('.pk-ok').waitFor({ timeout: 20000 });
    const codes = await page.evaluate(async () => { const r = await api('/api/feed/search', { q: 'kamasaki', limit: 4 }); return r.results.map(p => p.code); });
    h.assert.strictEqual(codes.length, 4);
    const paste = text => q.evaluate((el, text) => { el.focus(); el.value = ''; const d = new DataTransfer(); d.setData('text', text); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, text);
    await paste(codes.slice(0, 3).join('\r\n') + '\r\nNINCS-999\r\n');
    await m.getByText('4 cikkszám: 3 megtalálva').waitFor();
    await m.getByText(/Nincs a cikktörzsben \(1\): NINCS-999/).waitFor();
    await m.getByRole('button', { name: 'Mind hozzáadása (3)' }).click();
    await page.waitForFunction(() => S.state.products.length === 3);
    // keresés közben kitörölt, majd gyorsan visszaírt lista: nem maradhat üres
    await page.evaluate(() => { const f = window.fetch; window.__fetch = f; window.fetch = async (u, o) => { const r = await f(u, o); if (/feed\/products/.test(String(u))) await new Promise(x => setTimeout(x, 300)); return r; }; });
    await paste(codes.slice(0, 2).join('\n'));
    await q.evaluate(async el => { const v = el.value; el.value = ''; await new Promise(x => setTimeout(x, 400)); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await m.getByText('2 cikkszám: 2 megtalálva').waitFor({ timeout: 3000 });
    await page.evaluate(() => { window.fetch = window.__fetch; });
    // az ár átállítása a lista megjelenése után is érvényes
    await paste(codes.join('\n'));
    await m.getByText('3 már a listában van').waitFor();
    await m.getByRole('button', { name: 'Nagyker nettó' }).click();
    await m.getByRole('button', { name: 'Mind hozzáadása (1)' }).click();
    await page.waitForFunction(() => S.state.products.length === 4);
    h.assert.ok(/áfa/.test(await page.evaluate(() => S.state.products.pop().price)), 'a régi árbeállítással vette fel');
    await page.evaluate(() => { renderProducts(); return syncNow(); });
    await m.getByRole('button', { name: 'Kisker bruttó' }).click();
    await q.fill('');
    await paste(codes.join('\n'));
    await m.getByText('3 már a listában van, azokat kihagyom.').waitFor();
    await q.press('Enter');
    await page.waitForFunction(() => S.state.products.length === 4);
    h.assert.deepStrictEqual(await page.evaluate(() => S.state.products.map(p => p.code)), codes);
    await q.fill('wizard crab'); // a névre keresés nem lista
    await m.locator('.pk-row').first().waitFor();
    const split = x => page.evaluate(x => splitCodes(x), x);
    for (const name of ['fonott zsinór 0,25', '0,25 0,30', 'wobbler, piros', 'wizard crab 5']) h.assert.deepStrictEqual(await split(name), [name]);
    for (const l of ['10000-327, 10000-328', '10000-327,10000-328', '10000-327 10000-328', '10000-327; 10000-328']) h.assert.deepStrictEqual(await split(l), ['10000-327', '10000-328']);
    // gyors Enter, amíg az új keresés még fut: nem az előző keresés találata kerül be
    const want = await page.evaluate(async () => (await api('/api/feed/search', { q: 'kamasaki', limit: 9 })).results.map(p => p.code).find(c => !S.state.products.some(p => p.code === c)));
    await page.evaluate(() => { const f = window.fetch; window.__fetch = f; window.fetch = async (u, o) => { if (/feed\/search/.test(String(u))) await new Promise(r => setTimeout(r, 700)); return f(u, o); }; });
    await q.fill(want);
    await page.waitForTimeout(300);
    await q.press('Enter');
    await page.waitForFunction(() => S.state.products.length === 5);
    h.assert.strictEqual(await page.evaluate(() => { window.fetch = window.__fetch; return S.state.products.pop().code; }), want, 'az Enter az előző keresés találatát vette fel');
    await page.evaluate(() => { renderProducts(); return syncNow(); });
    await m.getByRole('button', { name: 'Kész' }).click();
    await h.noErrorToasts();
  });

  await runner.step('Átírt levél: élesben ellenőrizhető; az Ellenőrzés utáni módosítás után újra kell ellenőrizni', async () => {
    await page.evaluate(() => {
      for (const i of S.issues.content.filter(i => i.sample && i.scope === 'content')) S.state.content[i.key] = /url$/.test(i.key) ? 'https://energofish.hu/januar' : 'Saját szöveg';
      S.state.content['meta.subject'] = 'Januári ajánlat';
      renderContent();
    });
    await synced();
    h.assert.deepStrictEqual(await samples(), []);
    await h.tab('kuldes');
    h.assert.ok((await h.send.check()).ok);
    h.assert.ok(await h.send.button().isEnabled());
    // ellenőrzés közben átírt kampánynév: az eredmény nem érvényes
    await page.evaluate(() => { const f = window.fetch; window.__fetch = f; window.fetch = async (u, o) => { const r = await f(u, o); if (/postmark\/check/.test(String(u))) await new Promise(x => setTimeout(x, 800)); return r; }; });
    await h.send.pane().getByRole('button', { name: 'Ellenőrzés', exact: true }).click();
    await page.waitForTimeout(300);
    await page.evaluate(() => { window.__nev = S.pmCampaign; S.pmCampaign = 'masik-nev'; });
    await page.getByText(/Az ellenőrzés közben megváltozott/).waitFor();
    h.assert.ok(await h.send.button().isDisabled() && await page.evaluate(() => S.pmCheck === null));
    await page.evaluate(() => { window.fetch = window.__fetch; S.pmCampaign = window.__nev; });
    h.assert.ok((await h.send.check()).ok);
    const old = await page.evaluate(() => ({ fingerprint: S.pmCheck.fingerprint, n: S.pmCheck.r.plan.recipients }));
    await h.tab('tartalom');
    await page.evaluate(() => { const g = document.querySelector('.group[data-group="borito"]'); if (!g.classList.contains('open')) g.querySelector('.group-head').click(); });
    await fld('cover.headline').fill('Ellenőrzés után átírva');
    await synced();
    await h.tab('kuldes');
    await page.locator('#pmCheck').getByText('elavult – ellenőrizz újra').waitFor();
    h.assert.ok(await h.send.button().isDisabled(), 'a módosított levél a régi ellenőrzéssel küldhető');
    const before = st.sent.length;
    const err = await page.evaluate(async o => { try { await api('/api/postmark/send', { mode: 'eles', campaign: 'minta', ...selectedRef(), confirm: o.n, fingerprint: o.fingerprint }); return ''; } catch (e) { return e.message; } }, old);
    h.assert.ok(/az ellenőrzés óta megváltozott/.test(err), 'a szerver nem védi: ' + err);
    h.assert.strictEqual(st.sent.length, before);
    await h.toasts();
  }, { allow: /400/ });

  await runner.step('Éles küldés összefoglalója: tárgy, levél, címzettek, és hogy ment-e belőle belső teszt', async () => {
    const summary = async () => { await h.send.button().click(); const t = await h.modal().locator('.sum-list').innerText(); await h.modal().getByRole('button', { name: 'Mégse' }).click(); return t; };
    await h.send.check();
    let t = await summary();
    h.assert.ok(/Januári ajánlat/.test(t) && /Termékajánló/.test(t) && /4 termék/.test(t) && /még nem ment/.test(t), t);
    await h.send.mode(/^Belső teszt/);
    await h.send.check();
    await h.send.start();
    await h.send.done();
    await h.send.mode(/^Éles/);
    await h.send.check();
    t = await summary();
    h.assert.ok(/ebből a levélből kiment/.test(t), t);
    await h.toasts();
  });

  await runner.step('Kampány: a beírt küldési név mentődik, a másolat sajátot kap; újraindítás után nem Éles a mód', async () => {
    await h.send.campaign('jan-beirt');
    let m = await camp();
    await m.getByRole('button', { name: 'Mentés új kampányként…' }).click();
    await prompt('Januári levél');
    await m.locator('tr').filter({ hasText: 'Januári levél' }).getByText(/küldési kampánynév: jan-beirt/).waitFor();
    await m.locator('tr').filter({ hasText: 'Januári levél' }).getByRole('button', { name: 'Duplikálás' }).click();
    await prompt('Februári levél');
    await m.locator('tr').filter({ hasText: 'Februári levél' }).getByText(/küldési kampánynév: februari-level/).waitFor();
    await m.locator('tr').filter({ hasText: 'Februári levél' }).getByRole('button', { name: 'Megnyitás' }).click();
    await Promise.all([page.waitForEvent('load'), h.modal().getByRole('button', { name: 'Megnyitás' }).click()]);
    await page.waitForFunction(() => typeof S !== 'undefined' && S.fields && S.campaign && S.campaign.name === 'Februári levél');
    await h.tab('kuldes');
    await h.send.pane().locator('input[placeholder^="partnerbrief-"]').waitFor();
    h.assert.strictEqual(await sendName(), 'februari-level');
    h.assert.strictEqual(await page.evaluate(() => S.pmMode), 'validalas', 'az Éles mód megmaradt');
    await h.toasts();
  });

  await runner.step('Előnézet: hosszú levélről rövidre váltva nem marad üres hely alul', async () => {
    const heights = () => page.evaluate(() => { const f = document.querySelector('#pvFrame'); return [parseInt(f.style.height, 10), f.contentDocument.querySelector('.wrap').getBoundingClientRect().bottom]; });
    await h.tab('adatok');
    await page.locator('#typeCard').getByRole('radio', { name: /^Tájékoztató/ }).click();
    await page.frameLocator('#pvFrame').getByText('A legfontosabb').waitFor();
    await page.waitForFunction(() => { const f = document.querySelector('#pvFrame'); return parseInt(f.style.height, 10) - f.contentDocument.querySelector('.wrap').getBoundingClientRect().bottom < 120; }, null, { timeout: 5000 })
      .catch(async () => { throw new Error('üres hely az előnézet alján: ' + await heights()); });
    await h.noErrorToasts();
  });
};
