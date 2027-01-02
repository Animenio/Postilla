//! Collega Postilla alle AI che lavorano sul computer: scrive la voce «postilla» nel file in cui ciascuna tiene i suoi server MCP.
//! Lo fa Postilla, e non l'AI su richiesta, perché la voce dev'essere una sola: se un'altra copia era già collegata si aggiorna quella.
//! Del file si cambia solo quella voce. Se non si riesce a leggerlo non si tocca.

use crate::{accesso, ai, appstate};
use serde::{de, ser::SerializeMap, Deserialize, Serialize};
use serde_json::{json, value::RawValue, Value};
use std::{fs, io::{BufRead, BufReader, Write}, path::{Path, PathBuf}, process::{Command, Stdio}, sync::mpsc, time::Duration};
use toml_edit::{DocumentMut, Item, TableLike};

type Res<T> = Result<T, String>;
const NOME: &str = "postilla";
const DATI: &str = "POSTILLA_DATI";
/// Il primo avvio può essere lento: l'antivirus controlla il programma.
const ATTESA: Duration = Duration::from_secs(15);

/// Come si avvia questa copia di Postilla.
pub struct Questa { pub exe: PathBuf, pub dati: Option<PathBuf> }

/// Una voce di Postilla già presente.
#[derive(Debug, PartialEq)]
struct Voce { nome: String, exe: String, args: Vec<String>, dati: Option<String>, spenta: bool }

#[derive(Serialize)]
pub struct Trovata { id: &'static str, stato: &'static str }

pub const TUTTE: [&str; 3] = ["chatgpt", "claude", "gemini"];

/// Dove ogni AI tiene i suoi server, e ciò che c'è se è installata.
fn posto(id: &str, casa: &Path, var: impl Fn(&str) -> Option<PathBuf>) -> Option<(PathBuf, PathBuf)> {
    Some(match id {
        // L'app ChatGPT, Codex nel terminale e l'estensione per gli editor usano lo stesso file
        "chatgpt" => { let d = var("CODEX_HOME").unwrap_or_else(|| casa.join(".codex")); (d.join("config.toml"), d) }
        "claude" => { let f = var("CLAUDE_CONFIG_DIR").unwrap_or_else(|| casa.into()).join(".claude.json"); (f.clone(), f) }
        "gemini" => { let d = casa.join(".gemini"); (d.join("settings.json"), d) }
        _ => return None,
    })
}

fn qui(id: &str) -> Option<(PathBuf, PathBuf)> {
    let var = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
    posto(id, &var(if cfg!(windows) { "USERPROFILE" } else { "HOME" })?, var)
}

fn nostra(nome: &str, exe: &str) -> bool {
    let file = exe.rsplit(['/', '\\']).next().unwrap_or("").to_lowercase();
    nome.eq_ignore_ascii_case(NOME) || matches!(file.trim_end_matches(".exe"), "postilla" | "postilla-ai")
}

fn uguali(a: &str, b: &Path) -> bool {
    let n = |s: &str| if cfg!(windows) { s.replace('/', "\\").to_lowercase() } else { s.into() };
    n(a) == n(&b.to_string_lossy())
}

/// «libera», «collegata», «altra» (un'altra copia di Postilla) o «rotta» (una copia che non c'è più).
fn stato(voci: &[Voce], q: &Questa) -> &'static str {
    let giusta = |v: &Voce| v.nome == NOME && !v.spenta && uguali(&v.exe, &q.exe) && v.args == ["ai"]
        && match (&v.dati, &q.dati) { (None, None) => true, (Some(a), Some(b)) => uguali(a, b), _ => false };
    // Il comando dello Store non è un file normale: `exists` direbbe che non c'è.
    let sparita = |v: &Voce| { let p = Path::new(&v.exe); p.is_absolute() && fs::symlink_metadata(p).is_err() };
    match voci {
        [] => "libera",
        [v] if giusta(v) => "collegata",
        l if l.iter().all(sparita) => "rotta",
        _ => "altra",
    }
}

// ------------------------------------------------------------ TOML: ChatGPT e Codex

fn testo(t: &dyn TableLike, k: &str) -> String { t.get(k).and_then(Item::as_str).unwrap_or("").into() }

fn voci_toml(d: &DocumentMut) -> Vec<Voce> {
    let Some(s) = d.get("mcp_servers").and_then(Item::as_table_like) else { return vec![] };
    s.iter().filter_map(|(nome, v)| {
        let v = v.as_table_like()?;
        let exe = testo(v, "command");
        nostra(nome, &exe).then(|| Voce { nome: nome.into(), exe,
            args: v.get("args").and_then(Item::as_array).into_iter().flatten().filter_map(|a| a.as_str().map(String::from)).collect(),
            dati: v.get("env").and_then(Item::as_table_like).and_then(|e| e.get(DATI)).and_then(Item::as_str).map(String::from),
            spenta: v.get("enabled").and_then(Item::as_bool) == Some(false) })
    }).collect()
}

/// `q` assente toglie Postilla. Le scelte dell'utente sulla voce, per esempio i permessi degli strumenti, restano.
fn scrivi_toml(d: &mut DocumentMut, q: Option<&Questa>) -> Res<()> {
    let via: Vec<String> = voci_toml(d).into_iter().map(|v| v.nome).filter(|n| q.is_none() || n != NOME).collect();
    if d.get("mcp_servers").is_none() {
        if q.is_none() { return Ok(()) }
        let mut t = toml_edit::Table::new();
        t.set_implicit(true);
        d.insert("mcp_servers", Item::Table(t));
    }
    let s = d.get_mut("mcp_servers").and_then(Item::as_table_like_mut).ok_or("mcp_servers")?;
    for n in via { s.remove(&n); }
    let Some(q) = q else { return Ok(()) };
    if s.get(NOME).and_then(Item::as_table_like).is_none() { s.insert(NOME, toml_edit::table()); }
    let v = s.get_mut(NOME).and_then(Item::as_table_like_mut).ok_or(NOME)?;
    v.insert("command", toml_edit::value(q.exe.to_string_lossy().as_ref()));
    v.insert("args", toml_edit::value(toml_edit::Array::from_iter(["ai"])));
    for k in ["url", "enabled"] { v.remove(k); }
    if let Some(e) = v.get_mut("env").and_then(Item::as_table_like_mut) { e.remove(DATI); }
    if let Some(dati) = &q.dati {
        if v.get("env").and_then(Item::as_table_like).is_none() { v.insert("env", toml_edit::table()); }
        v.get_mut("env").and_then(Item::as_table_like_mut).ok_or("env")?.insert(DATI, toml_edit::value(dati.to_string_lossy().as_ref()));
    } else if v.get("env").and_then(Item::as_table_like).is_some_and(|e| e.is_empty()) { v.remove("env"); }
    Ok(())
}

// ------------------------------------------------------------ JSON: Claude Code e Gemini CLI

/// Un oggetto JSON che conserva l'ordine dei campi e, lettera per lettera, ciò che non si tocca.
#[derive(Default)]
struct Oggetto(Vec<(String, Box<RawValue>)>);

impl<'de> Deserialize<'de> for Oggetto {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V;
        impl<'de> de::Visitor<'de> for V {
            type Value = Oggetto;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result { f.write_str("un oggetto") }
            fn visit_map<A: de::MapAccess<'de>>(self, mut m: A) -> Result<Oggetto, A::Error> {
                let mut o = vec![];
                while let Some(x) = m.next_entry()? { o.push(x) }
                Ok(Oggetto(o))
            }
        }
        d.deserialize_map(V)
    }
}
impl Serialize for Oggetto {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut m = s.serialize_map(Some(self.0.len()))?;
        for (k, v) in &self.0 { m.serialize_entry(k, v)? }
        m.end()
    }
}
impl Oggetto {
    fn leggi(s: &str) -> Res<Self> { serde_json::from_str(s).map_err(|e| e.to_string()) }
    fn get(&self, k: &str) -> Option<&RawValue> { self.0.iter().find(|(n, _)| n == k).map(|(_, v)| &**v) }
    fn metti(&mut self, k: &str, v: &impl Serialize) -> Res<()> {
        // Dentro un altro oggetto le righe rientrano di due spazi; in JSON un a capo non sta mai dentro un testo.
        let s = serde_json::to_string_pretty(v).map_err(|e| e.to_string())?.replace('\n', "\n  ");
        let v = RawValue::from_string(s).map_err(|e| e.to_string())?;
        match self.0.iter_mut().find(|(n, _)| n == k) { Some(x) => x.1 = v, None => self.0.push((k.into(), v)) }
        Ok(())
    }
}

fn server_json(o: &Oggetto) -> Res<Oggetto> {
    // Il rientro in più torna in `metti`.
    o.get("mcpServers").map_or(Ok(Oggetto::default()), |v| Oggetto::leggi(&v.get().replace("\n  ", "\n")))
}

fn voci_json(o: &Oggetto) -> Res<Vec<Voce>> {
    Ok(server_json(o)?.0.iter().filter_map(|(nome, v)| {
        let v: Value = serde_json::from_str(v.get()).ok()?;
        let exe = v["command"].as_str().unwrap_or("").to_string();
        nostra(nome, &exe).then(|| Voce { nome: nome.clone(), exe, args: v["args"].as_array().into_iter().flatten().filter_map(|a| a.as_str().map(String::from)).collect(),
            dati: v["env"][DATI].as_str().map(String::from), spenta: false })
    }).collect())
}

fn scrivi_json(o: &mut Oggetto, q: Option<&Questa>) -> Res<()> {
    let mut s = server_json(o)?;
    let via: Vec<String> = voci_json(o)?.into_iter().map(|v| v.nome).filter(|n| q.is_none() || n != NOME).collect();
    if q.is_none() && via.is_empty() { return Ok(()) }
    s.0.retain(|(n, _)| !via.contains(n));
    if let Some(q) = q {
        let mut v = s.get(NOME).and_then(|v| serde_json::from_str::<Value>(v.get()).ok()).filter(Value::is_object).unwrap_or_else(|| json!({}));
        let c = v.as_object_mut().unwrap();
        for k in ["url", "httpUrl", "type"] { c.remove(k); } // senza tipo è un programma sul computer
        c.insert("command".into(), q.exe.to_string_lossy().into());
        c.insert("args".into(), json!(["ai"]));
        let mut env = c.remove("env").and_then(|e| e.as_object().cloned()).unwrap_or_default();
        env.remove(DATI);
        if let Some(d) = &q.dati { env.insert(DATI.into(), d.to_string_lossy().into()); }
        if !env.is_empty() { c.insert("env".into(), env.into()); }
        s.metti(NOME, &v)?;
    }
    o.metti("mcpServers", &s)
}

// ------------------------------------------------------------ file

fn toml(f: &Path) -> bool { f.extension().is_some_and(|e| e == "toml") }

fn leggi(f: &Path) -> Res<String> {
    match fs::read_to_string(f) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        r => r.map_err(|e| e.to_string()),
    }
}

fn voci(f: &Path) -> Res<Vec<Voce>> {
    let s = leggi(f)?;
    let s = s.trim_start_matches('\u{feff}');
    if toml(f) { s.parse::<DocumentMut>().map(|d| voci_toml(&d)).map_err(|e| e.to_string()) }
    else if s.trim().is_empty() { Ok(vec![]) } else { voci_json(&Oggetto::leggi(s)?) }
}

fn nuovo(toml: bool, s: &str, q: Option<&Questa>) -> Res<String> {
    let s = s.trim_start_matches('\u{feff}');
    if toml {
        let mut d = s.parse::<DocumentMut>().map_err(|e| e.to_string())?;
        scrivi_toml(&mut d, q)?;
        return Ok(d.to_string());
    }
    let mut o = if s.trim().is_empty() { Oggetto::default() } else { Oggetto::leggi(s)? };
    scrivi_json(&mut o, q)?;
    serde_json::to_string_pretty(&o).map(|s| s + "\n").map_err(|e| e.to_string())
}

/// Sostituisce il file in un colpo solo. Dentro possono esserci chiavi private: il file provvisorio ha subito gli stessi permessi.
fn sostituisci(f: &Path, s: &str) -> std::io::Result<()> {
    let f = &fs::canonicalize(f).unwrap_or_else(|_| f.into()); // un collegamento a un altro file resta tale
    let mut tmp = f.as_os_str().to_owned();
    tmp.push(format!(".postilla-{}.tmp", std::process::id()));
    let tmp = PathBuf::from(tmp);
    let r = (|| {
        let mut t = fs::File::create(&tmp)?;
        if let Ok(m) = fs::metadata(f) { fs::set_permissions(&tmp, m.permissions())? }
        t.write_all(s.as_bytes())?;
        t.sync_all()?;
        drop(t);
        fs::rename(&tmp, f)
    })();
    if r.is_err() { let _ = fs::remove_file(&tmp); }
    r
}

fn cambia(f: &Path, q: Option<&Questa>) -> Res<()> {
    for _ in 0..5 {
        let prima = leggi(f).map_err(|e| format!("Non riesco a leggere le impostazioni dell'AI, quindi non le ho cambiate: {e}"))?;
        let dopo = nuovo(toml(f), &prima, q).map_err(|e| format!("Non riesco a leggere le impostazioni dell'AI, quindi non le ho cambiate: {e}"))?;
        if dopo == prima { return Ok(()) }
        // L'AI può essere aperta e scrivere lo stesso file: se è cambiato nel frattempo si ricomincia da quello nuovo.
        if leggi(f).ok().as_ref() != Some(&prima) { continue }
        return sostituisci(f, &dopo).map_err(|e| format!("Non riesco a scrivere le impostazioni dell'AI: {e}"));
    }
    Err("L'AI sta cambiando le sue impostazioni: chiudila e riprova.".into())
}

/// Avvia Postilla come farà l'AI e controlla che risponda.
fn prova(q: &Questa) -> Res<()> {
    let mut c = Command::new(&q.exe);
    c.arg("ai").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    if let Some(d) = &q.dati { c.env(DATI, d); }
    let no = |e: &dyn std::fmt::Display| format!("Il collegamento è scritto, ma Postilla non risponde all'AI: {e}");
    let mut p = c.spawn().map_err(|e| no(&e))?;
    let chiede = json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": { "name": "Postilla", "version": env!("CARGO_PKG_VERSION") } } });
    let scritto = p.stdin.as_mut().map(|i| writeln!(i, "{chiede}").and_then(|_| i.flush()));
    let (di, ode) = mpsc::channel();
    if let Some(o) = p.stdout.take() { std::thread::spawn(move || { let mut r = String::new(); let _ = BufReader::new(o).read_line(&mut r); let _ = di.send(r); }); }
    let r = ode.recv_timeout(ATTESA);
    let _ = p.kill();
    let _ = p.wait();
    if let Some(Err(e)) = scritto { return Err(no(&e)) }
    match r {
        Ok(r) if serde_json::from_str::<Value>(&r).is_ok_and(|v| v["result"]["serverInfo"]["name"] == NOME) => Ok(()),
        Ok(r) => Err(no(&r.trim())),
        Err(_) => Err(no(&"tempo scaduto")),
    }
}

// ------------------------------------------------------------ ciò che usa l'interfaccia

/// Le AI conosciute e come stanno. Nell'area protetta del Mac App Store i loro file non si vedono: elenco vuoto.
pub fn elenco(q: &Questa) -> Vec<Trovata> {
    if accesso::protetta() { return vec![] }
    TUTTE.into_iter().filter_map(|id| {
        let (f, segno) = qui(id)?;
        Some(Trovata { id, stato: if !segno.exists() { "assente" } else { voci(&f).map_or("illeggibile", |v| stato(&v, q)) } })
    }).collect()
}

pub fn aggancia(id: &str, q: &Questa) -> Res<()> {
    let (f, _) = qui(id).ok_or("AI sconosciuta")?;
    cambia(&f, Some(q))?;
    prova(q)?;
    // Se l'AI era aperta può aver rimesso le impostazioni che aveva in memoria.
    if voci(&f).is_ok_and(|v| stato(&v, q) == "collegata") { Ok(()) } else { Err("L'AI sta cambiando le sue impostazioni: chiudila e riprova.".into()) }
}

/// Toglie ogni voce di Postilla. Se non ne resta nessuna, Postilla torna a proporre il collegamento.
pub fn sgancia(id: &str, q: &Questa, dati: &Path) -> Res<()> {
    let (f, _) = qui(id).ok_or("AI sconosciuta")?;
    cambia(&f, None)?;
    if !elenco(q).iter().any(|t| attiva(t.stato)) { let _ = fs::remove_file(dati.join(ai::COLLEGATA)); }
    Ok(())
}

fn attiva(stato: &str) -> bool { matches!(stato, "collegata" | "altra") }

/// Se un'AI si è mai collegata a questi dati, o è pronta a farlo.
pub fn qualcuna(q: &Questa, dati: &Path) -> bool {
    appstate::load(&dati.join(ai::COLLEGATA)).is_object() || elenco(q).iter().any(|t| attiva(t.stato))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn q(exe: &str) -> Questa { Questa { exe: exe.into(), dati: None } }
    fn stato_di(toml: bool, s: &str, q: &Questa) -> &'static str {
        stato(&if toml { voci_toml(&s.parse().unwrap()) } else { voci_json(&Oggetto::leggi(s).unwrap()).unwrap() }, q)
    }

    /// Com'era il file di ChatGPT dopo che l'AI aveva aggiunto Postilla da sola: un'altra copia, una cartella di prova, un doppione.
    const CODEX: &str = r#"# mie impostazioni
model = "gpt" # non toccare
notify = ['C:\x.exe', "turn-ended"]

[mcp_servers.postilla]
command = 'C:\vecchia\postilla.exe'
args = ["ai"]
startup_timeout_sec = 20

[mcp_servers.postilla.env]
POSTILLA_DATI = 'C:\prova'

[mcp_servers.postilla.tools.rispondi]
approval_mode = "approve"

[mcp_servers.Postilla-nuova]
command = 'D:\Scaricati\Postilla.exe'
args = ["ai"]

[mcp_servers.altro]
command = "altro" # resta

[projects.'c:\x']
trust_level = "trusted"
"#;

    #[test]
    fn chatgpt_keeps_a_single_entry_and_everything_else() {
        let io = q(r"C:\nuova\postilla.exe");
        // Una copia è sparita solo se il suo percorso è completo, e quelli di Windows su Mac non lo sono.
        let codex = if cfg!(windows) { CODEX.to_string() } else { CODEX.replace(r"C:\vecchia\", "/vecchia/").replace(r"D:\Scaricati\", "/Scaricati/") };
        assert_eq!(stato_di(true, &codex, &io), "rotta", "nessuna delle due copie c'è ancora");
        let s = nuovo(true, &codex, Some(&io)).unwrap();
        assert_eq!(stato_di(true, &s, &io), "collegata");
        assert_eq!(s.matches("postilla.exe").count(), 1, "{s}");
        assert!(!s.contains("POSTILLA_DATI") && !s.contains("Postilla-nuova") && !s.contains(".env]"), "{s}");
        for resta in ["# mie impostazioni\nmodel = \"gpt\" # non toccare\nnotify = ['C:\\x.exe', \"turn-ended\"]\n", "startup_timeout_sec = 20", "[mcp_servers.postilla.tools.rispondi]\napproval_mode = \"approve\"",
            "[mcp_servers.altro]\ncommand = \"altro\" # resta\n\n[projects.'c:\\x']\ntrust_level = \"trusted\"\n"] { assert!(s.contains(resta), "{resta}\n---\n{s}"); }
        assert_eq!(nuovo(true, &s, Some(&io)).unwrap(), s, "la seconda volta non cambia nulla");
        let via = nuovo(true, &s, None).unwrap();
        assert!(!via.to_lowercase().contains("postilla") && via.contains("[mcp_servers.altro]"), "{via}");
    }

    #[test]
    fn chatgpt_from_scratch_never_captures_general_settings() {
        let io = Questa { exe: r"C:\n\postilla.exe".into(), dati: Some(r"D:\dati".into()) };
        for prima in ["", "model = \"x\"\n", "model = \"x\"\n[features]\na = true\n", "mcp_servers = {}\n"] {
            let s = nuovo(true, prima, Some(&io)).unwrap();
            let d: DocumentMut = s.parse().unwrap();
            assert_eq!(stato_di(true, &s, &io), "collegata", "{s}");
            assert_eq!(d.get("model").is_some(), prima.contains("model"), "{s}");
            assert_eq!(nuovo(true, prima, None).unwrap(), prima, "togliere ciò che non c'è non cambia nulla");
        }
        assert!(nuovo(true, "rotto = = 1", Some(&io)).is_err());
    }

    #[test]
    fn claude_and_gemini_keep_every_other_byte() {
        let prima = "{\n  \"zeta\": 1.50,\n  \"mcpServers\": {\n    \"altro\": {\n      \"b\": 1,\n      \"a\": \"è\\u00e8\"\n    },\n    \"Postilla\": {\n      \"command\": \"x/Postilla.exe\"\n    }\n  },\n  \"alfa\": {\n    \"z\": [],\n    \"a\": 12345678901234567890123\n  }\n}\n";
        let io = Questa { exe: "/n/postilla".into(), dati: Some("/d".into()) };
        let s = nuovo(false, prima, Some(&io)).unwrap();
        assert_eq!(stato_di(false, &s, &io), "collegata");
        assert!(!s.contains("\"Postilla\""));
        for resta in ["{\n  \"zeta\": 1.50,\n  \"mcpServers\": {\n    \"altro\": {\n      \"b\": 1,\n      \"a\": \"è\\u00e8\"\n    },\n    \"postilla\": {\n      ", "\n    }\n  },\n  \"alfa\": {\n    \"z\": [],\n    \"a\": 12345678901234567890123\n  }\n}\n"] { assert!(s.contains(resta), "{s}"); }
        assert_eq!(nuovo(false, &s, Some(&io)).unwrap(), s);
        assert_eq!(nuovo(false, prima, None).unwrap(), prima.replace(",\n    \"Postilla\": {\n      \"command\": \"x/Postilla.exe\"\n    }", ""));
        assert_eq!(stato_di(false, &nuovo(false, "", Some(&io)).unwrap(), &io), "collegata");
        for rotto in ["{ // commento\n}", "[]", "{\"mcpServers\": []}"] { assert!(nuovo(false, rotto, Some(&io)).is_err(), "{rotto}"); }
    }

    #[test]
    fn tells_this_copy_from_another() {
        let me = std::env::current_exe().unwrap();
        let v = |nome: &str, exe: &str, args: &[&str]| Voce { nome: nome.into(), exe: exe.into(), args: args.iter().map(|a| a.to_string()).collect(), dati: None, spenta: false };
        let (io, qui) = (q("/non/esiste/postilla"), me.to_str().unwrap());
        assert_eq!(stato(&[], &io), "libera");
        assert_eq!(stato(&[v(NOME, qui, &["ai"])], &io), "altra");
        let questa = q(qui);
        assert_eq!(stato(&[v(NOME, qui, &["ai"])], &questa), "collegata");
        assert_eq!(stato(&[v(NOME, qui, &["ai"]), v("postilla2", qui, &["ai"])], &questa), "altra", "due voci sono un conflitto");
        assert_eq!(stato(&[v(NOME, qui, &[])], &questa), "altra", "senza «ai» aprirebbe la finestra");
        assert_eq!(stato(&[Voce { spenta: true, ..v(NOME, qui, &["ai"]) }], &questa), "altra");
        assert!(nostra("x", r"C:\a\Postilla-AI.exe") && nostra("POSTILLA", "y") && !nostra("postilla-note", "/bin/node"));
    }

    #[test]
    fn leaves_an_unreadable_file_alone() {
        let d = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/test-collega");
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        let f = d.join("config.toml");
        fs::write(&f, "a = [").unwrap();
        assert!(cambia(&f, Some(&q("x"))).is_err());
        assert_eq!(fs::read_to_string(&f).unwrap(), "a = [");
        fs::write(&f, CODEX).unwrap();
        cambia(&f, Some(&q("x"))).unwrap();
        assert!(voci(&f).unwrap().len() == 1 && fs::read_dir(&d).unwrap().count() == 1, "nessun file provvisorio resta");
        let p = posto("chatgpt", Path::new("/casa"), |k| (k == "CODEX_HOME").then(|| "/altrove".into())).unwrap();
        assert_eq!(p.0, Path::new("/altrove/config.toml"));
        assert_eq!(posto("claude", Path::new("/casa"), |_| None).unwrap().0, Path::new("/casa/.claude.json"));
    }
}
