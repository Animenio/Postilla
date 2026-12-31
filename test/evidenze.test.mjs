import test from "node:test";
import assert from "node:assert/strict";
import { aggiornaSchema, bibliografia, categoriaDi, chiaveSchema, COLONNE, csv, dataset, eliminazione, erroreSchema, LIMITE_EXCEL, nuovoId, schemaIniziale, titoloSezione } from "../ui/evidenze.js";

const schema = schemaIniziale(), gap = schema.categorie[0];
const evidenza = (n, altro = {}) => ({ idee: ["it-1"], categoria: gap.id, schema: chiaveSchema(schema), citazione: `Passaggio ${n}`, citazione_grezza: `Passag-\ngio ${n}`, parafrasi: "", versione: "abc",
  posizioni: [{ pagina: 4, riga_da: 18, riga_a: 21, doc_da: 200, doc_a: 203, rett: [] }], testo_da: n, testo_a: n + 9, esito: "esatta", ricercatore: "R1", stato: "coded", creata: "2026-12-30T10:00:00.000Z", modificata: "2026-12-30T10:00:00.000Z", ...altro });
const dati = ev => ({ documento: { id: "do-1", titolo: "Titolo; con punto e virgola", versioni: { abc: { n: 1, metodo: "m", righe_sha256: "h" } } }, schemi: { [chiaveSchema(schema)]: schema }, idee: { "it-1": {} }, evidenze: ev });

/** Lettore CSV indipendente dal codice che scrive. */
function leggi(t, sep) {
  assert.equal(t[0], "\uFEFF");
  const out = [[]]; let c = "", q = false;
  for (let i = 1; i < t.length; i++) {
    const x = t[i];
    if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; }
    else if (x === '"') q = true;
    else if (x === sep) { out.at(-1).push(c); c = ""; }
    else if (x === "\r" && t[i + 1] === "\n") { out.at(-1).push(c); c = ""; out.push([]); i++; }
    else c += x;
  }
  out.pop();
  const [testa, ...r] = out;
  return r.map(v => { assert.equal(v.length, testa.length); return Object.fromEntries(testa.map((k, i) => [k, v[i]])); });
}

test("le colonne richieste ci sono tutte, nell'ordine concordato", () => {
  const richieste = "project_id paper_id file_name file_hash source_version title authors year doi journal coder_id item_id evidence_id category subcategory section page_start page_end line_start line_end quote paraphrase interpretation context_before context_after attribution notes status created_at updated_at codebook_version".split(" ");
  assert.deepEqual(COLONNE.slice(0, richieste.length), richieste);
  assert.equal(new Set(COLONNE).size, COLONNE.length);
  const r = dataset(dati({ a: evidenza(1) }), "x.pdf", schema)[0];
  assert.deepEqual(Object.keys(r).sort(), [...COLONNE].sort());
});

test("CSV: scritto e riletto identico con virgole, punti e virgola, virgolette, a capo, accenti e caratteri speciali", () => {
  const difficile = 'Così «disse»: "perché, no; sì"\nseconda riga\r\nterza — αβγ 中文 🙂 €\tfine';
  for (const sep of [";", ","]) {
    const r = leggi(csv(dataset(dati({ a: evidenza(1, { parafrasi: difficile }) }), "Nome; strano, «è».pdf", schema), { sep }).testo, sep);
    assert.equal(r.length, 1);
    assert.equal(r[0].paraphrase, difficile);
    assert.equal(r[0].file_name, "Nome; strano, «è».pdf");
    assert.deepEqual([r[0].page_start, r[0].line_start, r[0].line_end, r[0].document_line_start, r[0].locations, r[0].line_check], ["4", "18", "21", "200", "p4:l18-21", "exact"]);
  }
});

test("CSV: nessuna cella può essere eseguita come formula, e i testi troppo lunghi per Excel sono contati, non tagliati", () => {
  for (const f of ["=1+1", "+39", "-item", "@SUM(A1)", "\t=1"]) {
    const [r] = leggi(csv(dataset(dati({ a: evidenza(1, { citazione: f }) }), "x.pdf", schema)).testo, ";");
    assert.equal(r.quote, "'" + f);
  }
  const lungo = "x".repeat(LIMITE_EXCEL + 5), { testo, lunghi } = csv(dataset(dati({ a: evidenza(1, { note: lungo }) }), "x.pdf", schema));
  assert.equal(lunghi, 1);
  assert.equal(leggi(testo, ";")[0].notes, lungo);
});

test("10.000 evidenze si esportano per intero e in fretta", () => {
  const ev = Object.fromEntries(Array.from({ length: 10000 }, (_, n) => [nuovoId("ev"), evidenza(n)])), da = performance.now();
  assert.equal(Object.keys(ev).length, 10000);
  const r = leggi(csv(dataset(dati(ev), "x.pdf", schema)).testo, ";");
  assert.equal(new Set(r.map(x => x.evidence_id)).size, 10000);
  assert.ok(performance.now() - da < 5000);
});

test("un'idea sostenuta da due passaggi, e un passaggio con due idee: una riga per coppia", () => {
  const r = dataset(dati({ a: evidenza(1), b: evidenza(2, { posizioni: [{ pagina: 17, riga_da: 1, riga_a: 2 }], idee: ["it-1", "it-2"] }) }), "x.pdf", schema);
  assert.deepEqual(r.map(x => [x.item_id, x.evidence_id, x.page_start]), [["it-1", "a", 4], ["it-1", "b", 17], ["it-2", "b", 17]]);
});

test("eliminare un passaggio toglie l'idea solo se nessun altro la sostiene", () => {
  const d = dati({ a: evidenza(1), b: evidenza(2) });
  assert.deepEqual(eliminazione(d, "a").cambi, { evidenze: { a: null }, idee: {} });
  const e = eliminazione(dati({ a: evidenza(1) }), "a");
  assert.deepEqual([e.cambi.idee, Object.keys(e.inverso.evidenze), e.inverso.idee], [{ "it-1": null }, ["a"], { "it-1": {} }]);
});

test("schema: versione, errori e categorie tolte", () => {
  assert.equal(aggiornaSchema(schema, schema.categorie.map(c => ({ ...c, colore: "#000000", tasto: "" }))).versione, 1);
  assert.equal(aggiornaSchema(schema, schema.categorie.slice(1)).versione, 2);
  assert.equal(erroreSchema(schema.categorie), null);
  const con = m => erroreSchema(schema.categorie.map((c, i) => i === 2 ? { ...c, ...m } : c))?.[0];
  assert.deepEqual([con({ nome: " " }), con({ nome: "research gap" }), con({ tasto: "E" }), con({ tasto: "G" }), con({ tasto: "è" }), con({ tasto: "" })], [2, 2, 2, 2, 2, undefined]);
  // Categoria eliminata dallo schema: l'evidenza conserva quella con cui è stata codificata.
  assert.equal(categoriaDi(evidenza(1), aggiornaSchema(schema, schema.categorie.slice(1)), dati({})).nome, "Research Gap");
});

test("titoli di sezione: solo quelli certi", () => {
  for (const [r, t] of [["1. Introduction", "1. Introduction"], ["INTRODUCTION", "INTRODUCTION"], ["2 Literature review", "2 Literature review"], ["Conclusioni", "Conclusioni"], ["IV. Results", "IV. Results"]]) assert.equal(titoloSezione(r), t);
  for (const r of ["Introduction ........ 3", "The introduction of AI", "Results show that", "Methods and tools for auditors"]) assert.equal(titoloSezione(r), "");
});

test("metadati: solo quelli che si verificano nel documento, mai inventati", () => {
  const prime = "False Alerts in Audit Planning\nMario Rossi and Anna Bianchi\nhttps://doi.org/10.1234/abc.2024.01. Received 3 May 2021";
  const b = bibliografia({ info: { Title: "False alerts in audit planning", Author: "Rossi, M.; Bianchi, A." }, prime, prima: prime });
  assert.deepEqual([b.titolo, b.autori, b.doi, b.anno, b.rivista], ["False alerts in audit planning", "Rossi, M.; Bianchi, A.", "10.1234/abc.2024.01", "", ""]);
  const falso = bibliografia({ info: { Title: "Microsoft Word - bozza_v3.docx", Author: "utente-pc" }, prime, prima: prime + "\ndoi:10.5555/altro" });
  assert.deepEqual([falso.titolo, falso.autori, falso.doi], ["", "", ""]);
  const x = { "prism:doi": "doi:10.1016/j.x.2023.5", "prism:publicationname": "Accounting Review", "prism:coverdate": "2023-05-01" };
  const c = bibliografia({ xmp: k => x[k] });
  assert.deepEqual([c.doi, c.rivista, c.anno], ["10.1016/j.x.2023.5", "Accounting Review", "2023"]);
});
