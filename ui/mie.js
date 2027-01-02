// Le modifiche al testo fatte a mano con Modifica: una scheda a margine per ognuna, con il pulsante che rimette il testo di prima.
// Non c'è un elenco a parte: sono quelle nella storia di Annulla, così Annulla e Ripeti le tolgono e le rimettono da soli.
import { confrontati, testoDi } from "./controllo.js";
import { dove } from "./cambi.js";
import { catena, presente } from "./catena.js";
import { T } from "./testi.js";

let q;                  // ciò che serve dal resto dell'app: vedi avvia()
let lista = [], per = "", giro = 0;

/** La storia o il documento sono cambiati: si cercano di nuovo i punti. Una modifica che nel testo non c'è più non ha scheda. */
export async function aggiorna() {
  const g = ++giro, d = q.doc(), l = d ? catena(q.storia()) : [];
  if (!l.length && !lista.length) return;
  let nuova = [];
  try {
    const t = l.length && await testoDi(q.pdf(), q.margini());
    nuova = l.filter(m => presente(t, m)).map(m => ({ ...m, testo: m.dopo, aree: dove(t, m.dopo, m.su, m.giu) ?? [] }));
  } catch { return; } // documento chiuso a metà lettura
  if (g !== giro) return;
  lista = nuova.map((m, i) => ({ ...m, id: "m" + i, pagina: m.aree[0]?.pagina ?? m.p, impronta: d.impronta }));
  per = d?.impronta; q.ridisegna();
}
export const altri = () => per && per === q.doc()?.impronta && q.mostrate() ? lista : [];
export const trova = id => altri().find(m => m.id === id);
export const schede = () => altri().map(m => {
  const s = document.createElement("div"), t = document.createElement("div"), b = document.createElement("button"), f = document.createElement("div");
  s.className = "card cambio"; s.dataset.id = m.id;
  t.className = "tipo"; t.textContent = T`Modificato da te`;
  b.className = "torna"; b.textContent = T`Rimetti il testo di prima`; b.title = T`Toglie questa modifica e lascia stare le altre. Si annulla con Ctrl+Z`;
  b.onclick = e => { e.stopPropagation(); q.rimetti(m); };
  f.className = "fai"; f.append(b);
  s.append(t, confrontati(m.prima, m.dopo, 60), f);
  s.onclick = () => q.mostra(m);
  return s;
});
export function avvia(contesto) { q = contesto; }
