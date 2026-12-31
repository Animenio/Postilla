// Codifica indipendente, congelamento, confronto e misure di accordo.
import test from "node:test";
import assert from "node:assert/strict";
import { alfa, categoriaComune, coppia, decise, differenze, doppioni, gruppi, kappa, misure, nodi, righeComuni, sovrapposizione } from "../ui/accordo.js";
import { abbina, apriBusta, chiaveCodifica, daRighe, decodifica, imbusta, istantanea, leggiCsv, leggiJson, passaggio, registro, schedaDi, sha256, sostanza, sua } from "../ui/codifiche.js";
import { chiaveSchema, csv, dataset, schemaIniziale, soltanto, statoDi } from "../ui/evidenze.js";
import { json } from "../ui/esporta.js";
import { riepilogo } from "../ui/tempo.js";

const schema = schemaIniziale(), [gap, futuro, limite] = schema.categorie, progetto = { id: "pr-1", nome: "Tesi", schema, indipendente: true };
const vicino = (a, b, m) => assert.ok(Math.abs(a - b) < 5e-4, `${m ?? ""} ${a} ≠ ${b}`);
const ev = (da, a, altro = {}) => ({ idee: ["it-" + da + a + (altro.ricercatore ?? "R1")], categoria: gap.id, schema: chiaveSchema(schema), progetto: "pr-1", citazione: "testo", parafrasi: "", interpretazione: "", versione: "h1", esito: "esatta", ricercatore: "R1", creata: "2026-01-01", modificata: "2026-01-01",
  testo_da: da, testo_a: a, posizioni: [{ pagina: 1, riga_da: Math.floor(da / 100) + 1, riga_a: Math.floor((a - 1) / 100) + 1 }], ...altro });
const doc = (evidenze, altro = {}) => ({ nome: "a.pdf", sha256: "h1", analizzato: true, documento: { versioni: { h1: { n: 1, righe_sha256: "r1" } } }, schemi: { [chiaveSchema(schema)]: schema }, idee: {}, evidenze, ...altro });
const fonte = (nome, documenti, tipo = "umano") => ({ serie: "se-" + nome, nome, tipo, documenti });
const prepara = (fonti, legami = {}, decisioni = {}, k = "d1") => { const l = gruppi(nodi(fonti, k, { schema }), legami); return { k, gruppi: l, decise: decise(l, decisioni) }; };

// ------------------------------------------------------------ misure, con valori pubblicati
test("alfa di Krippendorff: gli esempi di Krippendorff (2011)", () => {
  const colonne = r => r[0].map((_, i) => r.map(x => x[i])), v = s => s.split(" ").map(x => x === "." ? null : x);
  vicino(alfa(colonne([v("0 1 0 0 0 0 0 0 1 0"), v("1 1 1 0 0 1 0 0 0 0")])).valore, 0.095, "due osservatori, valori binari");
  vicino(alfa(colonne([v("a a b b d c c c e d d a"), v("b a b b b c c c e d d d")])).valore, 0.692, "due osservatori, valori nominali");
  const q = alfa(colonne([v("1 2 3 3 2 1 4 1 2 . . ."), v("1 2 3 3 2 2 4 1 2 5 . 3"), v(". 3 3 3 2 3 4 2 2 5 1 ."), v("1 2 3 3 2 4 4 1 2 5 1 .")]));
  vicino(q.valore, 0.743, "quattro osservatori con dati mancanti"); assert.deepEqual([q.unita, q.valori], [11, 40], "l'unità con un solo valore non conta");
  assert.equal(alfa([["a", "a"], ["a", "a"]]).perche, "un_solo_valore"); assert.equal(alfa([["a", null]]).perche, "nessuna_unita");
  assert.equal(alfa([["a", "a"], ["b", "b"]]).valore, 1);
  const d = alfa([["a", "a"], ["a", "b"]]); assert.equal(d.osservato, .5, "«osservato» è il disaccordo, non l'accordo"); vicino(1 - d.osservato / d.atteso, d.valore, "alfa = 1 - osservato / atteso");
});
test("kappa di Cohen: esempio noto, casi limite", () => {
  const l = [...Array(20).fill(["s", "s"]), ...Array(5).fill(["s", "n"]), ...Array(10).fill(["n", "s"]), ...Array(15).fill(["n", "n"])], k = kappa(l);
  vicino(k.valore, 0.4); vicino(k.po, .7); vicino(k.pe, .5); assert.equal(k.unita, 50);
  assert.deepEqual([kappa([["a", "a"], ["a", "a"]]).valore, kappa([["a", "a"]]).perche, kappa([]).perche], [null, "un_solo_valore", "nessuna_unita"]);
  vicino(kappa([["a", "b"], ["b", "a"]]).valore, -1);
});

// ------------------------------------------------------------ sovrapposizioni
test("testo e righe in comune sono due misure diverse, e null non è zero", () => {
  const [a, b, c, d] = nodi([fonte("R1", { d1: doc({ a: ev(0, 100), b: ev(50, 150), c: ev(10, 40), d: ev(200, 300, { posizioni: [{ pagina: 1 }] }) }) })], "d1", { schema });
  assert.deepEqual([sovrapposizione(a, b).corto, sovrapposizione(a, b).unione, sovrapposizione(a, b).come], [.5, 50 / 150, "posizione"]);
  assert.equal(righeComuni(a, b).unione, .5); assert.equal(sovrapposizione(a, c).corto, 1); assert.equal(sovrapposizione(a, d).corto, 0);
  assert.equal(righeComuni(a, d), null, "senza righe non si può dire");
  const testo = "The absence of a common benchmark prevents any comparison between detection methods", altra = (citazione, versione = "") => ({ e: { citazione, versione, posizioni: [] } });
  const s = sovrapposizione(altra(testo), altra("a common bench\u00admark prevents ANY comparison"));
  assert.deepEqual([s.corto, s.come], [1, "parole"]);
  assert.equal(sovrapposizione(altra(testo), altra("Completely different words appear in this other quotation")).corto, 0);
  assert.equal(sovrapposizione(altra(testo, "h1"), { e: { ...ev(0, 100), versione: "h2", citazione: testo } }).come, "parole", "versioni diverse del file: la posizione non vale");
  assert.equal(righeComuni({ e: ev(0, 100) }, { e: ev(0, 100, { versione: "h2" }) }), null);
  assert.equal(sovrapposizione(altra(""), altra(testo)), null);
});

// ------------------------------------------------------------ corrispondenze
test("una proposta non è un accordo: serve la conferma, e una persona può separare o unire", () => {
  const f = [fonte("R1", { d1: doc({ a: ev(0, 100), b: ev(500, 600) }) }), fonte("R2", { d1: doc({ c: ev(20, 100, { categoria: limite.id }), d: ev(900, 990) }) })];
  let d = prepara(f);
  assert.deepEqual(d.gruppi.map(g => [g.nodi.map(n => n.id).join(), g.confermato]), [["a,c", false], ["b", true], ["d", true]]);
  const k = coppia("se-R1/a", "se-R2/c"), diff = differenze(d.gruppi[0]);
  assert.deepEqual([diff.categoria, diff.posizione, diff.testo.corto], [true, false, 1]);
  assert.equal(misure({ fonti: f, docs: [d], schema }).estrazione[0].sospesi, 1, "finché c'è una proposta il documento non entra nel conto");
  assert.equal(misure({ fonti: f, docs: [d], schema }).estrazione[0].jaccard.valore, null);
  vicino(misure({ fonti: f, docs: [d], schema, provvisorio: true }).estrazione[0].jaccard.valore, 1 / 3);
  d = prepara(f, { [k]: { esito: "stessa" } }); assert.ok(d.gruppi[0].confermato);
  const e = misure({ fonti: f, docs: [d], schema }).estrazione[0]; assert.deepEqual([e.entrambi, e.soloA, e.soloB, e.jaccard.num, e.jaccard.den], [1, 1, 1, 1, 3]); vicino(e.f1.valore, .5);
  assert.equal(prepara(f, { [k]: { esito: "diversa" } }).gruppi.length, 4, "stesso passaggio, idee diverse: restano separati");
  const m = prepara(f, { [coppia("se-R1/b", "se-R2/d")]: { esito: "stessa" } }); assert.ok(m.gruppi.some(g => g.nodi.map(n => n.id).join() === "b,d" && g.confermato), "stessa idea in punti diversi: la unisce una persona");
});
test("tre codifiche: un passaggio per codifica, la conferma parziale non basta", () => {
  const f = [fonte("R1", { d1: doc({ a: ev(0, 100), x: ev(5, 95, { categoria: limite.id }) }) }), fonte("R2", { d1: doc({ b: ev(0, 100) }) }), fonte("AI", { d1: doc({ c: ev(0, 100) }) }, "ai")];
  const d = prepara(f, { [coppia("se-R1/a", "se-R2/b")]: { esito: "stessa" } }), g = d.gruppi.find(g => g.nodi.length === 3);
  assert.deepEqual([g.nodi.map(n => n.id).join(), g.confermato, d.gruppi.length], ["a,b,c", false, 2], "a parità di testo vince la stessa categoria");
  const m = misure({ fonti: f, docs: [d], schema }).estrazione;
  assert.deepEqual(m.map(x => [x.tra.join("-"), x.sospesi]), [["0-1", 0], ["0-2", 1], ["1-2", 1]]);
  // Chi separa un passaggio da un gruppo lo separa da tutti.
  const s = prepara(f, { [coppia("se-R1/a", "se-R2/b")]: { esito: "stessa" }, [coppia("se-AI/c", "se-R2/b")]: { esito: "diversa" } });
  assert.ok(!s.gruppi.some(g => g.nodi.length === 3));
});
test("possibili doppioni nella stessa codifica", () => {
  const d = doppioni(nodi([fonte("R1", { d1: doc({ a: ev(0, 100), b: ev(2, 100, { idee: ["altra"] }), c: ev(0, 100, { categoria: limite.id, idee: ["z"] }) }) })], "d1", { schema }));
  assert.deepEqual([...d.keys()].sort(), ["se-R1/a", "se-R1/b"]);
});

// ------------------------------------------------------------ misure sui dati
test("un documento non analizzato non conta come vuoto, uno analizzato e vuoto sì", () => {
  const con = doc({ a: ev(0, 100) }), vuoto = doc({}), non = doc({}, { analizzato: false });
  const f = [fonte("R1", { d1: con, d2: vuoto, d3: con }), fonte("R2", { d1: doc({ b: ev(0, 100) }), d2: vuoto, d3: non })], legami = { [coppia("se-R1/a", "se-R2/b")]: { esito: "stessa" } };
  const docs = ["d1", "d2", "d3"].map(k => prepara(f, legami, {}, k)), m = misure({ fonti: f, docs, schema });
  assert.deepEqual([m.presenza[0].documenti, m.presenza[0].accordo.den, m.presenza[0].si, m.presenza[0].no], [2, 20, 1, 19]);
  assert.equal(m.presenza[0].kappa.valore, 1); assert.equal(m.estrazione[0].nonComuni, 1); assert.equal(m.estrazione[0].jaccard.valore, 1);
  assert.equal(m.classificazione[0].kappa.perche, "un_solo_valore", "una sola categoria usata: kappa non esiste");
  assert.equal(m.tutte.presenza.unita, 20, "alfa: il terzo documento ha un solo valore per unità");
});
test("Precision, Recall e F1 contro il riferimento riconciliato", () => {
  const f = [fonte("R1", { d1: doc({ a: ev(0, 100), b: ev(200, 300) }) }), fonte("AI", { d1: doc({ c: ev(0, 100, { categoria: limite.id }), d: ev(400, 500), e: ev(600, 700) }) }, "ai")], legami = { [coppia("se-R1/a", "se-AI/c")]: { esito: "stessa" } };
  const si = (membri, da, categoria = gap.id) => ({ membri, esito: "inclusa", da, evidenza: { categoria } }), D = { 1: si(["se-R1/a", "se-AI/c"], "se-R1/a"), 2: si(["se-R1/b"], "se-R1/b"), 3: si(["se-AI/d"], "se-AI/d"), 4: { membri: ["se-AI/e"], esito: "esclusa" } };
  const m = misure({ fonti: f, docs: [prepara(f, legami, D)], schema }).riferimento, [r1, ai] = m;
  assert.deepEqual([r1.vp, r1.fp, r1.fn, ai.vp, ai.fp, ai.fn, ai.vpc], [2, 0, 1, 2, 1, 1, 1]);
  vicino(ai.passaggi.precision.valore, 2 / 3); vicino(ai.passaggi.recall.valore, 2 / 3); vicino(ai.passaggi.f1.valore, 2 / 3); vicino(ai.categorie.precision.valore, 1 / 3); assert.ok(r1.contribuisce);
  delete D[4]; const p = misure({ fonti: f, docs: [prepara(f, legami, D)], schema }).riferimento[1];
  assert.deepEqual([p.documenti, p.incompleti, p.passaggi.precision.valore], [0, 1, null], "senza tutte le decisioni non c'è un riferimento");
  assert.ok(prepara(f, { [coppia("se-R1/a", "se-AI/c")]: { esito: "diversa" } }, D).decise.get("se-R1/a").vecchia, "la corrispondenza è cambiata dopo la decisione: va rivista");
});
test("categorie: per identificativo, codice o nome; quelle estranee non si confondono", () => {
  const altro = { categorie: [{ id: "z", nome: "Lacuna", codice: "RESEARCH_GAP" }, { id: "w", nome: "limitation", codice: "" }, { id: "y", nome: "Novità", codice: "" }] };
  assert.deepEqual(["z", "w", "y"].map(c => categoriaComune({ categoria: c, schema: "s" }, { s: altro }, schema)).map(c => [c.nome, !!c.estranea]), [["Research Gap", false], ["Limitation", false], ["Novità", true]]);
});

// ------------------------------------------------------------ codifica indipendente
test("nella codifica indipendente ognuno vede solo le sue evidenze, mai quelle di un'AI", () => {
  const l = { a: ev(0, 1), b: ev(0, 1, { ricercatore: "R2" }), c: ev(0, 1, { ricercatore: "" }), d: ev(0, 1, { ai: { modello: "x" } }), e: ev(0, 1, { progetto: "pr-2" }) };
  assert.deepEqual(Object.keys(soltanto({ evidenze: l }, sua(progetto, "R1")).evidenze), ["a"]);
  assert.deepEqual(Object.keys(soltanto({ evidenze: l }, sua({ ...progetto, indipendente: false }, "R1")).evidenze), ["a", "b", "c", "d"]);
  assert.deepEqual([chiaveCodifica(progetto, "R1"), chiaveCodifica({ id: "p" }, "R1"), chiaveCodifica(null)], ["pr-1@R1", "p", "nessuno"]);
});
const applica = (m, ops, campo) => { const out = structuredClone(m); for (const o of ops) for (const [r, voci] of Object.entries(o[campo])) for (const [id, v] of Object.entries(voci)) { const t = out.get(o.path)[r] ??= {}; if (v === null) delete t[id]; else { t[id] = { ...t[id] ?? {} }; for (const [k, x] of Object.entries(v)) if (x === null) delete t[id][k]; else t[id][k] = x; } } return out; };
test("passare alla codifica indipendente: stato proprio, firma e idee separate; si può tornare indietro", () => {
  const m = new Map([["a.pdf", { evidenze: { a: ev(0, 1, { idee: ["i1"] }), b: ev(2, 3, { idee: ["i1"], ricercatore: "R2" }), c: { ...ev(4, 5, { idee: ["i2"] }), ricercatore: undefined } }, idee: { i1: { testo: "comune" }, i2: {} }, codifica: { "pr-1": { stato: "completato", ricercatore: "R1", modificata: "2" } } }]]);
  delete m.get("a.pdf").evidenze.c.ricercatore;
  const ops = passaggio(m, { id: "pr-1", ricercatore: "R1", indipendente: true, adotta: true }), d = applica(m, ops, "cambi").get("a.pdf");
  assert.equal(d.evidenze.c.ricercatore, "R1"); assert.notEqual(d.evidenze.a.idee[0], "i1"); assert.equal(d.evidenze.b.idee[0], "i1"); assert.equal(d.idee[d.evidenze.a.idee[0]].testo, "comune");
  assert.equal(d.codifica["pr-1@R1"].stato, "completato"); assert.deepEqual(applica(new Map([["a.pdf", d]]), ops, "inverso"), m);
  assert.ok(!Object.keys(passaggio(m, { id: "pr-1", ricercatore: "R1", indipendente: true })[0].cambi.evidenze).includes("c"), "senza il consenso non si firma nulla");
  d.codifica["pr-1@R1"] = { stato: "verificare", modificata: "3" };
  assert.equal(applica(new Map([["a.pdf", d]]), passaggio(new Map([["a.pdf", d]]), { id: "pr-1", ricercatore: "R1", indipendente: false }), "cambi").get("a.pdf").codifica["pr-1"].stato, "verificare");
});
test("cronologia: che cosa è cambiato, con il valore di prima", () => {
  const prima = { evidenze: { a: { parafrasi: "x", modificata: "1" }, b: { citazione: "q" } } }, s = Object.values(registro(prima, { evidenze: { a: { parafrasi: "y", modificata: "2" }, b: null, c: { citazione: "n" } }, codifica: { k: { stato: "completato" } }, tempi: { t: {} } }, { ricercatore: "R1", progetto: "pr-1", ora: "O" }));
  assert.deepEqual(s.map(x => [x.cosa, x.di, x.id]), [["modificata", "evidenza", "a"], ["eliminata", "evidenza", "b"], ["creata", "evidenza", "c"], ["creata", "stato", "k"]]);
  assert.deepEqual([s[0].campi, s[1].prima, s[0].quando, s[0].ricercatore], [{ parafrasi: ["x", "y"] }, { citazione: "q" }, "O", "R1"]);
  assert.deepEqual(registro(prima, { evidenze: { a: { parafrasi: "x", modificata: "3" } } }, {}), {}, "una riscrittura uguale non è una modifica");
});
test("tempi e stati sono di ciascun ricercatore", () => {
  const d = { tempi: { a: { progetto: "pr-1", ricercatore: "R1", lettura_s: 60 }, b: { progetto: "pr-1", ricercatore: "R2", lettura_s: 600 } }, codifica: { "pr-1@R1": { stato: "completato" } }, evidenze: {} };
  assert.deepEqual([riepilogo(d, "pr-1@R1").lettura, riepilogo(d, "pr-1").lettura, riepilogo(d, "nessuno").sessioni], [60, 660, 0]);
  assert.deepEqual([statoDi(d, "pr-1@R1", { fermo: true }), statoDi(d, "pr-1@R2", { fermo: true })], ["congelato", "nuovo"], "congelare non fa sembrare finito ciò che non lo è");
});

// ------------------------------------------------------------ congelamento e scambio
const voce = (dati, k = "pd-1") => ({ k, nome: "a.pdf", sha256: "h1", aperto: true, dati });
test("una codifica congelata contiene solo il lavoro di chi la congela, e ogni ritocco si scopre", async () => {
  const dati = { documento: { id: "do-1" }, schemi: { [chiaveSchema(schema)]: schema, altro: {} }, idee: { "it-01R1": {}, segreta: { testo: "di R2" } }, evidenze: { a: ev(0, 1) }, codifica: { "pr-1@R1": { stato: "completato" }, "pr-1@R2": { stato: "vuoto" } },
    tempi: { x: { progetto: "pr-1", ricercatore: "R2" } }, storia: { s: { progetto: "pr-1", ricercatore: "R1" }, t: { progetto: "pr-1", ricercatore: "R2" } } };
  const ds = istantanea({ progetto, chi: "R1", voci: [voce(dati)], versione: 1 }), testo = JSON.stringify(ds), h = await sha256(testo);
  assert.ok(!testo.includes("R2") && !testo.includes("segreta")); assert.deepEqual([ds.documenti["pd-1"].stato, ds.documenti["pd-1"].analizzato, Object.keys(ds.documenti["pd-1"].storia)], ["completato", true, ["s"]]);
  const busta = JSON.parse(imbusta(testo, h)), r = await apriBusta(busta); assert.deepEqual(r.ds, ds);
  await assert.rejects(apriBusta({ ...busta, dati: testo.replace("completato", "vuoto") }), /impronta/);
  const s = schedaDi(ds, h); assert.deepEqual([s.nome, s.versione, s.documenti, s.analizzati, s.evidenze, s.sha256], ["R1", 1, 1, 1, 1, h]);
  const dopo = istantanea({ progetto, chi: "R1", voci: [voce(dati)], versione: 2 }); assert.equal(sostanza(dopo), sostanza(ds), "senza modifiche non serve una versione nuova");
  assert.notEqual(sostanza(istantanea({ progetto, chi: "R1", voci: [voce({ ...dati, evidenze: { a: ev(0, 1, { parafrasi: "nuova" }) } })], versione: 2 })), sostanza(ds));
});
test("i documenti si riconoscono dal contenuto, anche in un progetto creato a parte", () => {
  const r = abbina({ documenti: { x: { sha256: "h1", nome: "altro nome.pdf" }, "pd-2": { sha256: "vecchio", nome: "b.pdf" }, y: { sha256: "h9", nome: "fuori.pdf" } } }, [{ k: "pd-1", sha256: "h1" }, { k: "pd-2", sha256: "h2" }]);
  assert.deepEqual([Object.keys(r.documenti), r.documenti["pd-1"].altra_versione, r.documenti["pd-2"].altra_versione, r.estranei], [["pd-1", "pd-2"], false, true, ["fuori.pdf"]]);
});

// ------------------------------------------------------------ dataset da fuori
const documenti = [{ k: "pd-1", nome: "Rossi 2020.pdf", sha256: "h1", documento: { id: "do-1", doi: "10.1000/ABC", titolo: "Un titolo lungo" } }, { k: "pd-2", nome: "Bianchi.pdf", sha256: "h2", documento: {} }];
test("CSV: separatore, virgolette, a capo, apostrofo delle formule, codifiche diverse", () => {
  assert.deepEqual(leggiCsv('\uFEFFa;b\r\n"x;1";"due\r\nrighe ""e"" virgolette"\r\n;\r\n\'=1+1;2'), [{ a: "x;1", b: 'due\r\nrighe "e" virgolette' }, { a: "=1+1", b: "2" }]);
  assert.deepEqual(leggiCsv('"a;b",c\n1,2\n'), [{ "a;b": "1", c: "2" }]); assert.throws(() => leggiCsv('a,b\n"x,1'), /incompleto/);
  assert.equal(decodifica(Uint8Array.of(0xe8)), "è"); assert.equal(decodifica(new Uint8Array([0xff, 0xfe, 0xe8, 0])), "è");
});
test("un dataset di un'AI: documenti riconosciuti in più modi, nulla scartato in silenzio", () => {
  const { ds, scartate } = daRighe([{ file: "C:\\x\\rossi_2020.PDF".replace("_", " "), category: "research gap", quote: "Uno", page: "p. 4", line_start: "18-21", score: 0.9 }, { doi: "https://doi.org/10.1000/abc", category: "Novelty", quote: "Due", page_start: 2, page_end: 3 },
    { file_name: "ignoto.pdf", category: "Limitation", quote: "Tre" }, { file_name: "Bianchi", category: "", quote: "Quattro" }, { file_name: "Bianchi", category: "Limitation", quote: "" }], { progetto, documenti, nome: "Claude", tipo: "ai", strumento: "Claude" });
  const l = Object.values(ds.documenti["pd-1"].evidenze);
  assert.deepEqual(l.map(e => [e.citazione, e.posizioni, e.esito, e.altro]), [["Uno", [{ pagina: 4, riga_da: 18, riga_a: 21 }], "verificare", { score: .9 }], ["Due", [{ pagina: 2 }, { pagina: 3 }], "verificare", undefined]]);
  assert.equal(l[0].categoria, gap.id); assert.ok(ds.schema.categorie.at(-1).estranea);
  assert.deepEqual(scartate.map(s => [s.riga, s.perche]), [[4, "documento"], [5, "categoria"], [6, "citazione"]]);
  assert.equal(ds.documenti["pd-2"], undefined, "un documento di cui il file non parla non è «analizzato e vuoto»");
  const t = daRighe([], { progetto, documenti, nome: "Claude", tipo: "ai", tutti: true }).ds; assert.ok(t.documenti["pd-2"].analizzato, "a meno che chi importa lo dichiari");
  const chiavi = r => Object.keys(daRighe(r, { progetto, documenti, nome: "x", tipo: "ai" }).ds.documenti["pd-1"].evidenze), riga = { doi: "10.1000/abc", category: "Findings", quote: "Q" };
  assert.deepEqual(chiavi([riga]), chiavi([riga]), "la stessa riga ha sempre lo stesso identificativo");
});
test("JSON: elenchi annidati per documento e dataset esportato da Postilla", () => {
  assert.deepEqual(leggiJson({ model: "m", documents: [{ file_name: "a", evidence: [{ quote: "1" }, { quote: "2" }] }] }), [{ model: "m", file_name: "a", quote: "1" }, { model: "m", file_name: "a", quote: "2" }]);
});
test("andata e ritorno: il CSV di Postilla importato torna alle stesse evidenze, nella stessa posizione", () => {
  const dati = { documento: { id: "do-1", versioni: { h1: { n: 1, metodo: "m", righe_sha256: "r1" } } }, schemi: { [chiaveSchema(schema)]: schema }, idee: { i1: { testo: "Idea" }, i2: {} }, evidenze: { "ev-1": ev(10, 90, { idee: ["i1", "i2"], citazione: "=Citazione «è»; due", tag: ["t1", "t2"], posizioni: [{ pagina: 4, riga_da: 18, riga_a: 21, doc_da: 118, doc_a: 121 }, { pagina: 5, riga_da: 1, riga_a: 2, doc_da: 122, doc_a: 123 }] }) } };
  const { ds, scartate } = daRighe(leggiCsv(csv(dataset(dati, "Rossi 2020.pdf", schema, progetto)).testo), { progetto, documenti, nome: "R2", tipo: "umano" }), e = ds.documenti["pd-1"].evidenze["ev-1"];
  assert.deepEqual([scartate.length, e.citazione, e.idee, e.tag, e.testo_da, e.testo_a, e.esito, e.categoria, e.versione], [0, "=Citazione «è»; due", ["i1", "i2"], ["t1", "t2"], 10, 90, "esatta", gap.id, "h1"]);
  assert.deepEqual(e.posizioni.map(p => [p.pagina, p.riga_da, p.riga_a]), [[4, 18, 21], [5, 1, 2]]); assert.equal(ds.documenti["pd-1"].idee.i1.testo, "Idea");
  const [a, b] = nodi([fonte("R1", { d1: { ...doc(dati.evidenze) } }), fonte("R2", { d1: ds.documenti["pd-1"] })], "d1", { schema }); assert.equal(sovrapposizione(a, b).come, "posizione");
});
test("il JSON del dataset non porta fuori le impostazioni di chi codifica", () => {
  const j = json([], schema, { ...progetto, ricercatore: "R1", congelate: { R1: {} }, codifiche: { x: {} }, chiave: "pr-1@R1" }); assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(j.progetto))), ["id", "nome", "indipendente"]);
});

test("la posizione si legge con o senza intervallo di righe", () => {
  const righe = ["p4:l18", "p4:l18-21; p5:l1-2", "p7"].map((locations, i) => ({ file_name: "A.pdf", category: "Gap", quote: "testo " + i, locations }));
  const { ds } = daRighe(righe, { progetto: { id: "pr-1", nome: "P", schema: { id: "sc-1", versione: 1, categorie: [{ id: "ca-1", nome: "Gap", codice: "GAP" }] } }, documenti: [{ k: "pd-1", nome: "A.pdf", sha256: "a".repeat(64), documento: {} }], nome: "AI", tipo: "ai" });
  assert.deepEqual(Object.values(ds.documenti["pd-1"].evidenze).map(e => e.posizioni), [[{ pagina: 4, riga_da: 18, riga_a: 18 }], [{ pagina: 4, riga_da: 18, riga_a: 21 }, { pagina: 5, riga_da: 1, riga_a: 2 }], [{ pagina: 7 }]]);
});
