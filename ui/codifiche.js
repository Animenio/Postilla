// Codifiche di più ricercatori: chiavi, cronologia, versioni congelate e dataset che arrivano da fuori. Niente interfaccia.
import { chiaveSchema, codiceDi, colonnaCampo, COLONNE, FINITI, nuovoId, statoDi } from "./evidenze.js";
import { norm } from "./testo.js";

export const FORMATO = "postilla-codifica/1";
export const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", typeof s === "string" ? new TextEncoder().encode(s) : s))].map(x => x.toString(16).padStart(2, "0")).join("");
const filtra = (o, f) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => f(k, v)));

// ------------------------------------------------------------ codifica indipendente
/** Dove sta lo stato di un documento: uno per progetto o, nella codifica indipendente, uno per ricercatore. */
export const chiaveCodifica = (p, chi) => !p ? "nessuno" : p.indipendente ? `${p.id}@${chi}` : p.id;
/** Le evidenze che un ricercatore può vedere. Nella codifica indipendente solo le sue, e mai quelle prodotte da un'AI. */
export const sua = (p, chi) => p.indipendente ? e => e.progetto === p.id && !e.ai && (e.ricercatore ?? "") === chi : e => e.progetto === p.id;

/** Che cosa cambia in un documento, voce per voce, con i valori di prima: la cronologia di chi codifica. */
export function registro(prima, cambi, { ricercatore, progetto, ora = new Date().toISOString() }) {
  const out = {}, metti = v => { out[nuovoId("st")] = { quando: ora, ricercatore, progetto, ...v }; };
  for (const [racc, di] of [["evidenze", "evidenza"], ["idee", "idea"], ["codifica", "stato"]]) for (const [id, c] of Object.entries(cambi[racc] ?? {})) {
    const v = prima?.[racc]?.[id];
    if (c === null) { if (v) metti({ cosa: "eliminata", di, id, prima: v }); continue; }
    if (!v) { metti({ cosa: "creata", di, id }); continue; }
    const campi = Object.fromEntries(Object.entries(c).filter(([k, x]) => k !== "modificata" && JSON.stringify(x ?? null) !== JSON.stringify(v[k] ?? null)).map(([k, x]) => [k, [v[k] ?? null, x]]));
    if (Object.keys(campi).length) metti({ cosa: "modificata", di, id, campi });
  }
  return out;
}

/**
 * Entrare nella codifica indipendente: lo stato dei documenti diventa di chi codifica, le evidenze senza firma si firmano (se `adotta`)
 * e le idee in comune con altri si separano, così nessuno cambia più quelle altrui. Uscirne riporta lo stato a tutto il progetto.
 */
export function passaggio(mondo, { id, ricercatore: chi, indipendente, adotta = false }, ora = new Date().toISOString()) {
  const chiave = `${id}@${chi}`, [da, a] = indipendente ? [id, chiave] : [chiave, id], out = [], mie = new Set(), altrui = new Set(), nuove = new Map();
  const mia = e => e.progetto === id && !e.ai && ((e.ricercatore ?? "") === chi || adotta && !e.ricercatore);
  for (const d of mondo.values()) for (const e of Object.values(d.evidenze ?? {})) for (const i of e.idee) (mia(e) ? mie : altrui).add(i);
  if (indipendente) for (const i of mie) if (altrui.has(i)) nuove.set(i, nuovoId("it"));
  for (const [path, d] of mondo) {
    const cambi = { evidenze: {}, idee: {}, codifica: {} }, inverso = { evidenze: {}, idee: {}, codifica: {} };
    const c = d.codifica?.[da], c2 = d.codifica?.[a];
    if (c && (!indipendente || !c.ricercatore || c.ricercatore === chi) && (!c2 || (c.modificata ?? "") > (c2.modificata ?? ""))) { cambi.codifica[a] = c; inverso.codifica[a] = c2 ?? null; }
    if (indipendente) for (const [k, e] of Object.entries(d.evidenze ?? {})) if (mia(e)) {
      const m = {};
      if (!e.ricercatore) m.ricercatore = chi;
      if (e.idee.some(i => nuove.has(i))) m.idee = e.idee.map(i => nuove.get(i) ?? i);
      if (!Object.keys(m).length) continue;
      cambi.evidenze[k] = { ...m, modificata: ora }; inverso.evidenze[k] = { ...Object.fromEntries(Object.keys(m).map(x => [x, e[x] ?? null])), modificata: e.modificata ?? null };
      for (const i of e.idee) if (nuove.has(i)) { cambi.idee[nuove.get(i)] = { creata: ora, ...d.idee?.[i] }; inverso.idee[nuove.get(i)] = null; }
    }
    if (Object.values(cambi).some(x => Object.keys(x).length)) out.push({ path, cambi, inverso });
  }
  return out;
}

// ------------------------------------------------------------ versioni congelate
/**
 * Tutto ciò che serve per rifare i controlli, e nulla degli altri. `voci`: { k, nome, sha256, aperto, dati } con le sole evidenze di chi codifica.
 */
export function istantanea({ progetto, chi, voci, versione, serie, quando = new Date().toISOString(), dopoConfronto = false }) {
  const chiave = chiaveCodifica(progetto, chi), documenti = {};
  for (const { k, nome, sha256, aperto, dati } of voci) {
    const l = Object.values(dati.evidenze ?? {}), idee = new Set(l.flatMap(e => e.idee)), schemi = new Set(l.map(e => e.schema)), stato = statoDi(dati, chiave, { aperto, quante: l.length }), c = dati.codifica?.[chiave] ?? {};
    documenti[k] = { nome, sha256, stato, analizzato: FINITI.has(stato), ...c.assenti && { assenti: c.assenti }, ...c.tempo_dichiarato != null && { tempo_dichiarato: c.tempo_dichiarato },
      documento: dati.documento ?? {}, schemi: filtra(dati.schemi, i => schemi.has(i)), idee: filtra(dati.idee, i => idee.has(i)), evidenze: dati.evidenze ?? {},
      tempi: filtra(dati.tempi, (_, t) => t.progetto === progetto.id && (!progetto.indipendente || (t.ricercatore ?? "") === chi)), storia: filtra(dati.storia, (_, s) => s.progetto === progetto.id && s.ricercatore === chi) };
  }
  return { formato: FORMATO, id: nuovoId("cod"), serie: serie ?? nuovoId("se"), progetto: { id: progetto.id, nome: progetto.nome }, tipo: "umano", ricercatore: chi, versione, congelata: quando,
    indipendente: !!progetto.indipendente, dopo_confronto: dopoConfronto, registro: progetto.registro ?? [], schema: progetto.schema, documenti };
}
/** Ciò che conta per dire se una codifica è cambiata: non la data in cui si congela. */
export const sostanza = ds => JSON.stringify([ds.schema, Object.entries(ds.documenti).map(([k, { tempi: _, storia: __, ...d }]) => [k, d]).sort((a, b) => a[0] < b[0] ? -1 : 1)]);
/** La scheda di una codifica nell'elenco del progetto: si legge senza aprirla. */
export function schedaDi(ds, impronta, altro = {}) {
  const d = Object.values(ds.documenti);
  return { id: ds.id, serie: ds.serie, nome: ds.ricercatore, tipo: ds.tipo, ...ds.strumento && { strumento: ds.strumento }, versione: ds.versione, congelata: ds.congelata, sha256: impronta, indipendente: !!ds.indipendente, dopo_confronto: !!ds.dopo_confronto,
    schema: chiaveSchema(ds.schema), documenti: d.length, analizzati: d.filter(x => x.analizzato).length, evidenze: d.reduce((n, x) => n + Object.keys(x.evidenze).length, 0), ...altro };
}
/** Il file da dare agli altri: il testo esatto della codifica con la sua impronta, così ogni ritocco si scopre. */
export const imbusta = (testo, impronta) => JSON.stringify({ formato: FORMATO, sha256: impronta, dati: testo });
export async function apriBusta(o) {
  if (typeof o.dati !== "string" || await sha256(o.dati) !== o.sha256) throw Error("Questo file è stato modificato dopo il congelamento, o è danneggiato: l'impronta non corrisponde. Chiedi una copia nuova.");
  const ds = JSON.parse(o.dati);
  if (ds.formato !== FORMATO) throw Error("Questa codifica è stata salvata con una versione più recente di Postilla: aggiorna il programma.");
  return { ds, testo: o.dati, impronta: o.sha256 };
}
/** Porta i documenti di una codifica sulle chiavi di questo progetto, riconoscendoli dal contenuto. `estranei`: quelli che qui non ci sono. */
export function abbina(ds, documenti) {
  const per = new Map(documenti.map(d => [d.sha256, d.k])), out = {}, estranei = [];
  for (const [k, d] of Object.entries(ds.documenti)) {
    const qui = per.get(d.sha256) ?? (documenti.some(x => x.k === k) ? k : null);
    if (qui) out[qui] = { ...d, altra_versione: !per.has(d.sha256) }; else estranei.push(d.nome);
  }
  return { documenti: out, estranei };
}

// ------------------------------------------------------------ dataset da fuori: CSV e JSON
export function decodifica(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); }
}
/** CSV secondo RFC 4180, con il separatore riconosciuto dalla prima riga: un oggetto per riga. */
export function leggiCsv(testo) {
  testo = testo.replace(/^\uFEFF/, "").replace(/^sep=(.)\r?\n/i, "");
  let intestazione = "", dentro = false;
  for (const c of testo) { if (c === '"') dentro = !dentro; else if (!dentro && /[\r\n]/.test(c)) break; if (!dentro) intestazione += c; }
  const sep = [";", ",", "\t"].map(s => [intestazione.split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1], righe = [];
  let r = [], v = "", q = false;
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i];
    if (q) { if (c !== '"') v += c; else if (testo[i + 1] === '"') { v += '"'; i++; } else q = false; }
    else if (c === '"' && !v) q = true;
    else if (c === sep) { r.push(v); v = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && testo[i + 1] === "\n") i++; r.push(v); v = ""; righe.push(r); r = []; }
    else v += c;
  }
  if (q) throw Error("Il file CSV è incompleto: un testo tra virgolette non finisce.");
  if (v || r.length) { r.push(v); righe.push(r); }
  const nomi = (righe.shift() ?? []).map(n => n.trim());
  // Postilla mette un apostrofo davanti ai testi che un foglio di calcolo leggerebbe come formule: qui si toglie.
  return righe.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(nomi.map((n, i) => [n, (r[i] ?? "").replace(/^'(?=[=+\-@\t\r])/, "")])));
}
const LISTE = ["evidenze", "evidence", "evidences", "rows", "righe", "items", "findings", "data", "results", "documents", "documenti", "papers"];
/** Le righe di un JSON qualsiasi: un elenco, o un elenco dentro un altro, per esempio le evidenze di ogni documento. */
export function leggiJson(o, sopra = {}) {
  if (Array.isArray(o)) return o.flatMap(x => x && typeof x === "object" ? leggiJson(x, sopra) : []);
  const [nome, dentro] = LISTE.map(k => [k, o[k]]).find(([, v]) => Array.isArray(v) && (!v.length || typeof v[0] === "object")) ?? [];
  if (!nome) return [{ ...sopra, ...o }];
  return leggiJson(dentro, { ...sopra, ...filtra(o, (k, v) => k !== nome && (v === null || typeof v !== "object")) });
}
const ALTRI_NOMI = {
  file_name: ["file", "filename", "document", "documento", "paper", "source", "nome_file"], file_hash: ["sha256", "hash"], paper_id: ["document_id", "id_documento"], title: ["titolo"], doi: [],
  category: ["categoria", "code", "codice", "category_code"], subcategory: ["sottocategoria"], quote: ["citazione", "excerpt", "text", "testo", "passage", "passaggio", "verbatim", "evidence", "evidenza"], paraphrase: ["parafrasi", "summary"],
  interpretation: ["interpretazione", "rationale"], page_start: ["page", "pagina", "page_number", "pag"], page_end: [], line_start: ["line", "riga", "riga_da"], line_end: ["riga_a"], section: ["sezione"], notes: ["note", "notes"], item_text: ["idea", "item"],
};
const semplice = s => String(s).trim().toLowerCase().replace(/[\s-]+/g, "_");
/** Riconosce le colonne anche con un altro nome d'uso. Le altre restano, con il loro nome. */
export function colonneNote(riga) {
  const per = new Map(Object.keys(riga).map(k => [semplice(k), k])), out = {}, usate = new Set();
  for (const k of new Set([...COLONNE, ...Object.keys(ALTRI_NOMI)])) {
    const da = [k, ...ALTRI_NOMI[k] ?? []].map(n => per.get(n)).find(x => x !== undefined && riga[x] !== "" && riga[x] != null);
    if (da !== undefined) { out[k] = riga[da]; usate.add(da); }
  }
  return { riga: out, altro: filtra(riga, (k, v) => !usate.has(k) && v !== "" && v != null) };
}
const intero = v => { const n = parseInt(String(v ?? "").replace(/^\D*/, ""), 10); return n > 0 ? n : undefined; };
/** «p4:l18-21; p5:l1-2», o pagine e righe in colonne separate. */
function posizioni(r) {
  const l = String(r.locations ?? "").split(";").map(x => /^\s*p(\d+)(?::l(\d+)(?:-(\d+))?)?\s*$/.exec(x));
  if (l.length && l.every(Boolean)) return l.map(m => ({ pagina: +m[1], ...m[2] && { riga_da: +m[2], riga_a: +(m[3] ?? m[2]) } }));
  const intervallo = /(\d+)\s*[-–]\s*(\d+)/.exec(String(r.page_start ?? "")), da = intervallo ? +intervallo[1] : intero(r.page_start), a = intervallo ? +intervallo[2] : intero(r.page_end) ?? da;
  if (!da) return [];
  const righe = /(\d+)\s*[-–]\s*(\d+)/.exec(String(r.line_start ?? "")), x = righe ? +righe[1] : intero(r.line_start), y = righe ? +righe[2] : intero(r.line_end) ?? x;
  if (a === da) return [{ pagina: da, ...x && { riga_da: x, riga_a: Math.max(x, y) } }];
  // Di un passaggio su più pagine senza il dettaglio si sa solo dove comincia e dove finisce: le righe in mezzo non si inventano.
  return Array.from({ length: Math.min(a - da + 1, 50) }, (_, i) => ({ pagina: da + i }));
}
/** Un identificativo che dipende solo dal contenuto: la stessa riga, importata di nuovo, resta la stessa. */
function impronta(s) { let h = 0xcbf29ce484222325n; for (const c of new TextEncoder().encode(s)) h = BigInt.asUintN(64, (h ^ BigInt(c)) * 0x100000001b3n); return h.toString(16).padStart(16, "0"); }

/**
 * Righe di un altro programma -> una codifica. `documenti`: { k, nome, sha256, documento } del progetto. Nulla sparisce in silenzio:
 * `scartate` dice quali righe non si possono usare, e perché.
 */
export function daRighe(righe, { progetto, documenti, nome, tipo, strumento = "", tutti = false, versione = 1, serie, origine, quando = new Date().toISOString() }) {
  const base = s => norm(String(s).split(/[\\/]/).pop().replace(/\.(pdf|docx?|rtf|odt)$/i, "")).out, indice = f => { const m = new Map(); for (const d of documenti) { const v = f(d); if (v) m.set(v, m.has(v) && m.get(v) !== d ? null : d); } return m; };
  const doi = s => String(s ?? "").toLowerCase().replace(/^.*?(10\.\d{4,9}\/)/, "$1").trim();
  const per = [["file_hash", indice(d => d.sha256), s => String(s).toLowerCase()], ["paper_id", indice(d => d.documento?.id), String], ["doi", indice(d => doi(d.documento?.doi)), doi], ["file_name", indice(d => base(d.nome)), base], ["title", indice(d => d.documento?.titolo && norm(d.documento.titolo).out), s => norm(String(s)).out]];
  const schema = structuredClone(progetto.schema), scartate = [], out = {}, campi = new Map((schema.campi ?? []).map(c => [colonnaCampo(c), c.id])), id = nuovoId("cod");
  schema.id = "importato-" + id;
  const categoria = v => {
    const n = norm(String(v)).out, c = schema.categorie.find(c => norm(c.nome).out === n || norm(c.codice ?? "").out.replaceAll("_", "") === n.replaceAll("_", ""));
    if (c) return c.id;
    const nuova = { id: "ca-" + impronta(n), nome: String(v).trim(), codice: codiceDi(String(v)), definizione: "", colore: "#a5b4cc", estranea: true };
    schema.categorie.push(nuova); return nuova.id;
  };
  for (const [i, grezza] of righe.entries()) {
    const { riga: r, altro } = colonneNote(grezza), no = perche => scartate.push({ riga: i + 2, perche, file: String(r.file_name ?? r.title ?? r.doi ?? ""), citazione: String(r.quote ?? "").slice(0, 120) });
    const d = per.map(([k, m, f]) => r[k] && m.get(f(r[k]))).find(Boolean);
    if (!d) { no("documento"); continue; }
    if (!r.category && !r.category_code) { no("categoria"); continue; }
    if (!String(r.quote ?? "").trim() && !r.page_start) { no("citazione"); continue; }
    const doc = out[d.k] ??= { nome: d.nome, sha256: d.sha256, stato: "", analizzato: true, documento: { ...d.documento, versioni: {} }, schemi: { [chiaveSchema(schema)]: schema }, idee: {}, evidenze: {}, tempi: {}, storia: {} };
    const versioneFile = r.file_hash ? String(r.file_hash).toLowerCase() : "", cat = categoria(r.category ?? r.category_code), pos = posizioni(r);
    if (versioneFile) doc.documento.versioni[versioneFile] ??= { n: +r.source_version || 1, metodo: r.line_method, righe_sha256: r.text_hash };
    const k = String(r.evidence_id ?? "") || "ev-" + impronta([d.k, cat, norm(String(r.quote ?? "")).out, pos[0]?.pagina, r.paraphrase].join("|")), idea = String(r.item_id ?? "") || "it-" + impronta(k);
    doc.idee[idea] ??= { creata: quando, ...r.item_text && { testo: String(r.item_text) } };
    if (doc.evidenze[k]) { if (!doc.evidenze[k].idee.includes(idea)) doc.evidenze[k].idee.push(idea); continue; } // lo stesso passaggio con un'altra idea
    const s = v => v == null ? "" : String(v).trim(), num = v => v === "" || v == null || !Number.isFinite(+v) ? undefined : +v;
    if (pos.length && r.document_line_start) { pos[0].doc_da = num(r.document_line_start); pos.at(-1).doc_a = num(r.document_line_end); }
    doc.evidenze[k] = { idee: [idea], progetto: progetto.id, categoria: cat, sottocategoria: s(r.subcategory), schema: chiaveSchema(schema), versione: versioneFile, ricercatore: nome, citazione: s(r.quote), citazione_grezza: s(r.quote_raw), citazione_corretta: s(r.quote_corrected),
      parafrasi: s(r.paraphrase), interpretazione: s(r.interpretation), prima: s(r.context_before), dopo: s(r.context_after), attribuzione: s(r.attribution), note: s(r.notes), sezione: s(r.section), sottosezione: s(r.subsection), tag: s(r.tags).split(/\s*;\s*/).filter(Boolean),
      posizioni: pos, ...num(r.char_start) != null && versioneFile && r.text_hash && { testo_da: num(r.char_start), testo_a: num(r.char_end) }, esito: r.line_check === "exact" && versioneFile ? "esatta" : "verificare", stato: s(r.status) || "coded", creata: s(r.created_at), modificata: s(r.updated_at),
      ...String(r.origin ?? "").startsWith("ai") && { origine: { tipo: "ai", modello: s(r.ai_model), motivo: s(r.ai_reason), ...r.origin === "ai" && { proposta: { categoria: cat, sottocategoria: s(r.subcategory), parafrasi: s(r.paraphrase) } } } },
      campi: Object.fromEntries([...campi].filter(([c]) => grezza[c]).map(([c, i]) => [i, s(grezza[c])])), ...Object.keys(altro).length && { altro } };
  }
  // Senza una dichiarazione, un documento di cui il file non parla non è «analizzato e vuoto»: non si sa.
  if (tutti) for (const d of documenti) out[d.k] ??= { nome: d.nome, sha256: d.sha256, stato: "", analizzato: true, documento: d.documento ?? {}, schemi: {}, idee: {}, evidenze: {}, tempi: {}, storia: {} };
  return { scartate, ds: { formato: FORMATO, id, serie: serie ?? nuovoId("se"), progetto: { id: progetto.id, nome: progetto.nome }, tipo, ...strumento && { strumento }, ricercatore: nome, versione, congelata: quando, indipendente: false, dichiarati_tutti: tutti, origine, scartate, schema, documenti: out } };
}
