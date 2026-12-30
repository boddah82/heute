// 🍬 Geschichten in Häppchen (30.12.2026, Rückmeldung Ricky: „40 Zeilen am Stück sind zu viel, nur die Anfangssätze
// sitzen“). Je Häppchen 4 Zeilen Alltagssprache, Ich-Form, fast nur Wörter, die laut Rickys Lernstand sitzen.
// In jedem Häppchen stecken 2–3 „Dauerbrenner“ (Wortkarten mit 5× oder öfter „Nochmal“) in der Form, die man beim
// Sprechen braucht (devo, prendo, chiede …). Ihre Einzelkarten ruhen, bis das Häppchen geschafft ist (pause = Wörter
// wie in der Wortliste, ohne „w:“). brick = Satzbaustein zum Umbauen aufs eigene Leben, tip = Lehrer-Tipp.
// Italienisch von Claude geschrieben, nicht von Muttersprachler geprüft. Zahlen ausgeschrieben.
window.HAEPPCHEN = [
  {
    id: 'la-chiave', lang: 'it', title: 'La chiave', about: 'Der Schlüssel ist weg – und taucht im Zug wieder auf',
    cast: [{ name: 'Giulia', g: 'f' }, { name: 'signore', g: 'm' }, { name: 'capo', g: 'm' }],
    bites: [
      {
        title: "Dov'è?",
        lines: [
          ['Devo andare al lavoro.', 'Ich muss zur Arbeit.'],
          ["Ma dov'è la chiave?", 'Aber wo ist der Schlüssel?'],
          ['Cerco sul tavolo, cerco nella borsa.', 'Ich suche auf dem Tisch, ich suche in der Tasche.'],
          ['Niente. È tardi.', 'Nichts. Es ist spät.'],
        ],
        pause: ['dovere', 'andare'],
        brick: {
          t: 'Devo …', de: 'Ich muss …', tip: 'Devo heißt: ich muss. Das o am Ende heißt fast immer: ich.',
          ex: [['Devo lavorare.', 'Ich muss arbeiten.'], ['Devo chiamare un amico.', 'Ich muss einen Freund anrufen.']],
        },
      },
      {
        title: 'Chiamo Giulia',
        lines: [
          ['Chiamo Giulia.', 'Ich rufe Giulia an.'],
          ['«Hai visto la chiave della macchina?»', '„Hast du den Autoschlüssel gesehen?“', ''],
          ['«No. Hai guardato nella giacca?»', '„Nein. Hast du in der Jacke geschaut?“', 'Giulia'],
          ['«Sì, già due volte!»', '„Ja, schon zweimal!“', ''],
        ],
        pause: ['chiamare', 'vedere', 'già', 'la volta'],
        brick: {
          t: 'Hai visto …?', de: 'Hast du … gesehen?', tip: 'Hai visto: hast du gesehen. Hai heißt du hast, und visto ist gesehen.',
          ex: [['Hai visto il mio telefono?', 'Hast du mein Handy gesehen?'], ['Hai visto il cane?', 'Hast du den Hund gesehen?']],
        },
      },
      {
        title: 'Il treno',
        lines: [
          ['Va bene, prendo il treno.', 'Na gut, ich nehme den Zug.'],
          ['Vado alla stazione a piedi.', 'Ich gehe zu Fuß zum Bahnhof.'],
          ['Fa freddo e sono stanco.', 'Es ist kalt und ich bin müde.'],
          ['Il treno parte tra cinque minuti.', 'Der Zug fährt in fünf (5) Minuten ab.'],
        ],
        pause: ['prendere', 'fare', 'partire', 'tra'],
        brick: {
          t: 'Prendo …', de: 'Ich nehme …', tip: 'Prendo heißt: ich nehme. Im Café und beim Bus sagt man es genauso.',
          ex: [['Prendo un caffè.', 'Ich nehme einen Kaffee.'], ["Prendo l'autobus.", 'Ich nehme den Bus.']],
        },
      },
      {
        title: 'Sul treno',
        lines: [
          ["Sul treno c'è un signore.", 'Im Zug sitzt ein Herr.'],
          ['Ha una chiave in mano.', 'Er hat einen Schlüssel in der Hand.'],
          ['Mi guarda e dice: «Scusi, è sua?»', 'Er schaut mich an und sagt: „Entschuldigung, gehört der Ihnen?“', 'signore'],
          ['È la mia chiave!', 'Das ist mein Schlüssel!'],
        ],
        pause: ['dire', 'suo'],
        brick: {
          t: "C'è …", de: 'Da ist … / Gibt es …?', tip: "C'è heißt: da ist, es gibt. Mit Fragezeichen fragst du, ob es etwas gibt.",
          ex: [["C'è un bar qui vicino?", 'Gibt es hier in der Nähe eine Bar?'], ["Non c'è nessuno.", 'Es ist niemand da.']],
        },
      },
      {
        title: 'Per terra',
        lines: [
          ["«Dove l'ha trovata?»", '„Wo haben Sie ihn gefunden?“', ''],
          ['«Per terra, vicino alla porta.»', '„Auf dem Boden, neben der Tür.“', 'signore'],
          ['«Grazie mille! Mi ha salvato la giornata.»', '„Tausend Dank! Sie haben mir den Tag gerettet.“', ''],
          ['«Di niente. Buona giornata!»', '„Keine Ursache. Schönen Tag noch!“', 'signore'],
        ],
        pause: [],
        brick: {
          t: 'vicino a …', de: 'neben … / in der Nähe von …', tip: 'Vicino heißt nah. Vicino a casa mia: in der Nähe von meinem Zuhause.',
          ex: [['Abito vicino alla stazione.', 'Ich wohne in der Nähe vom Bahnhof.'], ['Il telefono è vicino al letto.', 'Das Handy liegt neben dem Bett.']],
        },
      },
      {
        title: 'In ritardo',
        lines: [
          ['Arrivo al lavoro in ritardo.', 'Ich komme zu spät zur Arbeit.'],
          ['Il capo mi chiede: «Tutto bene?»', 'Der Chef fragt mich: „Alles gut?“', 'capo'],
          ['«Sì. Ho perso la chiave…»', '„Ja. Ich hatte den Schlüssel verloren …“', ''],
          ["«…e poi l'ho ritrovata sul treno.»", '„… und dann im Zug wiedergefunden.“', ''],
        ],
        pause: ['chiedere', 'poi'],
        brick: {
          t: 'Ho perso …', de: 'Ich habe … verloren / verpasst', tip: 'Eselsbrücke: chi heißt wer. Wer fragt, sagt chi, also chiedere: fragen. Chiudere ist zumachen, chiamare ist rufen.',
          ex: [['Ho perso il telefono.', 'Ich habe mein Handy verloren.'], ['Ho perso il treno.', 'Ich habe den Zug verpasst.']],
        },
      },
    ],
  },
];
