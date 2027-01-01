// Browser-Test (Playwright): ▶ Los, Häppchen-Reihen für 4 Wochen, 🔁 Dauerfehler (01.01.2027). Claude-API nachgebaut.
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
  });
  const bodies = [];
  await ctx.route('https://api.anthropic.com/**', async r => {
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const body = JSON.parse(r.request().postData()); bodies.push(body);
    const data = { summary: 'Gut gemacht.', sentences: [
      { said: 'ho andato', t: 'Sono andato al bar.', d: 'Ich bin in die Bar gegangen.', why: 'Bewegung: sono.', pattern: 'sono statt ho bei Bewegung' },
      { said: 'io vuole', t: 'Vorrei un caffè.', d: 'Ich hätte gern einen Kaffee.', why: 'vorrei = ich hätte gern.', pattern: '' }] };
    r.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 300 } }) });
  });
  await p.goto(URL);
  await p.evaluate(() => { localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-ant-test' })); });
  await p.goto(URL + '#home'); await p.reload();
  // ▶ Los
  ok('Los-Karte oben', !!(await p.$('#los')) && await p.evaluate(() => document.querySelector('#view').firstElementChild.nextElementSibling !== null));
  ok('Standard „Heute“: Sprech-Probe oben mit Grund', await p.getAttribute('#los-go', 'href') === '#sprechprobe' && /Messlatte/.test(await p.textContent('#los-why')));
  ok('unterwegs: Häppchen + Auto-Modus', /Häppchen/.test(await p.textContent('#los-go-away')) && /Auto-Modus/.test(await p.textContent('#los-go-away')));
  await p.click('[data-los="10"]');
  const go10 = await p.getAttribute('#los-go', 'href');
  ok('10 Min.: zuerst Häppchen ' + go10, go10 === '#bites/la-chiave');
  ok('10 Min.: Sprechen in der Liste', /Sprechen/.test(await p.textContent('#los')));
  await p.click('[data-los="3"]');
  ok('3 Min.: nur ein Schritt', (await p.$$('#los .plan-step')).length === 0 && !!(await p.$('#los-go')));
  ok('Wahl gemerkt', await p.evaluate(() => settings.losMin) === 3);
  ok('aufgeräumt: Auto-Modus da, keine Zahlen/Tagesablauf/Grammatik, 5 Reiter', await p.isVisible('a[href="#drive"]') && !(await p.$('.stats')) && !(await p.$('#view a[href^="#grammar"]')) && (await p.$$('.tabs a')).length === 5);
  // Häppchen-Reihen
  const reihen = await p.textContent('#bites-all');
  ok('Reihen für 4 Wochen: ' + reihen.replace(/\s+/g, ' ').slice(0, 90), /La mia giornata/.test(reihen) && /Ieri/.test(reihen) && /I miei piani/.test(reihen) && /Un problema/.test(reihen));
  await p.evaluate(() => { const ser = BITES.find(x => x.id === 'la-chiave'); const bk = bitesStart(ser); ser.bites.forEach((x, i) => { bk.chapters[0].chain.ok[i] = Date.now() - 864e5; }); persist(); });
  await p.click('[data-los="10"]');
  ok('La chiave fertig → Woche 1', await p.getAttribute('#los-go', 'href') === '#bites/la-mia-giornata');
  await p.click('#los-go');
  await p.waitForTimeout(500);
  ok('Häppchen Woche 1 öffnet', /La mia giornata|La mattina/.test(await p.textContent('#view')));
  ok('Dauerbrenner der Reihe ruhen', await p.evaluate(() => restingIds().has('w:svegliarsi') && restingIds().has('w:portare')));
  // Dauerfehler: 2 Sprech-Rückmeldungen mit demselben Muster
  await p.goto(URL + '#home');
  await p.evaluate(() => {
    const t = () => ({ sit: 'bar', n: 1, cost: 0, turns: [{ role: 'me', text: 'ho andato al bar' }, { role: 'ai', text: 'Bene!' }], messages: [] });
    saveSpeak(t());
  });
  await p.goto(URL + '#speak/feedback');
  await p.waitForSelector('#sp-practice', { timeout: 10000 });
  ok('Auftrag fragt nach Muster', /"pattern"/.test(bodies[0].system));
  await p.evaluate(() => saveSpeak({ sit: 'bar', n: 1, cost: 0, turns: [{ role: 'me', text: 'ho tornato' }], messages: [] }));
  await p.goto(URL + '#home'); await p.goto(URL + '#speak/feedback');
  await p.waitForSelector('#sp-practice', { timeout: 10000 });
  ok('bekannte Muster gehen mit', /sono statt ho bei Bewegung/.test(bodies[1].system));
  const e = await p.evaluate(() => state.errs);
  ok('gezählt: 2×, leeres Muster nicht: ' + JSON.stringify(Object.keys(e)), e['sono statt ho bei Bewegung'].n === 2 && Object.keys(e).length === 1);
  await p.goto(URL + '#progress');
  ok('Fortschritt zeigt Dauerfehler', /Deine Dauerfehler/.test(await p.textContent('#err-card')) && /Sono andato al bar/.test(await p.textContent('#err-card')));
  ok('Sprechen übt Dauerfehler gezielt', await p.evaluate(() => /keeps making these mistakes/.test(speakSystem(speakSit('bar')))));
  ok('keine Fehler: ' + errs.join(' | '), !errs.length);
  await b.close();
  console.log(fail ? `${fail} FEHLER` : 'Alles OK');
  process.exit(fail ? 1 : 0);
})();
