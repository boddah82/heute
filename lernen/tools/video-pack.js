// Baut lernen/data/videos.js: fertig aufbereitete Video-Geschichten, Text VERSCHLÜSSELT (AES-256-GCM).
// Öffentlich lesbar sind nur Titel, Kanal, Länge, Link. Den Text kann nur eine App mit dem Schlüssel öffnen
// (einmal per Link #vkey/<Schlüssel> oder per QR-Code unter #talk/setup übertragen).
// Aufruf: VKEY=<Schlüssel base64url> node lernen/tools/video-pack.js <Ordner mit <YouTube-ID>.txt> [Ausgabedatei]
// Quelltexte und Schlüssel liegen NICHT im Repo (fremde Rechte), sondern privat im Projekt.
//
// Format einer Quelldatei: Kopfzeilen „#feld wert“ (title, channel, level, min, about, parts „s Label | s Label“,
// start/end = Sekunden des ersten italienischen Durchgangs (ohne englisches Intro/Werbung), summary, cast „Name:m Name:f“, q „Frage | richtig | falsch | falsch | 0 | Erklärung“, ctx „wort = Erklärung“),
// dann ein Satz pro Zeile: [P ][@Sprecher ]wort|bedeutung wort|bedeutung^ctx-schlüssel … = deutscher Satz
// (P = neuer Absatz; ctx gilt für jedes gleiche Wort, mit ^schlüssel nur für dieses eine).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const dir = process.argv[2];
const key = Buffer.from((process.env.VKEY || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');
if (!dir || key.length !== 32) { console.error('Aufruf: VKEY=<32-Byte-Schlüssel base64url> node video-pack.js <ordner>'); process.exit(1); }
const clean = t => t.replace(/[.,!?;:«»"“”„()…—–]+/g, '').trim().toLowerCase();
function parse(src, id) {
  const h = { q: [], ctx: {} }, sentences = [];
  src.split('\n').forEach((line, n) => {
    line = line.trim();
    if (!line) return;
    if (line.startsWith('#')) {
      const [, f, v = ''] = line.match(/^#(\w+)\s*(.*)$/);
      if (f === 'q') h.q.push(v); else if (f === 'ctx') { const [k, ...r] = v.split(' = '); h.ctx[k.trim()] = r.join(' = ').trim(); } else h[f] = v.trim();
      return;
    }
    const [left, de] = line.split(' = ');
    if (!de) throw new Error(`${id} Zeile ${n + 1}: „ = “ fehlt`);
    let toks = left.split(/\s+/), para = false, sp = '';
    if (toks[0] === 'P') { para = true; toks.shift(); }
    if (toks[0].startsWith('@')) sp = toks.shift().slice(1);
    const words = toks.map(tk => {
      const m = tk.match(/^(.+?)\|([^^]+)(?:\^(.+))?$/);
      if (!m) throw new Error(`${id} Zeile ${n + 1}: Wort ohne Bedeutung: ${tk}`);
      const ctx = m[3] ? h.ctx[m[3]] : h.ctx[clean(m[1])];
      if (m[3] && !ctx) throw new Error(`${id}: ctx ${m[3]} fehlt`);
      return { t: m[1], de: m[2], ctx: ctx || '', base: '' };
    });
    sentences.push({ t: words.map(w => w.t).join(' '), de: de.trim(), para: para || !sentences.length, sp, words });
  });
  const questions = h.q.map(q => { const p = q.split(' | '); return { q: p[0], options: p.slice(1, 4), answer: Number(p[4]), explain: p[5] || '' }; });
  const cast = (h.cast || '').split(/\s+/).filter(Boolean).map(c => { const [name, g] = c.split(':'); return { name, g: g === 'm' ? 'm' : 'f' }; });
  const parts = (h.parts || '').split(' | ').filter(Boolean).map(x => { const m = x.match(/^(\d+)\s+(.+)$/); return { s: Number(m[1]), l: m[2] }; });
  const meta = { id, lang: h.lang || 'it', title: h.title, channel: h.channel || '', level: h.level || '', min: Number(h.min) || 0, about: h.about || '', parts, start: Number(h.start) || 0, end: Number(h.end) || 0 };
  return { meta, body: { title: h.title, summary: h.summary || '', cast, questions, sentences } };
}
const out = fs.readdirSync(dir).filter(f => /^[\w-]{11}\.txt$/.test(f)).sort().map(f => {
  const { meta, body } = parse(fs.readFileSync(path.join(dir, f), 'utf8'), f.slice(0, 11));
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(body), 'utf8'), c.final(), c.getAuthTag()]);
  console.error(`${meta.id} ${meta.title}: ${body.sentences.length} Sätze, ${body.sentences.reduce((a, s) => a + s.words.length, 0)} Wörter`);
  return Object.assign(meta, { iv: iv.toString('base64'), ct: ct.toString('base64') });
});
const order = ['IP4JLCBKnlg', 'vFEdcGPHdx0', 'hDt9bJ2zK-4', 'htqQtfLv0iE', '3iqaaw2a9UE', 'uoILDoxdcko'];
out.sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
fs.writeFileSync(process.argv[3] || path.join(__dirname, '..', 'data', 'videos.js'),
  '// 🎬 Fertige Video-Geschichten. Text verschlüsselt (fremde Rechte) – gebaut mit tools/video-pack.js, nicht von Hand ändern.\n'
  + 'const VIDEO_PACKS = ' + JSON.stringify(out, null, 0).replace(/\},\{/g, '},\n{') + ';\n');
