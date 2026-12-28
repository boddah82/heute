// Browser-Test (Playwright): Vorlesen ohne Google-Schlüssel: Erzähler + Personen mit Handy-Stimme, unterscheidbar über Tonhöhe/Tempo; alte Kapitel ordnet Claude einmal zu.
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { const s = JSON.parse(localStorage.getItem('sl.settings') || '{}'); s.probe = false; localStorage.setItem('sl.settings', JSON.stringify(s)); }); // Hör-Probe (Test 62) hier aus
  const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
  const claude = [], google = [];
  await ctx.route('https://texttospeech.googleapis.com/**', r => { google.push(1); r.abort(); });
  await ctx.route('https://api.anthropic.com/**', async route => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const req = JSON.parse(r.postData()); claude.push(req);
    const data = { cast: [{ name: 'Marco', g: 'm' }, { name: 'Giulia', g: 'f' }, { name: 'Luca', g: 'm' }], lines: [{ i: 1, sp: 'Marco' }, { i: 2, sp: 'Giulia' }, { i: 3, sp: 'Luca' }] };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: req.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 50 } }) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    const S = (t, para) => ({ t, de: 'x', para: !!para, words: [] });
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [{ n: 1, title: 'K1', summary: '', questions: [], lookups: [], ts: Date.now(),
      sentences: [S('Marco entra nel bar.', 1), S('«Ciao, Giulia!» dice Marco.'), S('«Ciao!»'), S('«Buongiorno.»')] }] }];
    persist();
  });
  await p.goto(URL + '#read/b1~1'); await p.reload();
  await p.evaluate(() => { window.__said = []; window.speakP = (t, o = {}) => { window.__said.push([t, o.pitch || 1, Math.round((o.rate || settings.rate) * 100) / 100]); return Promise.resolve(); }; });
  console.log('Hinweis:', (await p.textContent('#rd-text ~ p, .muted.small:has(a[href="#talk/setup"])').catch(() => '')).slice(0, 60));
  await p.click('#rd-play');
  await p.waitForFunction(() => document.querySelector('#rd-play').textContent === '▶ Vorlesen' && window.__said.length >= 5, null, { timeout: 15000 });
  const said = await p.evaluate(() => window.__said);
  console.log('Claude-Zuordnung:', claude.length, claude[0] && claude[0].model, '| Google-Abrufe:', google.length);
  said.forEach(x => console.log('  ', JSON.stringify(x)));
  const looks = new Set(said.map(x => x[1] + '/' + x[2]));
  console.log('verschiedene Stimmen (Tonhöhe/Tempo):', looks.size, '(erwartet 4: Erzähler, Marco, Giulia, Luca)');
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
