//! Commenti già presenti in un file Word: letti come note, senza modificare il documento.

use crate::{store::{Note, NoteFile}, word::fingerprint};
use quick_xml::{events::{BytesStart, Event}, Reader};
use serde_json::{json, Value};
use std::{collections::HashMap, io::Read};

/// Correggi, dubbio, domanda e risposta nei commenti scritti da Postilla: le stesse di ui/lingue.js, una riga per lingua.
pub const VOCI: [[&str; 4]; 9] = [
    ["Correggi", "Non chiaro", "Domanda", "Risposta"],
    ["Fix", "Unclear", "Question", "Reply"],
    ["Corregir", "No está claro", "Pregunta", "Respuesta"],
    ["Corrigir", "Não está claro", "Pergunta", "Resposta"],
    ["Corriger", "Pas clair", "Question", "Réponse"],
    ["Korrigieren", "Unklar", "Frage", "Antwort"],
    ["修改", "不清楚", "问题", "回复"],
    ["修正", "不明瞭", "質問", "返答"],
    ["수정", "불명확", "질문", "답변"],
];

pub struct Comment {
    pub id: String,
    pub autore: String,
    data: String,
    testo: String,
    /// `w14:paraId` dell'ultimo paragrafo: lega risposte e stato "risolto".
    pub para: Option<String>,
}

#[derive(Default)]
pub struct Thread { pub padre: Option<String>, risolto: bool }

pub fn attr(e: &BytesStart, name: &str) -> Option<String> {
    let v = e.try_get_attribute(name).ok()??.value.to_string();
    Some(quick_xml::escape::unescape(&v).map(|s| s.into_owned()).unwrap_or(v))
}

fn text(xml: &str) -> String {
    quick_xml::escape::unescape(xml).map(|s| s.into_owned()).unwrap_or_else(|_| xml.into())
}

/// Legge i commenti di `comments.xml`, nell'ordine del file.
pub fn parse(xml: &str) -> Result<Vec<Comment>, String> {
    let mut out: Vec<Comment> = vec![];
    let (mut r, mut start) = (Reader::from_str(xml), None);
    loop {
        let before = r.buffer_position() as usize;
        let ev = r.read_event().map_err(|e| format!("comments.xml non valido: {e}"))?;
        let after = r.buffer_position() as usize;
        match ev {
            Event::Eof => break,
            Event::Start(e) | Event::Empty(e) => match (e.name().as_ref(), out.last_mut()) {
                ("w:comment", _) => out.push(Comment {
                    id: attr(&e, "w:id").unwrap_or_default(),
                    autore: attr(&e, "w:author").unwrap_or_default().trim().into(),
                    data: attr(&e, "w:date").unwrap_or_default(),
                    testo: String::new(),
                    para: None,
                }),
                ("w:p", Some(c)) => {
                    if !c.testo.is_empty() { c.testo.push('\n') }
                    c.para = attr(&e, "w14:paraId");
                }
                ("w:br" | "w:cr", Some(c)) => c.testo.push('\n'),
                ("w:tab", Some(c)) => c.testo.push(' '),
                ("w:t", Some(_)) => start = Some(after),
                _ => {}
            },
            Event::End(e) if e.name().as_ref() == "w:t" => if let (Some(s), Some(c)) = (start.take(), out.last_mut()) {
                c.testo += &text(&xml[s..before]);
            },
            _ => {}
        }
    }
    for c in &mut out { c.testo = c.testo.trim().into() }
    Ok(out)
}

/// `commentsExtended.xml`: paraId -> commento a cui risponde e stato.
pub fn threads(xml: &str) -> HashMap<String, Thread> {
    let (mut out, mut r) = (HashMap::new(), Reader::from_str(xml));
    while let Ok(ev) = r.read_event() {
        match ev {
            Event::Eof => break,
            Event::Start(e) | Event::Empty(e) if e.name().as_ref() == "w15:commentEx" => {
                if let Some(p) = attr(&e, "w15:paraId") {
                    let risolto = matches!(attr(&e, "w15:done").as_deref(), Some("1" | "true"));
                    out.insert(p, Thread { padre: attr(&e, "w15:paraIdParent"), risolto });
                }
            }
            _ => {}
        }
    }
    out
}

/// Riconosce un commento anche se Word ne cambia il numero.
pub fn key(c: &Comment) -> String {
    fingerprint(format!("{}\n{}\n{}", c.autore, c.data, c.testo).as_bytes())
}

/// Testo leggibile del documento e punti (in caratteri) in cui i commenti iniziano, finiscono e sono richiamati.
#[derive(Default)]
struct Anchors { text: Vec<char>, start: HashMap<String, usize>, end: HashMap<String, usize>, at: HashMap<String, usize> }

fn anchors(xml: &str) -> Result<Anchors, String> {
    let mut a = Anchors::default();
    let (mut r, mut start, mut skip) = (Reader::from_str(xml), None, 0usize);
    loop {
        let before = r.buffer_position() as usize;
        let ev = r.read_event().map_err(|e| format!("document.xml non valido: {e}"))?;
        let after = r.buffer_position() as usize;
        let empty = matches!(ev, Event::Empty(_));
        match ev {
            Event::Eof => return Ok(a),
            Event::Start(e) | Event::Empty(e) => {
                let id = || attr(&e, "w:id").unwrap_or_default();
                match e.name().as_ref() {
                    "w:commentRangeStart" => { a.start.insert(id(), a.text.len()); }
                    "w:commentRangeEnd" => { a.end.insert(id(), a.text.len()); }
                    "w:commentReference" => { a.at.insert(id(), a.text.len()); }
                    "w:txbxContent" | "mc:Fallback" | "w:moveFrom" if !empty => skip += 1,
                    _ if skip > 0 => {}
                    "w:tab" => a.text.push(' '),
                    "w:br" | "w:cr" => a.text.push('\n'),
                    "w:noBreakHyphen" => a.text.push('-'),
                    "w:t" if !empty => start = Some(after),
                    _ => {}
                }
            }
            Event::End(e) => match e.name().as_ref() {
                "w:txbxContent" | "mc:Fallback" | "w:moveFrom" => skip = skip.saturating_sub(1),
                "w:t" => if let Some(s) = start.take() { a.text.extend(text(&xml[s..before]).chars()) },
                "w:p" if skip == 0 => a.text.push('\n'),
                _ => {}
            },
            _ => {}
        }
    }
}

impl Anchors {
    /// Testo commentato con 80 caratteri prima e dopo. Un commento su un solo punto indica le parole vicine.
    fn passage(&self, id: &str) -> (String, String, String) {
        let t = &self.text;
        let Some(&at) = self.at.get(id).or_else(|| self.end.get(id)) else { return Default::default() };
        let (mut i, mut j) = (*self.start.get(id).unwrap_or(&at), *self.end.get(id).unwrap_or(&at));
        let blank = |i: usize, j: usize| i >= j || t[i..j].iter().all(|c| c.is_whitespace());
        if blank(i, j) {
            (i, j) = (at, at);
            while i > 0 && t[i - 1] != '\n' && (at - i < 60 || !t[i - 1].is_whitespace()) { i -= 1 }
            if blank(i, j) {
                while j < t.len() && (t[j] != '\n' || blank(at, j)) && (j - at < 60 || !t[j].is_whitespace()) { j += 1 }
            }
        }
        while i < j && t[i].is_whitespace() { i += 1 }
        while j > i && t[j - 1].is_whitespace() { j -= 1 }
        let line = |a: usize, b: usize| t[a..b].iter().collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
        (t[i..j].iter().collect(), line(i.saturating_sub(80), i), line(j, (j + 80).min(t.len())))
    }
}

/// Le conversazioni del file come note: una per commento, con le risposte in coda al testo.
pub fn read(bytes: &[u8]) -> Result<Vec<Note>, String> {
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(|e| format!("File Word non leggibile: {e}"))?;
    let mut part = |name: &str| {
        let mut s = String::new();
        zip.by_name(name).ok()?.read_to_string(&mut s).ok()?;
        Some(s)
    };
    let Some(xml) = part("word/comments.xml") else { return Ok(vec![]) };
    let all = parse(&xml)?;
    if all.is_empty() { return Ok(vec![]) }
    let th = part("word/commentsExtended.xml").map(|x| threads(&x)).unwrap_or_default();
    let pos = anchors(&part("word/document.xml").ok_or("File Word senza word/document.xml")?)?;
    let info = |c: &Comment| c.para.as_ref().and_then(|p| th.get(p));
    let padre = |c: &Comment| info(c)?.padre.clone().filter(|p| all.iter().any(|o| o.para.as_ref() == Some(p)));

    let mut out: Vec<Note> = vec![];
    for c in all.iter().filter(|c| padre(c).is_none()) {
        // I commenti scritti da Postilla tornano con il loro tipo.
        let (tipo, resto) = VOCI.iter().flat_map(|v| v.iter().zip(["correggi", "dubbio", "domanda"]))
            .find_map(|(p, t)| Some((t, c.testo.strip_prefix('[')?.strip_prefix(p)?.strip_prefix(']')?.trim_start()))).unwrap_or(("", &c.testo));
        let (mut commento, risposta) = match VOCI.iter().find_map(|v| resto.split_once(&format!("\n{}: ", v[3]))).filter(|_| !tipo.is_empty()) {
            Some((a, b)) => (a.to_string(), b.to_string()),
            None => (resto.to_string(), String::new()),
        };
        for r in all.iter().filter(|r| padre(r).is_some() && padre(r) == c.para) {
            commento += &format!("\n↳ {}: {}", r.autore, r.testo);
        }
        let (testo, prima, dopo) = pos.passage(&c.id);
        let risolto = info(c).is_some_and(|t| t.risolto);
        let mut chiave = key(c);
        while out.iter().any(|n| word_key(n) == Some(&chiave)) { chiave.push('+') }
        let mut n = Note {
            tipo: if tipo.is_empty() { "correggi" } else { tipo }.into(),
            stato: if risolto { "risolta" } else { "aperta" }.into(),
            pagina: 1, creata: c.data.clone(), commento, risposta, testo, prima, dopo,
            ..Default::default()
        };
        n.extra.insert("autore".into(), if c.autore.is_empty() { "Autore sconosciuto".into() } else { c.autore.clone().into() });
        n.extra.insert("word".into(), json!({ "chiave": chiave, "commento": n.commento, "testo": n.testo, "risolto": risolto }));
        out.push(n);
    }
    Ok(out)
}

pub fn word_key(n: &Note) -> Option<&str> {
    n.extra.get("word")?.get("chiave")?.as_str()
}

/// Aggiunge le conversazioni nuove e aggiorna quelle cambiate in Word. Restituisce (nuove, cambiate).
/// Quelle che l'utente ha eliminato da Postilla non tornano.
pub fn merge(file: &mut NoteFile, found: Vec<Note>) -> (usize, usize) {
    let mut seen: Vec<String> = file.extra.get("word").and_then(|v| serde_json::from_value(v.clone()).ok()).unwrap_or_default();
    let (mut new, mut changed) = (0, 0);
    for f in found {
        let k = word_key(&f).unwrap_or_default().to_string();
        if let Some(n) = file.note.iter_mut().find(|n| word_key(n) == Some(&k)) {
            let (old, now) = (n.extra["word"].clone(), f.extra["word"].clone());
            if old == now { continue }
            if old["testo"] != now["testo"] {
                (n.testo, n.prima, n.dopo, n.impronta) = (f.testo, f.prima, f.dopo, String::new());
            }
            if old["commento"] != now["commento"] { n.commento = f.commento }
            if old["risolto"] != now["risolto"] { n.stato = f.stato }
            n.extra.insert("word".into(), now);
            changed += 1;
        } else if !seen.contains(&k) {
            seen.push(k);
            crate::store::add(file, f);
            new += 1;
        }
    }
    if new > 0 { file.extra.insert("word".into(), Value::from(seen)); }
    (new, changed)
}
