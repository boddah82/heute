// Browser-Test (Playwright): Google-Stimme auch für Wörter und Sätze (24.12.2026), simuliert.
// Auto-Modus mit Schlüssel: Italienisch per Google-Ton, Deutsch per Handy-Stimme; Ton gespeichert; Fallback bei falschem Schlüssel und bei zu langsamer Antwort.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const fail = m => { console.log('FEHLER:', m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
  const synth = []; let delay = 0;
  const seedState = t => ({
    words: [{ id: 'u:1', t: 'la mela', d: 'der Apfel', ts: 1 }],
    islands: [{ id: 'i1', title: 'T', ts: 1, sentences: [{ id: 's:1', t: 'Ho 40 anni.', d: 'Ich bin vierzig.', ts: 1 }] }],
    srs: { 'u:1': { iv: 2, ef: 2.5, reps: 2, lapses: 0, due: t - 2 }, 's:1': { iv: 2, ef: 2.5, reps: 2, lapses: 0, due: t - 1 } },
    log: {},
  });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('https://texttospeech.googleapis.com/**', async route => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    if (r.headers()['x-goog-api-key'] !== 'AIza-test') return route.fulfill({ status: 400, headers: H, body: JSON.stringify({ error: { message: 'API key not valid.' } }) });
    if (r.url().includes('/voices')) return route.fulfill({ status: 200, headers: H, body: JSON.stringify({ voices: [
      { name: 'it-IT-Chirp3-HD-Charon', ssmlGender: 'MALE', languageCodes: ['it-IT'] }, { name: 'it-IT-Chirp3-HD-Kore', ssmlGender: 'FEMALE', languageCodes: ['it-IT'] }] }) });
    const req = JSON.parse(r.postData()); synth.push(req.voice.name.replace('it-IT-Chirp3-HD-', '') + ': ' + req.input.text);
    if (delay) await new Promise(res => setTimeout(res, delay));
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ audioContent: 'AAAA' }) });
  });
  const page = async (script, gkey) => {
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(({ script, seed, gkey }) => {
    localStorage.setItem('sl.settings', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('sl.settings') || '{}'), { driveNew: false }))); // ohne neue Wörter (eigener Test 56)
      window.__said = []; window.__played = [];
      window.SpeechSynthesisUtterance = function (t) { this.text = t; };
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
        getVoices: () => [{ name: 'it', lang: 'it-IT' }, { name: 'de', lang: 'de-DE' }], cancel() {},
        speak(u) { __said.push(u.lang + ': ' + u.text); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 10); } } });
      // <audio> nachbauen: spielt kurz und meldet „fertig“
      window.Audio = function (src) {
        const a = this; a.src = src; a.paused = true;
        a.play = () => { a.paused = false; if (/audio\/mpeg/.test(src)) __played.push(src.slice(-4)); setTimeout(() => { a.onplaying && a.onplaying(); setTimeout(() => { if (!a.paused) { a.paused = true; a.onended && a.onended(); } }, 30); }, 5); return Promise.resolve(); };
        a.pause = () => { if (!a.paused) { a.paused = true; a.onpause && a.onpause(); } };
      };
      window.__script = script;
      window.SpeechRecognition = window.webkitSpeechRecognition = function () {
        const r = this;
        r.start = () => setTimeout(() => {
          const rating = __script.rate && (document.querySelector('#dv-phase') || {}).textContent === 'Richtig oder falsch?';
          const q = (rating ? __script.rate : __script[r.lang]) || [];
          const v = q.length ? q.shift() : '';
          if (v) r.onresult && r.onresult({ results: [[{ transcript: v }]] });
          setTimeout(() => r.onend && r.onend(), 200);
        }, 20);
        r.stop = r.abort = () => {};
      };
      const t = Math.floor(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 86400000);
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('sl.data.it', JSON.stringify(eval('(' + seed + ')')(t)));
        localStorage.setItem('sl.talkcfg', JSON.stringify(gkey ? { gkey } : {}));
      }
    }, { script, seed: seedState.toString(), gkey });
    await p.goto('http://localhost:8765/#home');
    await p.waitForTimeout(300);
    return { p, errs };
  };
  const finish = p => p.waitForFunction(() => /Fertig|Beendet/.test((document.querySelector('#dv-phase') || {}).textContent || ''), null, { timeout: 90000 });

  // 1) Auto-Modus mit Schlüssel
  {
    const { p, errs } = await page({ 'it-IT': ['la mela', 'ho quaranta anni'], 'de-DE': ['gewusst', 'gewusst'] }, 'AIza-test');
    await p.goto('http://localhost:8765/#drive');
    await p.click('#dv-start');
    await finish(p);
    const said = await p.evaluate(() => __said), played = await p.evaluate(() => __played);
    console.log('Google:', JSON.stringify(synth), '| Handy:', JSON.stringify(said), '| abgespielt:', played.length);
    if (!synth.includes('Charon: la mela') || !synth.includes('Charon: Ho quaranta anni.')) fail('Italienisch nicht per Google');
    if (said.some(x => x.startsWith('it-IT'))) fail('Italienisch trotzdem mit Handy-Stimme');
    if (!said.includes('de-DE: der Apfel')) fail('Deutsch nicht mit Handy-Stimme');
    if (played.length < 2) fail('Google-Ton nicht abgespielt');
    console.log('Zeichen diesen Monat:', await p.evaluate(() => gttsChars()));
    // 2) nochmal vorlesen: aus dem Speicher, kein neuer Abruf
    const n = synth.length;
    await p.evaluate(() => new Promise(res => speak('la mela', { onend: res })));
    if (synth.length !== n) fail('Wort erneut abgerufen');
    console.log('2. Mal neue Abrufe:', synth.length - n);
    // 3) zu langsam → diesmal Handy-Stimme, Ton lädt weiter und ist beim nächsten Mal da
    delay = 4000;
    await p.evaluate(() => { __said.length = 0; return new Promise(res => speak('il cane', { onend: res })); });
    console.log('langsam, Handy:', JSON.stringify(await p.evaluate(() => __said)));
    if (!(await p.evaluate(() => __said)).includes('it-IT: il cane')) fail('Kein Fallback bei langsamer Antwort');
    await p.waitForTimeout(2500); delay = 0;
    const m = synth.length;
    await p.evaluate(() => { __said.length = 0; return new Promise(res => speak('il cane', { onend: res })); });
    if (synth.length !== m || (await p.evaluate(() => __said)).length) fail('Langsamer Ton nicht gespeichert');
    errs.forEach(fail);
    await p.close();
  }
  // 4) falscher Schlüssel → Handy-Stimme + einmalige Meldung
  {
    const { p, errs } = await page({}, 'falsch');
    await p.evaluate(() => new Promise(res => speak('buongiorno', { onend: res })));
    await p.evaluate(() => new Promise(res => speak('grazie', { onend: res })));
    const said = await p.evaluate(() => __said);
    const toast = await p.evaluate(() => document.body.textContent.includes('Handy-Stimme'));
    console.log('falscher Schlüssel, Handy:', JSON.stringify(said), '| Meldung:', toast);
    if (!said.includes('it-IT: buongiorno') || !said.includes('it-IT: grazie')) fail('Kein Fallback bei falschem Schlüssel');
    if (!toast) fail('Keine Meldung');
    errs.forEach(fail);
    await p.close();
  }
  // 5) ohne Schlüssel: wie bisher
  {
    const { p, errs } = await page({}, '');
    const before = synth.length;
    await p.evaluate(() => new Promise(res => speak('ciao', { onend: res })));
    if (synth.length !== before || !(await p.evaluate(() => __said)).includes('it-IT: ciao')) fail('Ohne Schlüssel nicht Handy-Stimme');
    errs.forEach(fail);
    await p.close();
  }
  console.log(process.exitCode ? 'NICHT OK' : 'OK');
  await b.close();
})();
