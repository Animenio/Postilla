#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod accesso;
mod ai;
mod appstate;
mod cloud;
mod collega;
mod comments;
mod edit;
mod export;
mod library;
mod progetti;
mod project;
mod proposte;
mod ricerca;
mod segnala;
mod store;
mod text;
mod translate;
mod word;

use serde::Serialize;
use serde_json::{Map, Value};
use std::{fs, path::{Path, PathBuf}, sync::Mutex, time::UNIX_EPOCH};
use store::Note;
use tauri::{ipc::Response, AppHandle, Emitter, Manager};

const WORD: [&str; 4] = ["docx", "doc", "rtf", "odt"];
type Res<T> = Result<T, String>;

fn ext(p: &Path) -> String {
    p.extension().unwrap_or_default().to_string_lossy().to_lowercase()
}

fn supported(p: &Path) -> bool {
    let e = ext(p);
    e == "pdf" || WORD.contains(&&*e)
}

/// Fuori da Windows i Word non si convertono: vedi word.rs. Lì gli elenchi mostrano solo ciò che si apre.
fn apribile(p: &Path) -> bool {
    cfg!(windows) || ext(p) == "pdf"
}

fn mtime(p: &Path) -> u64 {
    fs::metadata(p).and_then(|m| m.modified()).ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as u64)
}

fn cache(app: &AppHandle) -> Res<PathBuf> {
    app.path().app_cache_dir().map(|d| d.join("pdf")).map_err(|e| e.to_string())
}

/// Dati dell'app; `POSTILLA_DATI` permette di usarne una copia separata (prove, chiavetta USB).
fn data(app: &AppHandle, name: &str) -> Res<PathBuf> {
    if let Some(d) = std::env::var_os("POSTILLA_DATI") {
        return Ok(PathBuf::from(d).join(name));
    }
    app.path().app_data_dir().map(|d| d.join(name)).map_err(|e| e.to_string())
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Res<T> + Send + 'static) -> Res<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[derive(Serialize)]
struct Doc { path: PathBuf, nome: String, impronta: String, doc_mtime: u64, note_mtime: u64, note: Vec<Note>, importati: usize, avviso: Option<String> }

/// Evidenze di un documento, con le impronte SHA-256 del file e, per un Word, delle pagine che se ne vedono.
#[derive(Serialize)]
struct Ricerca { dati: Value, sha256: String, peso: usize, pagine: Option<String> }

#[derive(Serialize)]
struct Notes { note: Vec<Note>, note_mtime: u64 }

/// Documenti che il Mac chiede di aprire: dal Finder non arrivano sulla riga di comando ma come eventi.
#[derive(Default)]
struct Chiesti(Mutex<Vec<PathBuf>>);

/// Il documento con cui si è avviata Postilla: gli altri li dà `requests`.
#[tauri::command]
fn startup_file(chiesti: tauri::State<Chiesti>) -> Option<PathBuf> {
    let mut l = chiesti.0.lock().unwrap();
    if l.is_empty() { da_riga() } else { Some(l.remove(0)) }
}

/// Documento passato da riga di comando ("Apri con" o trascinato sull'eseguibile).
fn da_riga() -> Option<PathBuf> {
    std::env::args_os().nth(1).map(PathBuf::from).filter(|p| p.is_file())
        .and_then(|p| std::path::absolute(p).ok())
}

/// Ciò che serve a un'AI per collegarsi: questo programma e, se non sono i soliti, la cartella dei dati.
#[tauri::command]
fn collegamento() -> Res<(PathBuf, Option<PathBuf>)> {
    questa().map(|q| (q.exe, q.dati))
}

fn questa() -> Res<collega::Questa> {
    let exe = match dallo_store() { Some(p) => p, None => std::env::current_exe().map_err(|e| e.to_string())? };
    Ok(collega::Questa { exe, dati: std::env::var_os("POSTILLA_DATI").map(PathBuf::from) })
}

/// Se un'AI si è mai collegata a questi dati, o ha Postilla tra i suoi strumenti.
#[tauri::command]
async fn ai_collegata(app: AppHandle) -> Res<bool> {
    let d = data(&app, "")?;
    blocking(move || Ok(collega::qualcuna(&questa()?, &d))).await
}

/// Le AI sul computer e come stanno con questa copia di Postilla.
#[tauri::command]
async fn ai_elenco() -> Res<Vec<collega::Trovata>> {
    blocking(|| Ok(collega::elenco(&questa()?))).await
}

/// Collega un'AI a questa copia, al posto di ogni altra, oppure la scollega.
#[tauri::command]
async fn ai_cambia(app: AppHandle, id: String, collega: bool) -> Res<()> {
    let d = data(&app, "")?;
    blocking(move || { let q = questa()?; if collega { collega::aggancia(&id, &q) } else { collega::sgancia(&id, &q, &d) } }).await
}

/// Installata dallo Store, Postilla sta in una cartella che cambia a ogni versione e non si avvia da fuori, e Windows
/// tiene i suoi dati in un posto privato. Il comando dichiarato in negozio/AppxManifest.xml è fisso e vede gli stessi dati.
#[cfg(windows)]
fn dallo_store() -> Option<PathBuf> {
    use windows::{core::PWSTR, Win32::Storage::Packaging::Appx::GetCurrentPackageFamilyName};
    let mut nome = [0u16; 256];
    let mut n = nome.len() as u32;
    if unsafe { GetCurrentPackageFamilyName(&mut n, Some(PWSTR(nome.as_mut_ptr()))) }.is_err() { return None }
    comando(&String::from_utf16_lossy(&nome[..(n as usize).saturating_sub(1)]), &PathBuf::from(std::env::var_os("LOCALAPPDATA")?))
}
#[cfg(not(windows))]
fn dallo_store() -> Option<PathBuf> { None }

/// Un programma avviato da un'altra app dello Store ne eredita il nome: vale solo quello di Postilla.
#[cfg(any(windows, test))]
fn comando(famiglia: &str, locale: &Path) -> Option<PathBuf> {
    famiglia.rsplit_once('_').filter(|(n, _)| n.split('.').any(|p| p == "Postilla"))
        .map(|_| locale.join(r"Microsoft\WindowsApps").join(famiglia).join("postilla.exe"))
}

#[tauri::command]
async fn pick_files() -> Vec<PathBuf> {
    let (nome, tipi): (_, &[&str]) = if cfg!(windows) { ("PDF, Word, Postilla", &["pdf", "docx", "doc", "rtf", "odt", "postilla", progetti::EST]) }
        else { ("PDF, Postilla", &["pdf", "postilla", progetti::EST]) };
    rfd::AsyncFileDialog::new()
        .add_filter(nome, tipi)
        .pick_files().await.unwrap_or_default().iter().map(|f| f.path().to_path_buf()).collect()
}

#[tauri::command]
async fn open_doc(app: AppHandle, path: PathBuf) -> Res<Doc> {
    let (cache, fermi) = (cache(&app)?, data(&app, PAGINE)?);
    blocking(move || {
        let kind = ext(&path);
        if !supported(&path) {
            return Err("Formato non supportato: apri un PDF o un documento Word. \
                        Per Google Docs scarica il file come .docx o .pdf.".into());
        }
        let doc_mtime = mtime(&path);
        let bytes = fs::read(&path).map_err(|e| format!("Non riesco ad aprire {}: {e}", path.display()))?;
        let impronta = word::fingerprint(&bytes);
        if kind != "pdf" {
            let _ = ricerca::scongela(&cache, &fermi, &impronta); // se non riesce, lo riconverte Word
            word::to_pdf(&path, &bytes, &impronta, &cache)?;
        }
        // I commenti già nel file Word diventano note; un problema qui non impedisce di leggere.
        let (importati, avviso) = if kind == "docx" {
            match import_comments(&path, &bytes) { Ok(n) => (n, None), Err(e) => (0, Some(format!("Non riesco a leggere i commenti di Word: {e}"))) }
        } else { (0, None) };
        let note_mtime = mtime(&store::sidecar(&path));
        let note = store::load(&path)?.note;
        let nome = path.file_name().unwrap_or_default().to_string_lossy().into();
        Ok(Doc { nome, impronta, doc_mtime, note_mtime, note, importati, avviso, path })
    }).await
}

/// Scrive il file delle note solo se nel documento c'è qualcosa di nuovo.
fn import_comments(path: &Path, bytes: &[u8]) -> Res<usize> {
    let found = comments::read(bytes)?;
    if found.is_empty() || comments::merge(&mut store::load(path)?, found.clone()) == (0, 0) {
        return Ok(0);
    }
    let mut new = 0;
    store::update(path, |v| { new = comments::merge(v, found).0; Ok(()) })?;
    Ok(new)
}

/// Questa copia viene dal Mac App Store: vede solo le cartelle che l'utente sceglie, e si aggiorna da lì.
#[tauri::command]
fn protetta() -> bool { accesso::protetta() }

/// Le cartelle da chiedere per lavorare su questi file, senza ripetizioni.
#[tauri::command]
async fn manca_accesso(paths: Vec<PathBuf>) -> Res<Vec<PathBuf>> {
    blocking(move || { let mut l: Vec<_> = paths.iter().filter_map(|p| accesso::manca(p)).collect(); l.sort(); l.dedup(); Ok(l) }).await
}

/// Fa confermare una cartella nella finestra del Mac, l'unico modo di averne il permesso. `false` se si annulla.
#[tauri::command]
async fn chiedi_accesso(app: AppHandle, cartella: PathBuf, titolo: String) -> Res<bool> {
    let Some(f) = rfd::AsyncFileDialog::new().set_title(titolo).set_directory(&cartella).pick_folder().await else { return Ok(false) };
    let dati = data(&app, "")?;
    blocking(move || {
        accesso::ricorda(&dati, f.path());
        if accesso::manca(&cartella.join("x")).is_some() { return Err("Hai scelto un'altra cartella: serve quella del documento, o una che la contiene.".into()) }
        Ok(true)
    }).await
}

/// Byte del PDF da mostrare: il file stesso o, per Word, la versione convertita.
#[tauri::command]
async fn read_pdf(app: AppHandle, path: PathBuf, impronta: String) -> Res<Response> {
    let cache = cache(&app)?;
    blocking(move || {
        let p = if ext(&path) == "pdf" { path } else { word::cached_pdf(&cache, &impronta) };
        fs::read(&p).map(Response::new).map_err(|e| e.to_string())
    }).await
}

/// Dove restano le pagine dei Word su cui si sono raccolte evidenze.
const PAGINE: &str = "ricerca-pagine";

#[tauri::command]
async fn load_research(app: AppHandle, path: PathBuf, impronta: String) -> Res<Ricerca> {
    let cache = cache(&app)?;
    blocking(move || {
        let bytes = fs::read(&path).map_err(|e| format!("Non riesco ad aprire {}: {e}", path.display()))?;
        if word::fingerprint(&bytes) != impronta { return Err("Il documento è cambiato nel frattempo: aprilo di nuovo e riprova.".into()) }
        let pagine = if ext(&path) == "pdf" { None } else {
            Some(ricerca::sha256(&fs::read(word::cached_pdf(&cache, &impronta)).map_err(|e| e.to_string())?))
        };
        Ok(Ricerca { dati: ricerca::load(&path)?, sha256: ricerca::sha256(&bytes), peso: bytes.len(), pagine })
    }).await
}

/// `cambi`: raccolta -> id -> campi. Restituisce tutti i dati aggiornati.
#[tauri::command]
async fn save_research(app: AppHandle, path: PathBuf, impronta: String, cambi: Map<String, Value>) -> Res<Value> {
    let (cache, fermi) = (cache(&app)?, data(&app, PAGINE)?);
    blocking(move || {
        if ext(&path) != "pdf" { ricerca::congela(&cache, &fermi, &impronta)? }
        ricerca::update(&path, cambi)
    }).await
}

/// Le evidenze chieste all'AI su un documento e non ancora accettate o scartate: vedi `proposte.rs`.
#[tauri::command]
async fn load_ai(app: AppHandle, path: PathBuf) -> Res<Value> {
    let d = data(&app, "")?;
    blocking(move || Ok(proposte::senza_testo(proposte::load(&d, &path)))).await
}

#[tauri::command]
async fn save_ai(app: AppHandle, path: PathBuf, cambi: Map<String, Value>) -> Res<Value> {
    let d = data(&app, "")?;
    blocking(move || proposte::cambia(&d, &path, |_| Ok(cambi)).map(proposte::senza_testo)).await
}

/// Le evidenze di più documenti, anche non aperti.
#[tauri::command]
async fn read_research(paths: Vec<PathBuf>) -> Res<Vec<progetti::Letto>> {
    blocking(move || Ok(progetti::leggi(&paths))).await
}

/// Come `save_research`, per documenti che possono non essere aperti: percorso -> cambi. Si ferma al primo che non riesce.
#[tauri::command]
async fn update_research(modifiche: Vec<(PathBuf, Map<String, Value>)>) -> Res<Vec<Value>> {
    blocking(move || modifiche.into_iter().map(|(p, c)| {
        if !p.is_file() && !store::ricerca(&p).exists() { return Err(format!("Il documento non c'è più: {}", p.display())) }
        ricerca::update(&p, c)
    }).collect()).await
}

/// Progetti della Modalità Ricerca.
const PROGETTI: &str = "progetti";

#[tauri::command]
async fn research_projects(app: AppHandle) -> Res<Vec<Value>> {
    let d = data(&app, PROGETTI)?;
    blocking(move || Ok(progetti::elenco(&d))).await
}
#[tauri::command]
async fn save_research_project(app: AppHandle, id: String, cambi: Map<String, Value>) -> Res<Value> {
    let d = data(&app, PROGETTI)?;
    blocking(move || progetti::aggiorna(&d, &id, cambi)).await
}
#[tauri::command]
async fn delete_research_project(app: AppHandle, id: String) -> Res<()> {
    let d = data(&app, PROGETTI)?;
    blocking(move || progetti::elimina(&d, &id)).await
}
#[tauri::command]
async fn describe_docs(paths: Vec<PathBuf>) -> Res<Vec<progetti::Descritto>> {
    blocking(move || Ok(progetti::descrivi(&paths))).await
}
/// Una codifica congelata o importata, o le decisioni del confronto su un documento.
#[tauri::command]
async fn save_research_set(app: AppHandle, id: String, nome: String, testo: String) -> Res<()> {
    let d = data(&app, PROGETTI)?;
    blocking(move || progetti::salva_codifica(&d, &id, &nome, &testo)).await
}
#[tauri::command]
async fn read_research_sets(app: AppHandle, id: String, prefisso: String) -> Res<Vec<(String, String)>> {
    let d = data(&app, PROGETTI)?;
    blocking(move || progetti::leggi_codifiche(&d, &id, &prefisso)).await
}
#[tauri::command]
async fn delete_research_set(app: AppHandle, id: String, nome: String) -> Res<()> {
    let d = data(&app, PROGETTI)?;
    blocking(move || progetti::togli_codifica(&d, &id, &nome)).await
}
/// Le codifiche di altri ricercatori o di un'AI da confrontare.
#[tauri::command]
async fn pick_research_sets() -> Vec<PathBuf> {
    rfd::AsyncFileDialog::new().add_filter("Postilla, CSV, JSON", &["postilla-codifica", "csv", "json", "txt", "tsv"])
        .pick_files().await.unwrap_or_default().iter().map(|f| f.path().to_path_buf()).collect()
}
/// PDF e Word dentro una cartella e le sue sottocartelle.
#[tauri::command]
async fn folder_docs(cartella: PathBuf) -> Res<Vec<PathBuf>> {
    blocking(move || { let mut l: Vec<_> = library::scan(&[cartella]).into_iter().map(|e| e.path).filter(|p| apribile(p)).collect(); l.sort(); Ok(l) }).await
}
#[tauri::command]
async fn find_docs(mancanti: Vec<progetti::Manca>, cartelle: Vec<PathBuf>, profonda: bool) -> Res<std::collections::HashMap<String, PathBuf>> {
    blocking(move || progetti::cerca(&mancanti, &cartelle, profonda)).await
}
/// Chiede dove salvare e scrive il pacchetto; `None` se si annulla, altrimenti il file e quanti documenti mancavano.
#[tauri::command]
async fn export_research_project(app: AppHandle, id: String, out: PathBuf, documenti: bool, per_altri: bool) -> Res<usize> {
    let (d, fermi) = (data(&app, PROGETTI)?, data(&app, PAGINE)?);
    blocking(move || progetti::esporta(&d, &fermi, &id, &out, documenti, per_altri)).await
}
#[tauri::command]
async fn peek_research_project(app: AppHandle, path: PathBuf) -> Res<Value> {
    let d = data(&app, PROGETTI)?;
    blocking(move || progetti::anteprima(&d, &path)).await
}
#[tauri::command]
async fn import_research_project(app: AppHandle, path: PathBuf, cartella: PathBuf) -> Res<Value> {
    let (d, fermi) = (data(&app, PROGETTI)?, data(&app, PAGINE)?);
    blocking(move || progetti::importa(&d, &fermi, &path, &cartella)).await
}

/// Chiede dove scrivere un'esportazione; `None` se si annulla.
#[tauri::command]
async fn ask_save_text(window: tauri::WebviewWindow, path: Option<PathBuf>, nome: String, titolo: String) -> Option<PathBuf> {
    let e = ext(Path::new(&nome));
    let mut d = rfd::AsyncFileDialog::new().set_parent(&window).set_title(titolo).set_file_name(&nome);
    if let Some(p) = path.as_deref().and_then(Path::parent).filter(|p| p.is_dir()) { d = d.set_directory(p) }
    d.add_filter(e.to_uppercase(), &[&*e]).save_file().await.map(|f| f.path().to_path_buf())
}

#[tauri::command]
async fn write_export(out: PathBuf, dati: String) -> Res<()> {
    blocking(move || {
        if !matches!(&*ext(&out), "csv" | "txt" | "xlsx" | "json" | "postilla-codifica") { return Err("Si esporta solo come .csv, .xlsx, .json o .txt.".into()) }
        appstate::write_atomic(&out, &edit::base64(&dati).ok_or("Dati non validi")?).map_err(|e| format!("Esportazione NON riuscita: se il file è aperto in un altro programma, per esempio Excel, chiudilo e riprova. ({e})"))
    }).await
}

/// Il file così com'è, da modificare.
#[tauri::command]
async fn read_doc(path: PathBuf) -> Res<Response> {
    blocking(move || fs::read(&path).map(Response::new).map_err(|e| e.to_string())).await
}

#[tauri::command]
async fn write_doc(path: PathBuf, impronta: String, dati: String) -> Res<String> {
    blocking(move || edit::write(&path, &impronta, &edit::base64(&dati).ok_or("Dati non validi")?)).await
}

/// Il documento di prova della guida. Se c'è già resta com'è, con le sue note.
#[tauri::command]
async fn esempio(app: AppHandle, nome: String, dati: String) -> Res<PathBuf> {
    let dir = data(&app, "esempio")?;
    blocking(move || {
        let p = dir.join(Path::new(&nome).file_name().ok_or("Nome non valido")?);
        if !p.is_file() {
            fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            appstate::write_atomic(&p, &edit::base64(&dati).ok_or("Dati non validi")?)?;
        }
        Ok(p)
    }).await
}

#[tauri::command]
fn stat(path: PathBuf) -> (u64, u64) {
    (mtime(&path), mtime(&store::sidecar(&path)))
}

fn saved(path: &Path, note: Vec<Note>) -> Notes {
    Notes { note, note_mtime: mtime(&store::sidecar(path)) }
}

#[tauri::command]
async fn load_notes(path: PathBuf) -> Res<Notes> {
    blocking(move || {
        let note_mtime = mtime(&store::sidecar(&path));
        Ok(Notes { note: store::load(&path)?.note, note_mtime })
    }).await
}

#[tauri::command]
async fn add_note(path: PathBuf, nota: Note) -> Res<Notes> {
    blocking(move || Ok(saved(&path, store::update(&path, |v| { store::add(v, nota); Ok(()) })?))).await
}

/// `modifiche`: id della nota -> campi da cambiare.
#[tauri::command]
async fn patch_notes(path: PathBuf, modifiche: Vec<(String, Map<String, Value>)>) -> Res<Notes> {
    blocking(move || Ok(saved(&path, store::update(&path, |v| {
        modifiche.into_iter().try_for_each(|(id, m)| store::patch(&mut v.note, &id, m))
    })?))).await
}

#[tauri::command]
async fn delete_note(path: PathBuf, id: String) -> Res<Notes> {
    blocking(move || Ok(saved(&path, store::update(&path, |v| { v.note.retain(|n| n.id != id); Ok(()) })?))).await
}

/// Chiede nome e cartella della copia commentata o del progetto; `None` se si annulla.
/// Parte da `cartella`, o da quella del documento.
#[tauri::command]
async fn ask_save(window: tauri::WebviewWindow, path: PathBuf, cartella: Option<PathBuf>, progetto: Option<bool>, titolo: String, parola: Option<String>) -> Option<PathBuf> {
    let dir = cartella.or_else(|| path.parent().map(Path::to_path_buf))?;
    let progetto = progetto.unwrap_or(false);
    let s = if progetto { dir.join(project::file(&path).file_name()?) } else { export::suggested(&path, &dir, parola.as_deref().unwrap_or("commented")) };
    let mut d = rfd::AsyncFileDialog::new().set_parent(&window)
        .set_title(titolo)
        .set_directory(&dir).set_file_name(s.file_name()?.to_string_lossy());
    if progetto {
        return d.add_filter("Postilla", &["postilla"]).save_file().await.map(|f| f.path().to_path_buf());
    }
    if ext(&s) == "docx" {
        d = d.add_filter("Word", &["docx"]);
    }
    d.add_filter("PDF", &["pdf"]).save_file().await.map(|f| f.path().to_path_buf())
}

#[tauri::command]
async fn save_as(app: AppHandle, path: PathBuf, impronta: String, out: PathBuf, note: Vec<Note>, autore: String, ora: String) -> Res<Vec<String>> {
    let cache = cache(&app)?;
    blocking(move || {
        let pages = if ext(&path) == "pdf" { path.clone() } else { word::cached_pdf(&cache, &impronta) };
        let autore = match autore.trim() { "" => "Revisione", a => a };
        export::save_as(&path, &pages, &out, &note, export::Firma { autore, ora: &ora })
    }).await
}

/// Salva una versione di documento e note; `false` se non è cambiato nulla.
#[tauri::command]
async fn save_version(path: PathBuf, quando: String, posizione: Value, motivo: Option<String>) -> Res<(u32, bool)> {
    blocking(move || project::save(&path, &quando, posizione, motivo.as_deref().unwrap_or(""))).await
}

/// Copia di documento, note e versioni in un solo file, per continuare altrove.
#[tauri::command]
async fn save_project(path: PathBuf, out: PathBuf, quando: String, posizione: Value) -> Res<()> {
    blocking(move || project::export(&path, &out, &quando, posizione)).await
}

/// Cartelle dei cloud presenti sul PC: se ne legge solo la posizione, non il contenuto.
#[tauri::command]
async fn cloud_folders(app: AppHandle) -> Res<Vec<cloud::Cloud>> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    blocking(move || Ok(cloud::folders(&home))).await
}

#[tauri::command]
async fn versions(path: PathBuf) -> Res<Vec<project::Version>> {
    blocking(move || project::list(&path)).await
}

#[tauri::command]
async fn restore_version(path: PathBuf, n: u32, quando: String, posizione: Value) -> Res<project::Version> {
    blocking(move || project::restore(&path, n, &quando, posizione)).await
}

#[tauri::command]
async fn copy_version(path: PathBuf, n: u32) -> Res<(PathBuf, project::Version)> {
    blocking(move || project::copy(&path, n)).await
}

#[tauri::command]
async fn open_project(path: PathBuf) -> Res<(PathBuf, Option<project::Version>)> {
    blocking(move || project::unpack(&path)).await
}

/// Per la pagina iniziale: il documento c'è ancora? Quante note aperte e in tutto?
#[tauri::command]
async fn summary(paths: Vec<PathBuf>) -> Res<Vec<(bool, usize, usize)>> {
    blocking(move || Ok(paths.iter().map(|p| {
        let n = store::load(p).unwrap_or_default().note;
        (p.is_file() || accesso::manca(p).is_some(), n.iter().filter(|n| n.stato != "risolta").count(), n.len())
    }).collect())).await
}

/// Barra del titolo di Windows chiara o scura come lo stile scelto; senza scelta segue il sistema.
#[tauri::command]
fn title_bar(window: tauri::WebviewWindow, scura: Option<bool>) -> Res<()> {
    window.set_theme(scura.map(|s| if s { tauri::Theme::Dark } else { tauri::Theme::Light })).map_err(|e| e.to_string())
}

/// Rinomina documento e note; restituisce il nuovo percorso, il nome e la data del file delle note.
#[tauri::command]
async fn rename_doc(app: AppHandle, path: PathBuf, nome: String) -> Res<(PathBuf, String, u64)> {
    let progetti = data(&app, PROGETTI)?;
    blocking(move || {
        let new = store::rename(&path, &nome)?;
        progetti::sposta(&progetti, &path, &new);
        let nome = new.file_name().unwrap_or_default().to_string_lossy().into();
        let t = mtime(&store::sidecar(&new));
        Ok((new, nome, t))
    }).await
}

/// Mostra un file nella sua cartella.
#[tauri::command]
fn reveal(path: PathBuf) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("explorer.exe").raw_arg(format!("/select,\"{}\"", path.display())).spawn();
    }
    #[cfg(target_os = "macos")]
    if let Some(p) = path.to_str() {
        use objc2_foundation::{NSArray, NSString, NSURL};
        let url = NSURL::fileURLWithPath(&NSString::from_str(p));
        objc2_app_kit::NSWorkspace::sharedWorkspace().activateFileViewerSelectingURLs(&NSArray::from_retained_slice(&[url]));
    }
}

/// Una sola finestra per tutti i documenti: un secondo avvio consegna il file alla prima ed esce.
fn single_instance(app: &AppHandle) -> Res<()> {
    let p = data(app, "istanza.lock")?;
    fs::create_dir_all(p.parent().unwrap()).map_err(|e| e.to_string())?;
    let f = fs::File::create(&p).map_err(|e| e.to_string())?;
    if matches!(f.try_lock(), Err(fs::TryLockError::WouldBlock)) {
        let r = data(app, "richieste")?.join(format!("{}.json", std::process::id()));
        appstate::write_atomic(&r, serde_json::json!(da_riga()).to_string().as_bytes())?;
        std::process::exit(0);
    }
    std::mem::forget(f); // il blocco dura quanto il programma
    Ok(())
}

/// Documenti aperti da altri avvii nel frattempo; porta la finestra in primo piano.
#[tauri::command]
fn requests(app: AppHandle, window: tauri::WebviewWindow, chiesti: tauri::State<Chiesti>) -> Vec<PathBuf> {
    let mut out = std::mem::take(&mut *chiesti.0.lock().unwrap());
    if !out.is_empty() {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    let Ok(d) = data(&app, "richieste").and_then(|d| fs::read_dir(d).map_err(|e| e.to_string())) else { return out };
    for p in d.flatten().map(|e| e.path()).filter(|p| ext(p) == "json") {
        let r: Option<PathBuf> = serde_json::from_value(appstate::load(&p)).ok().flatten();
        let _ = fs::remove_file(&p);
        let _ = window.unminimize();
        let _ = window.set_focus();
        out.extend(r);
    }
    out
}

#[tauri::command]
fn load_state(app: AppHandle) -> Res<Value> {
    Ok(appstate::load(&data(&app, "stato.json")?))
}

#[tauri::command]
async fn save_state(app: AppHandle, stato: Value) -> Res<()> {
    let p = data(&app, "stato.json")?;
    blocking(move || appstate::save(&p, &stato)).await
}

/// Luce ambientale in lux, oppure `None` se il PC non ha un sensore.
#[tauri::command]
async fn lux() -> Option<f32> {
    #[cfg(windows)]
    {
        use windows::Devices::Sensors::LightSensor;
        LightSensor::GetDefault().ok()?.GetCurrentReading().ok()?.IlluminanceInLux().ok()
    }
    #[cfg(not(windows))]
    None
}

/// Elimina le copie in PDF dei documenti Word, tranne quella del documento aperto. Restituisce i byte liberati.
#[tauri::command]
async fn svuota_copie(app: AppHandle, tieni: Option<String>) -> Res<u64> {
    let cache = cache(&app)?;
    blocking(move || Ok(word::svuota(&cache, tieni.as_deref()))).await
}

/// Cartelle proposte per l'elenco dei documenti: si leggono solo dopo il consenso.
#[tauri::command]
fn default_folders(app: AppHandle) -> Vec<PathBuf> {
    if accesso::protetta() { return vec![] } // si leggono solo le cartelle scelte nella finestra del Mac
    let p = app.path();
    [p.desktop_dir(), p.document_dir(), p.download_dir()].into_iter().flatten().filter(|d| d.is_dir()).collect()
}

#[tauri::command]
async fn pick_folder(app: AppHandle) -> Option<PathBuf> {
    let p = rfd::AsyncFileDialog::new().pick_folder().await.map(|f| f.path().to_path_buf())?;
    if let Ok(d) = data(&app, "") { accesso::ricorda(&d, &p) }
    Some(p)
}

#[tauri::command]
async fn scan_library(cartelle: Vec<PathBuf>) -> Res<Vec<library::Entry>> {
    blocking(move || Ok(library::scan(&cartelle).into_iter().filter(|e| apribile(&e.path)).collect())).await
}

#[tauri::command]
fn detect_lang(testo: String) -> Option<&'static str> {
    translate::detect(&testo)
}

#[tauri::command]
async fn mt_catalog(app: AppHandle) -> Res<Vec<translate::Pair>> {
    let d = data(&app, "traduzione")?;
    blocking(move || translate::catalog(&d)).await
}

#[tauri::command]
async fn mt_install(app: AppHandle, da: String, a: String) -> Res<()> {
    let d = data(&app, "traduzione")?;
    blocking(move || translate::install(&d, &da, &a)).await
}

#[tauri::command]
async fn mt_read(app: AppHandle, da: String, a: String) -> Res<Response> {
    let d = data(&app, "traduzione")?;
    blocking(move || translate::read(&d, &da, &a).map(Response::new)).await
}

/// Apre nel browser una pagina di Postilla: gli indirizzi sono fissi, non arrivano mai dall'interfaccia.
#[tauri::command]
fn apri_pagina(quale: String) -> Res<()> {
    let url = match &*quale {
        "suggerisci" => "https://github.com/Animenio/Postilla/issues/new/choose",
        "privacy" => "https://github.com/Animenio/Postilla/blob/main/PRIVACY.md",
        "privacy-en" => "https://github.com/Animenio/Postilla/blob/main/PRIVACY.en.md",
        // La licenza di questa versione, anche se quella delle versioni dopo sarà diversa.
        "licenza" => concat!("https://github.com/Animenio/Postilla/blob/v", env!("CARGO_PKG_VERSION"), "/LICENZA.md"),
        "licenza-en" => concat!("https://github.com/Animenio/Postilla/blob/v", env!("CARGO_PKG_VERSION"), "/LICENSE.md"),
        // «latest» è l'ultima per Windows: quella per Mac può essere un'altra.
        "versioni" if cfg!(target_os = "macos") => "https://github.com/Animenio/Postilla/releases",
        "versioni" => "https://github.com/Animenio/Postilla/releases/latest",
        "codice" => "https://github.com/Animenio/Postilla",
        _ => return Err("Pagina non prevista".into()),
    };
    apri_indirizzo(url)
}

fn apri_indirizzo(url: &str) -> Res<()> {
    #[cfg(target_os = "macos")]
    {
        use objc2_foundation::{NSString, NSURL};
        let fatto = NSURL::URLWithString(&NSString::from_str(url)).is_some_and(|u| objc2_app_kit::NSWorkspace::sharedWorkspace().openURL(&u));
        if fatto { Ok(()) } else { Err("Non riesco ad aprire il browser: l'indirizzo non si apre".into()) }
    }
    #[cfg(not(target_os = "macos"))]
    std::process::Command::new("rundll32.exe").arg("url.dll,FileProtocolHandler").arg(url).spawn()
        .map(|_| ()).map_err(|e| format!("Non riesco ad aprire il browser: {e}"))
}

/// Dove inviare una segnalazione per email; vuoto se non è previsto.
#[tauri::command]
fn posta() -> &'static str {
    segnala::posta()
}

/// Apre il programma di posta o il browser con la segnalazione già scritta. `true` se il testo ci stava tutto.
#[tauri::command]
fn invia_segnalazione(dove: String, titolo: String, testo: String, breve: String) -> Res<bool> {
    let (url, intero) = segnala::indirizzo(segnala::posta(), &dove, &titolo, &testo, &breve)?;
    apri_indirizzo(&url)?;
    Ok(intero)
}

/// La segnalazione in corso, che l'AI collegata legge e completa (`ai.rs`). `chiusa`: è stata inviata, si elimina.
#[tauri::command]
fn segnalazione(app: AppHandle, nuova: Option<Value>, chiusa: Option<bool>) -> Res<Value> {
    let p = data(&app, ai::SEGNALAZIONE)?;
    if chiusa == Some(true) {
        let _ = fs::remove_file(&p);
    }
    if let Some(v) = nuova {
        appstate::save(&p, &v)?;
    }
    Ok(appstate::load(&p))
}

const FINESTRA: &str = "finestra.json";

/// Mette la finestra dov'era l'ultima volta, o al centro, sempre tutta visibile sopra la barra di Windows.
/// `posto`: x, y, larghezza e altezza esterne, in pixel dello schermo.
fn disponi(w: &tauri::WebviewWindow, posto: Option<[i32; 4]>) -> tauri::Result<()> {
    let area = |m: &tauri::Monitor| { let a = m.work_area(); [a.position.x, a.position.y, a.size.width as i32, a.size.height as i32] };
    let schermi = w.available_monitors()?;
    let vecchio = posto.and_then(|p| {
        let (x, y) = (p[0] + p[2] / 2, p[1] + p[3] / 2);
        schermi.iter().find(|m| { let a = area(m); x >= a[0] && x < a[0] + a[2] && y >= a[1] && y < a[1] + a[3] }).map(|m| (p, m.clone()))
    });
    let (fuori, dentro) = (w.outer_size()?, w.inner_size()?);
    let bordi = [fuori.width as i32 - dentro.width as i32, fuori.height as i32 - dentro.height as i32];
    let (p, a) = match vecchio {
        Some((p, m)) => (p, area(&m)),
        None => {
            let Some(m) = w.primary_monitor()?.or_else(|| schermi.first().cloned()) else { return Ok(()) };
            let (a, s) = (area(&m), m.scale_factor());
            let (l, h) = (((1280.0 * s) as i32 + bordi[0]).min(a[2]), ((900.0 * s) as i32 + bordi[1]).min(a[3]));
            ([a[0] + (a[2] - l) / 2, a[1] + (a[3] - h) / 2, l, h], a)
        }
    };
    let (l, h) = (p[2].min(a[2]), p[3].min(a[3]));
    w.set_position(tauri::PhysicalPosition::new(p[0].clamp(a[0], a[0] + a[2] - l), p[1].clamp(a[1], a[1] + a[3] - h)))?;
    w.set_size(tauri::PhysicalSize::new(l - bordi[0], h - bordi[1]))
}

fn ricorda_finestra(w: &tauri::Window) -> Res<()> {
    let p = data(w.app_handle(), FINESTRA)?;
    let mut v = appstate::load(&p);
    if !v.is_object() {
        v = serde_json::json!({});
    }
    v["massima"] = w.is_maximized().unwrap_or(false).into();
    if v["massima"] == false && !w.is_minimized().unwrap_or(false) {
        let (o, s) = (w.outer_position().map_err(|e| e.to_string())?, w.outer_size().map_err(|e| e.to_string())?);
        v["posto"] = serde_json::json!([o.x, o.y, s.width, s.height]);
    }
    appstate::save(&p, &v)
}

/// Voci del menu del Mac, nell'ordine di ui/menu.js. In inglese finché l'interfaccia non dà quelle della sua lingua.
const VOCI: [&str; 24] = ["About Postilla", "Settings…", "Services", "Hide Postilla", "Hide Others", "Show All", "Quit Postilla",
    "File", "Open…", "Save", "Save As…", "Print…", "Close Tab", "Edit", "Undo", "Redo", "Cut", "Copy", "Paste", "Select All",
    "Window", "Minimize", "Zoom", "Enter Full Screen"];

/// Il menu in cima allo schermo del Mac. I tasti arrivano prima alla pagina: qui passano solo quelli che non usa.
/// «Esci» chiude la finestra come il pulsante rosso, così ciò che si sta scrivendo si salva.
fn menu_mac(app: &AppHandle, v: &[String]) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{AboutMetadata, MenuBuilder, MenuItem, SubmenuBuilder, WINDOW_SUBMENU_ID};
    let voce = |id: &str, n: usize, tasto: &str| MenuItem::with_id(app, id, &v[n], true, Some(tasto));
    let chi = AboutMetadata { name: Some("Postilla".into()), version: Some(app.package_info().version.to_string()), copyright: Some("© 2026 Animenio".into()), ..Default::default() };
    let postilla = SubmenuBuilder::new(app, "Postilla").about_with_text(&v[0], Some(chi)).separator()
        .item(&voce("impostazioni", 1, "Cmd+,")?).separator().services_with_text(&v[2]).separator()
        .hide_with_text(&v[3]).hide_others_with_text(&v[4]).show_all_with_text(&v[5]).separator()
        .item(&voce("esci", 6, "Cmd+Q")?).build()?;
    let file = SubmenuBuilder::new(app, &v[7]).item(&voce("apri", 8, "Cmd+O")?).separator()
        .item(&voce("salva", 9, "Cmd+S")?).item(&voce("salvacome", 10, "Cmd+Shift+S")?).item(&voce("stampa", 11, "Cmd+P")?).separator()
        .item(&voce("chiudi", 12, "Cmd+W")?).build()?;
    let testo = SubmenuBuilder::new(app, &v[13]).undo_with_text(&v[14]).redo_with_text(&v[15]).separator()
        .cut_with_text(&v[16]).copy_with_text(&v[17]).paste_with_text(&v[18]).select_all_with_text(&v[19]).build()?;
    let finestra = SubmenuBuilder::with_id(app, WINDOW_SUBMENU_ID, &v[20]).minimize_with_text(&v[21]).maximize_with_text(&v[22])
        .fullscreen_with_text(&v[23]).build()?;
    MenuBuilder::new(app).items(&[&postilla, &file, &testo, &finestra]).build()
}

/// Il menu nella lingua dell'interfaccia. Su Windows non c'è.
#[tauri::command]
fn menu(app: AppHandle, voci: Vec<String>) -> Res<()> {
    if cfg!(target_os = "macos") && voci.len() == VOCI.len() {
        menu_mac(&app, &voci).and_then(|m| app.set_menu(m)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn main() {
    // L'AI dell'utente avvia Postilla così: risponde a lei, senza aprire finestre
    if std::env::args_os().nth(1).is_some_and(|a| a == "ai") { return ai::servi() }
    tauri::Builder::default()
        .enable_macos_default_menu(false)
        .manage(Chiesti::default())
        .on_menu_event(|app, e| match e.id().as_ref() {
            "esci" => { let _ = app.get_webview_window("main").map(|w| w.close()); }
            id => { let _ = app.emit("menu", id); }
        })
        .setup(|app| {
            single_instance(app.handle()).unwrap_or_default();
            if let Ok(d) = data(app.handle(), "") { accesso::riprendi(&d) }
            if cfg!(target_os = "macos") {
                app.set_menu(menu_mac(app.handle(), &VOCI.map(String::from))?)?;
            }
            let w = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("Postilla")
                .inner_size(1280.0, 900.0)
                .min_inner_size(720.0, 480.0)
                .visible(false);
            // La barra è la fascia delle schede: vedi ui/finestra.js. Sul Mac i tre pulsanti restano quelli del sistema.
            #[cfg(not(target_os = "macos"))]
            let w = w.decorations(false);
            #[cfg(target_os = "macos")]
            let w = w.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true)
                .traffic_light_position(tauri::LogicalPosition::new(16.0, 21.0));
            let w = w.build()?;
            let come = data(app.handle(), FINESTRA).map(|p| appstate::load(&p)).unwrap_or_default();
            let _ = disponi(&w, serde_json::from_value(come["posto"].clone()).ok());
            if come["massima"] == true {
                let _ = w.maximize();
            }
            w.show()?;
            Ok(())
        })
        .on_window_event(|w, e| if let tauri::WindowEvent::CloseRequested { .. } = e { let _ = ricorda_finestra(w); })
        .invoke_handler(tauri::generate_handler![
            startup_file, collegamento, ai_collegata, ai_elenco, ai_cambia, pick_files, requests, open_doc, read_pdf, read_doc, write_doc, stat, load_notes,
            add_note, patch_notes, delete_note, ask_save, save_as, rename_doc, reveal, title_bar,
            save_version, save_project, cloud_folders, versions, restore_version, copy_version, open_project, summary,
            load_state, save_state, lux, default_folders, pick_folder, scan_library,
            load_research, save_research, read_research, update_research, ask_save_text, write_export,
            research_projects, save_research_project, delete_research_project, describe_docs, folder_docs, find_docs,
            save_research_set, read_research_sets, delete_research_set, pick_research_sets,
            export_research_project, peek_research_project, import_research_project,
            esempio, detect_lang, mt_catalog, mt_install, mt_read, apri_pagina, svuota_copie,
            load_ai, save_ai, posta, segnalazione, invia_segnalazione, menu, protetta, manca_accesso, chiedi_accesso
        ])
        .build(tauri::generate_context!())
        .expect("avvio di Postilla non riuscito")
        .run(|_app, _evento| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _evento {
                _app.state::<Chiesti>().0.lock().unwrap().extend(urls.iter().filter_map(|u| u.to_file_path().ok()));
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn il_comando_dello_store_vale_solo_per_postilla() {
        let l = Path::new("L");
        let c = comando("Boringan.Postilla_4q336bfn93wq0", l).unwrap();
        assert_eq!(c, l.join(r"Microsoft\WindowsApps").join("Boringan.Postilla_4q336bfn93wq0").join("postilla.exe"));
        assert!(comando("Postilla.Prova_8wekyb3d8bbwe", l).is_some());
        assert_eq!(comando("Claude_pzs8sxrjxfjjc", l), None); // avviata da un'altra app
    }
}
