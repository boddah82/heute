// Browser-Test (Playwright): Letztes Kapitel neu schreiben (passt nicht zum vorigen): Notizen zurückgesetzt, Plan der ganzen Geschichte, Anschluss-Satz; bei Fehler bleibt das alte Kapitel.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { const s = JSON.parse(localStorage.getItem('sl.settings') || '{}'); s.probe = false; localStorage.setItem('sl.settings', JSON.stringify(s)); }); // Hör-Probe (Test 62) hier aus
  const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
  const reqs = []; let fail = false;
  await ctx.route('https://api.anthropic.com/**', async route => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const req = JSON.parse(r.postData()); reqs.push(req);
    if (fail) return route.fulfill({ status: 500, headers: H, body: JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'kaputt' } }) });
    const n = reqs.length;
    const data = { book: 'Il mistero', title: 'Al lago ' + n, summary: 'Sie gehen zum See.', questions: [], bible: 'GOOD-' + n, cast: [], link: 'Lucia und Marco gehen zum See und finden die Gitarre.',
      plan: ['chitarra sparita', 'al lago', 'il ladro', 'la festa', 'finale'],
      sentences: [{ t: '«Andiamo al lago!» dice Lucia.', de: 'x', para: true, words: [], sp: 'Lucia' }, { t: 'La cosa rossa è la chitarra.', de: 'x', para: false, words: [], sp: '' }] };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: req.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 100 } }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    const S = (t, para) => ({ t, de: 'x', para: !!para, words: [] });
    const ch = (n, title, sents) => ({ n, title, summary: 's' + n, questions: [], lookups: [], ts: Date.now(), readTs: Date.now(), sentences: sents });
    state.books = [{ id: 'b1', title: 'Il mistero', theme: 'x', len: 150, goal: 5, ts: Date.now(), bible: 'BAD: Kapitel 2 im Wald', chapters: [
      ch(1, 'La chitarra non c\'è', [S('«La mia chitarra non c\'è!»', 1), S('Vicino all\'acqua c\'è una cosa rossa.')]),
      ch(2, 'Nel bosco', [S('Paolo cammina nel bosco.', 1), S('Fa freddo.')])] }];
    persist();
  });
  await p.goto(URL + '#read/b1~2'); await p.reload();
  console.log('Knopf da:', !!(await p.$('#rd-redo')), '| bei Kapitel 1:', await p.goto(URL + '#read/b1~1').then(() => p.$('#rd-redo')).then(x => !!x));
  await p.goto(URL + '#read/b1~2');
  await p.click('#rd-redo');
  await p.waitForFunction(() => location.hash === '#read/b1~2' && state.books[0].chapters[1].title.startsWith('Al lago'), null, { timeout: 8000 });
  const sys = reqs[0].system;
  console.log('kennt Kap. 1:', sys.includes("Vicino all'acqua c'è una cosa rossa."), '| alter Wald-Text weg:', !sys.includes('Paolo cammina'), '| schlechte Notizen weg:', !sys.includes('BAD:'));
  console.log('Kapitel:', await p.evaluate(() => state.books[0].chapters.map(c => c.n + ' ' + c.title).join(' | ')));
  console.log('Anschluss-Satz sichtbar:', await p.textContent('h1 + p + p').catch(() => '-'));
  console.log('Plan gespeichert:', await p.evaluate(() => (state.books[0].plan || []).length), '| Notizen:', await p.evaluate(() => state.books[0].bible));
  // nächstes Kapitel bekommt den Plan
  await p.goto(URL + '#read/b1~2');
  await p.click('#rd-next');
  await p.waitForFunction(() => state.books[0].chapters.length === 3, null, { timeout: 8000 });
  console.log('Kap. 3 kennt Plan:', reqs[1].system.includes('Plan for the whole story') && reqs[1].system.includes('3. il ladro'));
  // Fehler beim Neuschreiben: altes Kapitel bleibt
  fail = true;
  await p.goto(URL + '#read/b1~3');
  await p.click('#rd-redo');
  await p.waitForFunction(() => /alte Kapitel bleibt/.test(document.body.textContent), null, { timeout: 15000 }).catch(() => {});
  console.log('nach Fehler:', await p.evaluate(() => state.books[0].chapters.length + ' Kapitel, Notizen ' + state.books[0].bible));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
