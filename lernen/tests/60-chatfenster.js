// Browser-Test (Playwright): 💬 Chatfenster auf jeder Seite (27.12.2026). Claude-API nachgebaut.
// Auf einer Seite öffnen → Frage stellen → Claude bekommt den sichtbaren Seitentext (nicht die verdeckte Lösung) und denselben Verlauf wie „Was jetzt?“.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
const fail = m => { console.log('FEHLER:', m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const bodies = [];
  await ctx.route('https://api.anthropic.com/**', async r => {
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const body = JSON.parse(r.request().postData());
    bodies.push(body);
    const data = { reply: 'Du hast recht: „ho bisogno di“ heißt „ich brauche“. Erkannt wurde „bisogna“ – das heißt „man muss“.', practice: [{ t: 'Ho bisogno di un tavolo.', de: 'Ich brauche einen Tisch.' }], action: 'none' };
    r.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 100 } }) });
  });
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-ant-test' }));
    save('sl.coach.it', [{ role: 'user', text: 'Hab nur 5 Minuten', ts: 1 }, { role: 'assistant', reply: 'Dann eine kurze Runde.', practice: [], action: 'none', ts: 2 }]);
  });
  await p.reload();
  await p.goto(URL + '#vocab');
  await p.waitForTimeout(300);
  if (!(await p.isVisible('#chat-fab'))) fail('Kein Chat-Knopf');
  await p.click('#chat-fab');
  await p.fill('#ch-in', 'Ich dachte, bisogno heißt ich brauche?');
  await p.click('#ch-send');
  await p.waitForSelector('.chat-bot >> text=ho bisogno di', { timeout: 20000 });
  const sys = bodies[0].system, msgs = bodies[0].messages;
  console.log('Seite im Auftrag:', /opened the chat on this app page \(#vocab\)/.test(sys), '| Verlauf:', msgs.map(m => m.role).join(','));
  if (!/opened the chat on this app page \(#vocab\)/.test(sys)) fail('Seite fehlt im Auftrag');
  if (msgs.length !== 3) fail('Verlauf von „Was jetzt?“ nicht mitgeschickt');
  await p.screenshot({ path: process.env.S + '/chatfenster.png' });
  await p.goto(URL + '#coach');
  if (await p.isVisible('#chat-fab')) fail('Chat-Knopf auf „Was jetzt?“ (doppelt)');
  if (!(await p.textContent('#co-hist')).includes('ho bisogno di')) fail('Chat-Antwort nicht im Verlauf von „Was jetzt?“');
  errs.forEach(fail);
  await b.close();
  console.log(process.exitCode ? 'Chatfenster: FEHLER' : 'Chatfenster: ok');
})();
