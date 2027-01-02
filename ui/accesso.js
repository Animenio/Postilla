// Permesso alle cartelle nella versione del Mac App Store: vedi src/accesso.rs. Altrove non c'è nulla da chiedere.
import { MAC } from "./sistema.js";
import { T } from "./testi.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
/** Questa copia viene dal Mac App Store: vede solo ciò che l'utente sceglie. */
export const PROTETTA = MAC && await invoke("protetta").catch(() => false);
let avviso = () => {}, turno = Promise.resolve();
export function avvia(toast) { avviso = toast; }
const nome = p => p.split("/").pop() || p;
export const libero = async path => !PROTETTA || !(await invoke("manca_accesso", { paths: [path] })).length;

/** `true` se si può lavorare su tutti questi file. Le cartelle che mancano si chiedono una alla volta, anche se arrivano più richieste insieme. */
export async function consenti(paths) {
  if (!PROTETTA) return true;
  const io = turno.then(() => chiedi(paths));
  turno = io.catch(() => {});
  return io;
}
async function chiedi(paths) {
  for (let prima;;) {
    const [cartella] = await invoke("manca_accesso", { paths });
    if (!cartella) return true;
    if (cartella === prima || !(await spiega(cartella))) { avviso(T`Senza il permesso per la cartella «${nome(cartella)}» Postilla non può salvare le note, quindi non apre i suoi documenti.`, { err: true }); return false; }
    try { if (await invoke("chiedi_accesso", { cartella, titolo: T`Conferma la cartella «${nome(cartella)}»` })) continue; prima = cartella; }
    catch (e) { avviso(e, { err: true }); return false; }
  }
}
function spiega(cartella) {
  $("accessop").textContent = T`Postilla salva note e versioni accanto ai documenti, e il Mac vuole il tuo permesso per la cartella «${nome(cartella)}». Nella prossima finestra è già aperta: confermala. Te lo chiede una volta sola.`;
  const d = $("accesso"); d.returnValue = "";
  return new Promise(r => { d.onclose = () => r(d.returnValue === "ok"); d.showModal(); d.querySelector(".primary").focus(); });
}
