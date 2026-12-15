// Indulás: üres állapot, lépések közti navigálás oda-vissza (kattintás és Ctrl+szám), menü, Esc.
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner } = ctx;
  const h = H(ctx);
  const steps = ['adatok', 'tartalom', 'termekek', 'ellenorzes', 'generalas', 'kuldes'];

  await runner.step('Indulás: az Adatok lépés üres partnerlistával, B2B kártyával', async () => {
    await h.tab('adatok');
    await h.pane('adatok').getByRole('button', { name: 'Partnerhalmaz összeállítása…' }).waitFor();
    h.assert.strictEqual(await page.locator('#campaignBtn').innerText(), 'Kampány (nincs mentve)');
    await h.noErrorToasts();
  });

  await runner.step('Navigálás a lépések között kattintással, oda-vissza', async () => {
    for (const s of [...steps, ...steps.slice().reverse()]) {
      await h.tab(s);
      h.assert.strictEqual(await page.locator('.pane.active').getAttribute('data-pane'), s);
    }
    await h.noErrorToasts();
  });

  await runner.step('Navigálás Ctrl+1…6 billentyűkkel', async () => {
    for (let i = 0; i < steps.length; i++) {
      await page.keyboard.press(`Control+${i + 1}`);
      await page.locator(`.pane[data-pane="${steps[i]}"].active`).waitFor();
    }
    await page.keyboard.press('Control+1');
  });

  await runner.step('A ⋮ menü megnyílik és kattintásra bezárul', async () => {
    await page.click('#menuBtn');
    await page.locator('#menu:not(.hidden)').waitFor();
    await page.mouse.click(400, 600);
    await page.locator('#menu.hidden').waitFor({ state: 'attached' });
  });

  await runner.step('Tartalom: a képtár webcíme a (hamis) képtárra', async () => {
    await h.tab('tartalom');
    const inp = page.locator('#f-assets\\.base');
    if (!(await inp.isVisible())) await page.locator('.group[data-group="alap"] .group-head').click();
    await inp.fill(ctx.fakes.base + '/kepek');
    await inp.press('Tab');
    await page.waitForFunction(b => S.state.content['assets.base'] === b, ctx.fakes.base + '/kepek');
    await page.waitForTimeout(500);
    await h.noErrorToasts();
  });

  await runner.step('A lépéssáv jelvényei: Termékek 6 (mintatermékek)', async () => {
    const badge = await page.locator('.step[data-step="termekek"] .badge').innerText();
    h.assert.strictEqual(badge.trim(), '6');
  });
};
