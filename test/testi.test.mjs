// Ogni frase della Modalità Ricerca deve esistere anche in inglese.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import diz from "../ui/testi-en.js";
const leggi = f => readFileSync(new URL("../ui/" + f, import.meta.url), "utf8");

/** Le chiavi dei modelli T`…`, con {} al posto delle parti variabili, anche quando ne contengono altri. */
function modelli(s) {
  const out = [];
  for (const m of s.matchAll(/\bT`/g)) {
    let k = "", i = m.index + 2;
    for (; s[i] !== "`"; i++) {
      if (s[i] === "$" && s[i + 1] === "{") { let n = 0; do { if (s[i] === "{") n++; else if (s[i] === "}") n--; i++; } while (n || s[i - 1] !== "}"); i--; k += "{}"; }
      else k += s[i];
    }
    out.push(k);
  }
  return out;
}
const MODULI = ["ricerca", "progetti", "riconcilia", "tabella", "schema", "esportazione", "segnala", "finestra", "chiedi"];
test("i moduli della Modalità Ricerca: tutte le frasi hanno la traduzione", () => {
  const frasi = [...MODULI.flatMap(f => { const s = leggi(f + ".js"); return [...modelli(s), ...[...s.matchAll(/toast\((?:\w+ \? )?"([^"]+)"(?: : "([^"]+)")?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean)]; }), ...[...leggi("evidenze.js").matchAll(/\[(?:i|"\w+"), "([^"]{3,})"\]/g)].map(m => m[1])];
  assert.ok(frasi.length > 250);
  assert.deepEqual([...new Set(frasi)].filter(f => diz[f] === undefined), []);
});
test("gli errori che nascono fuori dall'interfaccia hanno la traduzione", () => {
  const l = ["codifiche.js", "riconcilia.js", "archivio.js"].flatMap(f => [...leggi(f).matchAll(/(?:throw (?:Error\()?|return |\? )"([A-Z][^"]{20,})"/g)].map(m => m[1])); assert.ok(l.length > 6);
  assert.deepEqual(l.filter(f => diz[f] === undefined), []);
});
test("index.html: testi, titoli ed etichette hanno la traduzione", () => {
  const uguali = new Set(["Postilla", "Home", "Account", "AI", "Privacy", "English", "Italiano", "Claude", "ChatGPT", "Codex", "Gemini", "DOI", "✕", "?", "−", "+", "↑", "↓", "Annulla", "zoom", "© 2026 Animenio", ", Bergamot (MPL 2.0)"]), s = leggi("index.html").replace(/^[^]*?<body/, "<body").replace(/<script[^]*$/, "");
  const frasi = [...s.matchAll(/>([^<>]*\p{L}[^<>]*)</gu), ...s.matchAll(/\s(?:title|aria-label|placeholder)="([^"]+)"/g)].map(m => m[1].replace(/\s+/g, " ").trim().replace(/&amp;/g, "&"));
  const tasti = f => /^(?:(?:Ctrl|Alt) ?\+.*|[A-Z](?: \/ [A-Z])?)$/.test(f);
  assert.deepEqual([...new Set(frasi)].filter(f => diz[f] === undefined && !uguali.has(f) && !tasti(f)), []);
});
