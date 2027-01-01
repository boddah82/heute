# Repo „heute“ – Kurzüberblick für Claude

Erst diese Datei lesen. Details nur bei Bedarf (Tabelle „Wo steht was?“).

## 1. Regeln für Claude
- Deutsch, kurz, ohne Fachjargon. Fachwörter mit einfacher Erklärung in Klammern (auch deutsche Grammatik wie Verb, Vokal).
- Nichts erfinden. Ohne Quelle offen sagen. Widersprechen erlaubt, nicht schmeicheln.
- Mitdenken: Unklares oder Vergessenes nachfragen. Nachrichten kommen oft per Spracherkennung → Gemeintes zusammenfassen.
- Vor Code-Änderungen, Pushes oder PRs Ricky fragen. Nach seinem Ja direkt live schalten (PR nach `main` mergen), ohne zweite Rückfrage.
- Kosten offen nennen (nur Claude-API kostet), Schätzungen als Schätzung kennzeichnen.
- Keine Liedtexte o. ä. geschützte Texte ins Repo; Nutzer fügen eigene Texte selbst ein.

## 2. Lernprinzipien und Kartenregeln
- Ziel: Alltags-Sprechen (Italienisch Hauptsprache, Englisch britisch), kein Grammatikwissen.
- Didaktik wie ein Trainer: Muster selbst entdecken (Beispiele → „Was ändert sich?“ → Regel), nachfragen können, klein schneiden.
- Vokabeln und Texte: dieselbe Karteikarten-Abfrage `recallSession()`, 4 Knöpfe Nochmal/Schwer/Gut/Leicht, SM-2.
- Karte vorne: nur das Wort bzw. die kurze Bedeutung. Hinten: Erklärung wie ein guter Lehrer (Faustregel, Aha-Moment, Grammatik-Trick, z. B. „avevo: -vo = ich, früher“), kein Wörterbuch-/Fachjargon.
- Zahlen ausgeschrieben („quaranta“), Ziffer nur in der Bedeutung („vierzig (40)“).
- Natürliche, idiomatische Sprache geht vor „nur bekannte Wörter benutzen“.
- Spracheingabe endet erst mit „✓ Fertig“ (Denkpausen). Nicht auf Einzelaufnahme zurückbauen.
- Ausführlich: `BAUPLAN.md` Abschnitt 1.

## 3. Projekte im Repo
| Ordner | Was | Live |
|---|---|---|
| `lernen/` | Sprachtraining-App (Hauptprojekt) | https://boddah82.github.io/heute/lernen/ |
| `rhetorik/` | Rhetorik-Training für Ricky (Widerspruch, spontane Fragen) | https://boddah82.github.io/heute/rhetorik/ |
| `video/` | Video-Vorlage „Erkennst du den Unterschied?“ (ffmpeg-Skript, Anleitung in `video/README.md`) | – |
| `index.html` | Mini-Widget „Was machen wir heute?“ – nur mit Auftrag anfassen | Pages-Wurzel |
| `physio-app/` | Reiz-Reaktions-Tracker (Next.js), nur auf Branch `claude/amazing-franklin-5ue3h5` | Artifact https://claude.ai/artifact/SVYaLs3cpjJSRiwiVsaz8K |

## 4. Aufbau des Codes (Lern-App)
- Statische PWA, Vanilla-JS, kein Framework, kein Build-Schritt. Hash-Router `#view/arg`.
- `lernen/app.js` = gesamte Logik (Views `views.<name>`). `style.css` = Design. `data/*.js` = Wortlisten, Inseln, Grammatik, Pakete, Jugend-Modus. `sw.js` = Offline-Cache.
- Daten nur im Browser (`localStorage` `sl.*`, Fotos in IndexedDB), Sync optional über privates GitHub-Gist.
- Claude-API nur in wenigen Funktionen (Gespräche, Texte, Dialoge, Lesen, Grammatik, Varianten, Beispielsätze, Prüfen), eigener API-Schlüssel im Browser. Alles andere offline und kostenlos.
- Rhetorik-App: gleicher Aufbau, eigene Dateien; nutzt das SDK aus `lernen/vendor/`.

## 5. Arbeitsablauf: prüfen, testen, live schalten
1. Vor der Arbeit `git pull`.
2. `node --check lernen/app.js`
3. Tests: `lernen/tests/run-all.sh` (Playwright, Claude-/GitHub-API simuliert, keine Kosten). Rhetorik: `rhetorik/tests/run-all.sh`.
4. Lokal ansehen: `cd lernen && python3 -m http.server 8765` → http://localhost:8765/
5. `VERSION` in `lernen/sw.js` (`sl-…`) bzw. `rhetorik/sw.js` (`rh-…`) bei jeder Änderung erhöhen.
6. Live = Branch → PR → nach `main` mergen. GitHub Pages baut automatisch.

## 6. Was ist live (Stand 01.01.2027)
- Alle Grundfunktionen (Liste: `lernen/README.md`, `BAUPLAN.md` Abschnitt 2).
- Zuletzt dazugekommen:
  - #38 Kartenrückseite einfach erklärt („💡 Warum so?“)
  - #40 ✂️ Lange Sätze aufteilen + Sätze-Runde beim Lesen
  - #41 🙈 Zudecken (Lösung wieder verdecken, nochmal sagen)
  - #42 Satz in Schleife hören (1×/3×/5×/endlos)
  - #45 🔁 Varianten / Muster-Drill (Idee aus Video „1000 nützliche Sätze, Sprachinseln“)
  - #46 Neue Wörter mit Beispielsatz (Claude holt Sätze für je 10 Wörter, geschätzt 1–3 Cent pro Abruf)
  - #48–#50 Hochrechnung nach jedem Häppchen, Effizienz (70 % Fälliges / 30 % Neues, „⏭ Später“)
  - #52 Schwierige Sätze: gemischt, Satz fällt raus nach 2× Gut/Leicht an verschiedenen Tagen
  - #53–#55 Bilder + Alltag: Emoji auf (fast allen) Wortkarten, Foto-Jagd für Problemwörter, Orte-Karte mit „📍 Ich bin hier“, Tagesauftrag
  - Hochrechnung mit nahem Ziel statt ferner Stufe, 🟢-Steinchen für heute sichere Wörter
  - 🚗 Auto-Modus (03.11.2026): fällige Wörter + Sätze nur per Sprache abfragen, Bewertung per Sprache; #59 Wartezeiten halbiert; 13.11.2026: Wartezeit nach Länge (Wörter kürzer), „richtig“/„falsch“, Töne statt Ansagen, keine Nachfrage, „später“ per Sprache; 09.12.2026: Piep (antworten) / Doppelpiep (bewerten), sobald das Mikro offen ist, Töne als WAV über <audio> statt AudioContext (AudioContext ließ nach 2–3 Min. die Bluetooth-Verbindung zum Autoradio abreißen, Fix aus dem AI-Tutor übernommen), Bewertungsfenster 7 s ab Piep + 2. Versuch, „teilweise“ = Schwer, heute normal Geübtes (`seen`) wird übersprungen
  - Klemmende Sätze (13.11.2026 live, ohne Zusatzkosten): nach jedem 2. „Nochmal“ erst die noch unsicheren Wörter des Satzes – überall, auch im Auto-Modus. Kein automatisches Teilen (würde Claude-API kosten, von Ricky abgelehnt); ✂️ Aufteilen bleibt nur als Knopf von Hand
- Rhetorik-App live (gebaut ab 23.10.2026). 26.11.2026: 🎬 Skripte üben – eigene Video-Skripte aus der „Skript-Übersicht“ (Apps Script) in 4 Stufen frei sprechen, Rückmeldung im Vergleich zum Skript.

- 03.12.2026: Video-Vorlage `video/ab_video.sh` (zwei Übungsclips A/B übereinander → Hochformat-Video mit Frage, Auflösung in der Beschreibung). Erstes Video: Rumänisches Kreuzheben.

- 11.12.2026: Auto-Modus meldet stumme Browser-Stimme und Mikrofonfehler (vorher lief er lautlos weiter), Knöpfe Falsch/Teils/Richtig; neu 🗣️ Gespräche (`#dialog`): 12 feste italienische Alltagsgespräche zum Anhören und Mitsprechen, Audiodateien, kein Mikrofon, keine Kosten.

- 18.12.2026: 🗣 Nacherzählen + ⏱ 4-3-2 im Lesekapitel (Idee: Video „30-Tage-System“ = vier Stränge nach Paul Nation): Kapitel frei nacherzählen, Claude Haiku verbessert (geschätzt < 1 Cent), bessere Fassung laut vorlesen, Sätze in Insel „Nacherzählen“; dann dieselbe Geschichte in 4/3/2 Minuten, kostenlos. Für Anfänger Stichwörter aus dem Kapitel und Knopf „🇩🇪 Wort fehlt“ (Lücke auf Deutsch sagen, Claude setzt das italienische Wort ein). Dazu 🧭 Wegweiser „Deine Lernzeit heute“ oben auf der Startseite: Lesen → Nacherzählen → Festigen → 4-3-2, je ¼ des Tagesziels, ein Knopf „▶ Weiter“ (ersetzt „Heute zuerst“, solange ein Claude-Schlüssel da ist). 20.12.: „▶ Weiter“ auch am Ende jedes Schritts, neues Kapitel automatisch, Geschichte wechseln/neu im Wegweiser, leere Kapitel werden verhindert.

- 13.12.2026: 🎙 Sprechen (`#speak`): großer Knopf oben auf der Startseite, eine zufällige Alltagslage (Bar, Arzt, Vermieter …), gesprochenes Gespräch mit Claude Haiku 5.5 (günstigstes Modell, geschätzt unter 1 Cent pro Gespräch), danach 2–3 bessere Sätze mit „💡 Warum so?“ automatisch in der Satz-Wiederholung (Insel „Sprechen“, kommen zuerst dran).

- 22.12.2026: Kapitel hängen zusammen: neues Kapitel bekommt das ganze letzte Kapitel und Story-Notizen (`book.bible`: Personen, offene Fragen, Plan für die nächsten Kapitel); Kapitel 1 plant eine Geschichte für etwa 8 Kapitel. Geschätzt unter 1 Cent mehr pro Kapitel. Alte Geschichten bekommen die Notizen ab dem nächsten Kapitel.
- 22.12.2026: 🔊 Google-Stimmen beim Vorlesen der Geschichten (optional, eigener Google-Cloud-Schlüssel unter Reden → ⚙️ `#talk/setup`): Erzähler + eigene Chirp-3-HD-Stimme pro Person (`sentence.sp`, `book.cast`, `book.voiceMap`), alte Kapitel ordnet Claude Haiku einmal zu. Ton in IndexedDB `sl-tts`, Wiederholen kostenlos. 1 Mio. Zeichen/Monat frei, danach 30 $/Mio. (grob 5 Cent pro Kapitel). Ohne Schlüssel/bei Fehler Handy-Stimme.
- 23.12.2026: Ohne Google-Schlüssel unterscheidet die Handy-Stimme Erzähler und Personen (`deviceVoiceFor()`): weitere Gerätestimmen, falls unter ⚙️ Mann/Frau zugeordnet, sonst Tonhöhe + Tempo (Männer tiefer, Frauen höher). Alte Kapitel: Claude Haiku ordnet einmal zu, wer spricht (geschätzt unter 0,1 Cent), auch ohne Google.
- 23.12.2026: Kapitel schreiben wie echte Geschichten: Szenen statt Zusammenfassung, etwa die Hälfte wörtliche Rede, Personen klingen verschieden, kleines Problem pro Kapitel, klarer Haken am Ende, Alltagssprache. Nur Anweisung an Claude geändert, keine Mehrkosten; Qualität an echten Kapiteln unbestätigt. Nachgeschärft (PR #87): Einstieg mitten in der Szene, keine Vorstell-Absätze, höchstens 3 Erzählsätze am Stück, „sagt X“ nur wenn nötig.
- 23.12.2026: 📱 Schlüssel per QR-Code aufs Handy: unter Reden → ⚙️ (`#talk/setup`) Karte „Schlüssel aufs Handy übertragen“, QR-Code entsteht im Browser (`vendor/qrcode.min.js`, aus der Rhetorik-App), Link `#setup/…` übernimmt Claude- und Google-Schlüssel und löscht sich sofort aus der Adresse. Kostenlos.
- 22.12.2026: Wortkarten aus Geschichten: Claude gibt Verben jetzt mit Person an („sai“ = „du weißt“, vorher oft nur „weiß“); hat ein Wort in einer späteren Geschichte eine andere Bedeutung, kommt sie mit „ / “ auf die Karte (höchstens 3); Knopf „🔍 Karten aus Geschichten prüfen“ unter 📖 Lesen: Claude Haiku prüft alte eigene Karten mit ihrem Satz und korrigiert nur Falsches, Lernstand bleibt (geschätzt unter 1 Cent).
- 24.12.2026: 🔊 Google-Stimme auch für Wörter und Sätze (Italienisch + Englisch, überall wo `speak()` die Lernsprache spricht, auch Auto-Modus): feste Stimme wie der Erzähler (Charon), Ton gespeichert, Wiederholen kostenlos. Deutsch bleibt Handy-Stimme. Ohne Schlüssel, bei Fehler oder Antwort > 2,5 s: Handy-Stimme (Ton lädt weiter, nächstes Mal Google). Neue `stopSpeech()` stoppt beides.
- 24.12.2026: 🏁 Geschichte als Challenge statt „Deine Lernzeit heute“: kein Tagesziel im Wegweiser, sondern „Kapitel 2 von 5“, vier Schritte pro Kapitel (Lesen → Nacherzählen → Üben → 4-3-2), Merker am Kapitel. Neue Geschichten haben 5 Kapitel mit richtigem Ende (Claude schreibt das Finale), danach 🏆 + neue Geschichte oder Fortsetzung. Nacherzählen: Ziel 3 kurze Sätze (≈ 15 Wörter), dann „Geschafft“, Rest Bonus. Keine Mehrkosten.

- 24.12.2026: 🎬 Geschichte mit Video (Test, unter 📖 Lesen): YouTube-Video in der App ansehen (youtube-nocookie, Sprungknöpfe zu den Video-Teilen), Text des Videos selbst einfügen (Transkript, bleibt nur im Browser, nicht im Repo), Claude macht daraus einen Lesetext mit Sätzen, Wörtern, 3 Fragen (geschätzt einmalig 10–20 Cent). Wird ein normales Buch mit `book.video` und genau 1 Kapitel: Lesen, Karten, Nacherzählen, 4-3-2 wie gewohnt, kein „Kapitel schreiben“. Vorschlag: „Luigi e il signor Mario“ (Epic Italian Journey, A1–A2, 7 Min.), Liste `VIDEO_STORIES` in app.js; eigener YouTube-Link geht auch. Seit 24.12. Ein-Tipp-Link `#vtext/<ID>.<Text base64url>` (Transkript ließ sich am Handy nicht kopieren): Claude holt das Transkript (vidIQ), baut den Link mit `node lernen/tools/video-link.js <ID> <datei>` und schickt ihn privat; Text steht nur in der Adresse, App bereinigt sie und startet die Aufbereitung sofort.
- 24.12.2026: 🎬 Video-Geschichten fertig in der App (Ricky will pro Video nichts tun): 6 einfache Geschichten (Luigi, Una mattina al bar, Aspetta il mio pane, Cosa compra Greta, I tre porcellini, La mia famiglia) in `lernen/data/videos.js`, Text/Übersetzung/Wörter/Fragen von Claude im Thread geschrieben und AES-GCM-verschlüsselt (fremde Rechte, öffentlich nur Titel + Link). Schlüssel einmal per Link `#vkey/<Schlüssel>` oder im QR-Code (#talk/setup); danach ein Tipp → Geschichte da, ohne Claude-API, kostenlos. Neue Videos: Quelldatei + `lernen/tools/video-pack.js` (Quellen und Schlüssel nur privat in den Projektdateien `video-geschichte/`). 25.12.: Luigi, Greta und „La mia famiglia“ starten ohne englisches Intro und halten nach dem ersten italienischen Durchgang vor der englischen Werbung an (`start`/`end` je Video, Zeiten aus Transkript, grob ±3 s); Sprungknöpfe für weitere Durchgänge bleiben.

- 25.12.2026: Mehr neue Karten (Rückmeldung Ricky: „wiederhole nur die alten“, übt ca. 10 Min. + 20 Min. Auto-Modus am Tag): 🚗 Auto-Modus mischt neue Wörter ein (erst vorsagen + nachsprechen, dann abfragen) und macht nach dem Fälligen mit je 5 neuen Wörtern weiter, bis „Stopp“ (Haken „Neue Wörter dazunehmen“). Wörter → Abfragen: „Freiwillig: noch ein Häppchen mit neuen Wörtern“ immer da, auch wenn nichts fällig. Geschichten-/Text-Runden: neue Karten gemischt statt ganz am Ende. Auto-Modus: Antwortzeit zählt erst ab dem Piep (vorher ab Mikro-Start, über Bluetooth ging Zeit verloren), 3 s Antwort / 4 s Bewertung + 0,5 s Bluetooth-Puffer, wer spricht, wird nicht abgeschnitten; keine Erklärung mehr am Start. Kostenlos.
- 24.12.2026: Kapitel passen zusammen (Rückmeldung: Kapitel 2 hatte nichts mit Kapitel 1 zu tun): Knopf „🔄 Neu schreiben“ oben im letzten Kapitel (`rewriteLast()`, setzt Story-Notizen auf den Stand davor zurück, bei Fehler bleibt das alte Kapitel); Claude legt einen Plan für alle Kapitel an (`book.plan`) und folgt ihm; Anschluss-Satz auf Deutsch oben im Kapitel (`ch.link`). Ursache des fremden Kapitels unbekannt (Code gab Kapitel 1 schon mit).
- 26.12.2026: 🎧 Geschichte zum Mitsprechen (`#read/…~chain`): Kapitel nur über Ton in Stücken (≤ 3 Sätze): nachsprechen → deutscher Hinweis → Stück frei erzählen → alles von vorn; Fortschritt bleibt, beim Weitermachen erst „Kurz zurück“. Ganz geschafft = Schritt Nacherzählen. Kostenlos. Dazu 🧭 „Was jetzt?“-Coach (`#coach`): Lage schildern (Sprache/Text/Schnellknöpfe), Claude Haiku kennt Lernstand + Kapiteltext, Antwort vorgelesen, 0–3 Übungssätze, ein Knopf zur passenden Übung; geschätzt unter 0,1 Cent pro Frage. Anlass: Ricky lernt impulsiv unterwegs (Hund), kam beim Nacherzählen nach 2–3 Sätzen nicht weiter.

- 26.12.2026: 🎨 Spiel-Look: Farben Lila/Pink/Orange, runde Schrift Nunito (`vendor/nunito.woff2`, offline, OFL-Lizenz), dicke 3D-Knöpfe, farbige Bewertungsknöpfe, grüne Fortschrittsbalken, schwebende untere Leiste, eigener Dunkelmodus. Nur CSS-Block am Ende von `style.css`, keine Funktion geändert. Ricky: „weicher, freundlicher, einladender“. Zweiter Schritt (Startseite entrümpeln) noch nicht gemacht.
- 27.12.2026: „Was jetzt?“ mit zwei schnellen Wegen nur über Ton: 📖 Kurz meine Geschichte (`#coach/story`: Stand ansagen, nach Pause die letzten Sätze zum Reinkommen, dann eine kurze Übung im Wechsel „Sag es selbst“ → „Was passiert dann?“ → „Erzähl das Stück“, „Noch eine“, kostenlos) und 📍 Wo bin ich gerade? (`#coach/here`: Umgebung auf Deutsch schildern, Claude Haiku macht 6–8 Aufgaben dazu – Wörter + einfache Fragen –, neue Wörter mit einem Tipp in die Karten, geschätzt etwa 0,1 Cent). 💬 Chatfenster auf jeder Seite (Knopf unten rechts): derselbe Coach, sieht den sichtbaren Seitentext, geschätzt unter 0,1 Cent pro Frage. Abgelehnter Claude-Schlüssel: Merker `talkCfg.badAt`, kleiner Hinweis mit Link statt Stopp, „Wo bin ich“ fragt dann bekannte Wörter ab; Knopf „Schlüssel prüfen (kostenlos)“ (count_tokens); Feld nimmt nur `sk-ant-…` an (Browser-Autofill); QR-Link ersetzt einen funktionierenden Schlüssel nicht durch einen abgelehnten. 🎙 Sprechen: Anweisung nachgeschärft (Gemeintes erkennen, z. B. „bisogna“ statt „ho bisogno“, nichts dazudichten wie „acqua frizzante“).
- 27.12.2026 (Umbau nach Rückmeldung „auswendig, zu schnell, monotone Stimme“): 📖 Kurz meine Geschichte = Fragen-Leiter pro 2–3 Sätze: hören (Lernsprache + Deutsch) → nachsprechen (wartet, bis gesprochen; Stille → nochmal vorsagen) → Ja/Nein → eins von beiden → kleine W-Frage; die Antwort steckt immer in der Frage. Hängt es: erst Lehrer-Tipp (Bild, Eselsbrücke, Zusammenhang), dann Lösung + nachsagen. Stufe pro Satz in `ch.quiz.lv`, grobe Prüfung der erkannten Antwort (`quizHit`). Fragen + Tipps schreibt Claude Haiku einmal pro Kapitel (`chapterQuiz`, geschätzt unter 1 Cent), danach gespeichert; ohne Schlüssel nur hören + nachsprechen. Steuerung 🐢 Langsamer / ⏳ Mehr Zeit (gespeichert, `sl.quickopt`), 🔁 Nochmal, 🪶 Leichter – als Knöpfe und im 💬 Chat (Befehle ohne Claude, andere Fragen halten die Übung an). Ansagen wechseln ab und loben nur bei passender Antwort (`QUIZ_SAY`). Deutsch spricht jetzt überall Google (Chirp 3 HD „Achird“, sonst „Sulafat“), wenn ein Google-Schlüssel da ist – auch im Auto-Modus; ohne Schlüssel Handy-Stimme.
- 28.12.2026: 🎧 Geschichte bei gesperrtem Handy weiterhören (wie Spotify): „▶ Vorlesen“ im Kapitel baut mit Google-Stimme das ganze Kapitel zu einer Tondatei (WAV, `chapterAudio()`), ein einziges <audio> spielt sie (`playChapterAudio()`), Pause/Weiter/Satz vor/zurück auf dem Sperrbildschirm (Media Session). Ohne Google-Schlüssel oder bei Fehler wie bisher Satz für Satz (stoppt beim Sperren; Handy-Stimme kann Android im Hintergrund nicht). Mitsprechen/Fragen-Leiter brauchen das Mikrofon, YouTube-Videos laufen im Hintergrund nicht. Kostenlos (dieselben Google-Töne).
- 28.12.2026: 😴 Einschlafen: neben „▶ Vorlesen“ Auswahl 1×/3×/5×/10×, 5/10/15/30 Min. oder endlos (`settings.storyRun`, ersetzt Haken „Schleife“), darunter „⏱ Kapitel ca. X Min.“ (erst geschätzt, nach dem Zusammenbauen genau) und bei Minuten die Endzeit. Bei Minuten die letzten 20 s leiser, Ende am Satzende. Kostenlos.
- 28.12.2026 abends (Rückmeldung „zu schnell“, „Blöcke immer wieder hören“): Tempo nur fürs Vorlesen der Geschichte 🐢 Langsam 0,75 / Mittel 0,85 (Standard) / Normal 1,0 (`settings.storyTempo`, Pausen zwischen Sätzen wachsen mit, sofort wirksam) und Stücke: ganzes Kapitel oder jedes Stück (≤ 3 Sätze, wie Mitsprechen) 2× bzw. 3×, dann das nächste (`settings.storyChunk`, `playOrder()`). Alles in derselben Tondatei, läuft also auch bei gesperrtem Handy. Kostenlos.
- 28.12.2026: 👂 Hör-Probe + 📈 Fortschritt (Rückmeldung Ricky: „gefühlt geht nichts vorwärts, keine Referenz“): neues Kapitel zeigt vor dem Text eine Hör-Probe (6 Sätze nur hören, je Kaum/Halb/Verstanden, danach Satz + Deutsch), nach den vier Schritten dieselbe Probe nochmal → „vorher 50 % → nachher 83 %“. Karte „📈 Dein Fortschritt“ auf der Startseite, Verlauf `#progress`: Verstehen beim ersten Hören über alle Kapitel, Wörter beim Nacherzählen, bester 4-3-2-Durchgang. Überspringen möglich, abschaltbar unter `#progress`. Kostenlos, ohne Claude.
- 30.12.2026: 🍬 Häppchen (`#bites`, `data/haeppchen.js`): Geschichte „La chiave“ in 6 Häppchen à 4 Zeilen aus Wörtern, die Ricky laut Backup kann, mit seinen Dauerbrenner-Wörtern (devo, prendo, chiede …). Läuft in 🎧 Mitsprechen: nachsprechen → Hinweis → alle vier → Satzbaustein aufs eigene Leben → „Konntest du die vier sagen?“ Ja/Nein statt 4 Knöpfe. Kein „alles von Anfang an“, Aufwärmen nur mit dem letzten Häppchen. Dauerbrenner-Wortkarten ruhen, bis ihr Häppchen ✅ ist. Steht oben auf der Startseite statt Wegweiser. Kostenlos.
- 30.12.2026: ⛰ Wörter-Berg (`#berg`, Hinweis unter Wörter → Abfragen): App schlägt aus den fälligen Wörtern die wichtigen vor (Grundwortschatz + Wörter aus geübten Sätzen), Rest ruht (`state.rest`), Lernstand bleibt; sind kaum noch Wichtige fällig, wachen täglich 15 ruhende auf. Bei Ricky (Backup 30.12.): 743 fällig → Vorschlag 341 wichtig, 402 ruhen. Kostenlos.
- 01.01.2027: 4-Wochen-Plan (Ricky: „in 4 Wochen flüssig Italienisch“; ehrliche Antwort: flüssig unrealistisch, Ziel bis 29.01.: 5 Min. über den Alltag reden). 🎤 Sprech-Probe (`#sprechprobe`, `state.speakTests`): immer dieselbe Frage „Wie war dein Tag?“, bis 3 Min. frei erzählen, Wörter / pro Minute / verschiedene Wörter, Vergleich mit Start und letzter Probe, Kurve; mit Schlüssel 3 bessere Sätze von Claude Haiku (geschätzt unter 1 Cent) in Insel „Sprech-Probe“. ▶ Los oben auf der Startseite (3/10/30 Min., `settings.losMin`): App wählt Sprech-Probe (wenn fällig) → Häppchen → 🎙 Sprechen → Karten, Erledigtes mit ✓. 4 neue Häppchen-Reihen (`data/haeppchen.js`): La mia giornata, Ieri, I miei piani, Un problema, je 6×4 Zeilen, Ich-Form, Dauerbrenner drin, Reihen-Liste in der Häppchen-Karte. 🔁 Dauerfehler (`state.errs`): Claude nennt zu jedem besseren Satz (Sprechen, Sprech-Probe) die Gewohnheit dahinter, ab 2× Karte „Deine Dauerfehler“ unter `#progress` und 🎙 Sprechen baut gezielt Gelegenheiten dafür ein. Aufgeräumt (Ricky: „alles Überflüssige entfernen“): Startseite nur Los, Häppchen, Geschichte, Fortschritt, Sprech-Probe, Sprechen, Was jetzt, Auto-Modus, Lesen, Gespräche, Einstellungen; Menü ohne Shadow und Inseln (Inseln über Sätze → „Deine Satz-Sammlungen“). Code und Daten der entfernten Teile bleiben, per Adresse erreichbar. 01.01. nachmittags (Ricky: „was heute dran ist, auf einen Blick oben, ein Tipp, kein Suchen“): Karte oben = „👉 Heute dran“ mit genau einem großen Knopf + Grund (Standard „Heute“ = alle Schritte inkl. Sprech-Probe), Rest unter „Danach“, „🚶 Gerade unterwegs?“ → Häppchen (nur Ton) / Auto-Modus, Zeitwahl „nur 10/3 Min.“ zweitrangig; Häppchen-Karte nach unten gerückt. Regel: Was Claude Ricky als nächsten Schritt empfiehlt, muss in der App oben stehen. 01.01. abends Fix (Rückmeldung: Ergebnis der ersten Sprech-Probe verschwand): `mergeState()` (Gist-Sync) warf unbekannte Felder weg, u. a. `speakTests` und `errs` → jetzt behalten (auch künftige Felder); Auto-Sync baut die Seite nicht mehr während einer Aufnahme oder auf `#sprechprobe` neu auf; „📝 Letzte Probe ansehen“ immer da, gesagter Text offen sichtbar, fehlende Verbesserungen werden nachgeholt, bei Fehler „Nochmal versuchen“. Danach (Ricky fand die Probe nach dem ersten Mal nicht mehr): in „Heute dran“ Zeile „🎤 Deine Sprech-Probe von heute: 📝 Ergebnis ansehen (`#sprechprobe/last`) · 🔁 nochmal erzählen“.

## 7. Offene Punkte
- Ob die verschwundene erste Sprech-Probe (01.01.) wirklich am Sync lag, unbestätigt (hängt davon ab, ob auf Rickys Handy Gist-Sync an ist); war es der Sync, ist dieser Text verloren.
- 4-Wochen-Plan (01.01.2027, Tests 65/66) nur simuliert: Wortzählung der Sprech-Probe bei echter 3-Min.-Erkennung am Handy, Qualität der Dauerfehler-Stichwörter (gleiche Gewohnheit = gleiches Stichwort?) unbestätigt. Neue Häppchen-Italienisch von Claude, nicht von Muttersprachler geprüft; männliche Formen (stanco, andato). Entfernte Startseiten-Teile: ob Ricky etwas vermisst, offen. Empfehlung echter Gesprächspartner (Lehrer/Tandem) 2–3×/Woche: Antwort offen.
- Wörter-Berg (30.12., Test 64) nur simuliert und mit Rickys Backup im Browser ausprobiert; ob 341 „wichtige“ zu viele sind, unbestätigt.
- Häppchen (30.12., Test 63) nur simuliert; Italienisch von Claude, nicht von Muttersprachler geprüft. Nach „La chiave“ gibt es noch keine nächste Reihe (Ricky entscheidet nach dem Test). Lernstands-Auswertung: `/mnt/project-files/haeppchen/analyse-lernstand-2026-12-30.md` (nicht im Repo).
- Hör-Probe (28.12., Test 62) nur simuliert; Selbsteinschätzung, keine echte Prüfung. Ältere Kapitel haben keine Probe (nur Nacherzähl-Wörter). Test 37 (Sprechen) scheitert auch auf main (nicht untersucht).
- Hörbuch bei gesperrtem Bildschirm (28.12., Test 61) nur simuliert: ob Android-Chrome mit gesperrtem Bildschirm wirklich weiterspielt und die Sperrbildschirm-Knöpfe zeigt, unbestätigt; Speicher bei langen Kapiteln (≈ 3 MB pro Minute) unbestätigt. Ob Rickys Handy einen Google-Schlüssel hat, unbestätigt.
- Fragen-Leiter (27.12., Test 59) nur simuliert: Qualität der Haiku-Fragen/Tipps, Treffsicherheit der Antwortprüfung bei echter Spracherkennung und Klang der deutschen Google-Stimme unbestätigt. Ob Rickys Handy einen Google-Schlüssel hat (sonst weiter Handy-Stimme), unbestätigt.
- Ursache der Schlüssel-Ablehnung (30.10. und 27.12.) unbewiesen. Mögliche Wege: altes Passwort per Browser-Autofill im Feld und „Speichern“ gedrückt; QR-Übertragung eines alten Schlüssels vom Computer; Schlüssel in der Console gelöscht. Erste zwei seit 27.12. abgefangen.
- Kurz meine Geschichte / Wo bin ich / Chatfenster (27.12., Tests 59/60) nur simuliert; Qualität der Haiku-Aufgaben und Chat-Antworten unbestätigt. Chat-Knopf ist während Ton-Runden ausgeblendet.
- Mitsprechen + Coach (26.12., Tests 57/58) nur simuliert: Erkennung draußen (Wind, Kopfhörer), Zeitfenster beim freien Erzählen (Ende nach 3 s Stille) und Qualität der Coach-Antworten unbestätigt. Offen: trägt Ricky beim Spazieren Kopfhörer?
- 🎬 Video-Geschichten (Test 53) nur simuliert: Einbetten des Videos am Handy und Schlüssel-Link am Handy unbestätigt; Übersetzungen von Claude geschrieben, nicht von Muttersprachler geprüft. Rechtliche Grauzone: fremder Text verschlüsselt im öffentlichen Repo (von Ricky so gewählt). Wortschatz-Passung wird erst nach dem Anlegen angezeigt (Wörter x/y sitzen). Ricky entscheidet nach dem Test, ob weitere Videos dazukommen.
- Stumme Stimme im Auto-Modus (11.12.2026): Ursache am Handy nicht bewiesen (Vermutung: Browser-Stimme hängt), Fix nur simuliert getestet. Kommt die Meldung oft, Karten ebenfalls auf Audiodateien umstellen.
- Gespräche: Italienisch nicht von Muttersprachler geprüft.
- Bei „Gut“ zeigte eine Karte immer „gleich“ – ob Fehler, unbestätigt.
- Alter Test zum Einstufungstest stürzt seit der Effizienz-Änderung ab (Hilfsfunktion fehlt). App nicht betroffen. Reparieren noch nicht entschieden.
- #46 Beispielsätze mit echter Claude-API noch ungetestet.
- 🗣 Nacherzählen/4-3-2 nur simuliert getestet (Test 38); Wortzählung bei 4 Min. Dauer-Erkennung am Handy unbestätigt. Wegweiser nur simuliert getestet (Test 39); Ricky wählt 30 Min. (18.12., Einstellung Tagesziel). Offen: 🎙-Knopf kleiner, solange der Wegweiser da ist? Ursache des leeren Kapitels (20.12.) unbekannt, nur abgefangen.
- Kapitel-Zusammenhang (22.12.) nur simuliert getestet (Test 47). Google-Stimmen (22.12.) nur simuliert getestet (Test 49): echter Schlüssel, Stimmenauswahl, Klang und Wiedergabe am Handy unbestätigt; Ricky muss Google-Cloud-Konto + Schlüssel anlegen. Nur Lesekapitel, nicht Hör-Dialoge/Texte. Handy-Stimmen mit Tonhöhe (Test 50) nur simuliert, ob Android-Chrome die Tonhöhe umsetzt, unbestätigt.
- 🎙 Sprechen nur simuliert getestet; Italienisch-Qualität von Haiku 5.5 und echte Kosten pro Gespräch unbestätigt.
- Karten-Prüfen-Knopf (Test 48) nur simuliert getestet; Qualität der Haiku-Korrekturen unbestätigt.
- Nie echt getestet (nur simuliert): Claude-API, Mikrofon/Kamera, Gerätestimmen, Gist-Sync.
- Bilder/Orte/Tagesauftrag (02.11.2026) nur simuliert getestet; Emoji-Darstellung hängt vom Gerät ab.
- Leises Sprechen wird im Auto schlecht erkannt (Rückmeldung 04.11.) – Chrome-Erkennung hat keine Empfindlichkeits-Einstellung.
- Klemmende Sätze (Test 35) und automatisches Teilen nur simuliert getestet.
- Auto-Modus nur simuliert getestet (Test 34); Erkennung bei Fahrgeräusch/Bluetooth unbekannt. „Verstehen“-Karten (`r:`) seit #58 dabei.
- Weitere Ideen aus dem Video (nicht gebaut): Vorlage-Insel „Kennenlernen“ als Frage-Antwort-Paare, Zähler „sichere Sätze“.
- Neue Wörter im Auto-Modus + Piep-Zeitfenster (25.12., Test 56) nur simuliert: ob die verschluckten Bewertungen wirklich an der Uhr vor dem Piep lagen, ist am Handy/Bluetooth unbestätigt (andere mögliche Ursache: Android beendet die Erkennung bei Stille früh und der Neustart verliert Sprache). Mehr Neue heißt in den Tagen danach mehr Wiederholungen.
- Test 51 (Schlüssel-QR) scheitert seit 24.12. auch auf main (QR-Bild nicht sichtbar), nicht untersucht.
- Kapitel neu schreiben / Plan / Anschluss-Satz (24.12., Test 55) nur simuliert getestet.
- Rhetorik-Ideen (nicht gebaut): Einwand-Rollenspiel, Ausdruck-Karteikarten, Sync, Kamera in Stufe „Frei“, Shorts aus langem Skript.
- Google-Stimme für Wörter/Sätze (Test 52) nur simuliert; Ladezeit am Handy, Bluetooth im Auto-Modus und Klang einzelner Wörter unbestätigt.
- Schlüssel-QR (Test 51) nur simuliert: Code im Test mit QR-Leser gelesen, echter Handy-Scan unbestätigt.
- Challenge (24.12.) nur simuliert getestet (Test 54); ob die Finale-Anweisung echte gute Enden liefert, unbestätigt. Minutenbalken + 🔥-Serie seit 24.12. von der Startseite genommen (Daten bleiben, unter ⭐ Abzeichen steht die Serie noch).
- Rhetorik-Skripte: Apps Script bereitgestellt (28.11.2026), am Chromebook verbunden. Handy per „📱 Aufs Handy übertragen“ (QR-Code) – echter Scan noch nicht bestätigt.

## 8. Wo steht was?
| Frage | Datei |
|---|---|
| Funktionen, Variablen, Datenformat der Lern-App | `lernen/TECHNIK.md` |
| Technik der Rhetorik-App | `rhetorik/TECHNIK.md` |
| Lernprinzipien, Funktionsliste, Übertragung auf andere Themen | `BAUPLAN.md` |
| Warum etwas so gebaut ist, was abgelehnt wurde | `VERLAUF.md` (vor größeren Änderungen lesen) |
| Bedienung für Nutzer | `lernen/README.md` |

Diese Datei bei jeder wichtigen Änderung aktuell halten (Abschnitte 6 und 7), ebenso die Kopie im Google-Drive-Ordner „Claude-Wissen“.
