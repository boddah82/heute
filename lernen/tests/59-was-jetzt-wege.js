// Browser-Test (Playwright): „Was jetzt?“ mit zwei schnellen Wegen + abgelehnter Schlüssel (27.12.2026). Claude-API nachgebaut.
// 1) 📖 Kurz meine Geschichte (Umbau 27.12.): hören → nachsprechen → Ja/Nein → eins von beiden → W-Frage; falsch → erst Tipp, dann Lösung;
//    Stufen pro Satz gemerkt, „Noch eine“ macht mit den nächsten Sätzen weiter; 🪶 Leichter/🐢 Langsamer über Knöpfe und Chat.
// 2) 📍 Wo bin ich: Lage → Claude-Aufgaben nur über Ton → neue Wörter in die Karten.
// 3) Schlüssel abgelehnt (401): keine Fehlermeldung, Abfrage mit bekannten Wörtern läuft trotzdem, Hinweis mit Link.
// 4) Einstellungen: Nicht-Claude-Text im Schlüsselfeld wird nicht gespeichert.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
const fail = m => { console.log('FEHLER:', m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /HQDBG/.test(m.text()) && console.log(m.text()));
  await p.addInitScript(() => {
    window.__said = []; window.__toasts = [];
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => [{ name: 'it', lang: 'it-IT' }, { name: 'de', lang: 'de-DE' }], cancel() {},
      speak(u) { __said.push((u.lang || '').slice(0, 2) + ': ' + u.text); setTimeout(() => u.onend && u.onend(), 5); } } });
    window.SpeechRecognition = window.webkitSpeechRecognition = function () {
      const r = this; let ab = false;
      r.start = () => setTimeout(() => {
        if (ab) return;
        r.onaudiostart && r.onaudiostart();
        const q = s => (document.querySelector(s) || {}).textContent || '';
        const key = [...document.querySelectorAll('.drive-phase,.drive-text')].map(e => e.textContent).join('|');
        if (key === window.__lastKey) { setTimeout(() => !ab && r.onend && r.onend(), 3000); return; }
        window.__lastKey = key;
        const ans = (window.__ans || {})[q('#qs-text')] || 'ciao';
        setTimeout(() => { if (ab) return; r.onspeechstart && r.onspeechstart(); r.onresult && r.onresult({ results: [Object.assign([{ transcript: ans }], { isFinal: true })] }); setTimeout(() => !ab && r.onend && r.onend(), 30); }, 40);
      }, 20);
      r.stop = r.abort = () => { ab = true; setTimeout(() => r.onend && r.onend(), 20); };
    };
  });
  let mode = 'ok';
  await ctx.route('https://api.anthropic.com/**', async r => {
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (mode === 'bad') return r.fulfill({ status: 401, headers: H, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) });
    const body = JSON.parse(r.request().postData());
    if (/comprehension questions/.test(JSON.stringify(body.system))) {
      const it = (i, who) => ({ i, yn_q: who + ' c\'è?', yn_a: 'sì', yn_full: 'Sì, ' + who + ' c\'è.', or_q: who + ' o Anna?', or_a: who, wh_q: 'Chi c\'è nella frase ' + i + '?', wh_a: who + ' c\'è.', wh_key: who, hint: 'Denk an ' + who + '.' });
      const q = { items: [it(0, 'Luigi'), it(1, 'Mario'), it(2, 'Mario'), it(3, 'Luigi'), it(4, 'Giocano')] };
      return r.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(q) }], stop_reason: 'end_turn', usage: { input_tokens: 500, output_tokens: 900 } }) });
    }
    const data = { intro: 'Schön, eine Runde im Park!', items: [
      { kind: 'word', ask: 'Was heißt der Baum?', t: 'la panchina verde', de: 'die grüne Bank', known: false },
      { kind: 'word', ask: 'Was heißt der Hund?', t: 'il cane', de: 'der Hund', known: true },
      { kind: 'question', ask: 'Che tempo fa?', t: 'Oggi piove.', de: 'Wie ist das Wetter?', known: true }] };
    r.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 200 } }) });
  });
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-ant-test' }));
    const S = (t, de) => ({ t, de, words: [] });
    allWords().slice(0, 10).forEach(w => { state.srs[w.id] = { iv: 3, due: today() + 3, ef: 2.5, reps: 2, lapses: 0 }; });
    state.books = [{ id: 'b1', title: 'Luigi', theme: 'x', len: 150, ts: Date.now(), chapters: [{ n: 1, title: 'Luigi e Mario', readTs: Date.now() - 3 * 86400000, questions: [], lookups: [],
      chain: { k: 1, ts: Date.now() - 2 * 86400000 }, sentences: [
      S('Luigi ha diciannove anni.', 'Luigi ist neunzehn.'), S('Visita Mario.', 'Er besucht Mario.'), S('Mario è solo e triste.', 'Mario ist allein und traurig.'),
      S('Luigi ascolta le sue storie.', 'Luigi hört seine Geschichten.'), S('Giocano a carte.', 'Sie spielen Karten.')] }] }];
    persist();
  });
  await p.reload();
  await p.goto(URL + '#coach');
  if (!(await p.$('#co-story')) || !(await p.$('#co-here'))) fail('Zwei Wege fehlen bei „Was jetzt?“');

  // 1) Kurz meine Geschichte
  await p.evaluate(() => { window.__ans = { 'Luigi c\'è?': 'sì', 'Luigi o Anna?': 'Luigi', 'Chi c\'è nella frase 0?': 'Luigi', 'Mario c\'è?': 'no no', 'Mario o Anna?': 'Mario' }; });
  await p.click('#co-story');
  await p.waitForSelector('#qs-after:not([hidden])', { timeout: 150000 });
  let said = await p.evaluate(() => __said.slice());
  const quiz = await p.evaluate(() => books()[0].chapters[0].quiz);
  console.log('Geschichte:', said.join(' / ').slice(0, 900));
  console.log('Stufen:', JSON.stringify(quiz.lv), 'pos', quiz.pos);
  if (!said.includes("it: Luigi c'è?") || !said.includes("it: Luigi o Anna?") || !said.includes("it: Chi c'è nella frase 0?")) fail('Fragen-Leiter fehlt');
  if (quiz.lv[0] !== 3) fail('Satz 0 nicht bis Stufe 3');
  if (!said.includes('de: Denk an Mario.')) fail('Kein Lehrer-Tipp vor der Lösung');
  if (quiz.lv[1] !== undefined && quiz.lv[1] !== 0) fail('Satz 1 trotz falscher Antwort hochgestuft');
  const iTip = said.indexOf('de: Denk an Mario.'), iSol = said.indexOf("it: Sì, Mario c'è.");
  if (!(iSol > iTip)) fail('Lösung nicht nach dem Tipp');
  const firstDe = said.find(x => x.startsWith('de: '));
  console.log('Erste Ansage:', firstDe);
  // Noch eine: nächste Sätze, 🪶 Leichter über den Chat
  await p.evaluate(() => { __said.length = 0; window.__lastKey = ''; });
  await p.click('#qs-more');
  await p.waitForFunction(() => __said.some(x => /Hör|Pass auf|Hier/.test(x)) || __said.length > 3, null, { timeout: 30000 });
  await p.click('#chat-fab');
  await p.fill('#ch-in', 'bitte langsamer');
  await p.click('#ch-send');
  const slow = await p.evaluate(() => [load('sl.quickopt', {}).slow, document.querySelector('#qs-tune [data-q="slow"]').classList.contains('on')]);
  console.log('Langsamer per Chat:', JSON.stringify(slow));
  if (!slow[0] || !slow[1]) fail('Chat-Befehl „langsamer“ nicht umgesetzt');
  await p.click('#ch-x');
  await p.waitForSelector('#qs-after:not([hidden])', { timeout: 150000 });
  const q2 = await p.evaluate(() => books()[0].chapters[0].quiz);
  console.log('Nach Runde 2: pos', q2.pos, JSON.stringify(q2.lv));

  // 2) Wo bin ich
  await p.goto(URL + '#coach/here');
  await p.fill('#hq-text', 'im Park mit dem Hund, es regnet');
  await p.evaluate(() => { __said.length = 0; window.__lastKey = ''; });
  await p.click('#hq-go');
  await p.waitForSelector('#hq-add', { timeout: 90000 }).catch(async () => { console.log('ERRS', errs); console.log('DBG', await p.evaluate(() => [document.querySelector('#view').innerHTML.slice(0, 1500), __said.join(' / ')])); });
  said = await p.evaluate(() => __said.slice());
  console.log('Wo bin ich:', said.join(' / '));
  if (!said.includes('de: Was heißt der Baum?') || !said.includes('it: la panchina verde') || !said.includes('it: Che tempo fa?')) fail('Abfrage nicht über Ton');
  await p.click('#hq-add');
  const added = await p.evaluate(() => state.words.filter(w => w.t === 'la panchina verde').length);
  if (added !== 1) fail('Neues Wort nicht in den Karten');
  await p.screenshot({ path: process.env.S + '/wo-bin-ich.png' });

  // 3) Schlüssel abgelehnt
  mode = 'bad';
  await p.click('#hq-again');
  await p.evaluate(() => { __said.length = 0; window.__lastKey = ''; const t = window.toast; window.toast = m => { __toasts.push(m); t(m); }; });
  await p.fill('#hq-text', 'im Wald');
  await p.click('#hq-go');
  await p.waitForSelector('#hq-result .list', { timeout: 90000 });
  const r3 = await p.evaluate(() => ({ said: __said.slice(0, 3), toasts: __toasts.slice(), bad: keyBad() }));
  console.log('Abgelehnt:', JSON.stringify(r3));
  if (!/ohne Claude/.test(r3.said[0] || '')) fail('Keine Abfrage ohne Claude');
  if (r3.toasts.some(m => /abgelehnt|ungültig/.test(m))) fail('Trotzdem Fehlermeldung');
  if (!r3.bad) fail('Abgelehnter Schlüssel nicht gemerkt');
  await p.goto(URL + '#home');
  if (!(await p.$('#key-bad a[href="#talk/setup"]'))) fail('Kein Hinweis mit Link auf der Startseite');

  // 4) Falscher Text im Schlüsselfeld
  await p.goto(URL + '#talk/setup');
  await p.fill('#k', 'meinPasswort123');
  await p.click('#save');
  if ((await p.evaluate(() => talkCfg.key)) !== 'sk-ant-test') fail('Fremder Text als Schlüssel gespeichert');
  errs.forEach(fail);
  await b.close();
  console.log(process.exitCode ? 'Was-jetzt-Wege: FEHLER' : 'Was-jetzt-Wege: ok');
})();
