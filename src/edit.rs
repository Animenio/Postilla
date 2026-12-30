//! Scrive nel documento il testo modificato dall'utente. Il contenuto nuovo lo prepara l'interfaccia
//! (ui/modifica-pdf.js, ui/modifica-word.js); qui si controlla solo di non cancellare modifiche altrui.

use crate::word::fingerprint;
use std::{fs, path::Path};

pub fn base64(s: &str) -> Option<Vec<u8>> {
    let s = s.trim_end_matches('=').as_bytes();
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    for q in s.chunks(4) {
        let mut n = 0u32;
        for c in q {
            n = n << 6 | match c {
                b'A'..=b'Z' => c - b'A', b'a'..=b'z' => c - b'a' + 26, b'0'..=b'9' => c - b'0' + 52, b'+' => 62, b'/' => 63,
                _ => return None,
            } as u32;
        }
        match q.len() {
            4 => out.extend([(n >> 16) as u8, (n >> 8) as u8, n as u8]),
            3 => out.extend([(n >> 10) as u8, (n >> 2) as u8]),
            2 => out.push((n >> 4) as u8),
            _ => return None,
        }
    }
    Some(out)
}

/// Sostituisce il documento, solo se è ancora quello con questa impronta; restituisce l'impronta nuova.
pub fn write(doc: &Path, impronta: &str, data: &[u8]) -> Result<String, String> {
    let ora = fs::read(doc).map_err(|e| format!("Non riesco a leggere {}: {e}", doc.display()))?;
    if fingerprint(&ora) != impronta {
        return Err("Il documento è cambiato nel frattempo: aspetta che si aggiorni e riprova.".into());
    }
    if !(data.starts_with(b"%PDF-") || data.starts_with(b"PK\x03\x04")) || data.starts_with(b"%PDF-") != ora[..ora.len().min(1024)].windows(5).any(|w| w == b"%PDF-") {
        return Err("Modifica non riuscita: il documento non è stato toccato.".into());
    }
    let mut tmp = doc.as_os_str().to_owned();
    tmp.push(".tmp");
    fs::write(&tmp, data).and_then(|_| fs::rename(&tmp, doc)).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        match e.raw_os_error() {
            Some(5 | 32 | 33) => "Il file è aperto in un altro programma, per esempio Word, o è di sola lettura: chiudilo lì e riprova.".to_string(),
            _ => format!("Non riesco a scrivere {}: {e}", doc.display()),
        }
    })?;
    Ok(fingerprint(data))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_matches_the_browser() {
        for (a, b) in [("", ""), ("TQ==", "M"), ("TWE=", "Ma"), ("TWFu", "Man"), ("UG9zdGlsbGE=", "Postilla")] {
            assert_eq!(base64(a).unwrap(), b.as_bytes());
        }
        assert_eq!(base64("/+8A").unwrap(), [0xff, 0xef, 0]);
        assert!(base64("a").is_none() && base64("a*==").is_none());
    }

    #[test]
    fn never_overwrites_someone_elses_changes() {
        let d = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/test-modifica");
        fs::create_dir_all(&d).unwrap();
        let doc = d.join("a.pdf");
        fs::write(&doc, "%PDF-1 uno").unwrap();
        let fp = fingerprint(b"%PDF-1 uno");
        let new = write(&doc, &fp, b"%PDF-1 due").unwrap();
        assert_eq!(new, fingerprint(b"%PDF-1 due"));
        assert!(write(&doc, &fp, b"%PDF-1 tre").is_err(), "impronta vecchia");
        assert!(write(&doc, &new, b"").is_err() && write(&doc, &new, b"PK\x03\x04").is_err(), "contenuto sbagliato");
        assert_eq!(fs::read(&doc).unwrap(), b"%PDF-1 due");
        assert!(!d.join("a.pdf.tmp").exists());
    }
}
