// Zárás: a leiratkozó linket semmi nem hívta meg, a napló nem tartalmaz tokent; kilépés a menüből.
'use strict';
const H = require('../helpers');
const { B2B_TOKENS, PM_TOKEN } = require('../lib');

module.exports = async ctx => {
  const { page, runner, app, fakes } = ctx;
  const h = H(ctx);
  await runner.step('Biztonság: leiratkozó linket senki nem hívott, a naplóban nincs token', async () => {
    h.assert.ok(!fakes.state.unsubCalled, 'leiratkozó link hívás');
    const log = app.naplo();
    for (const t of [B2B_TOKENS.B2B_HU, B2B_TOKENS.B2B_SK, PM_TOKEN]) h.assert.ok(!log.includes(t), 'token a naplóban');
  });
  await runner.step('Kilépés a programból a ⋮ menüből', async () => {
    await h.closeModals();
    await page.click('#menuBtn');
    await page.locator('#menu').getByText('Kilépés a programból').click();
    for (let i = 0; i < 50 && app.proc.exitCode === null; i++) await page.waitForTimeout(200);
    h.assert.notStrictEqual(app.proc.exitCode, null, 'a program nem lépett ki');
  }, { allow: /./ });
};
