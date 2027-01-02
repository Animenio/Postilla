// Dopo una revisione: che cosa è cambiato nel documento, segnato sulla pagina finché l'utente non dice di aver controllato.
// Il confronto è in cambi.js; qui ci sono la memoria del testo di prima, la fascia in alto, i segni e le schede a margine.
import { aggiorna, confronta, leggi } from "./cambi.js";
import { differenze } from "./confronto.js";
import { T } from "./testi.js";
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };

let q;                  // ciò che serve dal resto dell'app: vedi avvia()
const base = new Map(); // percorso -> { impronta, testo }: il documento com'era all'ultimo controllo
const letti = new WeakMap(); // documento di pdf.js -> il suo testo
let cambi = [], qui = -1, giro = 0;
export const testoDi = (pdf, margini) => { if (!letti.has(pdf)) letti.set(pdf, leggi(pdf, margini)); return letti.get(pdf); };

/** Il documento a schermo sta per lasciare il posto a un altro, o a una sua versione nuova: si tiene il testo che ha. La promessa dice quando si può chiudere. */
export function lascia(d, pdf, margini, note, chi) {
  if (!base.has(d.path) && note.length && !chi) base.set(d.path, { impronta: d.impronta, testo: testoDi(pdf, margini) });
  return Promise.resolve(letti.has(pdf) || chi === "io" && base.has(d.path) ? testoDi(pdf, margini) : null).catch(() => {});
}
/**
 * Il documento `d` è a schermo, al posto di `vecchio` se è una sua versione nuova. `chi`: "io" se l'ha cambiato l'utente da Postilla,
 * "versione" se è tornato a una versione salvata; altrimenti si confronta con il testo di prima.
 */
export async function arriva(d, pdf, margini, chi, vecchio) {
  const g = ++giro, b = base.get(d.path), sono = () => g === giro;
  cambi = []; qui = -1; disegna();
  if (!b) return;
  if (chi === "versione" || chi === "io" && b.impronta === vecchio?.impronta) return void base.delete(d.path); // non c'era nulla da controllare
  if (chi === "io" && vecchio) b.testo = Promise.all([b.testo, testoDi(vecchio.pdf, vecchio.margini), testoDi(pdf, margini)]).then(t => aggiorna(...t));
  if (b.impronta === d.impronta) return;
  while (sono() && q.attesa()) await new Promise(r => setTimeout(r, 120)); // più correzioni di fila: si confronta alla fine
  if (!sono()) return;
  try {
    const [prima, ora] = await Promise.all([b.testo, testoDi(pdf, margini)]);
    if (!sono()) return;
    cambi = confronta(prima, ora, q.note()).map((c, i) => ({ ...c, id: "c" + i }));
    if (cambi.length) q.ridisegna();
    disegna();
  } catch (e) {
    if (!sono()) return; // documento chiuso a metà lettura
    console.error(e); base.delete(d.path);
    q.toast(T`Il documento è cambiato, ma non riesco a confrontarlo con quello di prima: controllalo tu.`, { err: true });
  }
}
/** Un altro nome per lo stesso documento. */
export function rinomina(da, a) { if (da !== a && base.has(da)) { base.set(a, base.get(da)); base.delete(da); } }
export function dimentica(path) { base.delete(path); }
export function chiudi() { giro++; cambi = []; qui = -1; disegna(); }

const fuori = () => cambi.filter(c => !c.nota);
function disegna() {
  const n = cambi.length, f = fuori().length;
  $("cambi").hidden = !n; $("cambi").classList.toggle("altro", f > 0);
  if (!n) return;
  $("cambin").textContent = (n === 1 ? T`1 cambiamento nel testo` : T`${n} cambiamenti nel testo`) + (qui < 0 ? "" : ` · ${qui + 1}/${n}`);
  $("cambit").textContent = !f ? T`Solo dove l'avevi chiesto: il resto del testo è uguale a prima.` : f === 1 ? T`1 è fuori dalle tue note` : T`${f} sono fuori dalle tue note`;
}
function vai(d) {
  if (!cambi.length) return;
  qui = qui < 0 ? (d > 0 ? 0 : cambi.length - 1) : (qui + d + cambi.length) % cambi.length;
  disegna(); q.mostra(cambi[qui].id);
}
/** Si parte dal testo di adesso: ciò che cambierà da qui in poi si confronta con questo. */
function controllato() {
  base.delete(q.doc().path); chiudi();
  q.ridisegna(); q.box.focus({ preventScroll: true });
}

/** «prima» e «dopo» in una riga sola, con ciò che è stato tolto e ciò che è stato scritto. `giro`: quante lettere tenere attorno a ogni cambiamento. */
export function confrontati(prima, dopo, giro = Infinity) {
  const e = crea("div", "diff"); let at = 0;
  const breve = (s, su, giu) => s.length <= giro * (su && giu ? 2 : 1) ? s : `${su ? s.slice(0, giro) : ""}…${giu ? s.slice(-giro) : ""}`;
  for (const h of differenze(prima, dopo)) {
    e.append(breve(prima.slice(at, h.da), at > 0, true));
    if (h.a > h.da) e.append(crea("del", "", prima.slice(h.da, h.a)));
    if (h.testo) e.append(crea("ins", "", h.testo));
    at = h.a;
  }
  e.append(breve(prima.slice(at), true, false));
  return e;
}
/** I cambiamenti fatti nel passaggio di una nota da chi ha riscritto il file: quelli messi da Postilla li racconta la nota. */
export const diNota = id => cambi.filter(c => c.nota === id).map(c => confrontati(c.prima, c.dopo));
export const trova = id => cambi.find(c => c.id === id);
/** Ciò che ha una scheda sua a margine: i cambiamenti che nessuna nota aveva chiesto. */
export const altri = () => fuori();
export const schede = () => fuori().map(c => {
  const s = crea("div", "card cambio altro"); s.dataset.id = c.id;
  const d = confrontati(c.prima, c.dopo);
  if (c.su) d.prepend(crea("span", "", `…${c.su} `));
  if (c.giu) d.append(crea("span", "", ` ${c.giu}…`));
  s.append(crea("div", "tipo", T`Cambiato fuori dalle tue note`), d);
  s.onclick = () => { qui = cambi.indexOf(c); disegna(); q.mostra(c.id); };
  return s;
});
export const segni = () => cambi.flatMap(c => q.rett(c).map(r => {
  const m = crea("div", `mark cambio ${c.nota ? "" : "altro"} ${c.tolto ? "tolto" : ""}`); m.dataset.id = c.id;
  m.style.cssText = `left:${r.x}px;top:${r.y}px;width:${Math.max(3, r.w)}px;height:${r.h}px`;
  return m;
}));

export function avvia(contesto) {
  q = contesto;
  $("cambip").onclick = () => vai(-1); $("cambid").onclick = () => vai(1); $("cambiok").onclick = controllato;
}
