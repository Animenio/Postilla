//! Evidenze della Modalità Ricerca: `Articolo.pdf.ricerca.json`, accanto al documento e separato dalle note.
//! La forma dei dati la decide l'interfaccia (ui/evidenze.js); qui si garantisce che nulla vada perso:
//! ogni modifica rilegge il file, tocca solo le voci indicate e lo riscrive in modo atomico.

use crate::{appstate::write_atomic, store, word};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::{fs, path::{Path, PathBuf}};

const FORMATO: u64 = 1;
const DESCRIZIONE: &str = "Evidenze raccolte con la Modalità Ricerca di Postilla. 'evidenze': passaggi originali, con pagina e righe; \
'idee': ciò che i passaggi sostengono; 'schemi': le versioni dello schema di codifica usate; 'codifica': stato del documento e categorie dichiarate assenti; 'tempi': sessioni di lavoro; 'storia': cronologia delle modifiche nella codifica indipendente; 'documento': metadati e versioni del file.";

pub fn sha256(b: &[u8]) -> String {
    Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect()
}

pub fn load(doc: &Path) -> Result<Value, String> {
    let p = store::ricerca(doc);
    let raw = match fs::read_to_string(&p) {
        Ok(s) => s,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(json!({})),
        Err(e) => return Err(format!("Non riesco a leggere {}: {e}", p.display())),
    };
    let v: Value = serde_json::from_str(raw.trim_start_matches('\u{feff}'))
        .map_err(|e| format!("Il file delle evidenze non è JSON valido ({}): {e}", p.display()))?;
    if !v.is_object() {
        return Err(format!("Il file delle evidenze non è JSON valido ({}): manca l'oggetto principale", p.display()));
    }
    if v["formato"].as_u64().unwrap_or(1) > FORMATO {
        return Err("Le evidenze di questo documento sono state salvate con una versione più recente di Postilla: aggiorna il programma.".into());
    }
    Ok(v)
}

/// Unisce `da` a `a`, campo per campo; un valore nullo toglie il campo.
pub fn unisci(a: &mut Map<String, Value>, da: Map<String, Value>) {
    for (k, v) in da {
        if v.is_null() { a.remove(&k); } else { a.insert(k, v); }
    }
}

/// Come `unisci`, per una raccolta: id -> campi da cambiare, o null per togliere la voce.
pub fn unisci_voci(tutte: &mut Map<String, Value>, voci: Map<String, Value>) {
    for (id, m) in voci {
        match (tutte.get_mut(&id), m) {
            (_, Value::Null) => { tutte.remove(&id); }
            (Some(Value::Object(o)), Value::Object(m)) => unisci(o, m),
            (_, m) => { tutte.insert(id, m); }
        }
    }
}

/// Aggiunge a un documento le evidenze arrivate da un'altra copia: vince la voce modificata per ultima, nulla si toglie.
/// Restituisce quante evidenze sono nuove o aggiornate.
pub fn fondi(doc: &Path, nuovi: &Value) -> Result<usize, String> {
    let qui = load(doc)?;
    let (mut cambi, mut quante) = (Map::new(), 0);
    for k in ["schemi", "idee", "evidenze", "codifica", "tempi", "storia"] {
        let voci: Map<String, Value> = nuovi[k].as_object().into_iter().flatten().filter(|(id, v)| match qui[k].get(id) {
            None => true,
            Some(o) => v["modificata"].as_str() > o["modificata"].as_str(),
        }).map(|(id, v)| (id.clone(), v.clone())).collect();
        if k == "evidenze" { quante = voci.len() }
        cambi.insert(k.into(), Value::Object(voci));
    }
    let mut doc_nuovo: Map<String, Value> = nuovi["documento"].as_object().into_iter().flatten().filter(|(c, _)| qui["documento"].get(c).is_none()).map(|(c, v)| (c.clone(), v.clone())).collect();
    if let (Some(a), Some(b)) = (qui["documento"]["versioni"].as_object(), nuovi["documento"]["versioni"].as_object()) {
        let mut tutte = a.clone();
        for (h, v) in b { if !tutte.contains_key(h) { let mut v = v.clone(); v["n"] = json!(tutte.len() + 1); tutte.insert(h.clone(), v); } }
        doc_nuovo.insert("versioni".into(), Value::Object(tutte));
    }
    cambi.insert("documento".into(), Value::Object(doc_nuovo));
    update(doc, cambi)?;
    Ok(quante)
}

/// `cambi`: raccolta -> id -> campi da cambiare, o null per togliere la voce. Restituisce tutti i dati.
pub fn update(doc: &Path, cambi: Map<String, Value>) -> Result<Value, String> {
    let _g = store::turno();
    let mut file = load(doc)?;
    let f = file.as_object_mut().ok_or("Dati non validi")?;
    for (nome, voci) in cambi {
        if !matches!(&*nome, "documento" | "schemi" | "idee" | "evidenze" | "codifica" | "tempi" | "storia") { return Err(format!("Raccolta non prevista: {nome}")) }
        let Value::Object(voci) = voci else { return Err(format!("Dati non validi in {nome}")) };
        let tutte = f.entry(nome.clone()).or_insert_with(|| json!({})).as_object_mut().ok_or(format!("Dati non validi in {nome}"))?;
        if nome == "documento" { unisci(tutte, voci); continue }
        unisci_voci(tutte, voci);
    }
    unisci(f, Map::from_iter([("formato".into(), json!(FORMATO)), ("descrizione".into(), json!(DESCRIZIONE))]));
    let p = store::ricerca(doc);
    let dati = serde_json::to_vec_pretty(&file).map_err(|e| e.to_string())?;
    write_atomic(&p, &dati).map_err(|e| format!("Evidenza NON salvata. {e}"))?;
    Ok(file)
}

/// Le pagine su cui si è codificato un Word: una copia fuori dalla cache, che non scade e non si rigenera.
/// Un altro Word, o un altro font, le impaginerebbe in modo diverso e le righe non corrisponderebbero più.
pub fn congela(cache: &Path, fermi: &Path, fp: &str) -> Result<(), String> {
    let out = word::cached_pdf(fermi, fp);
    if out.exists() { return Ok(()) }
    write_atomic(&out, &fs::read(word::cached_pdf(cache, fp)).map_err(|e| format!("Non riesco a conservare le pagine di questo Word: {e}"))?)
}

/// Rimette in uso le pagine conservate, se ci sono.
pub fn scongela(cache: &Path, fermi: &Path, fp: &str) -> Result<(), String> {
    let (da, a): (PathBuf, PathBuf) = (word::cached_pdf(fermi, fp), word::cached_pdf(cache, fp));
    if a.exists() || !da.exists() { return Ok(()) }
    write_atomic(&a, &fs::read(da).map_err(|e| e.to_string())?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/test-ricerca").join(name);
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d.join("doc.pdf")
    }
    fn cambi(v: Value) -> Map<String, Value> { v.as_object().unwrap().clone() }

    #[test]
    fn a_change_touches_only_its_entry() {
        let doc = tmp("voci");
        update(&doc, cambi(json!({"documento": {"id": "d1", "doi": "10.1/x"}, "evidenze": {"a": {"citazione": "Uno è", "note": "n"}, "b": {"citazione": "Due"}}}))).unwrap();
        // Un altro programma aggiunge un campo suo: resta.
        let p = store::ricerca(&doc);
        let mut v: Value = serde_json::from_str(&fs::read_to_string(&p).unwrap()).unwrap();
        v["evidenze"]["a"]["esterno"] = json!(1);
        fs::write(&p, v.to_string()).unwrap();
        let v = update(&doc, cambi(json!({"evidenze": {"a": {"parafrasi": "p", "note": null}, "b": null}, "documento": {"doi": null}}))).unwrap();
        assert_eq!(v["evidenze"], json!({"a": {"citazione": "Uno è", "parafrasi": "p", "esterno": 1}}));
        assert_eq!(v["documento"], json!({"id": "d1"}));
        assert_eq!(load(&doc).unwrap(), v);
        assert!(update(&doc, cambi(json!({"altro": {}}))).is_err());
        assert_eq!(load(&doc).unwrap(), v);
    }

    #[test]
    fn broken_or_newer_file_is_never_overwritten() {
        let doc = tmp("rotto");
        for s in ["{ mezzo scritto", "[]", r#"{"formato": 99}"#] {
            fs::write(store::ricerca(&doc), s).unwrap();
            assert!(update(&doc, cambi(json!({"evidenze": {"a": {}}}))).is_err());
            assert_eq!(fs::read_to_string(store::ricerca(&doc)).unwrap(), s);
        }
    }

    #[test]
    fn evidence_follows_rename() {
        let doc = tmp("rinomina");
        fs::write(&doc, "x").unwrap();
        update(&doc, cambi(json!({"evidenze": {"a": {"citazione": "c"}}}))).unwrap();
        fs::write(store::ricerca(&doc.with_file_name("orfano.pdf")), "{}").unwrap();
        assert!(store::rename(&doc, "orfano").is_err(), "le evidenze di un altro documento non si sostituiscono");
        let new = store::rename(&doc, "Paper_001").unwrap();
        assert_eq!(load(&new).unwrap()["evidenze"]["a"]["citazione"], "c");
        assert!(!store::ricerca(&doc).exists());
    }

    #[test]
    fn frozen_pages_win_over_a_new_conversion() {
        let d = tmp("pagine").parent().unwrap().to_path_buf();
        let (cache, fermi) = (d.join("cache"), d.join("fermi"));
        fs::create_dir_all(&cache).unwrap();
        fs::write(word::cached_pdf(&cache, "f"), "prima").unwrap();
        congela(&cache, &fermi, "f").unwrap();
        word::svuota(&cache, None);
        scongela(&cache, &fermi, "f").unwrap();
        assert_eq!(fs::read_to_string(word::cached_pdf(&cache, "f")).unwrap(), "prima");
        fs::write(word::cached_pdf(&cache, "f"), "seconda").unwrap();
        congela(&cache, &fermi, "f").unwrap();
        assert_eq!(fs::read_to_string(word::cached_pdf(&fermi, "f")).unwrap(), "prima", "la prima impaginazione resta il riferimento");
        scongela(&cache, &fermi, "manca").unwrap();
    }

    #[test]
    fn sha() { assert_eq!(sha256(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"); }
}
