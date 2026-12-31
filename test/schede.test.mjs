// Le schede per gli store: una per lingua, complete e dentro i limiti di Microsoft e di Apple.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { LINGUE } from "../ui/lingue.js";
const base = new URL("../negozio/", import.meta.url), parti = ["Name", "Subtitle", "Short description", "Description", "What's new", "Features", "Search terms", "Keywords"];
const scheda = l => Object.fromEntries(("\n" + readFileSync(new URL(`schede/${l}.md`, base), "utf8").replaceAll("\r", "")).split("\n# ").slice(1).map(s => { const i = s.indexOf("\n"); return [s.slice(0, i), s.slice(i + 1).trim()]; }));
const inglese = scheda("en");
for (const l of Object.keys(LINGUE)) test(`scheda ${l}`, () => {
  const s = scheda(l), lista = k => s[k].split("\n").map(x => x.replace(/^- /, "")), max = (k, n) => assert.ok(s[k].length && s[k].length <= n, `${k}: ${s[k].length}`);
  assert.deepEqual(Object.keys(s), parti);
  max("Name", 30); max("Subtitle", 30); max("Short description", 500); max("Description", 4000); max("What's new", 1500); max("Keywords", 100);
  assert.ok(s.Name.includes("Postilla")); assert.equal(/[^\x00-\x7f]/.test(s.Name), ["zh", "ja", "ko"].includes(l));
  assert.equal(lista("Features").length, 13); assert.ok(lista("Features").every(f => f.length <= 200));
  assert.equal(new Set(lista("Search terms")).size, 7); assert.ok(lista("Search terms").every(f => f.length <= 30)); assert.ok(new Set(s["Search terms"].toLowerCase().split(/\s+/)).size <= 21);
  for (const r of [/^• /gm, /^\d\. /gm]) assert.equal(s.Description.match(r).length, inglese.Description.match(r).length); // niente si è perso traducendo
});
test("il pacchetto dichiara tutte le lingue, l'inglese per primo", () => {
  const m = readFileSync(new URL("AppxManifest.xml", base), "utf8"), l = [...m.matchAll(/<Resource Language="([^"]+)"/g)].map(x => x[1]);
  assert.equal(l[0], "en-US"); assert.equal(l.length, Object.keys(LINGUE).length);
  for (const x of l) assert.ok(existsSync(new URL(`testi/${x}/resources.resw`, base)), x);
});
