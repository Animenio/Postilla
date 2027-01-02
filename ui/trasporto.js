// Dalle note al progetto, senza interfaccia: si prova da solo in test/percorso.test.mjs.
// Si copia, non si sposta: la nota resta tra le note e il progetto ha la sua evidenza, che ricorda da quale nota arriva.
import { chiaveSchema, nuovoId } from "./evidenze.js";

/** La categoria che corrisponde da sola a un'etichetta: la stessa, o una con lo stesso nome. */
export const corrisponde = (et, schema) => schema.categorie.find(c => et.id && (c.id === et.id || c.nome.toLowerCase() === et.nome.toLowerCase()))?.id ?? "";

/**
 * `note`: [{ path, id, e, dati, etichetta }]; `verso`: etichetta -> categoria del progetto, o "" per lasciarla fuori.
 * `gia(path)`: le note di quel documento che nel progetto ci sono già. Restituisce { ops: [{ path, cambi, inverso }], portate, gia }.
 */
export function copiaNote(note, verso, { id: progetto, schema }, ricercatore, gia, ora = new Date().toISOString()) {
  const per = new Map(), idee = new Map(), k = chiaveSchema(schema); let portate = 0, saltate = 0;
  for (const { path, id, e, dati, etichetta } of note) {
    const categoria = verso.get(etichetta); if (!categoria) continue;
    if (gia(path).has(id)) { saltate++; continue; }
    if (!per.has(path)) per.set(path, { path, cambi: { evidenze: {}, idee: {}, schemi: { [k]: schema } }, inverso: { evidenze: {}, idee: {} } });
    const { cambi, inverso } = per.get(path), ev = nuovoId("ev");
    const { id: _, sottocategoria, ...resto } = e, nuove = e.idee.map(i => {
      if (!idee.has(i)) idee.set(i, nuovoId("it"));
      const n = idee.get(i), { unite, ...v } = dati.idee?.[i] ?? {};
      cambi.idee[n] = { ...v, creata: ora }; inverso.idee[n] = null;
      return n;
    });
    cambi.evidenze[ev] = { ...resto, idee: nuove, progetto, categoria, schema: k, ricercatore, stato: "coded", nota: id, creata: ora, modificata: ora };
    inverso.evidenze[ev] = null; portate++;
  }
  return { ops: [...per.values()], portate, gia: saltate };
}
