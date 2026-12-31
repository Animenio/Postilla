// Le evidenze chieste alla propria AI: ciò che incolla l'utente si controlla come ciò che scrive l'AI collegata (src/proposte.rs).
import test from "node:test";
import assert from "node:assert/strict";
import { trova, leggiRisposta, messaggioBreve, messaggioIntero, provenienza, verifica } from "../ui/proposte.js";
import { dataset, originaria, schemaIniziale } from "../ui/evidenze.js";
import { colonneNote } from "../ui/codifiche.js";
import { apri, costruisci } from "./pdf.mjs";
import { posiziona, ritrova } from "../ui/righe.js";

const TESTO = "Nessuno studio ha misu-\nrato l'efficacia. Il campione è piccolo.\nI dati mancano. Altrove i dati mancano.";
const CATEGORIE = [{ id: "c1", nome: "Gap", codice: "GAP", definizione: "Ciò che manca", sotto: ["Teorico", "Empirico"] }, { id: "c2", nome: "Limitazione", codice: "LIM" }];
const r = p => ({ modello: "Prova 1", proposte: p });

test("entrano solo citazioni alla lettera, uniche e in una categoria richiesta", () => {
  const { buone, scartate } = verifica(r([
    { citazione: "Nessuno studio ha misurato l’efficacia", categoria: "gap", sottocategoria: "empirico", parafrasi: "Manca una misura", motivo: "Lo dichiara" },
    { citazione: "Il campione è piccolo.", categoria: "LIM", sottocategoria: "Inventata" },
    { citazione: "il campione è piccolo.", categoria: "Limitazione" },
    { citazione: "Il campione è minuscolo.", categoria: "Limitazione" }, { citazione: "Nessuno studio … piccolo", categoria: "Gap" },
    { citazione: "i dati mancano", categoria: "Gap" }, { citazione: "Il campione è piccolo", categoria: "Teoria" }, { citazione: "", categoria: "Gap" }, { categoria: "Gap", citazione: 3 }, null,
  ]), CATEGORIE, TESTO, {}, 5);
  assert.deepEqual(buone, [
    { citazione: "Nessuno studio ha misurato l’efficacia", categoria: "c1", quando: 5, sottocategoria: "Empirico", parafrasi: "Manca una misura", motivo: "Lo dichiara", modello: "Prova 1" },
    { citazione: "Il campione è piccolo.", categoria: "c2", quando: 5, modello: "Prova 1" }]);
  assert.deepEqual(scartate.map(s => s.perche), ["doppia", "assente", "assente", "ripetuta", "categoria", "citazione", "citazione", "citazione"]);
  assert.equal(verifica(r([buone[1]].map(b => ({ ...b, categoria: "LIM" }))), CATEGORIE, TESTO, { x: buone[1] }).scartate[0].perche, "doppia");
});

test("la risposta incollata si legge anche con parole intorno, e ciò che non è una risposta no", () => {
  const j = '{"modello":"M","proposte":[{"citazione":"a [b] {c}","categoria":"Gap"}]}', attesa = JSON.parse(j);
  for (const t of [j, "\uFEFF" + j, "Ecco:\n```json\n" + j + "\n```\nBuon lavoro", "Ecco " + j + " fatto"]) assert.deepEqual(leggiRisposta(t), attesa);
  assert.deepEqual(leggiRisposta('[{"citazione":"a"}]'), { modello: "", proposte: [{ citazione: "a" }] });
  assert.deepEqual(leggiRisposta('{"proposte":[]}'), { modello: "", proposte: [] });
  for (const t of ["", null, "nessun gap", '{"altro":1}', "{ rotto", '{"proposte":"x"}']) assert.equal(leggiRisposta(t), null);
});

test("i messaggi: quello breve non contiene il testo, quello intero sì con categorie e indicazioni", () => {
  const q = { documento: "a.pdf", categorie: CATEGORIE, indicazioni: "solo i principali" };
  for (const en of [false, true]) {
    const breve = messaggioBreve(q, en), intero = messaggioIntero(q, TESTO, en);
    assert.ok(breve.includes("leggi_richiesta") && breve.includes("proponi_evidenze") && !breve.includes("campione"));
    for (const x of [TESTO, "- Gap: Ciò che manca", "Teorico, Empirico", "- Limitazione", "solo i principali"]) assert.ok(intero.includes(x), x);
  }
  assert.ok(!/\b(undefined|null)\b/.test(messaggioIntero({ ...q, indicazioni: "" }, TESTO)));
});

test("la citazione si ritrova nel punto chiesto anche se più avanti ce n'è una uguale", async () => {
  const d = await apri(await costruisci([1, 2].map(p => s => { for (let i = 1; i <= 20; i++) s(i === 9 ? "No study has measured this effect in small firms 🙂." : `Page ${p} line ${i} of the running text about audit work`, 72, 90 + i * 14); })));
  const { testo, primaDi, righe } = await d.righe.tutto(), punti = [...testo], da = [...righe.slice(0, primaDi[2]).map(r => r.testo).join("\n")].length;
  for (const [p, a, z] of [[1, 0, da], [2, da, punti.length]]) {
    const c = trova("no study has measured this effect", testo, a, z), x = await posiziona(d.righe, c.da, c.a);
    assert.deepEqual([x.posizioni.length, x.posizioni[0].pagina, x.posizioni[0].riga_da], [1, p, 9]);
    assert.equal(punti.slice(x.da, x.a).join(""), "No study has measured this effect");
    assert.ok(x.posizioni[0].rett[0].every(Number.isFinite));
  }
  assert.equal(await ritrova(d.righe, { citazione: "No study has measured this effect" }), null, "senza sapere dove, è ambigua");
  assert.equal(trova("mai scritto", testo, 0, da), null);
  d.chiudi();
});

test("nel dataset si distingue ciò che ha trovato l'AI, e se è stato cambiato", () => {
  const p = { citazione: "x", categoria: "c1", parafrasi: "P", motivo: "Perché sì", modello: "M", quando: 0 }, o = provenienza(p), s = schemaIniziale();
  assert.deepEqual(o, { tipo: "ai", modello: "M", motivo: "Perché sì", quando: "1970-01-01T00:00:00.000Z", proposta: { categoria: "c1", sottocategoria: "", parafrasi: "P" } });
  const e = { idee: ["i"], posizioni: [], categoria: "c1", parafrasi: "P", origine: o };
  assert.deepEqual([originaria({}), originaria(e), originaria({ ...e, parafrasi: "Q" }), originaria({ ...e, categoria: "c2" }), originaria({ ...e, note: "mia" })], ["researcher", "ai", "ai_edited", "ai_edited", "ai"]);
  const d = dataset({ evidenze: { a: e } }, "a.pdf", s)[0];
  assert.deepEqual([d.origin, d.ai_model, d.ai_reason], ["ai", "M", "Perché sì"]);
  assert.equal(colonneNote(d).riga.origin, "ai", "resta anche in ciò che si importa");
});
