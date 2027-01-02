// Segnala un problema: l'utente lo racconta, la sua AI cerca la causa e scrive la segnalazione, l'utente la invia per email o su GitHub.
// Postilla non invia nulla da sola: apre il programma di posta o il browser, con il testo da rileggere.
import { S } from "./stato.js";
import { T, tr, LINGUA } from "./testi.js";
import { MESSAGGI } from "./messaggi.js";
import { pulisci, dividi } from "./segnalazione.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const WEB = !!window.__TAURI__.web, CODICE = "https://github.com/Animenio/Postilla";

const errori = []; // gli ultimi, solo in memoria: servono a chi deve capire il problema
/** Un errore mostrato all'utente o sfuggito al programma. */
export function errore(e, dove = "") {
  const t = tr(e) + dove;
  if (errori.at(-1)?.t !== t) errori.push({ t, ora: new Date().toTimeString().slice(0, 5) });
  if (errori.length > 5) errori.shift();
}
addEventListener("error", e => { if (e.message) errore(e.message, ` (${e.filename.split("/").pop()}:${e.lineno})`); });
addEventListener("unhandledrejection", e => { const d = /[\w-]+\.js:\d+/.exec(e.reason?.stack ?? "")?.[0]; errore(e.reason ?? "?", d ? ` (${d})` : ""); });

let q, versione = "", sistema = "", messo = "", bozza = "", inviata = false, giro;
async function chi() {
  versione = await window.__TAURI__.app.getVersion().catch(() => "?");
  const d = await navigator.userAgentData?.getHighEntropyValues?.(["platformVersion"]).catch(() => null), n = parseInt(d?.platformVersion);
  const motore = /(?:Edg|Chrome|Firefox|Version)\/[\d.]+/.exec(navigator.userAgent)?.[0] ?? "";
  sistema = d?.platform === "Windows" && n ? `Windows ${n >= 13 ? 11 : 10}, ${motore}` : navigator.userAgent;
  const posta = await invoke("posta").catch(() => ""); // senza un indirizzo resta solo GitHub
  $("segposta").textContent = posta; $("segmail").hidden = $("segnotaposta").hidden = !posta; $("seggit").classList.toggle("primary", !posta);
}
function dati() {
  const nomi = [...S.schede, ...S.recenti].flatMap(s => [s?.path, s?.nome]).concat(S.studiati ?? [], (S.studiati ?? []).map(p => p.split(/[\\/]/).pop()), S.autore);
  return [
    `Postilla ${versione}${WEB ? " (web)" : ""} · ${sistema}`,
    T`Lingua: ${LINGUA} · Modalità: ${S.modo} · Stile: ${S.stile} · Finestra: ${innerWidth}×${innerHeight}`,
    T`Documento aperto: ${q.tipo() ?? T`nessuno`}`,
    ...errori.map(e => T`Errore alle ${e.ora}: ${pulisci(e.t, nomi)}`),
  ].join("\n");
}
const coda = () => $("segsi").checked ? "\n\n" + $("segdati").textContent : "";
const stato = t => { $("segstato").textContent = t; };

const messaggio = p => MESSAGGI[LINGUA].segnala({ problema: p + coda(), codice: CODICE, versione });

function racconto() {
  const p = $("segcosa").value.trim();
  if (!p) { stato(T`Prima scrivi che cosa non funziona: basta una frase.`); $("segcosa").focus(); }
  return p;
}
function pronta(t) { $("segpronta").hidden = false; if (t !== undefined) { $("segtesto").value = messo = t; inviata = false; } }
async function copia(t) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }

async function conAI() {
  const p = racconto(); if (!p) return;
  try { await invoke("segnalazione", { nuova: { problema: p, dati: coda().trim(), versione, codice: CODICE } }); }
  catch (e) { return stato(tr(e)); }
  bozza = "";
  pronta();
  if (!(await copia(messaggio(p)))) return stato(T`Il browser non mi ha lasciato copiare.`);
  stato(WEB ? T`Messaggio copiato: incollalo nella tua AI, poi riporta qui la sua segnalazione.`
    : T`Messaggio copiato: incollalo nella tua AI. Se è collegata a Postilla la segnalazione compare qui da sola, altrimenti incollala tu.`);
  segui();
}
/** Aspetta la bozza dell'AI collegata; se nel frattempo l'utente ha scritto, non la mette al posto del suo testo. */
function segui() {
  clearInterval(giro);
  if (WEB) return;
  giro = setInterval(async () => {
    const t = (await invoke("segnalazione", {}).catch(() => null))?.bozza;
    if (!t || t === bozza || !$("segnala").open) return;
    bozza = t; $("segpronta").hidden = false;
    if ([messo, ""].includes($("segtesto").value)) usaBozza(); else { $("segusa").hidden = false; stato(T`La tua AI ha scritto la segnalazione. Il testo che vedi è il tuo: scegli se sostituirlo.`); }
  }, 1200);
}
function usaBozza() { $("segusa").hidden = true; pronta(bozza); stato(T`La tua AI ha scritto la segnalazione: rileggila e scegli come inviarla.`); }

async function invia(dove) {
  const t = $("segtesto").value.trim();
  if (!t) { stato(T`La segnalazione è vuota.`); return $("segtesto").focus(); }
  const [titolo, corpo] = dividi(t), testo = corpo + coda();
  const copiato = await copia(testo);
  try {
    const intero = await invoke("invia_segnalazione", { dove, titolo, testo, breve: T`Incolla qui la segnalazione (Ctrl+V): è già copiata.` });
    inviata = true;
    stato(!intero && !copiato ? T`Il testo è lungo e non sono riuscito a copiarlo: copialo da qui e incollalo.`
      : !intero ? T`Il testo è lungo ma è già copiato: incollalo nella pagina che si è aperta, poi invia.`
      : dove === "email" ? T`Ho preparato l'email: controllala e inviala dal tuo programma di posta. Se non si è aperto nulla, incolla il testo, già copiato, in un'email a quell'indirizzo.`
      : T`Ho aperto GitHub nel browser: controlla e conferma lì.`);
  } catch (e) { stato(tr(e)); }
}

export async function apri() {
  for (const d of ["impo", "keys"]) $(d).close();
  if (!versione) await chi();
  $("segdati").textContent = dati(); stato("");
  const v = await invoke("segnalazione", {}).catch(() => null); // una segnalazione cominciata si ritrova
  if (v?.problema && !$("segcosa").value) $("segcosa").value = v.problema;
  if (v?.bozza && !$("segtesto").value) { bozza = v.bozza; usaBozza(); }
  if (v) segui();
  $("segnala").showModal(); $("segcosa").focus();
}
/** `resto`: ciò che serve dal resto dell'app. */
export function avvia(resto) {
  q = resto;
  for (const id of ["segnalab", "segnalak"]) $(id).onclick = apri;
  $("segai").onclick = conAI; $("segusa").onclick = usaBozza;
  $("segsenza").onclick = () => { const p = racconto(); if (!p) return; if ([messo, ""].includes($("segtesto").value)) pronta(p); else pronta(); stato(""); $("segtesto").focus(); };
  $("segmail").onclick = () => invia("email"); $("seggit").onclick = () => invia("github");
  $("segnala").onclose = () => {
    clearInterval(giro);
    if (!inviata) return;
    inviata = false; messo = bozza = $("segcosa").value = $("segtesto").value = ""; $("segpronta").hidden = $("segusa").hidden = true;
    invoke("segnalazione", { chiusa: true }).catch(() => {});
  };
}
