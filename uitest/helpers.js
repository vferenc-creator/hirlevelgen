// Segédfüggvények a forgatókönyvekhez.
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');

function h(ctx) {
  const { page } = ctx;
  const self = {
    assert,
    // a következő fájlválasztó ablak válasza (üres = Mégse)
    answer(...paths) { fs.writeFileSync(path.join(ctx.app.pick, 'valasz.txt'), paths.join('\n')); },
    opened() { try { return fs.readFileSync(path.join(ctx.app.pick, 'megnyitott.txt'), 'utf8').trim().split('\n').filter(Boolean); } catch (e) { return []; } },
    async tab(name) {
      await page.locator(`.step[data-step="${name}"]`).click();
      await page.locator(`.pane[data-pane="${name}"].active`).waitFor();
    },
    pane(name) { return page.locator(`.pane[data-pane="${name}"]`); },
    modal() { return page.locator('.modal-bg').last(); },
    // minden nyitva maradt ablak bezárása (Esc, majd Kész / Mégse / Bezárás)
    async closeModals() {
      for (let i = 0; i < 8 && await page.locator('.modal-bg').count(); i++) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
        if (!(await page.locator('.modal-bg').count())) break;
        const b = page.locator('.modal-bg').last().getByRole('button', { name: /^(Kész|Mégse|Bezárás)$/ }).last();
        if (await b.count()) await b.click().catch(() => {});
        await page.waitForTimeout(150);
      }
    },
    async noModal() { await page.waitForFunction(() => !document.querySelector('.modal-bg'), null, { timeout: 8000 }); },
    async toasts() { await ctx.watchToasts(); return page.evaluate(() => window.__toasts.splice(0)); },
    // a következő (vagy már megjelent) toast, amely illeszkedik
    async waitToast(re, kind, timeout = 15000) {
      const t0 = Date.now();
      const seen = [];
      while (Date.now() - t0 < timeout) {
        await ctx.watchToasts();
        const list = await page.evaluate(() => window.__toasts.slice());
        const hit = list.find(t => re.test(t.text) && (!kind || t.kind === kind));
        if (hit) {
          await page.evaluate(i => window.__toasts.splice(i, 1), list.indexOf(hit));
          return hit;
        }
        seen.splice(0, seen.length, ...list.map(t => `${t.kind}: ${t.text}`));
        await page.waitForTimeout(100);
      }
      throw new Error(`nem jött ${re} üzenet${kind ? ' (' + kind + ')' : ''}; látott: ${seen.join(' | ') || 'semmi'}`);
    },
    // a lépés végén: nem maradt váratlan hibaüzenet
    async noErrorToasts() {
      await ctx.watchToasts();
      const list = await page.evaluate(() => window.__toasts.splice(0));
      const errs = list.filter(t => t.kind === 'err');
      if (errs.length) throw new Error('váratlan hibaüzenet: ' + errs.map(t => t.text).join(' | '));
    },
    async api(p, body) {
      return page.evaluate(([p, body]) => api(p, body), [p, body || {}]);
    },
    async clickButton(name, scope) {
      await (scope || page).getByRole('button', { name, exact: typeof name === 'string' }).first().click();
    },
    async previewText() {
      const f = page.frameLocator('.pv-frame iframe, #pvFrame, .preview iframe').first();
      return f.locator('body').innerText();
    },
    // egy ideig figyeli, hogy a feltétel végig igaz marad (pl. nem indul el még egy küldés)
    async stays(fn, ms = 1500) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { assert.ok(await fn(), 'a feltétel megváltozott'); await page.waitForTimeout(100); }
    },
    // a Küldés lépés műveletei
    send: {
      pane: () => page.locator('.pane[data-pane="kuldes"]'),
      mode: re => page.locator('.pane[data-pane="kuldes"]').getByRole('radio', { name: re }).check(),
      campaign: name => page.locator('.pane[data-pane="kuldes"] input[placeholder^="partnerbrief-"]').fill(name),
      button: () => page.locator('#pmActions').getByRole('button', { name: /Küldés|Validálás indítása/ }),
      checkButton: () => page.locator('#pmActions').getByRole('button', { name: 'Ellenőrzés' }),
      // ellenőrzés; visszaadja a terv számait
      async check() {
        await page.evaluate(() => { window.__pmc = S.pmCheck; });
        await self.send.checkButton().click();
        await page.waitForFunction(() => S.pmCheck && S.pmCheck !== window.__pmc && S.pmCheck.sig === pmSig() && !S.pmBusy, null, { timeout: 30000 });
        return page.evaluate(() => ({ n: S.pmCheck.r.plan.recipients, already: S.pmCheck.r.plan.alreadySent, ok: S.pmCheck.r.ok, text: document.querySelector('#pmCheck').innerText }));
      },
      // küldés (élesnél a számmal megerősítve); visszatér, amint elindult
      async start(n) {
        await page.evaluate(() => { window.__pj = S.pmJob; });
        await self.send.button().click();
        if (n != null) {
          await self.modal().locator('input').fill(String(n));
          await self.modal().getByRole('button', { name: 'Küldés' }).click();
        }
        await page.waitForFunction(() => S.pmJob && S.pmJob !== window.__pj, null, { timeout: 15000 });
      },
      async done(timeout = 60000) {
        await page.waitForFunction(() => S.pmJob && !S.pmJob.running && !S.pmBusy, null, { timeout });
        await page.locator('#pmJob .card-title').filter({ hasText: /Kész|Megállt|Megszakítva/ }).waitFor();
        return page.locator('#pmJob').innerText();
      },
    },
    async waitFor(fn, arg, timeout = 15000) { return page.waitForFunction(fn, arg, { timeout }); },
  };
  return self;
}

module.exports = h;
