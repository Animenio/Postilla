import test from "node:test";
import assert from "node:assert/strict";
import { apri, costruisci, segni, testoDi, W } from "./pdf.mjs";
import { colloca, ritrova, testoNumerato } from "../ui/righe.js";

const PAROLE = "the audit team found that false alerts change how junior staff plan their work and evaluate evidence over time".split(" ");
/** Una riga di testo riconoscibile che riempie la larghezza data. */
const riga = (n, largo, misura) => { let t = `L${n}`; for (let i = n; misura(t + " " + PAROLE[i % PAROLE.length]) < largo; i++) t += " " + PAROLE[i % PAROLE.length]; return t; };
const prime = p => p.righe.map(r => r.testo.split(" ")[0]);

test("una colonna: una riga per riga, intestazione e numero di pagina esclusi, nota a piè di pagina compresa", async () => {
  const pagina = n => (s, p, m) => {
    s("Journal of Audit Research", 200, 40, 8); s(String(n), 295, 810, 8);
    for (let i = 1; i <= 30; i++) s(riga(i, 450, m), 72, 90 + i * 14);
    s("1 Footnote text that belongs to the document", 72, 560, 8);
  };
  const d = await apri(await costruisci([1, 2, 3].map(pagina)));
  const { righe: r } = await d.righe.pagina(2);
  assert.equal(r.length, 31);
  assert.equal(r[0].testo.split(" ")[0], "L1");
  assert.match(r[30].testo, /^1 Footnote/);
  assert.deepEqual((await d.righe.tutto()).primaDi, [0, 0, 31, 62, 93]);
  d.chiudi();
});

test("due colonne: titolo e sommario a tutta larghezza, poi la colonna sinistra e la destra", async () => {
  const d = await apri(await costruisci([(s, p, m) => {
    s("T1 False alerts and professional judgement in audit planning", 90, 80, 15);
    for (let i = 1; i <= 6; i++) s("A" + riga(i, 440, m), 72, 110 + i * 12);
    // Nel file le due colonne sono intrecciate riga per riga e le basi sono sfalsate di 3 punti.
    for (let i = 1; i <= 40; i++) { s("S" + riga(i, 215, m), 60, 210 + i * 12); s("D" + riga(i, 215, m), 310, 213 + i * 12); }
  }]));
  const l = prime(await d.righe.pagina(1));
  assert.deepEqual(l, ["T1", ...Array.from({ length: 6 }, (_, i) => `AL${i + 1}`), ...Array.from({ length: 40 }, (_, i) => `SL${i + 1}`), ...Array.from({ length: 40 }, (_, i) => `DL${i + 1}`)]);
  d.chiudi();
});

test("tre colonne, e una figura larga che divide la pagina in due fasce", async () => {
  const tre = await apri(await costruisci([(s, p, m) => { for (let i = 1; i <= 30; i++) for (const [k, x] of [["A", 40], ["B", 215], ["C", 390]]) s(k + riga(i, 155, m), x, 60 + i * 12); }]));
  assert.deepEqual(prime(await tre.righe.pagina(1)), ["A", "B", "C"].flatMap(k => Array.from({ length: 30 }, (_, i) => `${k}L${i + 1}`)));
  tre.chiudi();
  const d = await apri(await costruisci([(s, p, m) => {
    for (let i = 1; i <= 15; i++) { s("S" + riga(i, 215, m), 60, 60 + i * 12); s("D" + riga(i, 215, m), 310, 60 + i * 12); }
    s("F1 Figure caption that crosses both columns of the page from side to side", 100, 400);
    for (let i = 16; i <= 30; i++) { s("S" + riga(i, 215, m), 60, 260 + i * 12); s("D" + riga(i, 215, m), 310, 260 + i * 12); }
  }]));
  const n = (k, a, b) => Array.from({ length: b - a + 1 }, (_, i) => `${k}L${i + a}`);
  assert.deepEqual(prime(await d.righe.pagina(1)), [...n("S", 1, 15), ...n("D", 1, 15), "F1", ...n("S", 16, 30), ...n("D", 16, 30)]);
  d.chiudi();
});

test("tabella numerica: ogni riga della tabella è una riga, non colonne separate", async () => {
  const d = await apri(await costruisci([(s, p, m) => {
    for (let i = 1; i <= 10; i++) s(riga(i, 450, m), 72, 60 + i * 13);
    for (let i = 1; i <= 12; i++) { s(`V${i}`, 72, 220 + i * 13); for (let k = 0; k < 5; k++) s((i * k * 1.37).toFixed(3), 200 + k * 75, 220 + i * 13); }
    for (let i = 11; i <= 20; i++) s(riga(i, 450, m), 72, 270 + i * 13);
  }]));
  const { righe: r } = await d.righe.pagina(1);
  assert.equal(r.length, 32);
  assert.equal(r[10].testo, "V1 0.000 1.370 2.740 4.110 5.480");
  d.chiudi();
});

test("apici, capolettera e tabella girata", async () => {
  const d = await apri(await costruisci([(s, p, m) => {
    s("L1 The effect", 72, 100); s("2", 72 + m("L1 The effect"), 96, 6); s("is large", 72 + m("L1 The effect") + 6, 100); s("L2 second line", 72, 112);
    s("P", 72, 150, 30); s("rior studies one", 95, 126); s("prior two", 95, 138); s("prior three", 95, 150); s("prior four", 72, 162);
    s("R1 rotated", 400, 700, 10, 90); s("R2 rotated", 412, 700, 10, 90);
  }]));
  assert.deepEqual((await d.righe.pagina(1)).righe.map(r => r.testo), ["L1 The effect2 is large", "L2 second line", "rior studies one", "prior two", "P prior three", "prior four", "R1 rotated", "R2 rotated"]);
  d.chiudi();
});

test("la numerazione è riproducibile: due letture dello stesso file danno la stessa impronta", async () => {
  const b = await costruisci([(s, p, m) => { for (let i = 1; i <= 40; i++) s(riga(i, 450, m), 72, 60 + i * 13); }]);
  const [a, c] = await Promise.all([apri(b), apri(b)]), [x, y] = await Promise.all([a.righe.tutto(), c.righe.tutto()]);
  assert.equal(x.sha256, y.sha256); assert.match(x.sha256, /^[0-9a-f]{64}$/);
  a.chiudi(); c.chiudi();
});

const caso = () => costruisci([(s, p, m) => {
  for (let i = 1; i <= 17; i++) s(riga(i, 440, m), 72, 60 + i * 14);
  ["Prior studies have rarely examined how", "junior auditors respond to false AI", "alerts during audit plan-", "ning."].forEach((t, i) => s(t, 72, 60 + (18 + i) * 14));
  for (let i = 22; i <= 45; i++) s(riga(i, 440, m), 72, 60 + i * 14);
}, (s, p, m) => { for (let i = 1; i <= 20; i++) s("Z" + riga(i, 440, m), 72, 60 + i * 14); }]);

test("il caso di riferimento: righe 18–21, posizione nel testo canonico e ritrovamento", async () => {
  const d = await apri(await caso()), s = [await segni(d.pdf, 1, "Prior studies", "ning.")];
  const r = await colloca(d.righe, s, testoDi(s));
  assert.deepEqual([r.esito, r.posizioni], ["esatta", [{ pagina: 1, riga_da: 18, riga_a: 21, doc_da: 18, doc_a: 21, di: 45 }]]);
  const { testo } = await d.righe.tutto(), pezzo = [...testo].slice(r.da, r.a).join("");
  assert.equal(pezzo, "Prior studies have rarely examined how\njunior auditors respond to false AI\nalerts during audit plan-\nning.");
  const q = await ritrova(d.righe, { citazione: "Prior studies have rarely examined how junior auditors respond to false AI alerts during audit planning." });
  assert.deepEqual([q.da, q.a, q.posizioni[0].riga_da, q.posizioni[0].riga_a, q.posizioni[0].rett.length], [r.da, r.a, 18, 21, 4]);
  assert.equal(await ritrova(d.righe, { citazione: "a sentence that is not in the paper at all" }), null);
  d.chiudi();
});

test("selezione su due pagine: righe distinte per pagina e numerazione continua", async () => {
  const d = await apri(await caso()), s = [await segni(d.pdf, 1, "L44", "L45"), await segni(d.pdf, 2, "ZL1", "ZL2")];
  s[0].pezzi.at(-1).b = s[0].pezzi.at(-1).str.length; s[1].pezzi.at(-1).b = s[1].pezzi.at(-1).str.length;
  const r = await colloca(d.righe, s, testoDi(s));
  assert.equal(r.esito, "esatta");
  assert.deepEqual(r.posizioni.map(p => [p.pagina, p.riga_da, p.riga_a, p.doc_da, p.doc_a]), [[1, 44, 45, 44, 45], [2, 1, 2, 46, 47]]);
  d.chiudi();
});

test("quando le righe non sono affidabili lo dice", async () => {
  const d = await apri(await caso()), una = await segni(d.pdf, 1, "L3"), altra = await segni(d.pdf, 1, "L9");
  const salto = { pagina: 1, pezzi: [...una.pezzi, ...altra.pezzi] };
  assert.deepEqual([(await colloca(d.righe, [salto], "L3 L9")).esito, (await colloca(d.righe, [salto], "L3 L9")).motivo], ["verificare", "non_contigue"]);
  assert.equal((await colloca(d.righe, [una], "tutt'altro")).motivo, "testo_diverso");
  assert.equal((await colloca(d.righe, [{ pagina: 1, pezzi: [{ i: 9999, a: 0, b: 1, str: "x" }] }], "x")).esito, "assente");
  assert.equal((await colloca(d.righe, [], "")).esito, "assente");
  d.chiudi();
});

test("un frammento che si ripete senza contesto non viene riagganciato a caso", async () => {
  const d = await apri(await costruisci([s => { for (let i = 1; i <= 5; i++) s("The same sentence appears on every line here", 72, 60 + i * 14); }]));
  assert.equal(await ritrova(d.righe, { citazione: "The same sentence appears on every line here" }), null);
  d.chiudi();
});

test("scansione: nessuna riga e nessun errore; testo numerato leggibile", async () => {
  const v = await apri(await costruisci([(s, p) => p.drawRectangle({ x: 50, y: 50, width: W - 100, height: 300 })]));
  assert.equal((await v.righe.tutto()).righe.length, 0);
  v.chiudi();
  const d = await apri(await caso()), t = (await testoNumerato(d.righe, ["documento: x.pdf"])).split("\r\n");
  assert.ok(t.includes("1\t18\t18\tPrior studies have rarely examined how"));
  assert.equal(t.filter(r => /^2\t1\t46\tZL1 /.test(r)).length, 1);
  d.chiudi();
});
