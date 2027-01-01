// Browser-Test (Playwright). Start: lernen/tests/run-all.sh – Server auf Port 8765 muss laufen.
// Motivation: Häppchen mit Zwischenstand, Tagesportion statt Stau-Zahl, Etappenziel mit Prognose, Meilenstein, eigenes Ziel.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const revealIf = async p => { if (await p.isVisible('#reveal')) await p.click('#reveal'); }; // neue Karten sind schon aufgedeckt (Einführung)
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  // 137 fällige Wörter (Rückstand), 380 sichere; Verlauf: vor 10 Tagen 300 sicher
  await p.evaluate(() => {
    const ws = allWords(), t = today();
    ws.slice(0, 137).forEach(w => { state.srs[w.id] = { iv: 5, ef: 2.5, reps: 3, lapses: 0, due: t - 2, ts: Date.now() }; });
    ws.slice(137, 517).forEach(w => { state.srs[w.id] = { iv: 10, ef: 2.5, reps: 4, lapses: 0, due: t + 5, ts: Date.now() }; });
    state.log[t - 10] = { sec: { vocab: 900 }, newWords: 20, newSent: 0, reviews: 60, extraNew: 0, secure: 300 };
    state.log[t - 1] = { sec: { vocab: 600 }, newWords: 15, newSent: 0, reviews: 40, extraNew: 0, secure: 495 };
    persist();
  });
  await p.goto(URL + '#home'); await p.reload(); await p.waitForTimeout(300); await p.evaluate(() => { const v = document.querySelector('#view'); v.insertAdjacentHTML('beforeend', missionCard() + progressCard()); bindMission(v); }); // 01.01.2027: Karten nicht mehr auf der Startseite
  const home = (await p.textContent('#view')).replace(/\s+/g, ' ');
  console.log('Etappe:', home.match(/Nächstes Ziel.*?Lerntage/)[0]);
  console.log('Feier 500:', home.includes('500 sichere Wörter!'), '| 137 sichtbar:', home.includes('137'), '| 10.000:', home.includes('10.000'));
  console.log('Heute zuerst:', await p.evaluate(() => todayPlan().steps.map(x => x.title).join(' | ')));
  console.log('Balken:', await p.$$eval('.bars rect', x => x.length));
  await p.screenshot({ path: process.env.S + '/motivation-home.png', fullPage: true });
  // Häppchen: nach 15 Karten Pause mit Zwischenstand
  await p.goto(URL + '#vocab/recall'); await p.waitForTimeout(200);
  console.log('Tab:', await p.textContent('.seg .on'), '| Kopf:', (await p.textContent('#pane .row.between')).trim());
  for (let k = 0; k < 15; k++) { await revealIf(p); await p.click(k === 3 ? '.rate [data-r="0"]' : '.rate [data-r="2"]'); }
  console.log('Pause:', (await p.textContent('#pane')).replace(/\s+/g, ' ').trim().slice(0, 170));
  console.log('Hochrechnung:', (await p.textContent('#pane .card.flash p.small:nth-of-type(2)').then(() => p.$$eval('#pane .card.flash p.small', x => x[1].textContent))).replace(/\s+/g, ' ').trim());
  await p.screenshot({ path: process.env.S + '/motivation-bite.png' });
  await p.click('#bite-more');
  console.log('weiter:', (await p.textContent('#pane .row.between')).trim());
  // Tagesportion aufgebraucht → keine Stau-Zahl, freiwillig noch ein Häppchen
  await p.evaluate(() => { dayLog().wok = 50; dayLog().newWords = 99; persist(); });
  await p.goto(URL + '#home'); await p.goto(URL + '#vocab/recall'); await p.waitForTimeout(200);
  console.log('Portion geschafft:', (await p.textContent('#pane')).replace(/\s+/g, ' ').trim().slice(0, 170));
  await p.click('#pane .btn');
  console.log('freiwillig:', (await p.textContent('#pane .row.between')).trim());
  // Eigenes Ziel
  await p.evaluate(() => { settings.goalWords = 10000; settings.goalDate = new Date((today() + 72) * 86400000).toISOString().slice(0, 10); saveSettings(); });
  await p.goto(URL + '#home'); await p.waitForTimeout(200); await p.evaluate(() => { const v = document.querySelector('#view'); v.insertAdjacentHTML('beforeend', missionCard() + progressCard()); bindMission(v); }); // 01.01.2027: Karten nicht mehr auf der Startseite
  console.log('Ziel:', (await p.textContent('#view')).replace(/\s+/g, ' ').match(/🎯 Dein Ziel.*?pro Tag.*?\)\.( Das.*?realistischer\.)?/)[0]);
  // Langsames Tempo (Rückmeldung 02.11.2026): 6 sichere Wörter, kaum Zuwachs → nie „mehr als einem Jahr“, nahes Ziel statt A2
  await p.evaluate(() => {
    const t = today(); settings.goalWords = 0; saveSettings();
    state.srs = {}; allWords().slice(0, 6).forEach(w => { state.srs[w.id] = { iv: 10, ef: 2.5, reps: 4, lapses: 0, due: t + 5, ts: 1 }; });
    state.log = {}; state.log[t - 20] = { sec: { vocab: 720 }, newWords: 3, reviews: 20, secure: 2 }; state.log[t] = { sec: { vocab: 720 }, newWords: 2, reviews: 20, secure: 6, secured: 2 };
    persist();
  });
  await p.goto(URL + '#home'); await p.reload(); await p.waitForTimeout(300); await p.evaluate(() => { const v = document.querySelector('#view'); v.insertAdjacentHTML('beforeend', missionCard() + progressCard()); bindMission(v); }); // 01.01.2027: Karten nicht mehr auf der Startseite
  const slow = (await p.textContent('#view')).replace(/\s+/g, ' ');
  console.log('langsam:', slow.match(/Nächstes Ziel.*?Lerntage/)[0], '| Jahr:', slow.includes('Jahr'), '| Steine:', await p.$$eval('.stones', x => x.length));
  console.log('Hebel:', await p.evaluate(() => { const pr = projection(); return pr && { near: pr.near, saved: pr.saved, stage: pr.stageDays }; }));
  console.log('ERRORS:', errs);
  await b.close();
})();
