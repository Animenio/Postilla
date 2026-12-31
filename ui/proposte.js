// Le evidenze chieste alla propria AI: lettura e controllo della risposta. I messaggi sono in messaggi.js. Niente interfaccia, così si prova da solo.
// Le regole di controllo sono le stesse di src/proposte.rs, che le applica alle risposte dell'AI collegata.
import { norm, oneLine } from "./testo.js";

const CITAZIONE_MAX = 3000, TESTO_MAX = 2000, PROPOSTE_MAX = 300;
const chiave = s => norm(String(s ?? "")).out;

/** La risposta incollata: il JSON può avere intorno altre parole o un blocco di codice. Restituisce { modello, proposte } o null. */
export function leggiRisposta(incollato) {
  const t = String(incollato ?? "").replace(/^\uFEFF/, "").trim();
  const giusta = v => Array.isArray(v) ? { modello: "", proposte: v } : Array.isArray(v?.proposte) ? { modello: String(v.modello ?? ""), proposte: v.proposte } : null;
  const prova = s => { try { return giusta(JSON.parse(s)); } catch { return null; } };
  const blocchi = [...t.matchAll(/```[\w-]*\s*\n?([\s\S]*?)```/g)].map(m => m[1].trim());
  for (const s of [t, ...blocchi]) { const v = prova(s); if (v) return v; }
  for (const [a, b] of ["{}", "[]"]) { const da = t.indexOf(a), fin = t.lastIndexOf(b); if (da >= 0 && fin > da) { const v = prova(t.slice(da, fin + 1)); if (v) return v; } }
  return null;
}

/** Quante volte, fino a due. */
function quante(testo, ago) { const i = testo.indexOf(ago); return i < 0 ? 0 : testo.indexOf(ago, i + 1) < 0 ? 1 : 2; }

/** Controlla le proposte incollate. `gia`: quelle in attesa. Restituisce { buone, scartate: [{ citazione, perche }] }. */
export function verifica(risposta, categorie, testo, gia = {}, quando = Date.now()) {
  const t = chiave(testo), viste = new Set(Object.values(gia).map(p => p.categoria + "|" + chiave(p.citazione))), buone = [], scartate = [];
  const modello = risposta.modello.trim().slice(0, 80);
  for (const p of risposta.proposte) {
    const s = k => typeof p?.[k] === "string" ? p[k].trim() : "", citazione = s("citazione"), q = chiave(citazione), via = perche => scartate.push({ citazione: citazione.slice(0, 120), perche });
    if (!q || citazione.length > CITAZIONE_MAX) { via("citazione"); continue; }
    const n = chiave(s("categoria")), c = n && categorie.find(c => chiave(c.nome) === n || chiave(c.codice) === n);
    if (!c) { via("categoria"); continue; }
    const volte = quante(t, q);
    if (volte !== 1) { via(volte ? "ripetuta" : "assente"); continue; }
    const k = c.id + "|" + q;
    if (viste.has(k)) { via("doppia"); continue; }
    if (viste.size >= PROPOSTE_MAX) { via("troppe"); continue; }
    viste.add(k);
    const sotto = s("sottocategoria"), x = sotto && c.sotto?.find(x => chiave(x) === chiave(sotto)), voce = { citazione, categoria: c.id, quando };
    if (x) voce.sottocategoria = x;
    for (const [k, v] of [["parafrasi", s("parafrasi")], ["motivo", s("motivo")], ["modello", modello]]) if (v) voce[k] = v.slice(0, TESTO_MAX);
    buone.push(voce);
  }
  return { buone, scartate };
}

/**
 * Dove sta la citazione dentro la parte offerta all'AI: indici nella stringa `testo`, o null. `da` e `a` sono caratteri Unicode, come nelle evidenze.
 * `memo`: un oggetto da riusare per le altre citazioni della stessa parte.
 */
export function trova(citazione, testo, da, a, memo = {}) {
  if (!memo.norma) { const punti = [...testo]; memo.inizio = punti.slice(0, da).join("").length; memo.norma = norm(punti.slice(da, a).join("")); }
  const { out, map } = memo.norma, q = chiave(citazione), i = q ? out.indexOf(q) : -1;
  return i < 0 ? null : { da: memo.inizio + map[i], a: memo.inizio + map[i + q.length - 1] + 1 };
}

/** Ciò che resta scritto nell'evidenza: chi l'ha proposta e che cosa diceva, così si vede anche se poi è stata cambiata. */
export const provenienza = p => ({ tipo: "ai", modello: p.modello ?? "", ...p.motivo && { motivo: p.motivo }, quando: new Date(p.quando).toISOString(),
  proposta: { categoria: p.categoria, sottocategoria: p.sottocategoria ?? "", parafrasi: p.parafrasi ?? "" } });
