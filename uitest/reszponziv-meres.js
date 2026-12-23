// A mérőoldal böngészőben futó része (Chrome, Edge, Firefox): minden levelet keretbe tölt, végigméri az
// összes szélességen, és az eredményt visszaküldi a tesztnek. Csak szabványos DOM-ot használ.
/* eslint-env browser */
'use strict';
(async () => {
  const { jobs, widths, parallel } = await (await fetch('/feladatok')).json();
  const out = [];

  function visibleText(d) {
    const w = d.createTreeWalker(d.body, 4), list = [];
    for (let n; (n = w.nextNode());) {
      if (!n.data.trim() || n.parentElement.closest('style,script,title')) continue;
      const cs = d.defaultView.getComputedStyle(n.parentElement);
      if (n.parentElement.closest('[style*="max-height:0"]')) continue; // rejtett előnézeti szöveg
      list.push([n, cs]);
    }
    return list;
  }

  function measure(d, W, job, texts) {
    const bad = [];
    const add = (t, s) => { if (bad.length < 40) bad.push([t, String(s).trim().slice(0, 60)]); };
    const doc = Math.max(d.documentElement.scrollWidth, d.body.scrollWidth);
    if (doc > W + 1) add('kilóg', `${doc} px`);
    for (const e of d.body.querySelectorAll('*')) {
      if (e.closest('[style*="max-height:0"]')) continue;
      const r = e.getBoundingClientRect();
      if (r.width && r.height && (r.right > W + 1 || r.left < -1)) { add('kilógó elem', `${e.tagName}.${e.className} ${(e.textContent || e.alt || '').trim()}`); break; }
    }
    const wrap = d.querySelector('.wrap');
    if (wrap) { const r = wrap.getBoundingClientRect(); if (Math.abs(r.left - (W - r.right)) > 2) add('nem középen', `${Math.round(r.left)} / ${Math.round(W - r.right)}`); }
    const boxes = [];
    for (const [n, cs] of texts) {
      const range = d.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (!r.width) continue;
      const fs = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight);
      // soronként, a betűk tényleges magasságával (a sordoboz nagyobb a betűnél, az összeérhet)
      for (const q of range.getClientRects()) if (q.width > 1) { const mid = (q.top + q.bottom) / 2; boxes.push([{ left: q.left, right: q.right, top: mid - fs * 0.36, bottom: mid + fs * 0.36 }, n]); }
      if (fs < 11) add('apró betű', `${fs} px ${n.data}`);
      if (range.getClientRects().length > 1 && lh && fs > lh * 1.2) add('egymásra csúszó sorok', n.data);
      const cell = n.parentElement.closest('td,div').getBoundingClientRect();
      if (n.data.trim().length > 20 && cell.width < 90) add('túl keskeny oszlop', `${Math.round(cell.width)} px ${n.data}`);
      if (job.content !== 'hosszu' && r.height > lh * 1.5) {
        const re = /[^\s\-–—/@.]{4,}/g; // egy szó nem törhet ketté (elválasztójelnél, e-mail-címben igen)
        if (!n.data.includes('@')) for (let m; (m = re.exec(n.data));) {
          range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
          const rs = [...range.getClientRects()].filter(x => x.width > 0.5);
          if (rs.length > 1 && Math.abs(rs[0].top - rs[rs.length - 1].top) > 4) add('szó közepén tör', m[0]);
        }
      }
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const [a, n] = boxes[i], [b, m] = boxes[j];
      if (n === m || a.top > b.bottom || b.top > a.bottom) continue;
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 3 && y > 3) add('egymást fedő szöveg', `${n.data.trim().slice(0, 25)} / ${m.data.trim().slice(0, 25)}`);
    }
    if (job.client !== 'kepnelkul') for (const im of d.images) {
      if (d.defaultView.getComputedStyle(im.closest('td,div')).display === 'none' || !im.getClientRects().length) continue; // szándékosan elrejtett dísz (v9 bélyegző telefonon)
      const r = im.getBoundingClientRect();
      if (!im.naturalWidth) { add('hiányzó kép', im.src); continue; }
      if (!r.width) { add('nem látszó kép', im.alt); continue; }
      if (Math.abs(r.width / r.height / (im.naturalWidth / im.naturalHeight) - 1) > 0.04) add('torz kép', `${im.src.split('/').pop()} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    for (const a of d.querySelectorAll('a')) {
      if (d.defaultView.getComputedStyle(a).display !== 'block' || a.querySelector('img') || !a.textContent.trim()) continue;
      const r = a.parentElement.getBoundingClientRect();
      if (r.height < 38) add('alacsony gomb', `${Math.round(r.height)} px ${a.textContent}`);
    }
    // terméktéglák: soronként hány, és nem maradhat keskeny tégla széles üres hely mellett
    const rows = new Map();
    for (const t of d.querySelectorAll('.tile')) { const r = t.getBoundingClientRect(), k = Math.round(r.top); rows.set(k, (rows.get(k) || 0) + 1); }
    return { bad, perRow: rows.size ? Math.max(...rows.values()) : 0, height: d.documentElement.scrollHeight };
  }

  async function worker(queue) {
    const fr = document.createElement('iframe');
    fr.style.cssText = 'position:absolute;left:0;top:0;border:0;height:12000px';
    document.body.append(fr);
    for (let job; (job = queue.shift());) {
      fr.style.width = '600px';
      await new Promise(r => { fr.onload = r; fr.src = '/level/' + job.id; });
      const d = fr.contentDocument;
      if (d.fonts && d.fonts.ready) await d.fonts.ready;
      const texts = visibleText(d);
      for (const W of widths) {
        fr.style.width = W + 'px';
        void d.body.offsetWidth;
        out.push(Object.assign({ id: job.id, W }, measure(d, W, job, texts)));
      }
    }
    fr.remove();
  }
  try {
    const queue = jobs.slice();
    await Promise.all(Array.from({ length: parallel }, () => worker(queue)));
    await fetch('/eredmeny', { method: 'POST', body: JSON.stringify({ ok: true, agent: navigator.userAgent, out }) });
  } catch (e) {
    await fetch('/eredmeny', { method: 'POST', body: JSON.stringify({ ok: false, error: String((e && e.stack) || e) }) });
  }
})();
