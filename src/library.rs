//! Elenco dei documenti nelle cartelle scelte dall'utente. Legge solo nomi, date e dimensioni,
//! mai il contenuto: così non scarica nemmeno i file che OneDrive tiene solo online.

use serde::Serialize;
use std::{collections::HashSet, fs, path::{Path, PathBuf}};

const MAX: usize = 50_000;

#[derive(Serialize, Debug)]
pub struct Entry { pub path: PathBuf, pub nome: String, pub mtime: u64 }

fn skip_dir(name: &str) -> bool {
    name.starts_with(['.', '$', '~']) || name.ends_with(".app") || name.ends_with(".photoslibrary") // sul Mac sono cartelle
        || ["node_modules", "target", "appdata", "__pycache__", "site-packages", "windows"]
            .contains(&&*name.to_lowercase())
}

pub fn scan(roots: &[PathBuf]) -> Vec<Entry> {
    let mut out = vec![];
    let mut seen = HashSet::new();
    let mut stack: Vec<(PathBuf, u8)> = roots.iter().map(|r| (r.clone(), 0)).collect();
    while let Some((dir, depth)) = stack.pop() {
        // Cartelle scelte una dentro l'altra: ognuna si legge una volta sola.
        if !seen.insert(dir.to_string_lossy().to_lowercase()) { continue }
        let Ok(list) = fs::read_dir(&dir) else { continue };
        for e in list.flatten() {
            let Ok(kind) = e.file_type() else { continue };
            let nome = e.file_name().to_string_lossy().into_owned();
            if kind.is_dir() {
                // La Libreria di un utente del Mac contiene i dati dei programmi, non documenti.
                if cfg!(target_os = "macos") && nome == "Library" && dir.parent().is_some_and(|p| p == Path::new("/Users")) { continue }
                if depth < 14 && !skip_dir(&nome) { stack.push((e.path(), depth + 1)) }
            } else if kind.is_file() && !nome.starts_with("~$") && crate::supported(Path::new(&nome)) {
                let path = e.path();
                let mtime = crate::mtime(&path);
                out.push(Entry { path, nome, mtime });
                if out.len() >= MAX { break }
            }
        }
        if out.len() >= MAX { break }
    }
    out.sort_by_key(|e| std::cmp::Reverse(e.mtime));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_only_documents_once() {
        let d = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/test-note/libreria");
        let _ = fs::remove_dir_all(&d);
        for p in ["a/tesi.docx", "a/~$tesi.docx", "a/foto.png", "node_modules/x.pdf", ".git/y.pdf", "a/b/art.PDF"] {
            let p = d.join(p);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(p, "").unwrap();
        }
        let mut n: Vec<_> = scan(&[d.clone(), d.join("a")]).into_iter().map(|e| e.nome).collect();
        n.sort();
        assert_eq!(n, ["art.PDF", "tesi.docx"]);
    }
}
