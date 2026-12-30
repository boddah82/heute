// Browser-Test (Playwright): ⛰ Wörter-Berg (30.12.2026).
// Viele fällige Wörter → Hinweis in Wörter → Abfragen; #berg schlägt Grundwortschatz als wichtig vor, Rest ruht
// (state.rest), ruhende Wörter fehlen in dueIds; sind kaum noch Wichtige fällig, wacht pro Tag ein Teil wieder auf.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
const fail = m => { console.log('FEHLER:', m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  // 40 Wörter aus dem Grundwortschatz + 60 seltenere, alle seit Wochen fällig
  const setup = await p.evaluate(() => {
    const list = starterWords('it'), core = coreWordCount(), t = today();
    const ids = list.slice(0, 40).concat(list.slice(core + 100, core + 160)).map(w => w.id);
    ids.forEach(id => { state.srs[id] = { iv: 20, ef: 2.5, reps: 3, lapses: 0, due: t - 30, ts: Date.now() }; });
    persist();
    return { core, n: ids.length, rare: ids[60] };
  });
  console.log('Grundwortschatz:', setup.core, '| fällig:', setup.n);
  await p.goto(URL + '#vocab/recall');
  const note = (await p.textContent('#berg-go').catch(() => '')).replace(/\s+/g, ' ').trim();
  console.log('Hinweis:', note);
  if (!/100 Wörter fällig/.test(note)) fail('Kein Berg-Hinweis');
  await p.click('#berg-go');
  await p.waitForSelector('#berg-save');
  const keep = await p.$$eval('#berg-keep [data-w]', a => a.length), rest = await p.$$eval('#berg-rest [data-w]', a => a.length);
  console.log('Vorschlag: wichtig', keep, '| ruht', rest);
  if (keep !== 40 || rest !== 60) fail('Vorschlag falsch');
  // ein seltenes Wort doch dazunehmen
  await p.click(`#berg-rest [data-w="${setup.rare}"]`);
  if ((await p.$$eval('#berg-keep [data-w]', a => a.length)) !== 41) fail('Antippen schiebt nicht');
  await p.screenshot({ path: process.env.S + '/berg.png' });
  await p.click('#berg-save');
  await p.waitForSelector('#pane');
  const r = await p.evaluate(rare => ({ due: dueIds(isWordId).length, resting: restCount(), rareDue: dueIds(isWordId).includes(rare), srsKept: Object.keys(state.srs).length }), setup.rare);
  console.log('Danach:', JSON.stringify(r));
  if (r.due !== 41 || r.resting !== 59 || !r.rareDue) fail('Ruhen wirkt nicht');
  // Wichtige geschafft → am nächsten Aufruf wachen 15 ruhende auf (einmal pro Tag)
  await p.evaluate(() => { const t = today(); Object.keys(state.srs).forEach(id => { if (!(state.rest[id] && state.rest[id].on)) state.srs[id].due = t + 5; }); delete dayLog().bergWake; persist(); });
  await p.goto(URL + '#home');
  const w = await p.evaluate(() => ({ due: dueIds(isWordId).length, resting: restCount() }));
  console.log('Aufwecken:', JSON.stringify(w));
  if (w.due !== 15 || w.resting !== 44) fail('Aufwecken falsch');
  await p.goto(URL + '#vocab/recall');
  const w2 = await p.evaluate(() => restCount());
  if (w2 !== 44) fail('Am selben Tag nochmal aufgeweckt');
  errs.forEach(fail);
  await b.close();
  console.log(process.exitCode ? 'Wörter-Berg: FEHLER' : 'Wörter-Berg: ok');
})();
