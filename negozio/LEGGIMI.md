# Schede per gli store

Tutto è pronto in dieci lingue. L'inglese è la lingua di partenza: chi ha il dispositivo in una lingua che non c'è vede l'inglese.

| Che cosa | Dove |
|---|---|
| Nome, descrizione, novità, funzionalità, termini di ricerca | `schede/<lingua>.md` |
| Schermate 1920x1080, da 1 a 6 | `schermate/<lingua>/` |
| Video di 30 secondi, 1920x1080, con la copertina | `video/<lingua>.mp4` e `.png` (solo sul PC, non su GitHub) |
| Logo, locandina e immagine grande (Super Hero, serve per mostrare il video), uguali per tutte | `scheda-immagini/` |
| Nome e descrizione che Windows mostra dopo l'installazione | `testi/<lingua>/resources.resw` |

## Caricarle tutte insieme

`node negozio/importa.mjs` prepara `target/scheda-store`, con testi, schermate, immagini e video delle dieci lingue. In Partner Center, nella pagina della presentazione: **Store listings > Import listings > Import folder**. Le «Novità» non ci sono: alla prima presentazione vanno lasciate vuote.

Bastano dieci schede: chi ha un'altra variante della stessa lingua, per esempio lo spagnolo del Messico, vede quella.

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
| Contatto per l'assistenza | https://github.com/Animenio/Postilla/issues |
| L'app usa dati personali? | Sì, con l'informativa: l'app apre i file dell'utente e tiene il nome da revisore, sul PC |
| Copia dei dati su OneDrive | No |
| Requisiti | Windows 11 a 64 bit; Microsoft Word solo per i file Word |

### Perché serve `runFullTrust` (Opzioni di invio, in inglese)

Postilla is a packaged Win32 desktop app (Rust and WebView2). It needs runFullTrust because it saves note files next to the documents the user opens, writes the text edits the user makes back to those documents, and because it asks the locally installed Microsoft Word, through COM automation, to convert Word files to PDF for reading. The postilla.exe app execution alias lets an AI client chosen by the user, on the same PC, read the open documents and notes through standard input and output. It does not run elevated, install services or drivers, or download executable code. The only downloads are language data files for on-device translation, started by the user.

### Note per la certificazione (in inglese)

No account is needed. To test: open any PDF, select some text, type a note and press Enter. To edit text, press "Edit", click a paragraph, change it and press Enter. For Research mode, press "Research", select a passage and choose a category. Word files require Microsoft Word on the test machine; PDFs do not. Postilla does not contain an AI: "Ask your AI" copies a message to the clipboard, or lets an AI client that the user has connected on the same PC read the request. The interface follows the Windows display language (English, Italian, Spanish, Portuguese, French, German, Simplified Chinese, Japanese, Korean) and can be changed in Settings > General.
