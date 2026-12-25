// Browser-Test (Playwright): mehr neue Karten (25.12.2026).
// 1) Auto-Modus sagt neue Wörter erst vor, fragt sie später ab und macht danach mit neuen Wörtern weiter.
// 2) Zeitfenster zählt ab dem Piep: Mikro startet spät (Bluetooth), Antwort 2,5 s nach dem Piep zählt noch.
// 3) Wörter → Abfragen: nichts fällig → freiwilliges Häppchen mit neuen Wörtern.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const fail = m => { console.log('FEHLER:', m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = async (cfg, srsFn) => {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(({ cfg, srsFn }) => {
      window.__said = []; window.__beeps = 0;
      window.SpeechSynthesisUtterance = function (t) { this.text = t; };
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
        getVoices: () => [{ name: 'it', lang: 'it-IT' }, { name: 'de', lang: 'de-DE' }], cancel() {},
        speak(u) { __said.push(u.lang + ': ' + u.text); setTimeout(() => u.onend && u.onend(), 10); } } });
      window.__cfg = cfg;
      // Mikro: onaudiostart nach audioMs (dann Piep), Sprechen nach talkMs ab Piep
      window.SpeechRecognition = window.webkitSpeechRecognition = function () {
        const r = this;
        let ab = false;
        r.start = () => setTimeout(() => {
          if (ab) return;
          r.onaudiostart && r.onaudiostart();
          const rating = (document.querySelector('#dv-phase') || {}).textContent === 'Richtig oder falsch?';
          const v = rating ? __cfg.rate : __cfg.answer;
          setTimeout(() => {
            if (ab) return;
            if (v) { r.onspeechstart && r.onspeechstart(); setTimeout(() => { if (!ab) r.onresult && r.onresult({ results: [Object.assign([{ transcript: v }], { isFinal: true })] }); setTimeout(() => !ab && r.onend && r.onend(), 100); }, 300); }
            else setTimeout(() => !ab && r.onend && r.onend(), 4000);
          }, __cfg.talkMs || 50);
        }, __cfg.audioMs || 20);
        r.stop = r.abort = () => { ab = true; setTimeout(() => r.onend && r.onend(), 50); };
      };
      const t = Math.floor(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 86400000);
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('sl.data.it', JSON.stringify({ words: [{ id: 'u:1', t: 'la mela', d: 'der Apfel', ts: 1 }], islands: [], srs: eval('(' + srsFn + ')')(t), log: __cfg.left !== undefined ? { [t]: { sec: {}, newWords: 30 - __cfg.left, newSent: 0, reviews: 0, extraNew: 0 } } : {} }));
      }
    }, { cfg, srsFn });
    await p.goto('http://localhost:8765/#home');
    await p.waitForTimeout(300);
    return { p, errs };
  };

  // 1) Neue Wörter im Auto-Modus
  {
    const { p, errs } = await page({ answer: 'boh', rate: 'richtig', left: 2 }, "t => ({ 'u:1': { iv: 2, ef: 2.5, reps: 2, lapses: 0, due: t - 1 } })");
    const meta = await p.textContent('a[href="#drive"] .meta');
    if (!/neue Wörter/.test(meta)) fail('Startseite ohne neue Wörter: ' + meta);
    await p.goto('http://localhost:8765/#drive');
    const phase = await p.textContent('#dv-phase');
    if (!/neue Wörter/.test(phase)) fail('Auto-Modus ohne neue Wörter: ' + phase);
    await p.click('#dv-start');
    await p.waitForFunction(() => __said.some(x => /Weiter mit \d+ neuen Wörtern/.test(x)), null, { timeout: 120000 }).catch(() => {});
    const r = await p.evaluate(() => {
      const intro = __said.findIndex(x => x.startsWith('de-DE: Neues Wort.'));
      const de = intro >= 0 ? __said[intro].replace('de-DE: Neues Wort. ', '').replace(/\.$/, '') : '';
      const asked = __said.slice(intro + 1).filter(x => x === 'de-DE: ' + de).length;
      const l = state.log[today()];
      return { first: __said[0], intro, de, asked, cont: __said.some(x => /Weiter mit \d+ neuen Wörtern/.test(x)), newWords: l.newWords, started: Object.keys(state.srs).length };
    });
    console.log('Auto neu:', JSON.stringify(r));
    if (!/Karten\.$/.test(r.first) || /Piep/.test(r.first)) fail('Ansage am Anfang zu lang: ' + r.first);
    if (r.intro < 0) fail('Neues Wort nicht vorgesagt');
    if (r.asked < 1) fail('Neues Wort nicht abgefragt');
    if (!r.cont) fail('Nach dem Fälligen nicht weiter mit neuen Wörtern');
    if (!(r.newWords >= 1) || r.started < 3) fail('Neue Wörter nicht ins Training: ' + JSON.stringify(r));
    await p.click('#dv-end');
    errs.forEach(fail);
    await p.close();
  }
  // 1b) Abgeschaltet: nur Fälliges
  {
    const { p, errs } = await page({ answer: 'la mela', rate: 'richtig' }, "t => ({ 'u:1': { iv: 2, ef: 2.5, reps: 2, lapses: 0, due: t - 1 } })");
    await p.goto('http://localhost:8765/#drive');
    await p.uncheck('#dv-new');
    await p.waitForTimeout(200);
    await p.click('#dv-start');
    await p.waitForFunction(() => /Fertig|Beendet/.test((document.querySelector('#dv-phase') || {}).textContent || ''), null, { timeout: 60000 });
    const said = await p.evaluate(() => __said);
    if (said.some(x => /Neues Wort/.test(x))) fail('Trotz Haken aus neue Wörter: ' + said.join(' / '));
    console.log('Ohne Neue:', said.join(' / '));
    errs.forEach(fail);
    await p.close();
  }
  // 2) Mikro startet 1,5 s spät, Bewertung kommt 2,5 s nach dem Piep → zählt
  {
    const { p, errs } = await page({ answer: 'la mela', rate: 'richtig', audioMs: 1500, talkMs: 2500 }, "t => ({ 'u:1': { iv: 2, ef: 2.5, reps: 2, lapses: 0, due: t - 1 } })");
    await p.goto('http://localhost:8765/#drive');
    await p.uncheck('#dv-new');
    await p.waitForTimeout(200);
    await p.click('#dv-start');
    await p.waitForFunction(() => /Fertig|Beendet/.test((document.querySelector('#dv-phase') || {}).textContent || ''), null, { timeout: 60000 });
    const c = await p.evaluate(() => state.srs['u:1']);
    console.log('Spät:', await p.textContent('#dv-text'), '| iv', c.iv);
    if (!(c.iv >= 3)) fail('Späte Bewertung nach dem Piep nicht angenommen: ' + JSON.stringify(c));
    errs.forEach(fail);
    await p.close();
  }
  // 3) Wörter → Abfragen ohne Fälliges, Tagesportion aufgebraucht → freiwilliges Häppchen mit neuen Wörtern
  {
    const { p, errs } = await page({}, "t => ({ 'u:1': { iv: 5, ef: 2.5, reps: 3, lapses: 0, due: t + 4 } })");
    await p.evaluate(() => { dayLog().newWords = 999; persist(); });
    await p.goto('http://localhost:8765/#vocab/recall');
    await p.waitForTimeout(300);
    const btn = await p.$('text=noch ein Häppchen mit neuen Wörtern');
    if (!btn) fail('Kein freiwilliges Häppchen, obwohl nichts fällig: ' + (await p.textContent('#pane')).slice(0, 200));
    else {
      await btn.click();
      await p.waitForTimeout(300);
      const head = await p.textContent('#pane');
      console.log('Häppchen:', head.slice(0, 80));
      if (!/Karte 1 von 15/.test(head)) fail('Häppchen nicht mit neuen Wörtern gefüllt: ' + head.slice(0, 120));
    }
    errs.forEach(fail);
    await p.close();
  }
  await b.close();
  console.log(process.exitCode ? 'Neue Karten: FEHLER' : 'Neue Karten: ok');
})();
