// Browser-Test (Playwright): Vorlesen mit Google-Stimme als EINE Tondatei (läuft bei gesperrtem Bildschirm weiter),
// Media Session (Sperrbildschirm), Satz-Markierung, Stopp, Fallback bei kaputtem Ton. Google-API simuliert.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
const MP3 = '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'; // 0,6 s Ton, 24 kHz mono (mit ffmpeg erzeugt)
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { const s = JSON.parse(localStorage.getItem('sl.settings') || '{}'); s.probe = false; localStorage.setItem('sl.settings', JSON.stringify(s)); }); // Hör-Probe (Test 62) hier aus
  const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
  let synth = 0, broken = false;
  await ctx.route('https://texttospeech.googleapis.com/**', async route => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    if (r.url().includes('/voices')) return route.fulfill({ status: 200, headers: H, body: JSON.stringify({ voices: [
      { name: 'it-IT-Chirp3-HD-Charon', ssmlGender: 'MALE', languageCodes: ['it-IT'] }, { name: 'it-IT-Chirp3-HD-Kore', ssmlGender: 'FEMALE', languageCodes: ['it-IT'] }] }) });
    synth++;
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ audioContent: broken ? 'AAAA' : MP3 }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ gkey: 'AIza-test' }));
    const S = (t, sp) => ({ t, de: 'x', sp: sp || '', words: [] });
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), cast: [{ name: 'Marco', g: 'm' }], chapters: [{ n: 1, title: 'K1', summary: '', questions: [], lookups: [], ts: Date.now(), voiced: true,
      sentences: [S('Marco entra nel bar.'), S('«Ciao!» dice Marco.', 'Marco'), S('Fine.')] }] }];
    persist();
  });
  await p.goto(URL + '#read/b1~1'); await p.reload();
  console.log('Hinweis:', /gesperrtem Handy weiter/.test(await p.textContent('#view')) ? 'ja' : 'NEIN');
  await p.click('#rd-play');
  await p.waitForFunction(() => bookAudio && !bookAudio.paused, null, { timeout: 10000 });
  const info = await p.evaluate(() => ({ src: bookAudio.src.slice(0, 5), marks: bookPack.marks.length, title: navigator.mediaSession.metadata && navigator.mediaSession.metadata.title, state: navigator.mediaSession.playbackState, btn: document.querySelector('#rd-play').textContent }));
  console.log('eine Datei:', info.src, '| Sätze:', info.marks, '| Sperrbildschirm-Titel:', info.title, '| Zustand:', info.state, '| Knopf:', info.btn, '| Abrufe:', synth);
  await p.waitForFunction(() => document.querySelector('.rs.now') && document.querySelector('.rs.now').dataset.s === '2', null, { timeout: 10000 }).then(() => console.log('Markierung bis Satz 3: ja')).catch(() => console.log('Markierung bis Satz 3: NEIN'));
  await p.waitForFunction(() => document.querySelector('#rd-play').textContent === '▶ Vorlesen', null, { timeout: 10000 }).then(() => console.log('Ende erreicht: ja')).catch(() => console.log('Ende erreicht: NEIN'));
  // Seite versteckt (Bildschirm aus) stoppt nicht: nochmal starten, „hidden“ simulieren
  await p.click('#rd-play');
  await p.waitForFunction(() => bookAudio && !bookAudio.paused, null, { timeout: 10000 });
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(300);
  console.log('läuft versteckt weiter:', await p.evaluate(() => !bookAudio.paused), '| 2. Mal neue Abrufe:', synth - 4);
  // Sperrbildschirm „Pause“ → pausiert, Knopf bleibt Stopp; „Play“ → weiter
  await p.evaluate(() => bookAudio.pause());
  console.log('Pause:', await p.evaluate(() => bookAudio.paused && navigator.mediaSession.playbackState), '| Knopf:', await p.textContent('#rd-play'));
  await p.evaluate(() => bookAudio.play());
  await p.click('#rd-play');
  console.log('Stopp:', await p.evaluate(() => bookAudio.paused && navigator.mediaSession.playbackState), '| Knopf:', await p.textContent('#rd-play'));
  // Einschlafen: Anzeige + 3× / Minuten
  console.log('Dauer-Anzeige:', await p.textContent('#rd-dur'));
  await p.selectOption('#rd-run', 'm15');
  console.log('15 Min.:', await p.textContent('#rd-dur'), '| gespeichert:', await p.evaluate(() => settings.storyRun));
  await p.selectOption('#rd-run', 'x3');
  let t0 = Date.now();
  await p.click('#rd-play');
  await p.waitForFunction(() => document.querySelector('#rd-play').textContent === '▶ Vorlesen', null, { timeout: 20000 });
  const one = await p.evaluate(() => bookPack.dur);
  console.log('3×: Dauer', ((Date.now() - t0) / 1000).toFixed(1), 's, erwartet ≈', (3 * one).toFixed(1), 's');
  // Minuten: kurze Zeit direkt simuliert → wird leiser und hört auf
  const r = await p.evaluate(async () => { const vols = []; const pr = playChapterAudio(state.books[0], state.books[0].chapters[0], bookPack, () => vols.push(bookAudio.volume), { mins: 0.05 }); const t = Date.now(); await pr; return { secs: (Date.now() - t) / 1000, minVol: Math.min(...vols) }; });
  console.log('3 s Zeit: endet nach', r.secs.toFixed(1), 's | leiser:', r.minVol < 1);
  await p.selectOption('#rd-run', 'x1');
  // Tempo + Stücke (Rückmeldung „zu schnell“, „Blöcke immer wieder hören“)
  const d0 = await p.textContent('#rd-dur');
  await p.selectOption('#rd-tempo', 'slow'); await p.selectOption('#rd-chunk', '2');
  console.log('Dauer vorher/nachher:', d0, '→', await p.textContent('#rd-dur'));
  const n0 = synth;
  await p.click('#rd-play');
  await p.waitForFunction(() => bookAudio && !bookAudio.paused, null, { timeout: 10000 });
  console.log('Tempo:', await p.evaluate(() => bookAudio.playbackRate), '| Reihenfolge:', await p.evaluate(() => bookPack.marks.map(m => m.i).join(',')), '| neue Abrufe:', synth - n0);
  await p.selectOption('#rd-tempo', 'norm');
  console.log('Tempo sofort geändert:', await p.evaluate(() => bookAudio.playbackRate));
  await p.click('#rd-play');
  await p.selectOption('#rd-chunk', '0');
  // kaputter Ton → Satz für Satz mit Meldung
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); bookPack = null; gttsMem.clear(); return ttsDB.clear ? ttsDB.clear() : null; }).catch(() => {});
  broken = true;
  await p.evaluate(() => { state.books[0].chapters[0].sentences[2].t = 'Fine nuova.'; persist(); });
  await p.reload();
  await p.click('#rd-play');
  await p.waitForFunction(() => /Satz für Satz/.test(document.body.textContent), null, { timeout: 8000 }).then(() => console.log('Fallback-Meldung: ja')).catch(() => console.log('Fallback-Meldung: NEIN'));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
