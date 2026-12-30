// Browser-Test (Playwright): 🍬 Häppchen (30.12.2026).
// Reihe aus data/haeppchen.js, je 4 Zeilen: nachsprechen → Hinweis → alle vier → Baustein → „Konntest du die vier sagen?“.
// Nein → dasselbe Häppchen nochmal (ohne Baustein), Ja → ✅ und weiter. Kein „alles von Anfang an“; beim Weitermachen
// nur das letzte Häppchen zum Aufwärmen. Dauerbrenner-Wortkarten ruhen, bis ihr Häppchen geschafft ist.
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
    window.__said = []; window.__rec = []; window.__answers = []; window.__stopAt = 0;
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => [{ name: 'it', lang: 'it-IT' }, { name: 'de', lang: 'de-DE' }], cancel() {},
      speak(u) { __said.push((u.lang || '').slice(0, 2) + ': ' + u.text); setTimeout(() => u.onend && u.onend(), 5); } } });
    window.SpeechRecognition = window.webkitSpeechRecognition = function () {
      const r = this; let ab = false;
      r.start = () => setTimeout(() => {
        if (ab) return;
        r.onaudiostart && r.onaudiostart();
        setTimeout(() => {
          if (ab) return;
          const q = s => (document.querySelector(s) || {}).textContent || '';
          const key = q('#ch-phase') + '|' + q('#ch-text') + '|' + q('#ch-de') + '|' + __said.length;
          if (key === window.__lastKey) { setTimeout(() => !ab && r.onend && r.onend(), 3000); return; }
          window.__lastKey = key;
          __rec.push(q('#ch-phase'));
          const rating = /Konntest/.test(q('#ch-phase'));
          const v = rating ? (__answers.shift() || 'ja') : __stopAt && __rec.length >= __stopAt ? 'stopp' : 'ciao';
          r.onspeechstart && r.onspeechstart();
          r.onresult && r.onresult({ results: [Object.assign([{ transcript: v }], { isFinal: true })] });
          setTimeout(() => !ab && r.onend && r.onend(), 30);
        }, 40);
      }, 15);
      r.stop = r.abort = () => { ab = true; setTimeout(() => r.onend && r.onend(), 15); };
    };
  });
  await p.goto(URL);
  // Dauerbrenner-Karten wie bei Ricky: lange fällig, oft „Nochmal“
  await p.evaluate(() => {
    const t = today();
    ['w:dovere', 'w:andare', 'w:chiamare', 'w:ciao'].forEach(id => { state.srs[id] = { iv: 1, ef: 1.3, reps: 2, lapses: 9, due: t - 40, ts: Date.now() }; });
    persist();
  });
  await p.goto(URL + '#home');
  const card = (await p.textContent('#bites').catch(() => '')).replace(/\s+/g, ' ').trim();
  console.log('Startseite:', card.slice(0, 120));
  if (!/La chiave/.test(card) || !/0 von 6/.test(card)) fail('Keine Häppchen-Karte oben auf der Startseite');
  const before = await p.evaluate(() => dueIds(isWordId));
  if (!before.includes('w:dovere')) fail('dovere vor dem Start nicht fällig');

  // 1) Häppchen 1: erst „nein“ → nochmal, dann „ja“ → geschafft; danach in Häppchen 2 per „stopp“ aufhören
  await p.click('#bites-go');
  await p.waitForSelector('#ch-start');
  console.log('Phase:', await p.textContent('#ch-phase'));
  const mid = await p.evaluate(() => dueIds(isWordId));
  if (mid.includes('w:dovere') || mid.includes('w:chiamare')) fail('Dauerbrenner ruhen nicht: ' + mid.join(','));
  if (!mid.includes('w:ciao')) fail('Andere Karten ruhen fälschlich');
  await p.evaluate(() => { __answers.push('nein', 'ja'); window.__stopAt = 0; });
  // „stopp“ beim ersten Nachsprechen von Häppchen 2: H1 2× (4+4+1 = 9 Mikro + 3 Baustein beim 1. Mal + 2 Fragen) → ab 24 sicher in H2
  await p.evaluate(() => { window.__stopAt = 24; });
  await p.click('#ch-start');
  await p.waitForSelector('#ch-start:not([hidden])', { timeout: 120000 });
  const r1 = await p.evaluate(() => { const bk = books().find(x => x.bites); return { chain: bk.chapters[0].chain, said: __said.slice(), rec: __rec.slice(), due: dueIds(isWordId), dov: state.srs['w:dovere'].due - today() }; });
  console.log('Mikro-Phasen:', r1.rec.join(' / '));
  console.log('Fortschritt:', JSON.stringify(r1.chain));
  if (!(r1.chain.ok && r1.chain.ok[0] && r1.chain.k === 1)) fail('Häppchen 1 nicht als geschafft gespeichert');
  if (!r1.said.includes('de: Kein Problem. Wir machen es nochmal.')) fail('Nach „nein“ nicht wiederholt');
  if (r1.said.filter(x => x.startsWith('de: Jetzt baust du um.')).length !== 1) fail('Baustein nicht genau einmal');
  if (!r1.said.includes('it: Devo lavorare.')) fail('Baustein-Beispiel nicht vorgelesen');
  if (r1.said.some(x => /von Anfang an/.test(x))) fail('Wieder „alles von Anfang an“');
  if (!r1.rec.some(x => /Alle vier Zeilen/.test(x))) fail('Kein Schritt „alle vier Zeilen“');
  if (r1.dov < 3) fail('dovere kommt nicht erst in 3 Tagen wieder: ' + r1.dov);
  if (r1.due.includes('w:dovere') || r1.due.includes('w:chiamare')) fail('Ruhen nach dem Häppchen falsch');
  console.log('Anzeige danach:', (await p.textContent('#ch-phase')).trim(), '|', (await p.textContent('#ch-bites')).replace(/\s+/g, ' '));

  // 2) Weitermachen: nur das letzte Häppchen zum Aufwärmen, dann Häppchen 2
  await p.evaluate(() => { window.__stopAt = 8; window.__lastKey = ''; __said.length = 0; __rec.length = 0; });
  await p.click('#ch-start');
  await p.waitForSelector('#ch-start:not([hidden])', { timeout: 90000 });
  const r2 = await p.evaluate(() => ({ said: __said.slice(), rec: __rec.slice() }));
  console.log('Weiter:', r2.said.slice(0, 8).join(' / '));
  if (!/Kurz zurück\. Das letzte Häppchen/.test(r2.said[0] || '')) fail('Kein Aufwärmen mit dem letzten Häppchen');
  if (!r2.said.includes('it: Niente. È tardi.')) fail('Letztes Häppchen nicht angehört');
  if (!r2.said.some(x => /Häppchen 2/.test(x))) fail('Häppchen 2 nicht begonnen');
  await p.screenshot({ path: process.env.S + '/haeppchen.png' });

  // 3) Startseite: 1 von 6, Geschichten-Liste ohne Häppchen-Buch
  await p.goto(URL + '#home');
  const card2 = (await p.textContent('#bites')).replace(/\s+/g, ' ');
  if (!/1 von 6/.test(card2)) fail('Startseite zählt nicht mit: ' + card2.slice(0, 80));
  await p.screenshot({ path: process.env.S + '/haeppchen-start.png' });
  await p.goto(URL + '#read');
  if (/🍬/.test(await p.textContent('#view').catch(() => ''))) fail('Häppchen-Buch in der Geschichten-Liste');
  errs.forEach(fail);
  await b.close();
  console.log(process.exitCode ? 'Häppchen: FEHLER' : 'Häppchen: ok');
})();
