# Scheda per il Microsoft Store (italiano)

I testi sono pronti da incollare nei campi di Partner Center con lo stesso nome.

## Nome del prodotto

Postilla

Se il nome è già preso: `Postilla: note su PDF e Word`

## Descrizione breve

Postilla è un lettore di PDF e Word per fare revisioni veloci. Selezioni un passaggio, scrivi la nota e premi Invio, oppure correggi il testo sul posto. Poi passi le note alla tua AI o le salvi come commenti veri in Word o PDF.

## Descrizione

Postilla è un'app gratuita per Windows 11 che serve a leggere, annotare, correggere e revisionare documenti PDF e Word. È pensata per chi rivede testi lunghi: tesi, articoli scientifici, relazioni, contratti, capitoli di libro.

Selezioni un passaggio, scrivi che cosa non va, premi Invio e continui a leggere. Ogni nota conserva il testo citato, la pagina, la sezione e il contesto, quindi chi la riceve sa dove intervenire, che sia una persona o un'intelligenza artificiale.

COME SI USA POSTILLA

1. Apri un PDF o un documento Word, anche trascinandolo nella finestra.
2. Seleziona il testo e scrivi la nota. Scegli se è una correzione, un punto non chiaro o una domanda.
3. Copia tutte le note per la tua AI con un clic, oppure salva una copia del documento con i commenti dentro.
4. Controlla le risposte accanto al testo e segna risolto ciò che va bene.

CHE COSA PUOI FARE

• Annotare testo, figure, tabelle e pagine scansionate.
• Modificare il testo di un PDF o di un file .docx: clicchi un paragrafo e lo riscrivi, mantenendo carattere e formattazione. Nelle formule cambi lettere e numeri.
• Selezionare un passaggio che continua nella pagina dopo: intestazioni, piè di pagina e numeri di pagina restano fuori dalla nota.
• Trasformare in note i commenti che un revisore ha lasciato in un file Word, rispondere e riportarli in Word.
• Tradurre una parola o una frase mentre leggi. La traduzione avviene sul PC.
• Salvare versioni del documento con le sue note e tornare indietro quando vuoi.
• Salvare una copia nella cartella di Google Drive, OneDrive, Dropbox o iCloud presente sul PC.
• Tenere aperti più documenti in schede e riprendere dalla pagina in cui eri.
• Scegliere lo stile dell'app e il colore delle pagine, anche scuro per leggere la sera.

DOMANDE FREQUENTI

Postilla è gratis?
Sì. Non ha pubblicità, abbonamenti o account.

I miei documenti vengono caricati su internet?
Postilla non li carica: usa la rete solo per scaricare le lingue per la traduzione. Se scegli «Salva nel cloud», o se il documento è già in una cartella sincronizzata, a caricarlo è il programma del tuo cloud.

Postilla modifica il documento originale?
Solo se lo chiedi tu. Mentre leggi e annoti l'originale non viene toccato, e i commenti finiscono in una copia. Se accendi Modifica cambi il testo del documento aperto: prima Postilla ne salva una versione, così puoi sempre tornare indietro.

Si può modificare il testo di un PDF con Postilla?
Sì. Il paragrafo viene riscritto e reimpaginato nella stessa pagina. Se il testo nuovo è troppo lungo per lo spazio, Postilla lo segnala. Non si modificano le scansioni e i PDF protetti o firmati.

Con quale AI funziona?
Con quella che preferisci. Postilla non contiene un'AI: prepara le note con il passaggio citato e le istruzioni, e tu le incolli in ChatGPT, Claude, Gemini, Copilot o altri.

Serve Microsoft Word?
Solo per aprire i file Word (.docx, .doc, .rtf, .odt). Per i PDF non serve altro.

In che lingua è l'app?
L'interfaccia è in italiano e in inglese: si sceglie in Impostazioni > Generale. I documenti possono essere in qualsiasi lingua.

Postilla è un progetto indipendente, non affiliato a Microsoft né ai servizi di AI e di cloud citati.

## Novità di questa versione

Prima versione nello Store. Ora puoi modificare il testo di PDF e Word. Nuovo aspetto, nuova icona e una selezione più precisa: intestazioni, piè di pagina e numeri di pagina non finiscono più nelle note.

## Funzionalità del prodotto

- Note su PDF e Word: selezioni, scrivi, Invio
- Modifica del testo di PDF e file .docx, sul posto
- Tre tipi di nota: Correggi, Non chiaro, Domanda
- Copia di tutte le note per l'AI, con passaggio e pagina
- Commenti veri in Word e PDF, senza toccare l'originale
- Commenti dei revisori di Word trasformati in note
- Selezione che ignora intestazioni e numeri di pagina
- Note su figure, tabelle e scansioni
- Traduzione sul PC mentre leggi
- Versioni salvate di documento e note
- Salvataggio nella cartella del tuo cloud
- Tema scuro per le pagine
- Nessun account, nessuna pubblicità

## Termini di ricerca (massimo 7)

1. annotare pdf
2. commenti word
3. revisione testi
4. modificare pdf
5. lettore pdf
6. note pdf ai
7. evidenziare pdf

## Altri campi

| Campo | Valore |
|---|---|
| Categoria | Produttività |
| Prezzo | Gratuito |
| Informativa sulla privacy | https://github.com/Animenio/Postilla/blob/main/PRIVACY.md |
| Sito web | https://animenio.github.io/Postilla/ |
| Contatto per l'assistenza | https://github.com/Animenio/Postilla/issues |
| L'app raccoglie o trasmette dati personali? | No. Indica comunque l'informativa: l'app apre file dell'utente |
| Requisiti | Windows 11 a 64 bit; Microsoft Word solo per i file Word |

### Perché serve `runFullTrust` (Opzioni di invio, da incollare in inglese)

Postilla is a packaged Win32 desktop app (Rust and WebView2). It needs runFullTrust because it saves note files next to the documents the user opens, writes the text edits the user makes back to those documents, and because it asks the locally installed Microsoft Word, through COM automation, to convert Word files to PDF for reading. It does not run elevated, install services or drivers, or download executable code. The only downloads are language data files for on-device translation, started by the user.

### Note per la certificazione (in inglese)

No account is needed. To test: open any PDF, select some text, type a note and press Enter. To edit text, press "Modifica", click a paragraph, change it and press Enter. Word files require Microsoft Word on the test machine; PDFs do not. The user interface is in Italian.
