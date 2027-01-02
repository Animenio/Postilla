# Progetti di ricerca: dati, righe, limiti e verifiche

Come si usa è nel [README](../README.md#progetto-di-ricerca). Qui c'è ciò che serve a chi deve fidarsi dei dati e rifare i controlli.

## Dove stanno le evidenze

- In un file accanto al documento, `Nome.pdf.ricerca.json`, separato dalle note di revisione (`.note.json`). Nello stesso file ci sono anche le tue **Note**: sono evidenze senza progetto, con un'etichetta facoltativa. Non entrano in tabelle, esportazioni e misure di un progetto. Portarne una in un progetto ne crea una copia, che in `nota` ricorda da quale arriva. Si scrive a ogni evidenza. Se il file è illeggibile Postilla lo dice e non lo sovrascrive.
- **Salva** (`Ctrl+S`) le mette anche nelle versioni del file `.postilla`. Le versioni e i progetti creati prima di questa funzione si aprono come sempre; tornare a una versione senza evidenze non cancella quelle raccolte dopo.
- Nella versione web stanno nell'archivio del browser, come le note.

**Idea** (`item_id`) e **passaggio** (`evidence_id`) hanno due codici distinti. Un passaggio nuovo crea la sua idea, oppure si collega a una già raccolta: due passaggi su pagine diverse possono essere 2 evidenze e 1 idea. Un'idea può unire passaggi di documenti diversi.

Nel programma il testo dell'idea si chiama **appunto**: è ciò che scrivi in «Il tuo appunto». Nei file i nomi non cambiano (`idee`, `item_id`, `item_text`), così le raccolte e le esportazioni già fatte restano valide. L'appunto sull'intero documento sta nella raccolta `appunti`: entra nella copia completa di un progetto, non in quella per un altro ricercatore.

## Progetti

- Il progetto (nome, ricercatore, schema, elenco dei documenti) sta in `%APPDATA%\it.postilla.app\progetti`. Le evidenze restano accanto ai documenti e portano il codice del progetto: lo stesso documento può stare in più progetti, con evidenze separate.
- Un documento entra una volta sola, riconosciuto dallo SHA-256. Se manca, Postilla lo cerca da sola nelle cartelle del progetto; altrimenti si indica dove guardare.
- Eliminare un progetto non tocca né i documenti né le evidenze.
- La copia `.postilla-ricerca` è un archivio zip con `progetto.json`, le evidenze di ogni documento e, se richiesti, i documenti. Riaprirla unisce: a parità di voce vince la modifica più recente.
- **Tempo**: lettura, codifica e revisione si contano solo a finestra in primo piano e finché usi mouse, tastiera o schermo (soglia: 3 minuti, si cambia). Il tempo passato nella pagina del progetto non si conta. I minuti che dichiari tu restano in una colonna a parte.

## Codifica indipendente

- Ognuno ha un codice. Evidenze, stati e tempi portano quel codice e Postilla mostra solo i propri. **Non è un lucchetto**: chi apre i file `.ricerca.json` o `.postilla-codifica` con un altro programma li legge. Serve a non farsi influenzare.
- Ogni modifica finisce in una cronologia (data, codice, valore prima e dopo), esportabile in CSV.
- **Congelare** crea un file a parte in `progetti\<progetto>.codifiche`, che Postilla non riscrive più. A ogni lettura ne controlla lo SHA-256: se non torna, la codifica non si usa. Dopo, evidenze e stati di quel codice sono bloccati; riaprendo, le modifiche formano la versione successiva.
- Corrispondenze e misure si aprono solo dopo aver congelato la propria codifica, o dichiarando di non codificare. Una versione congelata dopo aver visto il confronto lo riporta (`after_comparison`).
- Il file `.postilla-codifica` è un JSON con la codifica e la sua impronta. L'impronta scopre modifiche ed errori di copia; non è una firma e non prova chi l'ha scritto.

## Proposte della propria AI

- L'AI riceve solo il testo scelto (una selezione o tutto il documento), le categorie scelte con le loro definizioni e le indicazioni di chi chiede. Il testo è quello numerato, riga per riga.
- Ogni citazione deve trovarsi in quel testo alla lettera e una volta sola, senza badare a spazi, maiuscole, accenti e trattini di fine riga. Le altre sono rifiutate con il motivo. Citazione salvata, pagina, righe, sezione e contesto vengono dal documento, non dalla risposta. Questo prova che il passaggio esiste, **non che la categoria o la parafrasi siano giuste**: per questo si accettano a mano.
- Le proposte non stanno nel file delle evidenze e non entrano in dataset, esportazioni e misure finché non si accettano.
- Un'evidenza accettata porta chi l'ha accettata (`coder_id`) e la provenienza: `origin`, `ai_model`, `ai_reason`. Nel JSON c'è anche la proposta com'era. Il nome del modello lo dichiara l'AI: Postilla non può verificarlo.
- Nella codifica indipendente il comando e le proposte in attesa non si vedono. Riaprendo la codifica condivisa, tornano.
- Al massimo 300 proposte in attesa per documento.

## Importare da un'AI o da altri programmi

CSV (punto e virgola, virgola o tabulazione; UTF-8) o JSON, una riga per passaggio. Servono:

| Colonna | Altri nomi accettati |
|---|---|
| il documento: `file_hash`, `doi`, `paper_id` o `file_name` | `sha256`, `document_id`, `file`, `document`, `paper` |
| `category` | `categoria`, `code`, `codice` |
| `quote`, oppure almeno `page_start` | `citazione`, `text`, `passage`; `page`, `pagina` |

Facoltative: `line_start`, `line_end`, `locations`, `subcategory`, `paraphrase`, `interpretation`, `notes`. Le colonne sconosciute si conservano. Le righe non usabili si elencano con il motivo. Pagine e righe scritte da un'AI restano «non verificate» finché **Controlla le citazioni** non trova il testo alla lettera nel documento.

Un documento che il file non nomina resta fuori dalle misure, a meno che chi importa dichiari che sono stati analizzati tutti.

## Confronto

- **Testo in comune**: caratteri in comune sul totale, se le due codifiche hanno letto la stessa versione del file; altrimenti gruppi di tre parole; per le aree, la superficie. **Righe in comune** e **categoria** si mostrano a parte.
- Postilla **propone** una corrispondenza quando almeno il 50% della citazione più breve (si cambia) sta nell'altra. Vuol dire solo «stesso punto del testo». Che l'idea sia la stessa lo conferma una persona; due passaggi lontani si possono collegare a mano.
- Il **dataset finale** contiene solo ciò che è stato deciso, con provenienza (`source_coders`, `source_evidence_ids`, `source_categories`), autore, data e motivo. Le codifiche di partenza non si toccano. Se un gruppo cambia dopo la decisione, Postilla chiede di riguardarlo.

| Domanda | Unità | Misure |
|---|---|---|
| Hanno trovato le stesse evidenze? | evidenza trovata da almeno uno dei due | Jaccard, F1 |
| Hanno dato la stessa categoria? | evidenza trovata da entrambi e confermata | accordo percentuale, kappa di Cohen, alfa di Krippendorff (nominale) |
| Concordano sulle categorie presenti? | categoria × documento, presente o assente | accordo percentuale, kappa, alfa |
| Quanto si avvicinano al dataset finale? | evidenze decise | precision, recall, F1, con e senza categoria |

- Contano solo i documenti **completati** da chi si confronta: «non finito» non diventa mai «assente». I documenti con proposte da confermare restano fuori, salvo il calcolo provvisorio, che è segnalato.
- Kappa e alfa non si calcolano sull'estrazione, perché non si può contare quanti passaggi entrambi hanno giustamente ignorato; e nemmeno se tutte le unità hanno lo stesso valore. Sotto le 30 unità compare un avviso.
- Ogni valore riporta numeratore, denominatore, documenti usati ed esclusi. Il foglio `Agreement` dell'Excel contiene anche i criteri; `Comparison` ha una riga per unità, `Codings` versioni e impronte.

## Come si numerano le righe

Metodo `postilla-righe/1`. Le righe nascono dalle coordinate del testo scritte nel PDF, non da ciò che si vede: zoom, finestra, schermo e dispositivo non le cambiano.

- L'ordine è quello di lettura: colonna per colonna, dall'alto in basso; un titolo o una tabella a tutta larghezza interrompe le colonne.
- Contano titolo, testo, didascalie, tabelle e note a piè di pagina. Non contano intestazioni, piè di pagina e numeri di pagina ripetuti.
- La numerazione ricomincia a ogni pagina (`line_start`) e, a parte, corre per tutto il documento (`document_line_start`).
- `line_check` dice quanto fidarsi: `exact` = il testo alle righe indicate coincide con la citazione; `check` = da verificare a mano; `none` = area senza testo, nessuna riga inventata.
- Ogni evidenza porta lo SHA-256 del file (`file_hash`) e quello di tutto il testo numerato (`text_hash`): se uno cambia, i numeri si riferiscono a un'altra versione. Se il documento cambia, Postilla cerca il passaggio nel punto nuovo e avvisa, ma conserva la provenienza originale.
- **Word** non ha pagine fisse: le decide il programma al momento. Alla prima evidenza Postilla conserva in `%APPDATA%\it.postilla.app\ricerca-pagine` le pagine su cui è stata raccolta, e riapre sempre quelle.

**Esporta → Testo numerato** scrive tutte le righe con pagina, numero nella pagina e numero nel documento: è il riferimento per controllare qualsiasi citazione senza Postilla.

## Che cosa si esporta

- **Excel**: fogli `Evidence`, `Items`, `Documents` e `Codebook`, con intestazione bloccata e filtri. Un testo oltre 32.767 caratteri, il massimo per una cella, sta intero nel foglio `Long texts`.
- **CSV**: separatore e codifica a scelta. Di norma punto e virgola e UTF-8 con BOM, che Excel riconosce.
- **JSON**: tutto, comprese le idee, gli schemi, gli stati e i tempi.

Una riga può essere un passaggio, un'idea, un documento o un documento con una colonna per categoria. Per passaggio, le colonne standard sono sempre queste e in quest'ordine; i campi aggiunti allo schema vengono dopo.

| Colonne | Contenuto |
|---|---|
| `project_id`, `project_name` | progetto; vuoti per le evidenze raccolte senza |
| `paper_id`, `file_name`, `file_hash`, `source_version` | documento, nome attuale, SHA-256 e numero della versione letta |
| `title`, `authors`, `year`, `doi`, `journal` | riempiti da soli solo se verificabili nel file; il resto si scrive in **Dati** |
| `coder_id`, `item_id`, `evidence_id` | ricercatore, idea, passaggio |
| `category`, `subcategory`, `category_code`, `codebook_version` | categoria, sottocategoria, codice e versione dello schema usata |
| `section`, `subsection` | dall'indice del PDF o dai titoli riconosciuti; si correggono a mano |
| `page_start`, `page_end`, `page_label_start`, `page_label_end` | pagina del file e numero stampato, se il PDF lo dichiara diverso |
| `line_start`, `line_end`, `document_line_start`, `document_line_end` | righe nella pagina e nel documento |
| `locations` | posizione completa, per esempio `p1:l98-99; p2:l1-2` |
| `quote`, `quote_raw` | citazione ricomposta (parole spezzate a fine riga riunite) e testo com'è nel file, con gli a capo |
| `char_start`, `char_end` | posizione della citazione nel testo numerato, in caratteri Unicode |
| `context_before`, `context_after` | testo intorno |
| `paraphrase`, `interpretation`, `attribution`, `notes` | ciò che scrive il ricercatore |
| `status`, `created_at`, `updated_at` | stato e date (UTC) |
| `line_check`, `line_method`, `text_hash` | affidabilità, metodo e impronta di tutto il testo numerato del documento |
| `item_text`, `tags` | testo dell'idea ed etichette |
| `quote_corrected` | trascrizione corretta a mano, per esempio dopo un OCR; `quote` non cambia |
| `origin`, `ai_model`, `ai_reason` | `researcher`; `ai` se il passaggio l'ha trovato la propria AI ed è stato accettato com'era; `ai_edited` se poi sono cambiate categoria, sottocategoria o parafrasi. Modello e motivo dichiarati dall'AI |

Nelle righe per documento, `0` in una categoria vuol dire cercata e assente; vuoto vuol dire non ancora analizzata.

Nel CSV un testo che comincia con `=`, `+`, `-` o `@` riceve un apostrofo davanti, perché un foglio di calcolo non lo esegua come formula: in R o Python va tolto. Le celle oltre 32.767 caratteri sono intere nel file, ma aprendo il CSV Excel le taglierebbe: Postilla lo segnala.

## Limiti noti

- **Scansioni**: senza testo non ci sono righe né citazione. Postilla avvisa; serve un OCR fatto prima.
- **Righe numerate stampate** nel documento, come nei manoscritti in revisione, entrano nel testo delle righe. I numeri di Postilla non sono quelli stampati.
- **Tabelle** a tutta larghezza in una pagina a colonne: una riga della tabella può essere divisa in due.
- **Impaginazioni irregolari** (riquadri, testo intorno a figure): l'ordine di lettura può non essere quello dell'autore. Il testo numerato permette di controllarlo.
- **Word su un altro PC** può avere altre pagine: le evidenze restano legate alle originali e Postilla avvisa che le righe non coincidono.
- **Parole spezzate**: un trattino che appartiene alla parola, se cade a fine riga, può sparire da `quote`; in `quote_raw` c'è sempre.
- La versione web apre solo PDF e non aggiunge cartelle intere. I Word di una copia aperta sul web risultano mancanti, con le loro evidenze.
- **Copia di un progetto**: Windows non la apre con un doppio clic. Si usa **Home → Apri la copia di un progetto**.
- **Il tempo è una stima**: chi legge a lungo senza toccare nulla viene contato meno.
- **Lo stesso progetto su due PC senza codifica indipendente**: si uniscono le copie, ma se due persone cambiano la stessa evidenza resta solo la modifica più recente.
- **Misure**: mancano gli intervalli di confidenza e i pesi per categorie simili. Un'evidenza che nessuno ha trovato non può risultare mancante: precision e recall valgono rispetto al dataset finale, non alla verità. Se il riferimento usa le evidenze di chi si valuta, il valore è più alto, e Postilla lo segnala.
- **Riconciliazione**: decide chi usa quel PC, con il suo codice; non c'è una discussione a distanza.
- Non si importano file `.xlsx`: vanno salvati in CSV.

- **Evidenziazione delle proposte**: l'inizio e la fine dentro una riga sono stimati dalla larghezza delle lettere e possono sbagliare di circa un carattere. Citazione e righe sono esatte.

Non ci sono ancora sintesi, ricerca di doppioni per significato e aiuto alla scrittura.

## Verifiche svolte (31 dicembre 2026, Windows 11)

Nei test automatici (`cargo test`, `node --test`): righe su una, due e tre colonne, titoli a tutta larghezza, tabelle, apici, capolettera, testo girato, caratteri speciali; citazioni ricondotte alle righe; CSV riletto campo per campo con 10.000 evidenze; formule; versioni, file `.postilla`, file rovinati; progetti, copie e unioni; idee collegate, separate e unite; assenze; tempi; Excel con 150 documenti e 10.050 evidenze.

Nel programma vero, con mouse e tastiera simulati:

| Prova | Esito |
|---|---|
| Articolo a due colonne; stesso passaggio con tre zoom, tre finestre, due densità di schermo | righe e posizioni identiche |
| Selezione su due pagine | righe giuste, intestazioni escluse |
| Word: riavvio con la copia temporanea cancellata | stesse pagine, nessun avviso |
| Chiusura improvvisa mentre si scrive | testo ritrovato |
| Documento modificato, rinominato, file delle evidenze rovinato | avviso o recupero, nessuna perdita |
| Pagina senza testo | nessuna riga inventata, avviso OCR |
| PDF di 300 pagine e 30.000 righe | prima evidenza da 1,3 a 5,6 s (numera tutto il documento), poi circa 0,1 s |
| 1.000 evidenze in un documento | salvataggio da 0,2 a 1,4 s |
| 151 documenti e 10.001 evidenze in un CSV, senza progetto | circa 3 s |
| Progetto di 160 documenti e 10.880 evidenze | si apre in 0,8 s, cerca in 0,2 s, modifica tutte le righe in 1,9 s, esporta in Excel in 2,8 s |
| Secondo passaggio, su un'altra pagina, collegato alla prima idea | 2 evidenze, 1 idea; si separa, si annulla |
| Idea in comune tra due documenti; duplicare, eliminare e ripristinare un progetto | nessuna evidenza persa o doppia |
| Copia del progetto riaperta sullo stesso PC e nella versione web | nessun doppione; stessi documenti, passaggi e idee |
| File Excel aperto con Microsoft Excel | quattro fogli, tutte le colonne e le righe, filtri attivi (aperto da un programma, a messaggi spenti) |
| Citazioni del CSV confrontate con il testo numerato | tutte alle righe dichiarate |
| Citazioni dell'Excel di un progetto cercate nei PDF con un altro programma (MuPDF) | 3 su 3 nella pagina dichiarata del file con quell'impronta |
| 10.880 righe dell'Excel grande confrontate con i file delle evidenze | tutte uguali (evidenze generate per la prova) |
| Due ricercatori con dati separati: progetto senza evidenze, codifica, congelamento, scambio dei file, confronto, decisioni | nessuna evidenza dell'uno visibile all'altro; codifiche originali identiche alla fine |
| Codifica congelata: selezione, scorciatoia, scrittura diretta dal dataset; riapertura | tutte bloccate con spiegazione; la versione 1 resta identica byte per byte |
| File di codifica ritoccato a mano | rifiutato |
| CSV di un'AI con una citazione inventata e un documento sconosciuto | citazione segnalata, riga elencata con il motivo |
| AI simulata con il protocollo vero: testo selezionato, tutto il documento, risposta incollata; citazioni inventate, ripetute, fuori dalla selezione | rifiutate con il motivo; le altre accettate con pagina, righe e provenienza giuste; annullare e ripetere |
| Misure su 5 unità contate a mano; esempi pubblicati per kappa e alfa (Krippendorff 2011) | valori uguali |
| Due codifiche di 10.880 e 9.760 evidenze su 160 documenti | congelare 0,8 s, importare 1,0 s, aprire il confronto 2,3 s, decidere 0,1 s; 9.760 proposte giuste su 9.760 (dati generati) |
| Dataset finale in Excel: 4 citazioni cercate nei PDF con MuPDF; file aperti con Excel | 4 su 4 nella pagina dichiarata; tutti i fogli leggibili |
| Stesso flusso nella versione web, in inglese e a misura di telefono | riuscito |
| Versione web in Edge | stesse righe e stesso SHA-256; progetto `.postilla` di Windows aperto con le sue evidenze |

Problemi trovati provando la Fase 2 e corretti: aggiungendo un documento a un progetto il pannello restava vuoto fino alla riapertura; `Invio` nel dataset apriva il passaggio e insieme la sua scheda, e il tasto premuto dopo finiva nella parafrasi; scegliendo le righe le colonne si disallineavano dall'intestazione; il pulsante «Fatto» delle idee non rispondeva; nomi tagliati sul telefono.

Problemi trovati provando la Fase 3 e corretti: le nuove caselle delle impostazioni uscivano dalla finestra; con la codifica congelata `Alt` e la lettera coprivano la spiegazione con «Seleziona prima un passaggio»; nel calcolo dell'alfa era scritto l'accordo al posto del disaccordo osservato (il valore era giusto); sul telefono lo stato della codifica usciva dallo schermo; una posizione senza intervallo di righe veniva ignorata.

I tempi sono di una compilazione di prova, più lenta di quella pubblicata, con altre prove in corso.

Non provato: due persone vere sullo stesso progetto (la prova usa due copie del programma sullo stesso PC), file prodotti davvero da ChatGPT o Codex, articoli veri di molti editori diversi, Safari e dispositivi Apple veri, la selezione con il dito su uno schermo vero, Windows 10, spostare il documento in un'altra cartella senza il suo `.ricerca.json` (le evidenze restano nel file: vanno spostati insieme).
