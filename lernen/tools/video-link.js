// Ein-Tipp-Link für 🎬 Geschichte mit Video: bringt den Text des Videos mit, damit am Handy nichts kopiert werden muss.
// Aufruf: node lernen/tools/video-link.js <YouTube-ID> <textdatei>
// Der Text steht nur im Teil nach „#“ (geht nicht an den Server) – Link nur privat weitergeben, Text nie ins Repo.
const fs = require('fs');
const [id, file] = process.argv.slice(2);
if (!/^[\w-]{11}$/.test(id || '') || !file) { console.error('Aufruf: node video-link.js <YouTube-ID> <textdatei>'); process.exit(1); }
const text = fs.readFileSync(file, 'utf8').trim();
const b64 = Buffer.from(text, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
console.log(`https://boddah82.github.io/heute/lernen/#vtext/${id}.${b64}`);
