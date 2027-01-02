import test from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { aggiornaSchema, chiaveSchema, COLONNE, conteggio, copiaSchema, erroreCampi, MODELLI, schemaIniziale, statoDi } from "../ui/evidenze.js";
import { aggiungiIdea, collega, elenco, nomeIdea, scriviIdea, separa, unisci } from "../ui/idee.js";
import { codifica, colonneScelte, file, json, tabella } from "../ui/esporta.js";
import { Cronometro, durata, riepilogo } from "../ui/tempo.js";
import { LIMITE, xlsx } from "../ui/xlsx.js";

const schema = schemaIniziale(), [gap, , metodo] = schema.categorie, progetto = { id: "pr-1", nome: "Tesi" };
const ev = (idee, pagina, altro = {}) => ({ idee, categoria: gap.id, schema: chiaveSchema(schema), progetto: "pr-1", citazione: `Citazione p${pagina}`, citazione_grezza: `Cita-\nzione p${pagina}`, parafrasi: "", versione: "h", esito: "esatta", ricercatore: "R1", stato: "coded",
  creata: "2026-12-30T10:00:00.000Z", modificata: "2026-12-30T10:00:00.000Z", testo_da: pagina, posizioni: [{ pagina, riga_da: 18, riga_a: 21, doc_da: 1, doc_a: 4, rett: [] }], ...altro });
const doc = (id, evidenze, idee = Object.fromEntries(Object.values(evidenze).flatMap(e => e.idee).map(i => [i, { creata: "x" }]))) => ({ documento: { id, titolo: "Titolo " + id, versioni: { h: { n: 1, metodo: "m", righe_sha256: "r" } } }, schemi: { [chiaveSchema(schema)]: schema }, idee, evidenze });
const mondo = () => new Map([["a.pdf", doc("do-a", { e1: ev(["i1"], 4), e2: ev(["i2"], 17) })], ["b.pdf", doc("do-b", { e3: ev(["i3"], 2, { categoria: metodo.id }) })]]);

/** Come ricerca::update: campo per campo, null toglie. */
function applica(m, ops, campo = "cambi") {
  const out = new Map([...m].map(([k, v]) => [k, structuredClone(v)]));
  for (const o of ops) for (const [racc, voci] of Object.entries(o[campo])) for (const [id, v] of Object.entries(voci)) {
    const t = out.get(o.path)[racc] ??= {};
    if (v === null) delete t[id]; else { t[id] = { ...t[id] ?? {} }; for (const [k, x] of Object.entries(v)) if (x === null) delete t[id][k]; else t[id][k] = x; }
  }
  return out;
}
/** Ogni operazione deve tornare esattamente indietro e non lasciare idee senza passaggi o passaggi senza idea. */
function prova(m, ops) {
  const dopo = applica(m, ops);
  assert.deepEqual(applica(dopo, ops, "inverso"), m);
  for (const d of dopo.values()) assert.deepEqual([...new Set(Object.values(d.evidenze).flatMap(e => e.idee))].sort(), Object.keys(d.idee).sort());
  return dopo;
}

test("caso di riferimento: il secondo passaggio, in un'altra pagina, collegato alla stessa idea: 2 evidenze, 1 idea", () => {
  const m = new Map([["a.pdf", mondo().get("a.pdf")]]), dopo = prova(m, collega(m, { path: "a.pdf", id: "e2" }, "i1")), l = elenco(dopo);
  assert.equal(l.length, 1);
  assert.deepEqual(l[0].passaggi.map(x => [x.id, x.e.posizioni[0].pagina]), [["e1", 4], ["e2", 17]]);
  const righe = tabella("evidenze", [{ nome: "a.pdf", dati: dopo.get("a.pdf") }], { schema, progetto }).righe;
  assert.deepEqual(righe.map(r => [r.item_id, r.evidence_id, r.page_start, r.project_id]), [["i1", "e1", 4, "pr-1"], ["i1", "e2", 17, "pr-1"]]);
});
test("idee: collegare tra documenti, separare, aggiungere, unire senza perdere fonti", () => {
  let m = mondo();
  m = prova(m, scriviIdea(m, "i1", "Falsi allarmi"));
  m = prova(m, collega(m, { path: "b.pdf", id: "e3" }, "i1"));
  assert.equal(m.get("b.pdf").idee.i1.testo, "Falsi allarmi", "l'idea arriva anche nell'altro file");
  m = prova(m, scriviIdea(m, "i1", "Troppi falsi allarmi"));
  assert.deepEqual([...m.values()].map(d => d.idee.i1.testo), ["Troppi falsi allarmi", "Troppi falsi allarmi"]);
  m = prova(m, aggiungiIdea(m, { path: "a.pdf", id: "e2" }));
  assert.equal(m.get("a.pdf").evidenze.e2.idee.length, 2);
  const sep = prova(m, separa(m, { path: "b.pdf", id: "e3" }, "i1"));
  assert.notEqual(sep.get("b.pdf").evidenze.e3.idee[0], "i1");
  const uniti = prova(m, unisci(m, ["i2", "i1"])), l = elenco(uniti), i = l.find(x => x.id === "i2");
  assert.deepEqual([i.passaggi.length, i.testo, uniti.get("a.pdf").idee.i2.unite], [3, "Troppi falsi allarmi", ["i1"]]);
  const due = prova(m, scriviIdea(m, i.id, "Costano molto")), insieme = prova(due, unisci(due, ["i2", "i1"]));
  assert.deepEqual(insieme.get("a.pdf").idee.i2.testo.split("\n").sort(), ["Costano molto", "Troppi falsi allarmi"], "unendo non si perde nessun testo");
  assert.equal(nomeIdea({ testo: "", passaggi: [{ e: { parafrasi: "", citazione: "C" } }] }), "C");
});
test("schemi: modelli, versioni, campi personalizzati", () => {
  assert.deepEqual(MODELLI.map(m => m[1].length), [10, 6, 5]);
  for (const m of MODELLI) { const s = schemaIniziale(m), t = s.categorie.map(c => c.tasto); assert.equal(new Set(t).size, t.length); assert.ok(!t.includes("E")); }
  const c = copiaSchema(schema); assert.deepEqual([c.id !== schema.id, c.categorie[0].id], [true, gap.id]);
  assert.equal(aggiornaSchema(schema, schema.categorie.map((c, i) => i ? c : { ...c, inclusione: "solo empirici" })).versione, 2);
  assert.equal(aggiornaSchema(schema, schema.categorie, { nome: "Altro" }).versione, 1);
  assert.deepEqual([erroreCampi([{ nome: "Paese" }]), erroreCampi([{ nome: "DOI" }])?.[0], erroreCampi([{ nome: "x y" }, { nome: "X-Y" }])?.[0]], [null, 0, 1]);
});
test("stato: un'assenza dichiarata è 0, una categoria mai guardata resta vuota", () => {
  const d = mondo().get("a.pdf");
  assert.deepEqual([statoDi({}, "pr-1"), statoDi({}, "pr-1", { aperto: true }), statoDi(d, "pr-1")], ["nuovo", "lettura", "codifica"]);
  d.codifica = { "pr-1": { stato: "vuoto", assenti: { [metodo.id]: "2026-12-30" } } };
  assert.equal(statoDi(d, "pr-1"), "codifica", "con evidenze non può essere senza evidenze");
  assert.equal(statoDi({ codifica: d.codifica }, "pr-1"), "vuoto");
  const altra = schema.categorie[4].id;
  assert.deepEqual([gap.id, metodo.id, altra].map(c => conteggio(d, "pr-1", c, "codifica")), [2, 0, ""]);
});

const voci = () => [...mondo()].map(([nome, dati]) => ({ nome, dati }));
test("livelli: idee, documenti e categorie con le loro fonti", () => {
  const v = voci(); v[0].dati.codifica = { "pr-1": { stato: "completato", assenti: { [metodo.id]: "x" } } };
  const w = tabella("categorie", v, { schema, progetto });
  assert.equal(w.colonne[w.colonne.indexOf("Research Gap") + 1], "Research Gap Source");
  assert.deepEqual(w.righe.map(r => [r["Research Gap"], r["Research Gap Source"], r[metodo.nome]]), [["Citazione p4\nCitazione p17", "p. 4, l. 18–21\np. 17, l. 18–21", 0], ["", "", "Citazione p2"]]);
  const d = tabella("documenti", v, { schema, progetto }).righe;
  assert.deepEqual(d.map(r => [r.document_status, r.evidence_count, r.item_count, r.n_RESEARCH_GAP]), [["completed", 2, 2, 2], ["coding", 1, 1, ""]]);
  assert.equal(tabella("idee", v, { schema, progetto }).righe.length, 3);
});
test("campi personalizzati, correzioni e colonne scelte non toccano la citazione originale", async () => {
  const s = { ...schema, campi: [{ id: "cp-1", nome: "Paese studiato" }] }, v = voci();
  Object.assign(v[0].dati.evidenze.e1, { citazione_corretta: "Corretta", tag: ["a", "b"], campi: { "cp-1": "Italia" }, sottocategoria: "Teorico" });
  const t = tabella("evidenze", v, { schema: s, progetto }), r = t.righe[0];
  assert.deepEqual([r.quote, r.quote_corrected, r.tags, r.paese_studiato, r.subcategory], ["Citazione p4", "Corretta", "a; b", "Italia", "Teorico"]);
  assert.deepEqual(t.colonne.slice(0, COLONNE.length), COLONNE);
  const c = colonneScelte(["a", "b", "c"], [{ k: "b", nome: "Bi", si: true }, { k: "a", nome: "A", si: false }, { k: "sparita", si: true }]);
  assert.deepEqual(c.map(x => [x.k, x.si]), [["b", true], ["a", false], ["c", true]]);
  const f = await file("csv", v, { schema: s, progetto, date: "giorno", testo: "utf8", sep: ",", scelte: [{ k: "quote", nome: "Citazione, originale", si: true }, { k: "created_at", nome: "Data", si: true }, ...t.colonne.filter(k => !["quote", "created_at"].includes(k)).map(k => ({ k, nome: k, si: false }))] });
  assert.equal(new TextDecoder("utf-8", { ignoreBOM: true }).decode(f.dati).split("\r\n").slice(0, 2).join("|"), '"Citazione, originale","Data"|"Citazione p4","2026-12-30"');
});
test("codifiche del testo", () => {
  assert.deepEqual([...codifica("\uFEFFè", "utf16")], [0xff, 0xfe, 0xe8, 0]);
  assert.deepEqual([...codifica("\uFEFFè", "bom")], [0xef, 0xbb, 0xbf, 0xc3, 0xa8]);
  assert.deepEqual([...codifica("\uFEFFè", "utf8")], [0xc3, 0xa8]);
});
test("JSON: niente si perde", () => {
  const v = voci(), j = JSON.parse(JSON.stringify(json(v, schema, progetto)));
  assert.deepEqual(j.documenti.flatMap(d => d.evidenze.map(e => [d.file, e.id, e.citazione_grezza, e.posizioni])), v.flatMap(x => Object.entries(x.dati.evidenze).map(([id, e]) => [x.nome, id, e.citazione_grezza, e.posizioni])));
  assert.equal(j.schema.categorie.length, 10);
});

/** Lettore di zip e fogli indipendente da chi scrive. */
function leggi(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length), out = {}; let q = v.getUint32(b.length - 6, true);
  for (let i = v.getUint16(b.length - 12, true); i > 0; i--) {
    const l = v.getUint16(q + 28, true), at = v.getUint32(q + 42, true), nome = new TextDecoder().decode(b.subarray(q + 46, q + 46 + l)), da = at + 30 + v.getUint16(at + 26, true), dati = b.subarray(da, da + v.getUint32(q + 20, true));
    out[nome] = new TextDecoder().decode(v.getUint16(q + 10, true) ? inflateRawSync(dati) : dati); q += 46 + l;
  }
  return out;
}
const celle = x => Object.fromEntries([...x.matchAll(/<c r="([A-Z]+\d+)"[^>]*>(?:<v>([^<]*)<\/v>|<is><t[^>]*>([^<]*)<\/t><\/is>)<\/c>/g)].map(m => [m[1], m[2] ?? m[3].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")]));
test("Excel: testi intatti, numeri come numeri, nessuna formula, niente troncato", async () => {
  const strano = '=1+1 & <b> "è" 中文 🙂\nriga due', lungo = "🙂".repeat(LIMITE);
  const r = await xlsx([{ nome: "A/B:C", colonne: ["x", "y"], righe: [[strano, 42], [lungo, "\u0001ok_x0041_"]] }, { nome: "a b c", colonne: ["z"], righe: [] }]);
  const f = leggi(r.dati), uno = celle(f["xl/worksheets/sheet1.xml"]), lunghi = celle(f["xl/worksheets/sheet3.xml"]);
  assert.deepEqual([uno.A2, uno.B2, uno.B3, r.lunghi], [strano, "42", "ok_x005F_x0041_", 1]);
  assert.ok(uno.A3.length <= LIMITE && uno.A3.includes("Long texts"));
  assert.equal(Object.keys(lunghi).filter(k => /^D(?!1$)/.test(k)).map(k => lunghi[k]).join(""), lungo);
  assert.ok(!f["xl/worksheets/sheet1.xml"].includes("<f>"));
  assert.deepEqual([...f["xl/workbook.xml"].matchAll(/sheet name="([^"]+)"/g)].map(m => m[1]), ["A B C", "a b c 2", "Long texts"]);
  const colonne = await xlsx([{ nome: "n", colonne: Array.from({ length: 60 }, (_, i) => "c" + i), righe: [] }]);
  assert.ok(leggi(colonne.dati)["xl/worksheets/sheet1.xml"].includes('r="BH1"'));
});
test("150 documenti e 10.000 evidenze: Excel completo e in tempi ragionevoli", async () => {
  const v = Array.from({ length: 150 }, (_, n) => ({ nome: `Paper_${n}.pdf`, dati: doc("do-" + n, Object.fromEntries(Array.from({ length: 67 }, (_, k) => [`e${n}-${k}`, ev([`i${n}-${k}`], k + 1)]))) })), da = performance.now();
  const f = await file("xlsx", v, { schema, progetto }), x = leggi(f.dati);
  assert.equal(f.righe, 10050);
  assert.equal((x["xl/worksheets/sheet1.xml"].match(/<row /g) ?? []).length, 10051);
  assert.ok(performance.now() - da < 15000, `${performance.now() - da} ms`);
});
test("tempo: si ferma con la finestra dietro, in pausa, senza attività e quando il PC dorme", () => {
  const c = new Cronometro(0, 1); let ora = 0;
  const vai = (s, cosa, o) => { for (let i = 0; i < s; i++) c.passo(ora += 1000, cosa, o); };
  vai(30, "lettura"); vai(20, "lettura", { fuoco: false }); vai(20, "codifica", { pausa: true });
  c.vivo(ora); vai(100, "codifica"); c.vivo(ora); ora += 3600000; c.passo(ora, "lettura");
  const s = c.sessione({ progetto: "p" });
  assert.deepEqual([s.aperto_s, s.lettura_s, s.codifica_s, s.revisione_s], [170, 30, 59, 0]);
  const t = riepilogo({ tempi: { a: s, b: { ...s, progetto: "altro" } }, codifica: { p: { tempo_dichiarato: 45 } } }, "p", 2);
  assert.deepEqual([t.sessioni, t.attivo, t.medio, t.dichiarato], [1, 89, 44.5, 45]);
  assert.deepEqual([45, 720, 3900].map(durata), ["45 s", "12 min", "1 h 05 min"]);
});
