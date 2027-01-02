import { T, tr, adatta as tasti, LINGUA, LOC } from "./testi.js"; // per primo: traduce la pagina
import "./pdfjs/build/pdf.min.mjs";
const pdfjs = globalThis.pdfjsLib;
const { EventBus, PDFFindController, PDFLinkService, PDFViewer } = await import("./pdfjs/web/pdf_viewer.mjs");
import { cheFare } from "./consiglio.js";
import { LINGUE } from "./lingue.js";
import { S, ricorda, adesso, primoAvvio } from "./stato.js";
import * as aspetto from "./aspetto.js";
import * as libreria from "./libreria.js";
import * as trad from "./traduci.js";
import "./finestra.js";
import * as menu from "./menu.js";
import { WEB, APPLE, MAC, comando, tastoElimina } from "./sistema.js";
import * as accesso from "./accesso.js";
import * as segnala from "./segnala.js";
import { apri as collega, avvia as avviaCollega } from "./collega.js";
import { perDocumento } from "./margini.js";
import { perDocumento as righeDi } from "./righe.js";
import * as modifica from "./modifica.js";
import * as controllo from "./controllo.js";
import * as mie from "./mie.js";
import { mergeRects, rettangolo } from "./cambi.js";
import * as ricerca from "./ricerca.js";
import * as archivio from "./archivio.js";
import * as progetti from "./progetti.js";
import * as note from "./note.js";
import * as nuovo from "./nuovo.js";
import * as porta from "./porta.js";
import { chiaveCodifica } from "./codifiche.js";
import { FINITI, soltanto, statoDi } from "./evidenze.js";
import * as pagine from "./pagine.js";
import { norm, clean, gemelli, oneLine } from "./testo.js";
import * as impostazioni from "./impostazioni.js";
import * as stampa from "./stampa.js";
import * as guida from "./guida.js";
const { invoke } = window.__TAURI__.core;
const win = window.__TAURI__.window.getCurrentWindow();
const $ = id => document.getElementById(id);
const asset = p => new URL(`./pdfjs/${p}`, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = asset("build/pdf.worker.min.mjs");
pdfjs.GlobalWorkerOptions.rendererSrc = asset("build/pdf.renderer.min.mjs");

const apriPdf = data => pdfjs.getDocument({ data: new Uint8Array(data), cMapUrl: asset("cmaps/"), standardFontDataUrl: asset("standard_fonts/"), wasmUrl: asset("wasm/"), iccUrl: asset("iccs/") }).promise.then(async pdf => {
  const P = Object.getPrototypeOf(await pdf.getPage(1)); // tutto il testo passa di qui: strato da selezionare, ricerca, righe
  if (!P.originale) { P.originale = P.streamTextContent; P.streamTextContent = function (x) { return this.originale(x).pipeThrough(new TransformStream({ transform(v, c) { for (const i of v.items) if (i.str) i.str = gemelli(i.str); c.enqueue(v); } })); }; }
  return pdf;
});

const TIPI = { correggi: T`Correggi`, dubbio: T`Non chiaro`, domanda: T`Domanda` };
const box = $("container");
let doc = null;        // { path, nome, impronta, doc_mtime, note_mtime }
let notes = [];
let pdf = null;
let margini = null;    // pagina -> pezzi di testo che sono intestazione, piè di pagina o numero
let active = null;     // id della nota attiva
let draft = null;      // nota in scrittura nel riquadro
let outline = [];      // titoli del documento: { p, y, t }
let showDone = true;
let fit = true;
let opening = 0;
const orphans = new Set(); // note il cui testo non si trova più nel documento

// ------------------------------------------------------------ visualizzatore
const bus = new EventBus();
const links = new PDFLinkService({ eventBus: bus, externalLinkEnabled: false });
const finder = new PDFFindController({ eventBus: bus, linkService: links });
const viewer = new PDFViewer({
  container: box, viewer: $("viewer"), eventBus: bus, linkService: links, findController: finder,
  removePageBorders: true, annotationMode: pdfjs.AnnotationMode.ENABLE,
  annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE, enableAutoLinking: false,
  ...(WEB && matchMedia("(pointer: coarse)").matches && { maxCanvasPixels: 5242880 }), // limite di memoria dei telefoni
  imagesRightClickMinSize: 24, // fa registrare a pdf.js dove sono le figure, per non invertirle nel tema scuro
});
links.setViewer(viewer);

function fitWidth() {
  const v = viewer.getPageView(0)?.viewport;
  if (!v) return;
  const margin = parseFloat(getComputedStyle($("viewer")).paddingRight) + 14;
  viewer.currentScale = Math.min(1.8, Math.max(.4, (box.clientWidth - margin - 3) / (v.width / viewer.currentScale))); // 3: pdf.js arrotonda la pagina per eccesso, e un punto in più farebbe comparire la barra di scorrimento
}
const zoom = f => { fit = false; viewer.currentScale = Math.min(6, Math.max(.3, viewer.currentScale * f)); };

let forzata = null; // posizione di una versione salvata, al posto dell'ultima
let restore = null; // posizione da riprendere, finché le pagine non sono pronte
bus.on("pagesinit", () => {
  if (fit) fitWidth(); else viewer.currentScale = restore.z;
  goTo(restore);
});
bus.on("pagesloaded", () => { goTo(restore); restore = null; layout(); });
bus.on("pagerendered", () => layout());
bus.on("textlayerrendered", async ({ source }) => {
  const divs = source.textLayer?.highlighter?.textDivs ?? [], m = margini;
  for (const i of await m?.(source.id) ?? []) divs[i]?.classList.add("margine");
});
/** Punto di lettura: pagina e frazione di pagina, valido anche con un'altra finestra o un altro zoom. */
function where() {
  let i = Math.max(1, viewer.currentPageNumber - 2);
  while (i < viewer.pagesCount && pageBox(i).y + pageBox(i).h <= box.scrollTop) i++;
  const p = pageBox(i);
  return { p: i, f: (box.scrollTop - p.y) / p.h, x: box.scrollLeft, fit, z: viewer.currentScale, n: viewer.pagesCount, t: Date.now() };
}
function goTo(w) {
  const p = w && pageBox(Math.min(w.p, viewer.pagesCount));
  if (p) { box.scrollTop = p.y + w.f * p.h; box.scrollLeft = w.x || 0; }
}
bus.on("scalechanging", () => requestAnimationFrame(layout));
bus.on("pagechanging", e => { if (document.activeElement !== $("page")) $("page").value = e.pageNumber; });
new ResizeObserver(() => { if (pdf) { if (fit) fitWidth(); layout(); } }).observe(box);
function barra() {
  const b = $("bar"), larga = () => b.scrollWidth > b.clientWidth;
  b.classList.remove("poca", "minima", "corta");
  if (larga()) b.classList.add("poca");
  if (larga()) b.classList.add("minima");
  if (larga()) b.classList.add("corta");
}
{ const o = new ResizeObserver(barra); for (const id of ["bar", "filter", "ai", "salva", "pages", "trad"]) o.observe($(id)); }

// ------------------------------------------------------------ apertura
/** `chi` ha cambiato il documento, se è lo stesso di prima: vedi `arriva` in controllo.js. */
async function openDoc(path, keepScroll = false, chi = "") {
  if (!path || (path === doc?.path && !keepScroll) || !(keepScroll ? await commit() : await leave()) || !(await accesso.consenti([path]))) return;
  const turn = ++opening;
  savePos();
  $("busytxt").textContent = /\.pdf$/i.test(path) ? T`Apro il documento…` : T`Word prepara le pagine… (solo la prima volta)`;
  $("busy").hidden = false;
  try {
    const d = await invoke("open_doc", { path });
    const data = await invoke("read_pdf", { path: d.path, impronta: d.impronta });
    const next = await apriPdf(data);
    if (turn !== opening) return next.loadingTask.destroy();
    savePos();
    const old = pdf, vecchio = old && { ...doc, pdf: old, margini }, libero = old && controllo.lascia(doc, old, margini, notes, chi), qui = S.schede.findIndex(s => s.path === doc?.path);
    if (doc?.path !== d.path) $("find").hidden = true;
    modifica.cambiato(doc?.path !== d.path);
    ({ note: notes, ...doc } = d);
    if (!S.schede.some(s => s.path === doc.path)) S.schede.splice(qui < 0 ? S.schede.length : qui + 1, 0, { path: doc.path, nome: doc.nome });
    pdf = next; margini = perDocumento(next); active = null; outline = []; orphans.clear();
    restore = forzata ?? S.pos[doc.path] ?? null; forzata = null;
    fit = restore?.fit ?? true;
    leggi(null); linguaDoc = null;
    S.aperto = doc.path;
    ricerca.cambiato();
    if (!modifica.attiva()) allinea(); // Modifica si è spenta cambiando documento
    disegnaModi();
    document.body.classList.remove("empty");
    viewer.setDocument(pdf); links.setDocument(pdf); finder.setDocument(pdf);
    controllo.chiudi();
    libero?.then(() => old.loadingTask.destroy()); // il testo di prima serve ancora per il confronto
    drawTabs();
    $("pages").textContent = "/ " + pdf.numPages;
    $("page").value = 1;
    win.setTitle(doc.nome + " – Postilla");
    remember(doc);
    drawHist();
    render();
    box.focus();
    await viewer.pagesPromise;
    if (turn !== opening) return;
    if (d.avviso) toast(d.avviso, { err: true });
    else if (d.importati) toast(d.importati === 1 ? "1 commento di Word aggiunto alle note" : `${d.importati} commenti di Word aggiunti alle note`);
    const indice = await readOutline(next).catch(() => []);
    if (turn === opening) outline = indice;
    if (turn === opening) await reanchor(next);
    if (turn === opening) controllo.arriva(doc, next, margini, chi, vecchio?.path === doc.path ? vecchio : null); // senza aspettarlo
    if (turn === opening) resumeDraft();
    const first = await (await next.getPage(1)).getTextContent();
    if (turn === opening && !first.items.some(i => i.str?.trim()))
      toast("La prima pagina non ha testo selezionabile (scansione?). Usa Ctrl + trascina per annotare un'area.");
  } catch (e) {
    if (turn === opening) {
      const m = e?.name === "PasswordException" ? "Il PDF è protetto da password: non posso aprirlo." : e;
      toast(m, { err: true });
    }
  } finally {
    if (turn === opening) $("busy").hidden = true;
  }
}

function savePos() {
  if (!doc || restore || !viewer.pagesCount) return;
  S.pos[doc.path] = where();
  ricorda();
}
let posTimer;
box.addEventListener("scroll", () => { clearTimeout(posTimer); posTimer = setTimeout(savePos, 200); });

/** Prima di lasciare il documento: salva la nota in corso e ricorda che la si stava scrivendo. */
async function leave() {
  const b = draft && { testo: $("txt").value, c: $("txt").selectionStart };
  if (!(await commit())) return false; // la bozza resta nel riquadro e in S.bozza
  if (b?.testo.trim()) S.bozza = { path: doc.path, id: active, ...b };
  savePos(); ricorda();
  return true;
}
/** Riapre il riquadro com'era, anche dopo una chiusura improvvisa. */
function resumeDraft() {
  const b = S.bozza;
  if (!b || b.path !== doc.path || draft) return;
  const n = b.id ? notes.find(n => n.id === b.id) : b.nota;
  if (!n) { S.bozza = null; return; }
  openPop(n, b);
}
/** Più documenti insieme: il primo si apre, gli altri aspettano nelle loro schede. */
async function openMany(scelti) {
  const paths = [];
  for (const p of scelti) {
    if (/\.postilla-ricerca$/i.test(p)) { await progetti.importa(p); continue; }
    if (/\.postilla-codifica$/i.test(p)) { await progetti.codifiche([p]); continue; }
    if (!/\.postilla$/i.test(p)) { paths.push(p); continue; }
    try { // un progetto apre il suo documento, ricreandolo se manca
      if (!(await accesso.consenti([p]))) continue;
      const [path, v] = await invoke("open_project", { path: p });
      if (v?.posizione) S.pos[path] = v.posizione;
      if (path) paths.push(path);
    } catch (e) { toast(e, { err: true }); }
  }
  if (!paths.length) return;
  pagine.chiudi();
  await openDoc(paths[0]);
  for (const path of paths.slice(1))
    if (!S.schede.some(s => s.path === path)) S.schede.push({ path, nome: path.split(/[\\/]/).pop() });
  ricorda(); drawTabs();
}
let occupata = false; // una scheda si sta trascinando o rinominando: non ridisegnarla sotto le mani
function drawTabs() {
  for (const b of document.querySelectorAll(".torna")) b.textContent = doc ? T`← Torna al documento` : T`← Home`;
  if (occupata) return;
  const pag = schedePagina(), fai = tabPagina;
  document.body.classList.toggle("schede", S.schede.length + pag.length > (stretto() && !pagine.aperta() ? 1 : 0));
  const piu = document.createElement("button");
  piu.id = "nuova"; piu.textContent = "+"; piu.title = T`Apri un altro documento`; piu.setAttribute("aria-label", piu.title);
  piu.onclick = pick;
  $("tabs").replaceChildren(...pag.filter(x => x.tipo === "progetti").map(fai), ...S.schede.map(s => {
    const t = el("tab"), n = document.createElement("span"), x = document.createElement("button");
    t.setAttribute("role", "tab"); t.setAttribute("aria-selected", s.path === doc?.path && !pagine.aperta()); t.title = s.path + "\n" + T`Trascina per spostarla, doppio clic per rinominare il file`; t.dataset.path = s.path;
    n.textContent = s.nome; x.textContent = "✕"; x.title = T`Chiudi (Ctrl+W)`; x.setAttribute("aria-label", T`Chiudi ${s.nome}`);
    t.onclick = () => { if (!occupata && !mossa) vaiA(s.path); };
    t.onpointerdown = e => trascina(e, t);
    t.onauxclick = e => { if (e.button === 1) closeTab(s.path); };
    x.onclick = e => { e.stopPropagation(); closeTab(s.path); };
    t.append(n, x);
    return t;
  }), ...pag.filter(x => x.tipo !== "progetti").map(fai), piu);
  $("tabs").querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
/** Le schede che non sono documenti: i progetti aperti stanno prima, le loro tabelle e la creazione di un progetto dopo. */
const paginate = () => S.pagine ??= { progetti: [], tabella: [], nuovop: false };
function schedePagina() {
  const p = paginate(), nome = id => archivio.progetti.get(id)?.nome, di = tipo => (p[tipo] = p[tipo].filter(nome)).map(id => ({ tipo, id }));
  return [...di("progetti").map(x => ({ ...x, nome: nome(x.id) })), ...di("tabella").map(x => ({ ...x, nome: p.tabella.length > 1 ? T`Tabella · ${nome(x.id)}` : T`Tabella`, titolo: T`Tabella di «${nome(x.id)}»` })), ...p.nuovop ? [{ tipo: "nuovop", nome: T`Nuovo progetto` }] : []];
}
const davanti = x => pagine.aperta() === x.tipo && (!x.id || S.progetto === x.id);
function tabPagina(s) {
  const t = el("tab pr"), n = document.createElement("span"), x = document.createElement("button");
  t.setAttribute("role", "tab"); t.setAttribute("aria-selected", davanti(s)); t.title = s.titolo ?? s.nome; t.dataset.pagina = s.tipo; if (s.id) t.dataset.id = s.id;
  n.textContent = s.nome; x.textContent = "✕"; x.title = T`Chiudi (Ctrl+W)`; x.setAttribute("aria-label", T`Chiudi ${s.nome}`);
  t.onclick = () => { if (!occupata) apriPagina(s.tipo, s.id); }; t.onauxclick = e => { if (e.button === 1) chiudiPagina(s); };
  x.onclick = e => { e.stopPropagation(); chiudiPagina(s); };
  t.append(n, x); return t;
}
/** Apre un progetto, la sua tabella o la creazione guidata, ognuno nella sua scheda. Prima si salva ciò che si sta scrivendo. */
async function apriPagina(tipo, id) {
  if (!(await commit())) return;
  const p = paginate();
  if (tipo === "nuovop") p.nuovop = true; else if (!p[tipo].includes(id)) p[tipo].push(id);
  ricorda();
  if (tipo === "nuovop") nuovo.apri(); else await progetti.apri(tipo, id);
  drawTabs();
}
function chiudiPagina(s) {
  const p = paginate(), era = davanti(s);
  if (s.tipo === "nuovop") p.nuovop = false; else p[s.tipo] = p[s.tipo].filter(id => id !== s.id);
  ricorda();
  if (era) pagine.chiudi(); else drawTabs();
}
/** Apre la scheda; il secondo clic di un doppio clic aspetta l'apertura già cominciata. */
let apertura = null;
function vaiA(path) {
  pagine.chiudi(); // le schede dei documenti portano sempre al documento, anche dalle altre pagine
  if (apertura?.path === path) return apertura.fine;
  const io = apertura = { path };
  return io.fine = openDoc(path).finally(() => { if (apertura === io) apertura = null; });
}

let mossa = false; // dopo un trascinamento il clic finale non apre la scheda
function trascina(e, t) {
  mossa = false;
  if (e.button || occupata || e.pointerType === "touch" || e.target.closest("button, input")) return;
  const x0 = e.clientX;
  t.setPointerCapture(e.pointerId);
  t.onpointermove = m => {
    if (!mossa && Math.abs(m.clientX - x0) < 6) return;
    if (!t.isConnected) return;
    mossa = occupata = true;
    t.classList.add("trascina");
    const meta = v => { const r = v.getBoundingClientRect(); return r.left + r.width / 2; };
    // Si spostano le vicine e non `t`: togliendola dalla pagina perderebbe il mouse.
    const altra = v => v?.classList.contains("tab") ? v : null;
    for (let v; (v = altra(t.previousElementSibling)) && m.clientX < meta(v);) t.after(v);
    for (let v; (v = altra(t.nextElementSibling)) && m.clientX > meta(v);) t.before(v);
    t.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  t.onpointerup = t.onpointercancel = () => {
    t.onpointermove = t.onpointerup = t.onpointercancel = null;
    if (!mossa) return;
    const ordine = [...$("tabs").querySelectorAll(".tab")].map(v => v.dataset.path);
    S.schede.sort((a, b) => ordine.indexOf(a.path) - ordine.indexOf(b.path));
    occupata = false; ricorda(); drawTabs();
  };
}
function spostaTab(d) {
  const i = S.schede.findIndex(s => s.path === doc?.path), j = i + d;
  if (i < 0 || j < 0 || j >= S.schede.length || occupata) return;
  [S.schede[i], S.schede[j]] = [S.schede[j], S.schede[i]];
  ricorda(); drawTabs();
}

$("tabs").addEventListener("dblclick", async e => {
  const path = e.target.closest(".tab")?.dataset.path;
  if (!path || occupata || e.target.closest("button, input")) return;
  await apertura?.fine;
  scriviNome(path);
});
/** Il titolo della scheda diventa un campo: Invio o un clic altrove rinomina, Esc annulla. */
function scriviNome(path) {
  const t = [...$("tabs").querySelectorAll(".tab")].find(t => t.dataset.path === path);
  if (!t || occupata) return;
  const { nome } = S.schede.find(s => s.path === path), punto = nome.lastIndexOf(".");
  const base = punto > 0 ? nome.slice(0, punto) : nome, est = nome.slice(base.length);
  const i = document.createElement("input");
  i.value = base; i.spellcheck = false; i.setAttribute("aria-label", T`Nuovo nome del file`);
  t.querySelector("span").replaceWith(i); i.after(est);
  t.classList.add("rinomina"); occupata = true;
  i.focus(); i.select();
  let stato = "";
  const chiudi = () => { stato = "chiuso"; occupata = false; drawTabs(); };
  const conferma = async daInvio => {
    if (stato) return;
    let n = i.value.trim();
    if (est && n.toLowerCase().endsWith(est.toLowerCase())) n = n.slice(0, -est.length);
    if (!n || n === base) return chiudi();
    stato = "attesa";
    const ok = await rinomina(path, n);
    if (ok || !daInvio) return chiudi();
    stato = ""; i.focus(); // nome rifiutato: si corregge qui
  };
  i.onkeydown = e => {
    if (e.key === "Enter") { e.preventDefault(); conferma(true); }
    else if (e.key === "Escape") { e.stopPropagation(); if (!stato) { chiudi(); box.focus(); } }
  };
  // Passando a un altro programma il campo resta aperto: un nome a metà non va applicato.
  i.onblur = () => { if (document.activeElement !== i) conferma(false); };
}
async function rinomina(path, nome, annulla = false) {
  if (path === doc?.path && !(await commit())) return false;
  while (polling) await new Promise(r => setTimeout(r, 20)); // il controllo periodico non deve vedere il file a metà
  polling = true;
  try {
    const vecchio = S.schede.find(s => s.path === path)?.nome ?? path.split(/[\\/]/).pop();
    const [nuovo, titolo, t] = await invoke("rename_doc", { path, nome });
    for (const m of [S.pos, S.storia, S.storiaRicerca ??= {}]) if (path in m && nuovo !== path) { m[nuovo] = m[path]; delete m[path]; }
    for (const d of [...S.schede, ...S.recenti]) if (d.path === path) { d.path = nuovo; d.nome = titolo; }
    for (const b of [S.bozza, S.bozzaRicerca]) if (b?.path === path) b.path = nuovo;
    if (S.aperto === path) S.aperto = nuovo;
    if (S.studiati) S.studiati = S.studiati.map(p => p === path ? nuovo : p);
    for (const h of Object.values(S.storiaRicerca).flatMap(h => [h, ...Object.values(h.p ?? {})])) for (const op of [...h.u, ...h.r]) for (const o of op.ops ?? []) if (o.path === path) o.path = nuovo;
    await archivio.carica().then(archivio.leggi).catch(() => {});
    controllo.rinomina(path, nuovo);
    if (doc?.path === path) { doc.path = nuovo; doc.nome = titolo; doc.note_mtime = t; win.setTitle(titolo + " – Postilla"); }
    await adesso().catch(() => {});
    drawTabs(); drawHome();
    libreria.aggiorna().then(drawHome).catch(() => {});
    toast(annulla ? T`Nome ripristinato: ${titolo}` : T`File rinominato: ${titolo}`, annulla ? {} : { button: "Annulla", run: () => rinomina(nuovo, vecchio.replace(/\.[^.]*$/, ""), true) });
    return true;
  } catch (e) { toast(e, { err: true }); return false; }
  finally { polling = false; }
}
function nextTab(d) {
  const pag = schedePagina(), l = [...pag.filter(x => x.tipo === "progetti"), ...S.schede, ...pag.filter(x => x.tipo !== "progetti")], n = l.length;
  const i = l.findIndex(s => pagine.aperta() ? s.tipo && davanti(s) : s.path && s.path === doc?.path), v = l[i < 0 ? 0 : (i + d + n) % n];
  if (v) v.tipo ? apriPagina(v.tipo, v.id) : vaiA(v.path);
}
async function closeTab(path) {
  const attuale = path === doc?.path;
  if (attuale && !(await leave())) return;
  const i = S.schede.findIndex(s => s.path === path);
  if (i < 0) return;
  S.schede.splice(i, 1);
  const vicina = S.schede[i] ?? S.schede[i - 1];
  if (attuale && vicina) await openDoc(vicina.path);
  if (attuale && doc?.path === path) home(); // nessun'altra scheda, o non si apre
  ricorda(); drawTabs(); aggiornaPagina();
}
/** Le schede aperte contano anche per le note e per chi sta creando un progetto. */
function aggiornaPagina() { note.aggiorna(); if (pagine.aperta() === "nuovop") nuovo.disegna(); }
/** Pagina iniziale; le schede restano. */
function home() {
  opening++;
  const old = pdf, libero = old && controllo.lascia(doc, old, margini, notes);
  controllo.chiudi();
  leggi(null); S.aperto = doc = pdf = null; notes = []; outline = []; active = null; restore = null; orphans.clear();
  document.body.classList.add("empty");
  viewer.setDocument(null); links.setDocument(null); finder.setDocument(null);
  ricerca.cambiato();
  libero?.then(() => old.loadingTask.destroy());
  $("marks").replaceChildren(); $("cards").replaceChildren(); $("busy").hidden = true;
  $("find").hidden = true;
  win.setTitle("Postilla");
  ricorda(); drawTabs(); drawHome();
}

function remember(d) {
  S.recenti = [{ path: d.path, nome: d.nome }, ...S.recenti.filter(x => x.path !== d.path)].slice(0, 15);
  ricorda();
}
const andiamoHome = async () => { if (doc && await leave()) home(); pagine.chiudi(); };
/** "oggi 11:42", "ieri 9:05", "27 dic 2026, 11:42" */
function quando(d) {
  if (isNaN(d)) return "";
  const ora = d.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" }), g = x => new Date(x).setHours(0, 0, 0, 0);
  const giorni = Math.round((g(Date.now()) - g(d)) / 864e5);
  return giorni === 0 ? T`oggi ${ora}` : giorni === 1 ? T`ieri ${ora}` : `${d.toLocaleDateString(LOC, { day: "numeric", month: "short", year: "numeric" })}, ${ora}`;
}
let giroHome = 0;
async function drawHome() {
  const g = ++giroHome, righe = [];
  if (WEB) { await libreria.aggiorna().catch(() => {}); if (g !== giroHome) return; }
  const lista = (id, titolo, docs) => {
    $(id).replaceChildren(...docs.map(d => {
      const w = S.pos[d.path], li = document.createElement("li"), info = w ? [T`pagina ${w.p} di ${w.n}`, quando(new Date(w.t))] : [];
      const b = libreria.riga(d, info.join(" · "));
      b.onclick = () => openDoc(d.path); li.append(b); righe.push({ d, b, info });
      if (WEB) {
        const x = document.createElement("button");
        x.className = "via"; x.textContent = T`Elimina`; x.setAttribute("aria-label", T`Elimina ${d.nome}`); x.onclick = () => elimina(d);
        li.append(x);
      }
      return li;
    }));
    $(titolo).hidden = !docs.length;
  };
  const recenti = S.recenti.filter(d => !S.schede.some(s => s.path === d.path));
  lista("aperti", "apertit", S.schede);
  lista("recent", "recentt", recenti);
  lista("dalpc", "dalpct", libreria.docs.filter(d => ![...S.schede, ...S.recenti].some(r => r.path === d.path)).slice(0, 6));
  const progetti = [...archivio.progetti.values()].sort((a, b) => (b.modificato ?? "").localeCompare(a.modificato ?? "")).slice(0, 8);
  $("hprogt").hidden = !progetti.length;
  const voci = progetti.map(p => {
    const li = document.createElement("li"), b = document.createElement("button"), nome = document.createElement("span"), sotto = document.createElement("small"), n = Object.keys(p.documenti ?? {}).length;
    nome.textContent = p.nome; sotto.textContent = n ? n === 1 ? T`1 documento` : T`${n} documenti` : T`Nessun documento, per adesso`; b.append(nome, sotto); b.onclick = () => apriPagina("progetti", p.id); li.append(b); return { p, n, li, sotto };
  });
  $("hprogetti").replaceChildren(...voci.map(v => v.li));
  const paths = [...new Set([...righe.map(r => r.d.path), ...progetti.flatMap(p => Object.values(p.documenti ?? {}).map(d => d.path))])];
  const [stato, letti] = await Promise.all([invoke("summary", { paths: righe.map(r => r.d.path) }).catch(() => []), paths.length ? invoke("read_research", { paths }).catch(() => []) : []]);
  if (g !== giroHome) return;
  const dati = new Map(paths.map((p, i) => [p, letti[i]?.dati]));
  for (const { p, n, sotto } of voci) if (n) {
    const chi = archivio.codice(p), finiti = Object.values(p.documenti).filter(d => FINITI.has(statoDi(soltanto(dati.get(d.path), archivio.mia(d.path, p)), chiaveCodifica(p, chi), { aperto: !!d.aperto }))).length;
    sotto.textContent = n === 1 ? finiti ? T`1 documento, completato` : T`1 documento, da completare` : T`${finiti} di ${n} documenti completati`;
  }
  stato.forEach(([esiste, aperte, tutte], i) => {
    const { d, b, info } = righe[i], note = aperte ? T`${aperte} da risolvere` : tutte ? T`revisione finita` : "";
    const mie = Object.values(dati.get(d.path)?.evidenze ?? {}).filter(e => archivio.libera(e, d.path)).length, prese = mie ? mie === 1 ? T`1 nota` : T`${mie} note` : "";
    b.classList.toggle("manca", !esiste);
    b.querySelector("small").textContent = [...(esiste ? [info[0], note, prese, info[1]] : [T`file spostato o eliminato`]), libreria.cartella(d)].filter(Boolean).join(" · ");
  });
}
/** Nel browser i documenti stanno dentro Postilla: è l'unico posto da cui toglierli. */
async function elimina(d) {
  if (!(await window.__TAURI__.chiedi(T`Eliminare «${d.nome}»?`, T`Spariscono da questo dispositivo il documento, le note e tutte le versioni salvate. Non si può annullare. Gli altri dispositivi e i file che hai esportato non cambiano.`, [["si", T`Elimina`]]))) return;
  try {
    await invoke("elimina_doc", { path: d.path });
    for (const k of ["schede", "recenti"]) S[k] = S[k].filter(x => x.path !== d.path);
    S.studiati = S.studiati?.filter(p => p !== d.path);
    controllo.dimentica(d.path); delete S.pos[d.path]; delete S.storia[d.path]; delete S.storiaRicerca?.[d.path];
    if (S.bozza?.path === d.path) S.bozza = null;
    if (S.bozzaRicerca?.path === d.path) S.bozzaRicerca = null;
    ricorda(); drawTabs(); drawHome();
    toast(`${d.nome} eliminato`);
  } catch (e) { toast(e, { err: true }); }
}
const pick = async () => openMany(await invoke("pick_files"));

// ------------------------------------------------------------ testo e posizioni
/** Testo di una pagina così come è nel livello selezionabile, con i nodi da cui proviene. `salta`: senza intestazione e piè di pagina. */
function flat(layer, salta) {
  let text = ""; const nodes = [];
  const w = document.createTreeWalker(layer, NodeFilter.SHOW_ALL, n => salta && n.classList?.contains("margine") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
  for (let n; (n = w.nextNode());) {
    if (n.nodeType === 3) { nodes.push({ n, at: text.length }); text += n.data; }
    else if (n.nodeName === "BR") text += "\n";
  }
  return { text, nodes };
}

const toView = (v, r) => [...v.convertToViewportPoint(r[0], r[1]), ...v.convertToViewportPoint(r[2], r[3])];
function toPdfRect(view, r) {
  const o = view.div.getBoundingClientRect();
  const [a, b] = view.viewport.convertToPdfPoint(r.left - o.left, r.top - o.top);
  const [c, d] = view.viewport.convertToPdfPoint(r.right - o.left, r.bottom - o.top);
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)].map(v => Math.round(v * 10) / 10);
}

/** Trasforma la selezione corrente in una nota nuova, anche se attraversa più pagine.
    Intestazioni, piè di pagina e numeri restano fuori, a meno che non sia selezionato solo quello. */
function fromSelection() {
  const sel = getSelection();
  if (!sel.rangeCount || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  return passaggio(range, true) ?? passaggio(range, false);
}
function passaggio(range, salta) {
  const aree = [], pezzi = []; let testo = "", prima = "", dopo = "", grezzo = "", cp = "", cd = "";
  for (const div of $("viewer").querySelectorAll(".page")) {
    if (!range.intersectsNode(div)) continue;
    const layer = div.querySelector(".textLayer");
    if (!layer) continue;
    const view = viewer.getPageView(+div.dataset.pageNumber - 1);
    const { text, nodes } = flat(layer, salta);
    let from = -1, to = -1; const rects = [], toccati = [], indici = new Map((view.textLayer?.highlighter?.textDivs ?? []).map((d, i) => [d, i]));
    for (const { n, at } of nodes) {
      if (!range.intersectsNode(n)) continue;
      const a = n === range.startContainer ? range.startOffset : 0;
      const b = n === range.endContainer ? range.endOffset : n.length;
      if (a >= b || !n.data.slice(a, b).trim()) continue;
      if (from < 0) from = at + a;
      to = at + b;
      const p = pezzo(n, indici);
      if (p) { const u = toccati.at(-1); if (u?.i === p.i) u.b = p.at + b; else toccati.push({ i: p.i, str: p.str, a: p.at + a, b: p.at + b }); }
      const r = document.createRange(); r.setStart(n, a); r.setEnd(n, b);
      for (const q of r.getClientRects()) if (q.width > .5) rects.push(toPdfRect(view, q));
    }
    if (from < 0) continue;
    if (!aree.length) { prima = oneLine(text.slice(Math.max(0, from - 80), from)); cp = text.slice(Math.max(0, from - 900), from); }
    dopo = oneLine(text.slice(to, to + 80)); cd = text.slice(to, to + 900);
    grezzo += (grezzo && "\n") + text.slice(from, to);
    testo += (testo && "\n") + clean(text.slice(from, to));
    aree.push({ pagina: view.id, rett: mergeRects(rects) }); pezzi.push({ pagina: view.id, pezzi: toccati });
  }
  return aree.length && testo ? { testo, prima, dopo, aree, contesto: { prima: cp, testo: grezzo, dopo: cd, pezzi } } : null;
}
/** A quale pezzo di testo del PDF appartiene un nodo, e da quale suo carattere comincia: la ricerca nel documento può averlo diviso. */
function pezzo(n, indici) {
  let d = n.parentElement;
  while (d && !indici.has(d)) d = d.parentElement;
  if (!d) return null;
  let at = 0;
  for (const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT); w.nextNode() && w.currentNode !== n;) at += w.currentNode.length;
  return { i: indici.get(d), at, str: d.textContent };
}

async function readOutline(d) {
  const out = [];
  const walk = async (items, l = 0) => {
    for (const it of items || []) {
      const dest = typeof it.dest === "string" ? await d.getDestination(it.dest) : it.dest;
      if (Array.isArray(dest) && dest[0]) {
        const p = typeof dest[0] === "object" ? await d.getPageIndex(dest[0]).catch(() => -1) : dest[0];
        const y = dest[1]?.name === "XYZ" ? dest[3] : dest[1]?.name === "FitH" ? dest[2] : null;
        if (p >= 0) out.push({ p: p + 1, y: y ?? 1e6, t: it.title.trim(), l });
      }
      await walk(it.items, l + 1);
    }
  };
  await walk(await d.getOutline());
  return out;
}
function sectionOf(a) {
  const y = Math.max(...a.rett.map(r => r[3]));
  return outline.filter(o => o.p < a.pagina || (o.p === a.pagina && o.y >= y - 4)).at(-1)?.t ?? "";
}

/** Se il documento è cambiato, ritrova nel nuovo testo i passaggi annotati. */
async function reanchor(d) {
  const stale = notes.filter(n => n.testo && n.impronta !== doc.impronta);
  if (!stale.length) return;
  const cache = new Map();
  let intere = false; // con intestazioni e piè di pagina: servono alle note scritte prima che venissero tolti
  const page = async p => {
    const k = p + "/" + intere;
    if (!cache.has(k)) {
      const { items: tutti, styles } = await (await d.getPage(p)).getTextContent({ includeMarkedContent: true }), salta = intere ? new Set() : await margini(p);
      const items = tutti.filter(i => i.str !== undefined).filter((_, i) => !salta.has(i));
      let raw = ""; const at = [];
      for (const it of items) { at.push(raw.length); raw += it.str + (it.hasEOL ? "\n" : ""); }
      cache.set(k, { items, at, styles, ...norm(raw) });
    }
    return cache.get(k);
  };
  const patches = [];
  for (const n of stale) {
    let q = norm(n.testo).out; const pre = norm(n.prima).out, post = norm(n.dopo).out;
    const order = Array.from({ length: d.numPages }, (_, i) => i + 1)
      .sort((a, b) => Math.abs(a - n.pagina) - Math.abs(b - n.pagina));
    let best = null;
    const cerca = async (q, pre, post) => {
    best = null;
    for (const p of q ? order : []) {
      const t = await page(p);
      for (let i = t.out.indexOf(q); i >= 0; i = t.out.indexOf(q, i + 1)) {
        let s = 0;
        while (s < pre.length && t.out[i - 1 - s] === pre[pre.length - 1 - s]) s++;
        let e = 0;
        while (e < post.length && t.out[i + q.length + e] === post[e]) e++;
        if (!best || s + e > best.score) best = { p, i, t, score: s + e };
      }
      if (best && (best.score >= 20 || q.length >= 40)) break;
    }
    return best;
    };
    intere = false; await cerca(q, pre, post);
    if (!best) { intere = true; await cerca(q, pre, post); intere = false; }
    if (!best && n.autore && q.length >= 24) {
      // Un passaggio lungo di Word può contenere rimandi o cambi di pagina: si segna dall'inizio alla fine riconoscibili.
      for (const k of [60, 30, 18]) if (q.length > k && await cerca(q.slice(0, k), pre, "")) {
        const coda = best.t.out.indexOf(q.slice(-18), best.i), fine = coda + 18 - best.i;
        let uguali = k; // se prosegue nella pagina dopo, si segna fin dove il testo coincide
        while (uguali < q.length && best.t.out[best.i + uguali] === q[uguali]) uguali++;
        q = coda > 0 && fine <= q.length * 1.3 + 40 ? best.t.out.slice(best.i, best.i + fine) : q.slice(0, uguali);
        break;
      }
    }
    // Un frammento breve senza contesto uguale non è una prova: meglio dirlo che indicare il punto sbagliato.
    if (!best || (q.length < 12 && best.score < 6)) { orphans.add(n.id); continue; }
    const { t, i, p } = best, from = t.map[i], to = t.map[i + q.length - 1] + 1, rects = [];
    t.items.forEach((it, k) => {
      const a = Math.max(0, from - t.at[k]), b = Math.min(it.str.length, to - t.at[k]);
      if (a >= b || !it.str.trim()) return;
      rects.push(rettangolo({ str: it.str, x: it.transform[4], y: it.transform[5], h: it.height, w: it.width, font: t.styles[it.fontName]?.fontFamily }, a, b));
    });
    const area = { pagina: p, rett: mergeRects(rects) };
    patches.push([n.id, { aree: [area], pagina: p, impronta: doc.impronta, sezione: sectionOf(area) }]);
  }
  if (patches.length && d === pdf) await write("patch_notes", { modifiche: patches }); else render();
}

// ------------------------------------------------------------ salvataggio
async function write(cmd, args) {
  const path = doc.path;
  try {
    const r = await invoke(cmd, { path, ...args });
    if (doc?.path === path) { notes = r.note; doc.note_mtime = r.note_mtime; render(); }
    return r;
  } catch (e) {
    toast(e, { err: true });
    return null;
  }
}
async function addNote(n) {
  const before = new Set(notes.map(x => x.id));
  const r = await write("add_note", { nota: n });
  const nuova = r?.note.find(x => !before.has(x.id));
  if (nuova) record({ k: "add", n: nuova });
  return nuova?.id;
}
async function editNote(id, dopo) {
  const old = notes.find(n => n.id === id);
  if (!old) return null;
  const prima = Object.fromEntries(Object.keys(dopo).map(k => [k, old[k] ?? ""]));
  const r = await write("patch_notes", { modifiche: [[id, dopo]] });
  if (r) record({ k: "mod", id, prima, dopo });
  return r;
}
async function removeNote(id) {
  const old = notes.find(n => n.id === id);
  if (!old || !(await write("delete_note", { id }))) return;
  if (scelto === id) scelto = null;
  if (active === id) active = null;
  paintActive(); luce();
  record({ k: "del", n: old });
  toast(old.originale ? T`Nota eliminata. La correzione resta nel testo` : "Nota eliminata", { button: "Annulla", run: () => replay(true) });
}

/** Il cestino sulla scheda: vale anche se la nota è aperta nel riquadro. */
async function togliNota(id) {
  if (draft?.id === id) closePop(); else if (!(await commit())) return;
  await removeNote(id);
}
async function togliRisposta(id) {
  if (await commit() && await editNote(id, { risposta: "" })) toast(T`Risposta eliminata`, { button: T`Annulla`, run: () => replay(true) });
}
/** Toglie dal testo una sola modifica: la correzione di una nota o una fatta a mano. Se è l'ultima cosa fatta è come Ctrl+Z, e il file torna identico. */
async function rimetti(n, op, fai) {
  if (applicando || replaying || !(await commit())) return;
  const u = storia().u.at(-1);
  if (u?.k === "testo" && !u.torna && u === op && u.a === doc.impronta && modifica.inMemoria(u.da)) return replay(true);
  if (await fai(n)) toast(T`Rimesso il testo di prima`, { button: T`Annulla`, run: () => replay(true) });
}
const ritira = id => { const n = notes.find(n => n.id === id); return n && rimetti(n, storia().u.findLast(o => o.id === id && o.k === "testo"), modifica.ritira); };

// Storia per documento: resta disponibile anche dopo aver chiuso l'app.
const storia = () => S.storia[doc.path] ??= { u: [], r: [] };
const COSA = { add: T`nuova nota`, del: T`nota eliminata`, mod: T`modifica alla nota`, testo: T`modifica al testo` };
const cosaNota = op => op.torna ? T`correzione dell'AI tolta` : op.k === "testo" && op.id ? T`correzione dell'AI` : COSA[op.k];
function record(op) {
  const h = storia();
  h.u.push(op); h.r = [];
  if (h.u.length > 100) h.u.shift();
  ricorda(); drawHist();
}
function drawHist() {
  mie.aggiorna(); // senza aspettarlo
  const h = ricerca.attiva() ? ricerca.storia() : storia(), cosa = ricerca.attiva() ? ricerca.cosa : cosaNota;
  for (const [id, l, nome, tasto] of [["undo", h.u, T`Annulla`, tasti("Ctrl+Z")], ["redo", h.r, T`Ripeti`, tasti("Ctrl+Y")]]) {
    $(id).disabled = !l.length;
    $(id).title = l.length ? `${nome}: ${cosa(l.at(-1))} (${tasto})` : `${nome} (${tasto})`;
  }
}
let replaying = false;
async function replay(back) {
  if (ricerca.attiva()) return ricerca.annulla(back);
  if (!doc || replaying) return;
  const h = storia(), from = back ? h.u : h.r, to = back ? h.r : h.u, op = from.at(-1);
  if (!op) return toast(back ? "Niente da annullare" : "Niente da ripetere");
  replaying = true;
  try {
    if (op.k === "testo") {
      const esito = await modifica.ripristina(...(back ? [op.a, op.da] : [op.da, op.a]), !op.id || back !== !!op.torna, op.id && notes.some(n => n.id === op.id) ? () => write("patch_notes", { modifiche: [[op.id, back ? op.prima : op.dopo]] }) : undefined); // se il file è bloccato va in errore qui: il passaggio resta e si può riprovare
      from.pop();
      const versioni = { button: "Versioni", run: () => $("salvap").showPopover() };
      if (esito === "cambiato") return toast(`Il documento è cambiato fuori da Postilla: ${back ? "non annullo" : "non ripeto"} la modifica al testo, per non cancellare quei cambiamenti.`, { ...versioni, err: true });
      if (esito === "perso") return toast("Questa modifica è di prima dell'ultima chiusura: per tornare indietro usa le versioni.", versioni);
      to.push(op);
      return toast(back ? T`Annullata: ${cosaNota(op)}` : T`Ripetuta: ${cosaNota(op)}`, { breve: true });
    }
    const c = notes.find(n => n.id === (op.id ?? op.n.id));
    let ok = true, id = op.id ?? op.n.id;
    if (op.k === "mod") {
      if (!c) { from.pop(); return toast("Quella nota non esiste più"); }
      ok = await write("patch_notes", { modifiche: [[op.id, back ? op.prima : op.dopo]] });
    } else if ((op.k === "add") === back) {
      if (c) { op.n = c; ok = await write("delete_note", { id }); }
      id = null;
    } else if (!c) ok = await write("add_note", { nota: op.n });
    if (!ok) return;
    from.pop(); to.push(op);
    active = id; if (id) reveal(id);
    paintActive();
    toast(back ? T`Annullato: ${COSA[op.k]}` : T`Ripetuto: ${COSA[op.k]}`, { breve: true });
  } catch (e) { toast(e, { err: true }); }
  finally { replaying = false; ricorda(); drawHist(); }
}
const toggleDone = id => {
  const n = notes.find(n => n.id === id);
  return n && editNote(id, { stato: n.stato === "risolta" ? "aperta" : "risolta" });
};

/**
 * La risposta dell'AI può prendere il posto del passaggio: "certa" se l'AI l'ha detto, "forse" se la risposta è arrivata
 * per un'altra via (file delle note, collegamento non aggiornato) e può anche essere una spiegazione: la conferma chi legge.
 */
function proposta(n) {
  if (!n.risposta?.trim() || !n.testo || n.stato === "risolta" || orphans.has(n.id) || !/\.(pdf|docx)$/i.test(doc.path)) return "";
  if (oneLine(n.risposta) === oneLine(n.testo)) return ""; // non c'è nulla da cambiare
  if (n.proposta === true) return tipoOf(n) === "domanda" ? "" : "certa";
  return n.proposta === undefined && tipoOf(n) === "correggi" && !n.autore ? "forse" : "";
}
let applicando = false;
async function applicaNota(id) {
  if (applicando || !(await commit())) return;
  const n = notes.find(n => n.id === id), p = n && proposta(n);
  if (p === "certa") { if (await modifica.correggi(n)) toast(T`Correzione applicata`, { button: T`Annulla`, run: () => replay(true) }); }
  else if (p) { active = id; reveal(id); paintActive(); await modifica.proponi(n); }
}
/** Il pulsante in alto: mette nel testo le correzioni pronte; se non ce ne sono, aiuta a darle le note: vedi consiglio.js. */
async function applicaAI() {
  if (!pdf || applicando || !(await commit())) return;
  const { path } = doc, pronte = sorted(notes.filter(proposta)), certe = pronte.filter(n => proposta(n) === "certa");
  if (WEB || !pronte.length) return chiediAI();
  if (!certe.length) return applicaNota(pronte[0].id);
  let fatte = 0;
  applicando = true;
  try {
    for (const { id } of certe) {
      const n = notes.find(n => n.id === id);
      if (doc?.path !== path) return;
      if (n && proposta(n) === "certa" && await modifica.correggi(n)) fatte++;
    }
  } finally { applicando = false; }
  const restano = notes.filter(proposta).length;
  if (!fatte) return; // l'avviso di che cosa non va è già a schermo
  const testo = fatte === 1 ? T`Correzione applicata` : T`${fatte} correzioni applicate. Ctrl+Z le annulla una alla volta`;
  toast(restano ? testo + "\n" + (restano === 1 ? T`1 è da controllare: premi Applica sulla sua nota` : T`${restano} sono da controllare: premi Applica sulla loro nota`) : testo, fatte === 1 ? { button: T`Annulla`, run: () => replay(true) } : {});
}
/** Lo segna il collegamento (src/ai.rs); quello di una versione precedente non lo fa, ma `proposta` su una nota l'ha scritta per forza lui. */
const aiCollegata = async () => !WEB && (notes.some(n => typeof n.proposta === "boolean") || await invoke("ai_collegata").catch(() => false));
async function chiediAI() {
  const aperte = notes.filter(n => n.stato !== "risolta"), collegata = await aiCollegata();
  const che = cheFare({ web: WEB, collegata, copia: S.copiaNote, aperte });
  if (che === "scrivi") return toast(T`Non ci sono note aperte. Seleziona un passaggio e scrivi una nota: poi la tua AI può risponderti.`, { lungo: true });
  if (che !== "consiglio") return copyForAI({ chiedi: T`Chiedi alla tua AI di rispondere alle note di Postilla. Le ho anche copiate, se preferisci incollarle nella sua chat.`,
    leggi: T`Le note aperte hanno già una risposta: la trovi accanto al testo. Le ho copiate, se vuoi chiedere altro alla tua AI.` }[che]);
  $("consnote").hidden = $("conscopia").hidden = !aperte.length; $("consvuoto").hidden = !!aperte.length;
  $("consiglio").showModal(); $("conscoll").focus();
}
$("conscoll").onclick = () => { $("consiglio").close(); collega(); };
$("conscopia").onclick = () => { $("consiglio").close(); S.copiaNote = true; ricorda(); copyForAI(); }; // d'ora in poi le copia subito

// ------------------------------------------------------------ disegno di evidenziazioni e margine
const el = (cls, text) => { const e = document.createElement("div"); e.className = cls; if (text != null) e.textContent = text; return e; };
const visible = () => notes.filter(n => showDone || n.stato !== "risolta");
const CESTINO = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M2 4h12M6 4V2h4v2M3.5 4l.8 10h7.4l.8-10M6.6 7v4.5M9.4 7v4.5"/></svg>';
const tipoOf = n => TIPI[n.tipo] ? n.tipo : "correggi";

/** Il pulsante dice che cosa farà: copiare le note o applicare le correzioni pronte, e quante sono: l'elenco delle note non trovate cambia dopo il disegno. */
function disegnaAI() {
  const n = WEB || !doc ? 0 : notes.filter(proposta).length;
  $("ai").textContent = n ? T`Applica · ${n}` : T`Copia per l'AI`;
  $("ai").title = n ? T`Applica le modifiche con l'AI: mette nel documento quelle proposte. Si annulla con Ctrl+Z` : T`Copia le note aperte, da incollare nella chat dell'AI (Ctrl+Maiusc+C)`;
}
function render() {
  const open = notes.filter(n => n.stato !== "risolta").length, done = notes.length - open;
  $("filter").textContent = (open === 1 ? T`1 aperta` : T`${open} aperte`) + " · " + (done === 1 ? T`1 risolta` : T`${done} risolte`);
  disegnaAI();
  $("filter").setAttribute("aria-pressed", !showDone);
  $("cards").replaceChildren(...visible().map(n => {
    const c = el(`card t-${tipoOf(n)} ${n.stato === "risolta" ? "risolta" : ""}`);
    c.dataset.id = n.id;
    if (n.autore) c.append(el("aut", n.autore));
    if (tipoOf(n) !== "correggi") c.append(el("tipo", TIPI[tipoOf(n)]));
    c.append(el("com", n.commento));
    if (n.integrazione) c.append(el("mia", n.integrazione));
    const fatti = n.stato === "risolta" && n.originale ? [controllo.confrontati(oneLine(n.originale), oneLine(n.scritto))] : controllo.diNota(n.id);
    if (n.risposta && !(n.stato === "risolta" && n.originale)) c.append(el("ris", n.risposta));
    if (fatti.length) { const f = el("fatti"); f.append(...fatti); c.append(f); }
    const fai = el("fai"), tasto = (cls, testo, titolo, run) => { const a = document.createElement("button"); a.className = cls; a.textContent = testo; a.title = titolo; a.onclick = e => { e.stopPropagation(); run(n.id); }; fai.append(a); };
    if (proposta(n)) tasto("applica", T`Applica`, T`Mette questa proposta al posto del passaggio. Si annulla con Ctrl+Z`, applicaNota);
    if (n.risposta && n.eliminare === true && n.stato !== "risolta") { // il commento non ha senso: lo dice l'AI, decide l'utente
      c.append(el("warn", T`La tua AI consiglia di eliminare questa nota`));
      tasto("applica", T`Elimina nota`, T`Elimina la nota (Ctrl+Canc)`, togliNota);
    }
    if (n.risposta && n.stato !== "risolta") tasto("torna", T`Elimina risposta`, T`Toglie la risposta dell'AI e lascia la nota. Si annulla con Ctrl+Z`, togliRisposta);
    if (n.originale && n.scritto && !orphans.has(n.id)) tasto("torna", T`Rimetti il testo di prima`, T`Toglie dal testo questa correzione e riapre la nota. Si annulla con Ctrl+Z`, ritira);
    if (fai.childElementCount) c.append(fai);
    if (orphans.has(n.id)) c.append(el("warn", n.aree.length ? T`Testo cambiato: «${n.testo.slice(0, 60)}»` : T`Punto non trovato nelle pagine: «${n.testo.slice(0, 60)}»`));
    else if (n.autore && !n.testo) c.append(el("warn", T`Word non indica il punto di questo commento`));
    const b = document.createElement("button");
    b.className = "ok"; b.textContent = "✓"; b.title = n.stato === "risolta" ? T`Riapri (R)` : T`Segna risolta (R)`;
    b.setAttribute("aria-label", b.title);
    b.onclick = e => { e.stopPropagation(); toggleDone(n.id); };
    const x = document.createElement("button");
    x.className = "cest"; x.title = T`Elimina la nota (Ctrl+Canc)`; x.setAttribute("aria-label", x.title); x.innerHTML = CESTINO;
    x.onclick = e => { e.stopPropagation(); togliNota(n.id); };
    c.append(b, x);
    c.onclick = async () => { mostraElenco(false); await edit(n.id); if (draft?.id === n.id) { scelto = n.id; luce(); } };
    return c;
  }), ...controllo.schede(), ...mie.schede());
  if (!ricerca.attiva()) $("noteb").textContent = notes.length ? T`Elenco · ${open}` : T`Elenco`;
  $("elencov").hidden = !!notes.length;
  layout();
}

const pageBox = p => {
  const v = viewer.getPageView(p - 1);
  return v && { v, x: v.div.offsetLeft, y: v.div.offsetTop, w: v.div.offsetWidth, h: v.div.offsetHeight };
};
function screenRects(n) {
  return n.aree.flatMap(a => {
    const p = pageBox(a.pagina);
    return p ? a.rett.map(r => {
      const [x1, y1, x2, y2] = toView(p.v.viewport, r);
      return { x: p.x + Math.min(x1, x2), y: p.y + Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
    }) : [];
  });
}
function drawMarks(n, extra = "") {
  return screenRects(n).map(r => {
    const m = el(`mark t-${tipoOf(n)} ${n.testo ? "" : "area"} ${n.stato === "risolta" ? "risolta" : ""} ${extra}`);
    if (n.id) m.dataset.id = n.id;
    m.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
    return m;
  });
}
/** Le figure tornano ai colori originali nel tema scuro. Una scansione a tutta pagina resta invertita. */
function figure() {
  const out = [];
  for (const v of viewer.getCachedPageViews()) {
    const c = v.imageCoordinates, p = c?.length && pageBox(v.id);
    for (let i = 0; p && i < c.length; i += 6) {
      const xs = [c[i], c[i + 2], c[i + 4], c[i + 2] + c[i + 4] - c[i]], ys = [c[i + 1], c[i + 3], c[i + 5], c[i + 3] + c[i + 5] - c[i + 1]];
      const x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys)), w = Math.min(1, Math.max(...xs)) - x, h = Math.min(1, Math.max(...ys)) - y;
      if (w * h > .6 || w * p.w < 24 || h * p.h < 24) continue;
      const f = el("figura");
      f.style.cssText = `left:${p.x + x * p.w}px;top:${p.y + y * p.h}px;width:${w * p.w}px;height:${h * p.h}px`;
      out.push(f);
    }
  }
  return out;
}
function layout() {
  if (!pdf || !viewer.pagesCount) return;
  if (ricerca.attiva()) { luce(); $("marks").replaceChildren(...figure(), ...ricerca.segni()); ricerca.colloca(); return; } // le note di revisione riposano
  const vis = visible();
  const marks = vis.filter(n => !orphans.has(n.id) && n.id !== draft?.id).flatMap(n => drawMarks(n));
  if (draft) marks.push(...drawMarks(draft, "on"));
  $("marks").replaceChildren(...figure(), ...marks, ...controllo.segni());
  const items = [...vis, ...controllo.altri(), ...mie.altri()].map(n => {
    const r = screenRects(n)[0], p = pageBox(n.pagina);
    return { c: $("cards").querySelector(`[data-id="${CSS.escape(n.id)}"]`), y: r?.y ?? p?.y ?? 0, x: r?.x ?? 0 };
  }).sort((a, b) => a.y - b.y || a.x - b.x);
  const right = Math.max(0, ...Array.from({ length: Math.min(viewer.pagesCount, 1) }, () => { const p = pageBox(viewer.currentPageNumber); return p ? p.x + p.w : 0; }));
  const hs = items.map(i => i.c.offsetHeight);
  let bottom = 0;
  items.forEach((i, k) => {
    const y = Math.max(i.y, bottom);
    i.c.style.left = right + 16 + "px"; i.c.style.top = y + "px"; i.c.style.order = k;
    bottom = y + hs[k] + 12;
  });
  paintActive(); luce();
  if (draft) placePop();
  modifica.colloca();
  placeTrads();
}
function paintActive() {
  for (const e of document.querySelectorAll("#cards .card, #marks .mark[data-id]"))
    e.classList.toggle("on", acceso(e.dataset.id));
}
const acceso = id => id === (draft?.id ?? active) || id === hoverId || id === scelto;
let scelto = null;              // ciò che si è scelto dalla colonna, dalla fascia dei cambiamenti o con la tastiera
let hoverId = null, diLato = false; // ciò che sta sotto il mouse; diLato: nella colonna e non nella pagina
/** Scurisce la pagina e lascia in luce il passaggio scelto: su un foglio bianco un colore in più non basta a trovarlo. */
function luce() {
  const id = (diLato && hoverId) || scelto, n = id && !ricerca.attiva() && !modifica.inCorso() && (notes.find(n => n.id === id && !orphans.has(id)) ?? controllo.trova(id) ?? mie.trova(id));
  const rs = n ? screenRects(n) : [], prima = $("luce").childElementCount;
  $("luce").classList.toggle("nuova", !prima);
  $("luce").replaceChildren(...!rs.length ? [] : [...viewer.getCachedPageViews()].map(v => {
    const p = pageBox(v.id), o = el("buio");
    o.style.cssText = `left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px`;
    o.innerHTML = `<svg width="100%" height="100%"><mask id="buio${v.id}"><rect width="100%" height="100%" fill="#fff"/>${rs.map(r => [r, r.w < 12 ? 26 : 5]).map(([r, b]) => `<rect x="${r.x - p.x - b}" y="${r.y - p.y - 4}" width="${r.w + 2 * b}" height="${r.h + 8}"/>`).join("")}</mask><rect width="100%" height="100%" mask="url(#buio${v.id})"/></svg>`;
    return o;
  }));
}
function reveal(id) {
  const n = notes.find(n => n.id === id);
  if (n) rivela(screenRects(n)[0]?.y ?? pageBox(n.pagina)?.y);
}
function rivela(y) {
  if (y != null && (y < box.scrollTop + 40 || y > box.scrollTop + box.clientHeight - 260))
    box.scrollTop = Math.max(0, y - box.clientHeight * .3);
}

// ------------------------------------------------------------ scrittura della nota
/** Il commento di un revisore non si riscrive: accanto si aggiunge la propria indicazione. */
const campo = n => n.autore ? "integrazione" : "commento";
function openPop(n, ripresa) {
  const { contesto, ...nota } = n;
  draft = { tipo: "correggi", stato: "aperta", commento: "", ...nota };
  $("txt").value = ripresa?.testo ?? draft[campo(draft)] ?? "";
  $("revisore").hidden = !draft.autore;
  if (draft.autore) { const b = document.createElement("b"); b.textContent = draft.autore; $("revisore").replaceChildren(b, draft.commento); }
  $("txt").placeholder = draft.autore ? T`La tua risposta, o come gestirlo (facoltativo)` : T`Cosa non va qui?`;
  $("preply").textContent = draft.risposta || "";
  $("pdel").hidden = !draft.id;
  setTipo(draft.tipo);
  $("pop").hidden = false;
  document.body.classList.add("scrive");
  layout();
  // Sul telefono una nota già scritta si legge prima di tutto: la tastiera compare toccando il testo.
  if (!(dito && draft.id)) $("txt").focus({ preventScroll: true });
  if (ripresa) { $("txt").setSelectionRange(ripresa.c, ripresa.c); reveal(draft.id); }
  popInView();
  keepDraft();
  dove = contesto ?? draft;
  trad.mostra($("trads"), dove, docLang, placeTrads);
}
let dove = null, linguaDoc = null;
/** Il passaggio da tradurre dove non si apre una nota: la selezione mentre si legge soltanto, il passaggio nelle Note e nella codifica. */
let letta = null;
function leggi(n) {
  if (!n && !letta) return;
  letta = n; dove = n?.contesto ?? n;
  trad.mostra($("trads"), dove, docLang, placeTrads, soloLettura());
}
trad.suCambio(() => {
  layout();
  if (draft || letta) trad.mostra($("trads"), dove, docLang, placeTrads, true);
  else if (S.trad.on) toast(modifica.attiva() ? T`Mentre modifichi il testo non si traduce: spegni Modifica, poi seleziona ciò che vuoi tradurre.` : T`Traduci è acceso: seleziona una parola o una frase nel documento.`);
});
/** Lingua del documento, dalle prime pagine: serve quando la selezione è troppo breve per capirlo. */
const docLang = () => linguaDoc ??= (async () => {
  let t = "";
  for (let p = 1; p <= Math.min(5, pdf.numPages) && t.length < 4000; p++) t += (await (await pdf.getPage(p)).getTextContent()).items.map(i => i.str ?? "").join(" ") + " ";
  return invoke("detect_lang", { testo: t.slice(0, 6000) });
})();
/** Copia continua della nota in scrittura: sopravvive anche a un blocco del PC. */
function keepDraft() {
  if (!draft) return;
  const testo = $("txt").value;
  S.bozza = testo.trim() ? { path: doc.path, id: draft.id, nota: draft, testo, c: $("txt").selectionStart } : null;
  ricorda();
}
$("txt").addEventListener("input", keepDraft);
function popInView() {
  if (stretto()) { // il riquadro è in basso: il passaggio va tenuto nella parte alta
    const r = screenRects(draft)[0], alto = r && r.y - box.scrollTop;
    if (r && (alto < 20 || alto > box.clientHeight * .25)) box.scrollTop = r.y - 60;
    return;
  }
  const b = $("pop").offsetTop + $("pop").offsetHeight + 12 - (box.scrollTop + box.clientHeight);
  if (b > 0) box.scrollTop += b;
}
function setTipo(t) {
  draft.tipo = t;
  for (const b of document.querySelectorAll("#types [data-t]")) b.setAttribute("aria-pressed", b.dataset.t === t);
  for (const m of document.querySelectorAll("#marks .mark.on")) m.className = m.className.replace(/t-\w+/, "t-" + t);
}
function placePop() {
  const rs = screenRects(draft), l = rs.at(-1);
  const p = l ?? { x: 20, y: pageBox(draft.pagina || 1)?.y ?? 0, h: 20, w: 0 };
  // Con la traduzione attiva la nota lascia libera la colonna di destra.
  const max = box.scrollLeft + (S.trad.on ? colonna() : box.clientWidth) - $("pop").offsetWidth - 12;
  $("pop").style.left = Math.max(box.scrollLeft + 8, Math.min(p.x, max)) + "px";
  $("pop").style.top = p.y + p.h + 8 + "px";
}
/** Bordo sinistro della colonna delle note, sempre dentro la finestra. */
function colonna() {
  const p = pageBox(viewer.currentPageNumber), w = innerWidth <= 900 ? 212 : 286;
  return Math.min((p ? p.x + p.w + 14 : Infinity) - box.scrollLeft, box.clientWidth - w - 8);
}
/** La traduzione sta in cima alla colonna; scende in fondo solo se coprirebbe il testo selezionato. */
function placeTrads() {
  const t = $("trads"), n = draft ?? letta;
  if (!t.firstChild || !n) return;
  if (ricerca.attiva()) { t.style.left = ""; t.classList.remove("basso"); return; } // sopra l'elenco delle evidenze: vedi style.css
  const x = colonna();
  t.style.left = x + "px";
  t.classList.remove("basso");
  const a = t.offsetTop + box.scrollTop, b = a + t.offsetHeight;
  t.classList.toggle("basso", screenRects(n).some(r => r.x + r.w - box.scrollLeft > x && r.y < b && r.y + r.h > a));
}
box.addEventListener("scroll", placeTrads, { passive: true });
function closePop() {
  trad.mostra($("trads"), null);
  draft = scelto = null; S.bozza = null; ricorda();
  $("pop").hidden = true;
  document.body.classList.remove("scrive");
  layout();
  box.focus({ preventScroll: true });
}
/** Chiude il riquadro salvando ciò che c'è. `force`: salva anche una nota nuova senza testo. */
let committing = null;
function commit(force = false) {
  if (modifica.inCorso()) return modifica.applica();
  if (ricerca.inCorso()) return ricerca.salva();
  return committing ??= (async () => {
    if (!draft) return true;
    const d = draft, commento = $("txt").value.trim();
    if (d.id) {
      const old = notes.find(n => n.id === d.id), m = {};
      if (old && commento !== (old[campo(old)] ?? "")) m[campo(old)] = commento;
      if (old && d.tipo !== old.tipo) m.tipo = d.tipo;
      if (old?.eliminare && Object.keys(m).length) m.eliminare = false; // riscritta: il consiglio valeva per il commento di prima
      if (Object.keys(m).length && !(await editNote(d.id, m))) return false;
      active = d.id;
    } else if (commento || force) {
      const id = await addNote({ ...d, commento });
      if (!id) return false; // il testo resta nel riquadro: non si perde nulla
      active = id;
    }
    if (draft === d) closePop();
    return true;
  })().finally(() => { committing = null; });
}
async function edit(id) {
  if (draft?.id === id || ((draft || committing) && !(await commit()))) return;
  const n = notes.find(n => n.id === id);
  if (!n) return;
  active = id; reveal(id); openPop(n);
}
async function startNew(part) {
  if (ricerca.attiva()) return ricerca.prendi(part);
  openPop({ ...part, pagina: part.aree[0].pagina, sezione: sectionOf(part.aree[0]), impronta: doc.impronta, creata: new Date().toISOString() });
}

$("types").addEventListener("mousedown", e => e.preventDefault());
$("types").addEventListener("click", e => { const t = e.target.dataset.t; if (t && draft) { setTipo(t); $("txt").focus(); } });
$("pdel").onclick = () => togliNota(draft?.id);
/** Chiude senza salvare; il testo scritto si può ancora recuperare. */
function lascia() {
  const d = draft, testo = $("txt").value, c = $("txt").selectionStart, path = doc.path;
  closePop();
  if (testo.trim() && testo.trim() !== (d[campo(d)] ?? ""))
    toast("Testo della nota scartato", { button: "Recupera", run: async () => { if (doc?.path === path && await commit()) openPop(d, { testo, c }); } });
}
$("psi").onclick = () => commit(true); $("pno").onclick = lascia;
$("txt").addEventListener("keydown", e => {
  if (e.isComposing) return;
  const s = $("txt");
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commit(true); }
  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); lascia(); }
  else if ((APPLE ? e.metaKey : e.altKey) && "123".includes(e.key)) { e.preventDefault(); setTipo(Object.keys(TIPI)[e.key - 1]); }
  else if (tastoElimina(e) && draft.id) { e.preventDefault(); $("pdel").click(); }
  // Ctrl+C senza nulla di selezionato nella nota copia il passaggio del documento.
  else if (comando(e) && !e.shiftKey && e.key.toLowerCase() === "c" && s.selectionStart === s.selectionEnd && draft.testo) {
    e.preventDefault(); navigator.clipboard.writeText(draft.testo); toast("Testo copiato");
  }
});

// ------------------------------------------------------------ mouse
const tra = (e, l) => {
  const o = box.getBoundingClientRect(), x = e.clientX - o.left + box.scrollLeft, y = e.clientY - o.top + box.scrollTop;
  return l.filter(n => screenRects(n).some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h));
};
const hit = e => tra(e, visible().filter(n => !orphans.has(n.id))).sort((a, b) => a.testo.length - b.testo.length)[0];
const sottoMouse = e => hit(e) ?? tra(e, controllo.altri())[0];
/** Rilasciando nel bianco si arriva in fondo (o all'inizio) della riga accanto: altrimenti si perdono le ultime lettere. */
function fineRiga(e, sel) {
  const pagina = box.contains(e.target) && [...$("viewer").querySelectorAll(".page")].find(p => { const r = p.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
  if (!pagina || !sel.anchorNode) return;
  const x = e.clientX, y = e.clientY, giuLungo = y >= giu.y;
  const inizio = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode, da = inizio.getBoundingClientRect();
  const pezzi = [...pagina.querySelectorAll(`.textLayer span${inizio.closest(".margine") ? "" : ":not(.margine)"}`)].filter(s => s.firstChild?.nodeType === 3 && s.textContent.trim())
    .map(s => ({ s, r: s.getBoundingClientRect() })).filter(p => p.r.width);
  // Nelle pagine a colonne si resta nella colonna da cui si è partiti.
  const colonna = pezzi.filter(p => p.r.left < da.right && p.r.right > da.left);
  for (const gruppo of [colonna, pezzi]) {
    let riga = gruppo.filter(p => y >= p.r.top - 1 && y <= p.r.bottom + 1), dopo = null;
    if (!riga.length) { // tra due righe: in basso si chiude quella sopra, in alto si parte da quella sotto
      riga = gruppo.filter(p => giuLungo ? p.r.bottom < y : p.r.top > y); dopo = giuLungo;
      const orlo = giuLungo ? Math.max(...riga.map(p => p.r.bottom)) : Math.min(...riga.map(p => p.r.top));
      riga = riga.filter(p => Math.abs((giuLungo ? p.r.bottom : p.r.top) - orlo) < p.r.height / 2);
    }
    if (!riga.length) continue;
    const dist = p => dopo === null ? Math.max(p.r.left - x, x - p.r.right, 0) : dopo ? -p.r.right : p.r.left;
    const { s, r } = riga.reduce((a, b) => dist(b) < dist(a) ? b : a), n = s.firstChild;
    sel.extend(n, dopo ?? x > (r.left + r.right) / 2 ? n.length : 0);
    return;
  }
}
/** Dopo un trascinamento la selezione finisce dove si rilascia il mouse, anche se l'ultimo movimento è andato perso. */
function finishSelection(e) {
  const sel = getSelection();
  if (!giu || e.detail > 1 || sel.isCollapsed || Math.hypot(e.clientX - giu.x, e.clientY - giu.y) < 6) return;
  if (!e.target.closest?.(".textLayer span")) return fineRiga(e, sel);
  const r = !document.caretPositionFromPoint && document.caretRangeFromPoint?.(e.clientX, e.clientY); // Safari meno recenti
  const c = r ? { offsetNode: r.startContainer, offset: r.startOffset } : document.caretPositionFromPoint?.(e.clientX, e.clientY);
  if (c?.offsetNode.nodeType === 3 && e.target.contains(c.offsetNode)) sel.extend(c.offsetNode, c.offset);
}
let area = null, giu = null;
box.addEventListener("mousedown", async e => {
  giu = { x: e.clientX, y: e.clientY };
  $("viewer").classList.toggle("solomargine", !!e.target.closest(".margine"));
  if (e.button || !pdf || e.target.closest("#pop, .card, #riscrivi, #codifica") || e.offsetX > box.clientWidth + box.scrollLeft) return;
  if (scelto) { scelto = null; paintActive(); luce(); }
  if (modifica.inCorso()) { giu = null; e.preventDefault(); return modifica.applica(); } // un clic fuori salva
  const page = e.target.closest(".page");
  if ((comando(e) || modoArea && !dito) && page && !soloLettura()) { e.preventDefault(); iniziaArea(e, page); }
  if (ricerca.inCorso() && !dito) { const ok = ricerca.salva(); if (!(await ok)) area = null; } // un clic fuori salva anche qui
  if (draft && !(await commit())) area = null;
  if (area) $("marks").append(area.m);
}, true);
const iniziaArea = (e, page) => { area = { page, x: e.clientX, y: e.clientY, m: el("mark area on t-correggi") }; };
const areaRect = e => {
  const p = area.page.getBoundingClientRect(), cx = v => Math.min(p.right, Math.max(p.left, v)), cy = v => Math.min(p.bottom, Math.max(p.top, v));
  return new DOMRect(Math.min(cx(area.x), cx(e.clientX)), Math.min(cy(area.y), cy(e.clientY)), Math.abs(cx(area.x) - cx(e.clientX)), Math.abs(cy(area.y) - cy(e.clientY)));
};
const muoviArea = e => {
  const r = areaRect(e), o = box.getBoundingClientRect();
  area.m.style.cssText = `left:${r.x - o.left + box.scrollLeft}px;top:${r.y - o.top + box.scrollTop}px;width:${r.width}px;height:${r.height}px`;
};
addEventListener("mousemove", e => { if (area) muoviArea(e); });
function fineArea(e) {
  const r = areaRect(e), v = viewer.getPageView(+area.page.dataset.pageNumber - 1);
  area.m.remove(); area = null; usaArea(false);
  if (r.width > 8 && r.height > 8) startNew({ testo: "", prima: "", dopo: "", aree: [{ pagina: v.id, rett: [toPdfRect(v, r)] }] });
}
addEventListener("mouseup", async e => {
  if (e.button || !pdf) return;
  if (area) return fineArea(e);
  if (e.target.closest?.("#pop, .card, #bar, #titolo, #salvap, #find, dialog, #toast, #trads, #sotto, #elenco, #annota, #riscrivi, #codifica, #ricercap, #progetti, #tabella, #nuovop, #notep, #striscia")) return;
  if (modifica.attiva()) { if (giu && box.contains(e.target)) modifica.tocca(giu, { x: e.clientX, y: e.clientY }); return; }
  if (committing) await committing;
  if (draft) return;
  if (ricerca.inCorso() && !dito) return;
  if (!dito && getSelection().toString().trim() && soloLettura()) return leggi(fromSelection()); // si seleziona come in un lettore qualsiasi, e se serve si traduce
  finishSelection(e);
  const n = dito ? null : fromSelection(); // col dito la selezione si regola ancora: vedi "tocco"
  if (n) { getSelection().removeAllRanges(); startNew(n); return; }
  if (ricerca.attiva()) { const o = box.getBoundingClientRect(), id = box.contains(e.target) && getSelection().isCollapsed && ricerca.sotto(e.clientX - o.left + box.scrollLeft, e.clientY - o.top + box.scrollTop); if (id) ricerca.apri(id); return; }
  const h = box.contains(e.target) && hit(e);
  if (h) edit(h.id);
});
// Passando sopra un'evidenziazione si illumina la sua nota a margine; passando sulla nota resta in luce solo il suo passaggio.
let raf = 0;
const passa = (id, lato) => { if (id === hoverId && lato === diLato) return; hoverId = id; diLato = lato; paintActive(); luce(); };
box.addEventListener("mouseleave", () => passa(null, false));
box.addEventListener("mousemove", e => {
  if (raf || e.buttons || dito || !notes.length || ricerca.attiva()) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    const c = e.target.closest?.(".card")?.dataset.id;
    passa(c ?? sottoMouse(e)?.id ?? null, !!c);
  });
});
box.addEventListener("wheel", e => {
  if (!(e.ctrlKey || comando(e)) || !pdf) return;
  e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1);
}, { passive: false });
if (MAC) { // due dita sul trackpad
  let fatto = 1;
  box.addEventListener("gesturestart", e => { e.preventDefault(); fatto = 1; });
  box.addEventListener("gesturechange", e => { e.preventDefault(); const f = e.scale / fatto; if (pdf && Math.abs(f - 1) > .04) { fatto = e.scale; zoom(f); } });
}

// ------------------------------------------------------------ tocco
let dito = false, modoArea = false, pronta = null, attesaSel;
addEventListener("pointerdown", e => { dito = e.pointerType === "touch"; }, true);
/** Telefono: note in un elenco e scrittura in basso, al posto della colonna a margine. */
const telefono = matchMedia("(max-width: 700px), (max-height: 500px) and (pointer: coarse)");
const stretto = () => WEB && telefono.matches;
function sposta(e, dove) {
  if (dove) { if (!e.posto) e.before(e.posto = new Comment()); dove.append(e); }
  else if (e.posto) { e.posto.replaceWith(e); e.posto = null; }
}
function adatta() {
  const t = stretto(), testa = $("elenco").firstElementChild;
  document.body.classList.toggle("stretto", t);
  sposta($("pop"), t && document.body); sposta($("cards"), t && $("elenco"));
  sposta($("areab"), t && $("sotto")); sposta($("modo"), t && $("sotto")); sposta($("riscrivi"), t && document.body); sposta($("codifica"), t && document.body); sposta($("ai"), t && $("sotto")); sposta($("filter"), t && testa);
  if (t) testa.prepend($("filter"));
  $("sotto").hidden = !t;
  mostraElenco(false);
  if (!t) $("pop").style.removeProperty("bottom");
}
function mostraElenco(si) { $("elenco").hidden = !si || !stretto(); $("noteb").setAttribute("aria-pressed", !$("elenco").hidden); }
if (WEB) { telefono.addEventListener("change", () => { adatta(); drawTabs(); if (pdf) layout(); }); adatta(); }
$("noteb").onclick = async () => { if ((draft || ricerca.inCorso()) && !(await commit())) return; if (ricerca.attiva()) return ricerca.mostraPannello(); mostraElenco($("elenco").hidden); };
$("elencox").onclick = () => mostraElenco(false);

/** La selezione col dito si regola con le maniglie; diventa una nota quando si tocca Annota. */
document.addEventListener("selectionchange", () => {
  if (letta && soloLettura() && getSelection().isCollapsed) leggi(null); // tolta la selezione, se ne va la traduzione
  if (!dito || !pdf || modifica.attiva()) return;
  clearTimeout(attesaSel);
  // Toccando il pulsante il telefono può togliere la selezione prima del clic: si aspetta un momento.
  attesaSel = setTimeout(() => { if (soloLettura()) return leggi(pdf && fromSelection()); if (ricerca.codifica()) return ricerca.tocco(fromSelection()); pronta = pdf && !draft ? fromSelection() : null; $("annota").hidden = !pronta; }, getSelection().isCollapsed ? 600 : 200);
});
$("annota").onclick = () => {
  const n = pronta;
  clearTimeout(attesaSel); pronta = null; $("annota").hidden = true;
  getSelection().removeAllRanges();
  if (n && pdf && !draft) startNew(n);
};

function usaArea(si) {
  modoArea = si;
  document.body.classList.toggle("modoarea", si);
  $("areab").setAttribute("aria-pressed", si);
}
$("areab").onclick = async () => {
  if ((draft || ricerca.inCorso()) && !(await commit())) return;
  mostraElenco(false); usaArea(!modoArea);
  if (modoArea) toast("Trascina il dito sulla figura o sulla tabella");
};
box.addEventListener("pointerdown", e => {
  const page = e.target.closest(".page");
  if (!modoArea || !dito || area || !page) return;
  iniziaArea(e, page); $("marks").append(area.m); muoviArea(e);
  box.setPointerCapture(e.pointerId);
});
box.addEventListener("pointermove", e => { if (area && dito) muoviArea(e); });
box.addEventListener("pointerup", e => { if (area && dito) fineArea(e); });
box.addEventListener("pointercancel", () => { if (area && dito) { area.m.remove(); area = null; } });

// Due dita ingrandiscono le pagine, non tutta l'interfaccia.
let pizzico = 0;
const apertoDi = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
box.addEventListener("touchstart", e => { pizzico = pdf && !modoArea && e.touches.length === 2 ? apertoDi(e.touches) : 0; }, { passive: true });
box.addEventListener("touchmove", e => {
  if (modoArea) return e.preventDefault();
  if (!pizzico || e.touches.length !== 2) return;
  e.preventDefault();
  const d = apertoDi(e.touches), f = Math.min(6 / viewer.currentScale, Math.max(.3 / viewer.currentScale, d / pizzico));
  if (Math.abs(f - 1) < .03) return;
  pizzico = d; fit = false;
  viewer.updateScale({ scaleFactor: f, drawingDelay: 300, origin: [(e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2] });
}, { passive: false });
box.addEventListener("touchend", () => {
  if (!pizzico) return;
  pizzico = 0;
  // Vicino alla larghezza dello schermo si aggancia: è il modo di tornare ad "Adatta" senza pulsanti.
  const p = pageBox(viewer.currentPageNumber);
  if (p && Math.abs(p.w / (box.clientWidth - 24) - 1) < .1) { fit = true; fitWidth(); }
});
if (WEB) for (const g of ["gesturestart", "gesturechange"]) addEventListener(g, e => e.preventDefault(), { passive: false });

// Il riquadro della nota sta sopra la tastiera del telefono, che copre la pagina senza ridurla.
const vista = window.visualViewport;
const tastiera = () => document.documentElement.style.setProperty("--tastiera", Math.max(0, Math.round(innerHeight - vista.offsetTop - vista.height)) + "px");
if (WEB && vista) { vista.addEventListener("resize", tastiera); vista.addEventListener("scroll", tastiera); }

// ------------------------------------------------------------ tastiera
function step(d) {
  const ids = visible().map(n => ({ id: n.id, p: n.pagina, y: screenRects(n)[0]?.y ?? 0 })).sort((a, b) => a.p - b.p || a.y - b.y).map(n => n.id);
  if (!ids.length) return;
  const i = ids.indexOf(active);
  active = ids[i < 0 ? (d > 0 ? 0 : ids.length - 1) : (i + d + ids.length) % ids.length];
  scelto = active; reveal(active); paintActive(); luce();
}
/** Con una pagina davanti valgono i suoi tasti e quelli che portano altrove. */
function tastoPagina(e) {
  const k = e.key.toLowerCase(), vai = !document.querySelector("dialog[open]") && (e.ctrlKey && !e.altKey && { tab: () => nextTab(e.shiftKey ? -1 : 1), pageup: () => nextTab(-1), pagedown: () => nextTab(1) }[k] || comando(e) && !(APPLE && k === "h" && !e.shiftKey) && { w: () => { const s = schedePagina().find(davanti); s ? chiudiPagina(s) : pagine.chiudi(); }, o: pick, h: andiamoHome }[k]);
  if (vai) { e.preventDefault(); return vai(); }
  return progetti.aperta() ? progetti.tasto(e) : pagine.aperta() === "nuovop" ? nuovo.tasto(e) : note.tasto(e);
}
addEventListener("keydown", e => {
  if (pagine.aperta()) return tastoPagina(e);
  const k = e.key.toLowerCase(), typing = e.target.closest?.("input, textarea, select");
  if (ricerca.attiva() && pdf && ricerca.tasto(e, !!typing)) return e.preventDefault();
  if (APPLE && e.metaKey && k === "h" && !e.shiftKey) return; // nasconde Postilla, come ogni programma del Mac
  if (comando(e) || e.ctrlKey && ["tab", "pageup", "pagedown"].includes(k)) {
    const f = { o: pick, w: () => closeTab(doc.path), s: () => e.shiftKey ? saveAs() : salva(), h: andiamoHome, tab: () => nextTab(e.shiftKey ? -1 : 1), pageup: () => (e.shiftKey ? spostaTab : nextTab)(-1), pagedown: () => (e.shiftKey ? spostaTab : nextTab)(1), t: () => WEB || trad.attiva(), p: stampaDoc, k: libreria.apriLibreria, ",": () => impostazioni.apri(), f: openFind, "+": () => zoom(1.15), "=": () => zoom(1.15), "-": () => zoom(1 / 1.15),
      0: () => { fit = true; fitWidth(); }, r: () => {} }[k];
    if (e.shiftKey && k === "c") { e.preventDefault(); copyForAI(); }
    else if ((k === "y" || (k === "z" && e.shiftKey)) && !typing) { e.preventDefault(); replay(false); }
    else if (k === "z" && !typing) { e.preventDefault(); replay(true); }
    else if (f && (pdf || "opkr,".includes(k) || ["tab", "pageup", "pagedown"].includes(k))) { e.preventDefault(); f(); }
    return;
  }
  if (e.ctrlKey) return;
  if (k === "f2" && doc && !occupata) { e.preventDefault(); return scriviNome(doc.path); }
  if (k === "f5" || k === "f3" || k === "f7") return e.preventDefault();
  if (k === "f1") { e.preventDefault(); return $("keys").showModal(); }
  if (k === "escape" && stampa.annulla()) return;
  if (k === "escape" && !$("find").hidden) return closeFind();
  if (typing || e.altKey || document.querySelector("dialog[open]")) return;
  if (k === "t") return e.shiftKey ? aspetto.prossimoStile() : aspetto.prossimoTema();
  if (k === "a") return aspetto.usaAuto(!S.auto);
  if (k === "n" && (e.shiftKey || !pdf)) return apriNote();
  if (!pdf) return;
  if ((k === "e" || k === "n") && ricerca.codifica()) return toast(T`Stai codificando: per questo premi prima «Esci dalla codifica».`, { breve: true });
  if (k === "e") return premi("modifica");
  if (k === "n") return premi("note");
  if (k === "d" && ricerca.codifica()) return apriPagina("tabella", S.progetto);
  if (k === "escape" && scelto) { scelto = null; paintActive(); return luce(); }
  if (k === "escape" && modifica.attiva()) return premi("modifica");
  if (k === "j") step(1);
  else if (k === "k") step(-1);
  else if (k === "r" && active) toggleDone(active);
  else if ((k === "delete" || APPLE && k === "backspace") && active) removeNote(active);
  else if (k === "enter" && active && e.target === box) { e.preventDefault(); edit(active); }
});

// ------------------------------------------------------------ modalità
/** Una sola modalità accesa alla volta; con tutte spente si legge e basta («lettura»). Si ricorda in S.modo, tranne Modifica, che si spegne cambiando documento. */
const modo = () => modifica.attiva() ? "modifica" : codificaDi(doc?.path) ? "codifica" : S.modo;
const soloLettura = () => S.modo === "lettura" && !codificaDi(doc?.path);
/** La codifica appartiene alla scheda: il documento aperto da un progetto resta in codifica finché non se ne esce, gli altri no. */
function codificaDi(path) {
  const id = S.schede.find(s => s.path === path)?.codifica, p = id && archivio.progetti.get(id);
  return p && archivio.chiaveDi(p, path) ? id : null;
}
/** Note o codifica, secondo la scheda davanti. Il progetto attivo è quello della codifica. */
function allinea() {
  const id = codificaDi(doc?.path);
  if (id && S.progetto !== id) progetti.usa(id).catch(e => toast(e, { err: true }));
  return ricerca.usa(id ? "codifica" : S.modo === "note" ? "note" : "");
}
async function entraCodifica(id) {
  if (!(await commit())) return;
  if (modifica.attiva()) { await modifica.usa(false); if (modifica.attiva()) return; }
  const s = S.schede.find(s => s.path === doc?.path); if (!s) return;
  s.codifica = id; ricorda(); await allinea(); cambiaVista();
}
async function esciCodifica(muta = false) {
  const s = S.schede.find(s => s.path === doc?.path);
  if (!s?.codifica || !(await commit())) return;
  const nome = archivio.progetti.get(s.codifica)?.nome;
  s.codifica = null; ricorda(); await allinea(); cambiaVista();
  if (muta !== true && nome) toast(T`Codifica chiusa. I passaggi salvati restano nel progetto «${nome}».`, { breve: true });
}
/** Dopo un cambio di modalità. */
function cambiaVista() {
  if (modoArea) usaArea(false);
  leggi(null); mostraElenco(false); $("annota").hidden = true;
  disegnaModi(); if (doc) { drawHist(); render(); }
}
function disegnaModi() {
  const m = modo();
  for (const b of document.querySelectorAll("#modi button")) b.setAttribute("aria-pressed", b.dataset.m === m);
  $("modo").value = m; document.body.dataset.modo = m;
}
// In inglese «Revisione» è già il nome di chi commenta: la modalità ha il suo.
if (LINGUA === "en") document.querySelector("#modi [data-m=revisione]").textContent = document.querySelector("#modo [value=revisione]").textContent = "Review";
let cambioModo = null;
/** Un cambio alla volta: prima si salva ciò che si sta scrivendo; se non si riesce si resta dove si è. */
function usaModo(m) {
  return cambioModo ??= (async () => {
    if (m === modo() || !(await commit())) return;
    if (m === "modifica") { if (await ricerca.usa("")) await modifica.usa(true); if (!modifica.attiva()) await allinea(); }
    else {
      await modifica.usa(false);
      if (modifica.attiva() || !(await ricerca.usa(m === "note" ? "note" : ""))) return;
      S.modo = m; ricorda();
    }
    cambiaVista();
  })().finally(() => { cambioModo = null; disegnaModi(); });
}
/** Un pulsante già acceso si spegne. */
async function premi(m) {
  const spegni = m === modo();
  await usaModo(spegni ? "lettura" : m);
  if (spegni && modo() === "lettura") toast(T`Solo lettura: ciò che selezioni resta com'è.`, { breve: true });
}
$("modi").onclick = e => { const m = e.target.closest("button")?.dataset.m; if (m) premi(m); };
$("modo").onchange = () => usaModo($("modo").value).then(() => box.focus({ preventScroll: true }));

// ------------------------------------------------------------ ricerca nel testo
async function stampaDoc() {
  if (!pdf) return toast("Apri un documento per stamparlo");
  if (!(await commit())) return;
  const p = pdf;
  if (p) await stampa.stampa(p, { toast, ancora: () => p === pdf });
}
const find = (type, prev = false) => bus.dispatch("find", { source: window, type, query: $("q").value, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: prev, matchDiacritics: false });
function openFind() { $("find").hidden = false; $("q").select(); $("q").focus(); if ($("q").value) find(""); }
function closeFind() { $("find").hidden = true; bus.dispatch("findbarclose", { source: window }); box.focus(); }
$("q").oninput = () => find("");
$("q").onkeydown = e => { if (e.key === "Enter") find("again", e.shiftKey); };
$("qnext").onclick = () => find("again"); $("qprev").onclick = () => find("again", true); $("qclose").onclick = closeFind;
const count = m => { $("qn").textContent = $("q").value ? `${m?.current || 0}/${m?.total || 0}` : ""; };
bus.on("updatefindmatchescount", e => count(e.matchesCount));
bus.on("updatefindcontrolstate", e => count(e.matchesCount));

// ------------------------------------------------------------ AI ed esportazione
function aiText(list) {
  const righe = [
    list.length === 1 ? T`Ho revisionato questo documento e ho lasciato una nota.` : T`Ho revisionato questo documento e ho lasciato ${list.length} note.`, "",
    T`Documento: ${doc.path}`, !WEB && T`File delle note: ${doc.path + ".note.json"}`, "",
    T`Per ogni nota trova il passaggio citato e agisci secondo il tipo:`,
    T`- Correggi: correggi il testo.`,
    T`- Non chiaro: il passaggio non si capisce, riscrivilo oppure spiegami il problema se non puoi risolverlo da solo.`,
    T`- Domanda: rispondi soltanto, senza modificare il testo.`,
    T`Modifica solo ciò che serve per la nota e mantieni formattazione, citazioni e campi del documento.`,
    /\.pdf$/i.test(doc.path) && T`Il documento è un PDF: applica le correzioni al file sorgente da cui è stato generato, se lo hai; altrimenti scrivi il testo sostitutivo nella risposta.`,
    !WEB && T`Se hai lo strumento «postilla», usa quello: scrivi le risposte lì e non toccare il documento, le correzioni le applico io.`,
    T`Le citazioni vengono dalle pagine impaginate: spazi e trattini di fine riga possono differire dal file.`,
    list.some(n => n.autore) && T`Alcune note sono commenti di un revisore, letti dal file Word: la mia indicazione, quando c'è, dice come gestirli e vale più del commento.`,
    WEB ? T`Non puoi leggere né modificare il mio file: rispondi qui, nota per nota, con il numero della nota e il testo sostitutivo o la risposta.`
      : T`Se puoi scrivere sui file, dopo ogni nota aggiorna in quel JSON solo "stato" ("risolta") e "risposta" (cosa hai fatto, in una frase). Se hai un dubbio lascia "aperta" e scrivilo in "risposta".`,
  ];
  const zona = a => {
    const v = viewer.getPageView(a.pagina - 1).viewport.clone({ scale: 1 }), q = toView(v, a.rett[0]);
    const pc = (x, m) => Math.round(100 * x / m);
    return T`da ${pc(Math.min(q[1], q[3]), v.height)}% a ${pc(Math.max(q[1], q[3]), v.height)}% dell'altezza, da ${pc(Math.min(q[0], q[2]), v.width)}% a ${pc(Math.max(q[0], q[2]), v.width)}% della larghezza`;
  };
  for (const n of list) righe.push("", `## ${n.id} · ${TIPI[tipoOf(n)]} · ${T`pagina ${n.pagina}`}${n.sezione ? ` · ${n.sezione}` : ""}`,
    ...n.testo ? [T`Testo: «${oneLine(n.testo)}»`, T`Contesto: …${n.prima} [[…]] ${n.dopo}…`]
      : [n.autore && !n.aree.length ? T`Punto del testo non indicato.` : T`Area della pagina (figura o tabella): ${n.aree.map(zona).join("; ")}`],
    n.autore ? T`Commento di ${n.autore}: ${n.commento}` : T`Nota: ${n.commento || T`(solo evidenziato, senza commento)`}`,
    !!n.autore && !!n.integrazione && T`Mia indicazione: ${n.integrazione}`,
    !!n.risposta && T`Risposta precedente: ${n.risposta}`);
  return righe.filter(r => r !== false).join("\n") + "\n";
}
const sorted = l => l.map(n => ({ n, y: screenRects(n)[0]?.y ?? 0 })).sort((a, b) => a.n.pagina - b.n.pagina || a.y - b.y).map(x => x.n);
/** `detto`: che cosa dire invece del solito avviso. */
async function copyForAI(detto) {
  if (!pdf || (draft && !(await commit()))) return;
  const list = sorted(notes.filter(n => n.stato !== "risolta"));
  if (!list.length) return toast("Non ci sono note aperte da copiare.");
  try { await navigator.clipboard.writeText(aiText(list)); }
  catch { return toast("Il browser non mi ha lasciato copiare.", { err: true, button: "Copia", run: () => copyForAI(detto) }); }
  const invito = detto || WEB || await aiCollegata() ? {} : { button: T`Collega la tua AI`, run: collega }; // non si invita chi l'ha già fatto
  if (detto) return toast(detto, { lungo: true });
  toast(list.length === 1 ? T`1 nota copiata: incolla nella chat dell'AI.` : T`${list.length} note copiate: incolla nella chat dell'AI.`, invito);
}
// Salva: una versione di documento e note, riapribile in qualsiasi momento.
async function salva() {
  if (!pdf || !(await commit())) return;
  try {
    const [n, nuova] = await invoke("save_version", { path: doc.path, quando: locale(new Date()), posizione: where() });
    toast(nuova ? `Salvata la versione ${n}` : `Già salvato: nulla è cambiato dalla versione ${n}`, { button: "Versioni", run: () => $("salvap").showPopover() });
  } catch (e) { toast(e, { err: true }); }
}
$("salvap").addEventListener("beforetoggle", e => {
  if (e.newState !== "open") return;
  const r = $("salva").getBoundingClientRect();
  $("salvap").style.left = r.left + "px"; $("salvap").style.top = r.bottom + 6 + "px";
  versioni();
});
async function versioni() {
  const path = doc.path, nota = t => $("versioni").replaceChildren(el("nota", t));
  let l;
  try { l = await invoke("versions", { path }); } catch (e) { return nota(tr(e)); }
  if (doc?.path !== path) return;
  if (!l.length) return nota(T`Ancora nessuna. Premi Salva per tenere una copia di documento e note a cui tornare.`);
  $("versioni").replaceChildren(...l.map((v, i) => {
    const r = el("versione"), t = el(""), s = document.createElement("small");
    t.textContent = T`Versione ${v.n} · ${quando(new Date(v.quando))}`;
    s.textContent = [tr(v.motivo ?? ""), v.totale ? (v.totale === 1 ? T`1 nota, ${v.aperte} da risolvere` : T`${v.totale} note, ${v.aperte} da risolvere`) : T`nessuna nota`, i && v.impronta !== l[i - 1].impronta ? T`documento modificato` : ""].filter(Boolean).join(" · ");
    t.append(s);
    const b = (nome, titolo, f) => { const b = document.createElement("button"); b.textContent = nome; b.title = titolo; b.onclick = () => { $("salvap").hidePopover(); f(v); }; return b; };
    r.append(t, b(T`Apri copia`, T`La apre in un'altra scheda, come file a parte`, apriVersione), b(T`Torna qui`, T`Riporta documento e note a questa versione`, tornaA));
    return r;
  }).reverse());
}
async function apriVersione(v) {
  try {
    const [path, { posizione }] = await invoke("copy_version", { path: doc.path, n: v.n });
    if (posizione) S.pos[path] = posizione;
    await openDoc(path);
  } catch (e) { toast(e, { err: true }); }
}
async function tornaA(v) {
  $("torna").querySelector("h2").textContent = T`Tornare alla versione ${v.n} (${quando(new Date(v.quando))})?`;
  $("torna").returnValue = ""; $("torna").showModal();
  if (!(await new Promise(r => { $("torna").onclose = () => r($("torna").returnValue === "ok"); })) || !(await commit())) return;
  while (polling) await new Promise(r => setTimeout(r, 20));
  polling = true;
  const { path } = doc;
  try {
    const r = await invoke("restore_version", { path, n: v.n, quando: locale(new Date()), posizione: where() });
    delete S.storia[path]; // la storia di Annulla riguardava le note di prima
    forzata = r.posizione; active = null;
    await openDoc(path, true, "versione");
    toast(`Sei tornato alla versione ${v.n}`);
  } catch (e) { toast(e, { err: true }); }
  finally { polling = false; }
}
let salvando = false;
/** Word mostra l'ora scritta nel file così com'è: serve quella locale. */
const locale = d => isNaN(d) ? "" : new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
/** Chiede il nome la prima volta; poi si cambia dal menu di Salva. */
function chiediNome() {
  $("chinome").value = S.autore ?? ""; $("chi").returnValue = ""; $("chi").showModal(); $("chinome").select();
  return new Promise(r => { $("chi").onclose = () => {
    const ok = $("chi").returnValue === "ok";
    if (ok) { S.autore = $("chinome").value.trim(); ricorda(); }
    r(ok);
  }; });
}
/** Offre un file preparato nel browser: dove serve un tocco in più, lo chiede. */
async function offri(nome, testo, err = false) {
  const dai = () => invoke("reveal", { path: nome }).catch(e => { toast(e, { err: true }); return true; });
  if (await dai() && !err) return;
  toast(testo, { err, button: "Condividi o salva", run: dai, resta: true });
}
async function esporta() {
  if (!pdf || salvando || !(await commit())) return;
  salvando = true;
  try { await offri(await invoke("esporta_progetto", { path: doc.path, quando: locale(new Date()), posizione: where() }), "Il progetto è pronto: aprilo in Postilla su un altro dispositivo."); }
  catch (e) { toast(e, { err: true }); }
  finally { salvando = false; }
}
/** Sceglie che cosa salvare e in quale cloud del PC; poi nome e cartella si confermano nella finestra di Windows. */
async function salvaNelCloud() {
  if (!pdf || salvando) return;
  let l;
  try { l = await invoke("cloud_folders"); } catch (e) { return toast(e, { err: true }); }
  const gia = l.find(c => dentro(doc.path, c.cartella));
  $("nuvinfo").textContent = accesso.PROTETTA ? T`Scegli «Un'altra cartella…», poi quella del tuo cloud: nella finestra del Mac è nella colonna a sinistra.` : !l.length ? T`Su questo PC non trovo cartelle di un cloud. Installa il programma del tuo, per esempio «Google Drive per computer», accedi lì e riapri questa finestra.`
    : gia ? T`Questo documento è già nella cartella di ${gia.nome}, con le sue note e le versioni.` : "";
  $("nuvinfo").hidden = !$("nuvinfo").textContent;
  $("nuvole").replaceChildren(...[...l, null].map(c => {
    const b = document.createElement("button");
    b.textContent = c ? c.nome : T`Un'altra cartella…`;
    if (c) { const s = document.createElement("small"); s.textContent = c.cartella; b.append(s); }
    b.onclick = () => { $("nuvola").close(); document.querySelector("#nuvcosa :checked").value === "progetto" ? salvaProgetto(c) : saveAs(c); };
    return b;
  }));
  $("nuvola").showModal();
}
const dentro = (file, cartella) => file.toLowerCase().startsWith(cartella.toLowerCase().replace(/\\*$/, "\\"));
/** Postilla sa solo di aver scritto il file: del caricamento risponde il programma del cloud. */
const caricamento = (out, cloud) => cloud && dentro(out, cloud.cartella) ? "\n" + T`È nella cartella di ${cloud.nome}: lo carica il suo programma.` : "";
async function salvaProgetto(cloud) {
  if (!pdf || salvando || !(await commit())) return;
  salvando = true;
  const { path } = doc;
  try {
    const out = await invoke("ask_save", { path, cartella: cloud?.cartella, progetto: true, titolo: T`Salva il progetto` });
    if (!out) return;
    await invoke("save_project", { path, out, quando: locale(new Date()), posizione: where() });
    toast(`Salvato ${out.split(/[\\/]/).pop()} con documento, note e versioni.` + caricamento(out, cloud), { button: "Mostra nella cartella", run: () => invoke("reveal", { path: out }) });
  } catch (e) { toast(e, { err: true }); }
  finally { salvando = false; }
}
/** `cloud`: la cartella da cui parte la finestra di Windows, al posto di quella del documento. */
async function saveAs(cloud) {
  if (!pdf || salvando || !(await commit())) return;
  if (S.autore === null && !(await chiediNome())) return;
  salvando = true;
  const { path, impronta } = doc, list = sorted(notes.filter(n => n.stato !== "risolta")), persi = [...orphans].filter(id => list.some(n => n.id === id));
  try {
    const out = await invoke("ask_save", { path, cartella: cloud?.cartella, titolo: T`Salva con i commenti`, parola: T`commentato` });
    if (!out) return;
    // In un PDF conta la posizione: le note il cui testo non si trova più finirebbero nel punto sbagliato.
    const inPdf = /\.pdf$/i.test(out), perse = inPdf ? persi : [], note = list.filter(n => !perse.includes(n.id));
    // Nel Word restano i commenti del revisore: quelli che hai risolto risultano risolti anche lì.
    if (!inPdf) note.push(...notes.filter(n => n.word && n.stato === "risolta"));
    const missing = [...perse, ...await invoke("save_as", { path, impronta, out, autore: S.autore || T`Revisione`, ora: locale(new Date()),
      note: note.map(n => ({ ...n, voci: LINGUE[LINGUA].nota, ...!n.autore && n.creata && { creata: locale(new Date(n.creata)) } })) })], n = list.length - missing.length,
          nome = out.split(/[\\/]/).pop(), quanti = n === 1 ? T`1 commento` : T`${n} commenti`;
    const testo = (WEB ? T`Pronto ${nome} con ${quanti}.` : T`Salvato ${nome} con ${quanti}.`) + (missing.length
      ? "\n" + T`${missing.length} note non collocate (testo non trovato nel file): ${missing.join(", ")}.` + " " + (WEB ? T`Restano in Postilla.` : T`Restano nel file delle note.`) : "") + caricamento(out, cloud);
    if (WEB) return await offri(out, testo, !!missing.length);
    toast(testo, { err: !!missing.length, button: "Mostra nella cartella", run: () => invoke("reveal", { path: out }) });
  } catch (e) { toast(e, { err: true }); }
  finally { salvando = false; }
}

// ------------------------------------------------------------ modifiche fatte da altri (AI, Word)
let polling = false;
setInterval(async () => {
  if (!doc || polling || !$("busy").hidden) return;
  polling = true;
  const d = doc;
  try {
    const [dm, nm] = await invoke("stat", { path: d.path });
    if (doc !== d || committing) return;
    if (nm !== d.note_mtime) {
      const r = await invoke("load_notes", { path: d.path }).catch(() => null); // scrittura a metà: riprova
      if (r && doc === d) {
        const was = new Map(notes.map(n => [n.id, n.stato]));
        const done = r.note.filter(n => n.stato === "risolta" && was.get(n.id) === "aperta").length;
        notes = r.note; d.note_mtime = r.note_mtime; render();
        if (done) toast(done === 1 ? "1 nota risolta" : `${done} note risolte`);
      }
    }
    if (dm && dm !== d.doc_mtime && !draft && !modifica.inCorso() && !replaying) {
      if (d.seen === dm) await openDoc(d.path, true); // fermo da un giro: la scrittura è finita
      d.seen = dm;
    }
  } finally { polling = false; }
}, 1500);

ricerca.avvia({ box, viewer, pageBox, screenRects, toast, layout, stretto, drawHist, traduci: leggi, doc: () => doc, pdf: () => pdf, margini: () => margini, outline: () => outline,
  tocco: () => dito, selezione: () => pdf && fromSelection(), offri: (out, testo, err) => offri(out, testo, err),
  codificaDi, codifica: entraCodifica, progetti: () => apriPagina("progetti", S.progetto), note: () => apriNote(), occupato: () => !!pagine.aperta(),
  idee: id => progetti.finestraIdee({ path: doc.path, id, esegui: ops => ricerca.registraIdee(ops).catch(e => { toast(e, { err: true }); return false; }), mondo: ricerca.mondoIntero, mio: ricerca.mondo, dopo: () => box.focus({ preventScroll: true }) }) });
/** Le mie note: quelle prese su tutti i documenti. */
async function apriNote() { if (await commit()) await note.apri(); }
/** Apre un documento del progetto `p` per codificarlo; con `id`, al passaggio. */
async function apriPerCodificare(path, id, p = S.progetto) {
  await openDoc(path);
  if (doc?.path !== path) return;
  await entraCodifica(p);
  if (id) await ricerca.mostra(id);
}
/** Dalla pagina Note al passaggio originale. */
async function allaNota(path, id) {
  await openDoc(path);
  if (doc?.path !== path) return;
  await esciCodifica(true); await usaModo("note");
  if (id) await ricerca.mostra(id);
}
pagine.avvia(quale => {
  drawTabs();
  if (quale) { leggi(null); return; }
  box.focus({ preventScroll: true });
  if (!doc) return drawHome();
  allinea(); layout(); // si torna da un altro progetto
});
note.avvia({ toast, apri: allaNota, vai: vaiA, porta: porta.apri });
nuovo.avvia({ toast, fatto: id => { chiudiPagina({ tipo: "nuovop" }); apriPagina("progetti", id); } });
porta.avvia({ toast, apri: id => apriPagina("progetti", id), nuovo: () => apriPagina("nuovop") });
$("hnote").onclick = () => apriNote(); $("hnuovo").onclick = () => apriPagina("nuovop"); $("hcome").onclick = () => $("comed").showModal();
$("stapri").onclick = () => apriPagina("tabella", S.progetto); $("stnome").onclick = () => apriPagina("progetti", S.progetto); $("stesci").onclick = () => esciCodifica();
progetti.avvia({ box, toast, stati: ricerca.NOMI_STATO, schema: ricerca.apriSchema, offri: (out, testo, err) => offri(out, testo, err), doc: () => doc,
  pagina: apriPagina, chiudiProgetto: id => { const p = paginate(); for (const k of ["progetti", "tabella"]) p[k] = p[k].filter(x => x !== id); drawTabs(); }, porta: porta.apri, apri: apriPerCodificare,
  indica: async (path, e, p) => { await apriPerCodificare(path, null, p); if (doc?.path === path) await ricerca.indica(e); }, numerato });
/** Il testo numerato di un documento, senza metterlo a schermo: per controllare le citazioni arrivate da fuori. */
async function numerato(path) {
  const d = await invoke("open_doc", { path }), [{ sha256 }] = await invoke("describe_docs", { paths: [path] }), p = await apriPdf(await invoke("read_pdf", { path: d.path, impronta: d.impronta }));
  return { sha256, righe: righeDi(p, perDocumento(p)), chiudi: () => p.loadingTask.destroy() };
}
controllo.avvia({ box, toast, doc: () => doc, note: () => notes, attesa: () => applicando, rett: screenRects, ridisegna: render,
  mostra: id => { scelto = id; active = controllo.trova(id).nota; rivela(screenRects(controllo.trova(id))[0]?.y); paintActive(); } });
mie.avvia({ doc: () => doc, pdf: () => pdf, margini: () => margini, storia: () => storia().u, mostrate: () => showDone, ridisegna: render, rimetti: m => rimetti(m, m.sola && m.op, modifica.rimetti),
  mostra: m => { mostraElenco(false); scelto = m.id; active = null; rivela(screenRects(m)[0]?.y); paintActive(); luce(); } });
modifica.avvia({ disegnaModi, box, viewer, pageBox, toView, where, locale, toast, commit, record, stretto, doc: () => doc, tocco: () => dito,
  nota: (id, m) => write("patch_notes", { modifiche: [[id, m]] }),
  /** Dopo una modifica: stessa pagina, stesso punto, note riagganciate. */
  riapri: async (path, chi) => { while (polling) await new Promise(r => setTimeout(r, 20)); polling = true; try { active = null; await openDoc(path, true, chi); } finally { polling = false; } } });

// ------------------------------------------------------------ varie
let toastTimer;
function toast(msg, { err = false, button, run, resta = false, breve = false, lungo = false } = {}) {
  if (err) segnala.errore(msg);
  $("toasttxt").textContent = tr(msg);
  $("toast").classList.toggle("err", err);
  $("toastbtn").hidden = !button; $("toastbtn").textContent = tr(button ?? "");
  $("toastbtn").onclick = () => { $("toast").hidden = true; run?.(); };
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, resta ? 60000 : err || lungo ? 12000 : breve ? 2000 : 4500);
}
$("toast").onclick = () => { $("toast").hidden = true; };
$("open").onclick = $("open2").onclick = pick;
$("zin").onclick = () => zoom(1.15); $("zout").onclick = () => zoom(1 / 1.15);
$("zfit").onclick = () => { fit = true; fitWidth(); };
$("filter").onclick = () => { showDone = !showDone; render(); };
$("ai").onclick = applicaAI; $("export").onclick = () => { $("salvap").hidePopover(); saveAs(); }; $("stampab").onclick = () => { $("salvap").hidePopover(); stampaDoc(); }; $("nuvolab").onclick = () => { $("salvap").hidePopover(); salvaNelCloud(); };
$("salva").onclick = salva; $("casa").onclick = andiamoHome; $("help").onclick = () => $("keys").showModal();
impostazioni.avvia({ toast, lascia: leave, cartelle: () => libreria.apriLibreria(true), impronta: () => doc?.impronta, ridisegna: () => { drawHome(); if (doc) drawHist(); } });
segnala.avvia({ tipo: () => doc && doc.path.split(".").pop().toLowerCase() });
$("page").onfocus = e => e.target.select();
$("page").onkeydown = e => {
  if (e.key !== "Enter") return;
  const p = +e.target.value;
  if (p >= 1 && p <= viewer.pagesCount) viewer.currentPageNumber = p;
  box.focus();
};
addEventListener("contextmenu", e => { if (!e.target.closest("input, textarea")) e.preventDefault(); });
window.__TAURI__.webview.getCurrentWebview().onDragDropEvent(({ payload: p }) => {
  document.body.classList.toggle("drop", p.type === "enter" || p.type === "over");
  if (p.type === "drop") { if (!progetti.ricevi(p.paths) && !(pagine.aperta() === "nuovop" && nuovo.ricevi(p.paths))) openMany(p.paths); }
});
win.onCloseRequested(async e => {
  const ok = await leave();
  await ricerca.chiudiTempo();
  await adesso().catch(() => {});
  if (!ok) { e.preventDefault(); $("nosave").showModal(); }
});
$("retry").onclick = async () => { if (await leave()) { await adesso().catch(() => {}); win.destroy(); } };
$("quit").onclick = () => win.destroy();
$("undo").onclick = () => replay(true); $("redo").onclick = () => replay(false);
$("pc").onclick = libreria.apriLibreria;
accesso.avvia(toast);
$("impoversioni").hidden = accesso.PROTETTA; // ci pensa l'App Store
if (MAC) {
  $("invito").textContent = T`Apri un PDF o un progetto, oppure trascinalo qui.`;
  $("impocopie").hidden = $("impocopie").nextElementSibling.hidden = true;
  $("impocartellep").textContent = T`Le cartelle di cui Postilla elenca i PDF.`;
  $("consensop").textContent = T`Con il tuo consenso Postilla cerca i PDF in queste cartelle a ogni avvio. Legge solo nomi e date, non il contenuto, e niente esce dal PC. Puoi revocare il consenso da qui.`;
  $("nuvcopiap").textContent = T`PDF, si apre con qualsiasi programma`;
  document.querySelector("#stili [data-s=windows]").textContent = T`Come il dispositivo`;
}
menu.avvia(LINGUA, { impostazioni: () => impostazioni.apri(), apri: pick, salva: () => pdf && salva(), salvacome: () => pdf && saveAs(), stampa: stampaDoc, chiudi: () => doc ? closeTab(doc.path) : win.close() });
if (WEB) {
  addEventListener("postilla-avviso", e => toast(e.detail, { err: true }));
  // Il telefono può chiudere la pagina senza avvisare: si scrive tutto appena passa in secondo piano.
  document.addEventListener("visibilitychange", () => { if (document.hidden) { savePos(); ricerca.chiudiTempo(); adesso().catch(() => {}); } });
  $("esporta").onclick = () => { $("salvap").hidePopover(); esporta(); };
  $("rinominab").onclick = async () => {
    $("salvap").hidePopover();
    const base = doc.nome.replace(/\.[^.]*$/, ""), n = prompt(T`Nuovo nome del documento`, base)?.trim().replace(/\.pdf$/i, "");
    if (n && n !== base) rinomina(doc.path, n);
  };
  $("invito").textContent = T`Apri un PDF o un progetto .postilla. Documenti e note restano su questo dispositivo.`;
  $("pc").textContent = T`Tutti i documenti`; $("dalpct").textContent = T`Sul dispositivo`;
  $("export").textContent = T`Copia PDF con i commenti…`;
  document.querySelector("#stili [data-s=windows]").textContent = T`Come il dispositivo`;
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) {
    $("stampab").hidden = true; // da qui si stampa con «Condividi», dopo «Copia PDF con i commenti»
    $("installa").hidden = matchMedia("(display-mode: standalone)").matches || !!navigator.standalone;
    $("installa").textContent = T`Prima di iniziare: in Safari tocca Condividi, poi «Aggiungi alla schermata Home», e usa Postilla da quell'icona. Da una pagina di Safari i documenti possono essere cancellati dopo 7 giorni senza usarla, e non passano da qui all'icona.`;
  }
}

libreria.avvia(openDoc, drawHome);
await archivio.carica().catch(e => toast(e, { err: true }));
if (S.modo === "ricerca") { // fino alla 1.2.3 note e codifica erano una cosa sola
  S.modo = "note";
  const p = archivio.attivo(), s = S.schede.find(s => s.path === S.aperto);
  if (s && archivio.chiaveDi(p, s.path)) s.codifica = p.id;
  for (const [path, h] of Object.entries(S.storiaRicerca ?? {})) if (!h.p && archivio.chiaveDi(p, path)) S.storiaRicerca[path] = { u: [], r: [], p: { [p.id]: { u: h.u, r: h.r } } };
}
if (!["lettura", "revisione", "note"].includes(S.modo)) S.modo = "revisione";
archivio.leggi().catch(() => {});
await allinea(); disegnaModi();
drawHome(); drawTabs();
libreria.aggiorna().then(drawHome).catch(() => {});
const daAprire = await invoke("startup_file");
if (daAprire) openMany([daAprire]);
else if (S.aperto && await accesso.libero(S.aperto)) { // all'avvio non si chiede nulla
  const w = S.pos[S.aperto];
  await openDoc(S.aperto);
  if (doc && w?.p > 1) toast(`Ripreso da pagina ${w.p}`, { button: "Vai all'inizio", run: () => { box.scrollTop = 0; } });
  else if (!doc) { S.aperto = null; ricorda(); }
}
// Chi apre un documento con doppio clic vuole leggere quello, chi aggiorna Postilla la conosce già.
avviaCollega({ toast });
guida.avvia({ toast, scegli: pick, apri: openMany }, primoAvvio && !S.recenti.length && !daAprire);
// Documenti aperti da Esplora file mentre Postilla è già aperta.
setInterval(async () => { const r = await invoke("requests").catch(() => []); if (r.length) openMany(r); }, 600);
