// A csoportok gyors előkészítése: ugyanazok a kérések, amelyeket a felület küld (a felületről a
// 02-partnerek és a 04-termekek forgatókönyv próbálja végig), majd a lap újratöltése.
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { B2B_TOKENS, PM_TOKEN } = require('./lib');

// opts: groups = letöltendő célcsoportok, load = a betöltött célcsoport (alapból az első), filter = halmazszűrő,
// products = ennyi termék a cikktörzsből (0 = nincs termék, nélküle a mintatermékek), assets = a képtár webcíme,
// postmark = token és tesztcím beállítása, tab = a megnyíló lépés
module.exports = async (ctx, opts) => {
  const { page, runner, fakes, work } = ctx;
  await runner.step('Előkészítés: források, partnerhalmaz, cikktörzs, kimeneti mappa', async () => {
    const out = path.join(work, 'kimenet');
    fs.mkdirSync(out, { recursive: true });
    const groups = opts.groups || [];
    await page.evaluate(async a => {
      const urls = {};
      for (const c of S.feedCountries) urls[c.code] = `${a.base}/feed/termekadatok_${c.code}.xml`;
      S.state.feed = Object.assign({}, S.state.feed, { urls, url: urls.hu });
      S.state.content['assets.base'] = a.assets;
      S.state.output.dir = a.out;
      if (!a.sample) { // a mintaszöveg-őrt a 24-mintaor próbálja; a többi teszt a mintatartalommal küld
        S.state.content['meta.sampleOk'] = S.fields.filter(f => !['hirelem', 'bejelentes', 'akcio', 'tajekoztato'].includes(f.group)).map(f => f.key).concat('products').join(',');
        S.state.content['footer.address'] = '1234 Minta, Fő u. 1. · 01-09-000000 · 00000000-2-00';
      }
      await syncNow();
      if (a.src) await api('/api/b2b/sources', { text: a.src });
      for (const g of a.groups) {
        const r = await api('/api/b2b/sync', { group: g });
        if (r.failed) throw new Error(r.failed);
      }
      if (a.load) await api('/api/b2b/load', { group: a.load, filter: a.filter, name: '' });
      if (a.products != null) {
        await api('/api/feed/refresh', { force: true });
        let st;
        do { await new Promise(r => setTimeout(r, 100)); st = await api('/api/feed/status'); } while (st.loading);
        const found = a.products ? (await api('/api/feed/search', { q: 'kamasaki', limit: a.products })).results : [];
        S.state.products = found.length ? (await api('/api/feed/products', { codes: found.map(p => p.code), options: S.state.feed })).products : [];
        await syncNow();
      }
      if (a.pm) await api('/api/postmark/settings/save', { liveToken: a.pm, sandboxToken: '', settings: Object.assign((await api('/api/postmark/settings')).settings, { internal_test_addresses: ['teszt@energofish.hu'] }) });
      await new Promise(r => setTimeout(r, 900)); // a program késleltetve ment
      if (a.tab) ls('tab', a.tab);
    }, { base: fakes.base, assets: opts.assets || fakes.base + '/kepek', out, groups, load: opts.load === undefined ? groups[0] : opts.load, filter: opts.filter || {},
      sample: !!opts.sample, src: groups.map(g => `${g.replace('_', ' ')}: ${fakes.base}/export.json?group=${g}&action=export&token=${B2B_TOKENS[g]}`).join('\n'),
      products: opts.products, pm: opts.postmark ? PM_TOKEN : '', tab: opts.tab || '' });
    await ctx.open();
    const got = await page.evaluate(() => ({ partners: S.excel ? S.excel.partners.length : 0, products: S.state.products.length }));
    if (groups.length && opts.load !== null) assert.ok(got.partners > 0, 'nincs betöltött partner');
    if (opts.products != null) assert.strictEqual(got.products, opts.products, 'termékek száma');
  });
};
