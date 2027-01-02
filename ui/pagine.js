// Le pagine che coprono la lettura: un progetto, la sua tabella, la creazione di un progetto e le note. Se ne vede al massimo una; le schede in alto restano sempre vive.
const $ = id => document.getElementById(id);
const PAGINE = ["progetti", "tabella", "nuovop", "notep"];
const SOTTO = ["bar", "main", "find", "cambi", "striscia", "sotto", "elenco"]; // ciò che la pagina copre: finché è coperto non riceve né clic né Tab
let suCambio = () => {};
export const avvia = f => { suCambio = f; };
/** La pagina aperta, o null: è l'unica risposta a «che cosa vede l'utente», non se ne tiene una copia altrove. */
export const aperta = () => PAGINE.find(id => !$(id).hidden) ?? null;
/** Mostra una pagina al posto dell'altra o, con null, torna al documento. Restituisce false se era già così. */
export function mostra(quale) {
  const prima = aperta();
  if (prima === quale) return false;
  for (const id of PAGINE) $(id).hidden = id !== quale;
  for (const id of SOTTO) if ($(id)) $(id).inert = !!quale;
  suCambio(quale, prima);
  return true;
}
export const chiudi = () => mostra(null);
