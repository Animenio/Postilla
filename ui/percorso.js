// A che punto è un progetto e che cosa conviene fare adesso. Niente interfaccia: si prova da solo in test/percorso.test.mjs.
import { FINITI } from "./evidenze.js";

export const PASSI = ["codifica", "controlla", "confronta", "esporta"];
/**
 * `documenti`: [{ stato, manca, ... }] nell'ordine in cui si vedono; `verificare`: quanti passaggi aspettano un controllo.
 * Restituisce { passo, cosa, doc }: il passo della riga in alto e la prossima cosa da fare.
 */
export function adesso({ documenti, codice, indipendente = false, congelata = false, verificare = 0 }) {
  if (!documenti.length) return { passo: "codifica", cosa: "aggiungi" };
  if (indipendente && !codice) return { passo: "codifica", cosa: "codice" };
  if (indipendente && congelata) return { passo: "confronta", cosa: "confronta" };
  const resta = documenti.filter(d => !FINITI.has(d.stato) && !d.manca), iniziato = resta.find(d => d.stato === "codifica" || d.stato === "lettura");
  if (iniziato) return { passo: "codifica", cosa: "continua", doc: iniziato };
  const daFare = resta.find(d => d.stato === "nuovo");
  if (daFare) return { passo: "codifica", cosa: "comincia", doc: daFare };
  if (resta.length) return { passo: "controlla", cosa: "verifica", doc: resta[0] }; // documenti segnati «Da verificare»
  if (documenti.some(d => d.manca && !FINITI.has(d.stato))) return { passo: "codifica", cosa: "ritrova" };
  if (verificare) return { passo: "controlla", cosa: "controlla" };
  return indipendente ? { passo: "confronta", cosa: "congela" } : { passo: "esporta", cosa: "esporta" };
}
