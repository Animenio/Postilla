//! Modelli di traduzione di Firefox (Mozilla, MPL-2.0): catalogo, scaricamento verificato, lettura.
//! La traduzione avviene nell'interfaccia, sul PC: qui si contatta Mozilla solo per i modelli.

use crate::appstate::write_atomic;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{collections::BTreeMap, fs, io::Read, path::{Path, PathBuf}, time::Duration};

const RECORDS: &str = "https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/translations-models-v2/records";
const FILES: &str = "https://firefox-settings-attachments.cdn.mozilla.net/";
const TYPES: [&str; 5] = ["model", "lex", "vocab", "srcvocab", "trgvocab"];

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    file_type: String,
    source_language: String,
    target_language: String,
    version: String,
    #[serde(default)]
    architecture: String,
    #[serde(default, rename = "filter_expression")]
    filter: String,
    decompressed_hash: String,
    attachment: Attachment,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
struct Attachment { hash: String, size: u64, location: String }

/// Una direzione di traduzione, per l'interfaccia.
#[derive(Serialize, Debug, PartialEq)]
pub struct Pair { da: String, a: String, byte: u64, pronta: bool }

fn pair_dir(root: &Path, from: &str, to: &str) -> Result<PathBuf, String> {
    let ok = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if ok(from) && ok(to) { Ok(root.join(format!("{from}_{to}"))) } else { Err("Lingua non valida".into()) }
}

fn ready(root: &Path, from: &str, to: &str) -> bool {
    pair_dir(root, from, to).is_ok_and(|d| d.join("completo").exists())
}

fn version(v: &str) -> Vec<u32> {
    v.split('.').map(|p| p.chars().take_while(char::is_ascii_digit).collect::<String>().parse().unwrap_or(0)).collect()
}

/// Per ogni direzione tiene i file della versione stabile più recente, di una sola architettura.
fn choose(records: Vec<Record>) -> BTreeMap<(String, String), Vec<Record>> {
    let mut groups: BTreeMap<(String, String), BTreeMap<(Vec<u32>, String), Vec<Record>>> = BTreeMap::new();
    for r in records {
        // I filtri sul canale marcano i modelli di prova; quello su Android la variante per telefoni.
        if r.filter.contains("channel") || r.filter.contains("== 'Android'") || !TYPES.contains(&&*r.file_type) { continue }
        groups.entry((r.source_language.clone(), r.target_language.clone())).or_default()
            .entry((version(&r.version), r.architecture.clone())).or_default().push(r);
    }
    groups.into_iter().filter_map(|(k, v)| {
        let has = |g: &[Record], t: &str| g.iter().filter(|r| r.file_type == t).count() == 1;
        v.into_values().rev()
            .find(|g| has(g, "model") && (has(g, "vocab") || has(g, "srcvocab") && has(g, "trgvocab")))
            .map(|g| (k, g))
    }).collect()
}

/// Scarica con tre tentativi: un'interruzione momentanea della rete non deve fermare tutto.
fn get(url: &str, limit: u64) -> Result<Vec<u8>, String> {
    let mut last = get_once(url, limit);
    for pause in [1, 3] {
        if last.is_ok() { break }
        std::thread::sleep(Duration::from_secs(pause));
        last = get_once(url, limit);
    }
    last
}

fn get_once(url: &str, limit: u64) -> Result<Vec<u8>, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(15)))
        .timeout_global(Some(Duration::from_secs(600)))
        .build().into();
    let mut res = agent.get(url).call().map_err(|e| format!("Non riesco a contattare Mozilla: {e}"))?;
    res.body_mut().with_config().limit(limit).read_to_vec().map_err(|e| format!("Scaricamento interrotto: {e}"))
}

fn records(root: &Path) -> Result<BTreeMap<(String, String), Vec<Record>>, String> {
    #[derive(Deserialize)]
    struct List { data: Vec<serde_json::Value> }
    let file = root.join("catalogo.json");
    let fresh = fs::metadata(&file).and_then(|m| m.modified()).ok()
        .and_then(|t| t.elapsed().ok()).is_some_and(|a| a < Duration::from_secs(7 * 86400));
    let cached = || fs::read(&file).ok().and_then(|b| serde_json::from_slice::<Vec<Record>>(&b).ok());
    if let (true, Some(r)) = (fresh, cached()) { return Ok(choose(r)) }
    match get(RECORDS, 20 << 20) {
        Ok(b) => {
            let l: List = serde_json::from_slice(&b).map_err(|e| format!("Catalogo di Mozilla non leggibile: {e}"))?;
            let r: Vec<Record> = l.data.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect();
            write_atomic(&file, &serde_json::to_vec(&r).map_err(|e| e.to_string())?)?;
            Ok(choose(r))
        }
        // Senza rete resta valido il catalogo già scaricato.
        Err(e) => cached().map(choose).ok_or(e),
    }
}

pub fn catalog(root: &Path) -> Result<Vec<Pair>, String> {
    Ok(records(root)?.into_iter().map(|((da, a), g)| Pair {
        byte: g.iter().map(|r| r.attachment.size).sum(), pronta: ready(root, &da, &a), da, a,
    }).collect())
}

fn sha(b: &[u8]) -> String {
    Sha256::digest(b).iter().map(|b| format!("{b:02x}")).collect()
}

pub fn install(root: &Path, from: &str, to: &str) -> Result<(), String> {
    if ready(root, from, to) { return Ok(()) }
    let dir = pair_dir(root, from, to)?;
    let group = records(root)?.remove(&(from.into(), to.into())).ok_or("Lingua non disponibile")?;
    for r in &group {
        let file = dir.join(&r.file_type);
        if fs::read(&file).is_ok_and(|b| sha(&b) == r.decompressed_hash) { continue }
        let packed = get(&format!("{FILES}{}", r.attachment.location), r.attachment.size + 1024)?;
        if sha(&packed) != r.attachment.hash { return Err("File scaricato non integro: riprova.".into()) }
        let mut data = vec![];
        ruzstd::decoding::StreamingDecoder::new(&packed[..]).map_err(|e| e.to_string())?
            .read_to_end(&mut data).map_err(|e| e.to_string())?;
        if sha(&data) != r.decompressed_hash { return Err("File decompresso non integro: riprova.".into()) }
        write_atomic(&file, &data)?;
    }
    write_atomic(&dir.join("completo"), group[0].version.as_bytes())
}

/// I file di un modello in un solo blocco: intestazione JSON (lunghezza u32 LE), poi i contenuti.
pub fn read(root: &Path, from: &str, to: &str) -> Result<Vec<u8>, String> {
    let dir = pair_dir(root, from, to)?;
    if !ready(root, from, to) { return Err("Modello non installato".into()) }
    let files: Vec<(&str, Vec<u8>)> = TYPES.iter()
        .filter_map(|t| fs::read(dir.join(t)).ok().map(|b| (*t, b))).collect();
    let head = serde_json::to_vec(&files.iter().map(|(t, b)| (t, b.len())).collect::<Vec<_>>()).map_err(|e| e.to_string())?;
    let mut out = (head.len() as u32).to_le_bytes().to_vec();
    out.extend(head);
    files.into_iter().for_each(|(_, b)| out.extend(b));
    Ok(out)
}

/// Lingua del testo come codice a due lettere, solo se il riconoscimento è affidabile.
pub fn detect(text: &str) -> Option<&'static str> {
    use whatlang::Lang::*;
    let i = whatlang::detect(text).filter(|i| i.is_reliable())?;
    Some(match i.lang() {
        Eng => "en", Ita => "it", Fra => "fr", Deu => "de", Spa => "es", Por => "pt", Nld => "nl", Rus => "ru",
        Ukr => "uk", Pol => "pl", Ces => "cs", Slk => "sk", Slv => "sl", Hrv => "hr", Srp => "sr", Bul => "bg",
        Ron => "ro", Hun => "hu", Ell => "el", Tur => "tr", Swe => "sv", Dan => "da", Nob => "nb", Fin => "fi",
        Est => "et", Lav => "lv", Lit => "lt", Cat => "ca", Ara => "ar", Heb => "he", Pes => "fa", Hin => "hi",
        Ben => "bn", Jpn => "ja", Kor => "ko", Cmn => "zh-Hans", Ind => "id", Vie => "vi", Tam => "ta", Tel => "te",
        Kan => "kn", Mal => "ml", Mar => "mr", Guj => "gu", Tha => "th", Urd => "ur", Aze => "az", Bel => "be",
        Afr => "af", _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rec(t: &str, v: &str, arch: &str, filter: &str) -> Record {
        Record { file_type: t.into(), source_language: "en".into(), target_language: "it".into(), version: v.into(),
            architecture: arch.into(), filter: filter.into(), decompressed_hash: String::new(),
            attachment: Attachment { hash: String::new(), size: 1, location: String::new() } }
    }

    #[test]
    fn picks_latest_complete_stable_set() {
        let g = choose(vec![
            rec("model", "2.1", "base", ""), rec("vocab", "2.1", "base", ""),
            rec("model", "10.0", "base", ""), rec("vocab", "10.0", "base", ""),
            rec("model", "11.0", "base", ""), // incompleto
            rec("model", "12.0", "tiny", "env.channel == 'nightly'"), rec("vocab", "12.0", "tiny", "env.channel == 'nightly'"),
        ]);
        let v = &g[&("en".to_string(), "it".to_string())];
        assert_eq!((v.len(), &*v[0].version), (2, "10.0"));
    }

    #[test]
    fn language_and_paths() {
        assert_eq!(detect("The results of this study show that the method is robust across several conditions."), Some("en"));
        assert_eq!(detect("I risultati di questo studio mostrano che il metodo è solido in condizioni diverse."), Some("it"));
        assert!(pair_dir(Path::new("x"), "..", "it").is_err());
    }
}
