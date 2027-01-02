// Quali modifiche fatte a mano sono ancora nel testo. Senza interfaccia: si prova da solo in test/catena.test.mjs.
import { norm } from "./testo.js";

/**
 * `storia`: le operazioni da annullare, dalla più vecchia. Più modifiche allo stesso paragrafo contano come una sola, dal testo di partenza
 * a quello di adesso; se il paragrafo è tornato com'era non resta nulla. `sola`: viene da un'operazione sola, che è quella `op`.
 */
export function catena(storia) {
  const out = [];
  for (const op of storia) {
    if (op.k !== "testo" || !op.mia) continue;
    const i = out.findLastIndex(m => m.dopo === op.mia.prima), [su] = i < 0 ? [] : out.splice(i, 1);
    const m = { ...op.mia, prima: su?.prima ?? op.mia.prima, sola: !su, op };
    if (m.prima !== m.dopo) out.push(m);
  }
  return out;
}
/** Il testo `t` (vedi cambi.js) ha ancora la modifica? Può essere tornato a una versione di prima, o averlo cambiato qualcun altro. */
export function presente(t, { prima, dopo }) {
  const c = s => norm(s).out, a = c(prima), b = c(dopo), tutto = t.norma.out;
  return b ? tutto.includes(b) && !(a.includes(b) && tutto.includes(a)) : !tutto.includes(a);
}
