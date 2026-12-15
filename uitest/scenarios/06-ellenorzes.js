// Ellenőrzés: összesítés, „Ugrás” a hibás mezőhöz, levélméret, képek ellenőrzése, partnertörzs-beolvasás.
'use strict';
const H = require('../helpers');

module.exports = async ctx => {
  const { page, runner } = ctx;
  const h = H(ctx);

  await runner.step('Összesítés: generálható, a figyelmeztetések csoportonként', async () => {
    await h.tab('ellenorzes');
    const banner = await page.locator('.pane[data-pane="ellenorzes"] .status-banner').innerText();
    h.assert.ok(/Generálható|Minden rendben/.test(banner), banner);
    h.assert.ok(await h.pane('ellenorzes').locator('.issue-group').count() >= 3);
    await h.noErrorToasts();
  });

  await runner.step('„Ugrás”: egy figyelmeztetésről a hibás mezőhöz és vissza', async () => {
    const jump = h.pane('ellenorzes').getByRole('button', { name: /Ugrás/ }).first();
    await jump.click();
    const tab = await page.locator('.pane.active').getAttribute('data-pane');
    h.assert.ok(['tartalom', 'termekek', 'adatok'].includes(tab), 'nem ugrott: ' + tab);
    await h.tab('ellenorzes');
  });

  await runner.step('Levélméret ellenőrzése: minden levél a határ alatt', async () => {
    await h.pane('ellenorzes').getByRole('button', { name: /Levélméret ellenőrzése|Újramérés/ }).click();
    const note = h.pane('ellenorzes').locator('.card').filter({ hasText: 'Levélméret (Gmail-levágás)' }).locator('.note');
    await note.waitFor({ timeout: 20000 });
    h.assert.ok(/levél mérve.*határ alatt/.test(await note.innerText()), await note.innerText());
    await h.noErrorToasts();
  });

  await runner.step('Képek ellenőrzése a (hamis) képtárral: nincs hibás kép', async () => {
    await h.pane('ellenorzes').getByRole('button', { name: /Képek ellenőrzése|Újraellenőrzés/ }).click();
    const note = h.pane('ellenorzes').locator('.card').filter({ hasText: 'Képek ellenőrzése (online)' }).locator('.note');
    await note.waitFor({ timeout: 30000 });
    const t = await note.innerText();
    h.assert.ok(/kép ellenőrizve: 0 hibás/.test(t), t);
    await h.noErrorToasts();
  });

  await runner.step('Partnertörzs beolvasása kártya: rekordszám és duplikált címek', async () => {
    const t = await h.pane('ellenorzes').locator('.issue-group').filter({ hasText: 'Partnertörzs beolvasása' }).innerText();
    h.assert.ok(/rekord jött be/.test(t) && /duplikált/.test(t), t.slice(0, 200));
  });
};
