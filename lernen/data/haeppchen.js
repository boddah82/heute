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
  // ---- 4-Wochen-Plan (01.01.2027, Ricky: „in 4 Wochen sprechen“): eine Reihe pro Wochenthema, Ich-Form, über das
  // eigene Leben, damit die Satzbausteine direkt beim Erzählen (🎤 Sprech-Probe „Wie war dein Tag?“) helfen.
  // Dauerbrenner aus dem Backup vom 30.12. stecken in der Form drin, die man beim Sprechen braucht. Männliche Formen
  // (stanco, andato), wie in „La chiave“. Italienisch von Claude, nicht von Muttersprachler geprüft.
  {
    id: 'la-mia-giornata', lang: 'it', title: 'La mia giornata', about: 'Woche 1: ein ganz normaler Tag – so erzählst du deinen',
    cast: [{ name: 'amico', g: 'm' }],
    bites: [
      {
        title: 'La mattina',
        lines: [
          ['Mi sveglio alle sei e mezza.', 'Ich wache um halb sieben (6:30) auf.'],
          ['Sono ancora stanco.', 'Ich bin noch müde.'],
          ['Faccio subito un caffè.', 'Ich mache mir sofort einen Kaffee.'],
          ['Poi porto fuori il cane.', 'Dann gehe ich mit dem Hund raus.'],
        ],
        pause: ['svegliarsi', 'ancora', 'subito', 'portare'],
        brick: {
          t: 'Mi sveglio alle …', de: 'Ich wache um … auf', tip: 'Mi sveglio heißt wörtlich: ich wecke mich. Das mi zeigt: das mache ich mit mir selbst.',
          ex: [['Mi sveglio alle sette.', 'Ich wache um sieben (7) auf.'], ['La domenica mi sveglio tardi.', 'Sonntags wache ich spät auf.']],
        },
      },
      {
        title: 'Al lavoro',
        lines: [
          ['Prendo la macchina e vado al lavoro.', 'Ich nehme das Auto und fahre zur Arbeit.'],
          ['Ci metto venti minuti.', 'Ich brauche zwanzig (20) Minuten.'],
          ['Al lavoro devo fare tante cose.', 'Bei der Arbeit muss ich viele Dinge erledigen.'],
          ['A volte è proprio troppo.', 'Manchmal ist es echt zu viel.'],
        ],
        pause: ['prendere', 'mettere', 'dovere', 'proprio'],
        brick: {
          t: 'Ci metto …', de: 'Ich brauche … (Zeit)', tip: 'Für Zeit sagt man nicht ho bisogno, sondern ci metto: ich brauche zehn Minuten = ci metto dieci minuti.',
          ex: [['Ci metto dieci minuti.', 'Ich brauche zehn (10) Minuten.'], ['Quanto ci metti?', 'Wie lange brauchst du?']],
        },
      },
      {
        title: 'La pausa',
        lines: [
          ['A mezzogiorno faccio una pausa.', 'Mittags mache ich Pause.'],
          ['Mangio qualcosa e chiamo un amico.', 'Ich esse etwas und rufe einen Freund an.'],
          ['«Ciao! Come va?»', '„Hallo! Wie läuft’s?“', 'amico'],
          ['«Bene, ma sono un po’ stanco.»', '„Gut, aber ich bin ein bisschen müde.“', ''],
        ],
        pause: ['fare', 'chiamare'],
        brick: {
          t: 'Chiamo …', de: 'Ich rufe … an', tip: 'chiamare = anrufen, rufen. Eselsbrücke: chiAmare – A wie Anruf. ChiEdere (fragen) und chiUdere (zumachen) klingen ähnlich.',
          ex: [['Chiamo mia sorella.', 'Ich rufe meine Schwester an.'], ['Ti chiamo stasera.', 'Ich rufe dich heute Abend an.']],
        },
      },
      {
        title: 'Dopo il lavoro',
        lines: [
          ['Finisco alle cinque.', 'Ich mache um fünf (5) Schluss.'],
          ['Dopo il lavoro torno subito a casa.', 'Nach der Arbeit fahre ich gleich nach Hause.'],
          ['Il cane mi aspetta già alla porta.', 'Der Hund wartet schon an der Tür auf mich.'],
          ['Usciamo insieme nel parco.', 'Wir gehen zusammen in den Park.'],
        ],
        pause: ['finire', 'dopo', 'tornare', 'già', 'uscire'],
        brick: {
          t: 'Dopo il lavoro …', de: 'Nach der Arbeit …', tip: 'dopo = nach, danach. Setz es einfach vor jedes Ereignis: dopo cena, dopo la doccia.',
          ex: [['Dopo il lavoro faccio sport.', 'Nach der Arbeit mache ich Sport.'], ['Dopo cena guardo la TV.', 'Nach dem Abendessen schaue ich fern.']],
        },
      },
      {
        title: 'La sera',
        lines: [
          ['La sera cucino qualcosa di semplice.', 'Abends koche ich etwas Einfaches.'],
          ['Se sono stanco, ordino una pizza.', 'Wenn ich müde bin, bestelle ich eine Pizza.'],
          ['Poi guardo un po’ la TV.', 'Dann schaue ich ein bisschen fern.'],
          ['Oppure studio l’italiano.', 'Oder ich lerne Italienisch.'],
        ],
        pause: ['se', 'poi'],
        brick: {
          t: 'Se sono stanco, …', de: 'Wenn ich müde bin, …', tip: 'se = wenn, falls. Danach kommt ganz normal der Satz, nichts ändert sich.',
          ex: [['Se piove, resto a casa.', 'Wenn es regnet, bleibe ich zu Hause.'], ['Se ho tempo, vado a correre.', 'Wenn ich Zeit habe, gehe ich laufen.']],
        },
      },
      {
        title: 'A letto',
        lines: [
          ['Vado a letto verso le undici.', 'Ich gehe gegen elf (11) ins Bett.'],
          ['Chiudo gli occhi e penso alla giornata.', 'Ich schließe die Augen und denke an den Tag.'],
          ['Non mi ricordo tutto.', 'Ich erinnere mich nicht an alles.'],
          ['Ma domani è un altro giorno.', 'Aber morgen ist ein neuer Tag.'],
        ],
        pause: ['chiudere', 'pensare', 'ricordare'],
        brick: {
          t: 'Penso a …', de: 'Ich denke an …', tip: 'penso a = ich denke an. Das a ist das deutsche an. Alla ist a + la.',
          ex: [['Penso a te.', 'Ich denke an dich.'], ['Penso alle vacanze.', 'Ich denke an den Urlaub.']],
        },
      },
    ],
  },
  {
    id: 'ieri', lang: 'it', title: 'Ieri', about: 'Woche 2: erzählen, was du gestern gemacht hast',
    cast: [{ name: 'amico', g: 'm' }],
    bites: [
      {
        title: 'In fretta',
        lines: [
          ['Ieri mi sono svegliato tardi.', 'Gestern bin ich spät aufgewacht.'],
          ['Ho dormito male.', 'Ich habe schlecht geschlafen.'],
          ['Ho fatto colazione in fretta.', 'Ich habe schnell gefrühstückt.'],
          ['E sono uscito di corsa.', 'Und bin schnell los.'],
        ],
        pause: ['dormire', 'fare', 'uscire'],
        brick: {
          t: 'Ho fatto …', de: 'Ich habe … gemacht', tip: 'Ho + fatto: ich habe gemacht. So erzählst du fast alles von gestern: ho mangiato, ho lavorato, ho dormito.',
          ex: [['Ho fatto la spesa.', 'Ich habe eingekauft.'], ['Ho fatto una passeggiata.', 'Ich habe einen Spaziergang gemacht.']],
        },
      },
      {
        title: 'Il traffico',
        lines: [
          ['Sono andato al lavoro in macchina.', 'Ich bin mit dem Auto zur Arbeit gefahren.'],
          ['C’era tanto traffico.', 'Es war viel Verkehr.'],
          ['Sono arrivato con dieci minuti di ritardo.', 'Ich bin zehn (10) Minuten zu spät gekommen.'],
          ['Per fortuna nessuno ha detto niente.', 'Zum Glück hat niemand etwas gesagt.'],
        ],
        pause: ['andare', 'dire'],
        brick: {
          t: 'Sono andato …', de: 'Ich bin … gegangen / gefahren', tip: 'Bei Bewegung (gehen, kommen, ankommen, zurückkommen) sagt man sono statt ho – wie im Deutschen: ich BIN gegangen.',
          ex: [['Sono andato al supermercato.', 'Ich bin in den Supermarkt gegangen.'], ['Sono tornato tardi.', 'Ich bin spät zurückgekommen.']],
        },
      },
      {
        title: 'Un favore',
        lines: [
          ['A pranzo mi ha chiamato un collega.', 'Mittags hat mich ein Kollege angerufen.'],
          ['Mi ha chiesto un favore.', 'Er hat mich um einen Gefallen gebeten.'],
          ['Ho detto di sì, ovviamente.', 'Ich habe natürlich ja gesagt.'],
          ['Ma poi ho dimenticato tutto!', 'Aber dann habe ich alles vergessen!'],
        ],
        pause: ['chiamare', 'chiedere', 'dimenticare'],
        brick: {
          t: 'Mi ha chiesto …', de: 'Er / sie hat mich gefragt …', tip: 'chiesto ist das „gefragt“ von chiedere. Eselsbrücke: chi? heißt wer? – wer fragt, chiede.',
          ex: [['Mi ha chiesto come sto.', 'Er hat mich gefragt, wie es mir geht.'], ['Mi ha chiesto il numero.', 'Sie hat mich nach der Nummer gefragt.']],
        },
      },
      {
        title: 'Il pomeriggio',
        lines: [
          ['Il pomeriggio ho lavorato tanto.', 'Am Nachmittag habe ich viel gearbeitet.'],
          ['Ho finito alle sei.', 'Um sechs (6) war ich fertig.'],
          ['Poi sono passato al supermercato.', 'Dann bin ich noch beim Supermarkt vorbei.'],
          ['Ho comprato il pane e il latte.', 'Ich habe Brot und Milch gekauft.'],
        ],
        pause: ['finire', 'poi'],
        brick: {
          t: 'Ho comprato …', de: 'Ich habe … gekauft', tip: '-are wird -ato: comprare → comprato, lavorare → lavorato, mangiare → mangiato. Eine Regel, hunderte Verben.',
          ex: [['Ho comprato un regalo.', 'Ich habe ein Geschenk gekauft.'], ['Ho mangiato una pizza.', 'Ich habe eine Pizza gegessen.']],
        },
      },
      {
        title: 'La sera',
        lines: [
          ['La sera ho visto un film.', 'Abends habe ich einen Film gesehen.'],
          ['Non mi è piaciuto tanto.', 'Er hat mir nicht so gefallen.'],
          ['Allora ho messo un po’ di musica.', 'Also habe ich ein bisschen Musik angemacht.'],
          ['E ho letto un libro sul divano.', 'Und ich habe auf dem Sofa ein Buch gelesen.'],
        ],
        pause: ['vedere', 'mettere'],
        brick: {
          t: 'Ho visto …', de: 'Ich habe … gesehen', tip: 'visto = gesehen. Kennst du aus „La chiave“: hai visto? = hast du gesehen? Ho visto = ich habe gesehen.',
          ex: [['Ho visto un amico.', 'Ich habe einen Freund getroffen.'], ['Ho visto una bella foto.', 'Ich habe ein schönes Foto gesehen.']],
        },
      },
      {
        title: 'Com’è andata?',
        lines: [
          ['«Allora, com’è andata ieri?»', '„Und, wie war’s gestern?“', 'amico'],
          ['«Una giornata normale.»', '„Ein ganz normaler Tag.“', ''],
          ['«Ho lavorato, sono tornato a casa…»', '„Ich habe gearbeitet, bin nach Hause gekommen …“', ''],
          ['«…e ho dormito come un sasso.»', '„… und habe geschlafen wie ein Stein.“', ''],
        ],
        pause: ['tornare'],
        brick: {
          t: 'Com’è andata?', de: 'Wie war’s? / Wie ist es gelaufen?', tip: 'Com’è andata? passt für alles Vergangene: Urlaub, Arzt, Prüfung. Antwort: è andata bene – es lief gut.',
          ex: [['Com’è andata al lavoro?', 'Wie war’s bei der Arbeit?'], ['È andata bene, grazie.', 'Es lief gut, danke.']],
        },
      },
    ],
  },
  {
    id: 'i-miei-piani', lang: 'it', title: 'I miei piani', about: 'Woche 3: was du vorhast und was du dir wünschst',
    cast: [{ name: 'amico', g: 'm' }, { name: 'capo', g: 'm' }],
    bites: [
      {
        title: 'Il fine settimana',
        lines: [
          ['Questo fine settimana voglio riposare.', 'Dieses Wochenende will ich mich ausruhen.'],
          ['Sabato mattina dormo fino a tardi.', 'Am Samstagmorgen schlafe ich lange.'],
          ['Poi forse vado al mercato.', 'Dann gehe ich vielleicht auf den Markt.'],
          ['Non ho ancora deciso.', 'Ich habe mich noch nicht entschieden.'],
        ],
        pause: ['volere', 'forse', 'ancora'],
        brick: {
          t: 'Voglio …', de: 'Ich will …', tip: 'voglio = ich will. Im Café höflicher: vorrei (ich hätte gern). Unter Freunden ist voglio ganz normal.',
          ex: [['Voglio dormire.', 'Ich will schlafen.'], ['Voglio imparare l’italiano.', 'Ich will Italienisch lernen.']],
        },
      },
      {
        title: 'Con gli amici',
        lines: [
          ['Domenica vedo degli amici.', 'Am Sonntag treffe ich Freunde.'],
          ['Andiamo a mangiare in pizzeria.', 'Wir gehen in die Pizzeria essen.'],
          ['Se fa bello, mangiamo fuori.', 'Wenn schönes Wetter ist, essen wir draußen.'],
          ['Porto anche il cane.', 'Ich nehme auch den Hund mit.'],
        ],
        pause: ['vedere', 'se', 'portare'],
        brick: {
          t: 'Se fa bello, …', de: 'Wenn schönes Wetter ist, …', tip: 'Das Wetter „macht“ auf Italienisch: fa bello, fa freddo, fa caldo.',
          ex: [['Se fa freddo, resto a casa.', 'Wenn es kalt ist, bleibe ich zu Hause.'], ['Se fa caldo, andiamo al mare.', 'Wenn es heiß ist, fahren wir ans Meer.']],
        },
      },
      {
        title: 'Posso?',
        lines: [
          ['Lunedì devo parlare con il capo.', 'Am Montag muss ich mit dem Chef reden.'],
          ['Vorrei chiedere un giorno libero.', 'Ich möchte um einen freien Tag bitten.'],
          ['«Scusi, posso venire un’ora più tardi?»', '„Entschuldigung, darf ich eine Stunde später kommen?“', ''],
          ['«Sì, certo, nessun problema.»', '„Ja, klar, kein Problem.“', 'capo'],
        ],
        pause: ['potere', 'venire', 'chiedere'],
        brick: {
          t: 'Posso …?', de: 'Darf ich … / Kann ich …?', tip: 'Posso? ist das Zauberwort für fast alles: posso entrare? posso pagare con la carta?',
          ex: [['Posso pagare con la carta?', 'Kann ich mit Karte zahlen?'], ['Posso sedermi qui?', 'Darf ich mich hier hinsetzen?']],
        },
      },
      {
        title: 'Le vacanze',
        lines: [
          ['Quest’estate vorrei andare in Italia.', 'Diesen Sommer möchte ich nach Italien fahren.'],
          ['Penso di andare in Sicilia.', 'Ich überlege, nach Sizilien zu fahren.'],
          ['Lì voglio parlare solo italiano.', 'Dort will ich nur Italienisch sprechen.'],
          ['Quindi studio un po’ ogni giorno.', 'Darum lerne ich jeden Tag ein bisschen.'],
        ],
        pause: ['pensare', 'quindi'],
        brick: {
          t: 'Vorrei andare …', de: 'Ich möchte … fahren / gehen', tip: 'vorrei = ich möchte. Danach einfach die Grundform: vorrei andare, vorrei mangiare, vorrei dormire.',
          ex: [['Vorrei andare a Roma.', 'Ich möchte nach Rom fahren.'], ['Vorrei andare al mare.', 'Ich möchte ans Meer fahren.']],
        },
      },
      {
        title: 'Un sogno',
        lines: [
          ['Un giorno vorrei vivere al mare.', 'Eines Tages möchte ich am Meer leben.'],
          ['Una casa piccola, con un giardino.', 'Ein kleines Haus mit Garten.'],
          ['La mattina porto il cane in spiaggia.', 'Morgens gehe ich mit dem Hund an den Strand.'],
          ['E la sera mangio pesce fresco.', 'Und abends esse ich frischen Fisch.'],
        ],
        pause: ['portare'],
        brick: {
          t: 'Un giorno vorrei …', de: 'Eines Tages möchte ich …', tip: 'un giorno = eines Tages. Damit erzählst du Träume, ganz ohne schwierige Zeitform.',
          ex: [['Un giorno vorrei imparare la chitarra.', 'Eines Tages möchte ich Gitarre lernen.'], ['Un giorno vorrei vedere il Giappone.', 'Eines Tages möchte ich Japan sehen.']],
        },
      },
      {
        title: 'Ci vediamo',
        lines: [
          ['«Ci vediamo sabato?»', '„Sehen wir uns am Samstag?“', ''],
          ['«Sabato non posso, devo lavorare.»', '„Samstag kann ich nicht, ich muss arbeiten.“', 'amico'],
          ['«Allora domenica?»', '„Dann Sonntag?“', ''],
          ['«Perfetto! Ti chiamo domani.»', '„Perfekt! Ich ruf dich morgen an.“', 'amico'],
        ],
        pause: ['potere', 'dovere', 'chiamare'],
        brick: {
          t: 'Ci vediamo …', de: 'Wir sehen uns …', tip: 'Ci vediamo = wir sehen uns. Allein auch als Abschied: ci vediamo! = bis dann!',
          ex: [['Ci vediamo domani.', 'Wir sehen uns morgen.'], ['Ci vediamo alle otto?', 'Sehen wir uns um acht (8)?']],
        },
      },
    ],
  },
  {
    id: 'un-problema', lang: 'it', title: 'Un problema', about: 'Woche 4: Arzt, Apotheke, Laden, Handwerker – Hilfe holen',
    cast: [{ name: 'medico', g: 'm' }, { name: 'farmacista', g: 'f' }, { name: 'idraulico', g: 'm' }],
    bites: [
      {
        title: 'Mi fa male',
        lines: [
          ['Stamattina mi fa male la schiena.', 'Heute Morgen tut mir der Rücken weh.'],
          ['Chiamo il medico.', 'Ich rufe beim Arzt an.'],
          ['«Buongiorno, vorrei un appuntamento.»', '„Guten Tag, ich hätte gern einen Termin.“', ''],
          ['«Può venire oggi alle quattro?»', '„Können Sie heute um vier (4) kommen?“', 'medico'],
        ],
        pause: ['chiamare', 'potere', 'venire'],
        brick: {
          t: 'Mi fa male …', de: 'Mir tut … weh', tip: 'Mi fa male la testa: wörtlich „mir macht weh der Kopf“. Einfach das Körperteil tauschen: la gola (Hals), il piede (Fuß).',
          ex: [['Mi fa male la testa.', 'Mir tut der Kopf weh.'], ['Mi fa male il ginocchio.', 'Mir tut das Knie weh.']],
        },
      },
      {
        title: 'Dal medico',
        lines: [
          ['«Da quanto tempo ha dolore?»', '„Seit wann haben Sie Schmerzen?“', 'medico'],
          ['«Da tre giorni, più o meno.»', '„Seit drei (3) Tagen, ungefähr.“', ''],
          ['«Ha preso qualcosa?»', '„Haben Sie etwas genommen?“', 'medico'],
          ['«No, niente. Che cosa mi consiglia?»', '„Nein, nichts. Was empfehlen Sie mir?“', ''],
        ],
        pause: ['prendere', 'consigliare', 'il dolore'],
        brick: {
          t: 'Da tre giorni', de: 'Seit drei Tagen', tip: 'da = seit. Und Italiener sagen dabei die Gegenwart: studio da tre mesi = ich lerne seit drei Monaten.',
          ex: [['Studio italiano da tre mesi.', 'Ich lerne seit drei (3) Monaten Italienisch.'], ['Abito qui da due anni.', 'Ich wohne seit zwei (2) Jahren hier.']],
        },
      },
      {
        title: 'In farmacia',
        lines: [
          ['Poi vado in farmacia.', 'Dann gehe ich in die Apotheke.'],
          ['«Buongiorno, ho bisogno di questa medicina.»', '„Guten Tag, ich brauche dieses Medikament.“', ''],
          ['«Ecco. La prenda due volte al giorno.»', '„Bitte schön. Nehmen Sie es zweimal am Tag.“', 'farmacista'],
          ['«Grazie. Quanto costa?»', '„Danke. Was kostet es?“', ''],
        ],
        pause: ['il bisogno', 'la volta', 'la farmacia'],
        brick: {
          t: 'Ho bisogno di …', de: 'Ich brauche …', tip: 'Ho bisogno di: wörtlich „ich habe Bedarf an“. Danach ein Ding oder eine Grundform: ho bisogno di dormire.',
          ex: [['Ho bisogno di aiuto.', 'Ich brauche Hilfe.'], ['Ho bisogno di un taxi.', 'Ich brauche ein Taxi.']],
        },
      },
      {
        title: 'Nel negozio',
        lines: [
          ['Ho comprato una giacca, ma è troppo piccola.', 'Ich habe eine Jacke gekauft, aber sie ist zu klein.'],
          ['Torno al negozio con lo scontrino.', 'Ich gehe mit dem Kassenzettel zurück in den Laden.'],
          ['«Scusi, mi può aiutare?»', '„Entschuldigung, können Sie mir helfen?“', ''],
          ['«Posso cambiarla con una più grande?»', '„Kann ich sie gegen eine größere tauschen?“', ''],
        ],
        pause: ['tornare', 'aiutare', 'potere'],
        brick: {
          t: 'Mi può …?', de: 'Können Sie mir …?', tip: 'Mi può …? ist höflich (Sie) und passt überall: mi può aiutare, mi può dire, mi può dare.',
          ex: [['Mi può dire dov’è la stazione?', 'Können Sie mir sagen, wo der Bahnhof ist?'], ['Mi può portare il conto?', 'Können Sie mir die Rechnung bringen?']],
        },
      },
      {
        title: 'Acqua in cucina',
        lines: [
          ['In cucina esce acqua dal lavandino.', 'In der Küche läuft Wasser aus der Spüle.'],
          ['Chiudo subito l’acqua.', 'Ich drehe sofort das Wasser ab.'],
          ['Chiamo un idraulico: «È urgente!»', 'Ich rufe einen Klempner an: „Es ist dringend!“', ''],
          ['«Arrivo tra un’ora.»', '„Ich bin in einer Stunde da.“', 'idraulico'],
        ],
        pause: ['uscire', 'chiudere', 'subito', 'tra'],
        brick: {
          t: 'Chiudo …', de: 'Ich mache … zu', tip: 'chiudere = zumachen (Tür, Wasser, Laden). Eselsbrücke: chiUdere hat ein u wie zU. ChiEdere (fragen) hat ein e.',
          ex: [['Chiudo la porta.', 'Ich mache die Tür zu.'], ['A che ora chiude il negozio?', 'Um wie viel Uhr macht der Laden zu?']],
        },
      },
      {
        title: 'Tutto a posto',
        lines: [
          ['L’idraulico arriva e guarda il tubo.', 'Der Klempner kommt und schaut sich das Rohr an.'],
          ['«Ecco il problema. Ci metto dieci minuti.»', '„Da ist das Problem. Ich brauche zehn (10) Minuten.“', 'idraulico'],
          ['Dopo un quarto d’ora è tutto a posto.', 'Nach einer Viertelstunde ist alles in Ordnung.'],
          ['«Grazie mille! Quanto le devo?»', '„Vielen Dank! Was bin ich Ihnen schuldig?“', ''],
        ],
        pause: ['dopo', 'mettere', 'dovere'],
        brick: {
          t: 'Quanto le devo?', de: 'Was bin ich Ihnen schuldig?', tip: 'devo heißt ich muss – aber auch ich schulde. Quanto le devo? fragst du nach jeder Arbeit: Handwerker, Friseur, Taxi.',
          ex: [['Quanto le devo per il caffè?', 'Was bin ich Ihnen für den Kaffee schuldig?'], ['Quanto ti devo?', 'Was schulde ich dir?']],
        },
      },
    ],
  },
];
