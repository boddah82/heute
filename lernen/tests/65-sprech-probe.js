// Browser-Test (Playwright): 🎤 Sprech-Probe (01.01.2027). Spracherkennung + Claude-API nachgebaut, keine Kosten.
// Startseite zeigt die Probe, 3 Minuten erzählen (hier verkürzt per „Fertig“), Wörter zählen, Claude gibt 3 Sätze → Insel,
// zweite Probe vergleicht mit der ersten, Fortschritt zeigt „x → y Wörter“.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
let fail = 0;
const ok = (name, cond) => { console.log((cond ? 'OK   ' : 'FEHLER ') + name); if (!cond) fail++; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => [], cancel() {}, speak(u) { setTimeout(() => u.onend && u.onend(), 5); } } });
    // Nachgebaute Erkennung: liefert window.__say als Endergebnis, bis stop()
    window.__say = '';
    window.webkitSpeechRecognition = window.SpeechRecognition = function () {
      const me = this;
      this.start = () => { me._t = setTimeout(() => { const r = [{ 0: { transcript: window.__say }, isFinal: true, length: 1 }]; me.onresult && me.onresult({ results: r }); }, 50); };
      this.stop = () => { clearTimeout(me._t); setTimeout(() => me.onend && me.onend(), 10); };
    };
  });
  const bodies = [];
  await ctx.route('https://api.anthropic.com/**', async r => {
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const body = JSON.parse(r.request().postData()); bodies.push(body);
    const data = { summary: 'Du hast viel erzählt. Übe als Nächstes „ho fatto“.', sentences: [
      { said: 'io fare colazione', t: 'Ho fatto colazione.', d: 'Ich habe gefrühstückt.', why: 'ho fatto: so sagst du, was du heute schon gemacht hast.' },
      { said: 'io andare lavoro', t: 'Sono andato al lavoro.', d: 'Ich bin zur Arbeit gegangen.', why: 'andare geht mit sono.' },
      { said: 'cane', t: 'Poi ho portato fuori il cane.', d: 'Dann bin ich mit dem Hund raus.', why: 'portare fuori = rausbringen.' }] };
    r.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 300 } }) });
  });
  await p.goto(URL);
  await p.evaluate(() => { localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-ant-test' })); });
  await p.goto(URL + '#home'); await p.reload();
  ok('Startseite: Karte Sprech-Probe', /Startwert/.test(await p.textContent('#home-sptest')));
  await p.click('#home-sptest');
  await p.waitForSelector('#sp-start');
  ok('Frage sichtbar', /giornata/.test(await p.textContent('#sp-q')));
  await p.evaluate(() => { window.__say = 'oggi io fare colazione poi io andare lavoro e poi cane cane'; });
  await p.click('#sp-start');
  await p.waitForFunction(() => /12 Wörter/.test((document.querySelector('#sp-count') || {}).textContent || ''), null, { timeout: 5000 });
  ok('Uhr läuft', /^[23]:\d\d$/.test((await p.textContent('#sp-clock')).trim()));
  await p.click('#sp-done');
  await p.waitForSelector('#sp-result');
  ok('Ergebnis 12 Wörter, Startwert', /12 Wörter/.test(await p.textContent('#sp-result')) && /Startwert/.test(await p.textContent('#sp-result')));
  await p.waitForSelector('[data-sp]', { timeout: 10000 });
  ok('günstiges Modell', bodies[0].model === 'claude-haiku-5-5');
  ok('Antwort des Lernenden an Claude', /io andare lavoro/.test(bodies[0].messages[0].content));
  const st = await p.evaluate(() => ({ n: state.speakTests.length, uniq: state.speakTests[0].uniq, isl: (state.islands.find(i => i.id === 'sptest-it') || { sentences: [] }).sentences.length }));
  ok('gespeichert, 9 verschiedene Wörter, 3 Sätze in Insel: ' + JSON.stringify(st), st.n === 1 && st.uniq === 9 && st.isl === 3);
  // zweite Probe eine Woche später
  await p.evaluate(() => { state.speakTests[0].ts -= 8 * 864e5; persist(); });
  await p.goto(URL + '#home');
  ok('nach 8 Tagen: Zeit für die nächste', /nächste/.test(await p.textContent('#home-sptest')));
  await p.goto(URL + '#sprechprobe');
  await p.evaluate(() => { window.__say = 'oggi ho fatto colazione poi sono andato al lavoro e poi ho portato fuori il cane nel parco'; });
  await p.click('#sp-start');
  await p.waitForFunction(() => /18 Wörter/.test((document.querySelector('#sp-count') || {}).textContent || ''), null, { timeout: 5000 });
  await p.click('#sp-done');
  await p.waitForSelector('#sp-result');
  ok('Vergleich 12 → 18', /12.*Wörter → jetzt 18/.test(await p.textContent('#sp-result')));
  await p.waitForSelector('[data-sp]', { timeout: 10000 });
  ok('Insel ohne doppelte Sätze', await p.evaluate(() => state.islands.find(i => i.id === 'sptest-it').sentences.length) === 3);
  await p.goto(URL + '#home');
  ok('Fortschritt-Karte: 12 → 18', /12 → 18 Wörter/.test(await p.textContent('#home-progress')));
  ok('Karte zeigt erledigt', /✓/.test(await p.textContent('#home-sptest')));
  // Abbrechen speichert nichts
  await p.goto(URL + '#sprechprobe');
  await p.click('#sp-start'); await p.waitForTimeout(200);
  await p.click('#sp-cancel');
  await p.waitForSelector('#sp-start');
  ok('Abbrechen: nichts gespeichert', await p.evaluate(() => state.speakTests.length) === 2);
  // 01.01.2027: Sync darf Sprech-Proben und Dauerfehler nicht verlieren, Letzte Probe immer aufrufbar
  const m = await p.evaluate(() => { const loc = JSON.parse(JSON.stringify(state)); loc.errs = { x: { n: 2, ts: 5 } }; const rem = { words: [], srs: {}, speakTests: [{ ts: 1, words: 3, said: 'ciao' }], foo: 1 };
    const r = mergeState(loc, rem); return { n: r.speakTests.length, errs: !!(r.errs && r.errs.x), foo: r.foo }; });
  ok('Sync behält Proben (2 + 1), Dauerfehler, unbekannte Felder: ' + JSON.stringify(m), m.n === 3 && m.errs && m.foo === 1);
  await p.goto(URL + '#sprechprobe');
  await p.click('#sp-lastfb');
  await p.waitForSelector('#sp-said');
  ok('Letzte Probe: gesagter Text + bessere Sätze sichtbar', /sono andato al lavoro/.test(await p.textContent('#sp-said')) && !!(await p.$('[data-sp]')));
  // Probe ohne Rückmeldung (z. B. Fehler) → später nachholen
  const nBefore = bodies.length;
  await p.evaluate(() => { delete state.speakTests[state.speakTests.length - 1].fb; persist(); });
  await p.goto(URL + '#home'); await p.goto(URL + '#sprechprobe');
  await p.click('#sp-lastfb');
  await p.waitForSelector('[data-sp]', { timeout: 10000 });
  ok('fehlende Verbesserungen werden nachgeholt', bodies.length === nBefore + 1);
  await p.goto(URL + '#home');
  ok('Heute dran: heutige Probe mit Ergebnis + nochmal', /Ergebnis ansehen/.test(await p.textContent('#los-sp')) && await p.isVisible('#los-sp a[href="#sprechprobe"]'));
  await p.click('#los-sp a[href="#sprechprobe/last"]');
  await p.waitForSelector('#sp-said');
  ok('ein Tipp → letztes Ergebnis', /sono andato/.test(await p.textContent('#sp-said')));
  ok('keine Fehler: ' + errs.join(' | '), !errs.length);
  await b.close();
  console.log(fail ? `${fail} FEHLER` : 'Alles OK');
  process.exit(fail ? 1 : 0);
})();
