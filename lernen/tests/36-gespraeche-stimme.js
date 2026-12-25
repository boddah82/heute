// Browser-Test: Gespräche (#dialog) und Auto-Modus bei stummer Browser-Stimme, Mikrofonfehlern, Knöpfen, Zwischenergebnissen.
const { chromium } = require(process.env.PW || 'playwright');
const fail = m => { console.log('FEHLER:', m); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = async (cfg = {}) => {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    p.on('pageerror', e => fail(e.message));
    await p.addInitScript(cfg => {
    localStorage.setItem('sl.settings', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('sl.settings') || '{}'), { driveNew: false }))); // ohne neue Wörter (eigener Test 56)
      window.__said = []; window.__clips = []; window.__recs = 0; window.__overlap = 0; let micOpen = false;
      let dead = cfg.dead || 0;
      window.SpeechSynthesisUtterance = function (t) { this.text = t; };
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
        getVoices: () => [{ name: 'it', lang: 'it-IT' }, { name: 'de', lang: 'de-DE' }], cancel() {}, resume() {},
        speak(u) {
          if (micOpen) __overlap++;
          if (dead > 0) { dead--; return; } // hängt stumm
          __said.push(u.text); setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => u.onend && u.onend(), 10); }, 5);
        } } });
      // Audiodateien sofort „abspielen“, Pfad über fetch mitschreiben
      const of = window.fetch, names = {}; const oc = URL.createObjectURL.bind(URL); let last = '';
      window.fetch = async (u, o) => { const r = await of(u, o); if (/audio\//.test(u)) { const bl = await r.blob(); bl.__n = String(u); return { ok: r.ok, blob: async () => bl }; } return r; };
      URL.createObjectURL = bl => { const u = oc(bl); names[u] = bl.__n || 'ton'; return u; };
      window.Audio = function (u) { const a = this; a.pause = () => {}; a.play = () => { __clips.push(names[u]); setTimeout(() => a.onended && a.onended(), 10); return Promise.resolve(); }; };
      window.SpeechRecognition = window.webkitSpeechRecognition = function () {
        const r = this; let ab = false;
        r.start = () => { __recs++; micOpen = true; setTimeout(() => {
          if (ab) return;
          r.onaudiostart && r.onaudiostart();
          if (cfg.micErr) r.onerror && r.onerror({ error: cfg.micErr });
          const rating = (document.querySelector('#dv-phase') || {}).textContent === 'Richtig oder falsch?';
          if (rating && cfg.interim) { const x = [{ transcript: 'richtig' }]; x.isFinal = false; r.onresult({ results: [x] }); }
          setTimeout(() => { if (!ab) { micOpen = false; r.onend && r.onend(); } }, 200);
        }, 20); };
        r.stop = r.abort = () => { ab = true; setTimeout(() => { micOpen = false; r.onend && r.onend(); }, 150); };
      };
      const n = new Date(), t = Math.floor(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / 86400000);
      localStorage.setItem('sl.data.it', JSON.stringify({ words: [{ id: 'u:1', t: 'la mela', d: 'der Apfel', ts: 1 }], islands: [], srs: { 'u:1': { iv: 2, ef: 2.5, reps: 2, lapses: 0, due: t - 2 } }, log: {} }));
    }, cfg);
    return p;
  };
  const ended = p => p.waitForFunction(() => /Fertig|Beendet/.test((document.querySelector('#dv-phase') || {}).textContent || ''), null, { timeout: 60000 });
  const drive = async cfg => { const p = await page(cfg); await p.goto('http://localhost:8765/#drive'); await p.click('#dv-start'); return p; };
  const iv = p => p.evaluate(() => JSON.parse(localStorage.getItem('sl.data.it')).srs['u:1'].iv);

  { // Stimme hängt einmal → zweiter Versuch spricht; Zwischenergebnis „richtig“ reicht; nie sprechen bei offenem Mikro
    const p = await drive({ dead: 1, interim: true }); await ended(p);
    const said = await p.evaluate(() => __said);
    if (!/Karten/.test(said[0])) fail('Kein zweiter Versuch: ' + said[0]);
    if (!(await iv(p) >= 3)) fail('Zwischenergebnis nicht gewertet');
    if (await p.evaluate(() => __overlap)) fail('Stimme bei offenem Mikro');
    await p.close();
  }
  { // Stimme ganz tot → Meldung + Audiodatei, Runde beendet, Karte unverändert
    const p = await drive({ dead: 99 }); await ended(p);
    if (!/Stimme vom Handy/.test(await p.textContent('#dv-err')) || !(await p.isVisible('#dv-err'))) fail('Keine Stimm-Meldung');
    if (!(await p.evaluate(() => __clips)).includes('audio/sys/voice.mp3')) fail('Keine Ansage');
    if (await iv(p) !== 2) fail('Karte verändert');
    await p.close();
  }
  { // Mikro belegt → einmal angesagt, Bewertung per Knopf geht trotzdem
    const p = await drive({ micErr: 'audio-capture' });
    await p.waitForSelector('#dv-rate:not([hidden])', { timeout: 30000 });
    if (!/belegt/.test(await p.textContent('#dv-err'))) fail('Keine Mikro-Meldung');
    await p.click('[data-r="2"]'); await ended(p);
    if (!(await iv(p) >= 3)) fail('Knopf nicht gewertet');
    if ((await p.evaluate(() => __clips)).filter(x => x === 'audio/sys/busy.mp3').length !== 1) fail('busy nicht genau einmal');
    await p.close();
  }
  { // Mikro verboten → Runde endet
    const p = await drive({ micErr: 'not-allowed' }); await ended(p);
    if (!/nicht erlaubt/.test(await p.textContent('#dv-err'))) fail('blocked fehlt');
    await p.close();
  }
  { // Gespräche: alle Dateien da, drei Runden, kein Mikrofon, keine Browser-Stimme
    const p = await page();
    await p.goto('http://localhost:8765/#dialog');
    const miss = await p.evaluate(async () => { const out = []; for (const d of DIALOGE.it) for (let i = 0; i < d.lines.length; i++) for (const l of ['it', 'de']) { const r = await fetch(`audio/dlg/${d.id}-${i}-${l}.mp3`); if (!r.ok || (await r.blob()).size < 2000) out.push(d.id + i + l); } return out; });
    if (miss.length) fail('Audio fehlt: ' + miss);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/liste.png' });
    await p.click('a[href="#dialog/ansprechen"]'); await p.waitForSelector('#dg-speak');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/detail.png' });
    await p.evaluate(() => { window.dlgAnswerMs = () => 40; __clips.length = 0; });
    await p.click('#dg-speak');
    await p.waitForFunction(() => document.querySelector('#dg-phase').textContent === 'Du bist dran');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/dran.png' });
    await p.click('#dg-pause'); await p.waitForTimeout(300);
    const n1 = await p.evaluate(() => __clips.length); await p.waitForTimeout(900);
    if (await p.evaluate(() => __clips.length) !== n1) fail('Pause hält nicht');
    await p.click('#dg-pause');
    await p.waitForFunction(() => (JSON.parse(localStorage.getItem('sl.dlg') || '{}').ansprechen || 0) >= 3, null, { timeout: 90000 });
    const c = await p.evaluate(() => __clips);
    const i1 = c.indexOf('audio/sys/r1.mp3'), i2 = c.indexOf('audio/sys/r2.mp3'), i3 = c.indexOf('audio/sys/r3.mp3');
    if (!(i1 >= 0 && i1 < i2 && i2 < i3)) fail('Runden falsch ' + [i1, i2, i3]);
    const r2 = c.slice(i2 + 1, i2 + 4).map(x => x.replace(/.*ansprechen-/, '')), r3 = c.slice(i3 + 1, i3 + 3).map(x => x.replace(/.*ansprechen-/, ''));
    if (r2.join() !== '0-de.mp3,ton,0-it.mp3') fail('Runde 2: ' + r2);
    if (r3.join() !== 'ton,0-it.mp3') fail('Runde 3: ' + r3);
    if (await p.evaluate(() => __recs + __said.length)) fail('Mikro oder Browser-Stimme benutzt');
    await p.click('#dg-end'); await p.waitForSelector('#dg-listen', { state: 'visible' });
    await p.click('#dg-listen'); await p.waitForTimeout(500);
    await p.evaluate(() => { location.hash = '#home'; }); await p.waitForTimeout(300);
    const n = await p.evaluate(() => __clips.length); await p.waitForTimeout(1500);
    if (await p.evaluate(() => __clips.length) > n) fail('Läuft nach Verlassen weiter');
    await p.goto('http://localhost:8765/#listen'); await p.waitForTimeout(200);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/hoeren.png' });
    await p.close();
  }
  await b.close();
  console.log(process.exitCode ? 'Gespräche/Stimme: FEHLER' : 'Gespräche/Stimme: ok');
})();
