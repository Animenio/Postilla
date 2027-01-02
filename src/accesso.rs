//! Permesso alle cartelle nella versione del Mac App Store. Lì macOS tiene Postilla in un'area protetta: vede solo i file e le
//! cartelle che l'utente sceglie, e dimentica la scelta alla chiusura. Le note però stanno accanto ai documenti: serve la cartella.
//! Qui si chiede una volta e si conserva il permesso che dà il sistema (un «segnalibro»). Altrove non c'è nulla da chiedere.

use crate::appstate;
use serde_json::{Map, Value};
use std::{collections::HashSet, fs, io::ErrorKind, path::{Path, PathBuf}, sync::Mutex};

/// Nella cartella dei dati: percorso della cartella -> segnalibro, in esadecimale.
const ACCESSI: &str = "accessi.json";

/// Questa copia gira nell'area protetta: lo dice il sistema, così lo stesso programma vale anche fuori dall'App Store.
pub fn protetta() -> bool {
    cfg!(target_os = "macos") && std::env::var_os("APP_SANDBOX_CONTAINER_ID").is_some()
}

/// La cartella di `file`, se il sistema non la lascia leggere. Una cartella che non c'è più non è un permesso che manca.
fn negata(file: &Path) -> Option<PathBuf> {
    let d = file.parent()?;
    matches!(fs::read_dir(d), Err(e) if e.kind() == ErrorKind::PermissionDenied).then(|| d.to_path_buf())
}

/// La cartella da chiedere per lavorare su `file`; `None` se si può già.
pub fn manca(file: &Path) -> Option<PathBuf> {
    if protetta() { negata(file) } else { None }
}

/// Aggiunge una cartella. Chi dà il permesso a una cartella lo dà anche a quelle dentro: le loro voci non servono più.
fn aggiungi(v: &mut Map<String, Value>, cartella: &Path, segno: &[u8]) {
    v.retain(|k, _| !Path::new(k).starts_with(cartella));
    v.insert(cartella.to_string_lossy().into(), segno.iter().map(|b| format!("{b:02x}")).collect::<String>().into());
}

fn byte(s: &str) -> Option<Vec<u8>> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok()).collect()
}

fn leggi(dati: &Path) -> Map<String, Value> {
    match appstate::load(&dati.join(ACCESSI)) { Value::Object(v) => v, _ => Map::new() }
}

/// Conserva il permesso appena dato a una cartella. Se non riesce vale fino alla chiusura, e la prossima volta si richiede.
pub fn ricorda(dati: &Path, cartella: &Path) {
    if !protetta() { return }
    let mut v = leggi(dati);
    if let Some(s) = sistema::segna(cartella) {
        aggiungi(&mut v, cartella, &s);
        let _ = appstate::save(&dati.join(ACCESSI), &v.into());
    }
}

/// Riprende i permessi conservati. Si può richiamare: l'AI lo fa a ogni richiesta, perché Postilla può averne avuti altri.
pub fn riprendi(dati: &Path) {
    static RIPRESI: Mutex<Option<HashSet<String>>> = Mutex::new(None);
    if !protetta() { return }
    let mut ripresi = RIPRESI.lock().unwrap_or_else(|e| e.into_inner());
    let ripresi = ripresi.get_or_insert_default();
    for s in leggi(dati).values().filter_map(Value::as_str) {
        if ripresi.insert(s.into()) { if let Some(b) = byte(s) { sistema::riprendi(&b) } }
    }
}

#[cfg(target_os = "macos")]
mod sistema {
    use objc2::{rc::Retained, runtime::Bool};
    use objc2_foundation::{NSData, NSString, NSURLBookmarkCreationOptions, NSURLBookmarkResolutionOptions, NSURL};
    use std::path::Path;

    pub fn segna(cartella: &Path) -> Option<Vec<u8>> {
        let url = NSURL::fileURLWithPath_isDirectory(&NSString::from_str(cartella.to_str()?), true);
        url.bookmarkDataWithOptions_includingResourceValuesForKeys_relativeToURL_error(NSURLBookmarkCreationOptions::WithSecurityScope, None, None)
            .ok().map(|d| d.to_vec())
    }

    /// Il permesso dura quanto il programma, quindi non si restituisce mai.
    pub fn riprendi(segno: &[u8]) {
        let mut vecchio = Bool::NO;
        let url: Option<Retained<NSURL>> = unsafe {
            NSURL::URLByResolvingBookmarkData_options_relativeToURL_bookmarkDataIsStale_error(
                &NSData::with_bytes(segno), NSURLBookmarkResolutionOptions::WithSecurityScope, None, &mut vecchio)
        }.ok();
        if let Some(u) = url { unsafe { u.startAccessingSecurityScopedResource() }; }
    }
}
#[cfg(not(target_os = "macos"))]
mod sistema {
    pub fn segna(_: &std::path::Path) -> Option<Vec<u8>> { None }
    pub fn riprendi(_: &[u8]) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn una_cartella_vale_anche_per_quelle_dentro() {
        let mut v = Map::new();
        for (c, s) in [("/U/io/Tesi/uno", 1), ("/U/io/Tesi bis", 2), ("/U/io/Tesi", 255)] { aggiungi(&mut v, Path::new(c), &[s, 10]) }
        assert_eq!(v.keys().collect::<Vec<_>>(), ["/U/io/Tesi", "/U/io/Tesi bis"]);
        assert_eq!(byte(v["/U/io/Tesi"].as_str().unwrap()), Some(vec![255, 10]));
        assert_eq!((byte("0"), byte("zz")), (None, None), "un file rovinato non ferma l'avvio");
    }

    #[test]
    fn si_chiede_solo_un_permesso_che_manca() {
        let d = std::env::temp_dir();
        assert_eq!(negata(&d.join("a.pdf")), None);
        assert_eq!(negata(&d.join("cartella che non c'è/a.pdf")), None);
        assert!(!protetta() && manca(&d.join("a.pdf")).is_none());
        ricorda(&d, &d);
        assert!(!d.join(ACCESSI).exists(), "fuori dall'App Store non si scrive nulla");
    }
}
