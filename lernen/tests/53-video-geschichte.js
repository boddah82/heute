// Browser-Test (Playwright): 🎬 Geschichte mit Video – Text einfügen → Buch mit Video, Karten, Nacherzählen, kein „Kapitel schreiben“.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { const s = JSON.parse(localStorage.getItem('sl.settings') || '{}'); s.probe = false; localStorage.setItem('sl.settings', JSON.stringify(s)); }); // Hör-Probe (Test 62) hier aus
  await ctx.route(/youtube/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>video</p>' }));
  const reqs = [];
  await ctx.route('https://api.anthropic.com/**', async route => {
    const r = route.request();
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const req = JSON.parse(r.postData()); reqs.push(req);
    const W = (t, de) => ({ t, de, ctx: '', base: '' });
    const data = { book: 'Luigi', title: 'Luigi', summary: 'Luigi hilft.', bible: '', cast: [{ name: 'Mario', g: 'm' }],
      questions: [{ q: 'Wie alt ist Luigi?', options: ['19', '85', '3'], answer: 0, explain: 'Am Anfang.' }],
      sentences: [{ t: 'Luigi è un ragazzo di diciannove anni.', de: 'Luigi ist ein Junge von 19 Jahren.', para: true, sp: '', words: [W('Luigi', 'Luigi'), W('è', 'er-ist'), W('un', 'ein'), W('ragazzo', 'Junge'), W('di', 'von'), W('diciannove', 'neunzehn (19)'), W('anni.', 'Jahren')] },
        { t: '«Grazie, Luigi», dice Mario.', de: '„Danke, Luigi“, sagt Mario.', para: false, sp: 'Mario', words: [W('«Grazie,', 'danke'), W('Luigi»,', 'Luigi'), W('dice', 'er-sagt'), W('Mario.', 'Mario')] }] };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: req.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 2000 } }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => { localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' })); settings.lang = 'it'; saveSettings(); });
  await p.goto(URL + '#read'); await p.reload();
  console.log('Karte auf Lesen-Seite:', await p.isVisible('#vd-card'), '| Vorschlag Luigi:', (await p.textContent('#vd-card')).includes('Luigi e il signor Mario'));
  await p.fill('#vd-link', 'https://www.youtube.com/watch?v=IP4JLCBKnlg&t=3s');
  await p.click('#vd-link-go');
  await p.waitForSelector('#vd-text');
  console.log('Link erkannt → Einrichtung:', p.url().endsWith('#read/video~IP4JLCBKnlg'), '| Video eingebettet:', await p.getAttribute('#vd-frame', 'src'));
  await p.click('.chip[data-yt="291"]');
  console.log('Sprung „Ohne Untertitel“:', (await p.getAttribute('#vd-frame', 'src')).includes('start=291'));
  await p.click('#vd-go'); await p.waitForTimeout(300);
  console.log('Zu kurzer Text abgelehnt:', reqs.length === 0);
  const transcript = '[0:00] hello in this video we are going to listen [0:27] Luigi è un ragazzo di 19 anni lui vive in un piccolo villaggio in Toscana Mario sorride e dice Grazie Luigi tu sei molto gentile [2:49] Luigi è un ragazzo di 19 anni';
  await p.fill('#vd-text', transcript);
  await p.reload(); await p.waitForSelector('#vd-text');
  console.log('Entwurf bleibt nach Neuladen:', (await p.inputValue('#vd-text')) === transcript);
  await p.click('#vd-go');
  await p.waitForFunction(() => location.hash.endsWith('~1'), null, { timeout: 5000 });
  const sys = reqs[0].system, user = reqs[0].messages[0].content;
  console.log('Text an Claude:', user.includes('Toscana'), '| Wiederholungen/Intro weg verlangt:', /exactly one telling/.test(sys) && /English parts/.test(sys), '| nicht umschreiben:', /Do NOT rewrite/.test(sys));
  const bk = await p.evaluate(() => state.books.find(x => x.video));
  console.log('Buch:', bk.title, '| video:', bk.video, '| Kapitel:', bk.chapters.length, '| Sätze:', bk.chapters[0].sentences.length, '| Mario spricht:', bk.chapters[0].sentences[1].sp);
  console.log('Kapitelseite: Video oben:', await p.isVisible('#vd-frame'), '| Wörter-Runde:', await p.isVisible('#rd-cards'), '| Nacherzählen:', await p.isVisible('#rd-retell'), '| kein „Kapitel schreiben“:', !(await p.$('#rd-next')));
  await p.goto(URL + '#read/' + bk.id);
  console.log('Buchseite: Video:', await p.isVisible('#vd-frame'), '| kein „Kapitel schreiben“:', !(await p.$('#rd-next')));
  await p.goto(URL + '#read/video~IP4JLCBKnlg');
  await p.waitForTimeout(200);
  console.log('Schon angelegt → direkt zum Buch:', p.url().endsWith('#read/' + bk.id));
  await p.evaluate(id => { state.books.find(x => x.id === id).chapters[0].readTs = Date.now(); persist(); }, bk.id);
  await p.goto(URL + '#read/' + bk.id + '~new'); await p.waitForTimeout(300);
  console.log('Wegweiser ~new schreibt kein neues Kapitel:', reqs.length === 1, '| landet beim Text:', p.url().endsWith('~1'));
  await p.goto(URL + '#read/' + bk.id + '~1~cards'); await p.waitForTimeout(300);
  console.log('Wörter-Runde startet:', await p.evaluate(() => document.body.innerText.includes('Nochmal')) );
  console.log('Lesen-Liste zeigt ✓:', await (async () => { await p.goto(URL + '#read'); return (await p.textContent('#vd-card')).includes('schon angelegt'); })());
  // Ein-Tipp-Link: Text kommt in der Adresse mit, Aufbereitung startet sofort, Adresse wird bereinigt
  const link = require('child_process').execFileSync('node', ['tools/video-link.js', 'abcdefghijk', require('path').join(__dirname, 'video-text-beispiel.txt')]).toString().trim();
  const n0 = reqs.length;
  await p.goto(URL + link.split('/lernen/')[1]);
  await p.waitForFunction(() => state.books.some(x => x.video === 'abcdefghijk'), null, { timeout: 5000 });
  await p.waitForTimeout(300);
  console.log('Link: ein Aufruf an Claude:', reqs.length === n0 + 1, '| Text angekommen (Umlaute ok):', reqs[n0].messages[0].content.includes('perché è così'), '| Text aus Adresse weg:', !p.url().includes('vtext'), '| landet im Text:', p.url().endsWith('~1'));
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
// Teil 2: fertige, verschlüsselte Video-Geschichten (data/videos.js) + Schlüssel per Link #vkey/…
(async () => {
  await new Promise(r => setTimeout(r, 15000)); // nach Teil 1
  const cp = require('child_process'), path = require('path'), os = require('os');
  const KEY = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
  const out = path.join(os.tmpdir(), 'videos-test.js');
  cp.execFileSync('node', [path.join(__dirname, '../tools/video-pack.js'), path.join(__dirname, 'video-pack-beispiel'), out], { env: Object.assign({}, process.env, { VKEY: KEY }), stdio: 'pipe' });
  const js = require('fs').readFileSync(out, 'utf8');
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { const s = JSON.parse(localStorage.getItem('sl.settings') || '{}'); s.probe = false; localStorage.setItem('sl.settings', JSON.stringify(s)); }); // Hör-Probe (Test 62) hier aus
  await ctx.route(/youtube/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>video</p>' }));
  let api = 0;
  await ctx.route('https://api.anthropic.com/**', r => { api++; r.abort(); });
  await ctx.route('**/data/videos.js', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: js }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  await p.evaluate(() => { settings.lang = 'it'; saveSettings(); });
  console.log('Text öffentlich unlesbar:', !js.includes('guarda') && !js.includes('Kater'), '| Titel sichtbar:', js.includes('Il gatto e la luna'));
  await p.goto(URL + '#read'); await p.reload();
  await p.click('#vd-card a.step'); await p.waitForTimeout(400);
  console.log('Ohne Schlüssel → Text-Feld:', await p.isVisible('#vd-text'));
  await p.goto(URL + '#vkey/' + KEY); await p.waitForTimeout(300);
  console.log('Schlüssel-Link: gespeichert:', await p.evaluate(() => talkCfg.vkey.length === 43), '| Adresse bereinigt:', p.url().endsWith('#read'), '| „ein Tipp genügt“:', (await p.textContent('#vd-card')).includes('ein Tipp'));
  await p.click('#vd-card a.step');
  await p.waitForFunction(() => location.hash.endsWith('~1'), null, { timeout: 5000 });
  const bk = await p.evaluate(() => state.books.find(x => x.video === 'abcdefghijk'));
  const s = bk.chapters[0].sentences;
  console.log('Buch ohne Claude:', api === 0, '| Sätze:', s.length, s[0].t, '| Wort:', JSON.stringify(s[0].words[2]), '| Sprecher:', s[1].sp, '| Fragen:', bk.chapters[0].questions.length);
  const src0 = await p.getAttribute('#vd-frame', 'src');
  await p.click('.chip[data-yt="60"]'); const src2 = await p.getAttribute('#vd-frame', 'src');
  await p.click('.chip[data-yt="3"]'); const src1 = await p.getAttribute('#vd-frame', 'src');
  console.log('Start ohne Intro:', src0.includes('start=3&end=50'), '| 2. Teil ohne Stopp:', src2.includes('start=60') && !src2.includes('end='), '| 1. Teil wieder mit Stopp:', src1.includes('start=3&end=50'));
  console.log('Seite: Video:', await p.isVisible('#vd-frame'), '| Sprungknöpfe:', await p.$$eval('[data-yt]', x => x.length), '| Wörter-Runde:', await p.isVisible('#rd-cards'));
  await p.evaluate(() => { talkCfg.vkey = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'; state.books = []; persist(); });
  await p.goto(URL + '#read/video~abcdefghijk'); await p.waitForTimeout(500);
  console.log('Falscher Schlüssel → Ausweich-Feld:', await p.isVisible('#vd-text'));
  await p.evaluate(k => { talkCfg.vkey = k; talkCfg.key = 'sk-x'; saveTalkCfg(); }, KEY);
  console.log('QR-Link enthält Video-Schlüssel:', await p.evaluate(() => JSON.parse(atob(keyLink().split('#setup/')[1].replace(/-/g, '+').replace(/_/g, '/'))).v === talkCfg.vkey));
  console.log('errors (Teil 2):', errs.length ? errs : 'keine');
  await b.close();
})();
