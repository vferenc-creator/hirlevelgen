// Postmark-hibák: levelenkénti hibák, hibás token, a küldés közben elveszett kapcsolat és szerverhiba (a
// bizonytalan köteg nem mehet ki újra), megszakítás és folytatás, Sandbox mód, a közben változó partnerlista.
'use strict';
const H = require('../helpers');
const { PM_TOKEN, PM_SANDBOX } = require('../lib');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const st = fakes.state;
  const emailAt = i => page.evaluate(i => S.excel.partners[i].email, i);
  const saveTokens = async v => {
    await h.send.pane().getByRole('button', { name: 'Postmark beállítások…' }).click();
    const m = page.locator('.modal.pm-modal');
    const inputs = m.locator('input[type=password]');
    if (v.live) await inputs.nth(0).fill(v.live);
    if (v.sandbox) await inputs.nth(1).fill(v.sandbox);
    await m.getByRole('button', { name: 'Mentés' }).click();
    await h.waitToast(/Postmark beállítások mentve/, 'ok');
  };

  await runner.step('Hibás token: a kapcsolat-ellenőrzés és az éles ellenőrzés is érthetően jelzi, nem küldhető', async () => {
    await h.tab('kuldes');
    await saveTokens({ live: '99999999-0000-0000-0000-000000000000' });
    await h.send.pane().getByRole('button', { name: 'Kapcsolat ellenőrzése' }).click();
    await h.waitToast(/érvénytelen vagy hiányzó API token/, 'err');
    await h.send.mode(/^Éles/);
    const r = await h.send.check();
    h.assert.ok(!r.ok && /érvénytelen vagy hiányzó API token/.test(r.text), r.text.slice(0, 400));
    h.assert.ok(await h.send.button().isDisabled());
    await saveTokens({ live: PM_TOKEN });
    await h.send.pane().getByRole('button', { name: 'Kapcsolat ellenőrzése' }).click();
    await h.waitToast(/Kapcsolat rendben/, 'ok');
    h.assert.strictEqual(st.batches.length, 0);
    await h.noErrorToasts();
  });

  await runner.step('Levelenkénti Postmark-hiba: a többi kimegy, a két hibás látszik, és újraküldhető', async () => {
    const bad = [await emailAt(3), await emailAt(4)];
    st.pmErrors.set(bad[0], { code: 406, message: 'Inactive recipient' });
    st.pmErrors.set(bad[1], { code: 300, message: 'Invalid email' });
    await h.send.campaign('hibas-levelek');
    await h.send.mode(/^Éles/);
    const r = await h.send.check();
    await h.send.start(r.n);
    const job = await h.send.done();
    h.assert.strictEqual(st.sent.length, r.n - 2);
    h.assert.ok(/Hibás\s*2/i.test(job) && /a címzett le van tiltva/.test(job) && /érvénytelen levél/.test(job), job);
    await h.waitToast(/2 hibás/, 'warn');
    st.pmErrors.clear();
    const again = await h.send.check();
    h.assert.strictEqual(again.n, 2, 'csak a két hibás maradhat');
    h.assert.strictEqual(again.already, r.n - 2);
    await h.send.start(2);
    await h.send.done();
    h.assert.deepStrictEqual(st.sent.slice(-2).map(m => m.To).sort(), bad.slice().sort());
    h.assert.strictEqual(new Set(st.sent.map(m => m.To)).size, r.n, 'valaki kétszer kapott levelet');
    await h.toasts();
  });

  await runner.step('A kapcsolat küldés közben megszakad: a köteg bizonytalan, és nem megy ki újra', async () => {
    await h.send.campaign('megszakadt');
    await h.send.mode(/^Belső teszt/);
    const r = await h.send.check();
    h.assert.strictEqual(r.n, 3);
    const before = st.batches.length;
    st.pmActions.push({ drop: true });
    await h.send.start();
    const job = await h.send.done();
    h.assert.ok(/Megállt/.test(job) && /Bizonytalan\s*3/i.test(job), job);
    h.assert.strictEqual(st.batches.length, before + 1, 'a program magától megismételte a bizonytalan köteget');
    await h.waitToast(/A küldés megállt/, 'warn');
    const again = await h.send.check();
    h.assert.strictEqual(again.n, 0);
    h.assert.ok(!again.ok && /3 levél állapota bizonytalan/.test(again.text), again.text.slice(0, 500));
    h.assert.ok(await h.send.button().isDisabled(), 'a bizonytalan levelek újraküldhetők');
    await h.toasts();
  });

  await runner.step('Átmeneti szerverhiba (503): a program megvárja, és a küldés befejeződik', async () => {
    await h.send.campaign('atmeneti');
    await h.send.check();
    const before = st.sent.length;
    st.pmActions.push({ status: 503 });
    await h.send.start();
    const job = await h.send.done();
    h.assert.ok(/Kész/.test(job) && /Sikeres\s*3/i.test(job), job);
    h.assert.strictEqual(st.sent.length - before, 3);
    await h.toasts();
  });

  await runner.step('Megszakítás küldés közben: a köteg végén megáll, majd onnan folytatható, dupla levél nélkül', async () => {
    await h.send.campaign('megszakitas');
    await h.send.mode(/^Éles/);
    const r = await h.send.check();
    h.assert.ok(r.n > 500, 'két köteg kell a próbához: ' + r.n);
    const before = st.sent.length;
    st.pmDelay = 2500;
    await h.send.start(r.n);
    await page.locator('#pmJob').getByRole('button', { name: 'Megszakítás' }).click();
    await page.locator('#pmJob').getByRole('button', { name: 'Megáll a köteg végén…' }).waitFor();
    const job = await h.send.done();
    h.assert.ok(/Megszakítva/.test(job), job);
    h.assert.strictEqual(st.sent.length - before, 500);
    const t = await h.waitToast(/500 levél/);
    h.assert.ok(/[Mm]egszakítva/.test(t.text) && t.kind === 'warn', 'félrevezető üzenet a megszakított küldésről: ' + t.kind + ': ' + t.text);
    st.pmDelay = 0;
    const rest = await h.send.check();
    h.assert.strictEqual(rest.n, r.n - 500);
    await h.send.start(rest.n);
    await h.send.done();
    const to = st.sent.slice(before).map(m => m.To);
    h.assert.strictEqual(to.length, r.n);
    h.assert.strictEqual(new Set(to).size, r.n, 'valaki kétszer kapott levelet');
    await h.toasts();
  });

  await runner.step('Sandbox: külön tokennel, a partnerek címével, valódi leiratkozó link nélkül', async () => {
    await saveTokens({ sandbox: PM_SANDBOX });
    await h.send.campaign('sandbox');
    await h.send.mode(/^Sandbox/);
    const r = await h.send.check();
    const before = st.sent.length, b = st.batches.length;
    await h.send.start();
    const job = await h.send.done();
    h.assert.ok(/Kész/.test(job), job);
    h.assert.ok(st.batches.slice(b).every(x => x.token === PM_SANDBOX), 'nem a Sandbox tokennel küldött');
    const sent = st.sent.slice(before);
    h.assert.strictEqual(sent.length, r.n);
    h.assert.ok(!sent.some(m => /energofish\.hu\/leiratkozas\.html\?&c=/.test(JSON.stringify(m))), 'valódi leiratkozó link a Sandbox levélben');
    await h.toasts();
  });

  // Az ellenőrzés és a küldés között valaki leiratkozik: a szerver oldali lista eltolódik. A kijelölésből
  // kézzel kivett partner akkor sem kaphat levelet.
  await runner.step('Az ellenőrzés és a küldés között leiratkozó partner: a kézzel kivett partner nem kerül vissza', async () => {
    await h.send.campaign('eltolodas');
    await h.send.mode(/^Éles/);
    await h.tab('adatok');
    const skipped = await emailAt(10), left = await emailAt(2), next = await emailAt(11);
    await h.pane('adatok').locator('#ptBody tr[data-i="10"] td.c-chk input').uncheck();
    await h.tab('kuldes');
    const r = await h.send.check();
    st.b2bRemove.add(left);
    const before = st.sent.length;
    await h.send.button().click();
    await h.modal().locator('input').fill(String(r.n));
    await h.modal().getByRole('button', { name: 'Küldés' }).click();
    await h.waitToast(/ha közben változott, ellenőrizz újra/, 'err');
    h.assert.strictEqual(st.sent.length, before);
    const again = await h.send.check();
    h.assert.strictEqual(again.n, r.n - 1);
    await h.send.start(again.n);
    await h.send.done();
    const to = st.sent.slice(before).map(m => m.To);
    h.assert.ok(!to.includes(skipped), 'a kijelölésből kivett partner levelet kapott');
    h.assert.ok(!to.includes(left), 'a leiratkozott partner levelet kapott');
    h.assert.ok(to.includes(next), 'a következő partner kimaradt');
    st.b2bRemove.clear();
    await h.toasts();
  });
};
