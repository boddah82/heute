// Browser-Test (Playwright): Neues Kapitel bekommt das ganze letzte Kapitel und die Story-Notizen mit; Notizen werden gespeichert.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const reqs = [];
  await ctx.route('https://api.anthropic.com/**', async route => {
    const r = route.request();
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const req = JSON.parse(r.postData()); reqs.push(req);
    const n = reqs.length;
    const data = { book: 'Libro', title: 'Capitolo ' + n, summary: 'Zusammenfassung ' + n, questions: [], bible: 'NOTES-' + n + ': Marco, Giulia; hook: la chiave',
      sentences: [{ t: 'Marco trova una chiave ' + n + '.', de: 'x', para: true, words: [] }, { t: 'Ma di chi è?', de: 'x', para: false, words: [] }] };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: req.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 100 } }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [] }];
    persist();
  });
  await p.goto(URL + '#read/b1'); await p.reload();
  await p.click('#rd-next');
  await p.waitForFunction(() => state.books[0].chapters.length === 1, null, { timeout: 5000 });
  const s1 = reqs[0].system;
  console.log('Kap. 1 plant Geschichte:', /about 8 chapters/.test(s1), '| Notizen gespeichert:', await p.evaluate(() => state.books[0].bible));
  await p.goto(URL + '#read/b1');
  await p.click('#rd-next');
  await p.waitForFunction(() => state.books[0].chapters.length === 2, null, { timeout: 5000 });
  const s2 = reqs[1].system;
  console.log('Kap. 2 kennt ganzes Kap. 1:', s2.includes('Marco trova una chiave 1.') && s2.includes('Ma di chi è?'), '| kennt Notizen:', s2.includes('NOTES-1'), '| Anschluss verlangt:', /pick up directly/.test(s2));
  console.log('Notizen aktualisiert:', await p.evaluate(() => state.books[0].bible));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
