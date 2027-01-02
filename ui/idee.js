// Idee (Item) e passaggi (Evidence): un'idea può avere più passaggi, anche in documenti diversi, e un passaggio più idee.
// Qui si calcola che cosa cambia in ogni file, senza scrivere: `mondo` è percorso -> dati del documento.
// Ogni operazione restituisce [{ path, cambi, inverso }], che si applica e si annulla per intero.
import { nuovoId } from "./evidenze.js";

const evidenze = mondo => [...mondo].flatMap(([path, d]) => Object.entries(d?.evidenze ?? {}).map(([id, e]) => ({ path, id, e })));
export const passaggi = (mondo, idea) => evidenze(mondo).filter(x => x.e.idee.includes(idea));
const voce = (mondo, idea) => { for (const d of mondo.values()) if (d?.idee?.[idea]) return d.idee[idea]; return null; };

/**
 * `nuove`: [{ path, id, idee }]; `campi`: idea -> campi da cambiare ovunque l'idea compaia.
 * Un'idea si toglie dai documenti dove nessun passaggio la sostiene più, e si copia in quelli dove arriva.
 */
function riassegna(mondo, nuove, campi = {}, ora = new Date().toISOString()) {
  const out = [];
  for (const [path, d] of mondo) {
    const mie = nuove.filter(n => n.path === path), cambi = { evidenze: {}, idee: {} }, inverso = { evidenze: {}, idee: {} };
    for (const { id, idee } of mie) {
      const e = d.evidenze[id];
      if (JSON.stringify(e.idee) === JSON.stringify(idee)) continue;
      cambi.evidenze[id] = { idee, modificata: ora }; inverso.evidenze[id] = { idee: e.idee, modificata: e.modificata ?? null };
    }
    const dopo = new Set(Object.entries(d?.evidenze ?? {}).flatMap(([id, e]) => cambi.evidenze[id]?.idee ?? e.idee));
    for (const i of new Set(Object.keys(cambi.evidenze).flatMap(id => d.evidenze[id].idee))) if (!dopo.has(i) && d.idee?.[i]) { cambi.idee[i] = null; inverso.idee[i] = d.idee[i]; }
    for (const i of dopo) {
      if (!d.idee?.[i]) { if (mie.length) { cambi.idee[i] = { creata: ora, ...voce(mondo, i), ...campi[i] }; inverso.idee[i] = null; } }
      else if (campi[i]) { cambi.idee[i] = { ...campi[i], modificata: ora }; inverso.idee[i] = Object.fromEntries([...Object.keys(campi[i]), "modificata"].map(k => [k, d.idee[i][k] ?? null])); }
    }
    if (Object.keys(cambi.evidenze).length || Object.keys(cambi.idee).length) out.push({ path, cambi, inverso });
  }
  return out;
}

/** Collega un passaggio a un'idea che c'è già. L'idea nata con lui, se è solo sua e senza testo, lascia il posto. */
export function collega(mondo, { path, id }, idea) {
  const { idee } = mondo.get(path).evidenze[id], sua = idee.length === 1 && idee[0] !== idea && passaggi(mondo, idee[0]).length === 1 && !voce(mondo, idee[0])?.testo;
  return riassegna(mondo, [{ path, id, idee: sua ? [idea] : [...new Set([...idee, idea])] }]);
}
/** Separa un passaggio da un'idea; se era l'unica, il passaggio ne ha una nuova. */
export function separa(mondo, { path, id }, idea) {
  const resto = mondo.get(path).evidenze[id].idee.filter(i => i !== idea);
  return riassegna(mondo, [{ path, id, idee: resto.length ? resto : [nuovoId("it")] }]);
}
/** Lo stesso passaggio contiene anche un'altra idea. */
export const aggiungiIdea = (mondo, { path, id }) => riassegna(mondo, [{ path, id, idee: [...mondo.get(path).evidenze[id].idee, nuovoId("it")] }]);
/** Riunisce idee duplicate nella prima. Passaggi e testi restano tutti: i testi diversi si mettono uno sotto l'altro. `unite` ricorda da quali idee arrivano. */
export function unisci(mondo, idee) {
  const [prima, ...altre] = [...new Set(idee)], via = new Set(altre);
  if (!altre.length) return [];
  const nuove = evidenze(mondo).filter(x => x.e.idee.some(i => via.has(i))).map(({ path, id, e }) => ({ path, id, idee: [...new Set(e.idee.map(i => via.has(i) ? prima : i))] }));
  const v = voce(mondo, prima), testo = [...new Set([prima, ...altre].map(i => voce(mondo, i)?.testo).filter(Boolean))].join("\n");
  const unite = [...new Set([...v?.unite ?? [], ...altre, ...altre.flatMap(i => voce(mondo, i)?.unite ?? [])])];
  return riassegna(mondo, nuove, { [prima]: { ...testo && { testo }, unite } });
}
export const scriviIdea = (mondo, idea, testo) => riassegna(mondo, [], { [idea]: { testo: testo || null } });

/** L'elenco delle idee con i loro passaggi, nell'ordine in cui si incontrano. */
export function elenco(mondo) {
  const m = new Map();
  for (const x of evidenze(mondo)) for (const i of x.e.idee) { if (!m.has(i)) m.set(i, { id: i, testo: voce(mondo, i)?.testo ?? "", passaggi: [] }); m.get(i).passaggi.push(x); }
  return [...m.values()];
}
/** Come chiamare un'idea che non ha ancora un testo suo. */
export const nomeIdea = i => i.testo || i.passaggi.map(x => x.e.parafrasi).find(Boolean) || i.passaggi[0]?.e.citazione || "";
