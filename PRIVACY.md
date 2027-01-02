# Informativa sulla privacy di Postilla

Ultimo aggiornamento: 1 gennaio 2027 · [English version](PRIVACY.en.md)

**Postilla non raccoglie dati personali.** Non ha account, pubblicità, statistiche d'uso o tracciamento. Chi la sviluppa non riceve i tuoi documenti, le tue note né informazioni su come la usi, salvo ciò che scegli di inviare.

## Che cosa resta sul tuo dispositivo

Sul Mac i dati che qui stanno in `%APPDATA%\it.postilla.app` sono in `~/Library/Application Support/it.postilla`; nella versione del Mac App Store in `~/Library/Containers/it.postilla`.

La versione del Mac App Store vede solo i file e le cartelle che scegli. Il permesso per una cartella resta su questo Mac, nel file `accessi.json` tra quei dati, e serve a salvare le note accanto ai documenti senza chiedertelo ogni volta. Se elimini il file, te lo chiede di nuovo.

- **Documenti**: Postilla legge solo quelli che apri, e ne cambia il testo solo quando usi «Modifica» o «Applica». Se dai il consenso alla ricerca nel PC, legge nomi e date dei PDF e dei Word nelle cartelle che scegli, non il contenuto. Il consenso si revoca dalla stessa finestra. Dei documenti di un progetto di ricerca, e dei file che potrebbero essere quelli spostati, calcola anche l'impronta, per riconoscerli.
- **Note, evidenze, appunti e versioni**: stanno in file accanto al documento (`.note.json`, `.ricerca.json` e `.postilla`). Nella versione web stanno nell'archivio del browser.
- **Copie temporanee dei Word (solo Windows)**: per mostrare un documento Word, Postilla ne tiene una copia in PDF in `%LOCALAPPDATA%\it.postilla.app\pdf`. Contiene tutto il testo. Quelle create da più di 30 giorni vengono eliminate quando apri un Word nuovo o modificato; puoi eliminarle prima in Impostazioni > Documenti.
- **Pagine dei Word usati nelle Note e nei progetti (solo Windows)**: quando prendi note o raccogli evidenze da un Word, Postilla ne conserva le pagine in PDF in `%APPDATA%\it.postilla.app\ricerca-pagine`, perché numeri di pagina e di riga restino validi. Contengono tutto il testo e non vengono eliminate da sole.
- **Progetti di ricerca**: nome, codice del ricercatore, categorie ed elenco dei documenti con la loro posizione stanno in `%APPDATA%\it.postilla.app\progetti`. I progetti eliminati finiscono nella sottocartella `eliminati` e non vengono cancellati da soli.
- **Codifiche di più ricercatori**: quelle congelate o importate e le decisioni del confronto stanno nella stessa cartella, in `<progetto>.codifiche` (sul web, nell'archivio del browser). Un file `.postilla-codifica` contiene citazioni, note, codice del ricercatore, tempi e cronologia delle modifiche: guardalo prima di darlo a qualcuno. Con la codifica indipendente Postilla scrive nel `.ricerca.json` ogni modifica alle tue evidenze, con data e codice. Nascondere le evidenze degli altri serve a non farsi influenzare, non è una protezione: chi ha i file può leggerli.
- **Tempo di lavoro**: se lo accendi, Postilla conta quanto lavori su un documento e lo scrive nel suo `.ricerca.json`. Non registra che cosa premi o che cosa guardi.
- **Copie ed esportazioni**: la copia di un progetto (`.postilla-ricerca`) e le esportazioni contengono citazioni, note, codice del ricercatore e tempi; la copia contiene anche i documenti, se lo chiedi. Guardale prima di darle a qualcuno.
- **Cartelle del cloud (Windows e Mac)**: quando apri «Salva nel cloud», Postilla cerca dove sono le cartelle di Google Drive, OneDrive e simili. Ne legge la posizione, non il contenuto.
- **Preferenze**: lingua, stile, posizione della finestra, ultima posizione, documenti aperti, recenti e quelli elencati in «Le mie note», le etichette, il nome che scegli per i commenti, la nota o l'evidenza che stai scrivendo, categorie e codice del ricercatore, e la storia di Annulla, che può contenere il testo di note ed evidenze. Su Windows stanno in `%APPDATA%\it.postilla.app`.
- **Evidenze chieste alla tua AI**: il testo che le hai offerto, le categorie e i passaggi proposti stanno in `%APPDATA%\it.postilla.app\richieste-ai` (sul web, nell'archivio del browser) finché non li hai accettati o scartati tutti, o finché non ritiri la richiesta.
- **Collegamento con la tua AI (Windows e Mac)**: la prima volta che un'AI si collega, Postilla lo segna in `%APPDATA%\it.postilla.app\ai-collegata.json`, per non proporti di nuovo di collegarla. Il file dice solo questo, non quale AI né che cosa ha letto. Se lo elimini, Postilla torna a proporlo finché un'AI non si collega di nuovo.
- **Segnalazione in corso (Windows e Mac)**: se chiedi aiuto alla tua AI per segnalare un problema, il testo sta in `%APPDATA%\it.postilla.app\segnalazione.json` finché non la invii.
- **Sensore di luce**: se attivi «Auto», la lettura serve solo a regolare il tema e non viene conservata.

## Quando Postilla usa la rete

- **Traduzione (Windows e Mac)**: scarica da Mozilla l'elenco delle lingue e, quando lo chiedi, i modelli. La traduzione avviene sul PC: il testo non viene inviato. Mozilla riceve i dati tecnici di ogni collegamento, come l'indirizzo IP: vedi la [sua informativa](https://www.mozilla.org/privacy/).
- **Versione web**: la pagina è ospitata da GitHub, che riceve i dati tecnici del collegamento: vedi la [sua informativa](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).
- **Segnalazioni di problemi**: «Segnala un problema» apre il tuo programma di posta o GitHub con il testo già scritto: Postilla non invia nulla, lo fai tu. Se lo lasci spuntato, aggiunge versione di Postilla e di Windows, del Mac o del browser, lingua, modalità, stile, misura della finestra, tipo di documento aperto e gli ultimi errori, senza percorsi, nomi di file o citazioni: li vedi prima. L'email arriva a chi sviluppa Postilla, con il tuo indirizzo, e serve solo a capire il problema e a risponderti. Su GitHub la segnalazione è pubblica.
- **Suggerimenti, versioni e codice**: i pulsanti in Impostazioni aprono GitHub nel browser. Ciò che scrivi nei suggerimenti è pubblico. Postilla non controlla gli aggiornamenti da sola.

## Salvare nel cloud

«Salva nel cloud» copia il file che scegli in una cartella del PC. A inviarlo su internet è il programma del tuo cloud, non Postilla, che non accede al tuo account. Lo stesso vale per i documenti che tieni già in una di quelle cartelle, con le loro note e versioni. Da quel momento vale l'informativa del servizio che usi.

## Le tue note e l'AI

Postilla non contiene un'AI e non invia nulla a servizi di AI. Il pulsante «Copia per l'AI» in alto e `Ctrl+Maiusc+C` copiano le note negli appunti (se nessuna AI si è mai collegata, il pulsante prima ti chiede che cosa preferisci): decidi tu se e dove incollarle. Da quel momento vale l'informativa del servizio che usi.

«Collega la tua AI» permette all'AI che scegli tu di leggere le note e il testo dei documenti aperti nelle schede di Postilla, anche quando Postilla è chiusa, e di scrivere le risposte. Se in un progetto di ricerca premi «Chiedi alla tua AI», legge anche il testo e le categorie che hai scelto e può proporre passaggi: nulla entra nelle tue evidenze finché non lo accetti. Il messaggio per un'AI non collegata contiene quel testo: lo incolli tu, dove vuoi. Se segnali un problema di Postilla, può leggere anche ciò che hai scritto lì e prepararne il testo. Ciò che l'AI legge arriva al servizio che la fornisce. Postilla non si collega a internet per questo e non riceve nulla. Il collegamento dà accesso solo a questo, ma un'AI che lavora sul PC può avere altri permessi, che decidi nel suo programma. Per mostrarti quali AI hai e se sono collegate, Postilla legge sul tuo computer i file delle impostazioni di ChatGPT e Codex (`.codex/config.toml`), Claude Code (`.claude.json`) e Gemini CLI (`.gemini/settings.json`); ne cambia solo la voce «postilla», e solo se premi un pulsante. Non conserva né invia ciò che contengono. Per scollegare un'AI usa «Scollega» in Impostazioni > AI; se l'avevi collegata con il messaggio, chiedile di togliere «postilla» dai suoi server MCP.

## Cancellare i dati

Elimina i file delle note, quelli delle evidenze e i progetti accanto ai documenti. Su Windows elimina anche `Postilla.exe` e le cartelle `%APPDATA%\it.postilla.app` e `%LOCALAPPDATA%\it.postilla.app`, che contengono preferenze, copie temporanee e lingue scaricate. Sul Mac elimina Postilla e, nella cartella `Library` del tuo utente, `Application Support/it.postilla`, `Caches/it.postilla` e `WebKit/it.postilla`; se l'hai presa dal Mac App Store, `Containers/it.postilla`. Nella versione web elimina i dati del sito dal browser.

## Contatti

In privato: se «Segnala un problema», in Impostazioni > Informazioni, mostra un indirizzo email, puoi scrivere lì. In pubblico: [github.com/Animenio/Postilla/issues](https://github.com/Animenio/Postilla/issues). La pagina è pubblica: non scrivere dati personali.
