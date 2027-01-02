//! Note di revisione: un solo file JSON accanto al documento, mai dentro l'originale.
//! Ogni modifica rilegge il file dal disco e tocca una sola nota, così le risposte
//! scritte nel frattempo da un'AI non vengono sovrascritte.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
};

pub const ISTRUZIONI: &str = "Note di revisione dell'utente su un documento. \
Ogni nota indica un punto (testo, con il contesto prima/dopo, pagina e sezione) e cosa non va (commento). \
tipo: 'correggi' = correggi il testo; 'dubbio' = il passaggio non è chiaro, riscrivilo o spiega il problema; \
'domanda' = rispondi soltanto, senza modificare il testo. \
Il testo viene da un PDF: spazi, a capo e trattini di fine riga possono differire dal file sorgente. \
Dopo aver gestito una nota aggiorna in questo file solo 'stato' (da 'aperta' a 'risolta') \
e 'risposta' (cosa hai fatto, in una frase). Se non sei sicuro lascia 'aperta' e scrivi il dubbio in 'risposta'. \
Se il commento non ha senso o non chiede nulla non toccare il testo: scrivi in 'risposta' che la nota si può eliminare. \
Se c'è 'autore' il commento è di quel revisore, letto dal file Word, e 'integrazione' è l'indicazione dell'utente su come gestirlo: vale più del commento.";

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Area {
    pub pagina: u32,
    /// Rettangoli [x1, y1, x2, y2] in punti PDF, origine in basso a sinistra.
    pub rett: Vec<[f64; 4]>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Note {
    pub id: String,
    pub tipo: String,
    pub stato: String,
    pub pagina: u32,
    pub sezione: String,
    pub testo: String,
    pub commento: String,
    pub risposta: String,
    pub prima: String,
    pub dopo: String,
    pub creata: String,
    /// Impronta della versione del documento a cui si riferiscono le aree.
    pub impronta: String,
    pub aree: Vec<Area>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct NoteFile {
    pub istruzioni: String,
    pub documento: String,
    /// Numero dell'ultima nota creata: gli id eliminati non si riusano, così una risposta
    /// dell'AI non può finire su una nota diversa.
    pub ultimo: u32,
    pub note: Vec<Note>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

static LOCK: Mutex<()> = Mutex::new(());

/// Una scrittura alla volta, anche tra Postilla e il collegamento con l'AI, che è un altro programma.
/// Se il file che fa da blocco non si apre si va avanti: la nota conta di più.
pub fn turno() -> (MutexGuard<'static, ()>, Option<fs::File>) {
    let g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let f = fs::File::create(std::env::temp_dir().join("postilla-note.lock")).ok().filter(|f| f.lock().is_ok());
    (g, f)
}

pub fn sidecar(doc: &Path) -> PathBuf {
    let mut s = doc.as_os_str().to_owned();
    s.push(".note.json");
    s.into()
}

/// Il progetto con le versioni salvate, accanto al documento.
pub fn versioni(doc: &Path) -> PathBuf {
    let mut s = doc.as_os_str().to_owned();
    s.push(".postilla");
    s.into()
}

/// Le evidenze della Modalità Ricerca, separate dalle note.
pub fn ricerca(doc: &Path) -> PathBuf {
    let mut s = doc.as_os_str().to_owned();
    s.push(".ricerca.json");
    s.into()
}

pub fn load(doc: &Path) -> Result<NoteFile, String> {
    let p = sidecar(doc);
    let raw = match fs::read_to_string(&p) {
        Ok(s) => s,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(NoteFile::default()),
        Err(e) => return Err(format!("Non riesco a leggere {}: {e}", p.display())),
    };
    serde_json::from_str(raw.trim_start_matches('\u{feff}'))
        .map_err(|e| format!("Il file delle note non è JSON valido ({}): {e}", p.display()))
}

/// Legge, modifica e riscrive il file in modo atomico. Se il file è illeggibile non lo tocca.
pub fn update(
    doc: &Path,
    f: impl FnOnce(&mut NoteFile) -> Result<(), String>,
) -> Result<Vec<Note>, String> {
    let _g = turno();
    let mut file = load(doc)?;
    f(&mut file)?;
    file.istruzioni = ISTRUZIONI.into();
    file.documento = doc.file_name().unwrap_or_default().to_string_lossy().into();
    let p = sidecar(doc);
    let mut tmp = p.as_os_str().to_owned();
    tmp.push(".tmp");
    let json = serde_json::to_string_pretty(&file).map_err(|e| e.to_string())?;
    fs::write(&tmp, json)
        .and_then(|_| fs::rename(&tmp, &p))
        .map_err(|e| format!("Nota NON salvata, non riesco a scrivere {}: {e}", p.display()))?;
    Ok(file.note)
}

/// Aggiunge una nota. Se `id` è vuoto lo assegna; se è valorizzato (annulla) lo conserva.
pub fn add(file: &mut NoteFile, mut n: Note) {
    let num = |n: &Note| n.id.strip_prefix('n').and_then(|i| i.parse::<u32>().ok()).unwrap_or(0);
    file.ultimo = file.note.iter().map(num).max().unwrap_or(0).max(file.ultimo);
    if n.id.is_empty() || file.note.iter().any(|o| o.id == n.id) {
        file.ultimo += 1;
        n.id = format!("n{}", file.ultimo);
    }
    file.note.push(n);
}

/// Aggiorna solo i campi presenti in `patch`.
pub fn patch(notes: &mut [Note], id: &str, patch: Map<String, Value>) -> Result<(), String> {
    let n = notes
        .iter_mut()
        .find(|n| n.id == id)
        .ok_or_else(|| format!("La nota {id} non esiste più"))?;
    let mut v = serde_json::to_value(&*n).map_err(|e| e.to_string())?;
    let obj = v.as_object_mut().unwrap();
    obj.extend(patch.into_iter().filter(|(k, _)| k != "id"));
    *n = serde_json::from_value(v).map_err(|e| e.to_string())?;
    Ok(())
}

/// Rinomina il documento (estensione esclusa) insieme a note, evidenze e versioni, senza mai sovrascrivere nulla.
pub fn rename(doc: &Path, nome: &str) -> Result<PathBuf, String> {
    let nome = nome.trim();
    let base = nome.split('.').next().unwrap_or("").trim_end().to_uppercase();
    let riservato = matches!(&*base, "CON" | "PRN" | "AUX" | "NUL")
        || (base.len() == 4 && (base.starts_with("COM") || base.starts_with("LPT")) && base.ends_with(|c: char| c.is_ascii_digit()));
    if nome.is_empty() || nome.ends_with('.') || riservato || nome.contains(|c: char| c.is_control() || r#"<>:"/\|?*"#.contains(c)) {
        return Err(r#"Nome non valido: non può contenere < > : " / \ | ? * né finire con un punto."#.into());
    }
    let mut file = std::ffi::OsString::from(nome);
    if let Some(e) = doc.extension() {
        file.push(".");
        file.push(e);
    }
    let new = doc.with_file_name(file);
    let to = sidecar(&new);
    // Il documento per primo: è quello che può essere aperto altrove.
    let pairs = [(doc.to_path_buf(), new.clone()), (sidecar(doc), to.clone()), (versioni(doc), versioni(&new)), (ricerca(doc), ricerca(&new))];
    {
        let _g = turno();
        let same = |a: &Path, b: &Path| matches!((a.canonicalize(), b.canonicalize()), (Ok(a), Ok(b)) if a == b);
        for (a, b) in &pairs {
            if b.exists() && !same(a, b) {
                return Err(format!("Esiste già {} in questa cartella: scegli un altro nome.", b.file_name().unwrap_or_default().to_string_lossy()));
            }
        }
        let err = |e: std::io::Error| match e.raw_os_error() {
            Some(32 | 33) => "Il file è aperto in un altro programma, per esempio Word: chiudilo lì e riprova.".to_string(),
            _ => format!("Non riesco a rinominare il file: {e}"),
        };
        for (i, (a, b)) in pairs.iter().enumerate() {
            if i > 0 && !a.exists() { continue }
            if let Err(e) = fs::rename(a, b) {
                for (a, b) in pairs[..i].iter().rev() { let _ = fs::rename(b, a); } // o tutti o nessuno
                return Err(err(e));
            }
        }
    }
    if to.exists() {
        let _ = update(&new, |_| Ok(())); // aggiorna il nome del documento scritto nelle note
    }
    Ok(new)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rename_moves_notes_and_never_overwrites() {
        let doc = tmp("rinomina");
        fs::write(&doc, "a").unwrap();
        update(&doc, |v| { add(v, Note { commento: "c".into(), ..Default::default() }); Ok(()) }).unwrap();
        fs::write(doc.with_file_name("altro.pdf"), "b").unwrap();
        fs::write(sidecar(&doc.with_file_name("orfano.pdf")), "{}").unwrap();
        for n in ["altro", "ALTRO", "orfano", "", " ", "a/b", "..\\x", "x.", "a:b", "nul", "com1"] {
            assert!(rename(&doc, n).is_err(), "{n}");
        }
        assert!(doc.exists() && sidecar(&doc).exists());
        let new = rename(&doc, " Tesi v2.1 ").unwrap();
        assert_eq!(new, doc.with_file_name("Tesi v2.1.pdf"));
        assert!(!doc.exists() && !sidecar(&doc).exists());
        let f = load(&new).unwrap();
        assert_eq!((f.documento.as_str(), f.note[0].commento.as_str()), ("Tesi v2.1.pdf", "c"));
        let up = rename(&new, "TESI v2.1").unwrap(); // cambiano solo le maiuscole
        assert_eq!(load(&up).unwrap().note.len(), 1);
        assert_eq!(fs::read_to_string(doc.with_file_name("altro.pdf")).unwrap(), "b");
    }

    fn tmp(name: &str) -> PathBuf {
        let d = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/test-note").join(name);
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d.join("doc.pdf")
    }

    #[test]
    fn ids_and_undo() {
        let doc = tmp("ids");
        let n = update(&doc, |v| { add(v, Note::default()); add(v, Note::default()); Ok(()) }).unwrap();
        assert_eq!(n.iter().map(|n| &*n.id).collect::<Vec<_>>(), ["n1", "n2"]);
        let gone = n[0].clone();
        update(&doc, |v| { v.note.retain(|n| n.id != "n1"); Ok(()) }).unwrap();
        let n = update(&doc, |v| { add(v, gone); Ok(()) }).unwrap();
        assert_eq!(n.last().unwrap().id, "n1");
        update(&doc, |v| { v.note.retain(|n| n.id != "n2"); Ok(()) }).unwrap();
        let n = update(&doc, |v| { add(v, Note::default()); Ok(()) }).unwrap();
        assert_eq!(n.last().unwrap().id, "n3", "gli id non si riusano");
    }

    #[test]
    fn ai_reply_survives_user_edit() {
        let doc = tmp("ai");
        update(&doc, |v| { add(v, Note { commento: "a".into(), ..Default::default() }); Ok(()) }).unwrap();
        // L'AI riscrive il file aggiungendo anche un campo suo.
        let p = sidecar(&doc);
        let mut v: Value = serde_json::from_str(&fs::read_to_string(&p).unwrap()).unwrap();
        v["note"][0]["stato"] = "risolta".into();
        v["note"][0]["risposta"] = "fatto".into();
        v["note"][0]["modello"] = "x".into();
        fs::write(&p, v.to_string()).unwrap();
        // L'utente cambia solo il commento.
        let m = serde_json::json!({"commento": "b"}).as_object().unwrap().clone();
        let n = update(&doc, |v| patch(&mut v.note, "n1", m)).unwrap();
        assert_eq!((&*n[0].commento, &*n[0].stato, &*n[0].risposta), ("b", "risolta", "fatto"));
        assert_eq!(n[0].extra["modello"], "x");
    }

    #[test]
    fn broken_file_is_never_overwritten() {
        let doc = tmp("broken");
        fs::write(sidecar(&doc), "{ mezzo scritto").unwrap();
        assert!(update(&doc, |v| { add(v, Note::default()); Ok(()) }).is_err());
        assert_eq!(fs::read_to_string(sidecar(&doc)).unwrap(), "{ mezzo scritto");
    }
}
