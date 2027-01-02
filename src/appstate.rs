//! Stato dell'app (ultimo documento, posizione, bozza, preferenze): un JSON deciso dall'interfaccia,
//! scritto in modo atomico così sopravvive anche a una chiusura improvvisa.

use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::{fs, path::Path, sync::Mutex};

static LOCK: Mutex<()> = Mutex::new(());

pub fn write_atomic(path: &Path, data: &[u8]) -> Result<(), String> {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    path.parent()
        .map_or(Ok(()), fs::create_dir_all)
        .and_then(|_| match fs::write(&tmp, data) {
            // Chi salva da una finestra del Mac App Store dà il permesso per quel file soltanto, non per uno provvisorio accanto.
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied && crate::accesso::protetta() => fs::write(path, data),
            r => r.and_then(|_| fs::rename(&tmp, path)),
        })
        .map_err(|e| format!("Non riesco a scrivere {}: {e}", path.display()))
}

pub fn load(path: &Path) -> Value {
    fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
}

pub fn save(path: &Path, state: &Value) -> Result<(), String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    write_atomic(path, state.to_string().as_bytes())
}

pub fn sha256(b: &[u8]) -> String {
    Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect()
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
