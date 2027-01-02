// Il progetto guidato (che cosa fare adesso) e le note portate in un progetto.
import test from "node:test";
import assert from "node:assert/strict";
import { PASSI, adesso } from "../ui/percorso.js";
import { copiaNote, corrisponde } from "../ui/trasporto.js";
import { FINITI, chiaveSchema } from "../ui/evidenze.js";

const fine = [...FINITI][0], d = (stato, x = {}) => ({ nome: stato, stato, ...x });
const dice = x => { const a = adesso({ documenti: [], ...x }); assert.ok(PASSI.includes(a.passo)); return `${a.passo}/${a.cosa}`; };

test("adesso: un passo alla volta, dai documenti all'esportazione", () => {
  assert.equal(dice({}), "codifica/aggiungi");
  assert.equal(dice({ documenti: [d("nuovo"), d("nuovo")] }), "codifica/comincia");
  assert.equal(dice({ documenti: [d(fine), d("verificare")] }), "controlla/verifica");
  assert.equal(dice({ documenti: [d(fine)], verificare: 2 }), "controlla/controlla");
  assert.equal(dice({ documenti: [d(fine)] }), "esporta/esporta");
});
test("adesso: prima si finisce il documento già iniziato, e uno sparito non si propone", () => {
  const iniziato = d("codifica");
  assert.equal(adesso({ documenti: [d("nuovo"), iniziato] }).doc, iniziato);
  const c = d("nuovo"); assert.equal(adesso({ documenti: [d("codifica", { manca: true }), c] }).doc, c);
  assert.equal(dice({ documenti: [d(fine), d("nuovo", { manca: true })] }), "codifica/ritrova");
});
test("adesso: in più persone serve il codice, poi si congela e si confronta", () => {
  const i = { indipendente: true };
  assert.equal(dice({ ...i, documenti: [d("nuovo")] }), "codifica/codice");
  assert.equal(dice({ ...i, codice: "R1", documenti: [d("nuovo")] }), "codifica/comincia");
  assert.equal(dice({ ...i, codice: "R1", documenti: [d(fine)] }), "confronta/congela");
  assert.equal(dice({ ...i, codice: "R1", documenti: [d(fine)], congelata: true }), "confronta/confronta");
});

const schema = { id: "sc-1", nome: "Prova", versione: 1, campi: [], categorie: [{ id: "c-lim", nome: "Limiti", colore: "#fff", codice: "L" }, { id: "c-met", nome: "Metodo", colore: "#fff", codice: "M" }] };
const nota = (id, idee = []) => ({ id, testo: "passo " + id, pagina: 1, idee, categoria: "et-a", creata: "2026-01-01T00:00:00.000Z" });

test("un'etichetta trova da sola la categoria con lo stesso nome", () => {
  assert.equal(corrisponde({ id: "x", nome: "LIMITI" }, schema), "c-lim");
  assert.equal(corrisponde({ id: "x", nome: "Altro" }, schema), "");
  assert.equal(corrisponde({ id: "", nome: "Limiti" }, schema), "");
});
test("le note si copiano nel progetto: la nota non si tocca, l'appunto in comune resta uno, niente doppioni", () => {
  const dati = { idee: { "it-1": { testo: "vale per due", creata: "2026-01-01T00:00:00.000Z" } } };
  const note = [nota("n1", ["it-1"]), nota("n2", ["it-1"]), nota("n3"), nota("n4")].map((e, i) => ({ path: "a.pdf", id: e.id, e, dati, etichetta: i === 2 ? "fuori" : "et-a" }));
  const prima = structuredClone(note);
  const r = copiaNote(note, new Map([["et-a", "c-lim"], ["fuori", ""]]), { id: "pr-1", schema }, "R1", () => new Set(["n4"]), "2027-01-02T00:00:00.000Z");
  assert.deepEqual(note, prima);
  assert.deepEqual([r.portate, r.gia, r.ops.length], [2, 1, 1]);
  const { cambi, inverso } = r.ops[0], ev = Object.values(cambi.evidenze);
  assert.deepEqual(ev.map(e => [e.nota, e.progetto, e.categoria, e.ricercatore, e.testo]), [["n1", "pr-1", "c-lim", "R1", "passo n1"], ["n2", "pr-1", "c-lim", "R1", "passo n2"]]);
  assert.deepEqual(ev[0].idee, ev[1].idee); assert.notEqual(ev[0].idee[0], "it-1");
  assert.equal(cambi.idee[ev[0].idee[0]].testo, "vale per due");
  assert.ok(cambi.schemi[chiaveSchema(schema)]);
  for (const c of ["evidenze", "idee"]) { assert.deepEqual(Object.keys(inverso[c]), Object.keys(cambi[c])); assert.ok(Object.values(inverso[c]).every(v => v === null)); }
});
