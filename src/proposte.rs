//! Le evidenze che l'utente chiede alla sua AI: la richiesta, con il testo e le categorie scelti da lui, e le proposte in attesa.
//! Un file per documento nella cartella dei dati. Diventano evidenze solo quando l'utente le accetta (`ui/chiedi.js`):
//! fino ad allora non stanno accanto al documento e non entrano in dataset ed esportazioni.

use crate::{appstate, store, text};
use serde_json::{json, Map, Value};
use std::{fs, path::{Path, PathBuf}};

/// Caratteri di testo letti dall'AI in una volta.
const PARTE: usize = 30_000;
pub const CITAZIONE_MAX: usize = 3000;
const TESTO_MAX: usize = 2000;
/// Proposte in attesa su un documento: oltre, nessuno le guarderebbe una per una.
const PROPOSTE_MAX: usize = 300;

fn file(dati: &Path, doc: &Path) -> PathBuf {
    dati.join("richieste-ai").join(appstate::sha256(doc.to_string_lossy().to_lowercase().replace('/', "\\").as_bytes()) + ".json")
}

/// { richiesta, proposte, finita }, o null.
pub fn load(dati: &Path, doc: &Path) -> Value {
    appstate::load(&file(dati, doc))
}

/// Ciò che serve all'interfaccia: senza il testo, che ha già.
pub fn senza_testo(mut v: Value) -> Value {
    if let Some(r) = v["richiesta"].as_object_mut() { r.remove("testo"); }
    v
}

/// `cambi`: «richiesta» e «finita» si sostituiscono, «proposte» si uniscono per id. Un valore nullo toglie. Quando non resta nulla il file sparisce.
pub fn cambia(dati: &Path, doc: &Path, cambi: impl FnOnce(&Value) -> Result<Map<String, Value>, String>) -> Result<Value, String> {
    let _g = store::turno();
    let p = file(dati, doc);
    let mut v = match appstate::load(&p) { v @ Value::Object(_) => v, _ => json!({}) };
    let mut cambi = cambi(&v)?;
    let f = v.as_object_mut().ok_or("Dati non validi")?;
    if let Some(Value::Object(voci)) = cambi.remove("proposte") {
        appstate::unisci_voci(f.entry("proposte").or_insert_with(|| json!({})).as_object_mut().ok_or("Dati non validi")?, voci);
    }
    cambi.retain(|k, _| matches!(&**k, "richiesta" | "finita"));
    appstate::unisci(f, cambi);
    if f.get("richiesta").is_none() && f.get("proposte").and_then(Value::as_object).is_none_or(Map::is_empty) {
        if p.exists() { fs::remove_file(&p).map_err(|e| format!("Non riesco a eliminare la richiesta: {e}"))? }
        return Ok(Value::Null);
    }
    appstate::save(&p, &v)?;
    Ok(v)
}

/// La richiesta come la legge l'AI, a parti se il testo è lungo.
pub fn leggi(v: &Value, documento: &str, da: usize) -> Result<Value, String> {
    let r = &v["richiesta"];
    let testo: Vec<char> = r["testo"].as_str().unwrap_or("").chars().collect();
    if da >= testo.len() { return Err(format!("'da' è oltre la fine del testo, che ha {} caratteri.", testo.len())) }
    let mut a = (da + PARTE).min(testo.len());
    // Si taglia a fine riga, così nessuna parola resta a metà.
    if a < testo.len() { a = testo[da..a].iter().rposition(|c| *c == '\n').map_or(a, |i| da + i + 1); }
    let categorie: Vec<Value> = r["categorie"].as_array().into_iter().flatten().map(|c| {
        let mut o = json!({ "nome": c["nome"] });
        for k in ["definizione", "sotto"] {
            if c[k].as_str().is_some_and(|s| !s.is_empty()) || c[k].as_array().is_some_and(|l| !l.is_empty()) { o[if k == "sotto" { "sottocategorie" } else { k }] = c[k].clone(); }
        }
        o
    }).collect();
    let mut out = json!({ "documento": documento, "categorie": categorie, "testo": testo[da..a].iter().collect::<String>() });
    if let Some(i) = r["indicazioni"].as_str().filter(|s| !s.is_empty()) { out["indicazioni"] = i.into() }
    if a < testo.len() { out["continua"] = format!("Il testo ha {} caratteri: per la parte seguente richiama leggi_richiesta con da = {a}.", testo.len()).into() }
    Ok(out)
}

/// Quante volte `ago` compare in `testo`, fino a due.
fn quante(testo: &[char], ago: &[char]) -> usize {
    testo.windows(ago.len()).filter(|w| *w == ago).take(2).count()
}

/// Controlla ogni proposta: la citazione deve stare alla lettera, e una volta sola, nel testo offerto dall'utente.
/// Restituisce le voci da aggiungere e, per le altre, il perché. Le stesse regole valgono in `ui/proposte.js`.
fn verifica(v: &Value, a: &Value, quando: u64) -> Result<(Map<String, Value>, Vec<Value>), String> {
    let r = &v["richiesta"];
    let testo = text::norm(r["testo"].as_str().unwrap_or(""));
    let categorie = r["categorie"].as_array().cloned().unwrap_or_default();
    let chiave = |s: &str| text::norm(s).into_iter().collect::<String>();
    let nomi = categorie.iter().filter_map(|c| c["nome"].as_str()).map(|n| format!("«{n}»")).collect::<Vec<_>>().join(", ");
    let vuote = Map::new();
    let gia = v["proposte"].as_object().unwrap_or(&vuote);
    let mut viste: Vec<(String, String)> = gia.values().map(|p| (chiave(p["citazione"].as_str().unwrap_or("")), p["categoria"].as_str().unwrap_or("").into())).collect();
    let (mut buone, mut no) = (Map::new(), vec![]);
    let modello: String = a["modello"].as_str().unwrap_or("").trim().chars().take(80).collect();
    for p in a["proposte"].as_array().ok_or("Manca 'proposte': l'elenco dei passaggi, anche vuoto.")? {
        let s = |k: &str| p[k].as_str().unwrap_or("").trim().to_string();
        let citazione = s("citazione");
        let mut via = |perche: String| no.push(json!({ "citazione": citazione.chars().take(120).collect::<String>(), "perche": perche }));
        let ago = text::norm(&citazione);
        if ago.is_empty() { via("Manca la citazione.".into()); continue }
        if citazione.chars().count() > CITAZIONE_MAX { via(format!("Supera i {CITAZIONE_MAX} caratteri: cita solo il passaggio che serve.")); continue }
        let c = chiave(&s("categoria"));
        let Some(c) = categorie.iter().find(|x| !c.is_empty() && ["nome", "codice"].iter().any(|k| chiave(x[k].as_str().unwrap_or("")) == c)) else { via(format!("Categoria non prevista. Quelle richieste sono: {nomi}.")); continue };
        match quante(&testo, &ago) {
            0 => { via("Non è nel testo alla lettera: copiala esattamente, senza puntini e senza unire passaggi lontani.".into()); continue }
            2 => { via("Compare più volte: allungala finché è unica.".into()); continue }
            _ => {}
        }
        let id = c["id"].as_str().unwrap_or("").to_string();
        let k = (ago.into_iter().collect::<String>(), id.clone());
        if viste.contains(&k) { via("È già tra le proposte.".into()); continue }
        if viste.len() >= PROPOSTE_MAX { via(format!("Ci sono già {PROPOSTE_MAX} proposte da guardare: fermati qui.")); continue }
        viste.push(k);
        let mut voce = json!({ "citazione": citazione, "categoria": id, "quando": quando });
        let sotto = s("sottocategoria");
        if let Some(x) = c["sotto"].as_array().into_iter().flatten().find(|x| !sotto.is_empty() && chiave(x.as_str().unwrap_or("")) == chiave(&sotto)) { voce["sottocategoria"] = x.clone() }
        for (k, x) in [("parafrasi", s("parafrasi")), ("motivo", s("motivo")), ("modello", modello.clone())] {
            if !x.is_empty() { voce[k] = x.chars().take(TESTO_MAX).collect::<String>().into() }
        }
        buone.insert(nuovo_id(), voce);
    }
    Ok((buone, no))
}

pub fn adesso() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// Come `nuovoId` dell'interfaccia: unico, e in ordine di tempo.
fn nuovo_id() -> String {
    use std::sync::atomic::{AtomicU32, Ordering};
    static N: AtomicU32 = AtomicU32::new(0);
    format!("pa-{:x}-{:x}-{:04x}", adesso(), std::process::id(), N.fetch_add(1, Ordering::Relaxed))
}

/// Le proposte dell'AI collegata. `adesso`: millisecondi dal 1970, per la provenienza.
pub fn proponi(dati: &Path, doc: &Path, a: &Value, adesso: u64) -> Result<Value, String> {
    let (mut accolte, mut no) = (0, vec![]);
    let v = cambia(dati, doc, |v| {
        if !v["richiesta"].is_object() { return Err("L'utente ha ritirato la richiesta: non serve altro.".into()) }
        let (buone, altre) = verifica(v, a, adesso)?;
        (accolte, no) = (buone.len(), altre);
        let mut c = Map::from_iter([("proposte".to_string(), Value::Object(buone))]);
        // Finché qualcosa va corretto l'AI non ha finito.
        if a["finito"] == true && no.is_empty() { c.insert("finita".into(), adesso.into()); }
        Ok(c)
    })?;
    let mut out = json!({ "accolte": accolte, "in_attesa": v["proposte"].as_object().map_or(0, Map::len) });
    if !no.is_empty() { out["non_accolte"] = no.into(); out["poi"] = "Correggi le non accolte e proponile di nuovo, oppure richiama con proposte vuote e finito = true.".into() }
    else if a["finito"] == true { out["poi"] = "L'utente le vede in Postilla, segnate sul testo, e decide quali accettare.".into() }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scena(nome: &str, testo: &str) -> (PathBuf, PathBuf) {
        let d = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/test-proposte").join(nome);
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        let doc = d.join("A.pdf");
        let r = json!({ "id": "ri-1", "testo": testo, "indicazioni": "solo i principali", "categorie": [{ "id": "c1", "nome": "Gap", "codice": "GAP", "definizione": "Ciò che manca", "sotto": ["Teorico", "Empirico"] }, { "id": "c2", "nome": "Limitazione", "codice": "LIM", "sotto": [] }] });
        cambia(&d, &doc, |_| Ok(Map::from_iter([("richiesta".into(), r)]))).unwrap();
        (d, doc)
    }

    #[test]
    fn only_verbatim_and_unique_quotes_enter() {
        let (d, doc) = scena("citazioni", "Nessuno studio ha misu-\nrato l'efficacia. Il campione è piccolo.\nI dati mancano. Altrove i dati mancano.");
        let r = proponi(&d, &doc, &json!({ "modello": "Prova 1", "finito": true, "proposte": [
            { "citazione": "Nessuno studio ha misurato l’efficacia", "categoria": "gap", "sottocategoria": "empirico", "parafrasi": "Manca una misura", "motivo": "Lo dichiara" },
            { "citazione": "Il campione è piccolo.", "categoria": "LIM" },
            { "citazione": "Il campione è minuscolo.", "categoria": "Limitazione" },
            { "citazione": "Nessuno studio … piccolo", "categoria": "Gap" },
            { "citazione": "i dati mancano", "categoria": "Gap" },
            { "citazione": "Il campione è piccolo", "categoria": "Teoria" },
            { "citazione": "", "categoria": "Gap" },
        ] }), 1).unwrap();
        assert_eq!((&r["accolte"], r["non_accolte"].as_array().unwrap().len()), (&json!(2), 5));
        let v = load(&d, &doc);
        assert!(v["finita"].is_null(), "con qualcosa da correggere non ha finito");
        let p = v["proposte"].as_object().unwrap().values().find(|p| p["categoria"] == "c1").unwrap();
        assert_eq!((&p["sottocategoria"], &p["modello"], &p["motivo"]), (&json!("Empirico"), &json!("Prova 1"), &json!("Lo dichiara")));
        let r = proponi(&d, &doc, &json!({ "proposte": [{ "citazione": "il campione è piccolo.", "categoria": "Limitazione" }] }), 2).unwrap();
        assert!(r["accolte"] == 0 && r["non_accolte"][0]["perche"].as_str().unwrap().contains("già"));
        proponi(&d, &doc, &json!({ "proposte": [], "finito": true }), 3).unwrap();
        assert_eq!(load(&d, &doc)["finita"], 3);
    }

    #[test]
    fn long_text_is_read_in_parts_without_losing_anything() {
        let testo = (0..4000).map(|i| format!("riga è {i} del testo")).collect::<Vec<_>>().join("\n");
        let (d, doc) = scena("parti", &testo);
        let v = load(&d, &doc);
        let (mut da, mut letto) = (0, String::new());
        loop {
            let r = leggi(&v, "A.pdf", da).unwrap();
            assert!(r["categorie"][0].get("id").is_none() && r["categorie"][0]["sottocategorie"][0] == "Teorico" && r["categorie"][1].get("sottocategorie").is_none());
            letto += r["testo"].as_str().unwrap();
            da = letto.chars().count();
            if r.get("continua").is_none() { break }
        }
        assert_eq!(letto, testo);
        assert!(leggi(&v, "A.pdf", da).is_err());
        assert!(senza_testo(v)["richiesta"].get("testo").is_none());
    }

    #[test]
    fn nothing_remains_when_the_user_is_done() {
        let (d, doc) = scena("fine", "Il campione è piccolo.");
        assert!(file(&d, &d.join("a.PDF")).exists(), "maiuscole e minuscole non contano");
        proponi(&d, &doc, &json!({ "proposte": [{ "citazione": "Il campione è piccolo", "categoria": "Gap" }] }), 1).unwrap();
        let id = load(&d, &doc)["proposte"].as_object().unwrap().keys().next().unwrap().clone();
        cambia(&d, &doc, |_| Ok(Map::from_iter([("richiesta".into(), Value::Null)]))).unwrap();
        assert!(proponi(&d, &doc, &json!({ "proposte": [] }), 1).is_err(), "richiesta ritirata");
        assert!(load(&d, &doc)["proposte"].get(&id).is_some(), "ciò che è arrivato resta");
        cambia(&d, &doc, |_| Ok(Map::from_iter([("proposte".into(), json!({ id: null }))]))).unwrap();
        assert!(!file(&d, &doc).exists());
    }
}
