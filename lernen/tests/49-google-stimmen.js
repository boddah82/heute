// Browser-Test (Playwright): Vorlesen mit Google-Stimmen (simuliert): Erzähler + eigene Stimme pro Person, alte Kapitel einmal zuordnen, Ton gespeichert, Fallback ohne Schlüssel.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { const s = JSON.parse(localStorage.getItem('sl.settings') || '{}'); s.probe = false; localStorage.setItem('sl.settings', JSON.stringify(s)); }); // Hör-Probe (Test 62) hier aus
  const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
  const claude = [], synth = []; let voiceList = 0;
  await ctx.route('https://api.anthropic.com/**', async route => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const req = JSON.parse(r.postData()); claude.push(req);
    const data = { cast: [{ name: 'Marco', g: 'm' }, { name: 'Giulia', g: 'f' }], lines: [{ i: 1, sp: 'Marco' }, { i: 2, sp: 'Giulia' }] };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: req.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 50 } }) });
  });
  // kurzes, gültiges MP3 gibt es hier nicht – leere Antwort reicht, <audio> meldet Fehler und es geht weiter
  await ctx.route('https://texttospeech.googleapis.com/**', async route => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    if (r.headers()['x-goog-api-key'] !== 'AIza-test') return route.fulfill({ status: 400, headers: H, body: JSON.stringify({ error: { message: 'API key not valid.' } }) });
    if (r.url().includes('/voices')) { voiceList++; return route.fulfill({ status: 200, headers: H, body: JSON.stringify({ voices: [
      { name: 'it-IT-Chirp3-HD-Charon', ssmlGender: 'MALE', languageCodes: ['it-IT'] }, { name: 'it-IT-Chirp3-HD-Puck', ssmlGender: 'MALE', languageCodes: ['it-IT'] },
      { name: 'it-IT-Chirp3-HD-Kore', ssmlGender: 'FEMALE', languageCodes: ['it-IT'] }, { name: 'it-IT-Standard-A', ssmlGender: 'FEMALE', languageCodes: ['it-IT'] }] }) }); }
    const req = JSON.parse(r.postData()); synth.push([req.voice.name.replace('it-IT-Chirp3-HD-', ''), req.input.text]);
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ audioContent: 'AAAA' }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    const S = (t, para) => ({ t, de: 'x', para: !!para, words: [] });
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [{ n: 1, title: 'K1', summary: '', questions: [], lookups: [], ts: Date.now(),
      sentences: [S('Marco entra nel bar.', 1), S('«Ciao, Giulia!» dice Marco.'), S('«Ciao!»')] }] }];
    persist();
  });
  await p.goto(URL + '#read/b1~1'); await p.reload();
  console.log('Hinweis ohne Schlüssel:', await p.textContent('a[href="#talk/setup"]').catch(() => '-'));
  // Schlüssel eintragen
  await p.goto(URL + '#talk/setup');
  await p.fill('#gk', 'AIza-test'); await p.click('#gsave');
  console.log('gespeichert:', await p.evaluate(() => talkCfg.gkey));
  await p.goto(URL + '#read/b1~1');
  await p.click('#rd-play');
  await p.waitForFunction(() => document.querySelector('#rd-play').textContent === '▶ Vorlesen', null, { timeout: 15000 });
  console.log('Claude-Zuordnung:', claude.length, claude[0] && claude[0].model, '| Sprecher:', JSON.stringify(await p.evaluate(() => state.books[0].chapters[0].sentences.map(s => s.sp))));
  console.log('Stimmen:', JSON.stringify(synth));
  console.log('voiceMap:', JSON.stringify(await p.evaluate(() => state.books[0].voiceMap)), '| Zeichen:', await p.evaluate(() => gttsChars()));
  const n = synth.length;
  await p.click('#rd-play');
  await p.waitForFunction(() => document.querySelector('#rd-play').textContent === '▶ Vorlesen', null, { timeout: 15000 });
  console.log('2. Mal: neue Abrufe', synth.length - n, '| Claude erneut:', claude.length, '| Stimmenliste geholt:', voiceList);
  // falscher Schlüssel → Fallback auf Handy-Stimme mit Meldung
  await p.evaluate(() => { talkCfg.gkey = 'falsch'; saveTalkCfg(); localStorage.removeItem('sl.gvoices.it-IT'); });
  await p.reload();
  await p.click('#rd-play');
  await p.waitForFunction(() => /Handy-Stimme/.test(document.body.textContent), null, { timeout: 8000 }).then(() => console.log('Fallback-Meldung: ja')).catch(() => console.log('Fallback-Meldung: NEIN'));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
