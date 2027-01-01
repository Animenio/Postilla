# Schede per gli store

Tutto è pronto in dieci lingue. L'inglese è la lingua di partenza: chi ha il dispositivo in una lingua che non c'è vede l'inglese.

| Che cosa | Dove |
|---|---|
| Nome, descrizione, novità, funzionalità, termini di ricerca | `schede/<lingua>.md` |
| Didascalie delle schermate, nell'ordine in cui si vedono, e titolo del trailer | `schede/<lingua>.md`, sezioni «Captions» e «Trailer» |
| Schermate 1920x1080, da 1 a 10: dal programma vero, con i colori sRGB | `schermate/<lingua>/` |
| Video di 30 secondi, 1920x1080, con la copertina | `video/<lingua>.mp4` e `.png` (solo sul PC, non su GitHub) |
| Trailer sul confronto tra ricercatori, inglese e italiano, primo nella scheda | `video/<lingua>-ricerca.mp4` e `.png` (solo sul PC) |
| Logo, locandina e immagine grande (Super Hero, serve per mostrare il video), uguali per tutte | `scheda-immagini/` |
| Nome e descrizione che Windows mostra dopo l'installazione | `testi/<lingua>/resources.resw` |

## Caricarle in Partner Center

`node negozio/importa.mjs` prepara `target/scheda-store`, con testi, schermate, immagini e video delle dieci lingue.

Per la 1.2.0 «Import folder» non ha funzionato: la cartella non arrivava a Microsoft. Si è fatto così:

1. **Testi**: importare un file CSV con i soli testi. Le «Novità» alla prima presentazione vanno lasciate vuote.
2. **Immagini**: dentro ogni scheda, una alla volta, nell'ordine delle didascalie. Prima della successiva si aspetta che la precedente sia arrivata, altrimenti qualcuna manca o esce doppia.
3. **Didascalie, video, copertina, titolo**, poi la scelta del video da mostrare in cima e **Save**.

**Dopo aver caricato i video non importare più nessun CSV**: cancella i video e i campi che nel file mancano.

I video devono avere una traccia audio stereo, anche silenziosa: senza, Microsoft li rifiuta (errore 12204). `python negozio/stereo.py <cartella dei video muti> <cartella di uscita> en it es …` la aggiunge senza toccare i fotogrammi.

Bastano dieci schede: chi ha un'altra variante della stessa lingua, per esempio lo spagnolo del Messico, vede quella.

**Termini di ricerca**: mai nomi di prodotti altrui, anche se sembrano parole comuni (regola 10.1.3). La 1.2.0 è stata respinta per «word comments»: nelle schede non ci sono più «word» né l'equivalente di «pdf reader».

## Quale scheda per quale Paese

| Scheda | Lingue da aggiungere in Partner Center | Lingue di App Store Connect | Nome |
|---|---|---|---|
| `en` | inglese (Stati Uniti), inglese (Regno Unito) | English (U.S.), English (U.K.) | Postilla |
| `it` | italiano (Italia), italiano (Svizzera) | Italian | Postilla |
| `es` | spagnolo (Spagna), spagnolo (Messico), Argentina, Colombia, Cile, Perù | Spanish (Spain), Spanish (Mexico) | Postilla |
| `pt` | portoghese (Brasile) | Portuguese (Brazil) | Postilla |
| `pt-PT` | portoghese (Portogallo) | Portuguese (Portugal) | Postilla |
| `fr` | francese (Francia), francese (Svizzera), francese (Canada) | French, French (Canada) | Postilla |
| `de` | tedesco (Germania), tedesco (Svizzera), tedesco (Austria) | German | Postilla |
| `zh` | cinese semplificato (Cina) | Chinese (Simplified) | 旁注 Postilla |
| `ja` | giapponese | Japanese | 傍注 Postilla |
| `ko` | coreano | Korean | 포스틸라 Postilla |

Per la Svizzera tedesca si scrive «ss» al posto di «ß»: nella scheda `de` c'è una riga sola da cambiare. Nel programma succede da sé.

Il cinese tradizionale (Taiwan, Hong Kong) non c'è ancora: lì Postilla e la scheda sono in inglese.

## I campi

| Nella scheda | Partner Center | App Store Connect |
|---|---|---|
| Name | Nome prodotto (i quattro nomi vanno prima prenotati) | Name |
| Subtitle | non serve | Subtitle |
| Short description | Descrizione breve | Promotional Text (massimo 170 caratteri: basta la prima parte) |
| Description | Descrizione | Description |
| What's new | Novità di questa versione | What's New |
| Features | Funzionalità del prodotto | non serve |
| Search terms | Termini di ricerca | non serve |
| Keywords | non serve | Keywords |

Le schede per Apple vanno riviste prima dell'invio: su Mac i file Word e la traduzione potrebbero funzionare in modo diverso, e le schermate vanno rifatte con la finestra del Mac.

## Uguale per tutte le lingue

| Campo | Valore |
|---|---|
| Categoria | Produttività |
| Prezzo | Gratuito |
| Mercati | Tutti |
| Informativa sulla privacy | https://github.com/Animenio/Postilla/blob/main/PRIVACY.en.md (per l'italiano `PRIVACY.md`) |
| Sito web | https://postillaapp.com/en (in italiano `/it`, e così `/fr`, `/es`, `/de`, `/pt`) |
| Licenza (Additional license terms) | https://github.com/Animenio/Postilla/blob/main/LICENSE.md (per l'italiano `LICENZA.md`), solo l'indirizzo. Se resta vuoto valgono le condizioni standard di Microsoft, non la licenza di Postilla |
| Contatto per l'assistenza | https://github.com/Animenio/Postilla/issues |
| L'app usa dati personali? | Sì, con l'informativa: l'app apre i file dell'utente e tiene il nome da revisore, sul PC |
| Copia dei dati su OneDrive | No |
| Requisiti | Windows 11 a 64 bit; Microsoft Word solo per i file Word |

### Perché serve `runFullTrust` (Opzioni di invio, in inglese, al massimo 500 caratteri)

Postilla is a packaged Win32 app (Rust, WebView2). It needs runFullTrust to save note files next to the documents the user opens, to write the user's text edits back to them, and to ask the installed Microsoft Word, via COM, to convert Word files to PDF for reading. The postilla.exe alias lets an AI client the user connects on the same PC read open documents and notes via stdin/stdout. It never runs elevated, installs no services or drivers, and downloads no executable code.

### Note per la certificazione (in inglese)

No account is needed. To test: open any PDF, select some text, type a note and press Enter. To edit text, press "Edit", click a paragraph, change it and press Enter. For Research mode, press "Research", select a passage and choose a category. To test independent coding, open the project page, press "Settings", enter a researcher code and turn on "Independent coding"; code some passages, mark the document as completed, then use Comparison > "Freeze my coding…". A second researcher's .postilla-codifica file is added with "Import codings…". Word files require Microsoft Word on the test machine; PDFs do not. Postilla does not contain an AI: "Ask your AI" copies a message to the clipboard, or lets an AI client that the user has connected on the same PC read the request. The interface follows the Windows display language (English, Italian, Spanish, Portuguese, French, German, Simplified Chinese, Japanese, Korean) and can be changed in Settings > General.
