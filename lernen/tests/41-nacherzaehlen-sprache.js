// Browser-Test (Playwright): 🗣 Nacherzählen – erste Antwort deutsch → einmal neu fragen; nach einem Lesekapitel (Claude simuliert) + 4-3-2 mit Zeitbalken (verkürzt).
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { const s = JSON.parse(localStorage.getItem('sl.settings') || '{}'); s.probe = false; localStorage.setItem('sl.settings', JSON.stringify(s)); }); // Hör-Probe (Test 62) hier aus
  const bodies = [];
  await ctx.route('https://api.anthropic.com/**', async route => {
    const req = route.request();
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const body = JSON.parse(req.postData()); bodies.push(body);
    const data = { summary: 'Gut erzählt.', better: bodies.length === 1 ? 'Die Katze schläft auf dem Sofa und es regnet.' : 'Il gatto dorme sul divano tutto il giorno, perché piove.', sentences: [
      { said: 'il gatto dormire divano', t: 'Il gatto dorme sul divano.', d: 'Die Katze schläft auf dem Sofa.', why: '„dorme“: -e heißt er/sie/es.' }] };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 1200, output_tokens: 250 } }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => {
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [{ n: 1, title: 'Uno', summary: '', questions: [], lookups: [], ts: Date.now(), sentences: [{ t: 'Il gatto dorme sul divano tutto il giorno.', de: 'Die Katze schläft den ganzen Tag auf dem Sofa.', words: [] }, { t: 'Piove.', de: 'Es regnet.', words: [] }] }] }];
    persist();
  });
  await p.goto(URL + '#read/b1~1'); await p.reload();
  console.log('card in chapter:', !!(await p.$('#rd-retell-go')));
  // ohne Schlüssel: direkt weiter zu 4-3-2
  await p.click('#rd-retell-go');
  console.log('no key button:', (await p.textContent('#rt-check')).trim());
  await p.evaluate(() => { talkCfg.key = 'sk-test'; saveTalkCfg(); });
  await p.reload();
  console.log('key button:', (await p.textContent('#rt-check')).trim());
  await p.fill('#rt-text', 'il gatto dormire divano');
  await p.click('#rt-check');
  await p.waitForSelector('#rt-432');
  const b0 = bodies[0];
  console.log('model:', b0.model, '| effort:', b0.output_config.effort, '| has story+retelling:', b0.messages[0].content.includes('Piove.') && b0.messages[0].content.includes('dormire'));
  console.log('better shown:', (await p.textContent('#rt-better')).trim(), '| requests:', bodies.length, '| retry note:', bodies[1].messages[0].content.includes('not in German'), '| rule:', bodies[0].system.includes('never German'));
  const isl = await p.evaluate(() => { const i = state.islands.find(x => x.id === 'retell-it'); return i && i.title + ':' + i.sentences.length + ':' + i.sentences[0].prio + ':' + !!i.sentences[0].why; });
  console.log('island:', isl, '| saved:', await p.evaluate(() => !!state.books[0].chapters[0].retell.fb));
  // 4-3-2 verkürzt: 1, 1, 1 Sekunde
  await p.evaluate(() => { RETELL_ROUNDS.splice(0, 3, 1, 1, 1); });
  await p.click('#rt-432');
  for (let i = 0; i < 3; i++) {
    await p.waitForSelector('#rt-start');
    console.log('round', i + 1, ':', (await p.textContent('h1')).trim());
    await p.click('#rt-start');
    await p.waitForFunction(n => !document.querySelector('h1') || !document.querySelector('h1').textContent.includes('Runde ' + n), i + 1, { timeout: 5000 });
  }
  console.log('end:', (await p.textContent('h1')).trim(), '| rounds saved:', await p.evaluate(() => state.books[0].chapters[0].retell.rounds.length), '| fluency today:', await p.evaluate(() => dayLog().fluency));
  await p.click('text=Fertig');
  await p.waitForSelector('#rd-retell');
  console.log('chapter note:', (await p.textContent('#rd-retell')).includes('1× gemacht'));
  console.log('cost (simuliert, $):', await p.evaluate(() => load('sl.usage', {})[new Date().toISOString().slice(0, 7)].toFixed(5)));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
