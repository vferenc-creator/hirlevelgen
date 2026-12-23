// Tartós Postmark-szerverhiba. Külön fájlban, mert az újrapróbálások közti várakozás miatt fél perc: így a
// rövidebb csoport mellé kerülhet.
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { runner, fakes } = ctx;
  const h = H(ctx);
  const st = fakes.state;

  await runner.step('Tartós szerverhiba (500): a küldés megáll, a levelek bizonytalanok', async () => {
    await h.tab('kuldes');
    await h.send.campaign('tartos');
    await h.send.mode(/^Belső teszt/);
    await h.send.check();
    const before = st.sent.length;
    st.pmActions.push(...Array.from({ length: 6 }, () => ({ status: 500 })));
    await h.send.start();
    const job = await h.send.done(); // 1+2+4+8+16 mp várakozás a próbák között
    h.assert.ok(/Megállt/.test(job) && /Bizonytalan\s*3/i.test(job), job);
    h.assert.strictEqual(st.pmActions.length, 0);
    h.assert.strictEqual(st.sent.length, before);
    h.assert.strictEqual((await h.send.check()).n, 0, 'a bizonytalan levelek újra kimennének');
    await h.toasts();
  });
};
