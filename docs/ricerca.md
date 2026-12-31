# Modalità Ricerca: dati, righe, limiti e verifiche

Come si usa è nel [README](../README.md#modalità-ricerca). Qui c'è ciò che serve a chi deve fidarsi dei dati e rifare i controlli.

## Dove stanno le evidenze

- In un file accanto al documento, `Nome.pdf.ricerca.json`, separato dalle note di revisione (`.note.json`). Si scrive a ogni evidenza. Se il file è illeggibile Postilla lo dice e non lo sovrascrive.
- **Salva** (`Ctrl+S`) le mette anche nelle versioni del file `.postilla`. Le versioni e i progetti creati prima di questa funzione si aprono come sempre; tornare a una versione senza evidenze non cancella quelle raccolte dopo.
- Nella versione web stanno nell'archivio del browser, come le note.

**Idea** (`item_id`) e **passaggio** (`evidence_id`) hanno due codici distinti. Un passaggio nuovo crea la sua idea, oppure si collega a una già raccolta: due passaggi su pagine diverse possono essere 2 evidenze e 1 idea. Un'idea può unire passaggi di documenti diversi.

## Progetti

- Il progetto (nome, ricercatore, schema, elenco dei documenti) sta in `%APPDATA%\it.postilla.app\progetti`. Le evidenze restano accanto ai documenti e portano il codice del progetto: lo stesso documento può stare in più progetti, con evidenze separate.
- Un documento entra una volta sola, riconosciuto dallo SHA-256. Se manca, Postilla lo cerca da sola nelle cartelle del progetto; altrimenti si indica dove guardare.
- Eliminare un progetto non tocca né i documenti né le evidenze.
- La copia `.postilla-ricerca` è un archivio zip con `progetto.json`, le evidenze di ogni documento e, se richiesti, i documenti. Riaprirla unisce: a parità di voce vince la modifica più recente.
- **Tempo**: lettura, codifica e revisione si contano solo a finestra in primo piano e finché usi mouse, tastiera o schermo (soglia: 3 minuti, si cambia). Il tempo passato nella pagina del progetto non si conta. I minuti che dichiari tu restano in una colonna a parte.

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
- **Copia di un progetto**: Windows non la apre con un doppio clic. Si usa **Progetti → Altro → Apri la copia di un progetto**.
- **Il tempo è una stima**: chi legge a lungo senza toccare nulla viene contato meno.
- **Lo stesso progetto su due PC**: si uniscono le copie, ma se due persone cambiano la stessa evidenza resta solo la modifica più recente. Il lavoro indipendente con confronto è la Fase 3.

Non ci sono ancora: codifica indipendente e misure di accordo (Fase 3); suggerimenti di un'AI (Fase 4).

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
| File Excel aperto con Microsoft Excel | quattro fogli, 48 colonne e tutte le righe, filtri attivi (aperto da un programma, a messaggi spenti) |
| Citazioni del CSV confrontate con il testo numerato | tutte alle righe dichiarate |
| Citazioni dell'Excel di un progetto cercate nei PDF con un altro programma (MuPDF) | 3 su 3 nella pagina dichiarata del file con quell'impronta |
| 10.880 righe dell'Excel grande confrontate con i file delle evidenze | tutte uguali (evidenze generate per la prova) |
| Versione web in Edge | stesse righe e stesso SHA-256; progetto `.postilla` di Windows aperto con le sue evidenze |

Problemi trovati provando la Fase 2 e corretti: aggiungendo un documento a un progetto il pannello restava vuoto fino alla riapertura; `Invio` nel dataset apriva il passaggio e insieme la sua scheda, e il tasto premuto dopo finiva nella parafrasi; scegliendo le righe le colonne si disallineavano dall'intestazione; il pulsante «Fatto» delle idee non rispondeva; nomi tagliati sul telefono.

I tempi sono di una compilazione di prova, più lenta di quella pubblicata, con altre prove in corso.

Non provato: due persone che lavorano davvero sullo stesso progetto, articoli veri di molti editori diversi, Safari e dispositivi Apple veri, la selezione con il dito su uno schermo vero, Windows 10, spostare il documento in un'altra cartella senza il suo `.ricerca.json` (le evidenze restano nel file: vanno spostati insieme).
