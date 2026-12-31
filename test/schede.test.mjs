// Le schede per gli store: una per lingua, complete e dentro i limiti di Microsoft e di Apple.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { LINGUE } from "../ui/lingue.js";
const base = new URL("../negozio/", import.meta.url), parti = ["Name", "Subtitle", "Short description", "Description", "What's new", "Features", "Search terms", "Captions", "Keywords"], FOTO = ["1-note", "2-modifica", "3-ricerca", "4-dataset", "5-scuro", "6-chiedi", "7-indipendente", "8-codifiche", "9-confronto", "10-accordo"];
const scheda = l => Object.fromEntries(("\n" + readFileSync(new URL(`schede/${l}.md`, base), "utf8").replaceAll("\r", "")).split("\n# ").slice(1).map(s => { const i = s.indexOf("\n"); return [s.slice(0, i), s.slice(i + 1).trim()]; }));
const inglese = scheda("en"), testi = Object.fromEntries(await Promise.all(Object.keys(LINGUE).filter(l => l !== "it").map(async l => [l, (await import(`../ui/testi-${l}.js`)).default])));
for (const l of Object.keys(LINGUE)) test(`scheda ${l}`, () => {
  const s = scheda(l), lista = k => s[k].split("\n").map(x => x.replace(/^- /, "")), max = (k, n) => assert.ok(s[k].length && s[k].length <= n, `${k}: ${s[k].length}`);
  assert.deepEqual(Object.keys(s).filter(k => k !== "Trailer"), parti); assert.equal("Trailer" in s, ["en", "it"].includes(l)); if (s.Trailer) max("Trailer", 255);
  max("Name", 30); max("Subtitle", 30); max("Short description", 270); max("Description", 4000); max("What's new", 1500); max("Keywords", 100);
  assert.ok(s.Name.includes("Postilla")); assert.equal(/[^\x00-\x7f]/.test(s.Name), ["zh", "ja", "ko"].includes(l));
  assert.equal(lista("Features").length, 13); assert.ok(lista("Features").every(f => f.length <= 200));
  assert.equal(new Set(lista("Search terms")).size, 7); assert.ok(lista("Search terms").every(f => f.length <= 30)); assert.ok(new Set(s["Search terms"].toLowerCase().split(/\s+/)).size <= 21);
  assert.equal(new Set(lista("Captions")).size, 10); assert.ok(lista("Captions").every(f => f.length <= 200)); for (const f of FOTO) assert.ok(existsSync(new URL(`schermate/${l}/${f}.png`, base)), f);
  if (l !== "it") assert.equal(lista("Captions")[6], { ...testi.pt, ...testi[l] }["Chiedi alla tua AI"]); // la didascalia dice ciò che dice il pulsante
  for (const r of [/^• /gm, /^\d\. /gm]) assert.equal(s.Description.match(r).length, inglese.Description.match(r).length); // niente si è perso traducendo
});
test("il pacchetto dichiara tutte le lingue, l'inglese per primo", () => {
  const m = readFileSync(new URL("AppxManifest.xml", base), "utf8"), l = [...m.matchAll(/<Resource Language="([^"]+)"/g)].map(x => x[1]);
  assert.equal(l[0], "en-US"); assert.equal(l.length, Object.keys(LINGUE).length);
  for (const x of l) assert.ok(existsSync(new URL(`testi/${x}/resources.resw`, base)), x);
});
