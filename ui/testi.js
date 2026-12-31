// Lingua del programma. I testi sono scritti in italiano nel codice: il dizionario li traduce quando serve. Vedi lingue.js.
import { S } from "./stato.js";
import { LINGUE, comeMac, formato, scegli, svizzero } from "./lingue.js";
import { APPLE, MAC } from "./sistema.js";
const dispositivo = navigator.languages?.length ? navigator.languages : [navigator.language];
export const LINGUA = scegli(S.lingua, dispositivo);
/** Per date e numeri. */
export const LOC = formato(LINGUA, dispositivo);
const diz = LINGUA === "it" ? {} : { ...(await import(`./testi-${LINGUA}.js`)).default };
/** Regole che valgono per ogni testo, anche fuori dal dizionario: il ß in Svizzera, il nome dei tasti in tedesco e sul Mac. */
const lingua = LINGUA !== "de" ? s => s : svizzero(LOC) ? s => s.replaceAll("ß", "ss").replace(/\bCtrl\b/g, "Strg") : s => s.replace(/\bCtrl\b/g, "Strg");
export const adatta = APPLE ? s => comeMac(lingua(s), MAC) : lingua;
for (const k in diz) diz[k] = adatta(diz[k]);
// In italiano il dizionario contiene solo ciò che il Mac scrive in un altro modo.
if (LINGUA === "it" && APPLE) for (const k in (await import("./testi-en.js")).default) if (adatta(k) !== k) diz[k] = adatta(k);
const TRADUCE = Object.keys(diz).length > 0;
const metti = (frase, v) => { let i = 0; return frase.replace(/\{(\d?)\}/g, (_, n) => v[n === "" ? i++ : +n]); };
/** T`Versione ${n}`: cerca «Versione {}» nel dizionario. */
export function T(parti, ...v) {
  const k = parti.join("{}");
  return metti(diz[k] ?? k, v);
}
// Frasi già composte, per esempio gli errori che arrivano da Rust: si riconoscono dalla forma.
const forme = Object.entries(diz).filter(([k]) => /\{\}/.test(k)).sort((a, b) => b[0].length - a[0].length)
  .map(([k, t]) => [RegExp("^" + k.split("{}").map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([^]*?)") + "$"), t]);
function riga(s) {
  if (!s.trim()) return s;
  if (diz[s] !== undefined) return diz[s];
  for (const [re, t] of forme) { const m = re.exec(s); if (m) return metti(t, m.slice(1).map(x => diz[x] ?? x)); }
  return s;
}
export const tr = s => { s = typeof s === "string" ? s : s?.message ?? String(s); return !TRADUCE ? s : diz[s] ?? s.split("\n").map(riga).join("\n"); };
Object.assign(window.__TAURI__, { tr, annulla: LINGUE[LINGUA].chiudi }); // per le domande della versione web

// La lingua della pagina decide anche i caratteri: gli stessi ideogrammi si disegnano diversi in cinese e in giapponese.
document.documentElement.lang = LINGUE[LINGUA].codice ?? LINGUA;
if (TRADUCE) {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (n.nodeType === 3) { const t = n.data.replace(/\s+/g, " ").trim(); const v = t === "Annulla" ? LINGUE[LINGUA].chiudi : diz[t] ?? (adatta(t) !== t ? adatta(t) : undefined); if (v !== undefined) n.data = n.data.replace(/^(\s*)[^]*?(\s*)$/, (_, a, b) => a + v + b); } // nei riquadri «Annulla» chiude
    else for (const a of ["title", "aria-label", "placeholder"]) { const t = n.getAttribute(a), v = t && (diz[t] ?? adatta(t)); if (v && v !== t) n.setAttribute(a, v); }
  }
}
