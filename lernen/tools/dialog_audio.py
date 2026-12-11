#!/usr/bin/env python3
"""Erzeugt die Audiodateien für #dialog (edge-tts, kostenlos). Aufruf im Ordner lernen/: python3 tools/dialog_audio.py [--neu]
Vorhandene Dateien bleiben; nach Textänderungen die betroffenen löschen oder --neu, danach AUDIO in sw.js hochzählen."""
import asyncio, json, pathlib, re, subprocess, sys
import edge_tts
ROOT = pathlib.Path(__file__).resolve().parent.parent
IT = {'m': 'it-IT-DiegoNeural', 'f': 'it-IT-IsabellaNeural'}
DE = 'de-DE-SeraphinaMultilingualNeural'
SYS = {
    'voice': 'Die Stimme vom Handy startet nicht. Bitte Chrome ganz schließen und neu öffnen.',
    'blocked': 'Das Mikrofon ist nicht erlaubt. Bitte in Chrome für diese Seite zulassen.',
    'busy': 'Das Mikrofon ist belegt. Vielleicht ist die Lern-App noch offen. Bitte ganz schließen.',
    'network': 'Die Spracherkennung ist nicht erreichbar. Sie braucht Internet.',
    'r1': 'Erste Runde. Hör zu und sprich nach dem Piep nach.',
    'r2': 'Zweite Runde. Du hörst nur noch den deutschen Hinweis.',
    'r3': 'Dritte Runde. Jetzt ohne Hilfe.',
}
js = 'global.window={};require(process.argv[1]);console.log(JSON.stringify(window.DIALOGE))'
data = json.loads(subprocess.check_output(['node', '-e', js, str(ROOT / 'data/dialoge.js')]))
jobs = [(ROOT / f'audio/sys/{k}.mp3', t, DE) for k, t in SYS.items()]
for d in data['it']:
    other = 'f' if d['v'] == 'm' else 'm'
    for i, (s, t, de) in enumerate(d['lines']):
        base = ROOT / 'audio/dlg'
        jobs.append((base / f"{d['id']}-{i}-it.mp3", t, IT[d['v'] if s == 'p' else other]))
        jobs.append((base / f"{d['id']}-{i}-de.mp3", re.sub(r'\(.*?\)', '', de).strip(), DE))
async def one(sem, f, text, voice):
    if f.exists() and f.stat().st_size and '--neu' not in sys.argv: return
    f.parent.mkdir(parents=True, exist_ok=True)
    async with sem:
        for n in range(4):
            try:
                await edge_tts.Communicate(text, voice).save(str(f)); return
            except Exception as e:
                f.unlink(missing_ok=True); err = e; await asyncio.sleep(2 * (n + 1))
        print('FEHLER', f.name, err)
async def main():
    sem = asyncio.Semaphore(3)
    await asyncio.gather(*(one(sem, *j) for j in jobs))
    print(len(jobs), 'Dateien,', sum(f.stat().st_size for f, *_ in jobs if f.exists()) // 1024, 'KB, fehlend:', sum(not f.exists() for f, *_ in jobs))
asyncio.run(main())
