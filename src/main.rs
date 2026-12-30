#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod appstate;
mod cloud;
mod comments;
mod edit;
mod export;
mod library;
mod project;
mod store;
mod text;
mod translate;
mod word;

use serde::Serialize;
use serde_json::{Map, Value};
use std::{fs, path::{Path, PathBuf}, time::UNIX_EPOCH};
use store::Note;
use tauri::{ipc::Response, AppHandle, Manager};

const WORD: [&str; 4] = ["docx", "doc", "rtf", "odt"];
type Res<T> = Result<T, String>;

fn ext(p: &Path) -> String {
    p.extension().unwrap_or_default().to_string_lossy().to_lowercase()
}

fn supported(p: &Path) -> bool {
    let e = ext(p);
    e == "pdf" || WORD.contains(&&*e)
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

#[derive(Serialize)]
struct Notes { note: Vec<Note>, note_mtime: u64 }

/// Documento passato da riga di comando ("Apri con" o trascinato sull'eseguibile).
#[tauri::command]
fn startup_file() -> Option<PathBuf> {
    std::env::args_os().nth(1).map(PathBuf::from).filter(|p| p.is_file())
        .and_then(|p| std::path::absolute(p).ok())
}

#[tauri::command]
async fn pick_files() -> Vec<PathBuf> {
    rfd::AsyncFileDialog::new()
        .add_filter("PDF, Word e progetti Postilla", &["pdf", "docx", "doc", "rtf", "odt", "postilla"])
        .pick_files().await.unwrap_or_default().iter().map(|f| f.path().to_path_buf()).collect()
}

#[tauri::command]
async fn open_doc(app: AppHandle, path: PathBuf) -> Res<Doc> {
    let cache = cache(&app)?;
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

/// Byte del PDF da mostrare: il file stesso o, per Word, la versione convertita.
#[tauri::command]
async fn read_pdf(app: AppHandle, path: PathBuf, impronta: String) -> Res<Response> {
    let cache = cache(&app)?;
    blocking(move || {
        let p = if ext(&path) == "pdf" { path } else { word::cached_pdf(&cache, &impronta) };
        fs::read(&p).map(Response::new).map_err(|e| e.to_string())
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
async fn ask_save(window: tauri::WebviewWindow, path: PathBuf, cartella: Option<PathBuf>, progetto: Option<bool>) -> Option<PathBuf> {
    let dir = cartella.or_else(|| path.parent().map(Path::to_path_buf))?;
    let progetto = progetto.unwrap_or(false);
    let s = if progetto { dir.join(project::file(&path).file_name()?) } else { export::suggested(&path, &dir) };
    let mut d = rfd::AsyncFileDialog::new().set_parent(&window)
        .set_title(if progetto { "Salva il progetto" } else { "Salva con i commenti" })
        .set_directory(&dir).set_file_name(s.file_name()?.to_string_lossy());
    if progetto {
        return d.add_filter("Progetto Postilla", &["postilla"]).save_file().await.map(|f| f.path().to_path_buf());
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
        (p.is_file(), n.iter().filter(|n| n.stato != "risolta").count(), n.len())
    }).collect())).await
}

/// Barra del titolo di Windows chiara o scura come lo stile scelto; senza scelta segue il sistema.
#[tauri::command]
fn title_bar(window: tauri::WebviewWindow, scura: Option<bool>) -> Res<()> {
    window.set_theme(scura.map(|s| if s { tauri::Theme::Dark } else { tauri::Theme::Light })).map_err(|e| e.to_string())
}

/// Rinomina documento e note; restituisce il nuovo percorso, il nome e la data del file delle note.
#[tauri::command]
async fn rename_doc(path: PathBuf, nome: String) -> Res<(PathBuf, String, u64)> {
    blocking(move || {
        let new = store::rename(&path, &nome)?;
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
}

/// Una sola finestra per tutti i documenti: un secondo avvio consegna il file alla prima ed esce.
fn single_instance(app: &AppHandle) -> Res<()> {
    let p = data(app, "istanza.lock")?;
    fs::create_dir_all(p.parent().unwrap()).map_err(|e| e.to_string())?;
    let f = fs::File::create(&p).map_err(|e| e.to_string())?;
    if matches!(f.try_lock(), Err(fs::TryLockError::WouldBlock)) {
        let r = data(app, "richieste")?.join(format!("{}.json", std::process::id()));
        appstate::write_atomic(&r, serde_json::json!(startup_file()).to_string().as_bytes())?;
        std::process::exit(0);
    }
    std::mem::forget(f); // il blocco dura quanto il programma
    Ok(())
}

/// Documenti aperti da altri avvii nel frattempo; porta la finestra in primo piano.
#[tauri::command]
fn requests(app: AppHandle, window: tauri::WebviewWindow) -> Vec<PathBuf> {
    let Ok(d) = data(&app, "richieste").and_then(|d| fs::read_dir(d).map_err(|e| e.to_string())) else { return vec![] };
    let mut out = vec![];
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

/// Cartelle proposte per l'elenco dei documenti: si leggono solo dopo il consenso.
#[tauri::command]
fn default_folders(app: AppHandle) -> Vec<PathBuf> {
    let p = app.path();
    [p.desktop_dir(), p.document_dir(), p.download_dir()].into_iter().flatten().filter(|d| d.is_dir()).collect()
}

#[tauri::command]
async fn pick_folder() -> Option<PathBuf> {
    rfd::AsyncFileDialog::new().pick_folder().await.map(|f| f.path().to_path_buf())
}

#[tauri::command]
async fn scan_library(cartelle: Vec<PathBuf>) -> Res<Vec<library::Entry>> {
    blocking(move || Ok(library::scan(&cartelle))).await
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

/// Apre nel browser la pagina dei suggerimenti: l'indirizzo è fisso, non arriva mai dall'interfaccia.
#[tauri::command]
fn suggerisci() -> Res<()> {
    std::process::Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", "https://github.com/Animenio/Postilla/issues/new/choose"])
        .spawn().map(|_| ()).map_err(|e| format!("Non riesco ad aprire il browser: {e}"))
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            single_instance(app.handle()).unwrap_or_default();
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("Postilla")
                .inner_size(1280.0, 900.0)
                .min_inner_size(720.0, 480.0)
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            startup_file, pick_files, requests, open_doc, read_pdf, read_doc, write_doc, stat, load_notes,
            add_note, patch_notes, delete_note, ask_save, save_as, rename_doc, reveal, title_bar,
            save_version, save_project, cloud_folders, versions, restore_version, copy_version, open_project, summary,
            load_state, save_state, lux, default_folders, pick_folder, scan_library,
            detect_lang, mt_catalog, mt_install, mt_read, suggerisci
        ])
        .run(tauri::generate_context!())
        .expect("avvio di Postilla non riuscito");
}
