// Dalle evidenze ai file: tabelle a diversi livelli, colonne a scelta, CSV, Excel e JSON. Niente interfaccia.
// `voci`: un elemento per documento, { nome, dati } con le sole evidenze da esportare, più `aperto` (già letto in questo progetto).
import { categoriaDi, colonnaCampo, COLONNE, conteggio, csv, dataset, ordinate, statoDi } from "./evidenze.js";
import { riepilogo } from "./tempo.js";
import { xlsx } from "./xlsx.js";

export const LIVELLI = ["evidenze", "idee", "documenti", "categorie"];
const minuti = s => s == null ? "" : Math.round(s / 6) / 10;
const DATE = {
  iso: v => v,
  giorno: v => v.slice(0, 10),
  locale: v => { const d = new Date(v), n = x => String(x).padStart(2, "0"); return `${n(d.getDate())}/${n(d.getMonth() + 1)}/${d.getFullYear()} ${n(d.getHours())}:${n(d.getMinutes())}`; },
};
/** «p. 4, l. 18–21», per ogni pagina toccata. */
export const fonte = e => e.posizioni.map(p => `p. ${p.pagina}` + (p.riga_da ? `, l. ${p.riga_da}${p.riga_a === p.riga_da ? "" : `–${p.riga_a}`}` : "")).join("; ");

/** Le categorie dello schema e, in coda, quelle che le evidenze usano ancora ma lo schema non ha più. */
function categorie(voci, schema) {
  const l = new Map(schema.categorie.map(c => [c.id, c]));
  for (const { dati } of voci) for (const e of Object.values(dati?.evidenze ?? {})) { const c = e.categoria ?? ""; if (!l.has(c)) l.set(c, c ? categoriaDi(e, schema, dati) : { ...categoriaDi(e, schema, dati), nome: "–" }); } // le note possono non avere etichetta
  const nomi = new Set();
  return [...l.values()].map(c => { let n = c.nome; for (let i = 2; nomi.has(n); i++) n = `${c.nome} (${i})`; nomi.add(n); return { ...c, nome: n }; });
}
const base = (v, p) => { const d = v.dati?.documento ?? {}, ver = Object.values(d.versioni ?? {}).sort((a, b) => b.n - a.n)[0]; return { project_id: p?.id ?? "", project_name: p?.nome ?? "", paper_id: d.id, file_name: v.nome, file_hash: Object.keys(d.versioni ?? {}).find(h => d.versioni[h] === ver) ?? v.sha256, title: d.titolo, authors: d.autori, year: d.anno, doi: d.doi, journal: d.rivista }; };
const ID = ["project_id", "project_name", "paper_id", "file_name", "file_hash", "title", "authors", "year", "doi", "journal"];

/** Una tabella: { colonne: [chiavi], righe: [{ chiave: valore }] }. Il livello «evidenze» è il formato standard. */
export function tabella(livello, voci, { schema, progetto }) {
  const pid = progetto?.chiave ?? progetto?.id ?? "nessuno", fermo = !!progetto?.fermo;
  if (livello === "evidenze") return { colonne: [...COLONNE, ...(schema.campi ?? []).map(colonnaCampo)], righe: voci.flatMap(v => dataset(v.dati, v.nome, schema, progetto)) };
  if (livello === "idee") {
    const m = new Map(), uniche = l => [...new Set(l.filter(Boolean))];
    for (const v of voci) for (const e of ordinate(v.dati)) for (const i of e.idee) { if (!m.has(i)) m.set(i, []); m.get(i).push({ v, e, testo: v.dati.idee?.[i]?.testo, c: categoriaDi(e, schema, v.dati) }); }
    return { colonne: ["project_id", "project_name", "item_id", "item_text", "category", "evidence_count", "paper_id", "file_name", "quotes", "paraphrases", "interpretations", "sources", "coder_id"], righe: [...m].map(([i, l]) => {
      const con = f => l.length === 1 ? f(l[0]) ?? "" : l.map((x, n) => f(x) ? `[${n + 1}] ${f(x)}` : "").filter(Boolean).join("\n");
      return { project_id: progetto?.id ?? "", project_name: progetto?.nome ?? "", item_id: i, item_text: l.map(x => x.testo).find(Boolean), category: uniche(l.map(x => x.c.nome)).join("; "), evidence_count: l.length,
        paper_id: uniche(l.map(x => x.v.dati.documento?.id)).join("; "), file_name: uniche(l.map(x => x.v.nome)).join("; "), quotes: con(x => x.e.citazione), paraphrases: con(x => x.e.parafrasi),
        interpretations: con(x => x.e.interpretazione), sources: con(x => `${x.v.nome}, ${fonte(x.e)}`), coder_id: uniche(l.map(x => x.e.ricercatore)).join("; ") };
    }) };
  }
  const cat = categorie(voci, schema);
  if (livello === "categorie") return { colonne: [...ID, ...cat.flatMap(c => [c.nome, `${c.nome} Source`])], righe: voci.map(v => {
    const l = ordinate(v.dati), quante = l.length, stato = statoDi(v.dati, pid, { quante, fermo }), r = base(v, progetto);
    for (const c of cat) { const mie = l.filter(e => (e.categoria ?? "") === c.id); r[c.nome] = mie.length ? mie.map(e => e.parafrasi || e.citazione).join("\n") : conteggio(v.dati, pid, c.id, stato); r[`${c.nome} Source`] = mie.map(fonte).join("\n"); }
    return r;
  }) };
  const tempi = ["sessions", "open_minutes", "reading_minutes_estimated", "coding_minutes_estimated", "review_minutes_estimated", "minutes_per_evidence_estimated", "declared_minutes"];
  return { colonne: [...ID, "document_status", "item_count", "evidence_count", ...cat.map(c => "n_" + (c.codice || c.nome)), ...tempi], righe: voci.map(v => {
    const l = Object.values(v.dati?.evidenze ?? {}), stato = statoDi(v.dati, pid, { quante: l.length, aperto: v.aperto, fermo }), t = riepilogo(v.dati, pid, l.length);
    return { ...base(v, progetto), document_status: STATO[stato], item_count: new Set(l.flatMap(e => e.idee)).size, evidence_count: l.length, ...Object.fromEntries(cat.map(c => ["n_" + (c.codice || c.nome), conteggio(v.dati, pid, c.id, stato)])),
      ...t.sessioni ? { sessions: t.sessioni, open_minutes: minuti(t.aperto), reading_minutes_estimated: minuti(t.lettura), coding_minutes_estimated: minuti(t.codifica), review_minutes_estimated: minuti(t.revisione), minutes_per_evidence_estimated: minuti(t.medio) } : {}, declared_minutes: t.dichiarato ?? "" };
  }) };
}
const STATO = { nuovo: "not_started", lettura: "reading", codifica: "coding", verificare: "to_check", completato: "completed", vuoto: "completed_no_evidence", congelato: "frozen" };

/** `scelte`: [{ k, nome, si }], nell'ordine voluto. Le colonne nate dopo la scelta si aggiungono in fondo, accese. */
export function colonneScelte(colonne, scelte = []) {
  const note = new Set(scelte.map(s => s.k));
  return [...scelte.filter(s => colonne.includes(s.k)), ...colonne.filter(k => !note.has(k)).map(k => ({ k, nome: k, si: true }))];
}
/** Il file pronto: byte, estensione e testi che superano il limite di Excel. */
export async function file(formato, voci, opz) {
  const { livello = "evidenze", scelte, sep = ";", testo = "bom", date = "iso", schema, progetto } = opz;
  if (formato === "json") return { est: "json", lunghi: 0, righe: voci.reduce((n, v) => n + Object.keys(v.dati?.evidenze ?? {}).length, 0), dati: new TextEncoder().encode(JSON.stringify(json(voci, schema, progetto), null, 2)) };
  const prepara = (liv, s) => {
    const t = tabella(liv, voci, { schema, progetto }), c = colonneScelte(t.colonne, s).filter(x => x.si), f = DATE[date] ?? DATE.iso;
    return { colonne: c.map(x => x.k), nomi: c.map(x => x.nome.trim() || x.k), righe: t.righe.map(r => ({ ...r, ...r.created_at && { created_at: f(r.created_at) }, ...r.updated_at && { updated_at: f(r.updated_at) } })) };
  };
  const t = prepara(livello, scelte);
  if (formato === "xlsx") {
    const altri = LIVELLI.filter(l => l !== livello && l !== "categorie"), foglio = (n, t) => ({ nome: n, colonne: t.nomi, righe: t.righe.map(r => t.colonne.map(k => r[k])) });
    const NOMI = { evidenze: "Evidence", idee: "Items", documenti: "Documents", categorie: "By category" };
    const codici = { nome: "Codebook", colonne: ["category", "code", "subcategories", "description", "definition", "inclusion", "exclusion", "examples", "shortcut", "codebook", "version"],
      righe: schema.categorie.map(c => [c.nome, c.codice, (c.sotto ?? []).join("; "), c.descrizione, c.definizione, c.inclusione, c.esclusione, c.esempi, c.tasto ? "Alt+" + c.tasto : "", schema.nome, schema.versione]) };
    const r = await xlsx([foglio(NOMI[livello], t), ...altri.map(l => foglio(NOMI[l], prepara(l))), codici]);
    return { est: "xlsx", righe: t.righe.length, ...r };
  }
  const r = csv(t.righe, { sep, colonne: t.colonne, nomi: t.nomi });
  return { est: "csv", righe: t.righe.length, lunghi: r.lunghi, dati: codifica(r.testo, testo) };
}
/** `testo` comincia già con il BOM. UTF-16 è per i programmi meno recenti che non leggono UTF-8. */
export function codifica(testo, come) {
  if (come === "utf16") { const b = new DataView(new ArrayBuffer(testo.length * 2)); for (let i = 0; i < testo.length; i++) b.setUint16(i * 2, testo.charCodeAt(i), true); return new Uint8Array(b.buffer); }
  return new TextEncoder().encode(come === "utf8" ? testo.slice(1) : testo);
}
/** Tutto ciò che Postilla sa di queste evidenze, senza perdite: per altri programmi e per rifare i controlli. */
export function json(voci, schema, progetto) {
  const { id, nome, descrizione, creato, modificato, indipendente } = progetto ?? {}, p = { id, nome, descrizione, creato, modificato, indipendente }, chiave = progetto?.chiave ?? id ?? "nessuno", schemi = {};
  for (const v of voci) Object.assign(schemi, v.dati?.schemi);
  return { formato: "postilla-ricerca-dataset/1", progetto: progetto ? p : null, schema, schemi,
    documenti: voci.map(v => ({ file: v.nome, ...v.dati?.documento, codifica: v.dati?.codifica?.[chiave] ?? null, tempi: Object.values(v.dati?.tempi ?? {}).filter(t => t.progetto === id && (!indipendente || (t.ricercatore ?? "") === progetto.ricercatore)),
      idee: v.dati?.idee ?? {}, evidenze: ordinate(v.dati) })) };
}
