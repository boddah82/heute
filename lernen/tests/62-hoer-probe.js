// Browser-Test (Playwright): 👂 Hör-Probe vorher/nachher pro Kapitel + 📈 Fortschritt (28.12.2026). Ohne Claude.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
let fail = 0;
const ok = (name, cond) => { console.log((cond ? 'OK   ' : 'FEHLER ') + name); if (!cond) fail++; };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  await p.evaluate(() => {
    const S = (t, de) => ({ t, de, words: [] });
    const sents = n => Array.from({ length: n }, (_, i) => S(`Marco va al bar numero ${i + 1}.`, `Marco geht in Bar ${i + 1}.`));
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [
      { n: 1, title: 'K1', summary: '', questions: [], lookups: [], ts: Date.now(), sentences: [S('Ciao.', 'Hallo.')].concat(sents(7)) },
      { n: 2, title: 'K2', summary: '', questions: [], lookups: [], ts: Date.now(), sentences: sents(4) }] }];
    persist();
  });
  await p.goto(URL + '#read/b1~1'); await p.reload();
  ok('neues Kapitel: erst Hör-Probe-Angebot, kein Text', await p.$('#pb-intro') && !(await p.$('#rd-text')));
  await p.click('#pb-start');
  await p.waitForSelector('#pb-rate');
  ok('kein Satztext vor der Bewertung', !(await p.textContent('#view')).includes('Marco va'));
  const rates = [2, 1, 0, 2, 1, 0];
  for (let i = 0; i < rates.length; i++) {
    await p.click(`#pb-rate [data-r="${rates[i]}"]`);
    if (i === 0) { const t = await p.textContent('#view'); ok('nach Bewertung: Satz + Deutsch sichtbar', t.includes('Marco va al bar numero 1') && t.includes('Marco geht in Bar 1')); }
    await p.click('#pb-next');
  }
  ok('kurzer Satz „Ciao.“ ausgelassen', await p.evaluate(() => !state.books[0].chapters[0].probe.idx.includes(0)));
  const res = await p.textContent('#pb-result');
  ok('Ergebnis vorher 50 %: ' + res.slice(0, 40).trim(), /50 %/.test(res));
  await p.click('#pb-read');
  await p.waitForSelector('#rd-text');
  ok('danach Text sichtbar, Kapitel als geöffnet gemerkt', await p.evaluate(() => !!state.books[0].chapters[0].opened));
  await p.reload();
  ok('wieder öffnen: kein Angebot mehr', !!(await p.$('#rd-text')) && !(await p.$('#pb-intro')));
  ok('vor den 4 Schritten keine Probe „nachher“', !(await p.$('#rd-probe')));
  // vier Schritte erledigt
  await p.evaluate(() => { const c = state.books[0].chapters[0]; c.readTs = Date.now(); c.score = 3; c.retell = { fb: { summary: '' }, said: 'Marco va al bar [DE: und dann] e beve un caffè', rounds: [{ ts: 1, words: 30 }, { ts: 2, words: 42 }] }; c.drill = Date.now(); persist(); });
  ok('Wörter zählen ohne [DE: …]', await p.evaluate(() => countWords('Marco va al bar [DE: und dann] e beve un caffè')) === 8);
  await p.reload();
  ok('nach 4 Schritten: Karte „Hör-Probe nachher“', !!(await p.$('#rd-probe')));
  await p.goto(URL + '#');
  ok('Wegweiser/Startseite: Fortschritt-Karte mit 50 %', /50 %/.test(await p.textContent('#home-progress')));
  await p.goto(URL + '#read/b1~1~probe');
  await p.waitForSelector('#pb-rate');
  ok('Überschrift „nachher“', /nachher/.test(await p.textContent('h1')));
  for (let i = 0; i < 6; i++) { await p.click('#pb-rate [data-r="2"]'); await p.click('#pb-next'); }
  ok('Ergebnis 50 % → 100 %', /50 % → 100 %/.test(await p.textContent('#pb-result')));
  ok('danach Weiter-Knopf zum nächsten Kapitel', /Kapitel/.test(await p.textContent('#view')));
  await p.goto(URL + '#progress');
  const pr = await p.textContent('#view');
  ok('Verlauf: vorher/nachher + Nacherzählen + 4-3-2', /vorher 50 % → nachher 100 %/.test(pr) && /8 Wörter nacherzählt/.test(pr) && /bis 42 Wörter/.test(pr));
  // Kapitel 2: überspringen
  await p.goto(URL + '#read/b1~2');
  await p.waitForSelector('#pb-intro');
  await p.click('#pb-skip');
  ok('Überspringen → Text, Merker skip', !!(await p.$('#rd-text')) && await p.evaluate(() => state.books[0].chapters[1].probe.skip === true));
  ok('keine Fehler: ' + errs.join(' | '), !errs.length);
  await b.close();
  console.log(fail ? `${fail} FEHLER` : 'Alles OK');
  process.exit(fail ? 1 : 0);
})();
