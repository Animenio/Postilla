// Lingua del programma. I testi sono scritti in italiano nel codice: il dizionario li traduce quando serve.
import { S } from "./stato.js";
const scelta = ["it", "en"].includes(S.lingua) ? S.lingua : /^it\b/i.test(navigator.language) ? "it" : "en";
export const EN = scelta === "en";
/** Per date e numeri: in inglese resta il formato del dispositivo, se è inglese. */
export const LOC = !EN ? "it" : /^en\b/i.test(navigator.language) ? navigator.language : "en-GB";
const diz = EN ? (await import("./testi-en.js")).default : {};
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
export const tr = s => { s = typeof s === "string" ? s : s?.message ?? String(s); return EN ? diz[s] ?? s.split("\n").map(riga).join("\n") : s; };
Object.assign(window.__TAURI__, { tr, annulla: EN ? "Cancel" : "Annulla" }); // per le domande della versione web

if (EN) {
  document.documentElement.lang = "en";
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (n.nodeType === 3) { const t = n.data.replace(/\s+/g, " ").trim(); const v = t === "Annulla" ? "Cancel" : diz[t]; if (v !== undefined) n.data = n.data.replace(/^(\s*)[^]*?(\s*)$/, (_, a, b) => a + v + b); } // nei riquadri «Annulla» chiude
    else for (const a of ["title", "aria-label", "placeholder"]) { const t = n.getAttribute(a); if (t && diz[t] !== undefined) n.setAttribute(a, diz[t]); }
  }
}
