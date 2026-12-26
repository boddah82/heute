// Browser-Test (Playwright): 🎧 Geschichte zum Mitsprechen (26.12.2026).
// Kapitel in Stücken (≤ 3 Sätze): nachsprechen → deutscher Hinweis → frei erzählen → ab Stück 2 alles von vorn.
// Fortschritt bleibt am Kapitel; beim Weitermachen erst „Kurz zurück“; ganz geschafft = Schritt Nacherzählen erledigt.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
const fail = m => { console.log('FEHLER:', m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    window.__said = []; window.__rec = [];
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => [{ name: 'it', lang: 'it-IT' }, { name: 'de', lang: 'de-DE' }], cancel() {},
      speak(u) { __said.push((u.lang || '').slice(0, 2) + ': ' + u.text); setTimeout(() => u.onend && u.onend(), 10); } } });
    // Mikro: sagt nach dem Piep etwas (oder „stopp“, wenn __stopAt erreicht)
    window.SpeechRecognition = window.webkitSpeechRecognition = function () {
      const r = this; let ab = false;
      r.start = () => setTimeout(() => {
        if (ab) return;
        r.onaudiostart && r.onaudiostart();
        setTimeout(() => {
          if (ab) return;
          // pro Aufforderung nur einmal antworten (driveListen startet das Mikro nach dem Ergebnis neu)
          const q = s => (document.querySelector(s) || {}).textContent || '';
          const key = q('#ch-phase') + '|' + q('#ch-text') + '|' + q('#ch-de');
          if (key === window.__lastKey) { setTimeout(() => !ab && r.onend && r.onend(), 3000); return; }
          window.__lastKey = key;
          __rec.push(q('#ch-phase'));
          const v = window.__stopAt && __rec.length >= __stopAt ? 'stopp' : 'ciao';
          r.onspeechstart && r.onspeechstart();
          r.onresult && r.onresult({ results: [Object.assign([{ transcript: v }], { isFinal: true })] });
          setTimeout(() => !ab && r.onend && r.onend(), 30);
        }, 60);
      }, 20);
      r.stop = r.abort = () => { ab = true; setTimeout(() => r.onend && r.onend(), 20); };
    };
  });
  await p.goto(URL);
  await p.evaluate(() => {
    const S = (t, de) => ({ t, de, words: [] });
    state.books = [{ id: 'b1', title: 'Luigi', theme: 'x', len: 150, ts: Date.now(), chapters: [{ n: 1, title: 'Luigi e Mario', readTs: Date.now(), questions: [], lookups: [], sentences: [
      S('Luigi ha diciannove anni.', 'Luigi ist neunzehn.'), S('Visita Mario.', 'Er besucht Mario.'), S('Mario è solo e triste.', 'Mario ist allein und traurig.'),
      S('Luigi ascolta le sue storie.', 'Luigi hört seine Geschichten.'), S('Giocano a carte.', 'Sie spielen Karten.')] }] }];
    persist();
  });
  await p.goto(URL + '#home');
  const home = await p.textContent('#home-chain').catch(() => '');
  console.log('Startseite:', home.replace(/\s+/g, ' ').trim());
  if (!/mitsprechen/i.test(home)) fail('Kein Mitsprechen auf der Startseite');
  await p.goto(URL + '#read/b1~1~retell');
  if (!(await p.$('#rt-chain'))) fail('Kein Mitsprechen beim Nacherzählen');
  await p.goto(URL + '#drive');
  if (!(await p.$('[data-go="#read/b1~1~chain"]'))) fail('Kein Geschichte-Knopf im Auto-Modus');

  // 1) Start, nach Stück 1 per „stopp“ aufhören → Fortschritt k=1
  await p.goto(URL + '#read/b1~1~chain');
  console.log('Phase:', await p.textContent('#ch-phase'));
  await p.evaluate(() => { window.__stopAt = 8; }); // 3 nachsprechen + 3 Hinweis + 1 frei = 7 → 8. ist im Stück 2
  await p.click('#ch-start');
  await p.waitForSelector('#ch-start:not([hidden])', { timeout: 60000 });
  const r1 = await p.evaluate(() => ({ chain: books()[0].chapters[0].chain, rec: __rec.slice(), said: __said.slice() }));
  console.log('Mikro-Phasen:', r1.rec.join(' / '));
  console.log('Fortschritt:', JSON.stringify(r1.chain));
  if (!r1.chain || r1.chain.k !== 1) fail('Fortschritt nicht bei Stück 2 gespeichert');
  const iDe = r1.said.indexOf('de: Luigi ist neunzehn.'), iIt = r1.said.indexOf('it: Luigi ha diciannove anni.');
  if (!(iDe >= 0 && iIt > iDe)) fail('Nicht erst Deutsch, dann Italienisch: ' + r1.said.slice(0, 6).join(' / '));
  if (!r1.rec[0].includes('① Sprich nach') || !r1.rec[3].includes('② Sag es selbst') || !r1.rec[6].includes('③ Erzähl')) fail('Reihenfolge der Schritte falsch');
  if (!r1.said.includes('de: Jetzt du. Erzähl dieses Stück.')) fail('Kein freies Erzählen');
  console.log('Anzeige danach:', await p.textContent('#ch-phase'));

  // 2) Weitermachen: erst „Kurz zurück“ + Bisheriges, dann Stück 2 bis zum Ende
  await p.evaluate(() => { window.__stopAt = 0; window.__lastKey = ''; __said.length = 0; __rec.length = 0; });
  await p.click('#ch-start');
  await p.waitForSelector('#ch-done', { timeout: 90000 });
  const r2 = await p.evaluate(() => ({ ch: books()[0].chapters[0], said: __said.slice(), rec: __rec.slice() }));
  console.log('Weiter:', r2.said.slice(0, 5).join(' / '));
  console.log('Mikro-Phasen:', r2.rec.join(' / '));
  if (!/Kurz zurück/.test(r2.said[0] || '')) fail('Kein „Kurz zurück“ beim Weitermachen');
  if (!r2.said.includes('it: Mario è solo e triste.')) fail('Bisheriges nicht angehört');
  if (!r2.said.includes('de: Und jetzt alles von Anfang an.')) fail('Nicht von vorn erzählt');
  if (!(r2.ch.chain && r2.ch.chain.runs === 1 && r2.ch.chain.k === 0)) fail('Nicht als geschafft gespeichert: ' + JSON.stringify(r2.ch.chain));
  if (!(r2.ch.retell && r2.ch.retell.ok)) fail('Schritt Nacherzählen nicht erledigt');
  console.log('Ende:', (await p.textContent('#ch-done')).replace(/\s+/g, ' ').trim().slice(0, 120));
  await p.screenshot({ path: process.env.S + '/mitsprechen.png' });
  errs.forEach(fail);
  await b.close();
  console.log(process.exitCode ? 'Mitsprechen: FEHLER' : 'Mitsprechen: ok');
})();
