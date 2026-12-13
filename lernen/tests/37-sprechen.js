// Browser-Test (Playwright): 🎙 Sprechen – großer Knopf, Gespräch mit Claude (simuliert), bessere Sätze → Wiederholung.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const bodies = [];
  await ctx.route('https://api.anthropic.com/**', async route => {
    const req = route.request();
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const body = JSON.parse(req.postData()); bodies.push(body);
    const fb = body.output_config.format.schema.required.includes('sentences');
    const last = body.messages[body.messages.length - 1];
    const closing = Array.isArray(last.content);
    const data = fb
      ? { summary: 'Gut gemacht.', sentences: [
          { said: 'io volere caffè', t: 'Vorrei un caffè, per favore.', d: 'Ich hätte gern einen Kaffee, bitte.', why: '„Vorrei“ = ich hätte gern – klingt höflicher als „voglio“.' },
          { said: 'quanto costa', t: 'Quant\'è?', d: 'Was macht das?', why: 'An der Bar fragt man kurz „Quant\'è?“.' }] }
      : { reply: closing ? 'Grazie, arrivederci!' : 'Buongiorno! Cosa prende?', translation: 'Guten Tag! Was nehmen Sie?', suggestion: { t: 'Un caffè, per favore.', de: 'Einen Kaffee, bitte.' }, done: closing };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 1500, output_tokens: 200 } }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  console.log('home button:', (await p.textContent('.speak-btn')).trim());
  await p.click('.speak-btn');
  console.log('no key:', !!(await p.waitForSelector('#sp-setup')));
  await p.click('#sp-setup');
  await p.fill('#k', 'sk-test');
  await p.click('#save');
  await p.waitForTimeout(200);
  console.log('back after setup:', await p.evaluate(() => location.hash));
  const sit1 = (await p.textContent('.card div:nth-child(2)')).trim();
  await p.click('#sp-other');
  const sit2 = (await p.textContent('.card div:nth-child(2)')).trim();
  console.log('other situation:', sit1 !== sit2);
  await p.click('#sp-go');
  await p.waitForSelector('.bubble');
  const b0 = bodies[0];
  console.log('model:', b0.model, '| effort:', b0.output_config.effort, '| fallback:', 'fallbacks' in b0, '| first msg:', b0.messages[0].content);
  await p.click('#sp-help');
  console.log('hint:', (await p.textContent('#sp-hintbox')).trim().replace(/\s+/g, ' '));
  for (let i = 0; i < 6; i++) {
    await p.fill('#sp-text', 'io volere caffè ' + i);
    await p.click('#sp-send');
    if (i < 5) await p.waitForFunction(n => document.querySelectorAll('.bubble').length >= n, 3 + i * 2);
  }
  const lastBody = bodies[bodies.length - 1];
  // Nach der Abschiedszeile geht es von selbst zur Auswertung (sonst Knopf)
  await p.waitForSelector('#sp-practice, #sp-fb');
  if (await p.$('#sp-fb')) await p.click('#sp-fb');
  await p.waitForSelector('#sp-practice');
  console.log('closing note on 6th:', Array.isArray(lastBody.messages[lastBody.messages.length - 1].content), '| answers sent:', lastBody.messages.filter(m => m.role === 'user').length - 1);
  console.log('feedback:', (await p.textContent('.list')).replace(/\s+/g, ' ').trim().slice(0, 160));
  const isl = await p.evaluate(() => { const i = state.islands.find(x => x.id === 'speak-it'); return i && i.title + ':' + i.sentences.length + ':' + i.sentences[0].prio + ':' + !!i.sentences[0].why; });
  console.log('island:', isl, '| talks today:', await p.evaluate(() => dayLog().talks), '| conversation cleared:', await p.evaluate(() => !localStorage.getItem('sl.speak.it')));
  // Gleich üben: Rückseite zeigt „Warum so?“
  await p.click('#sp-practice');
  await p.waitForSelector('#mx .why');
  console.log('back why:', (await p.textContent('#mx')).trim());
  // Satz-Wiederholung: Sprechen-Sätze zuerst
  await p.goto(URL + '#review'); await p.reload();
  await p.evaluate(() => { state.srs = {}; dayLog().newSent = 0; persist(); }); await p.reload();
  console.log('review first card front:', (await p.textContent('.flash .native')).trim());
  console.log('cost per conversation (simuliert, $):', await p.evaluate(() => load('sl.usage', {})[new Date().toISOString().slice(0, 7)].toFixed(5)), '| requests:', bodies.length);
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
