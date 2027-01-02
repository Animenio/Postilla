# Postilla sul Mac App Store

Dove siamo: l'app è adattata all'area protetta di Apple (sandbox). Sul Mac di GitHub, il 2027-01-01, con quei permessi si apre, chiede la cartella, la ricorda dopo la chiusura, salva note, versioni e copie con i commenti (anche in un'altra cartella) e l'AI legge e risponde. Non è firmata per Apple e non è stata inviata.

| Che cosa | Dove |
|---|---|
| Permessi che l'app dichiara | `mac/AppStore.entitlements` |
| Permesso alle cartelle, conservato fra un avvio e l'altro | `src/accesso.rs`, `ui/accesso.js` |
| Prepara l'app, la firma e crea il pacchetto, senza inviarlo | `mac/appstore.sh` |
| Prova su un Mac, con foto | `.github/workflows/apple.yml`, «Nell'area protetta del Mac App Store» |

La stessa app funziona anche fuori dallo Store: riconosce da sola l'area protetta, e solo lì chiede le cartelle e nasconde il controllo delle versioni nuove, perché agli aggiornamenti pensa l'App Store.

## Che cosa manca

1. **Iscrizione ad Apple Developer**: solo l'utente. Poi identificativo `it.postilla`, certificati e profilo.
2. **Altre prove su un Mac** con quei permessi: modifica del testo, progetti di ricerca ed esportazioni, stampa, lingue da scaricare.
3. **Compilazione per i due processori** (`--target universal-apple-darwin`) in versione finale, poi `mac/appstore.sh` con la firma.
4. **Crittografia**: App Store Connect chiede quale usa l'app. Postilla scarica le lingue con HTTPS usando una libreria sua (rustls), non quella di Apple: è una dichiarazione dell'utente, da verificare prima di rispondere.
5. **Schermate**: nuove, riprese su un Mac. I testi sono pronti in `appstore/`.
6. **Informativa**: la pagina indicata qui sotto è quella del ramo `main`, che non parla ancora del Mac App Store. Va aggiornata su GitHub prima dell'invio.
7. **Trader per l'Unione Europea**: lo dichiara l'utente, sentito il commercialista.

## La scheda

I testi sono in `appstore/<lingua>.md`, con i nomi dei campi di App Store Connect. Vengono da `schede/`, che restano quelle di Microsoft: se cambia una cambia anche l'altra. Quale scheda va in quale lingua è nella tabella di [LEGGIMI.md](LEGGIMI.md).

Limiti di Apple, letti il 2027-01-01:

| Campo | Limite |
|---|---|
| Name, Subtitle | 30 caratteri; niente prezzi né altre app |
| Promotional Text | 170 caratteri; si cambia anche senza una versione nuova |
| Description | 4000 caratteri, solo testo; niente prezzi |
| Keywords | 100 byte (una pagina di Apple dice caratteri: vale il limite più stretto), più di due caratteri l'una, virgole senza spazi, niente nomi di altre app né parole già nel nome o nel sottotitolo |
| What's New | non si compila per la prima versione |

Il nome «Postilla» e i tre in ideogrammi si prenotano creando l'app: solo lì si sa se sono liberi.

### Uguale per tutte le lingue

| Campo | Valore |
|---|---|
| Categoria | Productivity (come in `tauri.macos.conf.json`); secondaria Education |
| Prezzo | Gratuito |
| Privacy Policy URL | https://github.com/Animenio/Postilla/blob/main/PRIVACY.en.md (per l'italiano `PRIVACY.md`) |
| Support URL | https://github.com/Animenio/Postilla/issues. Apple vuole che porti a un vero contatto: se non basta serve una pagina con un indirizzo email |
| Marketing URL | https://postillaapp.com/en, facoltativo: solo dopo aver aggiornato il sito, che parla ancora della 1.1.0 |
| Copyright | 2026 e il titolare dei diritti; nel programma c'è «Animenio». Lo decide l'utente; il simbolo © lo mette Apple |
| Licenza | se non si indica la propria vale quella standard di Apple, non quella di Postilla. Da decidere con il legale |

### Privacy dell'app: risposte proposte, le conferma l'utente

«Data Not Collected»: niente account, pubblicità, statistiche o tracciamento, e lo sviluppatore non riceve nulla dal programma. Le lingue si scaricano da Mozilla, che vede solo i dati tecnici della connessione.

### Note per chi controlla l'app (App Review, in inglese)

No account is needed. Postilla annotates PDF files and keeps the notes in small files next to each document. Because of the sandbox, the first time a document is opened the app explains this and shows the standard open panel on that document's folder: press "Open" to confirm. The permission is kept with an app-scoped security-scoped bookmark, so it is asked once per folder.

To test: open any PDF, confirm its folder, select some text, type a note and press Return. To edit text, choose "Edit" in the mode menu, click a paragraph, change it and press Return. For a research project, press "Home" > "Create a research project", answer the five questions, open a document from the project tab, select a passage and choose its category.

Network access is used only to download translation models from Mozilla, when the user asks; the translation itself runs on the Mac. Postilla does not contain an AI and sends nothing to AI services. "Connect your AI" is optional: an AI client that the user has installed can start the app's own executable with the argument "ai" and, through stdin/stdout, read the documents open in Postilla and write replies to the notes. The app downloads no executable code.

### Schermate

Da 1 a 10 per lingua, in una di queste misure: 1280 × 800, 1440 × 900, 2560 × 1600 o 2880 × 1800, in PNG o JPEG senza trasparenza. Quelle in `schermate/` non vanno bene: mostrano Windows e sono 1920 × 1080. Nell'ordine, sempre con un PDF:

1. Ricerca
2. Dataset
3. Un passaggio, due categorie
4. Accordo sui passaggi e sulle categorie
5. Chiedi alla tua AI
6. Note di revisione
7. Modifica del testo
8. Modalità scura
