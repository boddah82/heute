// Browser-Test (Playwright): Wegweiser – „▶ Weiter“ am Ende jedes Schritts, erledigte Fragen sichtbar, neues Kapitel automatisch.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  // Häppchen-Karte (seit 30.12.2026 oben auf der Startseite) hier ausblenden: Test prüft den Geschichten-Wegweiser
  await ctx.route('**/data/haeppchen.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
  await ctx.addInitScript(() => { const s = JSON.parse(localStorage.getItem('sl.settings') || '{}'); s.probe = false; localStorage.setItem('sl.settings', JSON.stringify(s)); }); // Hör-Probe (Test 62) hier aus
  const reqs = [];
  await ctx.route('https://api.anthropic.com/**', async route => {
    const r = route.request();
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const req = JSON.parse(r.postData()); reqs.push(req);
    const retell = req.output_config.format.schema.required.includes('better');
    const data = retell
      ? { summary: 'Gut.', better: 'Marco gioca a calcio.', sentences: [{ said: 'marco gioca', t: 'Marco gioca a calcio.', d: 'Marco spielt Fußball.', why: 'gioca = er spielt.' }] }
      : { book: 'Libro', title: 'Capitolo nuovo', summary: 'x',
          sentences: [{ t: 'Marco gioca a calcio.', de: 'Marco spielt Fußball.', para: true, words: [{ t: 'Marco', de: 'Marco' }, { t: 'gioca', de: 'spielt' }, { t: 'a', de: 'zu' }, { t: 'calcio.', de: 'Fußball' }] }, { t: 'Piove.', de: 'Es regnet.', para: false, words: [] }],
          questions: [{ q: 'Was spielt Marco?', options: ['Fußball', 'Tennis', 'Gitarre'], answer: 0, explain: 'calcio.' }] };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: req.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 500 } }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    allWords().slice(0, 40).forEach(w => { state.srs[w.id] = { iv: 1, due: today() - 1, ef: 2.5, n: 1 }; });
    // Kapitel 1 gestern gelesen, alle vier Schritte erledigt (Challenge seit 24.12.2026)
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [{ n: 1, title: 'Uno', summary: '', score: 1, readTs: Date.now() - 86400000 * 1.2, drill: 1, retell: { ok: 1, rounds: [{ ts: 1, words: [] }] },
      questions: [{ q: 'Wer?', options: ['Katze', 'Hund'], answer: 0, explain: '.' }], lookups: [], ts: Date.now(), sentences: [{ t: 'Il gatto dorme.', de: 'Die Katze schläft.', words: [] }] }] }];
    persist();
  });
  await p.goto(URL + '#read/b1~1'); await p.reload();
  console.log('old chapter quiz:', (await p.textContent('#rd-quiz b')).trim());
  await p.goto(URL + '#home');
  console.log('lesen:', await p.getAttribute('#path-go', 'href'), '|', (await p.textContent('#path-go')).trim());
  await p.click('#path-go');
  await p.waitForFunction(() => location.hash === '#read/b1~2', null, { timeout: 5000 });
  console.log('new chapter written + opened:', await p.evaluate(() => location.hash), '| requests:', reqs.length);
  await p.click('#rd-qstart'); await p.click('[data-o="0"]'); await p.click('[data-next]');
  console.log('after quiz:', (await p.textContent('#rd-quiz .btn.primary')).trim());
  await p.click('#rd-quiz .btn.primary');
  await p.waitForSelector('#rt-text');
  await p.fill('#rt-text', 'marco gioca');
  await p.click('#rt-check');
  await p.waitForSelector('#rt-432');
  console.log('after retell:', (await p.textContent('#path-next')).trim());
  
  await p.evaluate(() => { RETELL_ROUNDS.splice(0, 3, 1, 1, 1); });
  await p.click('#rt-432');
  for (let i = 0; i < 3; i++) { await p.waitForSelector('#rt-start'); await p.click('#rt-start'); await p.waitForFunction(n => !document.querySelector('h1').textContent.includes('Runde ' + n), i + 1, { timeout: 5000 }); }
  console.log('after 4-3-2:', (await p.textContent('#path-next')).trim().replace(/\s+/g, ' '));
  console.log('requests total:', reqs.length, '| errors:', errs.length ? errs : 'keine');
  await b.close();
})();
