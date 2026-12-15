// Küldés (hamis Postmarkkal): beállítások, kampány, módok, ellenőrzés, validálás, belső teszt, teszt-napló
// törlése, éles küldés hibás és helyes megerősítéssel, a dupla küldés elleni védelem, „Postmark”-
// leiratkozáskezelés tiltása élesben, időzítés és törlése, visszajelzések, leiratkozók importja.
'use strict';
const fs = require('fs');
const path = require('path');
const H = require('../helpers');
const { PM_TOKEN } = require('../lib');

module.exports = async ctx => {
  const { page, runner, fakes, work } = ctx;
  const h = H(ctx);
  const pane = () => h.pane('kuldes');
  const mode = re => pane().getByRole('radio', { name: re });
  const checkBtn = () => pane().locator('#pmActions').getByRole('button', { name: 'Ellenőrzés' });
  const sendBtn = () => pane().locator('#pmActions').getByRole('button', { name: /Küldés|Validálás indítása/ });
  const markJob = () => page.evaluate(() => { window.__pj = S.pmJob; });
  const waitJobDone = async () => {
    await page.waitForFunction(() => S.pmJob && S.pmJob !== window.__pj && !S.pmJob.running, null, { timeout: 90000 });
    await pane().locator('#pmJob .card-title').filter({ hasText: /Kész|Megállt|Megszakítva/ }).waitFor({ timeout: 10000 });
    return pane().locator('#pmJob').innerText();
  };
  const doCheck = async () => {
    await page.evaluate(() => { window.__pmc = S.pmCheck; });
    await checkBtn().click();
    await page.waitForFunction(() => S.pmCheck && S.pmCheck !== window.__pmc && S.pmCheck.sig === pmSig() && !S.pmBusy, null, { timeout: 30000 });
    await pane().locator('#pmCheck .card-title').filter({ hasText: 'Ellenőrzés eredménye' }).waitFor({ timeout: 30000 });
    return Number(await pane().locator('#pmCheck .stat.accent b').innerText());
  };

  await runner.step('Postmark nélkül: csak a Validálás választható', async () => {
    await h.tab('kuldes');
    h.assert.ok(await mode(/^Belső teszt/).isDisabled());
    h.assert.ok(await mode(/^Éles/).isDisabled());
    h.assert.ok(await mode(/^Sandbox/).isDisabled());
  });

  await runner.step('Postmark beállítások: token, tesztcím, mentés; a token csak maszkolva látszik', async () => {
    await pane().getByRole('button', { name: 'Postmark beállítások…' }).click();
    const m = page.locator('.modal.pm-modal');
    await m.locator('input[type=password]').first().fill(PM_TOKEN);
    await m.locator('textarea').fill('teszt@energofish.hu');
    await m.getByRole('button', { name: 'Mentés' }).click();
    await h.waitToast(/Postmark beállítások mentve/, 'ok');
    await h.noModal();
    const t = await pane().innerText();
    h.assert.ok(!t.includes(PM_TOKEN), 'a token kiíródott');
    h.assert.ok(/aaaa…/.test(t), 'nincs maszkolt token: ' + t.slice(0, 400));
    h.assert.ok(!(await mode(/^Belső teszt/).isDisabled()));
    await h.noErrorToasts();
  });

  await runner.step('Kampánynév és Validálás: ellenőrzés, majd validálás (minden levél a teszt-Postmarkhoz)', async () => {
    const camp = pane().locator('input[placeholder^="partnerbrief-"]');
    await camp.fill('ui-teszt-kampany');
    await mode(/^Validálás/).check();
    const n = await doCheck();
    h.assert.ok(n > 500, 'címzettek: ' + n);
    const before = fakes.state.sent.length;
    await markJob();
    await sendBtn().click();
    const job = await waitJobDone();
    h.assert.ok(/Kész/.test(job), job.slice(0, 200));
    h.assert.strictEqual(fakes.state.sent.length - before, n, 'a validálás nem minden levelet küldött a (teszt)Postmarknak');
    await h.toasts();
    await h.noErrorToasts();
  });

  await runner.step('Belső teszt: csak a tesztcímre, [TESZT] tárggyal, valódi leiratkozó link nélkül', async () => {
    await mode(/^Belső teszt/).check();
    await doCheck();
    const before = fakes.state.sent.length;
    await markJob();
    await sendBtn().click();
    const job = await waitJobDone();
    h.assert.ok(/Kész/.test(job), job.slice(0, 200));
    const sent = fakes.state.sent.slice(before);
    h.assert.ok(sent.length >= 1, 'nem ment tesztlevél');
    for (const m of sent) {
      h.assert.strictEqual(m.To, 'teszt@energofish.hu');
      h.assert.ok(m.Subject.startsWith('[TESZT] '), m.Subject);
      h.assert.ok(!/energofish\.hu\/leiratkozas\.html\?&c=/.test(JSON.stringify(m)), 'valódi leiratkozó link a tesztlevélben');
    }
    await h.noErrorToasts();
  });

  await runner.step('Teszt-napló törlése: újra lehet küldeni ugyanazzal a kampánynévvel', async () => {
    await pane().getByRole('button', { name: 'Teszt-napló törlése' }).click();
    await h.modal().getByRole('button').last().click();
    await page.waitForTimeout(500);
    await h.toasts();
    await doCheck();
    h.assert.strictEqual(Number(await pane().locator('#pmCheck .stat').nth(2).locator('b').innerText()), 0, 'a „már elküldve” nem nullázódott');
    await h.noErrorToasts();
  });

  await runner.step('Időzítés belső tesztre: beütemezés, a kártya megjelenik, majd törlés', async () => {
    await pane().locator('#pmActions').getByRole('button', { name: 'Időzítés…' }).click();
    await h.modal().getByRole('button', { name: 'Beütemezés' }).click();
    await h.waitToast(/Beütemezve/, 'ok');
    await pane().locator('#pmSched .card-title').filter({ hasText: 'Időzített küldés' }).waitFor();
    h.assert.ok(await pane().locator('#pmActions').getByRole('button', { name: 'Időzítés…' }).isDisabled(), 'kétszer is időzíthető');
    await pane().locator('#pmSched').getByRole('button', { name: 'Időzítés törlése' }).click();
    await h.modal().getByRole('button', { name: 'Törlés' }).click();
    await page.waitForFunction(() => !document.querySelector('#pmSched .card'));
    await h.noErrorToasts();
  });

  await runner.step('Éles: „Postmark” leiratkozás-kezelésű streamre tilos küldeni', async () => {
    fakes.state.streamHandling = 'Postmark';
    await mode(/^Éles/).check();
    await doCheck();
    const t = await pane().locator('#pmCheck').innerText();
    h.assert.ok(/Nem küldhető/.test(t) && /Custom/.test(t), t.slice(0, 300));
    h.assert.ok(await sendBtn().isDisabled(), 'hibás ellenőrzés után is küldhető');
    fakes.state.streamHandling = 'Custom';
    await h.toasts();
  });

  await runner.step('Éles küldés: a letiltott cím kimarad; hibás megerősítő számra nem indul, helyesre mindenkinek kimegy', async () => {
    fakes.state.suppressed = await page.evaluate(() => S.excel.partners[0].email.split(/[;,\s]+/)[0]);
    const n = await doCheck();
    const ex = await pane().locator('#pmCheck details.pm-excl').textContent();
    h.assert.ok(ex.includes(fakes.state.suppressed), 'a Postmarkban letiltott cím nem marad ki: ' + ex.slice(0, 200));
    const before = fakes.state.sent.length;
    await sendBtn().click();
    let m = h.modal();
    await m.locator('input').fill(String(n - 1));
    await m.getByRole('button', { name: 'Küldés' }).click();
    await h.waitToast(/nem egyezik/, 'warn');
    h.assert.strictEqual(fakes.state.sent.length, before, 'hibás megerősítéssel is küldött');
    await sendBtn().click();
    m = h.modal();
    await m.locator('input').fill(String(n));
    await markJob();
    await m.getByRole('button', { name: 'Küldés' }).click();
    const job = await waitJobDone();
    h.assert.ok(/Kész/.test(job), job.slice(0, 200));
    const sent = fakes.state.sent.slice(before);
    h.assert.strictEqual(sent.length, n);
    const one = sent[0];
    h.assert.ok(!/\[TESZT\]/.test(one.Subject));
    h.assert.ok((one.Headers || []).some(x => x.Name === 'List-Unsubscribe'), 'nincs List-Unsubscribe fejléc');
    h.assert.ok(!sent.some(x => x.To.includes(fakes.state.suppressed)), 'a letiltott címre is ment levél');
    await h.noErrorToasts();
  });

  await runner.step('Dupla küldés elleni védelem: újraellenőrzésnél mindenki „már elküldve”', async () => {
    await doCheck();
    const already = Number(await pane().locator('#pmCheck .stat').nth(2).locator('b').innerText());
    h.assert.ok(already > 500, 'már elküldve: ' + already);
    h.assert.strictEqual(Number(await pane().locator('#pmCheck .stat.accent b').innerText()), 0);
    await h.toasts();
  });

  await runner.step('Visszajelzések frissítése (CSV) és leiratkozottak importálása fájlból', async () => {
    await pane().getByRole('button', { name: 'Visszajelzések frissítése' }).click();
    await h.waitToast(/Visszajelzések: 1 letiltott cím.*1 a betöltött listában/, 'ok');
    const f = path.join(work, 'leiratkozottak.txt');
    fs.writeFileSync(f, 'partner010@example.com\nvalaki@pelda.hu\n');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), pane().getByRole('button', { name: 'Leiratkozottak importálása…' }).click()]);
    await chooser.setFiles(f);
    await h.waitToast(/leiratkoz/i);
    await h.noErrorToasts();
  });
};
