// Note e codifica: si seleziona un passaggio e lo si salva con la sua provenienza.
// «note»: un testo e, se si vuole, un'etichetta. «codifica»: il documento fa parte di un progetto di ricerca, e il passaggio ha una categoria.
// I dati stanno in evidenze.js, le righe in righe.js; qui ci sono riquadro, pannello, evidenziazioni e salvataggio.
import { S, ricorda } from "./stato.js";
import { T, tr } from "./testi.js";
import * as archivio from "./archivio.js";
import * as finestraSchema from "./schema.js";
import * as esportazione from "./esportazione.js";
import { R } from "./archivio.js";
import { APPLE, tastoElimina } from "./sistema.js";
import { COSE, Cronometro, durata, riepilogo } from "./tempo.js";
import { elenco, nomeIdea, scriviIdea } from "./idee.js";
import * as ai from "./chiedi.js";
import { provenienza } from "./proposte.js";
import { METODO, colloca as trovaRighe, perDocumento, ritrova, testoNumerato } from "./righe.js";
import { oneLine, legature, norm } from "./testo.js";
import { aggiornaSchema, bibliografia, categoriaDi, chiaveSchema, codiceDi, conteggio, eliminazione, FINITI, NEUTRA, nuovoId, ordinate, originaria, soltanto, STATI, statoDi, TINTE, titoloSezione } from "./evidenze.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);

let q;                 // ciò che serve dal resto dell'app: vedi avvia()
let accesa = "";          // "", "note" o "codifica"
let dati = {};         // il file delle evidenze del documento aperto
let info = null;       // { sha256, pagine }: impronte del documento aperto
let righe = null;      // righe canoniche del documento aperto
let errore = "";       // perché le evidenze di questo documento non si possono usare
let attivo = null;     // evidenza scelta nell'elenco
let aperta = null;     // riquadro: { id } di un'evidenza, o { presa } di una selezione; con `categoria` si può salvare
let filtro = null, cercato = "";
let spostate = new Map(); // evidenze di una versione precedente del documento: dove si trovano adesso, o null
let caricamento = Promise.resolve();
export const attiva = () => !!accesa;
export const codifica = () => accesa === "codifica";
/** C'è qualcosa di scritto o scelto che un clic altrove deve salvare. */
export const inCorso = () => !!aperta;

const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const qui = () => q.doc()?.path;
/** Il progetto per cui si codifica; null mentre si prendono note, anche se il documento fa parte di un progetto. */
const progetto = () => codifica() ? archivio.progetti.get(q.codificaDi(qui())) ?? null : null;
const schema = () => progetto()?.schema ?? (codifica() ? R().schema : archivio.etichette());
const categoria = e => categoriaDi(e, schema(), dati);
/** Ciò che conta adesso: le evidenze del progetto per cui si codifica o, nelle Note, ciò che non è di nessun progetto. */
const mie = () => ordinate(soltanto(dati, archivio.mia(qui(), progetto())));
const pid = () => archivio.pidDi(progetto());
const stato = quante => statoDi(dati, pid(), { aperto: true, quante, fermo: !!archivio.congelata(progetto()) });
/** Se la codifica non si può cambiare lo dice, e basta. */
function bloccata() { const m = codifica() && archivio.fermoDi(progetto()); if (m) q.toast(m, { err: true }); return !!m; }
export const NOMI_STATO = { nuovo: T`Non iniziato`, lettura: T`In lettura`, codifica: T`In codifica`, verificare: T`Da verificare`, completato: T`Completato`, vuoto: T`Completato senza evidenze`, congelato: T`Congelato` };

/** `come`: "" (spenta), "note" o "codifica". */
export async function usa(come) {
  if (come === accesa) { if (come) carica(); return true; }
  if (aperta && !(await salva())) return false;
  chiudiTempo();
  accesa = come; attivo = filtro = null; $("rq").value = cercato = "";
  document.body.classList.toggle("ricerca", !!come); document.body.classList.toggle("connote", come === "note"); document.body.classList.toggle("codifica", come === "codifica");
  $("ricercap").hidden = !come; $("ricercap").classList.remove("aperto");
  const che = come === "note" ? T`Cerca in queste note` : T`Cerca nelle evidenze`; $("rq").placeholder = che; $("rq").setAttribute("aria-label", che);
  if (come) { R(); ricorda(); carica(); }
  disegna(); q.layout();
  return true;
}

// ------------------------------------------------------------ documento
/** Il documento a schermo è cambiato (o non c'è più): si dimentica tutto, e si ricarica quando serve. */
export function cambiato() {
  chiudiTempo(); chiudi(); dati = {}; info = righe = null; errore = ""; attivo = filtro = null; spostate = new Map(); titoli = null;
  $("rq").value = cercato = ""; ai.cambiato(null);
}
function carica() {
  const d = q.doc(), pdf = q.pdf();
  if (!d || !pdf) return caricamento;
  nelProgetto(d).catch(() => {});
  if (righe) return caricamento;
  const mio = righe = perDocumento(pdf, q.margini());
  return caricamento = (async () => {
    try {
      const r = await invoke("load_research", { path: d.path, impronta: d.impronta });
      if (righe !== mio) return;
      dati = r.dati; info = { sha256: r.sha256, pagine: r.pagine }; archivio.ricevi(d.path, dati);
    } catch (e) { if (righe === mio) { errore = tr(e); disegna(); } return; }
    disegna(); q.layout();
    const t = await mio.tutto();
    if (righe !== mio) return;
    const v = dati.documento?.versioni?.[info.sha256];
    if (codifica() && v && v.metodo === METODO && v.righe_sha256 !== t.sha256) q.toast("Le righe di questo documento non coincidono con quelle usate per le evidenze già raccolte: il Word è stato impaginato in modo diverso. Le nuove evidenze saranno segnate da verificare.", { err: true });
    await Promise.all([riaggancia(mio), ai.cambiato(d.path)]);
    if (righe === mio) { disegna(); q.layout(); riprendi(); }
  })();
}
/** Se il documento è cambiato, le evidenze restano legate alla versione letta; qui si cerca dove sono finite per mostrarle. */
async function riaggancia(mio) {
  for (const [id, e] of Object.entries(dati.evidenze ?? {})) if (e.versione !== info.sha256) {
    const r = e.citazione ? await ritrova(mio, e) : null;
    if (righe !== mio) return;
    spostate.set(id, r);
  }
}
/** Il progetto ricorda che il documento è stato aperto. */
async function nelProgetto(d) {
  const p = progetto(), k = archivio.chiaveDi(p, d.path);
  if (k && !p.documenti[k].aperto) await archivio.salvaProgetto(p.id, { documenti: { [k]: { aperto: new Date().toISOString() } } }, { data: false });
}
/** Le evidenze di questo documento sono cambiate dal dataset o da una finestra, o è cambiato il progetto. */
function altrove(cambi) {
  if (!q.doc()) return;
  const mio = cambi?.find(c => c[0] === qui()) ?? (!cambi?.length && info && archivio.datiDi(qui()) ? [qui(), archivio.datiDi(qui())] : null);
  if (mio) { dati = mio[1]; if (attivo && !dati.evidenze?.[attivo]) attivo = null; }
  if (accesa && (mio || !cambi?.length)) { if (aperta) chip(); disegna(); q.layout(); }
}
/** Dove mostrare un'evidenza in questa versione del documento; vuoto se non si ritrova. */
const luogo = e => e.versione === info?.sha256 ? e.posizioni : spostate.get(e.id)?.posizioni ?? [];

async function scrivi(cambi) {
  const d = q.doc();
  const r = await invoke("save_research", { path: d.path, impronta: d.impronta, cambi: archivio.prepara(d.path, cambi, dati, progetto()) });
  archivio.ricevi(d.path, r);
  if (q.doc() !== d) return;
  dati = r; disegna(); q.layout();
}
/** Un cambiamento che si può annullare. Restituisce false, senza perdere nulla di ciò che è scritto, se il file non si salva. */
async function registra(k, cambi, inverso, altro) {
  const { path } = q.doc();
  try { await scrivi(cambi); } catch (e) { q.toast(e, { err: true }); return false; }
  nellaStoria(path, { k, cambi, inverso, ...altro });
  return true;
}
function nellaStoria(path, op) {
  const h = storia(path);
  h.u.push(op); h.r = [];
  if (h.u.length > 100) h.u.shift();
  ricorda(); q.drawHist();
}
/** Una modifica agli appunti (nei dati: idee) può toccare più documenti: si annulla tutta insieme. */
export async function registraIdee(ops) {
  if (!ops.length) return;
  ops = ops.map(o => ({ ...o, progetto: progetto()?.id ?? null }));
  await archivio.applica(ops);
  nellaStoria(qui(), { k: "idee", ops });
}
/** Note e codifica di uno stesso documento si annullano ognuna per conto suo: la storia di un progetto sta in `p`. */
export function storia(path = q.doc()?.path) {
  const h = (S.storiaRicerca ??= {})[path] ??= { u: [], r: [] }, p = progetto();
  return p ? (h.p ??= {})[p.id] ??= { u: [], r: [] } : h;
}
const COSA_NOTA = { nuova: T`nuova nota`, modifica: T`modifica alla nota`, elimina: T`nota eliminata`, idee: T`testo della nota` };
export const cosa = op => (!codifica() && COSA_NOTA[op.k]) || COSA[op.k];
export const COSA = { nuova: T`nuova evidenza`, modifica: T`modifica all'evidenza`, elimina: T`evidenza eliminata`, dati: T`dati del documento`, idee: T`appunti del passaggio`, stato: T`stato del documento`, proposte: T`proposte accettate` };
let annullando = false;
export async function annulla(indietro) {
  if (!q.doc() || annullando || errore) return;
  const h = storia(), da = indietro ? h.u : h.r, a = indietro ? h.r : h.u, op = da.at(-1);
  if (!op) return q.toast(indietro ? "Niente da annullare" : "Niente da ripetere");
  annullando = true;
  try {
    await caricamento;
    if (op.ops) await archivio.applica(op.ops, indietro ? "inverso" : "cambi"); else await scrivi(indietro ? op.inverso : op.cambi);
    if (op.proposte) await (indietro ? ai.rimetti(op.proposte) : ai.togli(Object.keys(op.proposte)));
    da.pop(); a.push(op);
    q.toast(indietro ? T`Annullato: ${cosa(op)}` : T`Ripetuto: ${cosa(op)}`, { breve: true });
  } catch (e) { q.toast(e, { err: true }); }
  finally { annullando = false; ricorda(); q.drawHist(); }
}

// ------------------------------------------------------------ che cosa si sa di un passaggio
let titoli = null; // titoli di sezione riconosciuti nel testo, per i documenti senza indice
async function sezioneDi(presa, primaRiga) {
  const indice = q.outline();
  if (indice.length) {
    const a = presa.aree[0], y = Math.max(...a.rett.map(r => r[3])), sopra = indice.filter(o => o.p < a.pagina || (o.p === a.pagina && o.y >= y - 4));
    // Alcuni editori mettono il titolo dell'articolo come unica voce, con le sezioni sotto.
    const base = indice.filter(o => !o.l).length === 1 && indice.some(o => o.l === 1) ? 1 : 0;
    const s = sopra.findLast(o => o.l === base), dopo = s ? sopra.slice(sopra.indexOf(s) + 1) : [];
    return { sezione: s?.t ?? "", sottosezione: dopo.at(-1)?.t ?? "" };
  }
  titoli ??= (await righe.tutto()).righe.map((r, i) => [i + 1, titoloSezione(r.testo)]).filter(t => t[1]);
  return { sezione: primaRiga ? titoli.findLast(t => t[0] <= primaRiga)?.[1] ?? "" : "", sottosezione: "" };
}
/** Metadati e versione del documento: si scrivono con la prima evidenza, poi solo se il file cambia. */
async function documento() {
  const d = q.doc(), vecchio = dati.documento ?? {}, versioni = vecchio.versioni ?? {}, t = await righe.tutto(), out = {};
  if (!vecchio.id) Object.assign(out, { id: nuovoId("do"), nome_originale: d.nome }, await leggiBibliografia());
  if (vecchio.nome !== d.nome) out.nome = d.nome;
  if (!versioni[info.sha256])
    out.versioni = { ...versioni, [info.sha256]: { n: Object.keys(versioni).length + 1, impronta: d.impronta, nome: d.nome, metodo: METODO, righe: t.righe.length, righe_sha256: t.sha256, pagine: q.pdf().numPages, ...info.pagine && { pagine_sha256: info.pagine }, dal: new Date().toISOString() } };
  return out;
}
async function leggiBibliografia() {
  const m = await q.pdf().getMetadata().catch(() => null), t = await righe.tutto(), di = n => t.righe.filter(r => r.p <= n).map(r => r.testo).join("\n");
  // Il DOI può stare nell'intestazione, che non ha righe numerate: per lui si legge la prima pagina intera.
  const prima = (await (await q.pdf().getPage(1)).getTextContent()).items.map(i => i.str + (i.hasEOL ? "\n" : "")).join("");
  return bibliografia({ info: m?.info, xmp: k => m?.metadata?.get(k), prime: prima + "\n" + di(2), prima });
}
/** Le righe di questo documento non sono quelle già usate, per esempio perché il Word è stato impaginato in modo diverso. */
async function righeDiverse() { const v = dati.documento?.versioni?.[info.sha256]; return v?.metodo === METODO && v.righe_sha256 !== (await righe.tutto()).sha256; }
/** Alle posizioni ritrovate nel testo si aggiunge il numero di pagina stampato, se il PDF lo dichiara. */
async function conEtichette(posizioni) {
  const etichette = await q.pdf().getPageLabels().catch(() => null);
  return posizioni.map(({ di, ...p }) => { const l = etichette?.[p.pagina - 1]; return { ...p, ...l && l !== String(p.pagina) && { etichetta: l } }; });
}
/** Selezione -> evidenza completa di provenienza, senza ancora la categoria. */
async function descrivi(presa) {
  const { righe: tutte, testo } = await righe.tutto(), segni = presa.contesto?.pezzi ?? [], citazione = oneLine(legature(presa.testo));
  const r = await trovaRighe(righe, segni, presa.testo), etichette = await q.pdf().getPageLabels().catch(() => null);
  const altre = await righeDiverse();
  const posizioni = presa.aree.map(a => {
    const p = r.posizioni.find(p => p.pagina === a.pagina), e = etichette?.[a.pagina - 1];
    return { pagina: a.pagina, ...e && e !== String(a.pagina) && { etichetta: e }, ...p && { riga_da: p.riga_da, riga_a: p.riga_a, doc_da: p.doc_da, doc_a: p.doc_a }, rett: a.rett };
  });
  const punti = r.da == null ? null : [...testo];
  return {
    citazione, citazione_grezza: presa.contesto?.testo ?? "",
    prima: punti ? oneLine(punti.slice(Math.max(0, r.da - 250), r.da).join("")) : presa.prima, dopo: punti ? oneLine(punti.slice(r.a, r.a + 250).join("")) : presa.dopo,
    posizioni, ...r.da != null && { testo_da: r.da, testo_a: r.a },
    esito: altre && r.esito === "esatta" ? "verificare" : r.esito, ...(altre || r.motivo) && { motivo: r.motivo || "impaginazione" },
    ...await sezioneDi(presa, tutte.length ? r.posizioni[0]?.doc_da : 0),
  };
}
/** Un passaggio ritrovato dalla citazione dell'AI -> evidenza: ogni parola viene dal documento, non dalla risposta. */
async function descriviProposta({ posto }) {
  const t = await righe.tutto(), punti = t.punti ??= [...t.testo], pezzo = (a, b) => punti.slice(Math.max(0, a), b).join(""), altre = await righeDiverse(), grezza = pezzo(posto.da, posto.a);
  return { citazione: oneLine(legature(grezza)), citazione_grezza: grezza, prima: oneLine(pezzo(posto.da - 250, posto.da)), dopo: oneLine(pezzo(posto.a, posto.a + 250)),
    posizioni: await conEtichette(posto.posizioni), testo_da: posto.da, testo_a: posto.a, esito: altre ? "verificare" : "esatta", ...altre && { motivo: "impaginazione" },
    ...await sezioneDi({ aree: posto.posizioni }, posto.posizioni[0].doc_da) };
}
const MOTIVI = {
  non_contigue: T`Righe da verificare: la selezione salta alcune righe`, fuori_testo: T`Righe da verificare: comprende intestazioni o numeri di pagina`,
  testo_diverso: T`Righe da verificare: il testo non coincide con quello estratto`, impaginazione: T`Righe da verificare: il documento è impaginato in modo diverso`,
  senza_testo: T`Senza testo: è un'area o una scansione. Per avere citazione e righe serve l'OCR`,
};

// ------------------------------------------------------------ riquadro: categorie, poi scheda
/** Una selezione è pronta. `tieni`: resta selezionata, perché col dito si può ancora regolare. */
export function prendi(presa, { tieni = false } = {}) {
  if (errore) return q.toast(errore, { err: true });
  if (bloccata()) return; // il testo resta selezionato: si può copiare
  if (!tieni) getSelection().removeAllRanges();
  aperta = { presa, tieni, categoria: null, ...!codifica() && { scheda: true, tieni: false } };
  mostraRiquadro(); q.traduci(presa);
}
/** Col dito: la barra segue la selezione finché la si regola, e sparisce con lei. */
export function tocco(presa) {
  if (aperta && !aperta.tieni) return;
  if (presa) prendi(presa, { tieni: true }); else if (aperta) chiudi();
}
const CAMPI = { parafrasi: "codpar", interpretazione: "codint", attribuzione: "codatt", note: "codnote", sezione: "codsez", sottosezione: "codsot", citazione_corretta: "codcor" };
function mostraRiquadro(testi) {
  const e = aperta.id && dati.evidenze[aperta.id], scheda = !!(aperta.id || aperta.scheda), nota = !codifica();
  $("codifica").hidden = false; $("codcorpo").hidden = !scheda; $("codifica").classList.toggle("scheda", scheda); $("codifica").classList.toggle("nota", nota); $("codifica").setAttribute("aria-label", nota ? T`La tua nota` : T`Evidenza`);
  for (const [k, id] of Object.entries(CAMPI)) $(id).value = testi?.[k] ?? e?.[k] ?? "";
  const v = testi ?? e ?? {};
  $("codtag").value = (v.tag || []).join("; ");
  campiInPiu(v.campi || {}); sottocategorie(v.sottocategoria); appunto(e, testi);
  $("codaltro").open = Object.keys(CAMPI).some(k => !/^(parafrasi|sezione|sottosezione)$/.test(k) && $(CAMPI[k]).value) || !!$("codtag").value || !!schema().campi?.length;
  $("codel").hidden = !aperta.id;
  $("codove").textContent = e ? dove(e) : "";
  if (scheda && !e) { // sezione e righe compaiono appena note, senza far aspettare chi scrive
    const mia = aperta;
    mia.descritta ??= caricamento.then(() => descriviAperta(mia));
    mia.descritta.then(x => { if (aperta !== mia) return; $("codove").textContent = dove(x); for (const k of ["sezione", "sottosezione"]) if (!$(CAMPI[k]).value) $(CAMPI[k]).value = x[k]; }).catch(() => {});
  }
  $("codai").hidden = scheda || !aiSi() || !aperta.presa?.testo;
  chip(); q.layout();
  document.body.classList.toggle("scrive", scheda);
  if (scheda && !(q.tocco() && aperta.id)) $(nota ? "codapp" : "codpar").focus({ preventScroll: true });
  if (!q.stretto()) { const b = $("codifica").offsetTop + $("codifica").offsetHeight + 12 - (q.box.scrollTop + q.box.clientHeight); if (b > 0) q.box.scrollTop += b; }
}
/** I campi che l'utente ha aggiunto allo schema. */
function campiInPiu(valori) {
  $("codcampi").replaceChildren(...(schema().campi ?? []).map(c => {
    const l = crea("label", "", c.nome + " "), x = crea(c.scelte?.length ? "select" : "input");
    if (c.scelte?.length) x.append(...["", ...new Set([...c.scelte, valori[c.id]].filter(Boolean))].map(s => new Option(s, s)));
    x.dataset.campo = c.id; x.value = valori[c.id] ?? ""; x.autocomplete = "off"; l.append(x); return l;
  }));
}
function sottocategorie(scelta = "") {
  const l = schema().categorie.find(c => c.id === aperta.categoria)?.sotto ?? [], tutte = [...new Set([...l, scelta].filter(Boolean))];
  $("codsubl").hidden = !tutte.length;
  $("codsub").replaceChildren(...["", ...tutte].map(s => new Option(s, s))); $("codsub").value = scelta;
}
/** L'appunto del passaggio. Alla cattura si può riusarne uno già scritto; con più appunti si passa dalla loro finestra. */
function appunto(e, testi) {
  const suo = e?.idee.length === 1 || e && !codifica() ? dati.idee?.[e.idee[0]]?.testo ?? "" : "", scelta = testi?.idea ?? aperta.idea ?? "";
  $("codapp").value = testi?.appunto ?? suo; $("codideal").hidden = !!aperta.id || !codifica(); $("codappl").hidden = codifica() && e?.idee.length > 1;
  $("codapp").placeholder = codifica() ? T`Che cosa ti serve ricordare di questo passaggio` : T`Che cosa vuoi ricordare?`;
  if (aperta.id || !codifica()) { $("codidea").value = ""; return; }
  const l = elenco(mondo()).filter(i => i.testo).reverse(), qua = l.filter(i => i.passaggi.some(x => x.path === qui())), la = l.filter(i => !qua.includes(i)), voce = i => new Option(nomeIdea(i).slice(0, 90) || T`Area della pagina`, i.id);
  const gruppo = (nome, l) => { const g = crea("optgroup"); g.label = nome; g.append(...l.slice(0, 200).map(voce)); return g; };
  $("codidea").replaceChildren(new Option(T`Nuovo: lo scrivo qui sopra`, ""), ...qua.length ? [gruppo(T`Di questo documento`, qua)] : [], ...la.length ? [gruppo(T`Di altri documenti`, la)] : []);
  $("codidea").value = l.some(i => i.id === scelta) ? scelta : "";
  $("codideal").hidden = !l.length; $("codappl").hidden = !!$("codidea").value;
}
/** Le evidenze in gioco, comprese quelle di questo documento quando non fa parte del progetto. */
export function mondo() {
  const p = qui(), m = codifica() && archivio.mondo.has(p) ? archivio.mondoMio() : new Map();
  return m.set(p, soltanto(dati, archivio.mia(p, progetto())));
}
function chip(nuova) {
  const e = aperta?.id && dati.evidenze[aperta.id], l = [...schema().categorie], sua = e?.categoria && categoria(e);
  if (!codifica() && sua && !l.some(c => c.id === sua.id)) l.push(sua); // un'etichetta che non si offre più, ma questa nota ce l'ha
  $("codcat").setAttribute("aria-label", codifica() ? T`Categoria` : T`Etichetta`);
  $("codcat").replaceChildren(...codifica() ? [] : [crea("span", "hint", T`Etichetta, se ti serve`)], ...l.map(c => {
    const b = crea("button", "", c.nome);
    b.style.setProperty("--c", c.colore); b.dataset.id = c.id; b.setAttribute("aria-pressed", aperta?.categoria === c.id);
    if (c.definizione) b.title = c.definizione;
    if (c.tasto) { b.append(crea("kbd", "", c.tasto)); b.setAttribute("aria-keyshortcuts", "Alt+" + c.tasto); }
    return b;
  }));
  if (!codifica()) return $("codcat").append(nuova ? campoEtichetta() : piuEtichetta());
  if (!$("codcat").firstChild) $("codcat").append(crea("span", "hint", T`Lo schema non ha categorie: aggiungine una da «Categorie»`));
}
function piuEtichetta() { const b = crea("button", "piu", T`+ Nuova`); b.title = T`Aggiungi un'etichetta tua`; b.onclick = e => { e.stopPropagation(); chip(true); $("codcat").querySelector("input").focus(); }; return b; }
function campoEtichetta() {
  const x = crea("input"); x.placeholder = T`Nome dell'etichetta`; x.setAttribute("aria-label", x.placeholder); x.maxLength = 40; x.autocomplete = "off"; x.spellcheck = false;
  x.onkeydown = e => {
    if (e.isComposing || e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault(); e.stopPropagation();
    const nome = x.value.trim(); if (e.key === "Enter" && nome) aperta.categoria = nuovaEtichetta(nome);
    chip(); tieniBozza(); $("codapp").focus();
  };
  return x;
}
/** Aggiunge un'etichetta all'elenco, o ritrova quella che si chiama già così. */
export function nuovaEtichetta(nome) {
  const s = archivio.etichette(), gia = s.categorie.find(c => c.nome.toLowerCase() === nome.toLowerCase());
  if (gia) return gia.id;
  const c = { id: nuovoId("ca"), nome, codice: codiceDi(nome), definizione: "", colore: TINTE.find(t => !s.categorie.some(x => x.colore === t)) ?? NEUTRA, tasto: "" };
  R().etichette = aggiornaSchema(s, [...s.categorie, c]); ricorda();
  return c.id;
}
function scegli(id) {
  if (!codifica()) { aperta.categoria = aperta.categoria === id ? null : id; chip(); q.layout(); tieniBozza(); return; } // l'etichetta è facoltativa: un secondo clic la toglie
  const testi = { ...valori(), sottocategoria: aperta.categoria === id ? $("codsub").value : "" };
  aperta.categoria = id;
  if (aperta.tieni) { aperta.tieni = false; getSelection().removeAllRanges(); }
  const gia = aperta.id || aperta.scheda;
  aperta.scheda = true;
  mostraRiquadro(gia ? testi : null); tieniBozza();
}
function valori() {
  if (!codifica()) return { idea: "", appunto: $("codapp").value.trim() };
  const campi = Object.fromEntries([...$("codcampi").querySelectorAll("[data-campo]")].map(x => [x.dataset.campo, x.value.trim()]).filter(x => x[1])), tag = etichette($("codtag").value);
  return { ...Object.fromEntries(Object.entries(CAMPI).map(([k, id]) => [k, $(id).value.trim()])), sottocategoria: $("codsubl").hidden ? "" : $("codsub").value, tag: tag.length ? tag : "", campi: Object.keys(campi).length ? campi : "", idea: aperta?.id ? "" : $("codidea").value, appunto: $("codappl").hidden ? "" : $("codapp").value.trim() };
}
export const etichette = s => [...new Set(s.split(/[;\n]/).map(x => x.trim()).filter(Boolean))];
/** Ciò che si sta scrivendo sopravvive anche a un blocco del PC. */
function tieniBozza() {
  const p = q.doc()?.path;
  S.bozzaRicerca = p && aperta?.scheda ? { path: p, progetto: progetto()?.id ?? null, sha256: info?.sha256, id: aperta.id, presa: aperta.presa, proposta: aperta.proposta, categoria: aperta.categoria, testi: valori() } : null;
  ricorda();
}
function riprendi() {
  const b = S.bozzaRicerca;
  if (!b || aperta || b.progetto !== undefined && b.progetto !== (progetto()?.id ?? null) || b.path !== q.doc().path || b.sha256 !== info.sha256 || (b.id && !dati.evidenze?.[b.id]) || (b.proposta && !ai.proposta(b.proposta)?.posto)) return;
  aperta = { id: b.id, presa: b.presa, proposta: b.proposta, categoria: b.categoria, scheda: true };
  vai(b.id, b.presa?.aree); mostraRiquadro(b.testi);
}
function chiudi() {
  if (!aperta) return; // una bozza rimasta da una chiusura improvvisa aspetta riprendi()
  aperta = null; q.traduci(null);
  $("codifica").hidden = true; document.body.classList.remove("scrive");
  if (S.bozzaRicerca) { S.bozzaRicerca = null; ricorda(); }
  if (accesa && q.doc()) q.layout();
}
/** Esc: chiude senza salvare; ciò che era scritto si può ancora riprendere. */
export function lascia() {
  if (!aperta) return;
  const a = aperta, testi = valori(), d = q.doc(), e = a.id ? dati.evidenze[a.id] : ai.proposta(a.proposta);
  const scritto = ["parafrasi", "interpretazione", "attribuzione", "note", "citazione_corretta", "tag", "campi"].some(k => testi[k] && !uguali(testi[k], e?.[k])) || !!testi.appunto && !(e?.idee ?? []).some(i => dati.idee?.[i]?.testo === testi.appunto);
  chiudi(); q.box.focus({ preventScroll: true });
  if (scritto) q.toast(codifica() ? "Evidenza non salvata" : "Nota non salvata", { button: "Recupera", run: () => { if (accesa && !aperta && q.doc() === d) { aperta = a; mostraRiquadro(testi); tieniBozza(); } } });
}

const uguali = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
let coda = Promise.resolve(true);
/** Salva il riquadro aperto, se c'è qualcosa da salvare. Una selezione senza categoria si lascia andare. `invio`: lo chiede l'utente. */
export function salva(invio = false) {
  if (!aperta) return coda;
  if (!codifica()) { if (!aperta.id && !invio && !aperta.categoria && !valori().appunto) { chiudi(); return coda; } } // selezionato e basta
  else if (aperta.categoria == null) {
    if (invio) { q.toast("Scegli prima una categoria"); return Promise.resolve(false); }
    if (aperta.scheda && Object.entries(valori()).some(([k, v]) => v && !/^sotto|^sezione|^idea/.test(k))) { q.toast("Scegli prima una categoria, o premi Esc per rinunciare"); return Promise.resolve(false); }
    chiudi(); return coda;
  }
  const a = aperta, { idea, appunto, ...testi } = valori(), p = !invio && ai.proposta(a.proposta);
  // Una proposta dell'AI soltanto guardata resta una proposta: accettarla è una scelta.
  if (p && !idea && !appunto && a.categoria === p.categoria && Object.entries(testi).every(([k, v]) => /^sezione|^sottosezione/.test(k) || uguali(v, p[k]))) { chiudi(); return coda; }
  a.idea = idea; a.appunto = appunto;
  if (!a.id) { const f = nuova(a, testi); chiudi(); return f; }
  const e = dati.evidenze[a.id], dopo = {}, prima = {};
  if (e) for (const [k, v] of Object.entries({ ...testi, categoria: a.categoria ?? "" })) if (!uguali(v, e[k])) { dopo[k] = v || null; prima[k] = e[k] ?? null; }
  const i = !$("codappl").hidden && (e?.idee.length === 1 || e && !codifica()) ? e.idee[0] : null, nota = i && appunto !== (dati.idee?.[i]?.testo ?? "");
  chiudi(); attivo = a.id;
  const annota = async () => { if (nota) await registraIdee(scriviIdea(await mondoDi(i), i, appunto)); return true; };
  if (!Object.keys(dopo).length) { if (nota) return accoda(annota, a, { ...testi, appunto }); disegna(); return coda; }
  if (dopo.categoria) { dopo.schema = chiaveSchema(schema()); prima.schema = e.schema; }
  return accoda(async () => await modifica(a.id, dopo, prima) && await annota(), a, { ...testi, appunto });
}
const accoda = (f, a, testi) => coda = coda.catch(() => {}).then(f).catch(e => { q.toast(e, { err: true }); return false; }).then(ok => {
  if (!ok && a && !aperta && accesa) { aperta = { ...a, scheda: true }; mostraRiquadro(testi); tieniBozza(); } // non salvata: torna nel riquadro
  return !!ok;
});
const schemaUsato = () => { const s = schema(), k = chiaveSchema(s); return dati.schemi?.[k] ? {} : { schemi: { [k]: s } }; };
const modifica = (id, dopo, prima) => {
  const e = dati.evidenze[id];
  if (!e) return true;
  return registra("modifica", { evidenze: { [id]: { ...dopo, modificata: new Date().toISOString() } }, ...schemaUsato() }, { evidenze: { [id]: { ...prima, modificata: e.modificata } } });
};
function nuova(a, testi) {
  const d = q.doc(), creata = new Date().toISOString();
  return accoda(async () => {
    await caricamento;
    if (errore) { q.toast(errore, { err: true }); return false; }
    if (q.doc() !== d) return true;
    const descritta = await (a.descritta ??= descriviAperta(a)), id = nuovoId("ev"), idea = a.idea || nuovoId("it"), cera = !!dati.idee?.[idea];
    const p = progetto();
    const doc = await documento();
    const e = { idee: [idea], ...p && { progetto: p.id }, ...descritta, ...a.categoria && { categoria: a.categoria, schema: chiaveSchema(schema()) }, versione: info.sha256, ricercatore: archivio.codice(p), stato: "coded", creata, modificata: creata };
    const prop = a.proposta && ai.proposta(a.proposta), copia = prop && ai.copia([prop.id]);
    if (prop) e.origine = provenienza(prop);
    for (const [k, v] of Object.entries(testi ?? {})) if (v || k in descritta && a.scheda) e[k] = v || descritta[k]; // la sezione può non essere ancora comparsa nel campo
    attivo = id;
    const ok = await registra("nuova", { documento: doc, ...a.categoria && schemaUsato(), ...!cera && { idee: { [idea]: voceIdea(idea) ?? { creata, ...a.appunto && { testo: a.appunto } } } }, evidenze: { [id]: e } }, { ...!cera && { idee: { [idea]: null } }, evidenze: { [id]: null } }, prop && { proposte: copia });
    if (ok && prop) await ai.togli([prop.id]);
    if (ok && p) archivio.segnaUltima(id);
    if (ok) { mostraScheda(id); if (q.stretto()) q.toast(p ? `${categoria(e).nome} · ${dove(e)}` : T`Nota salvata`, { breve: true }); }
    return ok;
  }, a, { ...testi, idea: a.idea, appunto: a.appunto });
}
const descriviAperta = a => a.proposta ? descriviProposta(ai.proposta(a.proposta)) : descrivi(a.presa);

// ------------------------------------------------------------ le proposte dell'AI: vedi chiedi.js
/** Nella codifica indipendente i suggerimenti influenzerebbero il giudizio: l'AI non si offre e le sue proposte non si vedono. */
const aiSi = () => codifica() && !!info && !errore && !!righe && !progetto()?.indipendente && !archivio.congelata(progetto());
const proposte = () => codifica() ? ai.elenco() : []; // tra le note non si vedono
/** Chiede all'AI sul testo appena selezionato o, senza, su tutto il documento. */
async function chiediAI(presa) {
  if (bloccata()) return;
  if (!presa) { if (await salva()) await ai.apri(null); return; }
  const r = await trovaRighe(righe, presa.contesto?.pezzi ?? [], presa.testo);
  if (r.da == null) return q.toast(MOTIVI.senza_testo, { err: true });
  chiudi(); getSelection().removeAllRanges();
  await ai.apri({ da: r.da, a: r.a, dove: dove({ posizioni: r.posizioni }) });
}
/** Più proposte insieme sono una sola operazione, che si annulla tutta insieme. */
async function accetta(ids) {
  if (!(await salva()) || bloccata()) return;
  await accoda(async () => {
    const d = q.doc(), l = ids.map(ai.proposta).filter(p => p?.posto), p = progetto(), creata = new Date().toISOString(), cambi = { documento: await documento(), ...schemaUsato(), idee: {}, evidenze: {} }, inverso = { idee: {}, evidenze: {} };
    for (const x of l) {
      const id = nuovoId("ev"), idea = nuovoId("it");
      cambi.idee[idea] = { creata }; inverso.idee[idea] = inverso.evidenze[id] = null;
      cambi.evidenze[id] = { idee: [idea], ...p && { progetto: p.id }, ...await descriviProposta(x), categoria: x.categoria, sottocategoria: x.sottocategoria ?? "", parafrasi: x.parafrasi ?? "", schema: chiaveSchema(schema()), versione: info.sha256, ricercatore: archivio.codice(p), stato: "coded", origine: provenienza(x), creata, modificata: creata };
    }
    if (!l.length || q.doc() !== d) return true;
    const copia = ai.copia(l.map(x => x.id));
    attivo = Object.keys(cambi.evidenze)[0];
    if (!(await registra("proposte", cambi, inverso, { proposte: copia }))) return false;
    await ai.togli(Object.keys(copia));
    if (l.length > 1) q.toast(T`${l.length} proposte accettate`, { button: "Annulla", run: () => annulla(true) });
    return true;
  });
}
/** La proposta nel riquadro, per cambiarla prima di tenerla. */
async function cambiaProposta(id) {
  if (!(await salva()) || bloccata()) return;
  const p = ai.proposta(id);
  if (!p?.posto) return;
  aperta = { proposta: id, categoria: p.categoria, scheda: true, presa: { testo: p.citazione, prima: "", dopo: "", aree: p.posto.posizioni } };
  $("ricercap").classList.remove("aperto");
  vai(null, p.posto.posizioni); mostraRiquadro({ parafrasi: p.parafrasi, sottocategoria: p.sottocategoria }); tieniBozza();
}
const voceIdea = i => [...archivio.mondo.values()].map(d => d.idee?.[i]).find(Boolean);
/** Lo stesso passaggio codificato un'altra volta: nasce con un'idea sua, pronta da cambiare. */
async function duplica(id) {
  await coda;
  if (bloccata()) return;
  const { id: _, ...e } = mie().find(x => x.id === id), nuovo = nuovoId("ev"), idea = nuovoId("it"), creata = new Date().toISOString();
  if (await registra("nuova", { idee: { [idea]: { creata } }, evidenze: { [nuovo]: { ...e, idee: [idea], creata, modificata: creata } } }, { idee: { [idea]: null }, evidenze: { [nuovo]: null } })) apri(nuovo);
}
async function togli(id) {
  await coda;
  if (!dati.evidenze?.[id] || bloccata()) return;
  const { cambi, inverso } = eliminazione(dati, id);
  if (attivo === id) attivo = null;
  if (await registra("elimina", cambi, inverso)) q.toast(codifica() ? "Evidenza eliminata" : "Nota eliminata", { button: "Annulla", run: () => annulla(true) });
}
/** La provenienza passa alla versione aperta del documento: quella di prima resta nella storia di Annulla e nell'elenco delle versioni. */
async function aggiornaPosto(id) {
  await coda;
  if (bloccata()) return;
  const e = dati.evidenze[id], r = spostate.get(id);
  if (!r) return;
  const doc = await documento();
  const dopo = { posizioni: await conEtichette(r.posizioni), testo_da: r.da, testo_a: r.a, versione: info.sha256, esito: "esatta", motivo: null };
  const prima = Object.fromEntries(Object.keys(dopo).map(k => [k, e[k] ?? null]));
  await registra("modifica", { documento: doc, evidenze: { [id]: { ...dopo, modificata: new Date().toISOString() } } }, { evidenze: { [id]: { ...prima, modificata: e.modificata } } });
}

// ------------------------------------------------------------ evidenziazioni e righe sulla pagina
const intervallo = (a, b, una, piu) => a === b ? una(a) : piu(a, b);
/** «p. 4, righe 18–21», per ogni pagina toccata. */
function dove(e) {
  const doc = R().righe === "documento", nota = !codifica(); // in una nota la pagina basta
  return e.posizioni.map(p => (p.etichetta ? T`p. ${p.pagina} (${p.etichetta})` : T`p. ${p.pagina}`) + (p.riga_da && !nota ? ", " + intervallo(doc ? p.doc_da : p.riga_da, doc ? p.doc_a : p.riga_a, a => T`riga ${a}`, (a, b) => T`righe ${a}–${b}`) : "")).join(" · ");
}
const vicine = () => new Set([...q.viewer.getCachedPageViews()].map(v => v.id));
function segno(r, colore, cls = "") {
  const m = crea("div", "mark " + cls);
  m.style.cssText = `--c:${colore};left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
  return m;
}
/** Ciò che la modalità disegna sopra le pagine: chiamata a ogni nuovo disegno. */
export function segni() {
  const qui = vicine(), out = numeri(qui);
  for (const e of mie()) {
    if (e.id === aperta?.id) continue;
    const aree = luogo(e).filter(p => qui.has(p.pagina));
    for (const r of q.screenRects({ aree })) { const m = segno(r, categoria(e).colore, `${e.citazione ? "" : "area"} ${e.id === attivo ? "on" : ""}`); m.dataset.ev = e.id; out.push(m); }
  }
  for (const p of proposte()) if (p.posto && p.id !== aperta?.proposta) {
    for (const r of q.screenRects({ aree: p.posto.posizioni.filter(x => qui.has(x.pagina)) })) { const m = segno(r, categoria(p).colore, "proposta"); m.dataset.proposta = p.id; out.push(m); }
  }
  if (aperta && !aperta.tieni) {
    const e = aperta.id && dati.evidenze[aperta.id], c = schema().categorie.find(c => c.id === aperta.categoria)?.colore ?? (e ? categoria(e).colore : "#a5b4cc");
    out.push(...q.screenRects({ aree: aree() }).map(r => segno(r, c, `on ${(aperta.presa ?? e)?.testo || e?.citazione ? "" : "area"}`)));
  }
  return out;
}
const aree = () => aperta.presa?.aree ?? luogo({ id: aperta.id, ...dati.evidenze[aperta.id] });
function numeri(qui) {
  const come = codifica() ? R().righe : "nessuno", out = [];
  if (come === "nessuno" || !righe) return out;
  for (const p of qui) {
    const g = righe.pronte.get(p), b = q.pageBox(p);
    if (!g || (come === "documento" && !primaDi.has(righe))) { aspetta(p, come); continue; }
    const k = b.w / g.v.width, base = come === "documento" ? primaDi.get(righe)[p] : 0;
    for (const [i, r] of g.righe.entries()) if (!r.verso) {
      const n = crea("span", "nriga", base + i + 1);
      n.style.cssText = `left:${b.x + (r.x - 3) * k}px;top:${b.y + (r.y - r.h * .35) * k}px;font-size:${Math.max(6, 5.6 * k)}px`;
      out.push(n);
    }
  }
  return out;
}
const primaDi = new WeakMap(); // righe di un documento -> quante ne precedono ogni pagina
function aspetta(p, come) {
  const r = righe, attese = r.attese ??= new Map(), k = come === "documento" ? 0 : p;
  if (!attese.has(k)) attese.set(k, (k ? r.pagina(p) : r.tutto().then(t => { primaDi.set(r, t.primaDi); })).then(() => { if (righe === r && accesa) q.layout(); }));
}

/** Tutto ciò che sta nei file, anche di altri progetti: serve a chi modifica le idee, per non lasciarne di orfane. */
export const mondoIntero = () => codifica() && archivio.mondo.has(qui()) ? archivio.mondo : new Map([[qui(), dati]]);
/** Dove cambiare il testo di un appunto. Una nota unita ad altre vale anche in documenti che ora non sono aperti: si leggono qui. */
async function mondoDi(i) {
  if (codifica() || !dati.idee?.[i]?.unite) return mondoIntero();
  const l = (S.studiati ?? []).filter(p => archivio.uguale(p) !== archivio.uguale(qui())), r = l.length ? await invoke("read_research", { paths: l }) : [];
  return new Map([[qui(), dati], ...l.map((p, n) => [p, r[n].dati]).filter(x => x[1]?.idee?.[i])]);
}
/** Dal dataset: porta al passaggio, appena il documento è pronto. */
export async function mostra(id) {
  await caricamento;
  if (!dati.evidenze?.[id]) return;
  attivo = id; disegna(); q.layout(); mostraScheda(id); vai(id);
}

/** Un passaggio di un'altra codifica: si mostra dov'è, senza aggiungerlo alle proprie evidenze. */
export async function indica(e) {
  await caricamento;
  if (!info || !righe) return;
  const certo = e.versione === info.sha256 && e.posizioni.length && e.posizioni.every(p => p.rett?.length), aree = certo ? e.posizioni : e.citazione ? (await ritrova(righe, e))?.posizioni : null;
  if (!aree) return q.toast("Questa citazione non si trova alla lettera nel documento", { err: true });
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); vai(null, aree);
}

/** Il riquadro sta sotto il passaggio, dentro la finestra; sul telefono lo mette in basso lo stile. */
export function colloca() {
  if (!aperta) return;
  const l = q.screenRects({ aree: aree() }).at(-1), c = $("codifica"), b = q.box;
  if (!l) return;
  c.style.left = Math.max(b.scrollLeft + 8, Math.min(l.x, b.scrollLeft + b.clientWidth - c.offsetWidth - 14)) + "px";
  c.style.top = l.y + l.h + (aperta.tieni ? 44 : 8) + "px"; // col dito, sotto le maniglie della selezione
}
/** Porta al passaggio originale e lo fa lampeggiare. */
function vai(id, dovunque) {
  const e = id && dati.evidenze?.[id], a = dovunque ?? (e ? luogo({ id, ...e }) : []), r = q.screenRects({ aree: a })[0], b = q.box;
  if (!r) return e && q.toast("Questo passaggio non si ritrova nella versione aperta del documento", { err: true });
  if (r.y < b.scrollTop + 40 || r.y > b.scrollTop + b.clientHeight - 200) b.scrollTop = Math.max(0, r.y - b.clientHeight * .3);
  if (r.x < b.scrollLeft || r.x > b.scrollLeft + b.clientWidth) b.scrollLeft = Math.max(0, r.x - 40);
  // La pagina può doversi ancora disegnare: si lampeggia sopra, con un segno a parte.
  for (const x of q.screenRects({ aree: a })) { const m = crea("div", "lampo"); m.style.cssText = `left:${x.x - 3}px;top:${x.y - 3}px;width:${x.w + 6}px;height:${x.h + 6}px`; $("overlay").append(m); m.onanimationend = () => m.remove(); setTimeout(() => m.remove(), 2000); }
}
/** L'evidenza sotto il mouse: tra più d'una, la più breve. */
export function sotto(x, y) {
  const qui = vicine();
  const cerca = (l, aree) => l.filter(e => q.screenRects({ aree: aree(e).filter(p => qui.has(p.pagina)) }).some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h))
    .sort((a, b) => a.citazione.length - b.citazione.length)[0]?.id;
  return cerca(mie(), luogo) ?? cerca(proposte(), p => p.posto?.posizioni ?? []);
}
export async function apri(id) {
  if (ai.proposta(id)) return cambiaProposta(id);
  if (aperta?.id === id || !(await salva())) return;
  const e = dati.evidenze?.[id];
  if (!e || bloccata()) return;
  attivo = id; aperta = { id, categoria: e.categoria, scheda: true };
  if (!luogo({ id, ...e }).length) { aperta = null; q.toast("Questo passaggio non si ritrova nella versione aperta del documento", { err: true }); return disegna(); }
  $("ricercap").classList.remove("aperto");
  vai(id); disegna(); mostraRiquadro(); tieniBozza();
  q.traduci({ prima: e.prima ?? "", testo: e.citazione ?? "", dopo: e.dopo ?? "", aree: [] });
}

// ------------------------------------------------------------ pannello
const visibili = () => {
  const k = norm(cercato).out;
  return mie().filter(e => (!filtro || e.categoria === filtro) && (!k || norm([e.citazione, e.citazione_corretta, e.parafrasi, e.interpretazione, e.note, e.sezione, ...e.tag ?? [], ...e.idee.map(i => dati.idee?.[i]?.testo), categoria(e).nome].join("\n")).out.includes(k)));
};
const conta = (n, uno, tanti) => n === 1 ? uno : tanti;
function disegna() {
  if (!accesa) return;
  const tutte = mie(), l = visibili(), nota = !codifica();
  $("rtot").textContent = nota ? T`Note di questo documento` : conta(tutte.length, T`1 passaggio salvato`, T`${tutte.length} passaggi salvati`);
  $("noteb").textContent = tutte.length ? T`Elenco · ${tutte.length}` : T`Elenco`;
  // Le categorie dello schema e quelle, tolte dallo schema, che questo documento usa ancora.
  const cat = [...schema().categorie], quante = new Map();
  for (const e of tutte) if (e.categoria) { quante.set(e.categoria, (quante.get(e.categoria) ?? 0) + 1); if (!cat.some(c => c.id === e.categoria)) cat.push(categoria(e)); }
  if (filtro && !cat.some(c => c.id === filtro)) filtro = null;
  $("rconta").replaceChildren(...cat.filter(c => quante.has(c.id)).map(c => {
    const b = crea("button", "", c.nome); b.style.setProperty("--c", c.colore); b.append(crea("b", "", quante.get(c.id)));
    b.setAttribute("aria-pressed", filtro === c.id); b.title = nota ? T`Mostra solo questa etichetta` : T`Mostra solo questa categoria`;
    b.onclick = () => { filtro = filtro === c.id ? null : c.id; disegna(); };
    return b;
  }));
  $("rq").hidden = nota ? tutte.length < 4 : !tutte.length;
  disegnaProgetto(tutte);
  $("rai").replaceChildren(...[aiSi() && ai.comando()].filter(Boolean));
  const proposte = nota ? [] : ai.schede(filtro);
  const perIdea = new Map(); for (const e of tutte) for (const i of e.idee) perIdea.set(i, [...perIdea.get(i) ?? [], e]);
  $("rlista").replaceChildren(...errore ? [crea("p", "warn", errore)] : [...proposte, ...l.length ? l.map(e => scheda(e, perIdea)) : proposte.length ? []
    : [crea("p", "hint", tutte.length ? nota ? T`Nessuna nota corrisponde.` : T`Nessuna evidenza corrisponde.` : nota ? q.tocco() ? T`Tieni premuto sul testo, regola la selezione e tocca Annota.` : T`Seleziona un passaggio e scrivi che cosa vuoi ricordare. Invio salva.` : q.tocco() ? T`Tieni premuto sul testo, regola la selezione e tocca una categoria.` : T`Seleziona un passaggio e scegli una categoria. Con la scorciatoia, per esempio Alt+G, si salva subito.`)]]);
}
/** Codificando: la striscia con il progetto, lo stato e il tempo. Tra le note: i progetti di cui fa parte il documento. */
function disegnaProgetto(tutte) {
  const p = progetto(), s = stato(tutte.length);
  if (p) { $("stnome").textContent = p.nome; $("stfatto").textContent = FINITI.has(s) ? T`✓ Documento completato` : T`Documento completato`; $("stfatto").setAttribute("aria-pressed", FINITI.has(s)); $("stfatto").disabled = s === "congelato"; }
  $("rstat").textContent = NOMI_STATO[s];
  const riga = (testo, bottone, f) => { const x = crea("p", "hint", testo + " "), b = crea("button", "bordo", bottone); b.onclick = async () => { if (!(await salva())) return; try { await f(); } catch (e) { q.toast(e, { err: true }); } }; x.append(b); return x; };
  const l = codifica() ? [] : archivio.progettiDi(qui()).map(p => riga(T`Questo documento è nel progetto «${p.nome}».`, T`Codifica`, () => q.codifica(p.id)));
  const senza = p ? archivio.senzaFirma() : 0;
  if (senza) l.push(riga(conta(senza, T`1 evidenza di «${p.nome}» non ha firma, quindi non la vedi.`, T`${senza} evidenze di «${p.nome}» non hanno firma, quindi non le vedi.`), T`Firma come ${archivio.codice(p)}`, () => archivio.applica(archivio.firma())));
  $("rproavv").hidden = !l.length; $("rproavv").replaceChildren(...l);
  disegnaTempo();
}
function scheda(e, perIdea) {
  const c = categoria(e), x = crea("article", "evi" + (e.id === attivo ? " on" : "")), testa = crea("header");
  x.dataset.id = e.id; x.tabIndex = 0; x.style.setProperty("--c", c.colore);
  testa.append(crea("b", "", c.nome), crea("span", "", dove(e)));
  x.append(testa);
  if (!codifica()) return schedaNota(x, e, perIdea);
  if (e.parafrasi) x.append(crea("p", "par", e.parafrasi));
  x.append(crea("p", "cit", e.citazione || T`Area della pagina`));
  if (e.sottocategoria || e.tag?.length) x.append(crea("p", "tag", [e.sottocategoria, ...(e.tag ?? []).map(t => "#" + t)].filter(Boolean).join(" · ")));
  if (e.origine?.tipo === "ai") { const m = e.origine.modello, o = crea("p", "tag", originaria(e) === "ai" ? (m ? T`Trovata dalla tua AI (${m})` : T`Trovata dalla tua AI`) : (m ? T`Trovata dalla tua AI (${m}), poi cambiata da te` : T`Trovata dalla tua AI, poi cambiata da te`)); if (e.origine.motivo) o.title = e.origine.motivo; x.append(o); }
  for (const i of e.idee) {
    const testo = dati.idee?.[i]?.testo, altre = perIdea.get(i).filter(x => x.id !== e.id), pagine = [...new Set(altre.map(x => x.posizioni[0]?.pagina))];
    if (testo || altre.length) x.append(crea("p", "idea", [testo ? T`Appunto` + `: ${testo}` : T`Appunto in comune`, altre.length ? T`anche a p. ${pagine.join(", ")}` : ""].filter(Boolean).join(" · ")));
  }
  if (e.motivo) x.append(crea("p", "warn", MOTIVI[e.motivo] ?? e.motivo));
  return finisci(x, e, [[T`Modifica`, () => apri(e.id)], [T`Appunti…`, () => q.idee(e.id)], [T`Duplica`, () => duplica(e.id)]]);
}
/** Una nota: il passaggio, ciò che si è scritto e l'etichetta. */
function schedaNota(x, e, perIdea) {
  const c = categoria(e), testa = x.firstChild, testi = e.idee.map(i => dati.idee?.[i]?.testo).filter(Boolean), altre = [...new Set(e.idee.flatMap(i => perIdea.get(i)).filter(x => x.id !== e.id).map(x => x.posizioni[0]?.pagina))];
  testa.replaceChildren(...c.nome ? [crea("b", "et", c.nome)] : [], crea("span", "", dove(e)));
  x.append(crea("p", "cit", e.citazione || T`Area della pagina`), ...testi.map(t => crea("p", "par", t)), ...[e.parafrasi, e.interpretazione, e.note].filter(Boolean).map(t => crea("p", "cit", t)));
  if (altre.length) x.append(crea("p", "tag", T`anche a p. ${altre.join(", ")}`));
  return finisci(x, e, [[T`Modifica`, () => apri(e.id)]]);
}
/** Ciò che hanno in comune: l'avviso se il documento è cambiato, i pulsanti della scheda scelta e il clic che porta al passaggio. */
function finisci(x, e, azioni) {
  if (info && e.versione !== info.sha256) {
    const r = spostate.get(e.id), w = crea("p", "warn", r ? T`Raccolta su un'altra versione del documento: pagina e righe sono di quella` : T`Raccolta su un'altra versione del documento: qui il passaggio non si ritrova`);
    x.append(w);
    if (r) { const b = crea("button", "bordo", T`Usa la posizione di adesso`); b.onclick = ev => { ev.stopPropagation(); aggiornaPosto(e.id); }; x.append(b); }
  }
  if (e.id === attivo) {
    const z = crea("div", "azioni"), b = (t, f) => { const b = crea("button", "bordo", t); b.onclick = ev => { ev.stopPropagation(); f(); }; z.append(b); };
    for (const [t, f] of azioni) b(t, f);
    b(T`Copia`, async () => { try { await navigator.clipboard.writeText(`«${e.citazione}» (${q.doc().nome}, ${dove(e)})`); q.toast("Citazione copiata", { breve: true }); } catch { q.toast("Il browser non mi ha lasciato copiare.", { err: true }); } });
    b(T`Elimina`, () => togli(e.id));
    x.append(z);
  }
  x.onclick = async () => { if (getSelection().toString() || !(await salva())) return; attivo = e.id; if (q.stretto()) mostraPannello(false); disegna(); q.layout(); vai(e.id); };
  return x;
}
const mostraScheda = id => $("rlista").querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: "nearest" });
export function mostraPannello(si = !$("ricercap").classList.contains("aperto")) { $("ricercap").classList.toggle("aperto", si); }

// ------------------------------------------------------------ tastiera
const incise = {}; // tasto -> lettera: sul Mac ⌥ dà un segno e il codice del tasto non dice che cosa c'è scritto sopra (AZERTY, QWERTZ)
const lettera = e => (/^[a-z0-9]$/i.test(e.key) ? e.key : incise[e.code] ?? /^(?:Key|Digit)(.)$/.exec(e.code)?.[1] ?? "").toUpperCase();
/** Scorciatoie della modalità. Restituisce true se il tasto è suo. AltGr non conta: serve a scrivere @, € e simili. */
export function tasto(e, scrive) {
  if (document.querySelector("dialog[open]")) return false;
  if (!e.altKey && /^[a-z0-9]$/i.test(e.key)) incise[e.code] = e.key;
  // Sul Mac ⌥ serve anche a scrivere @, € e gli accenti: mentre si scrive resta suo.
  if (codifica() && e.altKey && !e.ctrlKey && !e.metaKey && (APPLE ? !scrive : !e.getModifierState?.("AltGraph"))) {
    const l = lettera(e), c = schema().categorie.find(c => c.tasto && c.tasto === l);
    if (!c && l !== "E") return false;
    if (e.repeat) return true;
    if (!aperta) { const p = q.selezione(); if (p) prendi(p); }
    if (errore || !aperta && bloccata()) return true;
    if (!aperta) q.toast(T`Seleziona prima un passaggio`, { breve: true });
    else if (!c) { aperta.scheda = true; aperta.tieni = false; mostraRiquadro(aperta.id ? null : valori()); }
    else if (aperta.id || aperta.scheda) scegli(c.id);
    else { aperta.categoria = c.id; getSelection().removeAllRanges(); salva(); } // acquisizione rapida
    return true;
  }
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === "c" && !e.shiftKey && !scrive && aperta?.presa?.testo && getSelection().isCollapsed) { navigator.clipboard.writeText(aperta.presa.testo); q.toast("Testo copiato", { breve: true }); return true; }
    return false;
  }
  if (e.key === "Escape" && aperta) { lascia(); return true; }
  if (scrive || e.altKey) return false;
  const l = visibili().map(x => x.id), i = l.indexOf(attivo), k = e.key.toLowerCase();
  if ((k === "j" || k === "k") && l.length) {
    attivo = l[i < 0 ? (k === "j" ? 0 : l.length - 1) : (i + (k === "j" ? 1 : -1) + l.length) % l.length];
    disegna(); q.layout(); mostraScheda(attivo); vai(attivo); return true;
  }
  if ((k === "delete" || APPLE && k === "backspace") && attivo && !aperta) { togli(attivo); return true; }
  if (k === "enter" && !aperta) {
    const id = document.activeElement?.closest?.(".evi")?.dataset.id;
    if (id && document.activeElement.matches(".evi")) { if (id === attivo) apri(id); else document.activeElement.click(); return true; }
    if (attivo && document.activeElement === q.box) { apri(attivo); return true; }
  }
  return "jkr".includes(k) || k === "delete"; // riguardano le note, che qui non si vedono
}

// ------------------------------------------------------------ schema di codifica
/** Lo schema del progetto. */
export function apriSchema(p = progetto() ?? archivio.attivo()) {
  if (!p) return;
  finestraSchema.apri(p.schema, p.ricercatore || R().ricercatore, async (schema, ricercatore) => {
    await archivio.salvaProgetto(p.id, { schema, ricercatore });
    if (aperta) mostraRiquadro(valori());
    disegna(); q.layout();
  });
}

// ------------------------------------------------------------ stato del documento e tempo di lavoro
let orologio = null; // { path, progetto, id, c: Cronometro, scritto }
let pausa = false;
const tempoSi = () => codifica() && !!R().tempo?.si && !archivio.congelata(progetto());
/** Che cosa si sta facendo: si legge, si codifica un passaggio nuovo o si riguarda ciò che c'è già. */
const cosaFaccio = () => aperta?.id || dati.codifica?.[pid()]?.stato === "verificare" ? COSE[2] : aperta ? COSE[1] : COSE[0];
function passo() {
  if (!qui() || !tempoSi() || !info || errore) return chiudiTempo();
  const ora = Date.now(), progetto = pid();
  if (orologio && (orologio.path !== qui() || orologio.progetto !== progetto)) chiudiTempo();
  orologio ??= { path: qui(), progetto, id: nuovoId("se"), c: new Cronometro(ora, R().tempo.soglia), scritto: 0 };
  orologio.c.passo(ora, cosaFaccio(), { fuoco: document.hasFocus() && !document.hidden, pausa: pausa || !!q.occupato() });
  if (ora - (orologio.scritto || orologio.c.inizio) >= 60000) scriviTempo();
  disegnaTempo();
}
const attivoMs = c => COSE.reduce((a, k) => a + c.ms[k], 0);
function scriviTempo() {
  const o = orologio;
  if (!o || attivoMs(o.c) < 5000) return Promise.resolve(); // un'occhiata non è una sessione
  o.scritto = Date.now();
  const id = o.progetto.split("@")[0];
  return archivio.applica([{ path: o.path, progetto: id, cambi: { tempi: { [o.id]: o.c.sessione({ progetto: id, ricercatore: archivio.codice(archivio.progetti.get(id)) }) } } }]).catch(() => {}); // riprova da sé al prossimo minuto
}
/** Fine di una sessione: si scrive ciò che manca. */
export function chiudiTempo() { const f = scriviTempo(); orologio = null; return f; }
function secondi() {
  const t = riepilogo(dati, pid()), ora = orologio?.path === qui() ? attivoMs(orologio.c) / 1000 : 0, gia = dati.tempi?.[orologio?.id];
  return t.attivo - (gia ? COSE.reduce((a, k) => a + (gia[k + "_s"] ?? 0), 0) : 0) + ora;
}
function disegnaTempo() {
  const b = $("rtempo");
  b.hidden = !tempoSi(); if (b.hidden) return;
  const t = (pausa ? "▶ " : "❚❚ ") + durata(secondi());
  if (b.textContent !== t) { b.textContent = t; b.title = pausa ? T`In pausa: riprendi a misurare il tempo` : T`Tempo di lavoro stimato: metti in pausa`; b.setAttribute("aria-label", b.title); }
}
async function apriStato() {
  if (!(await salva())) return;
  await caricamento;
  if (errore || !info) return q.toast(errore || "Il documento non è ancora pronto", { err: true });
  if (bloccata()) return;
  await scriviTempo();
  const l = mie(), ora = stato(l.length), mio = soltanto(dati, archivio.mia(qui(), progetto())), c = dati.codifica?.[pid()] ?? {};
  $("rstati").replaceChildren(...STATI.filter(k => k !== "congelato").map(k => {
    const x = crea("label"), r = crea("input"); r.type = "radio"; r.name = "rstato"; r.value = k; r.checked = k === ora;
    r.disabled = !!l.length && ["nuovo", "lettura", "vuoto"].includes(k); x.append(r, crea("span", "", NOMI_STATO[k])); return x;
  }));
  $("rassenti").replaceChildren(...schema().categorie.map(k => {
    const x = crea("label"), r = crea("input"), n = conteggio(mio, pid(), k.id); r.type = "checkbox"; r.value = k.id; r.disabled = n > 0; r.checked = n === 0;
    x.append(r, crea("span", "", n > 0 ? `${k.nome} · ${n}` : k.nome)); return x;
  }));
  $("rtsi").checked = tempoSi(); $("rtsoglia").value = R().tempo?.soglia ?? 3; $("rtdich").value = c.tempo_dichiarato ?? "";
  const t = riepilogo(dati, pid(), l.length);
  $("rtinfo").textContent = t.sessioni ? T`Stima finora: lettura ${durata(t.lettura)}, codifica ${durata(t.codifica)}, revisione ${durata(t.revisione)}. Sessioni: ${t.sessioni}. Documento aperto per ${durata(t.aperto)}.` + (t.medio ? " " + T`In media ${durata(t.medio)} per evidenza.` : "") : "";
  $("rstatd").showModal();
}
async function cambiaStato(dopo) {
  const c = dati.codifica?.[pid()]; Object.assign(dopo, { ricercatore: archivio.codice(progetto()), modificata: new Date().toISOString() });
  return registra("stato", { documento: await documento(), codifica: { [pid()]: dopo } }, { codifica: { [pid()]: c ? Object.fromEntries(Object.keys(dopo).map(k => [k, c[k] ?? null])) : null } });
}
/** «Documento completato» nella striscia: un secondo clic lo riapre. */
async function completa() {
  if (!(await salva())) return;
  await caricamento;
  if (errore || !info) return q.toast(errore || "Il documento non è ancora pronto", { err: true });
  if (bloccata()) return;
  await scriviTempo();
  const n = mie().length, fatto = FINITI.has(stato(n));
  if (!(await cambiaStato({ stato: fatto ? n ? "codifica" : "lettura" : n ? "completato" : "vuoto" }))) return;
  if (fatto) q.toast(T`Il documento è di nuovo in codifica`, { breve: true });
  else q.toast(n ? T`Documento completato` : T`Documento completato, senza passaggi da salvare`, { button: T`Torna al progetto`, run: () => q.progetti() });
}
async function salvaStato(ev) {
  ev.preventDefault();
  const soglia = +$("rtsoglia").value, dich = $("rtdich").value.trim().replace(",", ".");
  if (!(soglia >= 1)) { $("rtsoglia").focus(); return q.toast("I minuti devono essere un numero da 1 in su", { err: true }); }
  if (dich && !(+dich >= 0)) { $("rtdich").focus(); return q.toast("I minuti devono essere un numero", { err: true }); }
  R().tempo = { si: $("rtsi").checked, soglia }; pausa = false; ricorda();
  const c = dati.codifica?.[pid()] ?? {}, l = mie(), scelto = document.querySelector("[name=rstato]:checked")?.value, prima = stato(l.length);
  const segnate = [...$("rassenti").querySelectorAll("input:checked:not(:disabled)")].map(x => x.value), ora = new Date().toISOString(), assenti = Object.fromEntries(segnate.map(k => [k, c.assenti?.[k] ?? ora]));
  const dopo = {};
  if (scelto && scelto !== prima) dopo.stato = scelto;
  if (!uguali(Object.keys(assenti).sort(), Object.keys(c.assenti ?? {}).sort())) dopo.assenti = assenti;
  if ((dich ? +dich : null) !== (c.tempo_dichiarato ?? null)) dopo.tempo_dichiarato = dich ? +dich : null;
  if (!orologio && R().tempo.si) passo();
  if (Object.keys(dopo).length) {
    if (!(await cambiaStato(dopo))) return;
  }
  $("rstatd").close(); disegna();
}

// ------------------------------------------------------------ dati del documento ed esportazione
const BIB = { titolo: "rbt", autori: "rba", anno: "rby", doi: "rbd", rivista: "rbr" };
async function apriDocumento() {
  if (!(await salva())) return;
  await caricamento;
  if (errore || !info) return q.toast(errore || "Il documento non è ancora pronto", { err: true });
  const t = await righe.tutto(), b = dati.documento?.id ? dati.documento : await leggiBibliografia();
  for (const [k, id] of Object.entries(BIB)) $(id).value = b[k] ?? "";
  $("rbinfo").replaceChildren(...[[T`File`, q.doc().nome], ["SHA-256", info.sha256], [T`Righe numerate`, T`${t.righe.length} in ${q.pdf().numPages} pagine, metodo ${METODO}`]].flatMap(([a, z]) => [crea("dt", "", a), crea("dd", "", z)]));
  $("rbib").showModal();
}
async function salvaDocumento(e) {
  e.preventDefault();
  const v = Object.fromEntries(Object.entries(BIB).map(([k, id]) => [k, $(id).value.trim()])), base = await documento(), ora = { ...dati.documento, ...base };
  if (v.anno && !/^\d{4}$/.test(v.anno)) { $("rby").focus(); return q.toast("L'anno è di quattro cifre, per esempio 2024", { err: true }); }
  const m = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== (ora[k] ?? "")));
  $("rbib").close();
  if (!Object.keys(m).length) return;
  const origine = { ...ora.origine, ...Object.fromEntries(Object.keys(m).map(k => [k, "ricercatore"])) };
  await registra("dati", { documento: { ...base, ...m, origine } }, { documento: { ...Object.fromEntries(Object.keys(m).map(k => [k, ora[k] ?? ""])), origine: ora.origine ?? {} } });
}
async function apriEsporta() {
  if (!(await salva())) return;
  await scriviTempo();
  const d = q.doc(), p = progetto(), uno = { nome: T`Questo documento`, path: d.path, file: d.nome.replace(/\.[^.]*$/, ""), voci: () => [{ nome: d.nome, path: d.path, sha256: info?.sha256, aperto: true, dati: soltanto(dati, archivio.mia(d.path, p)) }] };
  const tutti = { nome: conta(Object.keys(p.documenti).length, T`Tutto il progetto (1 documento)`, T`Tutto il progetto (${Object.keys(p.documenti).length} documenti)`), file: p.nome };
  try { await archivio.leggi(); } catch (e) { return q.toast(e, { err: true }); }
  if (archivio.illeggibili.size) q.toast([...archivio.illeggibili.values()][0], { err: true });
  esportazione.apri([uno, { ...tutti, path: d.path, voci: () => archivio.visibile() }]);
}

export function avvia(contesto) {
  q = contesto;
  $("codifica").addEventListener("mousedown", e => { if (!e.target.closest("textarea, input, summary")) e.preventDefault(); }); // il cursore resta dove si scrive
  $("codcat").onclick = e => { const id = e.target.closest("button")?.dataset.id; if (id && aperta) scegli(id); };
  $("codcorpo").addEventListener("input", tieniBozza);
  $("codcorpo").addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey && e.target.matches("textarea, input")) { e.preventDefault(); e.stopPropagation(); fine(); }
    else if (tastoElimina(e) && aperta?.id) { e.preventDefault(); $("codel").click(); }
  });
  const fine = async () => { if (await salva(true)) q.box.focus({ preventScroll: true }); };
  $("codsi").onclick = fine; $("codno").onclick = lascia;
  $("codel").onclick = () => { const id = aperta?.id; chiudi(); togli(id); };
  $("rq").oninput = () => { cercato = $("rq").value; disegna(); };
  $("rrighe").value = R().righe;
  $("rrighe").onchange = () => { R().righe = $("rrighe").value; ricorda(); disegna(); q.layout(); q.box.focus({ preventScroll: true }); };
  $("rimpo").onclick = async () => { if (await salva()) apriSchema(); };
  $("rdoc").onclick = apriDocumento; $("rbform").onsubmit = salvaDocumento; $("rbno").onclick = () => $("rbib").close();
  $("resporta").onclick = apriEsporta;
  $("rstat").onclick = apriStato; $("rstatf").onsubmit = salvaStato; $("rstatno").onclick = () => $("rstatd").close();
  $("stfatto").onclick = completa;
  $("rnote").onclick = async () => { if (await salva()) q.note(); };
  $("codidea").onchange = () => { $("codappl").hidden = !!$("codidea").value; if (!$("codidea").value) $("codapp").focus(); };
  $("rtempo").onclick = () => { pausa = !pausa; disegnaTempo(); q.box.focus({ preventScroll: true }); };
  for (const e of ["pointerdown", "pointermove", "keydown", "wheel", "touchmove"]) addEventListener(e, () => orologio?.c.vivo(Date.now()), { capture: true, passive: true });
  setInterval(passo, 1000);
  finestraSchema.avvia(q);
  $("codai").onclick = () => { if (aperta?.presa) chiediAI(aperta.presa); };
  ai.avvia({ toast: q.toast, doc: q.doc, righe: () => righe, info: () => info, schema, si: aiSi, dove: p => dove(p), chiedi: chiediAI, accetta, cambia: cambiaProposta, vai: a => { if (q.stretto()) mostraPannello(false); vai(null, a); },
    ricorda: x => { Object.assign(R(), x); ricorda(); }, disegna: () => { if (accesa) { disegna(); q.layout(); } },
    gia: p => mie().some(e => e.categoria === p.categoria && e.versione === info?.sha256 && e.testo_da < p.posto.a && p.posto.da < e.testo_a) });
  esportazione.avvia({ ...q, righe: () => codifica() && righe && info && q.doc() ? async () => [q.doc().nome.replace(/\.[^.]*$/, "") + ".righe.txt", "\uFEFF" + await testoNumerato(righe, [`documento: ${q.doc().nome}`, `sha256 del file: ${info.sha256}`])] : null });
  archivio.quandoCambia(altrove);
  $("rchiudi").onclick = () => mostraPannello(false);
}
