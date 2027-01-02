// Che cosa succede premendo «Copia per l'AI», cioè il pulsante in alto quando non ci sono correzioni pronte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cheFare } from "../ui/consiglio.js";
const nota = { risposta: "" }, risposta = { risposta: "ecco" };

test("un'AI mai collegata: si consiglia di collegarla, anche senza note aperte", () => {
  for (const aperte of [[], [nota], [risposta]]) assert.equal(cheFare({ aperte }), "consiglio");
});
test("chi ha scelto di copiare non rivede il consiglio", () => {
  for (const aperte of [[nota], [risposta], [nota, risposta]]) assert.equal(cheFare({ copia: true, aperte }), "copia");
  assert.equal(cheFare({ copia: true, aperte: [] }), "scrivi");
});
test("un'AI già collegata: si dice che cosa chiederle, mai di collegarla", () => {
  for (const copia of [false, true]) {
    assert.equal(cheFare({ collegata: true, copia, aperte: [nota, risposta] }), "chiedi");
    assert.equal(cheFare({ collegata: true, copia, aperte: [{}] }), "chiedi");
    assert.equal(cheFare({ collegata: true, copia, aperte: [risposta] }), "leggi");
    assert.equal(cheFare({ collegata: true, copia, aperte: [] }), "scrivi");
  }
});
test("la versione web copia e basta", () => {
  for (const collegata of [false, true]) for (const aperte of [[], [nota]]) assert.equal(cheFare({ web: true, collegata, aperte }), "copia");
});
test("Ctrl+Maiusc+C non passa dal consiglio", () => {
  const app = readFileSync(new URL("../ui/app.js", import.meta.url), "utf8");
  assert.match(app, /if \(e\.shiftKey && k === "c"\) \{ e\.preventDefault\(\); copyForAI\(\); \}/);
  assert.equal(app.match(/chiediAI\(\)/g).length, 2); // la definizione e il pulsante in alto
});
