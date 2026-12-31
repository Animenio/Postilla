// La segnalazione di un problema non deve portare con sé dati dell'utente.
import test from "node:test";
import assert from "node:assert/strict";
import { pulisci, dividi } from "../ui/segnalazione.js";

test("dagli errori spariscono percorsi, nomi dei documenti e citazioni", () => {
  assert.equal(pulisci("Non riesco a scrivere C:\\Users\\mario rossi\\Tesi finale.pdf.note.json: Accesso negato. (os error 5)"), "Non riesco a scrivere […]: Accesso negato. (os error 5)");
  assert.equal(pulisci("Impossibile aprire \\\\server\\studio\\a b.docx"), "Impossibile aprire […]");
  assert.equal(pulisci("Non riesco ad aprire /Users/mario rossi/Documents/Tesi finale.pdf: Permission denied"), "Non riesco ad aprire […]: Permission denied");
  assert.equal(pulisci("(tauri://localhost/app.js:120) e/o altro"), "(tauri://localhost/app.js:120) e/o altro");
  assert.equal(pulisci("Il file Tesi di Mario.pdf non c'è", ["Tesi di Mario.pdf", null, ""]), "Il file […] non c'è");
  assert.equal(pulisci("Il file relazione.docx non c'è"), "Il file […] non c'è");
  assert.equal(pulisci("Non trovo «una frase riservata»"), "Non trovo «…»");
  assert.equal(pulisci("TypeError: x is null (app.js:120)"), "TypeError: x is null (app.js:120)");
  assert.equal(pulisci("a".repeat(900)).length, 300);
});
test("la prima riga è il titolo", () => {
  assert.deepEqual(dividi("# Titolo: Traduci si ferma\n\nPasso 1\nPasso 2"), ["Traduci si ferma", "Passo 1\nPasso 2"]);
  assert.deepEqual(dividi("**Traduci si ferma**\nPasso"), ["Traduci si ferma", "Passo"]);
  assert.deepEqual(dividi("Non si apre"), ["Non si apre", "Non si apre"]);
  const lungo = "parola ".repeat(40).trim(), [t, c] = dividi(lungo);
  assert.ok(t.length <= 100 && t.endsWith("…")); assert.equal(c, lungo);
});
