// Stato che sopravvive alla chiusura: preferenze, posizione, bozza, storia delle modifiche.
import { riconosci } from "./lingue.js";
const { invoke } = window.__TAURI__.core;
const letto = await invoke("load_state").catch(() => null);
export const primoAvvio = !letto?.pos; // nel browser c'è sempre qualcosa, ma non le posizioni
export const S = {
  recenti: JSON.parse(localStorage.getItem("recent") || "[]"), // dalla prima versione dell'app
  pos: {}, aperto: null, schede: [], autore: null, bozza: null, storia: {}, stile: "windows", tema: "chiaro", lum: 1, auto: false, cartelle: null, ...letto,
  trad: { on: false, a: riconosci(navigator.language)?.slice(0, 2) ?? "en", da: "auto", scelta: false, ...letto?.trad },
};
let timer, coda = Promise.resolve();
export function ricorda() { clearTimeout(timer); timer = setTimeout(() => adesso().catch(() => {}), 300); }
export function adesso() {
  clearTimeout(timer);
  // Si tengono posizione e storia dei 60 documenti più recenti.
  const vecchi = Object.entries(S.pos).sort((a, b) => b[1].t - a[1].t).slice(60);
  for (const [p] of vecchi) { delete S.pos[p]; delete S.storia[p]; delete S.storiaRicerca?.[p]; }
  const stato = JSON.parse(JSON.stringify(S));
  return coda = coda.catch(() => {}).then(() => invoke("save_state", { stato }));
}
