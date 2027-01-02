// «Usa la tua AI con Postilla»: le AI trovate sul computer, collegate con un clic, e come si usano poi. A scrivere le loro impostazioni è src/collega.rs.
import { T, tr, adatta as tasti, LINGUA } from "./testi.js";
import { MESSAGGI } from "./messaggi.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const AI = { chatgpt: ["ChatGPT", () => T`L'app per PC, non il sito. Vale anche per Codex`], claude: ["Claude Code", () => T`Nel terminale o nell'app Claude`], gemini: ["Gemini CLI", () => T`Nel terminale`] };
/** Che cosa dire e che cosa offrire: il pulsante principale e se si può scollegare. */
const STATI = {
  collegata: () => [T`Collegata`, null, true],
  libera: () => [T`Da collegare`, T`Collega`, false],
  altra: () => [T`Collegata a un'altra copia di Postilla`, T`Usa questa copia`, true],
  rotta: () => [T`Collegata a una copia di Postilla che non c'è più`, T`Ripara`, true],
  illeggibile: () => [T`Non riesco a leggere le sue impostazioni`, null, false],
  assente: () => [T`Non trovata su questo PC`, null, false],
};
let q, occupata = false;

const esito = (testo, male = false) => { $("collesito").textContent = testo; $("collesito").classList.toggle("warn", male); };

function riga({ id, stato }) {
  const [nome, dove] = AI[id], [come, fai, via] = STATI[stato](), r = crea("li", stato), chi = crea("div");
  chi.append(crea("b", "", nome), crea("small", "", dove()), crea("span", "stato", come));
  r.append(chi);
  const bottone = (testo, cls, collega) => { const b = crea("button", cls, testo); b.type = "button"; b.disabled = occupata; b.setAttribute("aria-label", `${testo}: ${nome}`); b.onclick = () => cambia(id, collega); r.append(b); };
  if (via) bottone(T`Scollega`, "", false);
  if (fai) bottone(fai, "primary", true);
  return r;
}
async function elenco() {
  const l = await invoke("ai_elenco").catch(() => []);
  $("collelenco").replaceChildren(...l.map(riga)); $("collelenco").hidden = $("collsi").hidden = !l.length;
  return l;
}
async function cambia(id, collega) {
  if (occupata) return;
  const nome = AI[id][0];
  occupata = true; for (const b of $("collelenco").querySelectorAll("button")) b.disabled = true;
  esito(collega ? T`Collego ${nome}…` : T`Scollego ${nome}…`);
  let detto, male = false;
  try { await invoke("ai_cambia", { id, collega }); detto = collega ? T`Fatto: ${nome} può usare Postilla. Apri una nuova chat: quelle già aperte tengono il collegamento di prima.` : T`Fatto: ${nome} non può più usare Postilla. Le chat già aperte possono farlo finché non le chiudi.`; }
  catch (e) { detto = tr(e); male = true; }
  occupata = false; await elenco(); esito(detto, male);
  (male ? $("collelenco").querySelector("button") : collega ? $("collfrase") : $("collchiudi"))?.focus();
}
export async function apri() {
  let messaggio;
  try { const [exe, dati] = await invoke("collegamento"); messaggio = tasti(MESSAGGI[LINGUA].collega("\0", dati && "\x01")).replace("\0", () => exe).replace("\x01", () => dati); } // i percorsi non si adattano
  catch (e) { return q.toast(e, { err: true }); }
  $("colltxt").value = messaggio; esito("");
  $("collcopia").textContent = T`Copia il messaggio`; $("collfrase").textContent = T`Copia la frase`;
  const l = await elenco();
  // Senza elenco resta la via del messaggio. Se invece è tutto a posto, lo si trova chiuso.
  $("collaltra").open = !l.some(x => x.stato !== "assente"); $("collguai").open = false;
  $("impo").close(); if (!$("collegap").open) $("collegap").showModal();
  ($("collelenco").querySelector(".primary") ?? $("collfrase")).focus(); $("collegap").scrollTop = 0;
}
/** `campo`: dove sta il testo, da selezionare se non si riesce a copiarlo. */
async function copia(b, testo, fatto, campo) {
  try { await navigator.clipboard.writeText(testo); b.textContent = fatto; }
  catch { campo.select ? campo.select() : getSelection().selectAllChildren(campo); b.textContent = T`Premi Ctrl+C per copiare`; }
}
/** `dopo`: ciò che serve dal resto dell'app. */
export function avvia(dopo) {
  q = dopo;
  $("collega").onclick = apri;
  $("collfrase").onclick = () => copia($("collfrase"), $("collq").textContent, T`Copiata: incollala nella tua AI`, $("collq"));
  $("collcopia").onclick = () => copia($("collcopia"), $("colltxt").value, T`Copiato: incollalo nella tua AI`, $("colltxt"));
}
