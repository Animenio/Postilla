//! Cartelle dei cloud presenti sul PC o sul Mac (Google Drive, OneDrive, Dropbox, iCloud e gli altri registrati nel sistema).
//! Postilla ci salva un file come in qualsiasi cartella: al caricamento pensa il programma del cloud.

use serde::Serialize;
use serde_json::Value;
use std::{fs, path::{Path, PathBuf}};

#[derive(Serialize, Debug, PartialEq)]
pub struct Cloud { pub nome: String, pub cartella: PathBuf }

/// Ciò che si legge dal PC, separato dalla scelta per poterla provare.
#[derive(Default)]
struct Pc {
    home: PathBuf,
    /// Etichetta e radice dei dischi: Google Drive si presenta come un disco.
    dischi: Vec<(String, PathBuf)>,
    /// Nome e cartella dei cloud registrati in Windows o presenti in `CloudStorage` sul Mac.
    registrati: Vec<(String, PathBuf)>,
    /// `info.json` di Dropbox.
    dropbox: Value,
    onedrive: Vec<PathBuf>,
}

/// «Il mio Drive» dentro `d`, nella lingua del programma di Google.
fn mio_drive(d: &Path) -> Option<PathBuf> {
    ["Il mio Drive", "My Drive", "Mi unidad", "Meu Drive", "O meu disco", "Mon Drive", "Meine Ablage", "我的云端硬盘", "マイドライブ", "내 드라이브"].iter().map(|n| d.join(n)).find(|p| p.is_dir())
}

fn scegli(pc: Pc) -> Vec<Cloud> {
    let mut l: Vec<(String, PathBuf)> = vec![];
    for (etichetta, radice) in &pc.dischi {
        if etichetta.contains("Google Drive") {
            l.push(("Google Drive".into(), mio_drive(radice).unwrap_or_else(|| radice.clone())));
        }
    }
    l.extend(mio_drive(&pc.home).map(|p| ("Google Drive".into(), p)));
    for (k, nome) in [("personal", "Dropbox"), ("business", "Dropbox (lavoro)")] {
        l.extend(pc.dropbox[k]["path"].as_str().map(|p| (nome.into(), p.into())));
    }
    l.push(("iCloud Drive".into(), pc.home.join("iCloudDrive")));
    l.extend(pc.registrati);
    l.extend(pc.onedrive.into_iter().map(|p| ("OneDrive".into(), p)));
    // La stessa cartella può arrivare da più parti: vale il primo nome.
    let (mut viste, mut out) = (vec![], vec![]);
    for (nome, cartella) in l {
        if !cartella.is_dir() { continue }
        let vera = cartella.canonicalize().unwrap_or_else(|_| cartella.clone());
        if !viste.contains(&vera) {
            viste.push(vera);
            out.push(Cloud { nome, cartella });
        }
    }
    out
}

/// Sul Mac ogni cloud ha una cartella in `~/Library/CloudStorage`, con il nome del programma e dell'account: «GoogleDrive-io@esempio.it».
fn del_mac(home: &Path) -> Vec<(String, PathBuf)> {
    let libreria = home.join("Library");
    let mut l: Vec<_> = fs::read_dir(libreria.join("CloudStorage")).into_iter().flatten().flatten()
        .map(|e| (e.file_name().to_string_lossy().into_owned(), e.path()))
        .filter(|(n, _)| !n.starts_with('.')).collect();
    l.sort();
    let mut l: Vec<_> = l.into_iter().map(|(n, p)| match n.split('-').next().unwrap_or_default() {
        "GoogleDrive" => ("Google Drive".to_string(), mio_drive(&p).unwrap_or(p)),
        "ProtonDrive" => ("Proton Drive".to_string(), p),
        programma => (programma.to_string(), p),
    }).collect();
    l.push(("iCloud Drive".into(), libreria.join("Mobile Documents/com~apple~CloudDocs")));
    l
}

pub fn folders(home: &Path) -> Vec<Cloud> {
    let var = |k| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
    let dropbox = ["LOCALAPPDATA", "APPDATA"].into_iter().filter_map(var).map(|d| d.join("Dropbox/info.json")).chain([home.join(".dropbox/info.json")])
        .find_map(|p| serde_json::from_slice(&fs::read(p).ok()?).ok())
        .unwrap_or_default();
    scegli(Pc {
        home: home.into(),
        dischi: windows_pc::dischi(),
        registrati: if cfg!(target_os = "macos") { del_mac(home) } else { windows_pc::registrati() },
        dropbox,
        onedrive: ["OneDriveConsumer", "OneDriveCommercial", "OneDrive"].into_iter().filter_map(var).collect(),
    })
}

#[cfg(not(windows))]
mod windows_pc {
    use std::path::PathBuf;
    pub fn dischi() -> Vec<(String, PathBuf)> { vec![] }
    pub fn registrati() -> Vec<(String, PathBuf)> { vec![] }
}

#[cfg(windows)]
mod windows_pc {
    use std::path::PathBuf;
    use windows::{core::{HSTRING, PWSTR}, Win32::{Foundation::ERROR_SUCCESS, Storage::FileSystem::*, System::Registry::*}};

    fn testo(b: &[u16]) -> String {
        String::from_utf16_lossy(&b[..b.iter().position(|c| *c == 0).unwrap_or(b.len())])
    }

    pub fn dischi() -> Vec<(String, PathBuf)> {
        let presenti = unsafe { GetLogicalDrives() };
        (0..26u8).filter(|i| presenti >> i & 1 == 1).filter_map(|i| {
            let radice = format!("{}:\\", (b'A' + i) as char);
            let r = HSTRING::from(&radice);
            // Un disco di rete scollegato (4) o un lettore vuoto (5) farebbero solo aspettare.
            if matches!(unsafe { GetDriveTypeW(&r) }, 4 | 5) { return None }
            let mut nome = [0u16; 261];
            unsafe { GetVolumeInformationW(&r, Some(&mut nome), None, None, None, None) }.ok()?;
            Some((testo(&nome), radice.into()))
        }).collect()
    }

    /// Chiave del registro aperta in sola lettura.
    struct Chiave(HKEY);
    impl Drop for Chiave {
        fn drop(&mut self) { unsafe { let _ = RegCloseKey(self.0); } }
    }
    impl Chiave {
        fn apri(da: HKEY, nome: &str) -> Option<Self> {
            let mut k = HKEY::default();
            (unsafe { RegOpenKeyExW(da, &HSTRING::from(nome), None, KEY_READ, &mut k) } == ERROR_SUCCESS).then_some(Self(k))
        }
        fn figlie(&self) -> Vec<String> {
            (0..).map_while(|i| {
                let mut b = [0u16; 256];
                let mut n = b.len() as u32;
                (unsafe { RegEnumKeyExW(self.0, i, Some(PWSTR(b.as_mut_ptr())), &mut n, None, None, None, None) } == ERROR_SUCCESS)
                    .then(|| testo(&b))
            }).collect()
        }
        fn valori(&self) -> Vec<String> {
            (0..).map_while(|i| {
                let mut b = [0u16; 1024];
                let mut n = b.len() as u32;
                (unsafe { RegEnumValueW(self.0, i, Some(PWSTR(b.as_mut_ptr())), &mut n, None, None, None, None) } == ERROR_SUCCESS)
                    .then(|| testo(&b))
            }).collect()
        }
        fn leggi(&self, valore: &str) -> Option<String> {
            let mut b = vec![0u16; 2048];
            let mut n = (b.len() * 2) as u32;
            let e = unsafe { RegGetValueW(self.0, None, &HSTRING::from(valore), RRF_RT_REG_SZ, None, Some(b.as_mut_ptr().cast()), Some(&mut n)) };
            (e == ERROR_SUCCESS).then(|| testo(&b)).filter(|s| !s.is_empty())
        }
    }

    /// Qui si registrano i cloud che compaiono in Esplora file. Le cartelle degli altri utenti non si aprono e cadono dopo.
    pub fn registrati() -> Vec<(String, PathBuf)> {
        let Some(k) = Chiave::apri(HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\SyncRootManager") else { return vec![] };
        let mut out = vec![];
        for id in k.figlie() {
            let sigla = id.split('!').next().unwrap_or_default().to_string();
            if sigla.to_lowercase().contains("photo") { continue } // le foto di iCloud non sono un posto per documenti
            let Some(c) = Chiave::apri(k.0, &id) else { continue };
            // Il nome può essere un rimando a una risorsa (`@programma.dll,-1`): allora vale la sigla.
            let nome = c.leggi("DisplayNameResource").filter(|n| !n.starts_with('@')).unwrap_or(sigla);
            let Some(u) = Chiave::apri(c.0, "UserSyncRoots") else { continue };
            out.extend(u.valori().iter().filter_map(|v| u.leggi(v)).map(|p| (nome.clone(), p.into())));
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn finds_each_cloud_once() {
        let d = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/test-note/cloud");
        let _ = fs::remove_dir_all(&d);
        for p in ["g/Il mio Drive", "g/Drive condivisi", "h", "usb", "io/iCloudDrive", "io/OneDrive", "io/Dropbox", "io/Nextcloud"] {
            fs::create_dir_all(d.join(p)).unwrap();
        }
        let l = scegli(Pc {
            home: d.join("io"),
            dischi: vec![("Google Drive".into(), d.join("g")), ("io@esempio.it - Google Drive".into(), d.join("h")), ("Chiavetta".into(), d.join("usb"))],
            registrati: vec![("OneDrive - Personal".into(), d.join("io/OneDrive")), ("Dropbox".into(), d.join("io/Dropbox")),
                ("Nextcloud".into(), d.join("io/Nextcloud")), ("Di un altro utente".into(), d.join("non-esiste"))],
            dropbox: json!({ "personal": { "path": d.join("io/Dropbox") } }),
            onedrive: vec![d.join("io/OneDrive")],
        });
        let l: Vec<_> = l.iter().map(|c| (c.nome.as_str(), c.cartella.strip_prefix(&d).unwrap().to_string_lossy().replace('\\', "/"))).collect();
        let atteso = [("Google Drive", "g/Il mio Drive"), ("Google Drive", "h"), ("Dropbox", "io/Dropbox"),
            ("iCloud Drive", "io/iCloudDrive"), ("OneDrive - Personal", "io/OneDrive"), ("Nextcloud", "io/Nextcloud")];
        assert_eq!(l, atteso.map(|(n, p)| (n, p.to_string())));
    }

    #[test]
    fn finds_the_clouds_of_a_mac() {
        let d = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/test-note/cloud-mac");
        let _ = fs::remove_dir_all(&d);
        for p in ["CloudStorage/GoogleDrive-io@esempio.it/Mi unidad", "CloudStorage/GoogleDrive-io@esempio.it/Unidades compartidas",
            "CloudStorage/OneDrive-Personal", "CloudStorage/Dropbox", "Mobile Documents/com~apple~CloudDocs"] {
            fs::create_dir_all(d.join("Library").join(p)).unwrap();
        }
        let l = scegli(Pc { home: d.clone(), registrati: del_mac(&d), ..Default::default() });
        let l: Vec<_> = l.iter().map(|c| (c.nome.as_str(), c.cartella.strip_prefix(d.join("Library")).unwrap().to_string_lossy().replace('\\', "/"))).collect();
        let atteso = [("Dropbox", "CloudStorage/Dropbox"), ("Google Drive", "CloudStorage/GoogleDrive-io@esempio.it/Mi unidad"),
            ("OneDrive", "CloudStorage/OneDrive-Personal"), ("iCloud Drive", "Mobile Documents/com~apple~CloudDocs")];
        assert_eq!(l, atteso.map(|(n, p)| (n, p.to_string())));
        assert!(scegli(Pc { registrati: del_mac(&d.join("nessuno")), ..Default::default() }).is_empty());
    }

    #[test]
    fn no_cloud_is_not_an_error() {
        assert!(scegli(Pc::default()).is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn reads_the_drives_of_this_pc() {
        assert!(windows_pc::dischi().iter().any(|(_, r)| r.is_dir()), "almeno il disco di sistema");
        windows_pc::registrati(); // può essere vuoto, ma non deve bloccarsi
    }
}
