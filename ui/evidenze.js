// Dati delle note e della ricerca: schema di codifica, metadati ed esportazione. Niente interfaccia: vedi ricerca.js.
import { norm, legature } from "./testo.js";

/** Identificativo che resta unico anche riunendo i dati di più computer e ricercatori. */
export const nuovoId = tipo => tipo + "-" + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("");

// ------------------------------------------------------------ schema di codifica
/** Solo punti di partenza: poi lo schema è dell'utente, che lo cambia come vuole. [nome, scorciatoia, colore] */
const INIZIALE = [
  ["Research Gap", "G", "#ff5a47"], ["Future Research", "F", "#6cc4ff"], ["Limitation", "L", "#ffd400"], ["Research Question", "Q", "#b79cff"],
  ["Hypothesis", "H", "#ff9ed1"], ["Theoretical Framework", "T", "#6fd6bd"], ["Methodology", "M", "#93d350"], ["Findings", "R", "#ffab4a"],
  ["Implications", "I", "#a5b4cc"], ["Contribution", "C", "#d6ae84"],
];
export const TINTE = INIZIALE.map(c => c[2]);
const tinte = l => l.map(([nome, tasto], i) => [nome, tasto, TINTE[i]]);
export const MODELLI = [
  ["Scientific Literature Review", INIZIALE],
  ["Financial Reporting", tinte([["Financial Disclosure", "F"], ["Non-financial Disclosure", "N"], ["Risk Management", "R"], ["Governance", "G"], ["Sustainability", "S"], ["Assurance", "A"]])],
  ["Qualitative Content Analysis", tinte([["Theme", "T"], ["Subtheme", "S"], ["Supporting Evidence", "U"], ["Contradictory Evidence", "C"], ["Interpretation", "I"]])],
];
export const codiceDi = nome => nome.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toUpperCase().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "") || "CATEGORIA";
export const schemaIniziale = ([nome, categorie] = MODELLI[0]) => ({ id: nuovoId("sc"), nome, versione: 1, campi: [],
  categorie: categorie.map(([nome, tasto, colore]) => ({ id: nuovoId("ca"), nome, codice: codiceDi(nome), definizione: "", colore, tasto })) });
/** Uno schema nuovo con le stesse categorie: gli identificativi restano, così le evidenze già raccolte le riconoscono. */
export const copiaSchema = s => ({ ...structuredClone(s), id: nuovoId("sc"), versione: 1 });
export const TESTI_CATEGORIA = ["descrizione", "definizione", "inclusione", "esclusione", "esempi"];
export const chiaveSchema = s => `${s.id}@${s.versione}`;
/** Che cosa non va in uno schema appena modificato: [indice della categoria, messaggio], o null. */
export function erroreSchema(categorie) {
  const visti = { nome: new Map(), codice: new Map(), tasto: new Map() };
  for (const [i, c] of categorie.entries()) {
    if (!c.nome.trim()) return [i, "Dai un nome a questa categoria."];
    if (c.tasto && !/^[A-Z0-9]$/.test(c.tasto)) return [i, "La scorciatoia è una sola lettera o cifra, senza accenti."];
    if (c.tasto === "E") return [i, "Alt+E apre una nuova evidenza: scegli un'altra lettera."];
    for (const [k, m] of [["nome", "Ci sono due categorie con lo stesso nome."], ["codice", "Ci sono due categorie con lo stesso codice."], ["tasto", "Questa scorciatoia è già di un'altra categoria."]]) {
      const v = (c[k] ?? "").trim().toLowerCase();
      if (!v) continue;
      if (visti[k].has(v)) return [i, m];
      visti[k].set(v, i);
    }
  }
  return null;
}
/** La versione cambia quando cambia il significato dello schema, non per un colore o una scorciatoia. */
export function aggiornaSchema(schema, categorie, { nome = schema.nome, campi = schema.campi ?? [] } = {}) {
  const senso = (l, f) => JSON.stringify([l.map(c => [c.id, c.nome, c.codice, ...TESTI_CATEGORIA.map(k => c[k] || ""), c.sotto ?? []]), (f ?? []).map(x => [x.id, x.nome, x.scelte ?? []])]);
  return { ...schema, nome, categorie, campi, versione: schema.versione + (senso(schema.categorie, schema.campi) === senso(categorie, campi) ? 0 : 1) };
}
/** Un campo personalizzato non può chiamarsi come una colonna del dataset, né come un altro campo. */
export function erroreCampi(campi) {
  const visti = new Set(COLONNE);
  for (const [i, c] of campi.entries()) {
    if (!c.nome.trim()) return [i, "Dai un nome a questo campo."];
    const k = colonnaCampo(c);
    if (visti.has(k)) return [i, "C'è già una colonna con questo nome."];
    visti.add(k);
  }
  return null;
}
export const colonnaCampo = c => codiceDi(c.nome).toLowerCase();
/** Il colore di una nota senza etichetta. */
export const NEUTRA = "#a5b4cc";
/** La categoria di un'evidenza: dallo schema in uso o, se lì non c'è più, da quello con cui è stata codificata. */
export function categoriaDi(e, schema, dati) {
  if (!e.categoria) return { id: "", nome: "", codice: "", colore: NEUTRA }; // una nota può non avere etichetta
  const in_ = s => s?.categorie.find(c => c.id === e.categoria);
  return in_(schema) ?? in_(dati?.schemi?.[e.schema]) ?? { id: e.categoria, nome: "?", codice: "", colore: "#a5b4cc" };
}

// ------------------------------------------------------------ evidenze
export const ordinate = dati => Object.entries(dati?.evidenze ?? {}).map(([id, e]) => ({ id, ...e }))
  .sort((a, b) => (a.posizioni[0]?.pagina ?? 0) - (b.posizioni[0]?.pagina ?? 0) || (a.testo_da ?? 0) - (b.testo_da ?? 0) || (a.creata < b.creata ? -1 : 1));
/** «Research Gap» trovato più volte nello stesso punto non è un errore: lo stesso passaggio può contenere più idee. */
export function eliminazione(dati, id) {
  const e = dati.evidenze[id], altre = Object.entries(dati.evidenze).filter(([k]) => k !== id).flatMap(([, x]) => x.idee);
  const sole = e.idee.filter(i => !altre.includes(i));
  return { cambi: { evidenze: { [id]: null }, idee: Object.fromEntries(sole.map(i => [i, null])) },
    inverso: { evidenze: { [id]: e }, idee: Object.fromEntries(sole.map(i => [i, dati.idee[i] ?? {}])) } };
}

// ------------------------------------------------------------ stato dei documenti
/** «Congelato» non si sceglie a mano: è un documento finito in una codifica congelata. */
export const STATI = ["nuovo", "lettura", "codifica", "verificare", "completato", "vuoto", "congelato"];
export const FINITI = new Set(["completato", "vuoto", "congelato"]);
/** Stato dichiarato, o quello che risulta dai fatti. Un documento dichiarato senza evidenze che ora ne ha è di nuovo in codifica. */
export function statoDi(dati, progetto, { aperto = false, fermo = false, quante = Object.values(dati?.evidenze ?? {}).length } = {}) {
  const s = dati?.codifica?.[progetto || "nessuno"]?.stato;
  if (s && !(s === "vuoto" && quante) && !(quante && (s === "nuovo" || s === "lettura"))) return fermo && FINITI.has(s) ? "congelato" : s;
  return quante ? "codifica" : aperto ? "lettura" : "nuovo";
}
/** Quante evidenze ha una categoria: un numero, 0 se dichiarata assente, "" se non ancora analizzata. */
export function conteggio(dati, progetto, categoria, stato) {
  const n = Object.values(dati?.evidenze ?? {}).filter(e => e.categoria === categoria).length;
  return n || (stato === "vuoto" || dati?.codifica?.[progetto || "nessuno"]?.assenti?.[categoria] ? 0 : "");
}
/** Le sole evidenze che interessano, con il resto dei dati del documento. */
export const soltanto = (dati, tieni) => ({ ...dati, evidenze: Object.fromEntries(Object.entries(dati?.evidenze ?? {}).filter(([id, e]) => tieni(e, id))) });

// ------------------------------------------------------------ sezioni e metadati
const TITOLI = /^(?:(?:\d{1,2}|[IVX]{1,5}|[A-H])(?:[.)]|\.?(?=\s))\s*)?(abstract|summary|introduction|background|literature review|related work|theoretical (?:background|framework)|theory(?: and hypotheses)?|hypothes[ie]s(?: development)?|(?:data(?: and)? )?method(?:s|ology)?|materials and methods|research (?:design|method(?:s|ology)?)|results|findings|results and discussion|discussion(?: and conclusions?)?|limitations(?: and future research)?|conclusions?|concluding remarks|references|bibliography|acknowledge?ments|appendix(?: [A-Z])?|sommario|riassunto|introduzione|revisione della letteratura|quadro teorico|ipotesi|metodo(?:logia)?|metodi|risultati|discussione|limiti|conclusioni|bibliografia|riferimenti bibliografici|ringraziamenti|appendice(?: [A-Z])?)[.:]?$/i;
/** Un titolo di sezione riconosciuto con certezza: la riga contiene soltanto uno dei titoli d'uso. */
export const titoloSezione = riga => TITOLI.test(riga.trim()) ? riga.trim().replace(/[.:]$/, "") : "";

const DOI = /\b10\.\d{4,9}\/[-._;()/:A-Z0-9]*[A-Z0-9)]/gi;
/**
 * Metadati bibliografici, soltanto se verificabili: titolo e autori scritti nel file devono comparire anche nelle prime
 * pagine; il DOI deve essere uno solo. Il resto resta vuoto, da completare a mano: non si indovina.
 */
export function bibliografia({ info = {}, xmp = () => null, prime = "", prima = "" }) {
  const uno = k => { const v = xmp(k); return (Array.isArray(v) ? v.join("; ") : v ?? "").toString().trim(); };
  const c = norm(prime).out, dentro = s => { const n = norm(s).out; return n.length > 2 && c.includes(n); };
  const out = { titolo: "", autori: "", anno: "", doi: "", rivista: "" }, origine = {};
  const metti = (k, v, da) => { if (v && !out[k]) { out[k] = legature(v).replace(/\s+/g, " ").trim(); origine[k] = da; } };
  for (const t of [uno("dc:title"), (info.Title ?? "").trim()]) if (norm(t).out.length >= 10 && dentro(t)) metti("titolo", t, "file");
  for (const t of [uno("dc:creator"), (info.Author ?? "").trim()]) {
    // «Rossi, M.» e «Mario Rossi» sono la stessa persona: basta la parola più lunga, cioè il cognome. Le iniziali non provano nulla.
    const nomi = t.split(/\s*(?:;|,|&|\band\b|\be\b)\s*/i).map(n => n.split(/[\s.]+/).sort((a, b) => b.length - a.length)[0]).filter(n => n?.length > 2);
    if (nomi.length && nomi.every(dentro)) metti("autori", t, "file");
  }
  const pulito = d => { d = d.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, ""); while (d.endsWith(")") && !d.includes("(")) d = d.slice(0, -1); return d; };
  const dich = pulito(uno("prism:doi") || uno("dc:identifier"));
  if (new RegExp(`^(?:${DOI.source})$`, "i").test(dich)) metti("doi", dich, "file");
  const trovati = [...new Set((prima.match(DOI) ?? []).map(d => pulito(d).toLowerCase()))];
  if (trovati.length === 1) metti("doi", prima.match(DOI).map(pulito)[0], "prima pagina");
  metti("rivista", uno("prism:publicationname"), "file");
  metti("anno", /^(\d{4})\b/.exec(uno("prism:coverdate") || uno("prism:publicationdate"))?.[1], "file");
  return { ...out, origine };
}

// ------------------------------------------------------------ esportazione
/** Il formato normalizzato: una riga per ogni passaggio associato a un'idea. Prima le colonne concordate, poi le aggiunte. */
export const COLONNE = ["project_id", "paper_id", "file_name", "file_hash", "source_version", "title", "authors", "year", "doi", "journal", "coder_id",
  "item_id", "evidence_id", "category", "subcategory", "section", "page_start", "page_end", "line_start", "line_end", "quote", "paraphrase", "interpretation",
  "context_before", "context_after", "attribution", "notes", "status", "created_at", "updated_at", "codebook_version",
  "category_code", "subsection", "page_label_start", "page_label_end", "document_line_start", "document_line_end", "char_start", "char_end", "locations",
  "line_check", "line_method", "text_hash", "quote_raw", "project_name", "item_text", "tags", "quote_corrected", "origin", "ai_model", "ai_reason"];
/** Chi ha trovato il passaggio: il ricercatore, o la sua AI, e in questo caso se poi è stato cambiato. */
export const originaria = e => e.origine?.tipo !== "ai" ? "researcher" : ["categoria", "sottocategoria", "parafrasi"].some(k => (e[k] ?? "") !== (e.origine.proposta?.[k] ?? "")) ? "ai_edited" : "ai";
const ESITO = { esatta: "exact", verificare: "check", assente: "none" };

/** Righe del dataset di un documento. `nome`: come si chiama adesso il file. */
export function dataset(dati, nome, schema, progetto) {
  const d = dati?.documento ?? {};
  return ordinate(dati).flatMap(e => {
    const c = categoriaDi(e, schema, dati), v = d.versioni?.[e.versione] ?? {}, p = e.posizioni, u = p.at(-1) ?? {}, s = dati.schemi?.[e.schema];
    return (e.idee.length ? e.idee : [""]).map(idea => ({
      project_id: progetto?.id ?? "", paper_id: d.id, file_name: nome, file_hash: e.versione, source_version: v.n, title: d.titolo, authors: d.autori, year: d.anno, doi: d.doi, journal: d.rivista,
      coder_id: e.ricercatore, item_id: idea, evidence_id: e.id, category: c.nome, subcategory: e.sottocategoria, section: e.sezione,
      page_start: p[0]?.pagina, page_end: u.pagina, line_start: p[0]?.riga_da, line_end: u.riga_a, quote: e.citazione, paraphrase: e.parafrasi, interpretation: e.interpretazione,
      context_before: e.prima, context_after: e.dopo, attribution: e.attribuzione, notes: e.note, status: e.stato, created_at: e.creata, updated_at: e.modificata,
      codebook_version: s ? `${s.nome} v${s.versione}` : e.schema, category_code: c.codice, subsection: e.sottosezione, page_label_start: p[0]?.etichetta, page_label_end: u.etichetta,
      document_line_start: p[0]?.doc_da, document_line_end: u.doc_a, char_start: e.testo_da, char_end: e.testo_a,
      locations: p.map(x => x.riga_da ? `p${x.pagina}:l${x.riga_da}-${x.riga_a}` : `p${x.pagina}`).join("; "),
      line_check: ESITO[e.esito] ?? "", line_method: v.metodo, text_hash: v.righe_sha256, quote_raw: e.citazione_grezza,
      project_name: progetto?.nome ?? "", item_text: dati.idee?.[idea]?.testo, tags: (e.tag ?? []).join("; "), quote_corrected: e.citazione_corretta,
      origin: originaria(e), ai_model: e.origine?.modello, ai_reason: e.origine?.motivo,
      ...Object.fromEntries((schema?.campi ?? []).map(f => [colonnaCampo(f), e.campi?.[f.id]])),
    }));
  });
}

/** Un foglio di calcolo eseguirebbe come formula un testo che comincia così: un apostrofo davanti lo impedisce. */
const FORMULA = /^[=+\-@\t\r]/;
export const LIMITE_EXCEL = 32767; // caratteri in una cella: oltre, Excel taglia
/** CSV secondo RFC 4180, in UTF-8 con BOM: Excel riconosce così gli accenti. `lunghi`: celle che Excel taglierebbe. */
export function csv(righe, { sep = ";", colonne = COLONNE, nomi = colonne } = {}) {
  let lunghi = 0;
  const cella = v => {
    if (v == null || v === "") return "";
    if (typeof v === "number") return String(v);
    let s = String(v);
    if (FORMULA.test(s)) s = "'" + s;
    if (s.length > LIMITE_EXCEL) lunghi++;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const testo = "\uFEFF" + [(nomi === COLONNE ? nomi : nomi.map(cella)).join(sep), ...righe.map(r => colonne.map(k => cella(r[k])).join(sep))].join("\r\n") + "\r\n";
  return { testo, lunghi };
}
