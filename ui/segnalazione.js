// Il testo di una segnalazione, senza interfaccia: si prova da solo in test/segnalazione.test.mjs.
const EST = "pdf|docx?|rtf|odt|xlsx|csv|json|postilla[\\w-]*";

/** Toglie da un errore ciò che può dire qualcosa dell'utente: percorsi, nomi dei documenti (`nomi`) e testo tra virgolette. */
export function pulisci(t, nomi = []) {
  let s = String(t);
  for (const n of nomi.filter(n => n?.length > 2).sort((a, b) => b.length - a.length)) s = s.split(n).join("[…]");
  return s.replace(/«[^»]*»/g, "«…»").replace(/(?:\b[a-z]:[\\/]|\\\\|(?<![\w:/])\/(?:Users|Volumes|Library|Applications|private|var|tmp|home)\/)[^:*?"<>|\n]*/gi, "[…]")
    .replace(RegExp(`[^\\s\\\\/«»"]+\\.(?:${EST})\\b`, "gi"), "[…]").slice(0, 300);
}
/** La prima riga è il titolo, il resto il testo. Una riga sola fa da entrambi. */
export function dividi(t) {
  const [prima, ...resto] = t.trim().split("\n"), titolo = prima.replace(/^[#*\s]+|[*\s]+$/g, "").replace(/^(?:titolo|title)\s*:\s*/i, "");
  const corpo = resto.join("\n").trim();
  return titolo.length > 100 ? [titolo.slice(0, 97).trimEnd() + "…", t.trim()] : [titolo, corpo || titolo];
}
