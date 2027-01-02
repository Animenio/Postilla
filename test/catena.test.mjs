// Le modifiche fatte a mano che si possono togliere una per una, e i punti del testo in cui stanno.
import test from "node:test";
import assert from "node:assert/strict";
import { catena, presente } from "../ui/catena.js";
import { dove, testo } from "../ui/cambi.js";

const op = (prima, dopo) => ({ k: "testo", da: "1", a: "2", mia: { p: 1, prima, dopo } });
const vedi = l => catena(l).map(m => [m.prima, m.dopo, m.sola]);
test("ogni modifica è una voce; note e correzioni dell'AI non c'entrano", () => {
  assert.deepEqual(vedi([op("a", "b"), { k: "add", n: {} }, { k: "testo", id: "n1" }, op("c", "d")]), [["a", "b", true], ["c", "d", true]]);
});
test("più modifiche allo stesso paragrafo: si torna al testo di partenza, e chi è tornato com'era non ha più voce", () => {
  assert.deepEqual(vedi([op("a", "b"), op("x", "y"), op("b", "c")]), [["x", "y", true], ["a", "c", false]]);
  assert.deepEqual(vedi([op("a", "b"), op("x", "y"), op("b", "a")]), [["x", "y", true]]);
});
test("una modifica che nel testo non c'è più non si propone", () => {
  const t = testo("Uno due tre.\nIl paragrafo nuovo è qui.");
  assert.ok(presente(t, { prima: "Il paragrafo vecchio è qui.", dopo: "Il paragrafo nuovo è qui." }));
  assert.ok(!presente(t, { prima: "Uno", dopo: "Quattro cinque." }));
  assert.ok(!presente(t, { prima: "Il paragrafo nuovo è qui.", dopo: "Il paragrafo nuovo" }), "tornato a una versione di prima");
  assert.ok(presente(t, { prima: "Frase tolta.", dopo: "" }) && !presente(t, { prima: "Uno due tre.", dopo: "" }));
});
test("il punto di una modifica: tra due uguali conta ciò che sta intorno", () => {
  const raw = "Alfa. Sì certo. Beta.\nGamma. Sì certo. Delta.", t = testo(raw, [{ p: 1, at: 0, str: raw.slice(0, 21), x: 0, y: 50, h: 10, w: 210 }, { p: 2, at: 22, str: raw.slice(22), x: 0, y: 20, h: 10, w: 230 }]);
  assert.equal(dove(t, "Sì certo.", "Gamma.", "Delta.")[0].pagina, 2); assert.equal(dove(t, "Sì certo.", "Alfa.", "Beta.")[0].pagina, 1);
  assert.equal(dove(t, "manca", "", ""), null); assert.equal(dove(t, "", "", ""), null);
});
