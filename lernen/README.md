# Sprachtraining Italienisch & Englisch

Web-App (PWA) nach dem Ansatz „Vokabeln zuerst, Active Recall, Shadowing, Sprachinseln“. Läuft offline, Daten liegen lokal im Browser.

## Start: Satzbaukasten
Für die ersten Wochen: feste Satzmuster über dich selbst (Modalverb + Infinitiv, „Ich bin …“ mit m/w-Endung, „Ich mag …“, Grundfragen mit Rückfrage „E tu?“ / „And you?“). Eigene Verben lassen sich einsetzen. Der Drill erzeugt zufällige Sätze zum lauten Bilden; gute Sätze wandern per ➕ in die Insel „Satzbaukasten“ und damit in Wiederholung und Shadowing.

## Niveau
Einstufungstest (~5 Min.) über sechs Häufigkeitsstufen der Wortliste; sicher gewusste Stufen werden als bekannt übernommen und verteilt nachgeprüft. Danach grobe Stufe A0–B2 anhand der sicheren Wörter (kein offizielles Niveau). Die Zahl neuer Wörter pro Tag passt sich an Trefferquote und Rückstand an (abschaltbar).

## Gespräche (Claude)
Freie Gespräche oder Rollenspiele (Café, Weg fragen, Hotel …) per Sprache. Claude antwortet auf deinem Niveau mit deinen bekannten Wörtern, liest vor, korrigiert und liefert am Ende eine Auswertung mit Sätzen für die Insel „Gespräche“. Braucht einen eigenen API-Schlüssel (console.anthropic.com, Prepaid, Limit setzen); Schlüssel bleibt nur im Browser. Kostenschätzung in der App.

## Fotos & Eselsbrücken
Zu jedem Wort und jedem Inselsatz lässt sich ein eigenes Foto speichern (Kamera oder Galerie, verkleinert, nur auf diesem Gerät – nicht im Sync/Backup). Eselsbrücken lassen sich auf Deutsch einsprechen.

## Beschreiben (Claude)
Modus „🔎 Beschreiben“ unter Reden: Claude gibt eine Aufgabe („Such etwas Grünes und beschreib es“), du beschreibst in 2–3 Sätzen, Claude korrigiert und fragt nach. Optional mit Foto (📷).

## Bilder: Emoji & Foto-Jagd
Fast alle Wörter zeigen auf der Wortkarte ein Emoji – Dinge (🍞 Brot, 🚉 Bahnhof), aber auch Gefühle und Abstraktes als Merkhilfe (😨 Angst, 🕊️ Freiheit, 🐢 langsam); selbst Füllwörter bekommen ein frei gedeutetes Merkbild (➕ und, ✋ aber, 👌 ziemlich). Beim „Verstehen“ erst auf der Lösung. Abschaltbar in den Einstellungen. Wörter, die du mehrmals vergessen hast (ab 2× „Nochmal“), schlagen nach dem Aufdecken ein eigenes Foto vor – am besten draußen vom echten Ding.

## Orte-Karte & „📍 Ich bin hier“
Inseln erscheinen als Kacheln mit Bild und Fortschritt („x von y sitzen“). Pro Insel eintragen, **wo** du das im echten Leben brauchst (z. B. „Bar an der Ecke“), Bild per Tipp aufs Emoji ändern. Vor Ort „📍 Ich bin hier“: 5 Sätze dieses Ortes (zuerst die, die du schon übst, wacklige vorn) – Deutsch sehen, selbst sagen, antippen zum Prüfen. Ohne Bewertung.

## Tagesauftrag
Auf der Startseite jeden Tag ein kleiner Auftrag für draußen, je nach Lernstand: 🔎 Wörter-Jagd (Dinge mit Bild im Alltag entdecken und laut sagen), 📍 Ort-Auftrag („Ich bin hier“ an einem deiner Orte), 🗣️ Selbstgespräch (z. B. beim Kochen, mit 3 Sätzen, die schon sitzen), 📷 Foto-Jagd (klemmende Wörter fotografieren). „🔄 Anderer Auftrag“ wechselt, „✅ Geschafft“ gibt 5 Punkte; Ort- und Foto-Auftrag erledigen sich von selbst. Zählt im Wochenrückblick.

## ⛰ Wörter-Berg
Sind sehr viele Wörter fällig, steht unter Wörter → Abfragen „… Wörter fällig – die wichtigsten aussuchen“. Die App schlägt vor, was wichtig ist (Grundwortschatz und Wörter aus deinen Sätzen). Antippen schiebt ein Wort um. Der Rest ruht, der Lernstand bleibt. Sind die wichtigen fast geschafft, wachen jeden Tag 15 ruhende auf.

## 🍬 Häppchen
Oben auf der Startseite: eine kleine Geschichte in Häppchen à 4 Zeilen, nur mit Ton. Nachsprechen, mit deutschem Hinweis selbst sagen, alle vier erzählen, dann einen Satz auf dein Leben umbauen. Am Ende nur: „Konntest du die vier sagen?“ Ja → ✅, nächstes Mal das nächste Häppchen. Nein → nochmal. Die schwierigen Wörter aus dem Häppchen ruhen als Einzelkarte, bis es sitzt.

## 🎧 Geschichte mitsprechen
Startseite → „Geschichte mitsprechen“ (auch beim Nacherzählen und im Auto-Modus): das aktuelle Kapitel nur über Ton, in kleinen Stücken. Erst nachsprechen, dann nur mit deutschem Hinweis selbst sagen, dann das Stück frei erzählen, danach alles von Anfang an. Nichts wird bewertet, „Pause“/„Stopp“ per Sprache. Hörst du auf, geht es nächstes Mal dort weiter (erst kurz das Bisherige). Kostenlos.

## 🧭 Was jetzt?
Startseite → „Was jetzt?“: sag oder tippe, wo du bist und was los ist. Der Coach kennt deinen Stand, antwortet kurz (wird vorgelesen), gibt bei Bedarf 1–3 Sätze zum Üben und einen Knopf für genau eine passende Übung. Braucht den Claude-Schlüssel, geschätzt unter 0,1 Cent pro Frage.

Dazu oben bei „Was jetzt?“ zwei schnelle Wege: **📖 Kurz meine Geschichte**: 2–3 Sätze deiner Geschichte hören, nachsagen, dann leichte Fragen, bei denen die Antwort in der Frage steckt (Ja/Nein, eins von beiden, kleiner Satz). Hängt es, kommt erst ein Tipp. Knöpfe 🐢 Langsamer, ⏳ Mehr Zeit, 🔁 Nochmal, 🪶 Leichter (auch im 💬 Chat). Fragen schreibt Claude einmal pro Kapitel (geschätzt unter 1 Cent). **📍 Wo bin ich gerade?** – sag, wo du bist, und du wirst zu deiner Umgebung abgefragt. Auf jeder Seite unten rechts: **💬 Frag mich** – Fragen zu dem, was du gerade siehst.

## 🚗 Auto-Modus
Startseite → „Auto-Modus“: fällige Wörter und Sätze nur per Sprache, z. B. beim Autofahren (vor der Fahrt starten, Handy in die Halterung, Display bleibt an). Die App sagt es auf Deutsch, nach dem Piep antwortest du laut, sie liest die Lösung vor, nach dem Doppelpiep sagst du „richtig“, „teilweise“ oder „falsch“ (auch „gewusst“, „nochmal“, „schwer“, „leicht“). Die Töne kommen erst, wenn das Mikro wirklich zuhört. Nicht verstanden → Doppelpiep, nochmal sagen. Rückmeldung nur als Ton: heller Ton = richtig, zwei tiefe Töne = kommt nochmal, langer tiefer Ton = nicht verstanden (Karte kommt am Ende der Runde nochmal). Was du heute schon in der normalen Abfrage geübt hast, kommt im Auto-Modus heute nicht nochmal. Bei Wörtern wartet die App kürzer auf die Antwort als bei Sätzen. „Pause“, „weiter“, „Stopp“ gehen jederzeit. „später“ stellt eine Karte 3 Tage zurück. „Verstehen“-Karten laufen umgekehrt: die App sagt es auf Italienisch, du sagst, was es heißt. Neue Wörter kommen dazwischen: Die App sagt sie dir erst vor, du sprichst nach, ein paar Karten später wirst du gefragt. Ist alles Fällige geschafft, geht es mit neuen Wörtern weiter, bis du „Stopp“ sagst (abschaltbar mit dem Haken „Neue Wörter dazunehmen“). Nach dem Piep hast du 3 Sekunden, um anzufangen; wer schon spricht, wird nicht abgeschnitten. Braucht Internet für die Spracherkennung.

## Klemmende Sätze
Klappt ein Satz zweimal nicht („Nochmal“ – in einer Runde oder an verschiedenen Tagen), kommen zuerst die Wörter daraus, die noch nicht sitzen; danach der Satz wieder. Das wiederholt sich nach jedem weiteren zweiten „Nochmal“. Kostet nichts. Gilt in der Satz-Abfrage, in Text- und Lese-Runden und im Auto-Modus. Lange Sätze kannst du weiterhin von Hand mit ✂️ Aufteilen zerlegen (Claude, geschätzt 1–3 Cent pro Satz) – automatisch passiert das nicht.

## Eigene Texte
Unter Inseln → „📄 Texte“: eigene Texte einfügen (z. B. Liedtexte zum Mitlesen). Claude übersetzt Zeile für Zeile, Wort für Wort und erklärt Redewendungen (einmalige Kosten pro Text). Vorlesen mit Markierung, Wörter in die Wortliste übernehmen, einzelne Zeilen per ➕ in die Insel „Texte“ (Wiederholung & Shadowing).
Beim Speichern wird automatisch in ganze Sätze geordnet: Claude setzt kopierte Liedzeilen an echten Satzgrenzen neu zusammen (nur Wort-Nummern, der Wortlaut bleibt), übrig gebliebene Bruchstücke (≤ 2 Wörter) werden angehängt, dann wird übersetzt. Ohne Schlüssel nur Teilung an Satzzeichen. „🔄 Neu ordnen“ geht immer vom Originaltext aus; „↩ Ursprüngliche Zeilen“ stellt ihn wieder her.

## Grammatik
Inseln → „📐 Grammatik“: feste Reihenfolge (IT 31, EN 28 Lektionen, `data/grammar.js`), ein Muster pro Lektion, aufgebaut wie Training statt Vortrag:
1. **Hör hin und schau genau** – 6 ähnliche Sätze, in denen sich nur eins ändert (markiert), dazu die Frage „Was ändert sich?“; die Auflösung (Regel in 2–3 Sätzen) erst auf Tipp.
2. **Jetzt du** – 8 Spielformen: Satz umbauen („Sag es für ‚du‘“), Auswahl, Übersetzen; jede mit kurzer Erklärung und „❓ Warum?“.
3. **❓ Frag nach** – eigene Frage tippen oder sprechen, Claude antwortet zur Lektion (≈ 1–2 Cent); Fragen bleiben gespeichert.

Claude schreibt eine Lektion einmal (grob 5–10 Cent, Schätzung), danach gespeichert (auch im Sync). Ab 6/8 richtig geschafft. Fachwörter (Vokal, Verb, Plural …) bekommen beim ersten Vorkommen eine einfache Erklärung in Klammern (abschaltbar).

## Lesen
„📖 Lesen“ (Startseite, auch unter Texte): Claude schreibt eine Geschichte in Kapiteln zu einem Thema (Fußball, Reisen, Krimi, Alltag, Essen, Lustiges oder eigenes; Jugend-Modus eigene Themen), passend zum Wortschatz (Ziel ~95 % bekannte Wörter). Wort antippen → Bedeutung im Satz, Satzübersetzung, Anhören, ＋ Wortliste. Vorlesen mit Markierung (auch Schleife), 3 Verständnisfragen. „🃏 Wörter aus diesem Kapitel“: jedes Wort des Kapitels als Karteikarte (Wort + Satz → Bedeutung), Fortschritt „x von y sitzen“; nicht gewusste Wörter kommen sofort in die normale Abfrage. Nachgeschlagene Wörter kommen im nächsten Kapitel wieder vor; Fortsetzung über Kapitel-Zusammenfassungen. Grob 10–20 Cent pro Kapitel (Schätzung). Ganz oben auf der Startseite zeigt „🧭 Deine Lernzeit heute“ die vier Teile des Tages der Reihe nach (Lesen, Nacherzählen, Festigen, 4-3-2); „▶ Weiter“ führt zum nächsten offenen Teil, die Dauer richtet sich nach dem Tagesziel in den Einstellungen. „🗣 Nacherzählen“ unter jedem Kapitel: das Kapitel auf Italienisch/Englisch in eigenen Worten erzählen (Stichwörter helfen; fehlt ein Wort, „🇩🇪 Wort fehlt“ tippen und es auf Deutsch sagen), Claude macht daraus eine bessere Fassung (einmal laut vorlesen) und 2–3 Sätze für die Wiederholung (geschätzt unter 1 Cent); danach „⏱ 4-3-2“: dieselbe Geschichte in 4, 3 und 2 Minuten erzählen – macht flüssig, kostenlos.

## Wochen-Check
Wochenrückblick → „📝 Wochen-Check“: ca. 15 Auswahlfragen ohne KI – Wörter (Deutsch → Zielsprache), Wörter hören, Sätze verstehen, Grammatik aus geschafften Lektionen. Ergebnis pro Bereich, Vergleich mit der Vorwoche; „Das kannst du jetzt“ mit sicheren Wörtern, Sätzen, Grammatik. „Heute zuerst“ schlägt ihn ab Samstag vor.

## Wortpakete
Wörter → Neu: Auswahl „Häufigste Wörter zuerst“ oder ein Paket nach Situation (Begrüßung, Smalltalk, Zeit, Unterwegs, Einkaufen, Essen, Arbeit, Notfall; im Jugend-Modus Schule statt Arbeit, ohne Alkohol). `data/packs.js`; vorhandene Wörter werden wiederverwendet, fehlende als eigene Wörter angelegt.

## Heute zuerst
Karte oben auf „Heute“: 2–3 empfohlene Schritte in lerngerechter Reihenfolge, nach festen Regeln (keine KI): fällige Wiederholungen vor Neuem, höchstens 50 Wort-Wiederholungen pro Runde (Rückstand nach Pausen verteilen statt nachholen), lange vernachlässigte Sprech-Schritte (Sätze, Shadowing, Gespräch) nach vorn, neue Wörter bei großem Rückstand aussetzen.

## Gelernte Wörter anhören
Hören → „🧠 Gelernte Wörter“: Hör-Abfrage (Deutsch → Pause zum Selbst-Sagen → Lösung, zweimal) oder Anhören & Nachsprechen; schwierige Wörter zuerst, zuletzt geübte oder alle gemischt.

## Prüfen (Claude)
„🔍 Prüfen“ nach dem Aufdecken in der Satz-Abfrage, in der Wort-Abfrage und bei neuen Wörtern (≈ 1–3 Cent, Schätzung). Sätze: korrekt und natürlich? Deutsch passend? Vorschlag per „Übernehmen“, dazu Wort für Wort mit der Bedeutung im Satz (z. B. sei = bist-du statt sechs) – wird gespeichert und ersetzt danach die Wortlisten-Hilfe. Wörter: Übersetzung richtig? Weitere Bedeutungen/gleich geschriebene Wörter.

## Rückrichtung & Hör-Check
- Wörter → „Verstehen“: Wort hören → Bedeutung auf Deutsch sagen → aufdecken, bewerten. Eigene Wiederholungsplanung; ein Wort kommt erst dazu, wenn es in der Hauptrichtung (Deutsch → Zielsprache) sitzt (≥ 3 Tage Abstand). Höchstens 15 neue pro Tag, 30 pro Runde.
- Hören → Wörter: zusätzlich „Wort hören → Bedeutung sagen → Deutsch“ als Schleife.
- Hören → „👂 Hör-Check“: Satz nur hören, verstanden? Deutsch aufdecken. Ohne Bewertung/Planung; am Ende die nicht verstandenen Sätze zum Wiederholen.

## Hör-Dialoge (Claude)
Hören → „🎭 Dialoge“: Claude schreibt eine Alltagsszene (Café, Markt, Telefonat … oder eigene Situation) mit 2–4 Personen, optional mit Erzähler, auf deinem Niveau (Stufe aus den sicheren Wörtern, bekannte Wörter als Orientierung; natürliche Sprache geht vor). Mit Übersetzung, Wort-für-Wort und Erklärungen in einem Aufruf (grob 5–15 Cent, Schätzung). Wiedergabe mit eigener Gerätestimme pro Person: Unter „🗣️ Stimmen zuordnen“ einmal jede Gerätestimme anhören und Mann/Frau zuordnen (der Browser liefert das Geschlecht nicht). Fehlt eine passende Stimme, wird die Person über die Tonhöhe unterschieden. „Text verbergen“ zum reinen Hören, „🔁 Schleife“ für Dauerwiedergabe (gilt für alle Texte). Dialoge liegen bei den Texten (Zeilen per ➕ in die Wiederholung).

## Schwierige Sätze hören & shadowen
In Hören und Shadowing ist „⭐ Schwierige Sätze“ der Standard: Sätze, die in der Satz-Abfrage noch nicht sitzen, bei jedem Öffnen neu gemischt (beim Hör-Check mit Anzahl: die schwächsten, dann gemischt). Ein Satz fällt raus, sobald du ihn zweimal hintereinander an verschiedenen Tagen mit „Gut“ oder „Leicht“ bewertet hast; „Nochmal“ oder „Schwer“ holt ihn zurück. Bewertet wird nur in der Satz-Abfrage.

## Wörter aus deinen Sätzen
Neue Vokabeln kommen nicht stur nach Häufigkeit: Wörter der Wortliste, die in Sätzen vorkommen, die du gerade übst, werden vorgezogen – schwierige Sätze zuerst (Karte zeigt „aus deinem Satz“). Nach dem Aufdecken in der Satz-Abfrage zeigt die Wort-Hilfe die Wörter des Satzes, die noch nicht sicher sitzen. Erkennung über den Wortstamm (bicchieri → bicchiere); unregelmäßige Formen (sono → essere) werden nicht erkannt.

## Punkte, Abzeichen, Wochenrückblick
Punkte fürs Abrufen (gleich viel für jede Bewertung), neue Wörter, Drill, Shadowing, Gespräche, je Lernminute und +20 fürs Tagesziel; Ränge von 🌱 Neuling bis 👑 Meister(in); 16 Abzeichen für Meilensteine. Serie mit 2 Jokern pro Woche, Tagesziel einstellbar. Wochenrückblick mit Vorwochenvergleich und „Teilen“ (z. B. WhatsApp).

## Jugend-Modus
Einstellungen → „Über dich“: altersgerechte Regeln für Claude, Gesprächsthemen für Jugendliche (Schule, Hobbys, Eisdiele, Austauschschülerin …), Vorlage-Inseln „Über mich (Jugend)“, „Schule“, „Freunde & Freizeit“ (IT + EN), Satzbaukasten ohne „verheiratet“/Wein/Kaffee.

## Eltern-Sperre
Einstellungen → „👪 Eltern-Sperre“ mit PIN: KI-Gespräche (Reden) aus, Jugend-Modus fest an. Hör-Dialoge, Prüfen und Texte bleiben (mit Schlüssel unter `#talk/setup`). Nur auf diesem Gerät; die PIN wird nur als Hash gespeichert. Wer die Browserdaten löscht, löscht auch die Sperre.

## Tagesablauf (~30 Min.)
1. **Wörter** – neue Wörter mit eigener Eselsbrücke, danach Abfrage (Deutsch → Zielsprache) mit Wiederholungsplanung (SM-2).
2. **Sätze** – Sätze aus den Sprachinseln aktiv abrufen (sprechen, tippen oder im Kopf), aufdecken, bewerten.
3. **Hören** – Inseln in Schleife per Sprachausgabe; Zeit für Podcasts/Serien manuell eintragen.
4. **Shadowing** – anhören, nachsprechen, aufnehmen, vergleichen; optional Abgleich per Spracherkennung.
5. **Inseln** – eigene Sätze pro Thema anlegen (Deutsch + Übersetzung), auch als Liste einfügbar.

## Nutzung
- Hosting über GitHub Pages (Repo-Einstellungen → Pages → Branch wählen), dann `…/lernen/` öffnen und „Zum Startbildschirm hinzufügen“.
- Aufnahme und Spracherkennung brauchen HTTPS. Spracherkennung: Chrome/Edge/Safari; in Chrome nur online.
- Die Aussprache kommt aus den Stimmen des Geräts – ggf. italienische/englische Stimme im System installieren.
- Sync zwischen Geräten: Einstellungen → „Sync“ mit einem GitHub-Token (classic, nur Scope `gist`). Die Daten liegen als privates Gist in deinem Konto; zusammengeführt wird pro Eintrag nach Zeitstempel.
- Ohne Sync: Backup unter Einstellungen exportieren/importieren.

## Wortlisten
Je ~1500 Wörter (Italienisch, Englisch britisch), sortiert nach Häufigkeit laut [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (MIT). Die Übersetzungen sind ohne Wörterbuchabgleich erstellt – falsche Einträge in der App mit ✎ korrigieren.

## Import-Format
Eine Zeile pro Eintrag: `Zielsprache | Deutsch` (auch `;` oder Tab).

## 🗣️ Gespräche (Italienisch)
Startseite → „Gespräche üben“. 12 kurze Alltagsgespräche: anhören (Endlosschleife) oder mitsprechen (Runde 1 nachsprechen, 2 nur deutscher Hinweis, 3 ohne Hilfe). Kostenlos, ohne Mikrofon. „Alle fürs Auto laden“ einmal im WLAN antippen, dann geht es ohne Internet.
