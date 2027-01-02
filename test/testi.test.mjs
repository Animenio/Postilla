// Ogni frase deve esistere in tutte le lingue.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { spawn } from "node:child_process";
import diz from "../ui/testi-en.js";
import { LINGUE, comeMac, formato, riconosci, scegli, separatore, svizzero } from "../ui/lingue.js";
import { MESSAGGI } from "../ui/messaggi.js";
const leggi = f => readFileSync(new URL("../ui/" + f, import.meta.url), "utf8");

/** Le chiavi dei modelli T`…`, con {} al posto delle parti variabili, anche quando ne contengono altri. */
function modelli(s) {
  const out = [];
  for (const m of s.matchAll(/\b[TX]`/g)) {
    let k = "", i = m.index + 2;
    for (; s[i] !== "`"; i++) {
      if (s[i] === "$" && s[i + 1] === "{") { let n = 0; do { if (s[i] === "{") n++; else if (s[i] === "}") n--; i++; } while (n || s[i - 1] !== "}"); i--; k += "{}"; }
      else k += s[i];
    }
    out.push(k);
  }
  return out;
}
const MODULI = ["ricerca", "progetti", "riconcilia", "tabella", "schema", "esportazione", "segnala", "finestra", "chiedi", "guida", "app", "traduci", "libreria", "modifica", "stampa", "aspetto", "impostazioni", "accesso", "controllo", "note", "pagine", "nuovo", "porta", "archivio", "collega", "mie"];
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
  const uguali = new Set(["Postilla", "AI", "Claude", "ChatGPT", "Codex", "Gemini", "DOI", "✕", "?", "−", "+", "↑", "↓", "Annulla", "© 2026 Animenio", ", Bergamot (MPL 2.0)"]), s = leggi("index.html").replace(/^[^]*?<body/, "<body").replace(/<script[^]*$/, "");
  const frasi = [...s.matchAll(/>([^<>]*\p{L}[^<>]*)</gu), ...s.matchAll(/\s(?:title|aria-label|placeholder)="([^"]+)"/g)].map(m => m[1].replace(/\s+/g, " ").trim().replace(/&amp;/g, "&"));
  const tasti = f => /^(?:(?:Ctrl|Alt) ?\+.*|[A-Z](?: \/ [A-Z])?)$/.test(f);
  assert.deepEqual([...new Set(frasi)].filter(f => diz[f] === undefined && !uguali.has(f) && !tasti(f)), []);
});

const ALTRE = Object.keys(LINGUE).filter(l => !["it", "en"].includes(l));
const parti = s => (s.match(/\{\d?\}/g) ?? []).length;
for (const l of ALTRE) test(`${l}: le stesse frasi dell'inglese, con le stesse parti variabili`, async () => {
  const d = (await import(`../ui/testi-${l}.js`)).default;
  assert.deepEqual(Object.keys(d).filter(k => !(k in diz)), []); assert.deepEqual(Object.keys(diz).filter(k => !d[k]?.trim()), []);
  assert.deepEqual(Object.keys(diz).filter(k => parti(k) !== parti(d[k]) || / $/.test(k) !== / $/.test(d[k])), []);
});
test("la lingua è quella del dispositivo, l'inglese per chi non è previsto, e la scelta vince", () => {
  for (const [c, l] of Object.entries({ "it-IT": "it", "it-CH": "it", "fr-CH": "fr", "de-CH": "de", "es-MX": "es", "pt-BR": "pt", pt: "pt", "pt-PT": "pt-PT", "pt-AO": "pt-PT", "zh-CN": "zh", "zh-Hans-HK": "zh", "zh-SG": "zh", ja: "ja", "ko-KR": "ko", "en-US": "en" })) assert.equal(scegli(null, [c]), l, c);
  for (const c of ["zh-TW", "zh-Hant-HK", "nl-NL", "sv", "", undefined]) { assert.equal(riconosci(c), undefined); assert.equal(scegli(null, [c]), "en"); }
  assert.equal(scegli(null, ["ca-ES", "es-ES", "en"]), "es"); assert.equal(scegli("ja", ["it"]), "ja"); assert.equal(scegli("xx", ["it"]), "it"); assert.equal(scegli("constructor", ["fr"]), "fr");
  assert.equal(formato("de", ["en", "de-CH"]), "de-CH"); assert.equal(formato("en", ["it"]), "en-GB"); assert.equal(formato("zh", ["it"]), "zh-CN");
  assert.ok(svizzero("de-CH") && svizzero("de-LI") && !svizzero("de-DE") && !svizzero("fr-CH"));
  assert.deepEqual(["it", "fr-FR", "pt-BR", "de", "en-US", "ja", "zh-CN", "ko", "es-MX"].map(separatore).join(""), ";;;;,,,,,");
});
test("i commenti esportati si riconoscono in ogni lingua", () => {
  const rs = readFileSync(new URL("../src/comments.rs", import.meta.url), "utf8"), tabella = /VOCI[^=]*= (\[[^;]+\]);/.exec(rs)[1].replace(/,(\s*\])/g, "$1"), righe = JSON.parse(tabella).map(String);
  for (const [l, { nota }] of Object.entries(LINGUE)) { assert.equal(nota.length, 4); assert.ok(righe.includes(String(nota)), l); }
});
test("i messaggi per l'AI: in ogni lingua hanno tutto ciò che serve", () => {
  const r = { documento: "a.pdf", indicazioni: "solo i principali", categorie: [{ nome: "Gap", definizione: "Ciò che manca", sotto: ["Teorico", "Empirico"] }, { nome: "Limitazione" }] };
  assert.deepEqual(Object.keys(MESSAGGI).sort(), Object.keys(LINGUE).sort());
  for (const [l, m] of Object.entries(MESSAGGI)) {
    const ha = (t, ...x) => { for (const y of x) assert.ok(t.includes(y), `${l}: ${y}`); assert.ok(!/\b(undefined|null)\b|\{\}/.test(t), l); };
    ha(m.collega("C:/P.exe", "D:/x"), "C:/P.exe", "stdio", "MCP", "ai\n", "POSTILLA_DATI=D:/x"); assert.ok(!m.collega("C:/P.exe", "").includes("POSTILLA_DATI"));
    ha(m.segnala({ problema: "non va", codice: "https://x", versione: "1.2.0" }), "non va", "https://x", "1.2.0", "«scrivi_segnalazione»", l === "de" ? "Pull Request" : "pull request");
    const breve = m.breve(r), intero = m.intero(r, "IL TESTO"); ha(breve, "a.pdf", "«leggi_richiesta»", "«proponi_evidenze»"); assert.ok(!breve.includes("Gap"));
    ha(intero, "a.pdf", "- Gap: Ciò che manca", "Teorico, Empirico", "\n- Limitazione\n", "solo i principali", "<<<\nIL TESTO\n>>>", ...["citazione", "categoria", "parafrasi", "motivo"].map(x => `"${x}"`));
    assert.ok(!m.intero({ ...r, indicazioni: "" }, "x").includes("solo i"));
    JSON.parse(/^\{"modello".*$/m.exec(intero)[0]);
  }
});
test("nessun modulo dà per scontate due sole lingue", () => {
  for (const f of ["app", "archivio", "chiedi", "guida", "segnala", "proposte", "impostazioni"]) assert.ok(!/\bEN\b/.test(leggi(f + ".js")), f);
});
test("sul Mac: i tasti e il nome del computer, in ogni lingua", async () => {
  const p = { "Ctrl+K": "⌘K", "Ctrl+Y": "⇧⌘Z", "Ctrl + Z / Ctrl + Y": "⌘ + Z / ⌘ + ⇧ + Z", "(Ctrl+H)": "(⇧⌘H)", "Ctrl + Tab": "Ctrl + Tab", "(Strg+Umschalt+C)": "(⇧⌘C)", "Ctrl+Mayús+S": "⇧⌘S", "Ctrl + Maj + C": "⌘ + ⇧ + C", "(Ctrl+Canc)": "(⇧⌘⌫)",
    Supr: "⌫", "Alt+2": "⌘2", "Alt + 1 / 2 / 3": "⌘ + 1 / 2 / 3", "Alt+G": "⌥G", "Alt +": "⌥ +", "Altro": "Altro", "sul tuo PC.": "sul tuo PC." };
  for (const [a, b] of Object.entries(p)) assert.equal(comeMac(a), b);
  assert.equal(comeMac("Cerca nel PC", true), "Cerca nel Mac"); assert.equal(comeMac("PC에서 찾기", true), "Mac에서 찾기");
  for (const l of Object.keys(LINGUE)) {
    const d = l === "it" ? Object.fromEntries(Object.keys(diz).map(k => [k, k])) : (await import(`../ui/testi-${l}.js`)).default;
    for (const [k, v] of Object.entries(d)) {
      const m = comeMac(v, true);
      assert.ok(!/\bPC\b|\b(?:Ctrl|Strg)\b(?! ?\+ ?Tab)|\b(?:Alt|Maiusc|Shift|Umschalt|Maj|Mayús) ?\+/.test(m), `${l}: ${m}`);
      if (/^(?:Canc|Supr|Suppr|Entf|Del)$/.test(v)) assert.equal(k, "Canc", l);
    }
    assert.ok(!/\bPC\b/.test(comeMac(MESSAGGI[l].collega("/P", ""), true)), l);
  }
});
test("il menu del Mac ha le stesse voci in ogni lingua", async () => {
  globalThis.window ??= { __TAURI__: {} };
  const { MENU } = await import("../ui/menu.js"), rs = leggi("../src/main.rs"), voci = JSON.parse("[" + /const VOCI: \[&str; \d+\] = \[([^\]]+)\]/.exec(rs)[1] + "]");
  assert.deepEqual(Object.keys(MENU).sort(), Object.keys(LINGUE).sort()); assert.deepEqual(MENU.en, voci);
  for (const [l, v] of Object.entries(MENU)) assert.ok(v.length === voci.length && v.every(x => x.trim()), l);
});
test("ogni modulo dell'interfaccia si legge", async () => { // un nome dichiarato due volte lascerebbe la finestra vuota
  const l = readdirSync(new URL("../ui/", import.meta.url)).filter(f => f.endsWith(".js")); assert.ok(l.length > 30);
  const esito = f => new Promise(ok => { const p = spawn(process.execPath, ["--check", "--input-type=module"], { stdio: ["pipe", "ignore", "pipe"] }); let e = ""; p.stderr.on("data", d => { e += d; }); p.on("close", c => ok(c ? `${f}: ${e.slice(0, 300)}` : "")); p.stdin.end(leggi(f)); });
  const male = []; while (l.length) male.push(...(await Promise.all(l.splice(0, 8).map(esito))).filter(Boolean));
  assert.deepEqual(male, []);
});
