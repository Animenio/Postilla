# Postilla

**Leggi, evidenzi, scrivi cosa non va. Al resto pensa un'AI.**

Postilla è un lettore di PDF e Word per fare revisioni veloci. Selezioni un passaggio, scrivi la nota, premi Invio e continui a leggere. Le note finiscono in un file che un'AI può leggere, per correggere il documento e risponderti nella nota stessa.

![Postilla nello stile nero chiaro, con tre tipi di nota](docs/nero.png)

## Perché è nata

Rivedere un documento lungo, come una tesi, un articolo o una relazione, con gli strumenti di sempre vuol dire interrompere di continuo la lettura: aprire menu, premere pulsanti, spostarsi tra finestre. E se poi vuoi farti aiutare da un'AI, devi copiare i passaggi uno per uno e rispiegare ogni volta che cosa intendevi.

Postilla nasce per togliere questi passaggi:

1. **Leggi** il documento così com'è, senza rischiare di modificarlo: non c'è un editor, per scelta.
2. **Annoti** in un gesto solo: selezioni, scrivi, Invio.
3. **Affidi le note a un'AI**: ogni nota porta con sé il passaggio, la pagina, la sezione e il testo intorno, quindi l'AI sa dove intervenire.
4. **Controlli** le risposte accanto al testo e segni risolto ciò che va bene.

Tre principi guidano il progetto:

- **Fluidità**: niente finestre di conferma inutili; tutto si salva da solo e riprendi da dove eri.
- **Il documento è tuo**: l'originale non viene mai ritoccato mentre leggi e annoti. Documenti, note e traduzioni restano sul tuo dispositivo; esce solo ciò che copi tu.
- **Dall'inizio alla fine**: i commenti di un revisore in Word diventano note, e le note tornano commenti veri in Word o PDF.

Postilla non contiene un'AI e non è legata a un servizio: usi quella che preferisci.

## Dove funziona

| Sistema | Stato |
|---|---|
| Windows 11 (64 bit) | Sì. Per i file Word serve Microsoft Word installato |
| Windows 10 | Dovrebbe funzionare, ma non è stata provata |
| iPhone e iPad | [Versione web](https://animenio.github.io/Postilla/), da Safari: solo PDF e note. Provata finora in un telefono e in un tablet simulati, non su un dispositivo Apple |
| Mac, Linux, Android | La versione web dovrebbe funzionare in un browser recente, ma non è stata provata |

Il programma per Windows è quello completo. La versione web ha la stessa interfaccia, adattata al dito, ma non apre i Word e non traduce: vedi [Su iPhone e iPad](#su-iphone-e-ipad).

## Installare

1. Dalla pagina **Releases** di questa repo scarica `Postilla.exe`.
2. Aprilo: non serve installazione. Al primo avvio Windows può avvisare che l'autore è sconosciuto, perché il file non è firmato: **Ulteriori informazioni → Esegui comunque**.

Per iPhone, iPad e browser non si installa nulla: vedi [Su iPhone e iPad](#su-iphone-e-ipad).

## Uso

- Apri uno o più file trascinandoli nella finestra, con `Ctrl+O` o con "Apri con": ogni documento ha la sua scheda (`Ctrl+Tab` passa alla successiva, `Ctrl+W` chiude, `+` ne apre un'altra). **Home** (`Ctrl+H`) mostra i documenti aperti, i recenti e quelli del PC, con pagina e note da risolvere. Le schede si spostano trascinandole.
- **Rinominare il file**: doppio clic sul titolo della scheda, o `F2`. Cambia nome anche il file delle note; un file esistente non viene mai sostituito.
- **Seleziona il testo**: il riquadro si apre già pronto per scrivere. `Invio` salva, `Esc` annulla. Anche un clic fuori salva.
- `Alt+1/2/3`: Correggi, Non chiaro, Domanda (l'AI risponde senza toccare il testo).
- `Ctrl+trascina`: nota su un'area, per figure, tabelle e scansioni.
- `J`/`K` scorre le note, `R` risolve, `Canc` elimina, `Ctrl+Z` annulla. `F1` elenca tutto.

## Su iPhone e iPad

La versione web è una pagina che si aggiunge alla schermata Home e poi si apre anche senza rete.

1. Apri in Safari **<https://animenio.github.io/Postilla/>**, tocca **Condividi → Aggiungi alla schermata Home** e usa Postilla da quell'icona. Fallo prima di aggiungere documenti: Safari e l'icona hanno archivi separati, e quello di Safari può essere svuotato dopo 7 giorni senza usarlo.
2. **Apri un documento** e scegli un PDF. Per un file Word, prima salvalo come PDF.
3. Tieni premuto sul testo, regola la selezione e tocca **Annota**. Con **Area** trascini il dito su una figura; con due dita ingrandisci.
4. **Copia per l'AI** copia le note aperte: l'AI risponde nella chat, perché non può leggere i file del telefono.

Documenti, note e versioni stanno dentro il browser del dispositivo e non vengono inviati da nessuna parte. Per questo **non si sincronizzano** e si perdono se elimini l'icona o i dati del sito: dal menu ▾ di Salva, **Esporta il progetto** crea un file `.postilla` da tenere come copia o da aprire in Postilla su un altro dispositivo.
Sul PC, se accanto al progetto c'è già un documento con lo stesso nome, si apre quello: per passare alle note arrivate dal telefono scegli l'ultima versione nel menu ▾ di Salva e premi **Torna qui**.

## Lettura

![Gli stili di Postilla](docs/bianco.png)

- **Aspetto**: stile di tutto il programma (bianco, grigio, nero chiaro, nero o come Windows; `Maiusc+T` cambia) e, a parte, pagine chiare, grigie o scure (`T` cambia) e luminosità. Nel tema scuro le figure restano a colori originali. Hanno un colore solo le note: Correggi rosso scuro, Non chiaro giallo, Domanda azzurro.
- **Auto** (`A`): tema e luminosità seguono il sensore di luce del PC; senza sensore seguono l'ora. Regola le pagine, non lo schermo di Windows.
- **Traduci** (`Ctrl+T`): ciò che selezioni appare tradotto nel riquadro «Traduzione» in cima alla colonna delle note, secondo il senso che ha nella frase.
  Usa il motore di Firefox (Bergamot) sul PC: da Mozilla si scaricano l'elenco delle lingue e, quando lo chiedi, i modelli (circa 25 MB per direzione).
- **Documenti del PC** (`Ctrl+P`): dopo il consenso, elenca PDF e Word delle cartelle scelte. Legge nomi e date, non il contenuto. Si revoca da "Cartelle…".
- **Ripresa**: tutto si salva da solo. Alla riapertura ritrovi documento, pagina, zoom e anche la nota che stavi scrivendo.
- **Annulla / Ripeti** (`Ctrl+Z` / `Ctrl+Y`): fino a 100 passi sulle note di ogni documento, anche dopo la chiusura.

## Dare le note all'AI

- **Copia per l'AI** (`Ctrl+Maiusc+C`): copia le note aperte con istruzioni, passaggi citati e percorsi dei file.
- **File delle note**: `NomeDocumento.docx.note.json`, accanto al documento e aggiornato a ogni nota.
  Un'AI con accesso ai file può leggerlo e aggiornare `stato` e `risposta`: l'app aperta lo mostra da sola.
- **Salva** (`Ctrl+S`): tiene una versione di documento, note e punto di lettura in `Nome.docx.postilla`, accanto al documento. Dal menu ▾ si torna a una versione o se ne apre una copia; prima di tornare indietro lo stato attuale viene salvato. Il file `.postilla` si apre anche da solo, su un altro PC: ricrea il documento dall'ultima versione.
- **Salva con nome** (`Ctrl+Maiusc+S`, o menu ▾ di Salva): scegli nome, cartella e formato (Word o PDF) di una copia con le note aperte come commenti veri. L'originale non cambia. La prima volta chiede il nome che firma i commenti; si cambia dal menu ▾ di Salva.
- **Commenti di un revisore**: aprendo un `.docx`, i commenti già presenti diventano note con il nome di chi li ha scritti e le risposte ricevute. Un clic per aggiungere la tua risposta o come gestirli. Salvando in Word, la tua risposta entra nella conversazione e i commenti risolti risultano risolti.

L'app non modifica il documento originale, salvo quando sei tu a rinominarlo o a tornare a una versione salvata. Se il documento cambia, lo ricarica e ritrova i passaggi annotati;
quelli che non esistono più restano a margine con l'avviso "Testo cambiato".

## Limiti

Valgono per la versione Windows; quelli della versione web sono sopra.

- I file Word si vedono come PDF prodotto dal Word installato: senza Word si aprono solo i PDF.
- Le revisioni (modifiche proposte) presenti nel file Word non sono mostrate. I commenti si leggono solo dai `.docx`, non da `.doc`, `.rtf`, `.odt` o PDF.
- Un commento di Word che copre più pagine è evidenziato solo nella prima.
- Nella copia Word non entrano le note su aree, caselle di testo, note a piè di pagina e intestazioni: l'app dice quali ha lasciato fuori.
- I PDF protetti da password non si aprono. I PDF cifrati non si possono esportare con commenti.
- Google Docs: scarica il documento come `.docx` o `.pdf`.
- La traduzione ragiona su una frase alla volta: è ottima per capire, non per pubblicare. Non traduce le aree senza testo.

## Dati

Preferenze, posizioni e modelli stanno in `%APPDATA%\it.postilla.app`; la variabile `POSTILLA_DATI` indica un'altra cartella.

## Compilare

Servono [Rust](https://rustup.rs) e i Build Tools di Visual Studio (C++).

```
cargo test
cargo build --release
```

L'eseguibile è `target/release/postilla.exe`. La logica è in Rust (`src/`, con [Tauri](https://tauri.app)), l'interfaccia in `ui/`.

La versione web usa la stessa interfaccia, con `web/piattaforma.js` al posto della parte in Rust. Con [Node](https://nodejs.org) si prepara in `web/dist`, una cartella di file statici da pubblicare su un indirizzo `https`:

```
node web/costruisci.mjs
```

## Componenti di altri

- [pdf.js](https://github.com/mozilla/pdf.js) 6.5.438, licenza Apache 2.0, in `ui/pdfjs/`; la variante per browser meno recenti è in `web/pdfjs/`
- [Bergamot](https://github.com/mozilla/translations) 0.6.0, il traduttore di Firefox, licenza MPL 2.0, in `ui/mt/`

Le licenze complete sono nelle rispettive cartelle.
