//! Copia del documento con le note come commenti veri (Word) o annotazioni (PDF).

use crate::{appstate::write_atomic, comments::{self, attr}, ext, store::Note, text::{locate, norm, norm_char}};
use lopdf::{dictionary, Object, StringFormat};
use quick_xml::{events::Event, Reader};
use std::{fs, io::{Read, Write}, path::{Path, PathBuf}};

/// Chi firma i commenti e l'ora locale delle risposte (`2026-12-27T11:30:00`).
#[derive(Clone, Copy)]
pub struct Firma<'a> { pub autore: &'a str, pub ora: &'a str }

fn campo<'a>(n: &'a Note, k: &str) -> &'a str {
    n.extra.get(k).and_then(|v| v.as_str()).unwrap_or("").trim()
}

fn iniziali(s: &str) -> String {
    s.split_whitespace().filter_map(|w| w.chars().next()).take(3).flat_map(char::to_uppercase).collect()
}

fn etichetta(n: &Note, autore: &str) -> String {
    if !campo(n, "autore").is_empty() {
        let mia = risposta(n);
        return if mia.is_empty() { n.commento.clone() } else { format!("{}\n↳ {autore}: {mia}", n.commento) };
    }
    // `voci` la aggiunge l'interfaccia, nella sua lingua (ui/lingue.js); comments.rs le riconosce tutte.
    let voci = n.extra.get("voci").and_then(|v| v.as_array());
    let voce = |i: usize| voci.and_then(|v| v.get(i)?.as_str()).unwrap_or(crate::comments::VOCI[0][i]);
    let tipo = voce(match n.tipo.as_str() { "dubbio" => 1, "domanda" => 2, _ => 0 });
    let mut s = format!("[{tipo}] {}", n.commento);
    if !n.risposta.is_empty() {
        s.push_str(&format!("\n{}: ", voce(3)));
        s.push_str(&n.risposta);
    }
    s
}

/// Cosa rispondere al revisore: l'indicazione dell'utente e ciò che ha fatto l'AI.
fn risposta(n: &Note) -> String {
    [campo(n, "integrazione"), n.risposta.trim()].iter().filter(|s| !s.is_empty()).copied().collect::<Vec<_>>().join("\n")
}

/// Nome proposto in `dir`: `Tesi.docx` -> `Tesi.commentato.docx`, con `parola` nella lingua dell'utente, senza indicare un file esistente.
/// Nei formati in cui non si possono scrivere commenti (.doc, .rtf, .odt) si propone un PDF.
pub fn suggested(doc: &Path, dir: &Path, parola: &str) -> PathBuf {
    let stem = doc.file_stem().unwrap_or_default().to_string_lossy();
    let ext = if ext(doc) == "docx" { "docx" } else { "pdf" };
    (1..)
        .map(|i| match i {
            1 => dir.join(format!("{stem}.{parola}.{ext}")),
            _ => dir.join(format!("{stem}.{parola} ({i}).{ext}")),
        })
        .find(|p| !p.exists())
        .unwrap()
}

/// Salva in `out` una copia con le note come commenti; restituisce gli id di quelle non collocate.
/// `pages` è il PDF mostrato a schermo: il documento stesso o la versione convertita da Word.
pub fn save_as(doc: &Path, pages: &Path, out: &Path, notes: &[Note], firma: Firma) -> Result<Vec<String>, String> {
    let same = |a: &Path, b: &Path| matches!((a.canonicalize(), b.canonicalize()), (Ok(a), Ok(b)) if a == b);
    if same(doc, out) {
        return Err("Scegli un altro nome: il documento originale non viene mai modificato.".into());
    }
    let (from, make): (_, fn(&[u8], &[Note], Firma) -> _) = match &*ext(out) {
        "docx" if ext(doc) == "docx" => (doc, docx),
        "pdf" => (pages, pdf),
        _ => return Err("Questo documento si può salvare con i commenti solo in PDF.".into()),
    };
    let bytes = fs::read(from).map_err(|e| format!("Non riesco a leggere {}: {e}", from.display()))?;
    let (data, missing) = if notes.is_empty() { (bytes, vec![]) } else { make(&bytes, notes, firma)? };
    write_atomic(out, &data)?;
    Ok(missing)
}

// ---------------------------------------------------------------- PDF

fn pdf(bytes: &[u8], notes: &[Note], firma: Firma) -> Result<(Vec<u8>, Vec<String>), String> {
    let mut doc = lopdf::Document::load_mem(bytes).map_err(|e| format!("PDF non leggibile: {e}"))?;
    if doc.is_encrypted() || doc.trailer.has(b"Encrypt") {
        return Err("Il PDF è protetto: non posso aggiungere annotazioni.".into());
    }
    let pages = doc.get_pages();
    let utf16 = |s: &str| {
        let b = [0xFE, 0xFF].into_iter().chain(s.encode_utf16().flat_map(u16::to_be_bytes)).collect();
        Object::String(b, StringFormat::Hexadecimal)
    };
    let mut missing = vec![];
    for n in notes {
        let mut placed = false;
        for a in n.aree.iter().filter(|a| !a.rett.is_empty()) {
            let Some(&page) = pages.get(&a.pagina) else { continue };
            let bb = a.rett.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, r| {
                [b[0].min(r[0]), b[1].min(r[1]), b[2].max(r[2]), b[3].max(r[3])]
            });
            // Le stesse tinte dell'app, schiarite: in un PDF il testo deve restare leggibile sotto.
            let color: [f64; 3] = match n.tipo.as_str() {
                "dubbio" => [0.95, 0.83, 0.46],
                "domanda" => [0.68, 0.83, 0.92],
                _ => [0.82, 0.56, 0.55],
            };
            let mut d = dictionary! {
                "Type" => "Annot",
                "Subtype" => if n.testo.is_empty() { "Square" } else { "Highlight" },
                "Rect" => bb.iter().map(|v| Object::Real(*v as _)).collect::<Vec<_>>(),
                "C" => color.iter().map(|v| Object::Real(*v as _)).collect::<Vec<_>>(),
                "F" => 4,
                "P" => page,
                "T" => utf16(match campo(n, "autore") { "" => firma.autore, a => a }),
                "NM" => utf16(&format!("postilla-{}-{}", n.id, a.pagina)),
                "Contents" => utf16(&etichetta(n, firma.autore)),
            };
            if !n.testo.is_empty() {
                let q = a.rett.iter().flat_map(|r| [r[0], r[3], r[2], r[3], r[0], r[1], r[2], r[1]]);
                d.set("QuadPoints", q.map(|v| Object::Real(v as _)).collect::<Vec<_>>());
            }
            let id = doc.add_object(d);
            let err = |e: lopdf::Error| format!("PDF con struttura non valida: {e}");
            let current = doc.get_dictionary(page).map_err(err)?.get(b"Annots").ok().cloned();
            let mut list = match current {
                Some(Object::Reference(r)) => doc.get_object(r).and_then(Object::as_array).cloned().unwrap_or_default(),
                Some(Object::Array(v)) => v,
                _ => vec![],
            };
            list.push(id.into());
            doc.get_object_mut(page).and_then(Object::as_dict_mut).map_err(err)?.set("Annots", list);
            placed = true;
        }
        if !placed {
            missing.push(n.id.clone());
        }
    }
    let mut out = vec![];
    doc.save_to(&mut out).map_err(|e| e.to_string())?;
    Ok((out, missing))
}

// ---------------------------------------------------------------- DOCX

/// Un `<w:t>` del corpo del documento, con le posizioni in byte nell'XML.
struct T { tag_end: usize, preserve: bool, rpr: String }
/// Un campo Word (es. citazione Zotero): inizio e fine del gruppo di run e relativi paragrafi.
struct Field { start: usize, end: usize, par: (usize, usize) }
/// Un carattere normalizzato, il `<w:t>` a cui appartiene e i byte che occupa.
struct Ch { c: char, t: usize, start: usize, end: usize }

struct Body { ts: Vec<T>, chars: Vec<Ch>, fields: Vec<Field> }

fn scan(xml: &str) -> Result<Body, String> {
    #[derive(Default)]
    struct Run { start: usize, rpr: (usize, usize), begins: Vec<usize>, ends: Vec<usize> }
    let mut b = Body { ts: vec![], chars: vec![], fields: vec![] };
    let mut runs: Vec<Run> = vec![];
    let mut open_fields: Vec<usize> = vec![];
    let (mut par, mut skip) = (0usize, 0usize);
    let mut in_t: Option<usize> = None;
    let mut r = Reader::from_str(xml);
    loop {
        let before = r.buffer_position() as usize;
        let ev = r.read_event().map_err(|e| format!("document.xml non valido: {e}"))?;
        let after = r.buffer_position() as usize;
        let empty = matches!(ev, Event::Empty(_));
        match ev {
            Event::Eof => break,
            Event::Start(e) | Event::Empty(e) => match e.name().as_ref() {
                // Word non ammette commenti nelle caselle di testo; Fallback è un duplicato.
                "w:txbxContent" | "mc:Fallback" if !empty => skip += 1,
                _ if skip > 0 => {}
                "w:p" => par += 1,
                "w:r" if !empty => runs.push(Run { start: before, ..Default::default() }),
                "w:rPr" if !empty => if let Some(r) = runs.last_mut() {
                    if r.rpr.0 == 0 { r.rpr.0 = before }
                },
                "w:fldChar" => {
                    let kind = e.try_get_attribute("w:fldCharType").ok().flatten();
                    match kind.as_ref().map(|a| &*a.value) {
                        Some("begin") => {
                            let start = runs.last().map_or(before, |r| r.start);
                            b.fields.push(Field { start, end: usize::MAX, par: (par, 0) });
                            open_fields.push(b.fields.len() - 1);
                            if let Some(r) = runs.last_mut() { r.begins.push(b.fields.len() - 1) }
                        }
                        Some("end") => if let Some(f) = open_fields.pop() {
                            b.fields[f].par.1 = par;
                            if let Some(r) = runs.last_mut() { r.ends.push(f) }
                        },
                        _ => {}
                    }
                }
                "w:t" if !empty => {
                    let rpr = runs.last().filter(|r| r.rpr.1 > 0)
                        .map_or(String::new(), |r| xml[r.rpr.0..r.rpr.1].to_string());
                    let preserve = xml[before..after].contains("xml:space");
                    b.ts.push(T { tag_end: after - 1, preserve, rpr });
                    in_t = Some(after);
                }
                _ => {}
            },
            Event::End(e) => match e.name().as_ref() {
                "w:txbxContent" | "mc:Fallback" => skip = skip.saturating_sub(1),
                _ if skip > 0 => {}
                "w:rPr" => if let Some(r) = runs.last_mut() {
                    if r.rpr.1 == 0 && r.rpr.0 > 0 { r.rpr.1 = after }
                },
                "w:r" => if let Some(r) = runs.pop() {
                    for f in r.ends { b.fields[f].end = after }
                },
                "w:t" => if let Some(s) = in_t.take() {
                    push_chars(&mut b.chars, xml, s, before, b.ts.len() - 1);
                },
                _ => {}
            },
            _ => {}
        }
    }
    Ok(b)
}

fn push_chars(out: &mut Vec<Ch>, xml: &str, start: usize, end: usize, t: usize) {
    let mut i = start;
    while i < end {
        let c = xml[i..].chars().next().unwrap();
        let (c, len) = match (c, xml[i..end].find(';')) {
            ('&', Some(j)) => {
                let ent = &xml[i + 1..i + j];
                let c = match ent {
                    "amp" => '&', "lt" => '<', "gt" => '>', "quot" => '"', "apos" => '\'',
                    _ => ent.strip_prefix("#x").map(|h| u32::from_str_radix(h, 16))
                        .or_else(|| ent.strip_prefix('#').map(str::parse))
                        .and_then(Result::ok).and_then(char::from_u32).unwrap_or(' '),
                };
                (c, j + 1)
            }
            _ => (c, c.len_utf8()),
        };
        out.extend(norm_char(c).map(|c| Ch { c, t, start: i, end: i + len }));
        i += len;
    }
}

fn esc(s: &str) -> String {
    s.chars()
        .filter(|c| *c >= ' ' || matches!(c, '\n' | '\t'))
        .collect::<String>()
        .replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// Dove inserire i segni di una risposta: dopo l'inizio e dopo il richiamo del commento `id`.
fn marks(xml: &str, id: &str) -> (Option<usize>, Option<usize>) {
    let (mut r, mut start, mut inside, mut end) = (Reader::from_str(xml), None, false, None);
    while let Ok(ev) = r.read_event() {
        let after = r.buffer_position() as usize;
        match ev {
            Event::Eof => break,
            Event::Start(e) | Event::Empty(e) if attr(&e, "w:id").as_deref() == Some(id) => match e.name().as_ref() {
                "w:commentRangeStart" => start = Some(after),
                "w:commentReference" => inside = true,
                _ => {}
            },
            Event::End(e) if inside && e.name().as_ref() == "w:r" => { end = Some(after); break }
            _ => {}
        }
    }
    (start, end)
}

/// Aggiorna o aggiunge una voce di `commentsExtended.xml`.
fn comment_ex(xml: &mut String, para: &str, parent: Option<&str>, done: bool) {
    let parent = parent.map_or(String::new(), |p| format!(" w15:paraIdParent=\"{p}\""));
    let entry = format!("<w15:commentEx w15:paraId=\"{para}\"{parent} w15:done=\"{}\"/>", done as u8);
    let mut r = Reader::from_str(xml);
    let mut old = None;
    loop {
        let before = r.buffer_position() as usize;
        match r.read_event() {
            Ok(Event::Empty(e)) if e.name().as_ref() == "w15:commentEx" && attr(&e, "w15:paraId").as_deref() == Some(para) => {
                old = Some(before..r.buffer_position() as usize);
                break;
            }
            Ok(Event::Eof) | Err(_) => break,
            _ => {}
        }
    }
    match old {
        Some(at) => xml.replace_range(at, &entry),
        None => if let Some(at) = xml.rfind("</w15:commentsEx>") { xml.insert_str(at, &entry) },
    }
}

fn docx(bytes: &[u8], notes: &[Note], firma: Firma) -> Result<(Vec<u8>, Vec<String>), String> {
    let bad = |e: zip::result::ZipError| format!("File Word non leggibile: {e}");
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(bad)?;
    let mut part = |name: &str| -> Option<String> {
        let mut s = String::new();
        zip.by_name(name).ok()?.read_to_string(&mut s).ok()?;
        Some(s)
    };
    let mut xml = part("word/document.xml").ok_or("File Word senza word/document.xml")?;
    let mut rels = part("word/_rels/document.xml.rels").ok_or("File Word senza relazioni")?;
    let mut types = part("[Content_Types].xml").ok_or("File Word senza [Content_Types].xml")?;
    let existing = part("word/comments.xml");
    let had_ex = part("word/commentsExtended.xml");
    let mut ex = had_ex.clone().filter(|x| x.contains("</w15:commentsEx>")).unwrap_or_else(|| "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w15:commentsEx xmlns:w15=\"http://schemas.microsoft.com/office/word/2012/wordml\"></w15:commentsEx>".into());
    let mut ex_changed = false;
    let old = existing.as_deref().map(comments::parse).transpose()?.unwrap_or_default();
    let th = comments::threads(&ex);
    let (autore, sigla) = (esc(firma.autore), esc(&iniziali(firma.autore)));
    let paras = |s: &str, para: Option<&str>| -> String {
        let l: Vec<_> = s.lines().collect();
        l.iter().enumerate().map(|(i, t)| {
            let id = para.filter(|_| i + 1 == l.len()).map_or(String::new(), |p| format!(" w14:paraId=\"{p}\""));
            format!("<w:p{id}><w:r><w:t xml:space=\"preserve\">{}</w:t></w:r></w:p>", esc(t))
        }).collect()
    };
    let when = |d: &str| if d.len() >= 19 { format!(" w:date=\"{}Z\"", esc(&d[..19])) } else { String::new() };

    let body = scan(&xml)?;
    let hay: Vec<char> = body.chars.iter().map(|c| c.c).collect();
    let mut next_id = existing.as_deref().map_or(0, max_comment_id);
    let (mut missing, mut comments) = (vec![], String::new());
    // (posizione, 0 = fine / 1 = inizio, testo da inserire)
    let mut ins: Vec<(usize, u8, String)> = vec![];

    for n in notes {
        if let Some(k) = comments::word_key(n) {
            // Il commento del revisore è già nel file: si aggiungono solo la risposta e lo stato.
            let reply = risposta(n);
            if let Some(c) = old.iter().find(|c| comments::key(c) == k.trim_end_matches('+')) {
                match &c.para {
                    Some(p) => {
                        comment_ex(&mut ex, p, None, n.stato == "risolta");
                        ex_changed = true;
                        if reply.is_empty() { continue }
                        // In coda alle risposte già presenti.
                        let last = old.iter().rfind(|o| o.para.as_ref().and_then(|q| th.get(q)).is_some_and(|t| t.padre.as_ref() == Some(p))).unwrap_or(c);
                        if let (start, Some(end)) = marks(&xml, &last.id) {
                            let id = next_id;
                            next_id += 1;
                            let para = (0..).map(|i| format!("{:08X}", (0x5A00_0000u32 + id * 97 + i) & 0x7FFF_FFFF))
                                .find(|p| ![&xml, &ex, existing.as_deref().unwrap_or("")].iter().any(|x| x.contains(p.as_str()))).unwrap();
                            comment_ex(&mut ex, &para, Some(p), n.stato == "risolta");
                            if let Some(s) = start { ins.push((s, 1, format!("<w:commentRangeStart w:id=\"{id}\"/>"))) }
                            let close = if start.is_some() { format!("<w:commentRangeEnd w:id=\"{id}\"/>") } else { String::new() };
                            ins.push((end, 0, format!("{close}<w:r><w:commentReference w:id=\"{id}\"/></w:r>")));
                            comments += &format!("<w:comment w:id=\"{id}\" w:author=\"{autore}\" w:initials=\"{sigla}\"{}>{}</w:comment>",
                                when(firma.ora), paras(&reply, Some(&para)));
                            continue;
                        }
                    }
                    None if reply.is_empty() => continue, // file senza conversazioni: la risposta diventa un commento a parte
                    None => {}
                }
            } else if n.stato == "risolta" { continue }
        }
        let (before, after) = (norm(&n.prima), norm(&n.dopo));
        let find = |q: &[char]| locate(&hay, q, &before, &after).map(|i| (i, i + q.len() - 1));
        // Se la selezione intera non combacia (es. numeri di elenco) si ancora alla riga più lunga.
        let hit = find(&norm(&n.testo)).or_else(|| {
            let line = n.testo.lines().map(norm).max_by_key(Vec::len)?;
            (line.len() >= 12).then(|| find(&line)).flatten()
        });
        let Some((i, j)) = hit else { missing.push(n.id.clone()); continue };
        let id = next_id;
        next_id += 1;

        let open = format!("<w:commentRangeStart w:id=\"{id}\"/>");
        let close = format!("<w:commentRangeEnd w:id=\"{id}\"/><w:r><w:commentReference w:id=\"{id}\"/></w:r>");
        for (ch, pos, is_start, mark) in [
            (&body.chars[i], body.chars[i].start, true, open),
            (&body.chars[j], body.chars[j].end, false, close),
        ] {
            // Dentro un campo su un solo paragrafo il commento abbraccia il campo intero.
            let field = body.fields.iter()
                .find(|f| f.start < pos && pos < f.end && f.end != usize::MAX && f.par.0 == f.par.1);
            let t = &body.ts[ch.t];
            match field {
                Some(f) if is_start => ins.push((f.start, 1, mark)),
                Some(f) => ins.push((f.end, 0, mark)),
                None => {
                    ins.push((pos, is_start as u8, format!(
                        "</w:t></w:r>{mark}<w:r>{}<w:t xml:space=\"preserve\">", t.rpr)));
                    if !t.preserve && !ins.iter().any(|x| x.0 == t.tag_end) {
                        ins.push((t.tag_end, 0, " xml:space=\"preserve\"".into()));
                    }
                }
            }
        }
        comments += &format!("<w:comment w:id=\"{id}\" w:author=\"{autore}\" w:initials=\"{sigla}\"{}>{}</w:comment>",
            when(&n.creata), paras(&etichetta(n, firma.autore), None));
    }

    ins.sort_by_key(|x| (x.0, x.1));
    for (pos, _, s) in ins.iter().rev() {
        xml.insert_str(*pos, s);
    }

    let add = |s: &mut String, end: &str, x: &str| {
        let at = s.rfind(end).ok_or("Struttura del file Word non prevista")?;
        s.insert_str(at, x);
        Ok::<_, String>(())
    };
    if ex_changed && had_ex.is_none() {
        add(&mut rels, "</Relationships>", "<Relationship Id=\"rIdPostillaEx\" Type=\"http://schemas.microsoft.com/office/2011/relationships/commentsExtended\" Target=\"commentsExtended.xml\"/>")?;
        add(&mut types, "</Types>", "<Override PartName=\"/word/commentsExtended.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml\"/>")?;
    }
    let comments_xml = match &existing {
        Some(c) if comments.is_empty() => c.clone(),
        Some(c) => {
            let at = c.rfind("</w:comments>").ok_or("comments.xml in un formato non previsto")?;
            format!("{}{comments}{}", &c[..at], &c[at..])
        }
        None => {
            add(&mut rels, "</Relationships>", "<Relationship Id=\"rIdPostilla\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments\" Target=\"comments.xml\"/>")?;
            add(&mut types, "</Types>", "<Override PartName=\"/word/comments.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml\"/>")?;
            format!("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:comments xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\">{comments}</w:comments>")
        }
    };

    let mut out = zip::ZipWriter::new(std::io::Cursor::new(vec![]));
    let mut changed = vec![
        ("word/document.xml", xml), ("word/_rels/document.xml.rels", rels),
        ("[Content_Types].xml", types), ("word/comments.xml", comments_xml),
    ];
    if ex_changed { changed.push(("word/commentsExtended.xml", ex)) }
    for i in 0..zip.len() {
        let f = zip.by_index_raw(i).map_err(bad)?;
        let name = f.name().map_err(bad)?.into_owned();
        if !changed.iter().any(|c| c.0 == name) {
            out.raw_copy_file(f).map_err(bad)?;
        }
    }
    for (name, data) in changed {
        out.start_file(name, zip::write::SimpleFileOptions::default()).map_err(bad)?;
        out.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    }
    Ok((out.finish().map_err(bad)?.into_inner(), missing))
}

fn max_comment_id(xml: &str) -> u32 {
    xml.split("<w:comment ").skip(1)
        .filter_map(|s| s.split("w:id=\"").nth(1)?.split('"').next()?.parse::<u32>().ok())
        .max()
        .map_or(0, |m| m + 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    const F: Firma = Firma { autore: "Anna Bianchi", ora: "2026-12-27T11:30:00" };

    fn make(body: &str) -> Vec<u8> {
        let mut z = zip::ZipWriter::new(std::io::Cursor::new(vec![]));
        for (n, d) in [
            ("[Content_Types].xml", "<Types></Types>".to_string()),
            ("word/_rels/document.xml.rels", "<Relationships></Relationships>".into()),
            ("word/document.xml", format!("<w:document><w:body>{body}</w:body></w:document>")),
        ] {
            z.start_file(n, zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(d.as_bytes()).unwrap();
        }
        z.finish().unwrap().into_inner()
    }
    fn doc_xml(b: &[u8]) -> String {
        let mut z = zip::ZipArchive::new(std::io::Cursor::new(b)).unwrap();
        let mut s = String::new();
        z.by_name("word/document.xml").unwrap().read_to_string(&mut s).unwrap();
        s
    }
    fn note(id: &str, testo: &str) -> Note {
        Note { id: id.into(), testo: testo.into(), commento: "x".into(), ..Default::default() }
    }

    #[test]
    fn save_as_never_touches_the_original() {
        let d = std::env::temp_dir().join(format!("postilla-salva-{}", std::process::id()));
        fs::create_dir_all(&d).unwrap();
        let (a, b) = (d.join("Tesi.docx"), d.join("Nuova.docx"));
        let bytes = make("<w:p><w:r><w:t>uno due tre</w:t></w:r></w:p>");
        fs::write(&a, &bytes).unwrap();
        assert_eq!(suggested(&a, &d, "commentato"), d.join("Tesi.commentato.docx"));
        assert_eq!(suggested(&d.join("Vecchia.doc"), &d, "commented"), d.join("Vecchia.commented.pdf"));
        assert!(save_as(&a, &a, &d.join("TESI.DOCX"), &[], F).is_err());
        assert!(save_as(&a, &a, &d.join("x.txt"), &[], F).is_err());
        assert!(save_as(&a, &a, &b, &[note("n1", "due")], F).unwrap().is_empty());
        assert!(doc_xml(&fs::read(&b).unwrap()).contains("commentRangeStart"));
        assert_eq!(fs::read(&a).unwrap(), bytes);
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn splits_runs_and_keeps_format() {
        let d = make("<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>uno due &amp; tre</w:t></w:r></w:p>");
        let (o, miss) = docx(&d, &[note("n1", "due\n& t")], F).unwrap();
        assert!(miss.is_empty());
        let x = doc_xml(&o);
        assert!(x.contains("<w:t xml:space=\"preserve\">uno </w:t></w:r><w:commentRangeStart w:id=\"0\"/><w:r><w:rPr><w:b/></w:rPr><w:t xml:space=\"preserve\">due &amp; t</w:t></w:r><w:commentRangeEnd w:id=\"0\"/>"), "{x}");
    }

    #[test]
    fn overlapping_and_touching_notes_stay_well_formed() {
        let d = make("<w:p><w:r><w:t>alfa beta gamma</w:t></w:r></w:p>");
        let (o, _) = docx(&d, &[note("n1", "alfa beta"), note("n2", "beta gamma"), note("n3", "gamma"), note("n4", "assente")], F).unwrap();
        let x = doc_xml(&o);
        let mut r = Reader::from_str(&x);
        while !matches!(r.read_event().unwrap(), Event::Eof) {}
        assert_eq!(scan(&x).unwrap().chars.iter().map(|c| c.c).collect::<String>(), "alfabetagamma");
        assert_eq!(x.matches("commentRangeStart").count(), 3);
        assert_eq!(docx(&d, &[note("n4", "assente")], F).unwrap().1, ["n4"]);
    }

    #[test]
    fn citation_field_is_wrapped_whole() {
        let d = make("<w:p><w:r><w:t>vedi </w:t></w:r><w:r><w:fldChar w:fldCharType=\"begin\"/></w:r><w:r><w:instrText>ADDIN ZOTERO</w:instrText></w:r><w:r><w:fldChar w:fldCharType=\"separate\"/></w:r><w:r><w:t>(Rossi, 2020)</w:t></w:r><w:r><w:fldChar w:fldCharType=\"end\"/></w:r></w:p>");
        let x = doc_xml(&docx(&d, &[note("n1", "Rossi")], F).unwrap().0);
        assert!(x.contains("<w:commentRangeStart w:id=\"0\"/><w:r><w:fldChar w:fldCharType=\"begin\"/>"), "{x}");
        assert!(x.contains("<w:fldChar w:fldCharType=\"end\"/></w:r><w:commentRangeEnd"), "{x}");
    }

    #[test]
    fn text_boxes_are_skipped() {
        let d = make("<w:p><w:r><w:txbxContent><w:p><w:r><w:t>figura</w:t></w:r></w:p></w:txbxContent></w:r><w:r><w:t>testo</w:t></w:r></w:p>");
        assert_eq!(docx(&d, &[note("n1", "figura")], F).unwrap().1, ["n1"]);
    }

    /// Un file con un commento di un revisore, una risposta e, se `ids`, i dati delle conversazioni.
    fn reviewed(ids: bool) -> Vec<u8> {
        let p = |id: &str| if ids { format!(" w14:paraId=\"{id}\"") } else { String::new() };
        let mut z = zip::ZipWriter::new_append(std::io::Cursor::new(make(
            "<w:p><w:r><w:t>Il </w:t></w:r><w:commentRangeStart w:id=\"3\"/><w:commentRangeStart w:id=\"4\"/><w:r><w:t>campione &amp; dati</w:t></w:r><w:commentRangeEnd w:id=\"3\"/><w:r><w:commentReference w:id=\"3\"/></w:r><w:commentRangeEnd w:id=\"4\"/><w:r><w:commentReference w:id=\"4\"/></w:r><w:r><w:t xml:space=\"preserve\"> era piccolo.</w:t></w:r></w:p>"))).unwrap();
        let mut f = vec![("word/comments.xml", format!("<w:comments><w:comment w:id=\"3\" w:author=\"Prof. Rossi\" w:date=\"2026-12-01T10:00:00Z\"><w:p{}><w:r><w:t>Perché &lt;30?</w:t></w:r></w:p></w:comment>{}</w:comments>", p("0A000001"),
            if ids { "<w:comment w:id=\"4\" w:author=\"Verdi\"><w:p w14:paraId=\"0A000002\"><w:r><w:t>Concordo</w:t></w:r></w:p></w:comment>" } else { "" }))];
        if ids { f.push(("word/commentsExtended.xml", "<w15:commentsEx><w15:commentEx w15:paraId=\"0A000001\" w15:done=\"0\"/><w15:commentEx w15:paraId=\"0A000002\" w15:paraIdParent=\"0A000001\" w15:done=\"0\"/></w15:commentsEx>".into())) }
        for (n, d) in f {
            z.start_file(n, zip::write::SimpleFileOptions::default()).unwrap();
            z.write_all(d.as_bytes()).unwrap();
        }
        z.finish().unwrap().into_inner()
    }

    #[test]
    fn reviewer_comments_become_notes_and_get_replies() {
        let d = reviewed(true);
        let mut n = comments::read(&d).unwrap();
        assert_eq!(n.len(), 1);
        assert_eq!((&*n[0].testo, &*n[0].prima, &*n[0].dopo), ("campione & dati", "Il", "era piccolo."));
        assert_eq!(n[0].commento, "Perché <30?\n↳ Verdi: Concordo");
        assert_eq!(campo(&n[0], "autore"), "Prof. Rossi");
        n[0].extra.insert("integrazione".into(), "Aggiungo la <stima>".into());
        n[0].stato = "risolta".into();
        let (o, miss) = docx(&d, &n, F).unwrap();
        assert!(miss.is_empty());
        let again = comments::read(&o).unwrap();
        assert_eq!(again.len(), 1);
        assert_eq!(again[0].commento, "Perché <30?\n↳ Verdi: Concordo\n↳ Anna Bianchi: Aggiungo la <stima>");
        assert_eq!((&*again[0].stato, &*again[0].testo), ("risolta", "campione & dati"));
        assert_eq!(doc_xml(&o).matches("<w:commentReference").count(), 3);
        assert!(doc_xml(&o).contains("<w:commentReference w:id=\"4\"/></w:r><w:commentRangeEnd w:id=\"5\"/>"));
    }

    #[test]
    fn untouched_reviewer_comment_is_not_duplicated() {
        for ids in [true, false] {
            let d = reviewed(ids);
            let n = comments::read(&d).unwrap();
            let (o, _) = docx(&d, &n, F).unwrap();
            assert_eq!(comments::read(&o).unwrap().len(), 1);
            assert_eq!(doc_xml(&o), doc_xml(&d));
        }
        let d = reviewed(false); // senza conversazioni la risposta è un commento a parte sullo stesso testo
        let mut n = comments::read(&d).unwrap();
        n[0].risposta = "Fatto".into();
        let o = comments::read(&docx(&d, &n, F).unwrap().0).unwrap();
        assert_eq!((o.len(), &*o[1].testo), (2, "campione & dati"));
    }

    #[test]
    fn comments_in_every_language_come_back_with_their_type() {
        let d = make("<w:p><w:r><w:t>uno due tre</w:t></w:r></w:p>");
        for (voci, (i, tipo)) in comments::VOCI.iter().flat_map(|v| ["correggi", "dubbio", "domanda"].into_iter().enumerate().map(move |t| (v, t))) {
            let mut a = note("n1", "due");
            (a.tipo, a.risposta) = (tipo.into(), "done".into());
            a.extra.insert("voci".into(), voci.to_vec().into());
            assert_eq!(etichetta(&a, "A"), format!("[{}] x\n{}: done", voci[i], voci[3]));
            let found = comments::read(&docx(&d, &[a], F).unwrap().0).unwrap();
            assert_eq!((&*found[0].tipo, &*found[0].commento, &*found[0].risposta), (tipo, "x", "done"));
        }
    }

    #[test]
    fn own_comments_come_back_and_deleted_ones_stay_deleted() {
        let d = make("<w:p><w:r><w:t>uno due tre</w:t></w:r></w:p>");
        let mut a = note("n1", "due");
        (a.tipo, a.risposta) = ("dubbio".into(), "chiarito".into());
        let found = comments::read(&docx(&d, &[a], F).unwrap().0).unwrap();
        assert_eq!((&*found[0].tipo, &*found[0].commento, &*found[0].risposta), ("dubbio", "x", "chiarito"));
        let mut f = crate::store::NoteFile::default();
        assert_eq!(comments::merge(&mut f, found.clone()), (1, 0));
        assert_eq!(comments::merge(&mut f, found.clone()), (0, 0));
        f.note.clear();
        assert_eq!(comments::merge(&mut f, found), (0, 0));
    }
}
