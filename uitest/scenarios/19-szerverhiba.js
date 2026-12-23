// Postmark-szerverhiba: a köteg nem megy ki újra magától (dupla levél lehetne), a felhasználó oldhatja fel.
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner, fakes } = ctx;
  const h = H(ctx);
  const st = fakes.state;

  await runner.step('Szerverhiba (500): a küldés azonnal megáll, semmi nem megy ki újra magától', async () => {
    await h.tab('kuldes');
    await h.send.campaign('tartos');
    await h.send.mode(/^Belső teszt/);
    await h.send.check();
    const before = st.sent.length;
    st.pmActions.push({ status: 500 }); // ha a program megismételné, a második kérés már sikerülne
    await h.send.start();
    const job = await h.send.done();
    h.assert.ok(/Megállt/.test(job) && /Bizonytalan\s*3/i.test(job), job);
    h.assert.strictEqual(st.pmActions.length, 0);
    h.assert.strictEqual(st.sent.length, before);
    h.assert.strictEqual((await h.send.check()).n, 0, 'a bizonytalan levelek újra kimennének');
    await h.toasts();
  });

  await runner.step('Bizonytalan levelek: Mégse nem változtat; ellenőrzés után újraküldhetők, egyszer', async () => {
    const before = st.sent.length;
    const btn = page.locator('#pmCheck').getByRole('button', { name: /3 bizonytalan levél nem ment ki/ });
    await btn.click();
    h.assert.ok(/kétszer kapják meg/.test(await h.modal().innerText()));
    await h.modal().getByRole('button', { name: 'Mégse' }).click();
    h.assert.strictEqual((await h.send.check()).n, 0);
    await h.send.campaign('masik'); // más kampánynévnél a gomb nem maradhat ott (annak a naplóját oldaná fel)
    await btn.waitFor({ state: 'detached' });
    await h.send.campaign('tartos');
    h.assert.strictEqual((await h.send.check()).n, 0);
    await btn.click();
    await h.modal().getByRole('button', { name: 'Nem mentek ki, újraküldhetők' }).click();
    await h.waitToast(/3 levél újra küldhető/, 'ok');
    h.assert.ok(await h.send.button().isDisabled(), 'új ellenőrzés nélkül küldhető');
    h.assert.strictEqual((await h.send.check()).n, 3);
    h.assert.strictEqual(await btn.count(), 0);
    await h.send.start();
    await h.send.done();
    h.assert.strictEqual(st.sent.length, before + 3);
    const again = await h.send.check();
    h.assert.strictEqual(again.n, 0);
    h.assert.strictEqual(again.already, 3);
    await h.toasts();
  });
};
