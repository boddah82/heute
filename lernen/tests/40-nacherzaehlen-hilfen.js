// Browser-Test (Playwright): Nacherzählen für Anfänger – Stichwörter + „🇩🇪 Wort fehlt“ (Erkennung simuliert je Sprache).
process.env.S = process.env.S || require('os').tmpdir();
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const bodies = [];
  await ctx.route('https://api.anthropic.com/**', async route => {
    const req = route.request();
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const body = JSON.parse(req.postData()); bodies.push(body);
    const data = { summary: 'Gut.', better: 'Il gatto dorme sul divano.', sentences: [{ said: '[DE: Sofa]', t: 'Il gatto dorme sul divano.', d: 'Die Katze schläft auf dem Sofa.', why: '„divano“ = Sofa.' }] };
    route.fulfill({ status: 200, headers: H, body: JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: JSON.stringify(data) }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 200 } }) });
  });
  await ctx.addInitScript(() => {
    window.__langs = [];
    window.SpeechRecognition = window.webkitSpeechRecognition = function () {
      const r = this; let stopped = false;
      r.start = () => {
        __langs.push(r.lang);
        setTimeout(() => {
          const x = [{ transcript: r.lang === 'de-DE' ? 'Sofa' : 'il gatto dorme sul' }]; x.isFinal = true;
          r.onresult && r.onresult({ results: [x] });
        }, 30);
      };
      r.stop = r.abort = () => { if (stopped) return; stopped = true; setTimeout(() => r.onend && r.onend(), 20); };
    };
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(URL);
  await p.evaluate(() => {
    localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-test' }));
    const w = (t, de) => ({ t, de });
    state.books = [{ id: 'b1', title: 'Libro', theme: 'x', len: 150, ts: Date.now(), chapters: [{ n: 1, title: 'Uno', summary: '', questions: [], lookups: [], ts: Date.now(), sentences: [
      { t: 'Il gatto dorme sul divano.', de: 'Die Katze schläft auf dem Sofa.', words: [w('Il', 'die'), w('gatto', 'Katze'), w('dorme', 'schläft'), w('sul', 'auf-dem'), w('divano.', 'Sofa')] },
      { t: 'Fuori piove.', de: 'Draußen regnet es.', words: [w('Fuori', 'draußen'), w('piove.', 'es-regnet')] }] }] }];
    persist();
  });
  await p.goto(URL + '#read/b1~1~retell'); await p.reload();
  console.log('keywords:', (await p.$$eval('#rt-kw .chip', x => x.map(e => e.textContent.trim()))).join(' | '));
  await p.click('#rt-mic');
  await p.waitForTimeout(150);
  await p.click('#rt-de');            // Italienisch stoppen (Text bleibt), Deutsch hören
  await p.waitForTimeout(200);
  console.log('de button while listening:', (await p.textContent('#rt-de')).trim());
  await p.click('#rt-de');            // Wort fertig → weiter auf Italienisch
  await p.waitForTimeout(250);
  console.log('it resumed:', (await p.textContent('#rt-mic')).trim());
  await p.click('#rt-mic');           // ✓ Fertig
  await p.waitForTimeout(200);
  console.log('text:', await p.inputValue('#rt-text'));
  console.log('langs:', (await p.evaluate(() => __langs)).join(','));
  await p.screenshot({ path: process.env.S + '/nacherzaehlen-hilfen.png' });
  await p.click('#rt-check');
  await p.waitForSelector('#rt-432');
  const sys = bodies[0].system;
  console.log('prompt has DE rule:', sys.includes('[DE: …]'), '| sent:', bodies[0].messages[0].content.split('retelling:\n')[1]);
  console.log('errors:', errs.length ? errs : 'keine');
  await b.close();
})();
