// Browser-Test (Playwright): 🧭 Wegweiser „Deine Lernzeit heute“ – vier Teile, ▶ Weiter zum ersten offenen.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  // ohne Schlüssel: alter Plan
  await p.evaluate(() => { const ids = allWords().slice(0, 40).map(w => w.id); ids.forEach(id => { state.srs[id] = { iv: 1, due: today() - 1, ef: 2.5, n: 1 }; }); persist(); });
  await p.reload();
  console.log('no key -> path:', !!(await p.$('#path')), '| old plan:', !!(await p.$('.card.plan')));
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [{ n: 1, title: 'Uno', summary: '', questions: [{ q: 'Wer?', options: ['Katze', 'Hund'], answer: 0, explain: 'Die Katze.' }], lookups: [], ts: Date.now(), sentences: [{ t: 'Il gatto dorme.', de: 'Die Katze schläft.', words: [] }] }] }];
    persist();
  });
  await p.reload();
  const steps = async () => (await p.$$eval('#path .plan-step', x => x.map(e => (e.classList.contains('done') ? '✓' : '·') + e.querySelector('b').textContent))).join(' | ');
  console.log('steps:', await steps());
  console.log('go:', (await p.textContent('#path-go')).trim(), '->', await p.getAttribute('#path-go', 'href'));
  await p.screenshot({ path: process.env.S + '/wegweiser.png' });
  // Lesen: Fragen beantworten
  await p.click('#path-go');
  await p.click('#rd-qstart'); await p.click('[data-o="0"]'); await p.click('[data-next]');
  console.log('after quiz link:', await p.getAttribute('#rd-quiz a', 'href'));
  await p.goto(URL + '#home');
  console.log('steps:', await steps(), '| go:', await p.getAttribute('#path-go', 'href'));
  await p.evaluate(() => { dayLog().retells = 1; persist(); }); await p.reload();
  console.log('go after retell:', (await p.textContent('#path-go')).trim(), await p.getAttribute('#path-go', 'href'));
  await p.evaluate(() => { dayLog().sec.vocab = 600; persist(); }); await p.reload();
  console.log('go after cards:', await p.getAttribute('#path-go', 'href'));
  await p.click('#path-go'); await p.waitForSelector('#rt-start');
  console.log('flow opens:', (await p.textContent('h1')).trim());
  await p.evaluate(() => { dayLog().fluency = 1; persist(); }); await p.goto(URL + '#home');
  console.log('all done:', (await p.textContent('#path')).includes('Alles geschafft'));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
