// Le lingue di Postilla: quale usare e ciò che ne dipende fuori dal dizionario. Niente interfaccia.
// `base`: la lingua per il traduttore e per i formati. `chiudi`: «Annulla» nelle finestre di domanda, dove non vuol dire tornare indietro.
// `nota`: correggi, dubbio, domanda e risposta nei commenti esportati; src/comments.rs deve riconoscerle tutte.
export const LINGUE = {
  en: { nome: "English", base: "en", chiudi: "Cancel", nota: ["Fix", "Unclear", "Question", "Reply"] },
  it: { nome: "Italiano", base: "it", chiudi: "Annulla", nota: ["Correggi", "Non chiaro", "Domanda", "Risposta"] },
  es: { nome: "Español", base: "es", chiudi: "Cancelar", nota: ["Corregir", "No está claro", "Pregunta", "Respuesta"] },
  pt: { nome: "Português (Brasil)", base: "pt", chiudi: "Cancelar", nota: ["Corrigir", "Não está claro", "Pergunta", "Resposta"] },
  "pt-PT": { nome: "Português (Portugal)", base: "pt", chiudi: "Cancelar", nota: ["Corrigir", "Não está claro", "Pergunta", "Resposta"] },
  fr: { nome: "Français", base: "fr", chiudi: "Annuler", nota: ["Corriger", "Pas clair", "Question", "Réponse"] },
  de: { nome: "Deutsch", base: "de", chiudi: "Abbrechen", nota: ["Korrigieren", "Unklar", "Frage", "Antwort"] },
  zh: { nome: "简体中文", base: "zh", chiudi: "取消", nota: ["修改", "不清楚", "问题", "回复"], codice: "zh-CN" },
  ja: { nome: "日本語", base: "ja", chiudi: "キャンセル", nota: ["修正", "不明瞭", "質問", "返答"] },
  ko: { nome: "한국어", base: "ko", chiudi: "취소", nota: ["수정", "불명확", "질문", "답변"] },
};
/** La lingua di Postilla per un codice del dispositivo («es-MX»), o undefined. */
export function riconosci(codice) {
  const [l, ...resto] = String(codice ?? "").toLowerCase().split("-");
  if (l === "pt") return !resto.length || resto.includes("br") ? "pt" : "pt-PT";
  if (l === "zh") return resto.some(x => ["hant", "tw", "hk", "mo"].includes(x)) && !resto.includes("hans") ? undefined : "zh"; // il cinese tradizionale non c'è ancora
  return Object.hasOwn(LINGUE, l) ? l : undefined;
}
/** Quella scelta nelle impostazioni, altrimenti la prima lingua del dispositivo che Postilla parla; l'inglese vale per tutti gli altri. */
export const scegli = (scelta, dispositivo) => Object.hasOwn(LINGUE, scelta ?? "") ? scelta : dispositivo.map(riconosci).find(Boolean) ?? "en";
/** Per date e numeri: il formato del paese, se il dispositivo usa la stessa lingua. */
export const formato = (lingua, dispositivo) => dispositivo.find(c => riconosci(c) === lingua) ?? (lingua === "en" ? "en-GB" : LINGUE[lingua].codice ?? lingua);
/** In Svizzera e in Liechtenstein il tedesco si scrive senza ß. */
export const svizzero = formato => /^de-(?:\w+-)?(?:ch|li)\b/i.test(formato);
/** Il separatore che Excel si aspetta: la virgola dove i decimali hanno il punto. */
export const separatore = formato => new Intl.NumberFormat(formato).format(1.5).includes(",") ? ";" : ",";
/** Un testo come lo scrive il Mac: i segni dei suoi tasti e, se `app`, il nome del computer. Ctrl+Tab resta: ⌘Tab cambia programma. */
export function comeMac(s, app = false) {
  if (app) s = s.replace(/\bPC\b/g, "Mac");
  return s.replace(/^(?:Canc|Supr|Suppr|Entf|Del)$/, "⌫")
    .replace(/\b(?:Ctrl|Strg)( ?\+ ?)(?:Canc|Supr|Suppr|Entf|Del)\b/g, "⌘$1⇧$1⌫") // ⌘⌫ in un testo cancella la riga
    .replace(/\b(?:Ctrl|Strg)( ?\+ ?)Y\b/g, "⌘$1⇧$1Z").replace(/\b(?:Ctrl|Strg)( ?\+ ?)H\b/g, "⌘$1⇧$1H") // ⌘H nasconde il programma
    .replace(/\bAlt( ?\+ ?)(?=[123]\b)/g, "⌘$1") // ⌥ con un numero scrive un segno
    .replace(/\b(?:Ctrl|Strg)\b(?! ?\+ ?Tab)/g, "⌘").replace(/\bAlt(?= ?\+)/g, "⌥").replace(/\b(?:Maiusc|Mayús|Maj|Umschalt|Shift)(?= ?\+)/g, "⇧")
    .replace(/(?<=[⌘⌥⇧])\+/g, "").replace(/⌘⇧/g, "⇧⌘");
}
