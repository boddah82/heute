// Browser-Test (Playwright): Leeres Kapitel von Claude wird nicht gespeichert (einmal neu fragen), alte leere Kapitel werden entfernt.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  let empty = 1; const reqs = [];
  await ctx.route('https://api.anthropic.com/**', async route => {
    const r = route.request();
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const req = JSON.parse(r.postData()); reqs.push(req);
    const full = [{ t: 'Marco gioca.', de: 'Marco spielt.', para: true, words: [] }, { t: 'Piove.', de: 'Es regnet.', para: false, words: [] }];
    const data = { book: 'Libro', title: 'Nuovo', summary: 'x', questions: [], sentences: reqs.length <= empty ? [] : full };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: req.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 100 } }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    const ch = (n, sents) => ({ n, title: 'K' + n, summary: '', questions: [], lookups: [], ts: Date.now(), readTs: Date.now(), sentences: sents });
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [ch(1, [{ t: 'Piove.', de: 'Es regnet.', words: [] }]), ch(2, [])] }];
    persist();
  });
  await p.goto(URL + '#read/b1'); await p.reload();
  console.log('empty chapter removed:', await p.evaluate(() => state.books[0].chapters.length), '| new story link:', !!(await p.$('#rd-newstory')));
  await p.click('#rd-next');
  await p.waitForFunction(() => location.hash === '#read/b1~2', null, { timeout: 5000 });
  console.log('retry worked:', reqs.length, 'requests |', await p.evaluate(() => state.books[0].chapters[1].sentences.length), 'sentences');
  empty = 99;
  await p.goto(URL + '#read/b1');
  await p.click('#rd-next');
  await p.waitForFunction(() => document.querySelector('.toast') && /leeres Kapitel/.test(document.body.textContent), null, { timeout: 5000 }).catch(() => {});
  console.log('both empty:', await p.evaluate(() => state.books[0].chapters.length), 'chapters | requests:', reqs.length);
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
