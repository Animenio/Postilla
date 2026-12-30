// Modalità Ricerca: si seleziona un passaggio, si sceglie la categoria e diventa un'evidenza con la sua provenienza.
// I dati stanno in evidenze.js, le righe in righe.js; qui ci sono riquadro, pannello, evidenziazioni e salvataggio.
import { S, ricorda } from "./stato.js";
import { T, tr, EN } from "./testi.js";
import { METODO, colloca as trovaRighe, perDocumento, ritrova, testoNumerato } from "./righe.js";
import { oneLine, legature, norm } from "./testo.js";
import { TINTE, aggiornaSchema, bibliografia, categoriaDi, chiaveSchema, codiceDi, csv, dataset, eliminazione, erroreSchema, nuovoId, ordinate, schemaIniziale, titoloSezione } from "./evidenze.js";
const { invoke } = window.__TAURI__.core;
const WEB = !!window.__TAURI__.web;
const $ = id => document.getElementById(id);

let q;                 // ciò che serve dal resto dell'app: vedi avvia()
let accesa = false;
let dati = {};         // il file delle evidenze del documento aperto
let info = null;       // { sha256, pagine }: impronte del documento aperto
let righe = null;      // righe canoniche del documento aperto
let errore = "";       // perché le evidenze di questo documento non si possono usare
let attivo = null;     // evidenza scelta nell'elenco
let aperta = null;     // riquadro: { id } di un'evidenza, o { presa } di una selezione; con `categoria` si può salvare
let filtro = null, cercato = "";
let spostate = new Map(); // evidenze di una versione precedente del documento: dove si trovano adesso, o null
let caricamento = Promise.resolve();
export const attiva = () => accesa;
/** C'è qualcosa di scritto o scelto che un clic altrove deve salvare. */
export const inCorso = () => !!aperta;

const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const R = () => S.ricerca ??= { ricercatore: "", schema: schemaIniziale(), righe: "nessuno", sep: EN ? "," : ";" };
const categoria = e => categoriaDi(e, R().schema, dati);

export async function usa(si) {
  if (si === accesa) return true;
  if (!si && !(await salva())) return false;
  accesa = si;
  document.body.classList.toggle("ricerca", si);
  $("ricercap").hidden = !si; if (si) $("ricercap").classList.remove("aperto");
  if (si) { R(); ricorda(); carica(); }
  disegna(); q.layout();
  return true;
}

// ------------------------------------------------------------ documento
/** Il documento a schermo è cambiato (o non c'è più): si dimentica tutto, e si ricarica quando serve. */
export function cambiato() {
  chiudi(); dati = {}; info = righe = null; errore = ""; attivo = filtro = null; spostate = new Map(); titoli = null;
  $("rq").value = cercato = "";
  if (accesa) carica();
}
function carica() {
  const d = q.doc(), pdf = q.pdf();
  if (!d || !pdf || righe) return caricamento;
  const mio = righe = perDocumento(pdf, q.margini());
  return caricamento = (async () => {
    try {
      const r = await invoke("load_research", { path: d.path, impronta: d.impronta });
      if (righe !== mio) return;
      dati = r.dati; info = { sha256: r.sha256, pagine: r.pagine };
    } catch (e) { if (righe === mio) { errore = tr(e); disegna(); } return; }
    disegna(); q.layout();
    const t = await mio.tutto();
    if (righe !== mio) return;
    const v = dati.documento?.versioni?.[info.sha256];
    if (v && v.metodo === METODO && v.righe_sha256 !== t.sha256) q.toast("Le righe di questo documento non coincidono con quelle usate per le evidenze già raccolte: il Word è stato impaginato in modo diverso. Le nuove evidenze saranno segnate da verificare.", { err: true });
    await riaggancia(mio);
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
/** Dove mostrare un'evidenza in questa versione del documento; vuoto se non si ritrova. */
const luogo = e => e.versione === info?.sha256 ? e.posizioni : spostate.get(e.id)?.posizioni ?? [];

async function scrivi(cambi) {
  const d = q.doc();
  const r = await invoke("save_research", { path: d.path, impronta: d.impronta, cambi });
  if (q.doc() !== d) return;
  dati = r; disegna(); q.layout();
}
/** Un cambiamento che si può annullare. Restituisce false, senza perdere nulla di ciò che è scritto, se il file non si salva. */
async function registra(k, cambi, inverso) {
  const { path } = q.doc();
  try { await scrivi(cambi); } catch (e) { q.toast(e, { err: true }); return false; }
  const h = storia(path);
  h.u.push({ k, cambi, inverso }); h.r = [];
  if (h.u.length > 100) h.u.shift();
  ricorda(); q.drawHist();
  return true;
}
export const storia = (path = q.doc()?.path) => (S.storiaRicerca ??= {})[path] ??= { u: [], r: [] };
export const COSA = { nuova: T`nuova evidenza`, modifica: T`modifica all'evidenza`, elimina: T`evidenza eliminata`, dati: T`dati del documento` };
let annullando = false;
export async function annulla(indietro) {
  if (!q.doc() || annullando || errore) return;
  const h = storia(), da = indietro ? h.u : h.r, a = indietro ? h.r : h.u, op = da.at(-1);
  if (!op) return q.toast(indietro ? "Niente da annullare" : "Niente da ripetere");
  annullando = true;
  try {
    await caricamento;
    await scrivi(indietro ? op.inverso : op.cambi);
    da.pop(); a.push(op);
    q.toast(indietro ? T`Annullato: ${COSA[op.k]}` : T`Ripetuto: ${COSA[op.k]}`, { breve: true });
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
/** Selezione -> evidenza completa di provenienza, senza ancora la categoria. */
async function descrivi(presa) {
  const { righe: tutte, testo } = await righe.tutto(), segni = presa.contesto?.pezzi ?? [], citazione = oneLine(legature(presa.testo));
  const r = await trovaRighe(righe, segni, presa.testo), etichette = await q.pdf().getPageLabels().catch(() => null);
  const v = dati.documento?.versioni?.[info.sha256], altre = v?.metodo === METODO && v.righe_sha256 !== (await righe.tutto()).sha256;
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
const MOTIVI = {
  non_contigue: T`Righe da verificare: la selezione salta alcune righe`, fuori_testo: T`Righe da verificare: comprende intestazioni o numeri di pagina`,
  testo_diverso: T`Righe da verificare: il testo non coincide con quello estratto`, impaginazione: T`Righe da verificare: il documento è impaginato in modo diverso`,
  senza_testo: T`Senza testo: è un'area o una scansione. Per avere citazione e righe serve l'OCR`,
};

// ------------------------------------------------------------ riquadro: categorie, poi scheda
/** Una selezione è pronta. `tieni`: resta selezionata, perché col dito si può ancora regolare. */
export function prendi(presa, { tieni = false } = {}) {
  if (errore) return q.toast(errore, { err: true });
  if (!tieni) getSelection().removeAllRanges();
  aperta = { presa, tieni, categoria: null };
  mostraRiquadro();
}
/** Col dito: la barra segue la selezione finché la si regola, e sparisce con lei. */
export function tocco(presa) {
  if (aperta && !aperta.tieni) return;
  if (presa) prendi(presa, { tieni: true }); else if (aperta) chiudi();
}
const CAMPI = { parafrasi: "codpar", interpretazione: "codint", attribuzione: "codatt", note: "codnote", sezione: "codsez", sottosezione: "codsot" };
function mostraRiquadro(testi) {
  const e = aperta.id && dati.evidenze[aperta.id], scheda = !!(aperta.id || aperta.scheda);
  $("codifica").hidden = false; $("codcorpo").hidden = !scheda; $("codifica").classList.toggle("scheda", scheda);
  for (const [k, id] of Object.entries(CAMPI)) $(id).value = testi?.[k] ?? e?.[k] ?? "";
  $("codaltro").open = Object.keys(CAMPI).some(k => !/^(parafrasi|sezione|sottosezione)$/.test(k) && $(CAMPI[k]).value);
  $("codel").hidden = !aperta.id;
  $("codove").textContent = e ? dove(e) : "";
  if (scheda && !e) { // sezione e righe compaiono appena note, senza far aspettare chi scrive
    const mia = aperta;
    mia.descritta ??= caricamento.then(() => descrivi(mia.presa));
    mia.descritta.then(x => { if (aperta !== mia) return; $("codove").textContent = dove(x); for (const k of ["sezione", "sottosezione"]) if (!$(CAMPI[k]).value) $(CAMPI[k]).value = x[k]; }).catch(() => {});
  }
  chip(); q.layout();
  document.body.classList.toggle("scrive", scheda);
  if (scheda && !(q.tocco() && aperta.id)) $("codpar").focus({ preventScroll: true });
  if (!q.stretto()) { const b = $("codifica").offsetTop + $("codifica").offsetHeight + 12 - (q.box.scrollTop + q.box.clientHeight); if (b > 0) q.box.scrollTop += b; }
}
function chip() {
  $("codcat").replaceChildren(...R().schema.categorie.map(c => {
    const b = crea("button", "", c.nome);
    b.style.setProperty("--c", c.colore); b.dataset.id = c.id; b.setAttribute("aria-pressed", aperta?.categoria === c.id);
    if (c.definizione) b.title = c.definizione;
    if (c.tasto) { b.append(crea("kbd", "", c.tasto)); b.setAttribute("aria-keyshortcuts", "Alt+" + c.tasto); }
    return b;
  }));
  if (!$("codcat").firstChild) $("codcat").append(crea("span", "hint", T`Lo schema non ha categorie: aggiungine una da «Categorie»`));
}
function scegli(id) {
  const testi = valori();
  aperta.categoria = id;
  if (aperta.tieni) { aperta.tieni = false; getSelection().removeAllRanges(); }
  const gia = aperta.id || aperta.scheda;
  aperta.scheda = true;
  mostraRiquadro(gia ? testi : null); tieniBozza();
}
const valori = () => Object.fromEntries(Object.entries(CAMPI).map(([k, id]) => [k, $(id).value.trim()]));
/** Ciò che si sta scrivendo sopravvive anche a un blocco del PC. */
function tieniBozza() {
  const p = q.doc()?.path;
  S.bozzaRicerca = p && aperta?.scheda ? { path: p, sha256: info?.sha256, id: aperta.id, presa: aperta.presa, categoria: aperta.categoria, testi: valori() } : null;
  ricorda();
}
function riprendi() {
  const b = S.bozzaRicerca;
  if (!b || aperta || b.path !== q.doc().path || b.sha256 !== info.sha256 || (b.id && !dati.evidenze?.[b.id])) return;
  aperta = { id: b.id, presa: b.presa, categoria: b.categoria, scheda: true };
  vai(b.id, b.presa?.aree); mostraRiquadro(b.testi);
}
function chiudi() {
  if (!aperta) return; // una bozza rimasta da una chiusura improvvisa aspetta riprendi()
  aperta = null;
  $("codifica").hidden = true; document.body.classList.remove("scrive");
  if (S.bozzaRicerca) { S.bozzaRicerca = null; ricorda(); }
  if (accesa && q.doc()) q.layout();
}
/** Esc: chiude senza salvare; ciò che era scritto si può ancora riprendere. */
export function lascia() {
  if (!aperta) return;
  const a = aperta, testi = valori(), d = q.doc(), e = a.id && dati.evidenze[a.id];
  const scritto = ["parafrasi", "interpretazione", "attribuzione", "note"].some(k => testi[k] && testi[k] !== (e?.[k] ?? ""));
  chiudi(); q.box.focus({ preventScroll: true });
  if (scritto) q.toast("Evidenza non salvata", { button: "Recupera", run: () => { if (accesa && !aperta && q.doc() === d) { aperta = a; mostraRiquadro(testi); tieniBozza(); } } });
}

let coda = Promise.resolve(true);
/** Salva il riquadro aperto, se c'è qualcosa da salvare. Una selezione senza categoria si lascia andare. `invio`: lo chiede l'utente. */
export function salva(invio = false) {
  if (!aperta) return coda;
  if (aperta.categoria == null) {
    if (invio) { q.toast("Scegli prima una categoria"); return Promise.resolve(false); }
    if (aperta.scheda && Object.entries(valori()).some(([k, v]) => v && !/^sotto|^sezione/.test(k))) { q.toast("Scegli prima una categoria, o premi Esc per rinunciare"); return Promise.resolve(false); }
    chiudi(); return coda;
  }
  const a = aperta, testi = valori();
  if (!a.id) { const f = nuova(a, testi); chiudi(); return f; }
  const e = dati.evidenze[a.id], dopo = {}, prima = {};
  if (e) for (const [k, v] of Object.entries({ ...testi, categoria: a.categoria })) if (v !== (e[k] ?? "")) { dopo[k] = v || null; prima[k] = e[k] ?? null; }
  chiudi(); attivo = a.id;
  if (!Object.keys(dopo).length) { disegna(); return coda; }
  if (dopo.categoria) { dopo.schema = chiaveSchema(R().schema); prima.schema = e.schema; }
  return accoda(() => modifica(a.id, dopo, prima), a, testi);
}
const accoda = (f, a, testi) => coda = coda.catch(() => {}).then(f).catch(e => { q.toast(e, { err: true }); return false; }).then(ok => {
  if (!ok && !aperta && accesa) { aperta = { ...a, scheda: true }; mostraRiquadro(testi); tieniBozza(); } // non salvata: torna nel riquadro
  return !!ok;
});
const schemaUsato = () => { const s = R().schema, k = chiaveSchema(s); return dati.schemi?.[k] ? {} : { schemi: { [k]: s } }; };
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
    const descritta = await (a.descritta ??= descrivi(a.presa)), id = nuovoId("ev"), idea = nuovoId("it");
    const doc = await documento();
    const e = { idee: [idea], ...descritta, categoria: a.categoria, schema: chiaveSchema(R().schema), versione: info.sha256, ricercatore: R().ricercatore, stato: "coded", creata, modificata: creata };
    for (const [k, v] of Object.entries(testi ?? {})) if (v || k in descritta && a.scheda) e[k] = v || descritta[k]; // la sezione può non essere ancora comparsa nel campo
    attivo = id;
    const ok = await registra("nuova", { documento: doc, ...schemaUsato(), idee: { [idea]: { creata } }, evidenze: { [id]: e } }, { idee: { [idea]: null }, evidenze: { [id]: null } });
    if (ok) { mostraScheda(id); if (q.stretto()) q.toast(`${categoria(e).nome} · ${dove(e)}`, { breve: true }); }
    return ok;
  }, a, testi);
}
async function togli(id) {
  await coda;
  if (!dati.evidenze?.[id]) return;
  const { cambi, inverso } = eliminazione(dati, id);
  if (attivo === id) attivo = null;
  if (await registra("elimina", cambi, inverso)) q.toast("Evidenza eliminata", { button: "Annulla", run: () => annulla(true) });
}
/** La provenienza passa alla versione aperta del documento: quella di prima resta nella storia di Annulla e nell'elenco delle versioni. */
async function aggiornaPosto(id) {
  await coda;
  const e = dati.evidenze[id], r = spostate.get(id);
  if (!r) return;
  const etichette = await q.pdf().getPageLabels().catch(() => null), doc = await documento();
  const dopo = { posizioni: r.posizioni.map(({ di, ...p }) => { const l = etichette?.[p.pagina - 1]; return { ...p, ...l && l !== String(p.pagina) && { etichetta: l } }; }), testo_da: r.da, testo_a: r.a, versione: info.sha256, esito: "esatta", motivo: null };
  const prima = Object.fromEntries(Object.keys(dopo).map(k => [k, e[k] ?? null]));
  await registra("modifica", { documento: doc, evidenze: { [id]: { ...dopo, modificata: new Date().toISOString() } } }, { evidenze: { [id]: { ...prima, modificata: e.modificata } } });
}

// ------------------------------------------------------------ evidenziazioni e righe sulla pagina
const intervallo = (a, b, una, piu) => a === b ? una(a) : piu(a, b);
/** «p. 4, righe 18–21», per ogni pagina toccata. */
function dove(e) {
  const doc = R().righe === "documento";
  return e.posizioni.map(p => (p.etichetta ? T`p. ${p.pagina} (${p.etichetta})` : T`p. ${p.pagina}`) + (p.riga_da ? ", " + intervallo(doc ? p.doc_da : p.riga_da, doc ? p.doc_a : p.riga_a, a => T`riga ${a}`, (a, b) => T`righe ${a}–${b}`) : "")).join(" · ");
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
  for (const e of ordinate(dati)) {
    if (e.id === aperta?.id) continue;
    const aree = luogo(e).filter(p => qui.has(p.pagina));
    for (const r of q.screenRects({ aree })) { const m = segno(r, categoria(e).colore, `${e.citazione ? "" : "area"} ${e.id === attivo ? "on" : ""}`); m.dataset.ev = e.id; out.push(m); }
  }
  if (aperta && !aperta.tieni) {
    const e = aperta.id && dati.evidenze[aperta.id], c = R().schema.categorie.find(c => c.id === aperta.categoria)?.colore ?? (e ? categoria(e).colore : "#a5b4cc");
    out.push(...q.screenRects({ aree: aree() }).map(r => segno(r, c, `on ${(aperta.presa ?? e)?.testo || e?.citazione ? "" : "area"}`)));
  }
  return out;
}
const aree = () => aperta.presa?.aree ?? luogo({ id: aperta.id, ...dati.evidenze[aperta.id] });
function numeri(qui) {
  const come = R().righe, out = [];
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
  return ordinate(dati).filter(e => q.screenRects({ aree: luogo(e).filter(p => qui.has(p.pagina)) }).some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h))
    .sort((a, b) => a.citazione.length - b.citazione.length)[0]?.id;
}
export async function apri(id) {
  if (aperta?.id === id || !(await salva())) return;
  const e = dati.evidenze?.[id];
  if (!e) return;
  attivo = id; aperta = { id, categoria: e.categoria, scheda: true };
  if (!luogo({ id, ...e }).length) { aperta = null; q.toast("Questo passaggio non si ritrova nella versione aperta del documento", { err: true }); return disegna(); }
  $("ricercap").classList.remove("aperto");
  vai(id); disegna(); mostraRiquadro(); tieniBozza();
}

// ------------------------------------------------------------ pannello
const visibili = () => {
  const k = norm(cercato).out;
  return ordinate(dati).filter(e => (!filtro || e.categoria === filtro) && (!k || norm([e.citazione, e.parafrasi, e.interpretazione, e.note, e.sezione, categoria(e).nome].join("\n")).out.includes(k)));
};
const conta = (n, uno, tanti) => n === 1 ? uno : tanti;
function disegna() {
  if (!accesa) return;
  const tutte = ordinate(dati), idee = new Set(tutte.flatMap(e => e.idee)).size, l = visibili();
  $("rtot").textContent = conta(tutte.length, T`1 passaggio`, T`${tutte.length} passaggi`) + " · " + conta(idee, T`1 idea`, T`${idee} idee`);
  $("noteb").textContent = tutte.length ? T`Evidenze · ${tutte.length}` : T`Evidenze`;
  // Le categorie dello schema e quelle, tolte dallo schema, che questo documento usa ancora.
  const cat = [...R().schema.categorie], quante = new Map();
  for (const e of tutte) { quante.set(e.categoria, (quante.get(e.categoria) ?? 0) + 1); if (!cat.some(c => c.id === e.categoria)) cat.push(categoria(e)); }
  if (filtro && !cat.some(c => c.id === filtro)) filtro = null;
  $("rconta").replaceChildren(...cat.filter(c => quante.has(c.id)).map(c => {
    const b = crea("button", "", c.nome); b.style.setProperty("--c", c.colore); b.append(crea("b", "", quante.get(c.id)));
    b.setAttribute("aria-pressed", filtro === c.id); b.title = T`Mostra solo questa categoria`;
    b.onclick = () => { filtro = filtro === c.id ? null : c.id; disegna(); };
    return b;
  }));
  $("rq").hidden = !tutte.length; $("resporta").disabled = !tutte.length;
  $("rlista").replaceChildren(...errore ? [crea("p", "warn", errore)] : l.length ? l.map(scheda)
    : [crea("p", "hint", tutte.length ? T`Nessuna evidenza corrisponde.` : q.tocco() ? T`Tieni premuto sul testo, regola la selezione e tocca una categoria.` : T`Seleziona un passaggio e scegli una categoria. Con la scorciatoia, per esempio Alt+G, si salva subito.`)]);
}
function scheda(e) {
  const c = categoria(e), x = crea("article", "evi" + (e.id === attivo ? " on" : "")), testa = crea("header");
  x.dataset.id = e.id; x.tabIndex = 0; x.style.setProperty("--c", c.colore);
  testa.append(crea("b", "", c.nome), crea("span", "", dove(e)));
  x.append(testa);
  if (e.parafrasi) x.append(crea("p", "par", e.parafrasi));
  x.append(crea("p", "cit", e.citazione || T`Area della pagina`));
  if (e.motivo) x.append(crea("p", "warn", MOTIVI[e.motivo] ?? e.motivo));
  if (info && e.versione !== info.sha256) {
    const r = spostate.get(e.id), w = crea("p", "warn", r ? T`Raccolta su un'altra versione del documento: pagina e righe sono di quella` : T`Raccolta su un'altra versione del documento: qui il passaggio non si ritrova`);
    x.append(w);
    if (r) { const b = crea("button", "bordo", T`Usa la posizione di adesso`); b.onclick = ev => { ev.stopPropagation(); aggiornaPosto(e.id); }; x.append(b); }
  }
  if (e.id === attivo) {
    const z = crea("div", "azioni"), b = (t, f) => { const b = crea("button", "bordo", t); b.onclick = ev => { ev.stopPropagation(); f(); }; z.append(b); };
    b(T`Modifica`, () => apri(e.id));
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
const lettera = e => (/^[a-z0-9]$/i.test(e.key) ? e.key : /^(?:Key|Digit)(.)$/.exec(e.code)?.[1] ?? "").toUpperCase();
/** Scorciatoie della modalità. Restituisce true se il tasto è suo. AltGr non conta: serve a scrivere @, € e simili. */
export function tasto(e, scrive) {
  if (document.querySelector("dialog[open]")) return false;
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.getModifierState?.("AltGraph")) {
    const l = lettera(e), c = R().schema.categorie.find(c => c.tasto && c.tasto === l);
    if (!c && l !== "E") return false;
    if (e.repeat) return true;
    if (!aperta) { const p = q.selezione(); if (p) prendi(p); }
    if (errore) return true;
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
  if (k === "delete" && attivo && !aperta) { togli(attivo); return true; }
  if (k === "enter" && !aperta) {
    const id = document.activeElement?.closest?.(".evi")?.dataset.id;
    if (id && document.activeElement.matches(".evi")) { if (id === attivo) apri(id); else document.activeElement.click(); return true; }
    if (attivo && document.activeElement === q.box) { apri(attivo); return true; }
  }
  return "jkr".includes(k) || k === "delete"; // riguardano le note, che qui non si vedono
}

// ------------------------------------------------------------ schema di codifica
let bozzaSchema = [];
function apriSchema() {
  bozzaSchema = structuredClone(R().schema.categorie);
  $("rchi").value = R().ricercatore; $("rserr").textContent = "";
  $("rsv").textContent = T`Schema «${R().schema.nome}», versione ${R().schema.versione}`;
  disegnaSchema(); $("rschema").showModal();
}
function disegnaSchema(fuoco) {
  $("rcat").replaceChildren(...bozzaSchema.map((c, i) => {
    const r = crea("div", "cat"), campo = (k, attr) => { const x = crea("input"); Object.assign(x, attr); x.value = c[k] ?? ""; x.oninput = () => { c[k] = k === "tasto" ? x.value = x.value.toUpperCase() : x.value; $("rserr").textContent = ""; }; return x; };
    const colore = campo("colore", { type: "color", title: T`Colore` }); colore.setAttribute("aria-label", T`Colore`);
    const nome = campo("nome", { placeholder: T`Nome della categoria`, spellcheck: false }); nome.setAttribute("aria-label", T`Nome della categoria`); nome.className = "nome";
    const alt = crea("label", "alt", "Alt +"), t = campo("tasto", { maxLength: 1, title: T`Scorciatoia da tastiera` }); t.setAttribute("aria-label", T`Scorciatoia da tastiera`); alt.append(t);
    const via = crea("button", "", "✕"); via.type = "button"; via.title = T`Togli dallo schema`; via.setAttribute("aria-label", T`Togli ${c.nome}`); via.onclick = () => { bozzaSchema.splice(i, 1); disegnaSchema(); };
    const altro = crea("details"), s = crea("summary", "", T`Codice e definizione`), cod = campo("codice", { placeholder: T`Codice`, spellcheck: false }), def = crea("textarea");
    cod.setAttribute("aria-label", T`Codice`); def.rows = 2; def.placeholder = T`Definizione: quando un passaggio appartiene a questa categoria`; def.setAttribute("aria-label", T`Definizione`); def.value = c.definizione ?? ""; def.oninput = () => { c.definizione = def.value; };
    altro.append(s, cod, def); r.append(colore, nome, alt, via, altro);
    return r;
  }));
  if (fuoco != null) $("rcat").children[fuoco]?.querySelector(".nome").focus();
}
function salvaSchema(e) {
  e.preventDefault();
  const l = bozzaSchema.map(c => ({ ...c, nome: c.nome.trim(), codice: (c.codice ?? "").trim() || codiceDi(c.nome), definizione: (c.definizione ?? "").trim() })), no = erroreSchema(l);
  if (no) { $("rserr").textContent = tr(no[1]); $("rcat").children[no[0]]?.querySelector(".nome").focus(); return; }
  const s = R(); s.schema = aggiornaSchema(s.schema, l); s.ricercatore = $("rchi").value.trim();
  ricorda(); $("rschema").close();
  if (aperta) chip();
  disegna(); q.layout();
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
  const altri = S.schede.length > 1;
  $("rtutti").hidden = !altri; $("rtuttin").textContent = T`Tutti i documenti aperti nelle schede (${S.schede.length})`;
  if (!altri) document.querySelector("[name=rcosa][value=uno]").checked = true;
  document.querySelector(`[name=rsep][value="${R().sep}"]`).checked = true;
  $("resp").showModal();
}
async function esporta() {
  const tutti = document.querySelector("[name=rcosa]:checked").value === "tutti", d = q.doc(), sep = R().sep = document.querySelector("[name=rsep]:checked").value;
  ricorda(); $("resp").close();
  try {
    const l = [];
    for (const s of tutti ? S.schede : [d]) l.push(...dataset(s.path === d.path ? dati : await invoke("read_research", { path: s.path }), s.nome, R().schema));
    if (!l.length) return q.toast("Non ci sono evidenze da esportare");
    const { testo, lunghi } = csv(l, { sep });
    await consegna(tutti ? T`Evidenze.csv` : d.nome.replace(/\.[^.]*$/, "") + ".csv", testo, T`Esporta le evidenze`,
      conta(l.length, T`1 evidenza`, T`${l.length} evidenze`) + (lunghi ? "\n" + T`Attenzione: ${lunghi} testi superano il limite di Excel (32.767 caratteri per cella). Nel file sono interi, ma Excel li taglierebbe.` : ""), !!lunghi);
  } catch (e) { q.toast(e, { err: true }); }
}
async function esportaRighe() {
  $("resp").close();
  const d = q.doc();
  try { await consegna(d.nome.replace(/\.[^.]*$/, "") + ".righe.txt", "\uFEFF" + await testoNumerato(righe, [`documento: ${d.nome}`, `sha256 del file: ${info.sha256}`]), T`Esporta il testo numerato`, T`Testo con i numeri di riga`); }
  catch (e) { q.toast(e, { err: true }); }
}
async function consegna(nome, testo, titolo, cosa, err = false) {
  const out = await invoke("ask_save_text", { path: q.doc().path, nome, titolo });
  if (!out) return;
  await invoke("write_text", { out, testo });
  if (WEB) return q.offri(out, T`Pronto ${out}: ${cosa}`, err);
  q.toast(T`Salvato ${out.split(/[\\/]/).pop()}: ${cosa}`, { err, button: "Mostra nella cartella", run: () => invoke("reveal", { path: out }) });
}

export function avvia(contesto) {
  q = contesto;
  $("codifica").addEventListener("mousedown", e => { if (!e.target.closest("textarea, input, summary")) e.preventDefault(); }); // il cursore resta dove si scrive
  $("codcat").onclick = e => { const id = e.target.closest("button")?.dataset.id; if (id && aperta) scegli(id); };
  $("codcorpo").addEventListener("input", tieniBozza);
  $("codcorpo").addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey && e.target.matches("textarea, input")) { e.preventDefault(); e.stopPropagation(); fine(); }
    else if (e.ctrlKey && e.key === "Delete" && aperta?.id) { e.preventDefault(); $("codel").click(); }
  });
  const fine = async () => { if (await salva(true)) q.box.focus({ preventScroll: true }); };
  $("codsi").onclick = fine; $("codno").onclick = lascia;
  $("codel").onclick = () => { const id = aperta?.id; chiudi(); togli(id); };
  $("rq").oninput = () => { cercato = $("rq").value; disegna(); };
  $("rrighe").value = R().righe;
  $("rrighe").onchange = () => { R().righe = $("rrighe").value; ricorda(); disegna(); q.layout(); q.box.focus({ preventScroll: true }); };
  $("rimpo").onclick = async () => { if (await salva()) apriSchema(); }; $("rsform").onsubmit = salvaSchema; $("rsno").onclick = () => $("rschema").close();
  $("rcagg").onclick = () => { bozzaSchema.push({ id: nuovoId("ca"), nome: "", codice: "", definizione: "", colore: TINTE.find(t => !bozzaSchema.some(c => c.colore === t)) ?? "#a5b4cc", tasto: "" }); disegnaSchema(bozzaSchema.length - 1); };
  $("rdoc").onclick = apriDocumento; $("rbform").onsubmit = salvaDocumento; $("rbno").onclick = () => $("rbib").close();
  $("resporta").onclick = apriEsporta; $("respno").onclick = () => $("resp").close(); $("respsi").onclick = esporta; $("resprighe").onclick = esportaRighe;
  $("rchiudi").onclick = () => mostraPannello(false);
}
