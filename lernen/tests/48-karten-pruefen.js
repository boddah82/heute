// Browser-Test (Playwright): Wortkarten aus Geschichten (22.12.2026) – Verben mit Person in der Anleitung,
// zweite Bedeutung wird angehängt, Knopf „Karten aus Geschichten prüfen“ korrigiert alte Karten (Lernstand bleibt).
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
    const data = /flashcards/.test(req.system) ? { fixes: [{ i: 0, de: 'du weißt' }] }
      : { book: 'Libro', title: 'Nuovo', summary: 'x', questions: [], sentences: [{ t: 'Tu sai.', de: 'Du weißt.', para: true, words: [] }, { t: 'Piove.', de: 'Es regnet.', para: false, words: [] }] };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: req.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 100 } }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    const w = (t, de) => ({ t, de, ctx: '', base: '' });
    const ch = (n, sents) => ({ n, title: 'K' + n, summary: '', questions: [], lookups: [], ts: Date.now(), readTs: Date.now(), sentences: sents });
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [
      ch(1, [{ t: 'Non lo sai.', de: 'Du weißt es nicht.', words: [w('Non', 'nicht'), w('lo', 'es'), w('sai.', 'weiß')] }]),
      ch(2, [{ t: 'Lui porta il pane.', de: 'Er bringt das Brot.', words: [w('Lui', 'er'), w('porta', 'bringt'), w('il', 'das'), w('pane.', 'Brot')] }]),
    ] }];
    state.words.push({ id: 'u:sai', t: 'sai', d: 'weiß', ts: 1 }, { id: 'u:porta', t: 'porta', d: 'Tür', ts: 1 });
    state.srs['u:sai'] = { iv: 4, ef: 2.5, n: 3, due: '2099-01-01' };
    persist();
  });
  // 1) zweite Bedeutung anhängen
  await p.goto(URL + '#read/b1~2~cards'); await p.reload();
  await p.waitForTimeout(500);
  console.log('porta:', await p.evaluate(() => state.words.find(w => w.id === 'u:porta').d));
  // 2) Prüfen-Knopf
  await p.goto(URL + '#read');
  console.log('check card shown:', !!(await p.$('#rd-check-go')), '|', (await p.textContent('#rd-check')).match(/\d+ Karten/)[0]);
  await p.click('#rd-check-go');
  await p.waitForFunction(() => /korrigiert/.test((document.querySelector('#rd-check-out') || {}).textContent || ''), null, { timeout: 5000 });
  const r = await p.evaluate(() => ({ d: state.words.find(w => w.id === 'u:sai').d, srs: state.srs['u:sai'].iv, inText: state.books[0].chapters[0].sentences[0].words[2].de, out: document.querySelector('#rd-check-out').textContent }));
  console.log('sai:', r.d, '| Lernstand iv:', r.srs, '| im Kapitel:', r.inText, '| Anzeige:', r.out.replace(/\s+/g, ' ').slice(0, 80));
  const chk = reqs.find(q => /flashcards/.test(q.system));
  console.log('model:', chk.model, '| list has sentence:', /Non lo sai/.test(chk.messages[0].content));
  // 3) Anleitung beim Kapitelschreiben: Verben mit Person
  await p.goto(URL + '#read/b1');
  await p.click('#rd-next');
  await p.waitForFunction(() => location.hash === '#read/b1~3', null, { timeout: 5000 });
  const w = reqs.find(q => /graded reader/.test(q.system));
  console.log('prompt person rule:', /"sai" → "du weißt"/.test(w.system), '| old example gone:', !/"avevo" → de "hatte"/.test(w.system));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
