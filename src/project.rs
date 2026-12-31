//! Versioni salvate: `Tesi.docx.postilla`, accanto al documento, contiene documento e note di ogni salvataggio.
//! È uno zip: `indice.json`, `documenti/<impronta>` (una sola copia se il documento non cambia), `note/<n>.json` e,
//! se ci sono evidenze della Modalità Ricerca, `ricerca/<n>.json`. Le versioni senza evidenze restano leggibili com'erano.

use crate::{appstate::write_atomic, ext, store::{self, NoteFile}, word::fingerprint};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{fs, io::{Cursor, Read, Write}, path::{Path, PathBuf}};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};

const FORMATO: u32 = 1;

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Version {
    pub n: u32,
    pub quando: String,
    pub impronta: String,
    pub aperte: usize,
    pub totale: usize,
    pub posizione: Value,
    /// Vuoto se salvata dall'utente.
    pub motivo: String,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Index { formato: u32, documento: String, versioni: Vec<Version> }

pub use crate::store::versioni as file;

type Zip = ZipArchive<Cursor<Vec<u8>>>;

fn open(p: &Path) -> Result<(Index, Zip), String> {
    let bad = |e: &dyn std::fmt::Display| format!("Non riesco a leggere le versioni salvate ({}): {e}", p.display());
    let mut z = ZipArchive::new(Cursor::new(fs::read(p).map_err(|e| bad(&e))?)).map_err(|e| bad(&e))?;
    let i: Index = serde_json::from_slice(&entry(&mut z, "indice.json")?).map_err(|e| bad(&e))?;
    if i.formato > FORMATO {
        return Err("Questo progetto è stato salvato con una versione più recente di Postilla: aggiorna il programma per aprirlo.".into());
    }
    Ok((i, z))
}

fn entry(z: &mut Zip, name: &str) -> Result<Vec<u8>, String> {
    let mut b = vec![];
    z.by_name(name).map_err(|e| format!("Versione incompleta, manca {name}: {e}"))?
        .read_to_end(&mut b).map_err(|e| format!("Versione danneggiata: {e}"))?;
    Ok(b)
}

pub fn list(doc: &Path) -> Result<Vec<Version>, String> {
    let p = file(doc);
    if p.exists() { Ok(open(&p)?.0.versioni) } else { Ok(vec![]) }
}

/// Aggiunge una versione; se nulla è cambiato dall'ultima restituisce quella e `false`.
pub fn save(doc: &Path, quando: &str, posizione: Value, motivo: &str) -> Result<(u32, bool), String> {
    let p = file(doc);
    let bytes = fs::read(doc).map_err(|e| format!("Non riesco a leggere {}: {e}", doc.display()))?;
    let impronta = fingerprint(&bytes);
    let mut note = store::load(doc)?;
    note.istruzioni.clear();
    let json = serde_json::to_vec_pretty(&note).map_err(|e| e.to_string())?;
    let ricerca = fs::read(store::ricerca(doc)).ok();
    let (mut i, mut old) = if p.exists() { open(&p).map(|(i, z)| (i, Some(z)))? } else { (Index::default(), None) };
    if let (Some(v), Some(z)) = (i.versioni.last(), &mut old) {
        if v.impronta == impronta && entry(z, &format!("note/{}.json", v.n)).is_ok_and(|b| b == json) && entry(z, &format!("ricerca/{}.json", v.n)).ok() == ricerca {
            return Ok((v.n, false));
        }
    }
    let n = i.versioni.last().map_or(1, |v| v.n + 1);
    i.formato = FORMATO;
    i.documento = doc.file_name().unwrap_or_default().to_string_lossy().into();
    i.versioni.push(Version {
        n, quando: quando.into(), impronta: impronta.clone(), posizione, motivo: motivo.into(),
        aperte: note.note.iter().filter(|n| n.stato != "risolta").count(), totale: note.note.len(),
    });
    let bad = |e: zip::result::ZipError| format!("Versione NON salvata: {e}");
    let nome = format!("documenti/{impronta}");
    let mut out = ZipWriter::new(Cursor::new(vec![]));
    let mut presente = false;
    if let Some(z) = &mut old {
        for k in 0..z.len() {
            let f = z.by_index_raw(k).map_err(bad)?;
            let name = f.name().map_err(bad)?.into_owned();
            presente |= name == nome;
            if name != "indice.json" { out.raw_copy_file(f).map_err(bad)? }
        }
    }
    let mut put = |name: &str, data: &[u8], m| {
        out.start_file(name, SimpleFileOptions::default().compression_method(m).large_file(data.len() > 1 << 30)).map_err(bad)?;
        out.write_all(data).map_err(|e| e.to_string())
    };
    if !presente { put(&nome, &bytes, CompressionMethod::Stored)? } // PDF e Word sono già compressi
    put(&format!("note/{n}.json"), &json, CompressionMethod::Deflated)?;
    if let Some(r) = &ricerca { put(&format!("ricerca/{n}.json"), r, CompressionMethod::Deflated)? }
    put("indice.json", &serde_json::to_vec_pretty(&i).map_err(|e| e.to_string())?, CompressionMethod::Deflated)?;
    write_atomic(&p, &out.finish().map_err(bad)?.into_inner())?;
    Ok((n, true))
}

/// Una versione salvata: documento, note, evidenze (se c'erano) e nome del documento.
type Letta = (Version, Vec<u8>, NoteFile, Option<Vec<u8>>, String);
fn read(p: &Path, n: Option<u32>) -> Result<Letta, String> {
    let (i, mut z) = open(p)?;
    let v = match n { Some(n) => i.versioni.iter().find(|v| v.n == n), None => i.versioni.last() }
        .ok_or("Questa versione non esiste più")?.clone();
    let doc = entry(&mut z, &format!("documenti/{}", v.impronta))?;
    if fingerprint(&doc) != v.impronta { return Err("Versione danneggiata: il documento non corrisponde.".into()) }
    let note = serde_json::from_slice(&entry(&mut z, &format!("note/{}.json", v.n))?).map_err(|e| format!("Versione danneggiata: {e}"))?;
    let ricerca = entry(&mut z, &format!("ricerca/{}.json", v.n)).ok();
    Ok((v, doc, note, ricerca, i.documento))
}

fn put_notes(doc: &Path, note: NoteFile) -> Result<(), String> {
    if note.note.is_empty() && !store::sidecar(doc).exists() { return Ok(()) }
    store::update(doc, |v| {
        let ultimo = v.ultimo.max(note.ultimo); // gli id non si riusano
        *v = note;
        v.ultimo = ultimo;
        Ok(())
    }).map(drop)
}

/// Una versione senza evidenze non cancella quelle raccolte dopo.
fn put_ricerca(doc: &Path, r: Option<Vec<u8>>) -> Result<(), String> {
    r.map_or(Ok(()), |r| write_atomic(&store::ricerca(doc), &r))
}

/// Riporta documento, note ed evidenze alla versione `n`, dopo aver salvato lo stato attuale.
pub fn restore(doc: &Path, n: u32, quando: &str, posizione: Value) -> Result<Version, String> {
    let (v, bytes, note, ricerca, _) = read(&file(doc), Some(n))?;
    save(doc, quando, posizione, &format!("prima di tornare alla versione {n}"))?;
    if fs::read(doc).ok().as_deref() != Some(&bytes) {
        write_atomic(doc, &bytes).map_err(|e| format!("Il documento non è cambiato: se è aperto in Word, chiudilo lì e riprova. ({e})"))?;
    }
    put_notes(doc, note)?;
    put_ricerca(doc, ricerca)?;
    // L'ultima versione deve essere sempre lo stato in uso: è quella che un progetto riapre altrove.
    save(doc, quando, v.posizione.clone(), &format!("ritorno alla versione {n}"))?;
    Ok(v)
}

/// Scrive la versione `n` come documento a parte, accanto all'originale.
pub fn copy(doc: &Path, n: u32) -> Result<(PathBuf, Version), String> {
    let (v, bytes, note, ricerca, _) = read(&file(doc), Some(n))?;
    let (stem, e) = (doc.file_stem().unwrap_or_default().to_string_lossy(), doc.extension().unwrap_or_default().to_string_lossy());
    let out = (1..).map(|i| doc.with_file_name(match i {
        1 => format!("{stem} (versione {n}).{e}"),
        _ => format!("{stem} (versione {n}, copia {i}).{e}"),
    })).find(|p| !p.exists() && !store::sidecar(p).exists() && !store::ricerca(p).exists()).unwrap();
    write_atomic(&out, &bytes)?;
    put_notes(&out, note)?;
    put_ricerca(&out, ricerca)?;
    Ok((out, v))
}

/// Salva una versione e scrive in `out` una copia di tutto il progetto, da riaprire altrove.
pub fn export(doc: &Path, out: &Path, quando: &str, posizione: Value) -> Result<(), String> {
    if ext(out) != "postilla" { return Err("Il progetto si salva solo come file .postilla.".into()) }
    save(doc, quando, posizione, "")?;
    let p = file(doc);
    if matches!((p.canonicalize(), out.canonicalize()), (Ok(a), Ok(b)) if a == b) { return Ok(()) } // è già lì
    write_atomic(out, &fs::read(&p).map_err(|e| format!("Non riesco a leggere {}: {e}", p.display()))?)
}

/// Apre un file `.postilla`: il documento accanto, se c'è, altrimenti lo ricrea dall'ultima versione.
pub fn unpack(p: &Path) -> Result<(PathBuf, Option<Version>), String> {
    let known = |d: &Path| ext(d) == "pdf" || crate::WORD.contains(&&*ext(d));
    let mut doc = p.with_extension("");
    if !known(&doc) {
        let nome = open(p)?.0.documento;
        doc = p.with_file_name(Path::new(&nome).file_name().ok_or("Progetto senza documento")?);
        if !known(&doc) { return Err("Progetto senza un documento leggibile".into()) }
    }
    if doc.exists() { return Ok((doc, None)) }
    let (v, bytes, note, ricerca, _) = read(p, None)?;
    write_atomic(&doc, &bytes)?;
    if !store::sidecar(&doc).exists() { put_notes(&doc, note)? }
    if !store::ricerca(&doc).exists() { put_ricerca(&doc, ricerca)? }
    Ok((doc, Some(v)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{add, load, update, Note};

    #[test]
    fn versions_keep_evidence() {
        let d = std::env::temp_dir().join(format!("postilla-evidenze-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("altrove")).unwrap();
        let (doc, r) = (d.join("Paper.pdf"), |s: &str| fs::write(store::ricerca(&d.join("Paper.pdf")), s).unwrap());
        fs::write(&doc, "uno").unwrap();
        let salva = || save(&doc, "t", Value::Null, "").unwrap();
        let letta = || fs::read_to_string(store::ricerca(&doc)).unwrap();
        assert_eq!(salva(), (1, true)); // ancora senza evidenze
        r("{\"a\":1}");
        assert_eq!((salva(), salva()), ((2, true), (2, false)), "una nuova evidenza è un cambiamento");
        r("{\"a\":2}");
        restore(&doc, 2, "t", Value::Null).unwrap();
        assert_eq!(letta(), "{\"a\":1}");
        restore(&doc, 3, "t", Value::Null).unwrap();
        assert_eq!(letta(), "{\"a\":2}", "lo stato di prima del ritorno è salvo");
        restore(&doc, 1, "t", Value::Null).unwrap();
        assert_eq!(letta(), "{\"a\":2}", "una versione senza evidenze non cancella quelle raccolte dopo");
        export(&doc, &d.join("altrove/Paper.pdf.postilla"), "t", Value::Null).unwrap();
        let (p, _) = unpack(&d.join("altrove/Paper.pdf.postilla")).unwrap();
        assert_eq!(fs::read_to_string(store::ricerca(&p)).unwrap(), "{\"a\":2}");
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn versions_roundtrip() {
        let d = std::env::temp_dir().join(format!("postilla-versioni-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        let doc = d.join("Tesi.docx");
        let nota = |c: &str| { let c = c.to_string(); update(&doc, move |v| { add(v, Note { commento: c, ..Default::default() }); Ok(()) }).unwrap(); };
        fs::write(&doc, "uno").unwrap();
        nota("a");
        assert_eq!(save(&doc, "t1", Value::Null, "").unwrap(), (1, true));
        assert_eq!(save(&doc, "t1", Value::Null, "").unwrap(), (1, false));
        nota("b");
        assert_eq!(save(&doc, "t2", Value::Null, "").unwrap(), (2, true));
        fs::write(&doc, "due, rovinato").unwrap();
        nota("c");
        restore(&doc, 1, "t3", Value::Null).unwrap();
        assert_eq!((fs::read_to_string(&doc).unwrap().as_str(), load(&doc).unwrap().note.len()), ("uno", 1));
        assert_eq!(list(&doc).unwrap().iter().map(|v| (v.n, v.totale)).collect::<Vec<_>>(), [(1, 1), (2, 2), (3, 3), (4, 1)]);
        restore(&doc, 3, "t4", Value::Null).unwrap(); // anche il ripristino si può annullare
        assert_eq!((fs::read_to_string(&doc).unwrap().as_str(), load(&doc).unwrap().note.len()), ("due, rovinato", 3));
        let (c, _) = copy(&doc, 1).unwrap();
        assert_eq!((c.file_name().unwrap().to_str().unwrap(), fs::read_to_string(&c).unwrap().as_str()), ("Tesi (versione 1).docx", "uno"));
        // Il progetto esportato in un'altra cartella si riapre da solo, con le stesse note.
        let altrove = d.join("cloud");
        fs::create_dir_all(&altrove).unwrap();
        export(&doc, &altrove.join("Tesi.docx.postilla"), "t5", Value::Null).unwrap();
        let (p, v) = unpack(&altrove.join("Tesi.docx.postilla")).unwrap();
        assert_eq!((fs::read(&p).unwrap(), load(&p).unwrap().note.len(), v.is_some()), (fs::read(&doc).unwrap(), 3, true));
        export(&doc, &file(&doc), "t5", Value::Null).unwrap();
        assert!(!list(&doc).unwrap().is_empty(), "esportare su sé stesso non rovina il progetto");
        assert!(export(&doc, &altrove.join("Tesi.docx"), "t5", Value::Null).is_err(), "non si scrive un progetto sopra un documento");
        let new = store::rename(&doc, "Nuova").unwrap();
        assert!(file(&new).exists() && !file(&doc).exists());
        fs::remove_file(&new).unwrap();
        fs::remove_file(store::sidecar(&new)).unwrap();
        fs::rename(file(&new), d.join("progetto.postilla")).unwrap();
        let (p, v) = unpack(&d.join("progetto.postilla")).unwrap();
        assert_eq!((p.parent().unwrap(), v.is_some()), (&*d, true));
        assert_eq!(load(&p).unwrap().note.len(), 3);
        assert!(unpack(&d.join("progetto.postilla")).unwrap().1.is_none(), "il documento esistente non si tocca");
        fs::remove_dir_all(&d).unwrap();
    }
}
