// Browser-Test (Playwright): Altes Kapitel – nach Wörter-Runde, Fragen, 4-3-2 bleibt man beim alten Kapitel (kein Sprung zum neuesten).
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { const s = JSON.parse(localStorage.getItem('sl.settings') || '{}'); s.probe = false; localStorage.setItem('sl.settings', JSON.stringify(s)); }); // Hör-Probe (Test 62) hier aus
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    allWords().slice(0, 40).forEach(w => { state.srs[w.id] = { iv: 1, due: today() - 1, ef: 2.5, n: 1 }; });
    const ch = (n, extra) => Object.assign({ n, title: 'K' + n, summary: '', lookups: [], ts: Date.now(), questions: [{ q: 'Wer?', options: ['Katze', 'Hund'], answer: 0, explain: '.' }],
      sentences: [{ t: 'Il zorbagatto dorme.', de: 'Die Katze schläft.', words: [{ t: 'Il', de: 'die' }, { t: 'zorbagatto', de: 'Zorbakatze' }, { t: 'dorme.', de: 'schläft' }] }, { t: 'Piove.', de: 'Es regnet.', words: [] }] }, extra || {});
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', ts: Date.now(), chapters: [ch(1, { readTs: Date.now() - 2 * 86400000, score: 1 }), ch(2)] }];
    persist();
  });
  await p.goto(URL + '#read/b1~1~cards'); await p.reload();
  for (let i = 0; i < 300; i++) {
    if ((await p.textContent('#view')).includes('Fertig –')) break;
    if (await p.isVisible('#reveal').catch(() => false)) await p.click('#reveal');
    const r = await p.$('[data-r="3"]'); if (r) await r.click(); else await p.waitForTimeout(100);
  }
  const end = await p.$('#view a.btn.primary.big:last-of-type');
  console.log('after word round (old chapter):', end ? (await end.textContent()).trim() + ' -> ' + await end.getAttribute('href') : 'nichts');
  await p.goto(URL + '#read/b1~1');
  await p.click('#rd-qstart'); await p.click('[data-o="0"]'); await p.click('[data-next]');
  console.log('after quiz (old chapter):', await p.getAttribute('#rd-quiz a.btn.primary', 'href'));
  await p.goto(URL + '#read/b1~2');
  await p.click('#rd-qstart'); await p.click('[data-o="0"]'); await p.click('[data-next]');
  console.log('after quiz (today chapter):', (await p.textContent('#rd-quiz a.btn.primary')).trim(), await p.getAttribute('#rd-quiz a.btn.primary', 'href'));
  await p.evaluate(() => RETELL_ROUNDS.splice(0, 3, 1, 1, 1)); await p.goto(URL + '#read/b1~1~flow');
  for (let i = 0; i < 3; i++) { await p.waitForSelector('#rt-start'); await p.click('#rt-start'); await p.waitForFunction(n => !document.querySelector('h1').textContent.includes('Runde ' + n), i + 1, { timeout: 5000 }); }
  const e2 = await p.$('a.btn.primary.big');
  console.log('after 4-3-2 (old chapter):', (await e2.textContent()).trim(), '->', await e2.getAttribute('href'));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
