//! Progetti della Modalità Ricerca: `progetti/<id>.json` nei dati dell'app. Un progetto elenca i documenti e tiene
//! schema di codifica e impostazioni; le evidenze restano accanto a ogni documento (vedi ricerca.rs).
//! Un pacchetto `.postilla-ricerca` è uno zip con `progetto.json`, `evidenze/<chiave>.json` e, se richiesti,
//! `documenti/<chiave>/<nome>` e `pagine/<impronta>.pdf` (le pagine di riferimento dei Word).
//! Le codifiche congelate o importate e le decisioni del confronto stanno in `progetti/<id>.codifiche/`, una per file.

use crate::{appstate::write_atomic, library, ricerca, store, word};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{collections::HashMap, fs, io::{Read, Write}, path::{Path, PathBuf}};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};

const FORMATO: u64 = 1;
pub const EST: &str = "postilla-ricerca";
type Res<T> = Result<T, String>;

/// Gli identificativi diventano nomi di file: solo lettere, cifre e trattini.
fn valido(id: &str) -> Res<&str> {
    if !id.is_empty() && id.len() < 80 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') { Ok(id) } else { Err("Identificativo non valido".into()) }
}
fn file(dir: &Path, id: &str) -> Res<PathBuf> { Ok(dir.join(format!("{}.json", valido(id)?))) }

fn carica(p: &Path) -> Res<Map<String, Value>> {
    let raw = fs::read(p).map_err(|e| format!("Non riesco a leggere {}: {e}", p.display()))?;
    let Ok(Value::Object(v)) = serde_json::from_slice(&raw) else { return Err(format!("Il progetto non è leggibile: {}", p.display())) };
    if v.get("formato").and_then(Value::as_u64).unwrap_or(1) > FORMATO {
        return Err("Questo progetto è stato salvato con una versione più recente di Postilla: aggiorna il programma per aprirlo.".into());
    }
    Ok(v)
}
fn scrivi(dir: &Path, id: &str, v: &Map<String, Value>) -> Res<()> {
    write_atomic(&file(dir, id)?, &serde_json::to_vec_pretty(v).map_err(|e| e.to_string())?).map_err(|e| format!("Progetto NON salvato. {e}"))
}

/// Tutti i progetti; di uno illeggibile restano id ed errore, e il file non si tocca.
pub fn elenco(dir: &Path) -> Vec<Value> {
    fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "json"))
        .map(|p| carica(&p).map_or_else(|e| json!({"id": p.file_stem().unwrap_or_default().to_string_lossy(), "errore": e}), Value::Object)).collect()
}

/// `cambi`: campi del progetto; in `documenti`, chiave -> campi, o null per toglierlo. Crea il progetto se non c'è.
pub fn aggiorna(dir: &Path, id: &str, mut cambi: Map<String, Value>) -> Res<Value> {
    let _g = store::turno();
    let p = file(dir, id)?;
    let mut v = if p.exists() { carica(&p)? } else {
        // Un'eliminazione annullata riporta anche le codifiche conservate.
        let (messe, qui) = (dir.join("eliminati").join(format!("{id}.codifiche")), raccolta(dir, id)?);
        if messe.is_dir() && !qui.exists() { fs::rename(&messe, &qui).map_err(|e| format!("Progetto NON salvato. {e}"))? }
        Map::new()
    };
    if let Some(Value::Object(d)) = cambi.remove("documenti") {
        let tutti = v.entry("documenti").or_insert_with(|| json!({})).as_object_mut().ok_or("Progetto non valido")?;
        ricerca::unisci_voci(tutti, d);
    }
    ricerca::unisci(&mut v, cambi);
    v.insert("id".into(), json!(id));
    v.insert("formato".into(), json!(FORMATO));
    scrivi(dir, id, &v)?;
    Ok(Value::Object(v))
}

/// Il progetto si mette da parte, non si cancella: le evidenze accanto ai documenti restano dove sono.
pub fn elimina(dir: &Path, id: &str) -> Res<()> {
    let (p, via) = (file(dir, id)?, dir.join("eliminati"));
    let bad = |e: std::io::Error| format!("Non riesco a eliminare il progetto: {e}");
    fs::create_dir_all(&via).and_then(|_| fs::rename(&p, via.join(format!("{id}.json")))).map_err(bad)?;
    let (cod, messe) = (raccolta(dir, id)?, via.join(format!("{id}.codifiche")));
    if cod.is_dir() {
        if messe.exists() { fs::remove_dir_all(&messe).map_err(bad)? } // di un'eliminazione precedente dello stesso progetto
        fs::rename(&cod, &messe).map_err(bad)?;
    }
    Ok(())
}

// ------------------------------------------------------------ codifiche conservate
/// `cod-…`: una codifica congelata o importata, che nessuno può più cambiare. `confronto-…`: le decisioni su un documento.
const FERMA: &str = "cod-";
fn raccolta(dir: &Path, id: &str) -> Res<PathBuf> { Ok(dir.join(format!("{}.codifiche", valido(id)?))) }

pub fn salva_codifica(dir: &Path, id: &str, nome: &str, testo: &str) -> Res<()> {
    let _g = store::turno();
    let d = raccolta(dir, id)?;
    let p = d.join(format!("{}.json", valido(nome)?));
    if nome.starts_with(FERMA) && p.exists() { return Err("Questa codifica è già conservata: non si può cambiare.".into()) }
    fs::create_dir_all(&d).map_err(|e| e.to_string()).and_then(|_| write_atomic(&p, testo.as_bytes())).map_err(|e| format!("Codifica NON salvata. {e}"))
}
/// Le raccolte il cui nome comincia così, con il testo esatto: l'interfaccia ne controlla l'impronta.
pub fn leggi_codifiche(dir: &Path, id: &str, prefisso: &str) -> Res<Vec<(String, String)>> {
    let mut l: Vec<PathBuf> = fs::read_dir(raccolta(dir, id)?).into_iter().flatten().flatten().map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == "json") && p.file_name().is_some_and(|n| n.to_string_lossy().starts_with(prefisso))).collect();
    l.sort();
    l.into_iter().map(|p| Ok((p.file_stem().unwrap_or_default().to_string_lossy().into_owned(), fs::read_to_string(&p).map_err(|e| format!("Non riesco a leggere {}: {e}", p.display()))?))).collect()
}
pub fn togli_codifica(dir: &Path, id: &str, nome: &str) -> Res<()> {
    let _g = store::turno();
    fs::remove_file(raccolta(dir, id)?.join(format!("{}.json", valido(nome)?))).map_err(|e| format!("Non riesco a togliere la codifica: {e}"))
}
/// Le decisioni arrivate da un'altra copia: voce per voce vince la più recente, nulla si toglie.
fn fondi_decisioni(qui: &str, nuove: &[u8]) -> Res<String> {
    let bad = |e: serde_json::Error| format!("Il pacchetto è danneggiato: {e}");
    let (mut a, b): (Value, Value) = (serde_json::from_str(qui).map_err(bad)?, serde_json::from_slice(nuove).map_err(bad)?);
    for (k, voci) in b.as_object().into_iter().flatten() {
        let Value::Object(voci) = voci else { continue };
        if !a[k].is_object() { a[k] = json!({}) }
        for (id, v) in voci { if a[k].get(id).is_none_or(|o| v["quando"].as_str() > o["quando"].as_str()) { a[k][id] = v.clone() } }
    }
    serde_json::to_string(&a).map_err(|e| e.to_string())
}

/// Per Windows maiuscole e verso delle barre non contano.
fn stesso(a: &str, b: &Path) -> bool {
    let n = |s: &str| s.to_lowercase().replace('/', "\\");
    n(a) == n(&b.to_string_lossy())
}

/// Un documento rinominato da Postilla resta nei suoi progetti.
pub fn sposta(dir: &Path, da: &Path, a: &Path) {
    let _g = store::turno();
    for p in elenco(dir) {
        let Value::Object(mut v) = p else { continue };
        let Some(id) = v.get("id").and_then(Value::as_str).map(String::from) else { continue };
        let mut mosso = false;
        for d in v.get_mut("documenti").and_then(Value::as_object_mut).into_iter().flat_map(|d| d.values_mut()) {
            if d["path"].as_str().is_some_and(|x| stesso(x, da)) {
                d["path"] = json!(a);
                d["nome"] = json!(a.file_name().unwrap_or_default().to_string_lossy());
                mosso = true;
            }
        }
        if mosso { let _ = scrivi(dir, &id, &v); }
    }
}

/// Un lavoro per file, su più processori: un progetto può avere centinaia di documenti.
fn insieme<T: Sync, R: Send>(voci: &[T], f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let n = std::thread::available_parallelism().map_or(4, |n| n.get()).min(8);
    let quanti = voci.len().div_ceil(n).max(1);
    std::thread::scope(|s| {
        let lavori: Vec<_> = voci.chunks(quanti).map(|c| s.spawn(|| c.iter().map(&f).collect::<Vec<_>>())).collect();
        lavori.into_iter().flat_map(|l| l.join().expect("lettura interrotta")).collect()
    })
}

#[derive(Serialize)]
pub struct Letto { esiste: bool, dati: Option<Value>, errore: Option<String> }
/// Le evidenze di più documenti; un file rovinato non ferma gli altri.
pub fn leggi(paths: &[PathBuf]) -> Vec<Letto> {
    insieme(paths, |p| match ricerca::load(p) {
        Ok(d) => Letto { esiste: p.is_file(), dati: Some(d), errore: None },
        Err(e) => Letto { esiste: p.is_file(), dati: None, errore: Some(e) },
    })
}

#[derive(Serialize)]
pub struct Descritto { path: PathBuf, nome: String, sha256: String, peso: u64, errore: Option<String> }
pub fn descrivi(paths: &[PathBuf]) -> Vec<Descritto> {
    insieme(paths, |p| {
        let nome = p.file_name().unwrap_or_default().to_string_lossy().into_owned();
        match fs::read(p) {
            _ if !crate::supported(p) => Descritto { path: p.clone(), nome, sha256: String::new(), peso: 0, errore: Some("formato non previsto".into()) },
            Ok(b) => Descritto { path: p.clone(), nome, sha256: ricerca::sha256(&b), peso: b.len() as u64, errore: None },
            Err(e) => Descritto { path: p.clone(), nome, sha256: String::new(), peso: 0, errore: Some(e.to_string()) },
        }
    })
}

#[derive(Deserialize, Clone)]
pub struct Manca { chiave: String, path: PathBuf, sha256: String, peso: u64 }
/// Cerca i documenti spostati, riconoscendoli dal contenuto. Le evidenze rimaste nel posto vecchio li raggiungono.
pub fn cerca(mancanti: &[Manca], cartelle: &[PathBuf], profonda: bool) -> Res<HashMap<String, PathBuf>> {
    let mut candidati: Vec<PathBuf> = if profonda { library::scan(cartelle).into_iter().map(|e| e.path).collect() } else {
        cartelle.iter().flat_map(|c| fs::read_dir(c).into_iter().flatten().flatten()).map(|e| e.path()).filter(|p| crate::supported(p)).collect()
    };
    candidati.retain(|p| fs::metadata(p).is_ok_and(|m| m.is_file() && mancanti.iter().any(|d| d.peso == m.len())));
    let impronte: HashMap<String, PathBuf> = insieme(&candidati, |p| fs::read(p).ok().map(|b| (ricerca::sha256(&b), p.clone()))).into_iter().flatten().collect();
    let mut out = HashMap::new();
    for d in mancanti.iter().filter(|d| !d.sha256.is_empty()) {
        let Some(p) = impronte.get(&d.sha256) else { continue };
        if store::ricerca(&d.path).exists() && store::ricerca(&d.path) != store::ricerca(p) { ricerca::fondi(p, &ricerca::load(&d.path)?)?; }
        out.insert(d.chiave.clone(), p.clone());
    }
    Ok(out)
}

// ------------------------------------------------------------ pacchetti
/// Di un documento, solo ciò che riguarda questo progetto: le evidenze di altri progetti non escono.
fn solo(dati: &Value, id: &str) -> Value {
    let voci = |k: &str, f: &dyn Fn(&str, &Value) -> bool| -> Value {
        Value::Object(dati[k].as_object().into_iter().flatten().filter(|(i, v)| f(i, v)).map(|(i, v)| (i.clone(), v.clone())).collect())
    };
    let evidenze = voci("evidenze", &|_, e| e["progetto"] == id);
    let usate = |k: &str| -> Vec<Value> { evidenze.as_object().into_iter().flatten().flat_map(|(_, e)| match &e[k] { Value::Array(a) => a.clone(), v => vec![v.clone()] }).collect() };
    let (idee, schemi) = (usate("idee"), usate("schema"));
    json!({
        "formato": 1, "documento": dati["documento"].as_object().cloned().unwrap_or_default(),
        "idee": voci("idee", &|i, _| idee.iter().any(|x| x == i)), "schemi": voci("schemi", &|i, _| schemi.iter().any(|x| x == i)),
        "codifica": voci("codifica", &|i, _| i == id || i.strip_prefix(id).is_some_and(|r| r.starts_with('@'))), // «progetto@ricercatore» nella codifica indipendente
        "tempi": voci("tempi", &|_, t| t["progetto"] == id), "storia": voci("storia", &|_, t| t["progetto"] == id), "evidenze": evidenze,
        "appunti": voci("appunti", &|_, _| id != "-"), // personali: non vanno a un altro ricercatore
    })
}

/// Ciò che riguarda chi codifica qui, e non il progetto comune.
const PERSONALI: [&str; 9] = ["ricercatore", "codifiche", "congelate", "visti", "osservatori", "registro", "tabella", "esporta", "confronto"];

/// `per_altri`: schema, documenti e impostazioni comuni, senza evidenze, stati e codifiche di nessuno.
pub fn esporta(dir: &Path, fermi: &Path, id: &str, out: &Path, documenti: bool, per_altri: bool) -> Res<usize> {
    if crate::ext(out) != EST { return Err(format!("Il progetto di ricerca si salva solo come file .{EST}.")) }
    let mut p = carica(&file(dir, id)?)?;
    let bad = |e: &dyn std::fmt::Display| format!("Esportazione NON riuscita: {e}");
    // Nel Mac App Store il permesso vale per `out` soltanto: il provvisorio non può stargli accanto.
    let protetta = crate::accesso::protetta();
    let tmp = if protetta { std::env::temp_dir().join(format!("postilla-{}.tmp", std::process::id())) } else {
        let mut tmp = out.as_os_str().to_owned();
        tmp.push(".tmp");
        PathBuf::from(tmp)
    };
    let fatto = (|| -> Res<usize> {
        let mut z = ZipWriter::new(fs::File::create(&tmp).map_err(|e| bad(&e))?);
        let mut put = |nome: &str, dati: &[u8], m| -> Res<()> {
            z.start_file(nome, SimpleFileOptions::default().compression_method(m).large_file(dati.len() > 1 << 30)).map_err(|e| bad(&e))?;
            z.write_all(dati).map_err(|e| bad(&e))
        };
        let (mut senza, mut pagine) = (0, vec![]);
        for (k, d) in p.get_mut("documenti").and_then(Value::as_object_mut).into_iter().flatten() {
            let path = PathBuf::from(d["path"].as_str().unwrap_or_default());
            let dati = ricerca::load(&path)?;
            put(&format!("evidenze/{}.json", valido(k)?), &serde_json::to_vec_pretty(&solo(&dati, if per_altri { "-" } else { id })).map_err(|e| e.to_string())?, CompressionMethod::Deflated)?;
            if documenti {
                match fs::read(&path) {
                    Ok(b) => put(&format!("documenti/{k}/{}", path.file_name().unwrap_or_default().to_string_lossy()), &b, CompressionMethod::Stored)?,
                    Err(_) => senza += 1,
                }
            }
            for v in dati["documento"]["versioni"].as_object().into_iter().flat_map(|v| v.values()) {
                let Some(fp) = v["impronta"].as_str().filter(|f| valido(f).is_ok() && !pagine.iter().any(|x| x == f)) else { continue };
                if let Ok(b) = fs::read(word::cached_pdf(fermi, fp)) {
                    put(&format!("pagine/{fp}.pdf"), &b, CompressionMethod::Stored)?;
                    pagine.push(fp.to_string());
                }
            }
            if let Some(o) = d.as_object_mut() { o.remove("path"); if per_altri { o.remove("aperto"); } } // i percorsi di questo PC non servono altrove
        }
        if per_altri { for k in PERSONALI { p.remove(k); } } else {
            for (nome, testo) in leggi_codifiche(dir, id, "")? { put(&format!("codifiche/{nome}.json"), testo.as_bytes(), CompressionMethod::Deflated)? }
        }
        put("progetto.json", &serde_json::to_vec_pretty(&p).map_err(|e| e.to_string())?, CompressionMethod::Deflated)?;
        z.finish().map_err(|e| bad(&e))?.sync_all().map_err(|e| bad(&e))?;
        if protetta { fs::copy(&tmp, out).and_then(|_| fs::remove_file(&tmp)) } else { fs::rename(&tmp, out) }.map_err(|e| bad(&e))?;
        Ok(senza)
    })();
    if fatto.is_err() { let _ = fs::remove_file(&tmp); }
    fatto
}

fn entra(z: &mut ZipArchive<fs::File>, nome: &str) -> Res<Vec<u8>> {
    let mut b = vec![];
    z.by_name(nome).map_err(|_| format!("Il pacchetto è incompleto: manca {nome}"))?.read_to_end(&mut b).map_err(|e| format!("Il pacchetto è danneggiato: {e}"))?;
    Ok(b)
}
fn apri(da: &Path) -> Res<(ZipArchive<fs::File>, Map<String, Value>)> {
    let bad = |e: &dyn std::fmt::Display| format!("Non riesco ad aprire {}: {e}", da.display());
    let mut z = ZipArchive::new(fs::File::open(da).map_err(|e| bad(&e))?).map_err(|e| bad(&e))?;
    let Ok(Value::Object(p)) = serde_json::from_slice(&entra(&mut z, "progetto.json")?) else { return Err(bad(&"non è un progetto di ricerca")) };
    if p.get("formato").and_then(Value::as_u64).unwrap_or(1) > FORMATO {
        return Err("Questo progetto è stato salvato con una versione più recente di Postilla: aggiorna il programma per aprirlo.".into());
    }
    valido(p.get("id").and_then(Value::as_str).unwrap_or_default())?;
    Ok((z, p))
}
/// Che cosa contiene un pacchetto, prima di aprirlo.
pub fn anteprima(dir: &Path, da: &Path) -> Res<Value> {
    let (z, p) = apri(da)?;
    let esiste = file(dir, p["id"].as_str().unwrap_or_default())?.exists();
    Ok(json!({"id": p["id"], "nome": p.get("nome"), "esiste": esiste, "documenti": p.get("documenti").and_then(Value::as_object).map_or(0, |d| d.len()),
        "inclusi": z.file_names().flatten().filter(|n| n.starts_with("documenti/")).count()}))
}

fn pulito(nome: &str) -> String {
    let s: String = nome.chars().map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { '-' } else { c }).collect();
    let s = s.trim().trim_end_matches('.').to_string();
    if s.is_empty() { "Progetto".into() } else { s }
}
fn libero(dir: &Path, nome: &str) -> PathBuf {
    let n = Path::new(nome);
    let (s, e) = (n.file_stem().unwrap_or_default().to_string_lossy(), n.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
    (1..).map(|i| dir.join(if i == 1 { format!("{s}{e}") } else { format!("{s} ({i}){e}") })).find(|p| !p.exists() && !store::ricerca(p).exists()).unwrap()
}

/// Apre un pacchetto. I documenti già sul PC (nel progetto, o in `cartella`) si riconoscono dal contenuto; quelli inclusi
/// si scrivono in una cartella nuova dentro `cartella`. Se il progetto c'è già si uniscono i dati: vince il più recente e nulla si toglie.
pub fn importa(dir: &Path, fermi: &Path, da: &Path, cartella: &Path) -> Res<Value> {
    let (mut z, mut p) = apri(da)?;
    let id = p["id"].as_str().unwrap_or_default().to_string();
    let vecchio = file(dir, &id).ok().filter(|f| f.exists()).map(|f| carica(&f)).transpose()?;
    let nomi: Vec<String> = z.file_names().flatten().map(String::from).collect();
    for n in nomi.iter().filter_map(|n| n.strip_prefix("pagine/")?.strip_suffix(".pdf")) {
        let out = word::cached_pdf(fermi, valido(n)?);
        if !out.exists() { write_atomic(&out, &entra(&mut z, &format!("pagine/{n}.pdf"))?)? }
    }
    let Some(Value::Object(documenti)) = p.remove("documenti") else { return Err("Il pacchetto è incompleto: manca l'elenco dei documenti".into()) };
    let mancanti: Vec<Manca> = documenti.iter().map(|(k, d)| Manca { chiave: k.clone(), path: PathBuf::new(), sha256: d["sha256"].as_str().unwrap_or_default().into(), peso: d["peso"].as_u64().unwrap_or(0) }).collect();
    let qui = |k: &str| vecchio.as_ref().and_then(|v| v.get("documenti")?.get(k)?.get("path")?.as_str().map(PathBuf::from)).filter(|p| p.is_file());
    let da_cercare: Vec<Manca> = mancanti.iter().filter(|m| qui(&m.chiave).is_none()).cloned().collect();
    let trovati = cerca(&da_cercare, &[cartella.to_path_buf()], true)?;
    let mut nuova = None; // la cartella nasce solo se serve
    let (mut out, mut evidenze, mut assenti, mut codifiche) = (Map::new(), 0, 0, None);
    for (k, mut d) in documenti {
        valido(&k)?;
        let dati: Value = serde_json::from_slice(&entra(&mut z, &format!("evidenze/{k}.json"))?).map_err(|e| format!("Il pacchetto è danneggiato: {e}"))?;
        let path = match qui(&k).or_else(|| trovati.get(&k).cloned()) {
            Some(p) => p,
            None => {
                let posto: &PathBuf = nuova.get_or_insert_with(|| libero(cartella, &pulito(p.get("nome").and_then(Value::as_str).unwrap_or_default())));
                fs::create_dir_all(posto).map_err(|e| format!("Non riesco a creare la cartella del progetto: {e}"))?;
                let dentro = format!("documenti/{k}/");
                let voce = nomi.iter().find(|n| n.starts_with(&dentro));
                let nome = pulito(voce.map(|n| &n[dentro.len()..]).or(d["nome"].as_str()).unwrap_or("documento.pdf"));
                let path = libero(posto, &nome);
                match voce {
                    Some(v) => { let b = entra(&mut z, v)?; if !crate::supported(&path) { return Err(format!("Il pacchetto contiene un file non previsto: {nome}")) } write_atomic(&path, &b)? }
                    None => assenti += 1, // le evidenze si scrivono comunque: raggiungeranno il documento quando si trova
                }
                path
            }
        };
        evidenze += ricerca::fondi(&path, &dati)?;
        d["path"] = json!(path);
        d["nome"] = json!(path.file_name().unwrap_or_default().to_string_lossy());
        out.insert(k, d);
    }
    // Le codifiche conservate si aggiungono; quelle che ci sono già non si toccano.
    let cod = raccolta(dir, &id)?;
    for n in nomi.iter().filter_map(|n| n.strip_prefix("codifiche/")?.strip_suffix(".json")) {
        let (out, b) = (cod.join(format!("{}.json", valido(n)?)), entra(&mut z, &format!("codifiche/{n}.json"))?);
        fs::create_dir_all(&cod).map_err(|e| format!("Codifica NON salvata. {e}"))?;
        if !out.exists() { write_atomic(&out, &b)? }
        else if !n.starts_with(FERMA) { write_atomic(&out, fondi_decisioni(&fs::read_to_string(&out).map_err(|e| e.to_string())?, &b)?.as_bytes())? }
    }
    if let Some(v) = &vecchio {
        for k in ["ricercatore", "congelate", "visti", "osservatori"] { p.remove(k); } // chi codifica qui resta lo stesso
        let mut tutte = v.get("codifiche").and_then(Value::as_object).cloned().unwrap_or_default();
        for (k, x) in p.remove("codifiche").and_then(|c| c.as_object().cloned()).into_iter().flatten() { tutte.entry(k).or_insert(x); }
        codifiche = Some(tutte).filter(|t| !t.is_empty());
    }
    // Di un progetto che c'è già restano le impostazioni più recenti.
    if let Some(v) = &vecchio { if v.get("modificato").and_then(Value::as_str) >= p.get("modificato").and_then(Value::as_str) { p.clear() } }
    p.insert("documenti".into(), Value::Object(out));
    if let Some(c) = codifiche { p.insert("codifiche".into(), Value::Object(c)); }
    Ok(json!({"progetto": aggiorna(dir, &id, p)?, "evidenze": evidenze, "assenti": assenti, "cartella": nuova}))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/test-progetti").join(name);
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn m(v: Value) -> Map<String, Value> { v.as_object().unwrap().clone() }
    fn ev(p: &str, quando: &str) -> Value { json!({"citazione": "Testo «è»", "progetto": p, "idee": ["it-1"], "schema": "sc-1@1", "modificata": quando}) }
    /// Un progetto con due documenti e un'evidenza ciascuno; il primo ha anche un'evidenza di un altro progetto.
    fn prepara(d: &Path) -> (PathBuf, PathBuf, PathBuf) {
        let (dir, fermi) = (d.join("progetti"), d.join("fermi"));
        let docs: Vec<PathBuf> = ["a.pdf", "b.docx"].iter().map(|n| d.join("documenti").join(n)).collect();
        fs::create_dir_all(d.join("documenti")).unwrap();
        for (i, p) in docs.iter().enumerate() {
            fs::write(p, format!("%PDF-{i}")).unwrap();
            ricerca::update(p, m(json!({"documento": {"id": format!("do-{i}"), "versioni": {"x": {"impronta": format!("fp{i}")}}}, "schemi": {"sc-1@1": {"nome": "S"}, "sc-2@1": {}},
                "idee": {"it-1": {"testo": "idea"}, "it-9": {}}, "evidenze": {format!("ev-{i}"): ev("pr-1", "2026-01-01"), format!("ev-altro{i}"): {"progetto": "pr-9", "idee": ["it-9"], "schema": "sc-2@1"}}}))).unwrap();
        }
        fs::create_dir_all(&fermi).unwrap();
        fs::write(word::cached_pdf(&fermi, "fp1"), "pagine").unwrap();
        let x = descrivi(&docs);
        aggiorna(&dir, "pr-1", m(json!({"nome": "Prova: 1", "modificato": "2026-01-01", "documenti": {
            "pd-0": {"path": docs[0], "nome": "a.pdf", "sha256": x[0].sha256, "peso": x[0].peso}, "pd-1": {"path": docs[1], "nome": "b.docx", "sha256": x[1].sha256, "peso": x[1].peso}}}))).unwrap();
        (dir, fermi, d.join("p.postilla-ricerca"))
    }

    #[test]
    fn changes_touch_only_their_fields() {
        let d = tmp("campi");
        aggiorna(&d, "pr-1", m(json!({"nome": "Uno", "documenti": {"a": {"path": "x", "stato": 1}, "b": {}}}))).unwrap();
        let v = aggiorna(&d, "pr-1", m(json!({"descrizione": "d", "documenti": {"a": {"stato": null, "aperto": 2}, "b": null}}))).unwrap();
        assert_eq!((&v["nome"], &v["documenti"]), (&json!("Uno"), &json!({"a": {"path": "x", "aperto": 2}})));
        assert!(aggiorna(&d, "../fuori", Map::new()).is_err());
        fs::write(d.join("pr-2.json"), "{ rotto").unwrap();
        assert!(aggiorna(&d, "pr-2", Map::new()).is_err());
        assert_eq!(elenco(&d).iter().filter(|p| p.get("errore").is_some()).count(), 1);
        elimina(&d, "pr-1").unwrap();
        assert!(d.join("eliminati/pr-1.json").exists());
    }

    #[test]
    fn package_round_trip_with_documents() {
        let d = tmp("pacchetto");
        let (dir, fermi, out) = prepara(&d);
        assert_eq!(esporta(&dir, &fermi, "pr-1", &out, true, false).unwrap(), 0);
        // Un altro PC: niente progetti, niente documenti.
        let (dir2, fermi2, casa) = (d.join("altro/progetti"), d.join("altro/fermi"), d.join("altro/casa"));
        fs::create_dir_all(&casa).unwrap();
        assert_eq!(anteprima(&dir2, &out).unwrap(), json!({"id": "pr-1", "nome": "Prova: 1", "esiste": false, "documenti": 2, "inclusi": 2}));
        let r = importa(&dir2, &fermi2, &out, &casa).unwrap();
        assert_eq!((&r["evidenze"], &r["assenti"]), (&json!(2), &json!(0)));
        let doc = casa.join("Prova- 1/a.pdf");
        assert_eq!(fs::read_to_string(&doc).unwrap(), "%PDF-0");
        assert_eq!(fs::read_to_string(word::cached_pdf(&fermi2, "fp1")).unwrap(), "pagine");
        let e = ricerca::load(&doc).unwrap();
        assert_eq!(e["evidenze"].as_object().unwrap().keys().collect::<Vec<_>>(), ["ev-0"], "le evidenze di altri progetti non escono");
        assert_eq!((e["idee"].as_object().unwrap().len(), e["schemi"].as_object().unwrap().len()), (1, 1));
        assert!(!fs::read_to_string(casa.join("Prova- 1/a.pdf.ricerca.json")).unwrap().contains("test-progetti"));
    }

    #[test]
    fn importing_again_merges_and_the_newest_wins() {
        let d = tmp("unione");
        let (dir, fermi, out) = prepara(&d);
        esporta(&dir, &fermi, "pr-1", &out, false, false).unwrap();
        let doc = d.join("documenti/a.pdf");
        ricerca::update(&doc, m(json!({"evidenze": {"ev-0": {"parafrasi": "dopo", "modificata": "2026-02-01"}, "ev-nuova": ev("pr-1", "2026-02-01")}}))).unwrap();
        aggiorna(&dir, "pr-1", m(json!({"nome": "Nuovo nome", "modificato": "2026-02-01"}))).unwrap();
        let r = importa(&dir, &fermi, &out, &d).unwrap();
        assert_eq!((&r["evidenze"], &r["progetto"]["nome"], &r["cartella"]), (&json!(0), &json!("Nuovo nome"), &Value::Null));
        let e = ricerca::load(&doc).unwrap();
        assert_eq!(e["evidenze"]["ev-0"]["parafrasi"], "dopo");
        assert_eq!(e["evidenze"].as_object().unwrap().len(), 3);
    }

    #[test]
    fn without_documents_evidence_waits_for_them() {
        let d = tmp("senza");
        let (dir, fermi, out) = prepara(&d);
        esporta(&dir, &fermi, "pr-1", &out, false, false).unwrap();
        let (dir2, casa) = (d.join("altro/progetti"), d.join("altro/casa"));
        fs::create_dir_all(casa.join("articoli")).unwrap();
        fs::copy(d.join("documenti/a.pdf"), casa.join("articoli/Altro nome.pdf")).unwrap(); // riconosciuto dal contenuto
        let r = importa(&dir2, &d.join("altro/fermi"), &out, &casa).unwrap();
        assert_eq!((&r["evidenze"], &r["assenti"]), (&json!(2), &json!(1)));
        assert_eq!(ricerca::load(&casa.join("articoli/Altro nome.pdf")).unwrap()["evidenze"]["ev-0"]["progetto"], "pr-1");
        // Il documento che mancava arriva dopo, altrove: le evidenze lo raggiungono.
        fs::copy(d.join("documenti/b.docx"), casa.join("b.docx")).unwrap();
        let b = &r["progetto"]["documenti"]["pd-1"];
        let manca = Manca { chiave: "pd-1".into(), path: b["path"].as_str().unwrap().into(), sha256: b["sha256"].as_str().unwrap().into(), peso: b["peso"].as_u64().unwrap() };
        assert_eq!(cerca(&[manca], &[casa.clone()], false).unwrap()["pd-1"], casa.join("b.docx"));
        assert_eq!(ricerca::load(&casa.join("b.docx")).unwrap()["evidenze"]["ev-1"]["citazione"], "Testo «è»");
    }

    #[test]
    fn projects_follow_a_renamed_document() {
        let d = tmp("rinomina");
        let (dir, ..) = prepara(&d);
        sposta(&dir, &d.join("documenti/A.PDF"), &d.join("documenti/c.pdf"));
        assert_eq!(elenco(&dir)[0]["documenti"]["pd-0"]["nome"], "c.pdf");
    }

    #[test]
    fn foreign_or_damaged_packages_are_refused() {
        let d = tmp("estraneo");
        let p = d.join("x.postilla-ricerca");
        fs::write(&p, "non è uno zip").unwrap();
        assert!(importa(&d, &d, &p, &d).is_err());
        let mut z = ZipWriter::new(fs::File::create(&p).unwrap());
        z.start_file("progetto.json", SimpleFileOptions::default()).unwrap();
        z.write_all(br#"{"id": "../../x", "documenti": {}}"#).unwrap();
        z.finish().unwrap();
        assert!(importa(&d, &d, &p, &d).is_err());
    }

    #[test]
    fn frozen_sets_never_change_and_travel_with_the_project() {
        let d = tmp("codifiche");
        let (dir, fermi, out) = prepara(&d);
        salva_codifica(&dir, "pr-1", "cod-1", "{\"a\": 1}").unwrap();
        assert!(salva_codifica(&dir, "pr-1", "cod-1", "{}").is_err());
        assert!(salva_codifica(&dir, "pr-1", "../cod-2", "{}").is_err());
        salva_codifica(&dir, "pr-1", "confronto-pd-0", r#"{"legami":{"x":{"esito":"stessa","quando":"2"},"y":{"esito":"stessa","quando":"1"}}}"#).unwrap();
        assert_eq!(leggi_codifiche(&dir, "pr-1", "cod-").unwrap(), [("cod-1".to_string(), "{\"a\": 1}".to_string())]);
        aggiorna(&dir, "pr-1", m(json!({"ricercatore": "R1", "codifiche": {"cod-1": {"versione": 1}}, "congelate": {"R1": {"id": "cod-1"}}}))).unwrap();
        esporta(&dir, &fermi, "pr-1", &out, false, false).unwrap();
        // Su un PC che ha già il progetto: ognuno tiene il suo codice, le codifiche si sommano, le decisioni più recenti vincono.
        aggiorna(&dir, "pr-1", m(json!({"ricercatore": "R2", "modificato": "2020", "codifiche": {"cod-2": {"versione": 1}}, "congelate": null}))).unwrap();
        fs::remove_file(dir.join("pr-1.codifiche/cod-1.json")).unwrap();
        salva_codifica(&dir, "pr-1", "confronto-pd-0", r#"{"legami":{"x":{"esito":"diversa","quando":"1"},"y":{"esito":"diversa","quando":"3"}}}"#).unwrap();
        let p = importa(&dir, &fermi, &out, &d).unwrap()["progetto"].clone();
        assert_eq!((&p["ricercatore"], p["codifiche"].as_object().unwrap().len(), p.get("congelate")), (&json!("R2"), 2, None));
        let c: Value = serde_json::from_str(&leggi_codifiche(&dir, "pr-1", "confronto-").unwrap()[0].1).unwrap();
        assert_eq!((&c["legami"]["x"]["esito"], &c["legami"]["y"]["esito"]), (&json!("stessa"), &json!("diversa")));
        assert_eq!(leggi_codifiche(&dir, "pr-1", "cod-1").unwrap()[0].1, "{\"a\": 1}");
        // Eliminare e annullare.
        elimina(&dir, "pr-1").unwrap();
        assert!(leggi_codifiche(&dir, "pr-1", "").unwrap().is_empty());
        aggiorna(&dir, "pr-1", m(json!({"nome": "Di nuovo"}))).unwrap();
        assert_eq!(leggi_codifiche(&dir, "pr-1", "").unwrap().len(), 2);
        togli_codifica(&dir, "pr-1", "cod-1").unwrap();
    }

    #[test]
    fn the_copy_for_another_researcher_reveals_nothing() {
        let d = tmp("per-altri");
        let (dir, fermi, out) = prepara(&d);
        ricerca::update(&d.join("documenti/a.pdf"), m(json!({"codifica": {"pr-1@R1": {"stato": "vuoto"}, "pr-1": {}, "pr-10": {}}, "storia": {"st-1": {"progetto": "pr-1"}}, "appunti": {"R1": {"testo": "mio"}}}))).unwrap();
        aggiorna(&dir, "pr-1", m(json!({"ricercatore": "R1", "indipendente": true, "schema": {"nome": "S"}, "codifiche": {"cod-1": {}}, "documenti": {"pd-0": {"aperto": "x"}}}))).unwrap();
        salva_codifica(&dir, "pr-1", "cod-1", "{}").unwrap();
        let dentro = solo(&ricerca::load(&d.join("documenti/a.pdf")).unwrap(), "pr-1");
        assert_eq!((dentro["codifica"].as_object().unwrap().len(), dentro["storia"].as_object().unwrap().len()), (2, 1));
        assert_eq!(dentro["appunti"]["R1"]["testo"], "mio", "la copia completa porta anche gli appunti");
        esporta(&dir, &fermi, "pr-1", &out, true, true).unwrap();
        let (mut z, p) = apri(&out).unwrap();
        assert_eq!((p.get("ricercatore"), p.get("codifiche"), &p["indipendente"], &p["schema"]["nome"], p["documenti"]["pd-0"].get("aperto")), (None, None, &json!(true), &json!("S"), None));
        assert!(!z.file_names().flatten().any(|n| n.starts_with("codifiche/")));
        let e: Value = serde_json::from_slice(&entra(&mut z, "evidenze/pd-0.json").unwrap()).unwrap();
        assert_eq!((&e["evidenze"], &e["idee"], &e["codifica"], &e["storia"], &e["documento"]["id"]), (&json!({}), &json!({}), &json!({}), &json!({}), &json!("do-0")));
        assert_eq!(e["appunti"], json!({}), "gli appunti personali non vanno a un altro ricercatore");
    }
}
