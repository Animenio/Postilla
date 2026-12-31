//! Conversione dei documenti Word in PDF con il Word installato.
//! Lavora su una copia temporanea: l'originale non viene mai aperto da Word.

use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::{Duration, Instant},
};

const SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$w = $null
try {
  $w = New-Object -ComObject Word.Application
  $w.Visible = $false
  $w.DisplayAlerts = 0
  $w.AutomationSecurity = 3
  # La password fittizia evita che Word apra una richiesta invisibile sui file protetti.
  $d = $w.Documents.Open($env:POSTILLA_IN, $false, $true, $false, 'postilla')
  $d.ExportAsFixedFormat($env:POSTILLA_OUT, 17, $false, 0, 0, 1, 1, 0, $false, $true, 1)
  $d.Close([ref]0)
} catch {
  [Console]::Out.Write($_.Exception.Message); exit 1
} finally {
  if ($w) { $w.Quit([ref]0) }
}
"#;

/// Impronta FNV-1a a 64 bit: serve a riconoscere le versioni, non a proteggerle.
pub fn fingerprint(bytes: &[u8]) -> String {
    let h = bytes.iter().fold(0xcbf29ce484222325u64, |h, b| {
        (h ^ *b as u64).wrapping_mul(0x100000001b3)
    });
    format!("{h:016x}")
}

pub fn cached_pdf(cache: &Path, fp: &str) -> PathBuf {
    cache.join(format!("{fp}.pdf"))
}

/// Restituisce il PDF di `doc`, convertendolo solo se questa versione non è già in cache.
pub fn to_pdf(doc: &Path, bytes: &[u8], fp: &str, cache: &Path) -> Result<PathBuf, String> {
    let out = cached_pdf(cache, fp);
    if out.exists() {
        return Ok(out);
    }
    fs::create_dir_all(cache).map_err(|e| e.to_string())?;
    prune(cache);
    // Lo scambio con Word passa dalla cartella temporanea, visibile a tutti i processi.
    let ext = doc.extension().unwrap_or_default().to_string_lossy();
    let base = std::env::temp_dir().join(format!("postilla-{}-{fp}", std::process::id()));
    let (input, pdf) = (base.with_extension(&*ext), base.with_extension("pdf"));
    let res = fs::write(&input, bytes)
        .map_err(|e| e.to_string())
        .and_then(|_| run_word(&input, &pdf))
        .and_then(|_| {
            let part = out.with_extension("part");
            fs::copy(&pdf, &part)
                .and_then(|_| fs::rename(&part, &out))
                .map_err(|e| format!("Word non ha prodotto il PDF: {e}"))
        });
    let _ = fs::remove_file(&input);
    let _ = fs::remove_file(&pdf);
    res?;
    Ok(out)
}

fn run_word(input: &Path, output: &Path) -> Result<(), String> {
    if !cfg!(windows) {
        return Err("Sul Mac Postilla apre solo PDF, per ora: da Word salva questo documento come PDF e apri quello.".into());
    }
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", SCRIPT])
        .env("POSTILLA_IN", input)
        .env("POSTILLA_OUT", output)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let mut child = cmd.spawn().map_err(|e| format!("Non riesco ad avviare la conversione: {e}"))?;
    let start = Instant::now();
    let status = loop {
        if let Some(s) = child.try_wait().map_err(|e| e.to_string())? {
            break s;
        }
        if start.elapsed() > Duration::from_secs(180) {
            let _ = child.kill();
            return Err("Word non ha risposto entro 3 minuti. Controlla in Gestione attività \
                        che non sia rimasto un Word nascosto.".into());
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    if status.success() {
        return Ok(());
    }
    let mut msg = String::new();
    if let Some(mut o) = child.stdout.take() {
        let _ = o.read_to_string(&mut msg);
    }
    Err(format!("Word non riesce ad aprire il documento: {}", msg.trim()))
}

/// Toglie dalla cache tutte le copie, tranne quella con l'impronta `tieni`. Restituisce i byte liberati.
pub fn svuota(cache: &Path, tieni: Option<&str>) -> u64 {
    let Ok(dir) = fs::read_dir(cache) else { return 0 };
    dir.flatten().map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "pdf" || x == "part") && p.file_stem().and_then(|s| s.to_str()) != tieni)
        .map(|p| { let n = fs::metadata(&p).map_or(0, |m| m.len()); if fs::remove_file(&p).is_ok() { n } else { 0 } }).sum()
}

/// Elimina dalla cache i PDF creati più di 30 giorni fa.
fn prune(cache: &Path) {
    let Ok(dir) = fs::read_dir(cache) else { return };
    for e in dir.flatten() {
        let old = e.metadata().and_then(|m| m.modified()).ok()
            .and_then(|t| t.elapsed().ok())
            .is_some_and(|a| a > Duration::from_secs(30 * 86400));
        if old {
            let _ = fs::remove_file(e.path());
        }
    }
}
