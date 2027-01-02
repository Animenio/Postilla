// Dopo una revisione si deve vedere tutto ciò che è cambiato, e che cosa non era stato chiesto.
import test from "node:test";
import assert from "node:assert/strict";
import { aggiorna, confronta, leggi, testo } from "../ui/cambi.js";
import { perDocumento } from "../ui/margini.js";
import { apri, costruisci } from "./pdf.mjs";

const X = "Il metodo è stato provato su dodici aziende.", Z = "I risultati sono molto buoni.", Y = "Le conclusioni valgono solo per il settore bancario.";
const intero = [X, Z, Y].join(" ");
const nota = (m = {}) => ({ id: "n1", tipo: "correggi", testo: Z, prima: X, dopo: Y, ...m });
const messa = (scritto, m = {}) => nota({ testo: scritto || Z, originale: Z, scritto, ...m });
const vedi = (a, b, note = []) => confronta(testo(a), testo(b), note).map(c => [c.nota, c.prima, c.dopo]);

test("X Z Y: cambia solo Z, e il cambiamento è della nota", () => {
  const nuovo = "I risultati sono incoraggianti.";
  assert.deepEqual(vedi(intero, [X, nuovo, Y].join(" "), [messa(nuovo)]), [["n1", "molto buoni", "incoraggianti"]]);
  assert.deepEqual(vedi(intero, [X, nuovo, Y].join(" "), [nota()]), [["n1", "molto buoni", "incoraggianti"]], "anche se il file l'ha riscritto l'AI");
  assert.deepEqual(vedi(intero, [X, Y].join(" "), [messa("")]), [["n1", Z, ""]]);
  assert.deepEqual(vedi(intero, intero, [nota()]), []);
});
test("X Z Y: se cambia anche X o Y, quei cambiamenti sono a parte", () => {
  const nuovo = "I risultati sono incoraggianti.", x = X.replace("dodici", "venti"), y = Y.replace("solo ", "");
  for (const n of [messa(nuovo), nota()])
    assert.deepEqual(vedi(intero, [x, nuovo, y].join(" "), [n]), [[null, "dodici", "venti"], ["n1", "molto buoni", "incoraggianti"], [null, "solo", ""]]);
  assert.deepEqual(vedi(intero, [X, Z, "Servono altri studi.", Y].join(" "), [nota()]), [[null, "", "Servono altri studi."]], "una frase aggiunta accanto alla nota");
  assert.deepEqual(vedi(intero, [X, Z, Y.replace("solo", "anche")].join(" "), [nota({ tipo: "domanda", testo: Y, prima: Z, dopo: "" })]), [[null, "solo", "anche"]], "a una domanda si risponde e basta");
});
test("una parola aggiunta al bordo del passaggio è della nota solo se l'ha scritta la correzione", () => {
  const nuovo = "Tutti " + Z;
  assert.deepEqual(vedi(intero, [X, nuovo, Y].join(" "), [messa(nuovo)]), [["n1", "", "Tutti"]]);
  assert.deepEqual(vedi(intero, [X, nuovo, Y].join(" "), [messa(Z)]), [[null, "", "Tutti"]]);
  assert.deepEqual(vedi("era molto bello ieri", "era molto molto bello ieri", [{ id: "a", tipo: "correggi", testo: "molto bello", originale: "bello", scritto: "molto bello", prima: "era molto", dopo: "ieri" }]), [["a", "", "molto"]]);
});
test("una correzione sopra un'altra resta una correzione chiesta", () => {
  const due = "I risultati sono abbastanza incoraggianti.";
  const note = [messa("I risultati sono incoraggianti."), { id: "n2", tipo: "correggi", testo: due, originale: "I risultati sono incoraggianti.", scritto: due, prima: X, dopo: Y }];
  assert.ok(vedi(intero, [X, due, Y].join(" "), note).every(c => c[0]));
});
test("minuscole, accenti, punteggiatura e trattini contano; a capo, sillabe e legature no", () => {
  assert.deepEqual(vedi("Il caffe e forte, oggi", "Il caffè è forte; Oggi"), [[null, "caffe e forte, oggi", "caffè è forte; Oggi"]]);
  assert.deepEqual(vedi("la revi-\nsione dei con-\nti è ef\uFB01cace", "la revisione\ndei conti è effi-\ncace"), []);
  assert.deepEqual(vedi("un caso ben-\nnoto e self-made", "un caso ben-noto e self-\nmade"), []);
  assert.deepEqual(vedi("un caso ben noto", "un caso ben-noto"), [[null, "ben noto", "ben-noto"]]);
  assert.deepEqual(vedi("https://esempio.it/pa\ngina qui", "https://esempio.it/pagina qui"), []);
  assert.deepEqual(vedi("結果は良い。\n次に進む。", "結果は\n悪い。次に進む。"), [[null, "良", "悪"]]);
});
test("un testo lungo: si trovano tutti i cambiamenti, e in fretta", () => {
  let seme = 7; const caso = n => (seme = seme * 48271 % 2147483647) % n;
  const a = Array.from({ length: 120000 }, () => "p" + caso(9000)), b = [...a], dove = new Set();
  while (dove.size < 300) dove.add(20 + caso(119960));
  for (const i of [...dove].sort((x, y) => y - x)) if (i % 3 === 0) b.splice(i, 1); else if (i % 3 === 1) b.splice(i, 0, "nuova" + i); else b[i] = "altra" + i;
  const t = Date.now(), { length } = confronta(testo(a.join(" ")), testo(b.join(" ")), []);
  assert.ok(length > 280 && length <= 300, String(length)); assert.ok(Date.now() - t < 8000, `${Date.now() - t} ms`);
});
test("ciò che l'utente cambia da sé non si segna, i cambiamenti dell'AI restano", () => {
  const ai = intero.replace("dodici", "venti"), mio = ai.replace("bancario", "assicurativo").replace("sono molto", "sono davvero molto");
  const base = aggiorna(testo(intero), testo(ai), testo(mio));
  assert.deepEqual(confronta(base, testo(mio), []).map(c => [c.prima, c.dopo]), [["dodici", "venti"]]);
  const sopra = ai.replace("venti", "trenta");
  assert.deepEqual(confronta(aggiorna(testo(intero), testo(ai), testo(sopra)), testo(sopra), []).map(c => c.dopo), ["trenta"], "se ritocca proprio quel punto, resta segnato");
});
const pagine = (righe, testa = "Rivista di prova") => [0, 1, 2].map(p => s => { s(`${testa}`, 200, 40, 8); s(String(p + 1), 295, 810, 8); righe.slice(p * 20, p * 20 + 20).forEach((r, i) => s(r, 72, 100 + i * 14)); });
test("in un PDF vero: righe spostate no, parole cambiate sì, con il loro posto nella pagina", async () => {
  const righe = Array.from({ length: 50 }, (_, i) => `Riga ${i + 1} del documento con parole ${"abcdefghij"[i % 10]}${i}`), dopo = [...righe];
  dopo[24] = dopo[24].replace("documento", "testo"); dopo.splice(3, 0, "Una riga aggiunta da sola"); // tutto il resto scende di una riga, e cambia pagina
  const [a, b] = await Promise.all([pagine(righe), pagine(dopo)].map(async p => apri(await costruisci(p))));
  const c = confronta(await leggi(a.pdf, perDocumento(a.pdf)), await leggi(b.pdf, perDocumento(b.pdf)), []);
  assert.deepEqual(c.map(x => [x.prima, x.dopo, x.pagina]), [["", "Una riga aggiunta da sola", 1], ["documento", "testo", 2]]);
  const [x1, y1, x2, y2] = c[1].aree[0].rett[0]; assert.ok(x1 > 72 && x2 > x1 && x2 - x1 < 40 && y2 > y1 && Math.abs(842 - y1 - (100 + 5 * 14)) < 6);
  a.chiudi(); b.chiudi();
});
test("anche un'intestazione cambiata si vede, una volta sola", async () => {
  const righe = Array.from({ length: 60 }, (_, i) => `Riga ${i + 1} del documento`);
  const [a, b] = await Promise.all([pagine(righe), pagine(righe, "Rivista diversa")].map(async p => apri(await costruisci(p))));
  const c = confronta(await leggi(a.pdf, perDocumento(a.pdf)), await leggi(b.pdf, perDocumento(b.pdf)), []);
  assert.deepEqual(c.map(x => [x.nota, x.prima, x.dopo]), [[null, "Rivista di prova", "Rivista diversa"]]);
  a.chiudi(); b.chiudi();
});
