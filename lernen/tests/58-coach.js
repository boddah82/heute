// Browser-Test (Playwright): 🧭 „Was jetzt?“-Coach (26.12.2026). Claude-API nachgebaut.
// Lage schildern → Claude bekommt Lernstand + Kapiteltext, Antwort wird vorgelesen, Übungssätze, ein Start-Knopf zur passenden Übung.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
const fail = m => { console.log('FEHLER:', m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    window.__said = [];
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => [{ name: 'it', lang: 'it-IT' }, { name: 'de', lang: 'de-DE' }], cancel() {},
      speak(u) { __said.push((u.lang || '').slice(0, 2) + ': ' + u.text); setTimeout(() => u.onend && u.onend(), 10); } } });
  });
  const bodies = [];
  await ctx.route('https://api.anthropic.com/**', async r => {
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const body = JSON.parse(r.request().postData());
    bodies.push(body);
    const data = bodies.length === 1
      ? { reply: 'Ganz normal nach zwei Tagen Pause. Mach das Stück kleiner: hör zu, sprich nach, dann erzähl.', practice: [{ t: 'Mario è solo e triste.', de: 'Mario ist allein und traurig.' }], action: 'chain' }
      : { reply: 'Dann reicht heute eine kurze Runde.', practice: [], action: 'flow' }; // flow geht noch nicht → kein Knopf
    r.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 1500, output_tokens: 200 } }) });
  });
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    state.books = [{ id: 'b1', title: 'Luigi', theme: 'x', len: 150, ts: Date.now(), chapters: [{ n: 1, title: 'Luigi e Mario', readTs: Date.now(), questions: [], lookups: [],
      retell: { draft: 'Luigi è un ragazzo di diciannove anni' }, sentences: [{ t: 'Mario è solo e triste.', de: 'Mario ist allein und traurig.', words: [] }] }] }];
    persist();
  });
  await p.goto(URL + '#home');
  await p.reload();
  if (!(await p.$('#home-coach'))) fail('Kein „Was jetzt?“ auf der Startseite');
  await p.click('#home-coach');
  await p.waitForSelector('#co-chips');
  await p.click('[data-cc="0"]');
  await p.waitForSelector('#co-go', { timeout: 20000 });
  await p.waitForTimeout(300);
  const sys = bodies[0].system;
  console.log('Modell:', bodies[0].model, '| Nachricht:', bodies[0].messages[0].content);
  if (bodies[0].model !== 'claude-haiku-5-5') fail('Nicht das günstige Modell');
  if (!/Mario è solo e triste/.test(sys) || !/Luigi è un ragazzo/.test(sys) || !/availableActions/.test(sys)) fail('Lernstand/Kapitel fehlt im Auftrag');
  const go = await p.getAttribute('#co-go', 'href');
  console.log('Knopf:', (await p.textContent('#co-go')).trim(), '->', go);
  if (go !== '#read/b1~1~chain') fail('Falscher Start-Knopf: ' + go);
  const said = await p.evaluate(() => __said.slice());
  console.log('Vorgelesen:', said.join(' / '));
  if (!/^de: Ganz normal/.test(said[0] || '') || !said.includes('it: Mario è solo e triste.')) fail('Antwort/Übungssatz nicht vorgelesen');
  await p.screenshot({ path: process.env.S + '/coach.png' });
  // Nachfrage: Verlauf geht mit, nicht verfügbare Übung → kein Knopf
  await p.fill('#co-text', 'Und wenn ich nur 2 Minuten habe?');
  await p.click('#co-send');
  await p.waitForFunction(() => document.querySelectorAll('.coach-a').length === 2, null, { timeout: 20000 });
  const m2 = bodies[1].messages;
  console.log('Verlauf:', m2.map(m => m.role).join(','));
  if (m2.length !== 3 || m2[1].role !== 'assistant') fail('Verlauf nicht mitgeschickt');
  if (await p.$('#co-go')) fail('Knopf für nicht verfügbare Übung');
  errs.forEach(fail);
  await b.close();
  console.log(process.exitCode ? 'Coach: FEHLER' : 'Coach: ok');
})();
