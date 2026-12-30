// Browser-Test (Playwright): Wegweiser folgt der zuletzt geöffneten Geschichte; Links „📚 Andere Geschichte“ / „Alle Geschichten“.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  // Häppchen-Karte (seit 30.12.2026 oben auf der Startseite) hier ausblenden: Test prüft den Geschichten-Wegweiser
  await ctx.route('**/data/haeppchen.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    allWords().slice(0, 40).forEach(w => { state.srs[w.id] = { iv: 1, due: today() - 1, ef: 2.5, n: 1 }; });
    const ch = (n, t) => ({ n, title: t, summary: '', questions: [], lookups: [], ts: Date.now(), sentences: [{ t: 'Piove.', de: 'Es regnet.', words: [] }] });
    state.books = [{ id: 'a', title: 'Storia A', theme: 'x', ts: Date.now(), chapters: [ch(1, 'A1')] }, { id: 'b', title: 'Storia B', theme: 'x', ts: Date.now() - 99999, chapters: [ch(1, 'B1')] }];
    persist();
  });
  await p.reload();
  console.log('default:', await p.getAttribute('#path-go', 'href'), '| books link:', await p.getAttribute('#path-books', 'href'));
  await p.click('#path-books');
  await p.waitForFunction(() => location.hash === '#read');
  console.log('overview has new story form:', !!(await p.$('#rd-go')));
  await p.goto(URL + '#read/b~1');
  console.log('chapter all link:', (await p.textContent('#rd-all')).trim());
  await p.goto(URL + '#home');
  console.log('after switching:', await p.getAttribute('#path-go', 'href'));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
