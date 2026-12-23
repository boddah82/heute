// Browser-Test (Playwright): Schlüssel per QR-Code aufs Handy – QR-Code entsteht im Browser, Handy übernimmt beide Schlüssel, Adresse wird sofort gesäubert.
const { chromium } = require(process.env.PW || 'playwright');
const URL = 'http://localhost:8765/';
(async () => {
  const b = await chromium.launch();
  const pc = await b.newContext({ viewport: { width: 1200, height: 900 } });
  const ext = []; pc.on('request', r => { if (!r.url().startsWith(URL)) ext.push(r.url()); });
  const p = await pc.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  console.log('ohne Schlüssel Karte da:', await p.evaluate(() => { location.hash = '#talk/setup'; return new Promise(r => setTimeout(() => r(!!document.querySelector('#xfer')), 300)); }));
  await p.evaluate(() => localStorage.setItem('sl.talkcfg', JSON.stringify({ key: 'sk-ant-test+/=ä', gkey: 'AIza-test_123' })));
  await p.goto(URL + '#talk/setup'); await p.reload();
  console.log('Text:', (await p.textContent('#xfer p')).trim());
  await p.click('#xfer-show');
  await p.waitForSelector('#xfer-qr .qr canvas, #xfer-qr .qr img', { timeout: 5000 });
  console.log('QR-Code gezeichnet: ja | fremde Anfragen:', ext.length);
  const link = await p.evaluate(() => keyLink());
  console.log('Schlüssel im Klartext im Link:', link.includes('AIza') || link.includes('sk-ant'));
  await p.click('#xfer-show');
  console.log('ausgeblendet:', await p.evaluate(() => document.querySelector('#xfer-qr').hidden));
  // Handy: leerer Browser
  const phone = await b.newContext({ viewport: { width: 390, height: 844 } });
  const h = await phone.newPage(); h.on('pageerror', e => errs.push(e.message));
  await h.goto(link);
  await h.waitForSelector('h1');
  console.log('Handy Überschrift:', await h.textContent('h1'), '|', (await h.textContent('.card p')).trim());
  console.log('Handy Schlüssel:', JSON.stringify(await h.evaluate(() => [talkCfg.key, talkCfg.gkey])));
  console.log('Adresse danach:', await h.evaluate(() => location.hash), '| Verlauf zurück enthält Schlüssel:', await h.evaluate(() => history.length));
  await h.reload();
  console.log('nach Neuladen gespeichert:', await h.evaluate(() => JSON.parse(localStorage.getItem('sl.talkcfg')).gkey));
  // kaputter Link
  const h2 = await phone.newPage(); await h2.goto(URL + '#setup/kaputt!!'); await h2.waitForTimeout(500);
  console.log('kaputter Link → Adresse:', await h2.evaluate(() => location.hash), '| Schlüssel unverändert:', await h2.evaluate(() => talkCfg.gkey));
  console.log('Fehler:', errs.length ? errs : 'keine');
  await b.close();
})();
