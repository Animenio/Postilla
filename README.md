# Postilla

**Leggi, evidenzi, scrivi cosa non va. Al resto pensa un'AI.**

Postilla è un lettore di PDF e Word per fare revisioni veloci. Selezioni un passaggio, scrivi la nota, premi Invio e continui a leggere. Le note finiscono in un file che un'AI può leggere, per correggere il documento e risponderti nella nota stessa.

![Postilla con tre note a margine: una correzione, un punto non chiaro e una domanda](docs/note.png)

## Perché è nata

Rivedere un documento lungo, come una tesi, un articolo o una relazione, con gli strumenti di sempre vuol dire interrompere di continuo la lettura: aprire menu, premere pulsanti, spostarsi tra finestre. E se poi vuoi farti aiutare da un'AI, devi copiare i passaggi uno per uno e rispiegare ogni volta che cosa intendevi.

Postilla nasce per togliere questi passaggi:

1. **Leggi** il documento così com'è, senza rischiare di modificarlo: il testo si cambia solo quando accendi **Modifica**.
2. **Annoti** in un gesto solo: selezioni, scrivi, Invio.
3. **Affidi le note a un'AI**: ogni nota porta con sé il passaggio, la pagina, la sezione e il testo intorno, quindi l'AI sa dove intervenire.
4. **Controlli** le risposte accanto al testo: con **Applica** metti una correzione nel documento, o segni risolto ciò che va bene.

Tre principi guidano il progetto:

- **Fluidità**: niente finestre di conferma inutili; tutto si salva da solo e riprendi da dove eri.
- **Il documento è tuo**: l'originale non viene mai ritoccato mentre leggi e annoti, e prima di una modifica al testo ne viene salvata una versione. Documenti, note e traduzioni restano sul tuo dispositivo; esce solo ciò che copi tu o che fai leggere alla tua AI.
- **Dall'inizio alla fine**: i commenti di un revisore in Word diventano note, e le note tornano commenti veri in Word o PDF.

Postilla non contiene un'AI e non è legata a un servizio: usi quella che preferisci.

## Dove funziona

| Sistema | Stato |
|---|---|
| Windows 11 (64 bit) | Sì. Per i file Word serve Microsoft Word installato |
| Windows 10 | Dovrebbe funzionare, ma non è stata provata |
| iPhone e iPad | [Versione web](https://animenio.github.io/Postilla/), da Safari: solo PDF, con revisioni, Modifica, Note e progetti di ricerca. Provata finora in un telefono e in un tablet simulati, non su un dispositivo Apple |
| Mac (macOS 14 o successivo) | [Sì](https://github.com/Animenio/Postilla/releases/tag/v1.2.3), con processore Apple o Intel: solo PDF, i Word vanno prima salvati come PDF. Provata finora solo sui Mac di GitHub |
| Linux, Android | La versione web dovrebbe funzionare in un browser recente, ma non è stata provata |

Il programma per Windows è quello completo. Quello per Mac non apre i Word. La versione web ha la stessa interfaccia, adattata al dito, ma non apre i Word e non traduce: vedi [Su iPhone e iPad](#su-iphone-e-ipad).

## Installare

**Windows**

1. Scarica `Postilla.exe` dall'[ultima versione per Windows](https://github.com/Animenio/Postilla/releases/latest).
2. Aprilo: non serve installazione. Al primo avvio Windows può avvisare che l'autore è sconosciuto, perché il file non è firmato: **Ulteriori informazioni → Esegui comunque**.

**Mac**

1. Scarica [`Postilla.dmg`](https://github.com/Animenio/Postilla/releases/download/v1.2.3/Postilla.dmg), aprilo e trascina Postilla nella cartella Applicazioni.
2. Apri Postilla. Il Mac avvisa che Apple non può verificarla, perché non è iscritta al suo programma a pagamento: premi **Fine**, non «Sposta nel Cestino».
3. Vai in **Impostazioni di Sistema → Privacy e sicurezza**, scorri in basso e premi **Apri comunque**. Il pulsante resta per circa un'ora. Poi si apre normalmente.

Per iPhone, iPad e browser non si installa nulla: vedi [Su iPhone e iPad](#su-iphone-e-ipad).

## Uso

- Apri uno o più file trascinandoli nella finestra, con `Ctrl+O` o con "Apri con": ogni documento ha la sua scheda (`Ctrl+Tab` passa alla successiva, `Ctrl+W` chiude, `+` ne apre un'altra). **Home** (`Ctrl+H`) mostra i documenti aperti, i recenti e quelli del PC, con pagina, revisioni da risolvere e note, e i tuoi progetti di ricerca. Le schede si spostano trascinandole.
- **Rinominare il file**: doppio clic sul titolo della scheda, o `F2`. Cambia nome anche il file delle note; un file esistente non viene mai sostituito.
- **Seleziona il testo**: il riquadro si apre già pronto per scrivere. `Invio` salva, `Esc` annulla. Anche un clic fuori salva.
  Se il passaggio continua nella pagina dopo, intestazioni, piè di pagina e numeri restano fuori dalla nota; per annotare proprio quelli, seleziona solo loro.
- `Alt+1/2/3`: Correggi, Non chiaro, Domanda (l'AI risponde senza toccare il testo).
- `Ctrl+trascina`: nota su un'area, per figure, tabelle e scansioni.
- `J`/`K` scorre le note, `R` risolve, `Canc` elimina, `Ctrl+Z` annulla. `F1` elenca tutto.
- Il cestino sulla scheda elimina la nota; **Elimina risposta** toglie solo la risposta dell'AI.

Nella barra scegli che cosa succede quando selezioni: **Revisione** apre una nota, **Modifica** (`E`) cambia il testo, **Note** (`N`) segna ciò che vuoi ricordare. Premi di nuovo il pulsante acceso per spegnerlo: quando sono tutti spenti leggi soltanto. **Traduci** funziona anche così.

## Note

Per ricordarti ciò che leggi: idee, pezzi da citare, punti da riprendere. Non serve un progetto.

1. Premi **Note** nella barra, o `N`.
2. Seleziona un passaggio e scrivi che cosa vuoi ricordare. `Invio` salva, `Esc` rinuncia.
3. Se ti serve, dai alla nota un'etichetta: ce ne sono tre pronte e con **+ Nuova** aggiungi le tue.

Il passaggio resta segnato nel documento e la nota compare di lato. In **Le mie note** (`Maiusc+N`, o dalla Home) le ritrovi tutte, divise per documento o per etichetta, con un appunto su ogni documento. Un clic sulla pagina riapre il passaggio.

- Metti la spunta a più note che dicono la stessa cosa e uniscile in una sola: i passaggi restano tutti.
- **Porta delle note in un progetto** ne mette una copia in un progetto di ricerca, con la categoria che scegli. Le tue note non cambiano.
- Un documento che non apri da tempo può mancare dall'elenco: compare appena lo riapri.

Le note stanno nel file `NomeDocumento.pdf.ricerca.json`, accanto al documento. Sono separate da quelle di Revisione, che vanno all'AI.

## Progetto di ricerca

![Un documento mentre si codifica: passaggi colorati per categoria e pannello delle evidenze](docs/ricerca.png)

Per chi legge articoli e ne estrae dati con le stesse categorie, da solo o con altri. Dalla **Home** premi **Crea un progetto**: cinque domande (nome, documenti, chi codifica, categorie, conferma) e si apre la scheda del progetto.

La scheda mostra i passi, **Codifica**, **Controlla**, **Confronta con gli altri**, **Esporta**, e in **Adesso** la prossima cosa da fare.

Mentre codifichi, una striscia gialla dice per quale progetto. Da lì apri la tabella, segni **Documento completato** o esci dalla codifica.

- **Cattura rapida**: seleziona e premi `Alt` + la lettera della categoria, per esempio `Alt+G` per Research Gap. È già salvata, con file, pagina, righe, sezione e citazione originale.
- **Con parafrasi e appunto**: seleziona e clicca la categoria, o premi `Alt+E`. `Invio` salva, `Esc` rinuncia.
- `Ctrl+Z` annulla, `J`/`K` scorre le evidenze, `Canc` elimina. Un clic sul passaggio colorato lo riapre per correggerlo o cambiargli categoria: la citazione non cambia mai.
- **Categorie**: nomi, colori, scorciatoie, codici e definizioni si cambiano. Le evidenze già raccolte ricordano con quale versione dello schema sono state codificate.
- **Numeri di riga**: a margine, per pagina o per tutto il documento. Non dipendono da zoom, finestra o schermo. Se le righe non sono certe, Postilla lo scrive.
- **Dati**: titolo, autori, anno, DOI e rivista. Postilla riempie solo ciò che può verificare nel file.
- **Esporta**: Excel, CSV per R, Python o SPSS, oppure JSON completo, e il testo numerato per controllare ogni citazione.

### Chiedi alla tua AI

![Due passaggi trovati dall'AI, tratteggiati sul testo e nel pannello, con i pulsanti Accetta, Cambia e Scarta](docs/proposte.png)

La tua AI può cercare gap, limitazioni e le altre categorie al posto tuo. Decidi tu che cosa resta.

1. Seleziona una parte del testo e premi **Chiedi alla tua AI**. Dal pannello, lo stesso pulsante vale per tutto il documento.
2. Scegli le categorie, aggiungi un'indicazione se serve e copia il messaggio nella tua AI.
3. I passaggi compaiono da soli, tratteggiati sul testo. Per ognuno: **Accetta**, **Cambia** o **Scarta**. `Ctrl+Z` annulla.

Postilla rifiuta le citazioni che non sono nel testo alla lettera, e pagina e righe le calcola lei. Le evidenze accettate ricordano che le ha trovate l'AI, con quale modello e se le hai cambiate. Se la tua AI non è collegata, o usi la versione web, copi un messaggio che contiene il testo e incolli la risposta. Nella codifica indipendente l'AI non si può usare: influenzerebbe il tuo giudizio.

### Documenti e tabella

![La tabella di un progetto: tutte le evidenze di tre documenti, con pagina, righe, categoria e citazione](docs/dataset.png)

- **Documenti**: aggiungi file, cartelle intere o le schede aperte. Per ognuno vedi stato, passaggi, appunti e tempo stimato. Se sposti o rinomini un documento, Postilla lo riconosce dal contenuto.
- **Tabella** (`D` mentre codifichi): tutte le evidenze, in un'altra scheda della stessa finestra. L'ultima salvata è in giallo. Cerchi, filtri, scegli le colonne, correggi le celle (`F2`) o molte righe insieme. La citazione originale è protetta: `Invio`, o un clic su documento e pagina, apre il passaggio.
- **Stato del documento**: segna le categorie che hai cercato e non ci sono. Nell'esportazione valgono 0; quelle non ancora guardate restano vuote.
- **Tempo di lavoro**: spento finché non lo accendi. È una stima e si ferma da sola quando non lavori.
- **Copia del progetto** (`.postilla-ricerca`), con o senza i documenti: serve a passare a un altro PC o alla versione web. Riaprendola le evidenze si uniscono, senza doppioni.

### Più ricercatori e confronto

1. Creando il progetto scegli **Più persone, in modo indipendente** e scrivi il tuo codice, per esempio `R1`; se il progetto c'è già, accendi **Codifica indipendente** nelle sue **Impostazioni**. Da quel momento vedi solo le tue evidenze. Se nel progetto ce ne sono di raccolte prima, senza codice, Postilla lo dice e **Firma come R1** te le assegna.
2. Dai agli altri il progetto con **Altro → Salva una copia → Per un altro ricercatore**: contiene schema e documenti, non le tue evidenze. Ognuno scrive il proprio codice.
3. Finito il lavoro, in **Confronta con gli altri** premi **Congela la mia codifica** e poi **Salva il file per gli altri**. Una codifica congelata non si cambia più; se la riapri, nasce una versione nuova.
4. **Importa codifiche**: i file `.postilla-codifica` degli altri, oppure CSV e JSON preparati da ChatGPT, Codex, Claude o altri programmi. **Controlla le citazioni** dice quali ci sono davvero nel documento.
5. In **Corrispondenze** Postilla affianca i passaggi che stanno nello stesso punto. Se l'idea è la stessa lo decidi tu, e scegli che cosa entra nel dataset finale. Si fa anche da tastiera; gli originali non cambiano mai.
6. **Misure di accordo** mostra accordo percentuale, kappa di Cohen, alfa di Krippendorff, precision, recall e F1, con i numeri da cui nascono. Quando non hanno senso, lo dice.

Tutto passa da file che vi scambiate voi: non servono server né account.

Le evidenze si salvano da sole in `NomeDocumento.pdf.ricerca.json`, accanto al documento: se sposti il documento, sposta anche quello. Colonne, metodo delle righe, limiti e verifiche sono in [docs/ricerca.md](docs/ricerca.md).

## Modificare il testo

![Un paragrafo aperto in modifica](docs/modifica.png)

Premi **Modifica** (`E`) e clicca un paragrafo: scrivi, cancella, aggiungi e premi `Invio`. Se trascini su alcune parole le trovi già selezionate. `Esc` lascia tutto com'era, **Svuota** toglie il paragrafo.

- La modifica va **nel documento aperto**. Prima di toccarlo Postilla ne salva una versione, a cui torni dal menu ▾ di Salva; `Ctrl+Z` e `Ctrl+Y` valgono finché non chiudi il programma.
- Ogni modifica ha una scheda a margine, «Modificato da te», con ciò che è cambiato: **Rimetti il testo di prima** toglie solo quella, anche se dopo ne hai fatte altre.
- **PDF**: il vecchio testo viene tolto dal file, non coperto. Il paragrafo si reimpagina con lo stesso carattere; se a quel carattere manca una lettera, la parola usa quello più simile. In un PDF le righe sotto non si spostano: se il testo nuovo non ci sta, Postilla dice di quanto accorciarlo.
- **Word** (`.docx`): cambiano solo le parole toccate e la formattazione resta. Il testo prodotto da un campo, come una citazione di Zotero, è protetto. Se il file è aperto in Word, chiudilo prima.
- **Formule**: cambi lettere e numeri, anche dentro frazioni, radici ed esponenti. Nel riquadro di un Word la formula è su una riga, per esempio `(p+q)/n`; frazioni, radici ed esponenti nuovi si fanno da Word. In un PDF le frazioni dentro una frase si spostano con il testo, mentre in una formula su una riga a parte puoi mettere solo qualcosa che occupi più o meno lo stesso spazio.
- Numeri delle note a piè di pagina, punti e numeri degli elenchi restano dove sono: li gestisce Word. Le caselle di testo di Word si modificano come gli altri paragrafi. In un PDF sottolineature, evidenziature e collegamenti seguono le parole.
- Non si modificano scansioni, PDF protetti o firmati, testo dentro le figure, grafici, `.doc`, `.rtf` e `.odt`.

## Su iPhone e iPad

La versione web è una pagina che si aggiunge alla schermata Home e poi si apre anche senza rete.

1. Apri in Safari **<https://animenio.github.io/Postilla/>**, tocca **Condividi → Aggiungi alla schermata Home** e usa Postilla da quell'icona. Fallo prima di aggiungere documenti: Safari e l'icona hanno archivi separati, e quello di Safari può essere svuotato dopo 7 giorni senza usarlo.
2. **Apri un documento** e scegli un PDF. Per un file Word, prima salvalo come PDF.
3. Tieni premuto sul testo, regola la selezione e tocca **Annota**. Con **Area** trascini il dito su una figura; con due dita ingrandisci. Con **Modifica** tocchi un paragrafo e lo riscrivi. Con **Note** segni ciò che vuoi ricordare. Da **Home** crei i progetti di ricerca e ne porti una copia sul PC.
4. **Copia per l'AI** copia le note aperte: l'AI risponde nella chat, perché non può leggere i file del telefono.

Documenti, note e versioni stanno dentro il browser del dispositivo e non vengono inviati da nessuna parte. Per questo **non si sincronizzano** e si perdono se elimini l'icona o i dati del sito: dal menu ▾ di Salva, **Esporta il progetto** crea un file `.postilla` da tenere come copia o da aprire in Postilla su un altro dispositivo.
Sul PC, se accanto al progetto c'è già un documento con lo stesso nome, si apre quello: per passare alle note arrivate dal telefono scegli l'ultima versione nel menu ▾ di Salva e premi **Torna qui**.

## Lettura

![Postilla nello stile nero, con le pagine scure](docs/nero.png)

- **Barra in alto**: schede e comandi della finestra stanno nella stessa barra, con i colori dello stile scelto. Trascina la parte vuota per spostare la finestra, doppio clic per ingrandirla.
- **Aspetto** (Impostazioni): stile di tutto il programma (bianco, grigio, nero chiaro, nero o come Windows; `Maiusc+T` cambia) e, a parte, pagine chiare, grigie o scure (`T` cambia) e luminosità. Nel tema scuro le figure restano a colori originali. Ogni tipo di nota ha il suo colore: Correggi rosso, Non chiaro giallo, Domanda azzurro.
- **Regola con la luce della stanza** (Impostazioni > Aspetto, o `A`): tema e luminosità seguono il sensore di luce del PC; senza sensore seguono l'ora. Regola le pagine, non lo schermo di Windows.
- **Traduci** (`Ctrl+T`): ciò che selezioni appare tradotto nel riquadro «Traduzione» in cima alla colonna delle note, secondo il senso che ha nella frase. Funziona mentre leggi, in Revisione, nelle Note e mentre codifichi; nelle Note e nella codifica il riquadro sta in fondo all'elenco.
  Usa il motore di Firefox (Bergamot) sul PC: da Mozilla si scaricano l'elenco delle lingue e, quando lo chiedi, i modelli (circa 25 MB per direzione).
- **Stampa** (`Ctrl+P`, o menu ▾ di Salva): apre la finestra di stampa, dove scegli stampante, pagine e copie. Stampa il documento su fondo bianco, senza le note.
- **Documenti del PC** (`Ctrl+K`): dopo il consenso, elenca PDF e Word delle cartelle scelte. Legge nomi e date, non il contenuto. Si revoca da "Cartelle…".
- **Ripresa**: tutto si salva da solo. Alla riapertura ritrovi documento, pagina, zoom e anche la nota che stavi scrivendo.
- **Guida iniziale**: alla prima apertura cinque passi mostrano come si usa Postilla, con un documento su cui provare. Si può saltare e rivedere da Impostazioni > Generale.
- **Impostazioni** (rotella, o `Ctrl+,`): lingua del programma (dieci lingue; di partenza quella del dispositivo, altrimenti l'inglese), nome da revisore, aspetto, AI, documenti, privacy e versione.
- **Annulla / Ripeti** (`Ctrl+Z` / `Ctrl+Y`): fino a 100 passi sulle note di ogni documento, anche dopo la chiusura.

## Dare le note all'AI

- **Copia per l'AI**, in alto: copia le note aperte da incollare nella chat della tua AI, con istruzioni, passaggi citati e percorsi dei file (anche `Ctrl+Maiusc+C`). Se nessuna AI si è mai collegata, prima ti propone di collegarla.
- **Applica · 3**: quando l'AI ha proposto delle correzioni, lo stesso pulsante cambia nome, dice quante sono e le mette tutte nel documento.
- **Collega la tua AI** (Impostazioni > AI): mostra le AI trovate sul PC (ChatGPT e Codex, Claude Code, Gemini CLI) e le collega con un clic. Poi apri una nuova chat e scrivi «Rispondi alle mie note in Postilla»: le risposte compaiono accanto al testo. Se era già collegata un'altra copia di Postilla, **Usa questa copia** la sostituisce; **Scollega** la toglie. Per le altre AI che usano server MCP c'è un messaggio da incollare; lo stesso vale nella versione del Mac App Store, che non può vedere le impostazioni delle AI.
  Vede solo i documenti aperti nelle schede e scrive solo le risposte: non cambia il documento e non segna risolte le note. In un progetto di ricerca, se glielo chiedi, propone le evidenze. Se segnali un problema di Postilla, legge ciò che hai scritto e prepara il testo.
- **Applica**, sulla singola nota: mette la proposta al posto del passaggio nel PDF o nel `.docx` e segna risolta la nota. Se la risposta potrebbe essere una spiegazione, prima te la mostra: `Invio` conferma. `Ctrl+Z` annulla tutto insieme. Se il passaggio non si ritrova con certezza, sta su più paragrafi o viene da un campo di Word come una citazione di Zotero, Postilla si ferma senza toccare il documento.
- **Rimetti il testo di prima**, su una nota già applicata: toglie dal testo quella correzione e riapre la nota.
- Se il commento non ha senso (per esempio lettere a caso) l'AI non corregge nulla: ti consiglia di eliminare la nota, e decidi tu.
- **Che cosa è cambiato**: dopo una correzione Postilla confronta tutto il testo con quello di prima. In verde c'è ciò che è cambiato dove l'avevi chiesto; in viola, con una scheda a margine, ciò che è cambiato fuori dalle tue note. Vale anche se l'AI riscrive il file da sola mentre Postilla è aperta. Con ↑ e ↓ passi da un cambiamento all'altro, con **Ho controllato** togli i segni. Si confrontano le parole, non la formattazione né le figure, e il confronto si perde chiudendo il programma.
- **File delle note**: `NomeDocumento.docx.note.json`, accanto al documento e aggiornato a ogni nota.
  Un'AI con accesso ai file può leggerlo e aggiornare `stato` e `risposta`: l'app aperta lo mostra da sola.
- **Salva** (`Ctrl+S`): tiene una versione di documento, note e punto di lettura in `Nome.docx.postilla`, accanto al documento. Dal menu ▾ si torna a una versione o se ne apre una copia; prima di tornare indietro lo stato attuale viene salvato. Il file `.postilla` si apre anche da solo, su un altro PC: ricrea il documento dall'ultima versione.
- **Salva con nome** (`Ctrl+Maiusc+S`, o menu ▾ di Salva): scegli nome, cartella e formato (Word o PDF) di una copia con le note aperte come commenti veri. L'originale non cambia. La prima volta chiede il nome che firma i commenti; si cambia in Impostazioni > Account.
- **Salva nel cloud** (menu ▾ di Salva): mette il documento con i commenti, o tutto il progetto, nella cartella di Google Drive, OneDrive, Dropbox, iCloud o di un altro cloud presente sul PC. Serve il programma di quel cloud, che pensa al caricamento: Postilla non accede al tuo account.
- **Commenti di un revisore**: aprendo un `.docx`, i commenti già presenti diventano note con il nome di chi li ha scritti e le risposte ricevute. Un clic per aggiungere la tua risposta o come gestirli. Salvando in Word, la tua risposta entra nella conversazione e i commenti risolti risultano risolti.

L'app non modifica il documento originale, salvo quando sei tu a cambiarne il testo con **Modifica**, a rinominarlo o a tornare a una versione salvata. Se il documento cambia, lo ricarica e ritrova i passaggi annotati;
quelli che non esistono più restano a margine con l'avviso "Testo cambiato".

## Suggerimenti e problemi

Qualcosa non funziona? **Segnala un problema** (Impostazioni > Informazioni, oppure `F1`): lo racconti in una frase, copi il messaggio per la tua AI e lei cerca la causa nel codice pubblico e scrive la segnalazione. Se è collegata a Postilla, il testo compare da solo nella finestra; altrimenti lo incolli tu. Poi premi **Proponi su GitHub** (o **Prepara l'email**, nelle versioni che hanno un indirizzo). Se l'AI trova la correzione, può proporla con una pull request, solo se le dici di sì. Funziona anche senza AI. Postilla non invia nulla da sola, e i dati tecnici che aggiunge si vedono prima.

Hai un'idea? Usa **Suggerisci un miglioramento** in Impostazioni > Informazioni, oppure [scrivi qui](https://github.com/Animenio/Postilla/issues/new/choose). La pagina è pubblica: non allegare documenti riservati.

## Limiti

Valgono per la versione Windows; quella per Mac, in più, non apre i Word. Quelli della versione web sono sopra.

- I file Word si vedono come PDF prodotto dal Word installato: senza Word si aprono solo i PDF.
- Le revisioni (modifiche proposte) presenti nel file Word non sono mostrate. I commenti si leggono solo dai `.docx`, non da `.doc`, `.rtf`, `.odt` o PDF.
- Un commento di Word che copre più pagine è evidenziato solo nella prima.
- Nella copia Word non entrano le note su aree, caselle di testo, note a piè di pagina e intestazioni: l'app dice quali ha lasciato fuori.
- I PDF protetti da password non si aprono. I PDF cifrati non si possono esportare con commenti.
- Google Docs: scarica il documento come `.docx` o `.pdf`.
- Le note a piè di pagina, a differenza del piè di pagina, sono testo: una selezione che le attraversa le comprende.
- La traduzione ragiona su una frase alla volta: è ottima per capire, non per pubblicare. Non traduce le aree senza testo.

## Dati

Preferenze, posizioni e modelli stanno in `%APPDATA%\it.postilla.app`; la variabile `POSTILLA_DATI` indica un'altra cartella. Sul Mac stanno in `~/Library/Application Support/it.postilla`; nella versione del Mac App Store, che chiede il permesso per ogni cartella, in `~/Library/Containers/it.postilla`.

L'[informativa sulla privacy](PRIVACY.md) spiega che cosa resta sul dispositivo e quando si usa la rete.

## Compilare

Servono [Rust](https://rustup.rs) e i Build Tools di Visual Studio (C++).

```
cargo test
node --test "test/*.test.mjs"
cargo build --release
```

L'eseguibile è `target/release/postilla.exe`. La logica è in Rust (`src/`, con [Tauri](https://tauri.app)), l'interfaccia in `ui/`; i test dell'interfaccia (`test/`) richiedono [Node](https://nodejs.org).

La versione web usa la stessa interfaccia, con `web/piattaforma.js` al posto della parte in Rust. Con [Node](https://nodejs.org) si prepara in `web/dist`, una cartella di file statici da pubblicare su un indirizzo `https`:

```
node web/costruisci.mjs
```

Il pacchetto per il Microsoft Store si prepara con `negozio/impacchetta.ps1`, oppure dalla scheda Actions con «Windows e Store». Le schede in dieci lingue, le schermate e le istruzioni sono in `negozio/LEGGIMI.md`; l'icona si rigenera con `python3 icons/crea.py`.

## Componenti di altri

- [pdf.js](https://github.com/mozilla/pdf.js) 6.5.438, licenza Apache 2.0, in `ui/pdfjs/`; la variante per browser meno recenti è in `web/pdfjs/`
- [Bergamot](https://github.com/mozilla/translations) 0.6.0, il traduttore di Firefox, licenza MPL 2.0, in `ui/mt/`
- [pdf-lib](https://github.com/cantoo-scribe/pdf-lib) 2.11.1, versione mantenuta da Cantoo, per scrivere nei PDF, licenza MIT, in `ui/pdflib/`
- [Archivo](https://github.com/Omnibus-Type/Archivo), il carattere dell'interfaccia, SIL Open Font License 1.1, in `ui/font/`

Le licenze complete sono nelle rispettive cartelle. I componenti Rust del programma per Windows, Mac, iPhone e iPad, con i testi delle loro licenze, sono in [licenze/COMPONENTI.txt](licenze/COMPONENTI.txt): si rifà con `python licenze/crea.py`.

## Licenza

Postilla è gratuita per uso personale, studio e ricerca. Anche l'uso professionale è gratuito, finché la licenza professionale non sarà in vendita. Il codice si può leggere, ma non è open source: non si può rivendere né ripubblicare modificato. Condizioni complete: [LICENZA.md](LICENZA.md) · [English](LICENSE.md)
