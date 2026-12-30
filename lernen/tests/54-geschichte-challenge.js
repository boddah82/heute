// Browser-Test (Playwright): 🏁 Geschichte als Challenge – „Kapitel 1 von 5“, vier Schritte pro Kapitel ohne Tagesbezug,
// Nacherzählen-Ziel 3 Sätze, letztes Kapitel = Finale (Anweisung an Claude), danach 🏆 und kein „Kapitel schreiben“ mehr.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  // Häppchen-Karte (seit 30.12.2026 oben auf der Startseite) hier ausblenden: Test prüft den Geschichten-Wegweiser
  await ctx.route('**/data/haeppchen.js', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const prompts = [];
  await ctx.route('https://api.anthropic.com/**', async r => {
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const body = JSON.parse(r.request().postData());
    prompts.push(JSON.stringify(body.system || ''));
    const n = prompts.length;
    const data = { book: 'Libro', title: 'Capitolo ' + n, summary: 'x', bible: 'notes', cast: [], questions: [{ q: 'Wer?', options: ['A', 'B'], answer: 0, explain: 'A.' }],
      sentences: [{ t: 'Il gatto dorme.', de: 'Die Katze schläft.', para: true, sp: '', words: [] }, { t: 'Marco ride.', de: 'Marco lacht.', para: false, sp: '', words: [] }] };
    r.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }) });
  });
  await p.goto(URL);
  const ch = n => ({ n, title: 'Cap ' + n, summary: '', questions: [{ q: 'Wer?', options: ['Katze', 'Hund'], answer: 0, explain: 'Die Katze.' }], lookups: [], ts: Date.now(), sentences: [{ t: 'Il gatto dorme.', de: 'Die Katze schläft.', words: [] }] });
  await p.evaluate(c1 => {
    allWords().slice(0, 40).forEach(w => { state.srs[w.id] = { iv: 1, due: today() + 3, ef: 2.5, n: 1 }; });
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    // alte Geschichte ohne Ziel mit 6 Kapiteln → Ziel 7; neue mit 1 Kapitel → Ziel 5
    state.books = [{ id: 'old', title: 'Vecchia', theme: 'x', len: 150, ts: 1, chapters: [1, 2, 3, 4, 5, 6].map(n => Object.assign({}, c1, { n, title: 'V' + n, readTs: 1 })) },
      { id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [c1] }];
    persist();
  }, ch(1));
  await p.reload();
  console.log('goals:', await p.evaluate(() => books().map(b => b.id + '=' + b.goal).join(' ')));
  const head = async () => (await p.textContent('#path .row b + span, #path .row span')).trim();
  const steps = async () => (await p.$$eval('#path .plan-step', x => x.map(e => (e.classList.contains('done') ? '✓' : '·') + e.querySelector('b').textContent))).join(' | ');
  console.log('home:', await head(), '|', await steps());
  console.log('go:', (await p.textContent('#path-go')).trim(), '->', await p.getAttribute('#path-go', 'href'));
  console.log('kein Tagesziel im Wegweiser:', !(await p.textContent('#path')).includes('Min.'));
  await p.screenshot({ path: process.env.S + '/challenge-start.png' });
  // Schritt 1: lesen + Fragen
  await p.click('#path-go'); await p.click('#rd-qstart'); await p.click('[data-o="0"]'); await p.click('[data-next]');
  console.log('nach Fragen:', (await p.textContent('#path-next')).trim());
  // Schritt 2: nacherzählen – Ziel-Anzeige
  await p.click('#path-next'); await p.waitForSelector('#rt-goal');
  console.log('Ziel leer:', (await p.textContent('#rt-goal')).trim());
  await p.fill('#rt-text', 'Il gatto dorme e Marco ride molto forte perché il gatto è buffo e piccolo oggi');
  console.log('Ziel voll:', (await p.textContent('#rt-goal')).trim().slice(0, 40));
  await p.screenshot({ path: process.env.S + '/challenge-retell.png' });
  await p.evaluate(() => { const c = books().find(b => b.id === 'b1').chapters[0]; c.retell = { ok: Date.now(), fb: { summary: 's', better: 'b', sentences: [] } }; persist(); });
  await p.goto(URL + '#home'); await p.waitForSelector('#path');
  console.log('nach Nacherzählen:', await steps(), '| go:', await p.getAttribute('#path-go', 'href'));
  // Schritt 3: Wörter-Runde → leer oder durch → drill
  await p.click('#path-go'); await p.waitForTimeout(300);
  for (let i = 0; i < 40 && !(await p.$('.card.flash .target')); i++) {
    const rev = await p.$('[data-reveal], #reveal, .reveal'); if (rev) { await rev.click().catch(() => {}); }
    const easy = await p.$('[data-r="3"], [data-rate="3"], .rate button:last-child'); if (easy) await easy.click().catch(() => {}); else await p.waitForTimeout(100);
  }
  console.log('Ende Runde:', (await p.textContent('#view')).replace(/\s+/g, ' ').slice(0, 200));
  console.log('drill gesetzt:', await p.evaluate(() => !!books().find(b => b.id === 'b1').chapters[0].drill), '| weiter:', ((await p.textContent('#path-next').catch(() => '')) || '').trim());
  // Schritt 4: 4-3-2 erledigt → Kapitel geschafft
  await p.evaluate(() => { const c = books().find(b => b.id === 'b1').chapters[0]; c.retell.rounds = [{ ts: Date.now(), words: [1, 1, 1] }]; persist(); });
  await p.goto(URL + '#home'); await p.waitForSelector('#path');
  console.log('Kapitel 1 fertig:', await head(), '| go:', (await p.textContent('#path-go')).trim());
  // Kapitel 2–5 schreiben lassen, Finale-Anweisung prüfen
  for (let n = 2; n <= 5; n++) {
    await p.evaluate(() => { const b = books().find(x => x.id === 'b1'); b.chapters.forEach(c => { c.readTs = c.readTs || Date.now(); c.retell = c.retell || { ok: 1, rounds: [{ ts: 1, words: [] }] }; c.drill = 1; }); persist(); });
    await p.goto(URL + '#read/b1~new'); await p.waitForFunction(k => books().find(x => x.id === 'b1').chapters.length === k, n);
  }
  console.log('Prompt K2:', /chapter 2 of 5/.test(prompts[0]), '| K4 Finale-Aufbau:', /next chapter is the finale/.test(prompts[2]), '| K5 Ende:', /LAST chapter/.test(prompts[3]) && !/clear hook/.test(prompts[3]));
  await p.goto(URL + '#read/b1'); await p.waitForSelector('#rd-goal');
  console.log('Schreiben-Knopf nach Kapitel 5:', !!(await p.$('#rd-next')), '|', (await p.textContent('#rd-goal .row')).trim());
  await p.evaluate(() => { const b = books().find(x => x.id === 'b1'); b.chapters.forEach(c => { c.readTs = c.readTs || Date.now(); c.retell = c.retell || {}; c.retell.ok = 1; c.retell.rounds = [{ ts: 1, words: [] }]; c.drill = 1; }); persist(); });
  await p.goto(URL + '#home'); await p.waitForSelector('#path');
  console.log('fertig:', !!(await p.$('#path #story-done')), (await p.textContent('#path')).includes('Geschichte geschafft'));
  await p.screenshot({ path: process.env.S + '/challenge-done.png' });
  await p.goto(URL + '#read/b1~new'); await p.waitForTimeout(300);
  console.log('kein 6. Kapitel ohne Fortsetzung:', await p.evaluate(() => books().find(x => x.id === 'b1').chapters.length));
  await p.goto(URL + '#home'); await p.click('#path [data-sequel]');
  await p.waitForFunction(() => books().find(x => x.id === 'b1').chapters.length === 6);
  console.log('Fortsetzung: Ziel', await p.evaluate(() => books().find(x => x.id === 'b1').goal), '| Prompt:', /starts a sequel/.test(prompts[prompts.length - 1]));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
