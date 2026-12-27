//! Stato dell'app (ultimo documento, posizione, bozza, preferenze): un JSON deciso dall'interfaccia,
//! scritto in modo atomico così sopravvive anche a una chiusura improvvisa.

use serde_json::Value;
use std::{fs, path::Path, sync::Mutex};

static LOCK: Mutex<()> = Mutex::new(());

pub fn write_atomic(path: &Path, data: &[u8]) -> Result<(), String> {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    path.parent()
        .map_or(Ok(()), fs::create_dir_all)
        .and_then(|_| fs::write(&tmp, data))
        .and_then(|_| fs::rename(&tmp, path))
        .map_err(|e| format!("Non riesco a scrivere {}: {e}", path.display()))
}

pub fn load(path: &Path) -> Value {
    fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
}

pub fn save(path: &Path, state: &Value) -> Result<(), String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    write_atomic(path, state.to_string().as_bytes())
}
