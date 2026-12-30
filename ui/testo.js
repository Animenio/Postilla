// Testo dei documenti: confronto tollerante e pulizia. Nessuna dipendenza dalla pagina, così si prova anche da solo.
const strip = /[\p{M}\s\p{Pd}\u00AD\u2212\u200B-\u200D]/u;
/** Testo normalizzato (come in text.rs) e, per ogni carattere, l'indice in quello di partenza. */
export function norm(s) {
  let out = ""; const map = []; let i = 0;
  for (const ch of s) {
    for (let c of ch.normalize("NFKD")) {
      if (strip.test(c)) continue;
      if ("‘’‛".includes(c)) c = "'"; else if ("“”„".includes(c)) c = '"';
      for (const l of c.toLowerCase()) for (let k = 0; k < l.length; k++) { out += l[k]; map.push(i); }
    }
    i += ch.length;
  }
  return { out, map };
}
/** A capo del PDF -> testo leggibile, ricomponendo le parole spezzate. */
export const clean = s => s.replace(/(\p{L})[-\u00AD]\n(\p{Ll})/gu, "$1$2").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
export const oneLine = s => clean(s).replace(/\s+/g, " ");
/** Le legature tipografiche (ﬁ, ﬂ…) diventano lettere: chi cerca «finding» deve trovarlo. */
export const legature = s => s.replace(/[\uFB00-\uFB06]/g, c => c.normalize("NFKC"));
