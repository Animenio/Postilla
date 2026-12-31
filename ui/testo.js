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
/** Su una riga. In cinese e in giapponese a capo non c'è uno spazio. */
export const oneLine = s => clean(s).replace(/(?<=[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef])\n(?=[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef])/g, "").replace(/\s+/g, " ");
/** Lettere cinesi e giapponesi, con la loro punteggiatura: si va a capo dopo ognuna e tra l'una e l'altra non c'è uno spazio. */
export const ASIA = /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;
const RADICI = new Map("⺎兀⺟母⺠民⻁虎⻄西⻅见⻆角⻉贝⻋车⻑長⻓长⻔门⻘青⻙韦⻚页⻛风⻜飞⻝食⻢马⻣骨⻤鬼⻥鱼⻦鸟⻧卤⻨麦⻩黄⻫斉⻬齐⻭歯⻮齿⻯竜⻰龙⻲亀".match(/../g).map(x => [...x]));
/** Alcuni PDF danno i segni dei dizionari (⼗, ⼈) al posto delle lettere uguali (十, 人): così non si trova nulla. Uno per uno, la lunghezza non cambia. */
export const gemelli = s => s.replace(/[\u2e80-\u2fdf]/g, c => RADICI.get(c) ?? c.normalize("NFKC"));
/** Le legature tipografiche (ﬁ, ﬂ…) diventano lettere: chi cerca «finding» deve trovarlo. */
export const legature = s => s.replace(/[\uFB00-\uFB06]/g, c => c.normalize("NFKC"));
