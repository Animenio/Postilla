// Chiedi alla tua AI: l'utente sceglie un testo e le categorie, la sua AI trova i passaggi, Postilla li segna sulla pagina come proposte.
// Nulla parte da solo e nulla diventa un'evidenza finché l'utente non lo accetta: a scriverla è ricerca.js.
import { S } from "./stato.js";
import { T, tr, LINGUA, LOC } from "./testi.js";
import { categoriaDi, nuovoId } from "./evidenze.js";
import { trova, leggiRisposta, verifica } from "./proposte.js";
import { MESSAGGI } from "./messaggi.js";
import { posiziona, ritrova } from "./righe.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const WEB = !!window.__TAURI__.web;
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const conta = (n, uno, tanti) => n === 1 ? uno : tanti;

let q;                 // ciò che serve da ricerca.js
let file = null;       // { richiesta, proposte, finita } del documento aperto
let posti = new Map(); // proposta -> dove sta, o null se non si ritrova
let scelto = null;     // il testo per cui si sta chiedendo: { path, sha256, da, a, tutto, testo, dove }
let lettura = 0;

/** Un documento si è aperto o chiuso. */
export async function cambiato(path) {
  const mia = ++lettura;
  file = null; posti = new Map(); scelto = null; if ($("chiedi").open) $("chiedi").close();
  if (path) await rileggi(path, mia);
}
async function rileggi(path, mia = lettura) {
  const v = await invoke("load_ai", { path }).catch(() => null);
  if (mia === lettura) await metti(v, mia, true);
}
/** Prende i dati nuovi e cerca sulla pagina le proposte che non c'erano. */
async function metti(v, mia, annuncio) {
  const righe = q.righe(), t = righe && await righe.tutto(), memo = {}, r = v?.richiesta, nuovi = new Map();
  for (const [id, p] of Object.entries(v?.proposte ?? {})) {
    if (posti.has(id)) { nuovi.set(id, posti.get(id)); continue; }
    // Nella parte offerta la citazione è una sola; se il documento è cambiato si accetta soltanto un posto certo.
    const c = p.da ?? (r?.sha256 === q.info()?.sha256 ? r : null), x = t && c && trova(p.citazione, t.testo, c.da, c.a, memo[c.da + "-" + c.a] ??= {});
    nuovi.set(id, !t ? null : x ? await posiziona(righe, x.da, x.a) : await ritrova(righe, p));
    if (mia !== lettura) return;
  }
  if (mia !== lettura) return;
  const arrivate = Object.keys(v?.proposte ?? {}).filter(id => !file?.proposte?.[id]).length, prima = file;
  file = v; posti = nuovi;
  if (annuncio && prima) annuncia(arrivate, prima);
  if (JSON.stringify(prima) !== JSON.stringify(v)) q.disegna();
}
function annuncia(arrivate, prima) {
  const fine = file?.finita && !prima.finita;
  if (!arrivate && !fine) return;
  const n = elenco().length;
  if ($("chiedi").open && !$("chtesto").value) $("chiedi").close();
  q.toast(n ? conta(n, T`La tua AI ha segnato 1 passaggio: decidi se tenerlo`, T`La tua AI ha segnato ${n} passaggi: decidi quali tenere`) : T`La tua AI non ha trovato passaggi per queste categorie`);
}
async function scrivi(cambi, annuncio) {
  const path = q.doc().path, mia = lettura, v = await invoke("save_ai", { path, cambi });
  if (mia === lettura) await metti(v, mia, annuncio);
}

/** Le proposte in attesa, dall'inizio del documento. Nella codifica indipendente non si vedono: vedi ricerca.js. */
export const elenco = () => !q?.si() ? [] : Object.entries(file?.proposte ?? {}).map(([id, p]) => ({ id, ...p, posto: posti.get(id) ?? null }))
  .sort((a, b) => (a.posto?.da ?? Infinity) - (b.posto?.da ?? Infinity) || (a.id < b.id ? -1 : 1));
export const proposta = id => elenco().find(p => p.id === id);
/** Decise: accettate o scartate. Finita la lettura, con l'ultima sparisce anche la richiesta con il suo testo. */
export function togli(ids) {
  const resta = Object.keys(file?.proposte ?? {}).some(id => !ids.includes(id));
  return scrivi({ proposte: Object.fromEntries(ids.map(id => [id, null])), ...!resta && file?.finita && { richiesta: null, finita: null } });
}
/** Come erano prima di decidere, per Annulla. `da` ricorda dove cercarle, se la richiesta non c'è più. */
export const copia = ids => Object.fromEntries(ids.map(id => { const p = file.proposte[id], r = file.richiesta; return [id, { ...p, ...!p.da && r?.sha256 === q.info()?.sha256 && { da: { da: r.da, a: r.a } } }]; }));
export const rimetti = voci => scrivi({ proposte: voci });

// ------------------------------------------------------------ la richiesta
/** `presa`: { da, a, dove } nel testo del documento, o null per tutto il documento. */
export async function apri(presa) {
  const { testo } = await q.righe().tutto(), punti = [...testo];
  scelto = { path: q.doc().path, sha256: q.info().sha256, da: presa?.da ?? 0, a: presa?.a ?? punti.length, tutto: !presa };
  scelto.testo = punti.slice(scelto.da, scelto.a).join("");
  if (!scelto.testo.trim()) return q.toast("Qui non c'è testo da leggere: serve l'OCR", { err: true });
  const n = (scelto.a - scelto.da).toLocaleString(LOC);
  $("chdove").textContent = presa ? T`Nel testo selezionato: ${presa.dove}, ${n} caratteri.` : T`In tutto il documento: ${n} caratteri.`;
  const via = new Set(S.ricerca?.nonChiedere);
  $("chcat").replaceChildren(...q.schema().categorie.map(c => {
    const l = crea("label"), x = crea("input"); x.type = "checkbox"; x.value = c.id; x.checked = !via.has(c.id);
    l.style.setProperty("--c", c.colore); l.append(x, crea("span", "", c.nome)); if (c.definizione) l.title = c.definizione; return l;
  }));
  $("chind").value = file?.richiesta?.indicazioni ?? "";
  passo(false); $("chiedi").showModal();
}
function passo(chiesta) {
  $("chprima").hidden = chiesta; $("chdopo").hidden = !chiesta; $("chstato").textContent = "";
  $("chtesto").value = ""; $("chman").open = WEB; $("chscarta").replaceChildren();
}
const stato = t => { $("chstato").textContent = t; };
async function appunti(t) { try { await navigator.clipboard.writeText(t); return true; } catch { stato(T`Il browser non mi ha lasciato copiare.`); return false; } }

async function chiedi() {
  const scelte = [...$("chcat").querySelectorAll("input")], ids = scelte.filter(x => x.checked).map(x => x.value);
  if (!ids.length) return stato(T`Scegli almeno una categoria.`);
  q.ricorda({ nonChiedere: scelte.filter(x => !x.checked).map(x => x.value) });
  const { testo, sha256, da, a, tutto } = scelto;
  const richiesta = { id: nuovoId("ri"), chiesta: Date.now(), documento: q.doc().nome, sha256, da, a, tutto, indicazioni: $("chind").value.trim(), testo,
    categorie: q.schema().categorie.filter(c => ids.includes(c.id)).map(({ id, nome, codice, definizione, sotto }) => ({ id, nome, codice, definizione, ...sotto?.length && { sotto } })) };
  try { await scrivi({ richiesta, finita: null }); } catch (e) { return stato(tr(e)); }
  passo(true);
  if (WEB ? await copiaTutto() : await appunti(MESSAGGI[LINGUA].breve(richiesta))) stato(WEB ? T`Messaggio copiato, con il testo da esaminare: incollalo nella tua AI, poi riporta qui la risposta.` : T`Messaggio copiato: incollalo nella tua AI. I passaggi compariranno da soli sul documento; intanto puoi chiudere e continuare a leggere.`);
}
/** Il testo della richiesta in corso, se il documento è ancora lo stesso. */
async function testoChiesto() {
  const r = file?.richiesta;
  if (!r || r.sha256 !== q.info()?.sha256) return null;
  return [...(await q.righe().tutto()).testo].slice(r.da, r.a).join("");
}
async function copiaTutto() {
  const t = await testoChiesto();
  if (t == null) { stato(T`Il documento è cambiato: chiudi e chiedi di nuovo.`); return false; }
  return appunti(MESSAGGI[LINGUA].intero(file.richiesta, t));
}
const PERCHE = { citazione: T`citazione vuota o troppo lunga`, categoria: T`categoria non prevista`, assente: T`non è nel testo alla lettera`, ripetuta: T`compare più volte`, doppia: T`è già tra le proposte`, troppe: T`sono troppe` };
async function incolla() {
  const testo = await testoChiesto(), v = leggiRisposta($("chtesto").value);
  if (testo == null) return stato(T`Il documento è cambiato: chiudi e chiedi di nuovo.`);
  if (!v) return stato(T`Non riconosco la risposta: copiala tutta, comprese le parentesi graffe.`);
  const { buone, scartate } = verifica(v, file.richiesta.categorie, testo, file.proposte);
  $("chtesto").value = scartate.length ? $("chtesto").value : "";
  try { await scrivi({ proposte: Object.fromEntries(buone.map(p => [nuovoId("pa"), p])), finita: Date.now() }, true); } catch (e) { return stato(tr(e)); }
  if (!scartate.length) { if ($("chiedi").open) $("chiedi").close(); return; }
  stato([buone.length ? conta(buone.length, T`1 passaggio segnato.`, T`${buone.length} passaggi segnati.`) : T`Nessun passaggio segnato.`, conta(scartate.length, T`1 non accolto:`, T`${scartate.length} non accolti:`)].join(" "));
  $("chscarta").replaceChildren(...scartate.map(s => crea("li", "", `«${s.citazione || "…"}»: ${PERCHE[s.perche]}`)));
}
async function ritira() { try { await scrivi({ richiesta: null, finita: null }); } catch (e) { q.toast(e, { err: true }); } }

// ------------------------------------------------------------ nel pannello
/** La riga con il comando o con ciò che si aspetta, poi le proposte. */
export function comando() {
  const x = crea("div", "chiedi"), b = (t, f, cls = "bordo") => { const b = crea("button", cls, t); b.onclick = f; x.append(b); return b; };
  if (!q.si()) return null;
  const r = file?.richiesta, l = elenco();
  if (r && !file.finita) {
    x.append(crea("span", "hint", l.length ? T`La tua AI sta ancora leggendo.` : T`Aspetto la tua AI.`));
    b(T`Messaggio…`, () => { passo(true); stato(""); $("chiedi").showModal(); }); b(T`Ritira`, ritira);
  } else b(T`Chiedi alla tua AI`, () => q.chiedi(null)).title = T`La tua AI cerca in tutto il documento gap, limitazioni e le altre categorie. Per una parte sola, prima selezionala`;
  if (r && file.finita && !l.length) queueMicrotask(ritira); // ha finito e non c'è più nulla da decidere: il testo non resta sul disco
  return x;
}
export function schede(filtro) {
  const tutte = elenco(), l = tutte.filter(p => !filtro || p.categoria === filtro);
  if (!l.length) return [];
  const testa = crea("div", "propostet"), b = (dove, t, f, cls = "bordo") => { const b = crea("button", cls, t); b.onclick = ev => { ev.stopPropagation(); f(); }; dove.append(b); return b; };
  testa.append(crea("b", "", T`Proposte · ${l.length}`));
  const trovate = l.filter(p => p.posto).map(p => p.id);
  if (trovate.length > 1) b(testa, T`Accetta tutte`, () => q.accetta(trovate));
  if (l.length > 1) b(testa, T`Scarta tutte`, () => scarta(l.map(p => p.id)));
  return [testa, ...l.map(p => {
    const c = categoriaDi(p, q.schema(), {}), x = crea("article", "evi proposta"), h = crea("header"), z = crea("div", "azioni");
    x.dataset.proposta = p.id; x.style.setProperty("--c", c.colore);
    h.append(crea("b", "", c.nome), crea("span", "", p.posto ? q.dove(p.posto) : "")); x.append(h);
    if (p.parafrasi) x.append(crea("p", "par", p.parafrasi));
    x.append(crea("p", "cit", p.citazione));
    if (p.motivo) x.append(crea("p", "tag", T`Perché: ${p.motivo}`));
    if (!p.posto) x.append(crea("p", "warn", T`Questo passaggio non si ritrova nella versione aperta del documento`));
    else if (q.gia(p)) x.append(crea("p", "warn", T`Hai già un'evidenza qui, con la stessa categoria`));
    if (p.posto) { b(z, T`Accetta`, () => q.accetta([p.id]), "primary"); b(z, T`Cambia…`, () => q.cambia(p.id)); }
    b(z, T`Scarta`, () => scarta([p.id]));
    x.append(z);
    if (p.posto) x.onclick = () => { if (!getSelection().toString()) q.vai(p.posto.posizioni); };
    return x;
  })];
}
async function scarta(ids) {
  const voci = copia(ids);
  try { await togli(ids); } catch (e) { return q.toast(e, { err: true }); }
  q.toast(conta(ids.length, T`Proposta scartata`, T`${ids.length} proposte scartate`), { button: "Annulla", run: () => rimetti(voci).catch(e => q.toast(e, { err: true })) });
}

export function avvia(contesto) {
  q = contesto;
  $("chsi").onclick = chiedi; $("chtutto").onclick = async () => { if (await copiaTutto()) stato(T`Messaggio copiato, con il testo da esaminare: incollalo nella tua AI, poi riporta qui la risposta.`); };
  $("chleggi").onclick = incolla;
  $("chman").querySelector("summary").hidden = WEB;
  // Le proposte dell'AI collegata arrivano da un altro programma: si guarda il file finché si aspetta qualcosa.
  if (!WEB) setInterval(() => { const d = q.doc(); if (d && file?.richiesta && !file.finita && q.si() && !document.hidden) rileggi(d.path); }, 1200);
}
