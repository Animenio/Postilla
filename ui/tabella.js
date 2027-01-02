// Il dataset: una riga per passaggio, con colonne, filtri, ordine e modifiche. Si disegnano solo le righe visibili,
// così restano veloci anche decine di migliaia di evidenze. La citazione originale non si modifica mai da qui.
import { ricorda } from "./stato.js";
import { T, LOC } from "./testi.js";
import { norm } from "./testo.js";
import { APPLE, comando } from "./sistema.js";
import * as archivio from "./archivio.js";
import { chiaveSchema, colonnaCampo } from "./evidenze.js";
import { nomeIdea } from "./idee.js";
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const ALTA = 34, SEGNO = 42; // altezza di una riga, larghezza della colonna di scelta
export const STATI_EV = { coded: T`Codificata`, to_check: T`Da verificare`, checked: T`Verificata` };
const giorno = new Intl.DateTimeFormat(LOC, { dateStyle: "short", timeStyle: "short" });
const pagine = e => e.posizioni.map(p => p.etichetta ? `${p.pagina} (${p.etichetta})` : p.pagina).join(", ");
const righeDi = e => e.posizioni.filter(p => p.riga_da).map(p => p.riga_da === p.riga_a ? p.riga_da : `${p.riga_da}–${p.riga_a}`).join(", ");

let q, tutte = [], viste = [], perIdea = new Map(), scelte = new Set(), cella = { r: 0, c: 0 }, ancora = 0, editor = null;
let filtri = vuoti();
function vuoti() { return { doc: new Set(), cat: new Set(), chi: new Set(), stato: new Set(), tag: new Set(), da: "", a: "", q: "" }; }
const id = r => r.path + "\n" + r.id;

/** `m`: come si modifica. `k` è anche il campo dell'evidenza. */
function colonne() {
  const testo = (k, nome, w, si = true) => ({ k, nome, w, si, m: "testo", v: r => r.e[k] ?? "" });
  const doc = (k, nome, w) => ({ k: "doc_" + k, nome, w, si: false, v: r => r.dati.documento?.[k] ?? "" });
  return [
    { k: "documento", nome: T`Documento`, w: 170, si: true, v: r => r.nome },
    { k: "pagina", nome: T`Pagina`, w: 74, si: true, v: r => pagine(r.e), o: r => r.e.posizioni[0]?.pagina ?? 0 },
    { k: "righe", nome: T`Righe`, w: 74, si: true, v: r => righeDi(r.e), o: r => r.e.posizioni[0]?.riga_da ?? 0 },
    { k: "categoria", nome: T`Categoria`, w: 170, si: true, m: "categoria", v: r => r.c.nome },
    { k: "sottocategoria", nome: T`Sottocategoria`, w: 130, si: archivio.schema().categorie.some(c => c.sotto?.length), m: "sotto", v: r => r.e.sottocategoria ?? "" },
    { k: "citazione", nome: T`Citazione originale`, w: 330, si: true, v: r => r.e.citazione || T`Area della pagina` },
    testo("citazione_corretta", T`Citazione corretta`, 200, false),
    testo("parafrasi", T`Parafrasi`, 260), testo("interpretazione", T`Interpretazione`, 200), testo("note", T`Osservazioni`, 160),
    { k: "tag", nome: T`Etichette`, w: 130, si: true, m: "tag", v: r => (r.e.tag ?? []).join("; ") },
    { k: "idea", nome: T`Appunto`, w: 200, si: true, m: "idea", v: r => r.e.idee.map(i => { const x = perIdea.get(i); return x ? (x.testo || (x.passaggi.length > 1 ? nomeIdea(x) : "")) + (x.passaggi.length > 1 ? ` (${x.passaggi.length})` : "") : ""; }).filter(Boolean).join(" | ") },
    ...(archivio.schema().campi ?? []).map(f => ({ k: "campo_" + f.id, nome: f.nome, w: 140, si: true, m: f.scelte?.length ? "scelta" : "campo", campo: f, v: r => r.e.campi?.[f.id] ?? "", titolo: colonnaCampo(f) })),
    testo("sezione", T`Sezione`, 150), testo("sottosezione", T`Sottosezione`, 150, false), testo("attribuzione", T`Attribuzione`, 140, false),
    { k: "stato", nome: T`Stato`, w: 120, si: true, m: "stato", v: r => STATI_EV[r.e.stato] ?? r.e.stato ?? "" },
    { k: "ricercatore", nome: T`Ricercatore`, w: 124, si: true, v: r => r.e.ricercatore ?? "" },
    { k: "creata", nome: T`Creata`, w: 130, si: false, v: r => r.e.creata ? giorno.format(new Date(r.e.creata)) : "", o: r => r.e.creata ?? "" },
    { k: "modificata", nome: T`Modificata`, w: 130, si: false, v: r => r.e.modificata ? giorno.format(new Date(r.e.modificata)) : "", o: r => r.e.modificata ?? "" },
    doc("titolo", T`Titolo`, 220), doc("autori", T`Autori`, 160), doc("anno", T`Anno`, 66), doc("doi", "DOI", 150),
  ];
}
// ------------------------------------------------------------ preferenze: nel progetto, o nel programma
const pref = () => archivio.attivo()?.tabella ?? archivio.R().tabella ?? {};
let attesa;
function tieniPref(m) {
  const p = archivio.attivo(), nuove = { ...pref(), ...m };
  if (p) { p.tabella = nuove; clearTimeout(attesa); attesa = setTimeout(() => archivio.salvaProgetto(p.id, { tabella: nuove }, { data: false }).catch(e => q.toast(e, { err: true })), 500); }
  else { archivio.R().tabella = nuove; ricorda(); }
}
/** Tutte le colonne, nell'ordine e con le larghezze scelte; quelle nate dopo stanno in fondo. */
function ordinate() {
  const l = colonne(), note = pref().colonne ?? [], per = new Map(l.map(c => [c.k, c]));
  const prima = note.filter(n => per.has(n.k)).map(n => ({ ...per.get(n.k), si: n.si, w: n.w ?? per.get(n.k).w })), viste = new Set(prima.map(c => c.k));
  return [...prima, ...l.filter(c => !viste.has(c.k))];
}
const tieniColonne = l => tieniPref({ colonne: l.map(({ k, si, w }) => ({ k, si, w })) });
let col = [];

// ------------------------------------------------------------ righe
const testi = new WeakMap();
const testoDi = r => { if (!testi.has(r.e)) testi.set(r.e, norm([r.nome, r.c.nome, r.e.sottocategoria, r.e.citazione, r.e.citazione_corretta, r.e.parafrasi, r.e.interpretazione, r.e.note, r.e.sezione, r.e.attribuzione, ...r.e.tag ?? [], ...Object.values(r.e.campi ?? {})].filter(Boolean).join("\n")).out); return testi.get(r.e); };
const collatore = new Intl.Collator(LOC, { numeric: true, sensitivity: "base" });
export const filtrato = () => !!filtri.q || quanti() > 0;
const quanti = () => ["doc", "cat", "chi", "stato", "tag"].filter(k => filtri[k].size).length + !!filtri.da + !!filtri.a;
function filtra() {
  const k = norm(filtri.q).out, f = filtri, in_ = (s, v) => !s.size || s.has(v);
  viste = tutte.filter(r => in_(f.doc, r.path) && in_(f.cat, r.e.categoria) && in_(f.chi, r.e.ricercatore ?? "") && in_(f.stato, r.e.stato) && (!f.tag.size || r.e.tag?.some(t => f.tag.has(t)))
    && (!f.da || r.e.creata?.slice(0, 10) >= f.da) && (!f.a || r.e.creata?.slice(0, 10) <= f.a) && (!k || testoDi(r).includes(k) || r.e.idee.some(i => perIdea.get(i)?.testo && norm(perIdea.get(i).testo).out.includes(k))));
  const o = pref().ordine, c = o && col.find(c => c.k === o.k);
  if (c) {
    const v = new Map(viste.map(r => [r, (c.o ?? c.v)(r)])), segno = o.giu ? -1 : 1;
    viste.sort((a, b) => { const x = v.get(a), y = v.get(b); if (x === "" || y === "") return (x === "") - (y === ""); return segno * (typeof x === "number" ? x - y : collatore.compare(x, y)); });
  }
}
/** Porta in vista l'ultimo passaggio salvato in questa seduta. */
export function ultima() { const i = viste.findIndex(r => r.id === archivio.ultima); if (i >= 0) vai(i, cella.c); }
/** Rilegge i dati e ridisegna. `idee`: elenco già calcolato. */
export function aggiorna(idee) {
  tutte = archivio.passaggi(); perIdea = new Map(idee.map(i => [i.id, i]));
  const ci = new Set(tutte.map(id)); for (const x of scelte) if (!ci.has(x)) scelte.delete(x);
  disegna();
}
/** Le evidenze che si vedono adesso, per documento: servono all'esportazione. */
export function risultati() { const s = new Set(viste.map(id)); return archivio.visibile(({ path, id }) => s.has(path + "\n" + id)).filter(v => Object.keys(v.dati.evidenze).length); }
export const quante = () => viste.length;
export function soloDocumento(path) { filtri = vuoti(); if (path) filtri.doc.add(path); $("dq").value = ""; }

export function disegna() {
  chiudiEditor(); col = ordinate().filter(c => c.si); filtra();
  cella.c = Math.min(cella.c, Math.max(0, col.length - 1)); cella.r = Math.min(cella.r, Math.max(0, viste.length - 1));
  const n = quanti(); $("dfiltrit").textContent = n ? T`Filtri · ${n}` : T`Filtri`;
  $("dn").textContent = viste.length === tutte.length ? (tutte.length === 1 ? T`1 passaggio` : T`${tutte.length} passaggi`) : T`${viste.length} di ${tutte.length} passaggi`;
  const larga = SEGNO + col.reduce((a, c) => a + c.w, 0), o = pref().ordine, g = $("dgriglia"), testa = crea("div", "dtesta");
  testa.setAttribute("role", "row"); testa.style.width = larga + "px";
  const tutti = crea("input"), t0 = crea("span", "dsegno"); tutti.type = "checkbox"; tutti.checked = viste.length > 0 && viste.every(r => scelte.has(id(r))); tutti.setAttribute("aria-label", T`Scegli tutte le righe`); tutti.tabIndex = -1;
  tutti.onchange = () => { scelte = new Set(tutti.checked ? viste.map(id) : []); righe(true); azioni(); };
  t0.append(tutti); testa.append(t0, ...col.map(c => {
    const h = crea("div", "dcol"), b = crea("button", "", c.nome), m = crea("i"), verso = o?.k === c.k ? o.giu ? "descending" : "ascending" : "none";
    h.setAttribute("role", "columnheader"); h.setAttribute("aria-sort", verso); h.style.width = c.w + "px"; b.tabIndex = -1; b.title = c.nome + "\n" + T`Clic per ordinare, trascina il bordo per allargare`;
    if (verso !== "none") b.append(crea("b", "", o.giu ? " ↓" : " ↑"));
    b.onclick = () => { tieniPref({ ordine: o?.k !== c.k ? { k: c.k } : o.giu ? null : { k: c.k, giu: true } }); disegna(); };
    m.onpointerdown = e => allarga(e, c, h); h.append(b, m); return h;
  }));
  const corpo = crea("div", "dcorpo"); corpo.setAttribute("role", "rowgroup"); corpo.style.cssText = `width:${larga}px;height:${viste.length * ALTA}px`;
  const su = g.scrollTop, sx = g.scrollLeft;
  g.setAttribute("aria-rowcount", viste.length + 1); g.setAttribute("aria-colcount", col.length + 1);
  g.replaceChildren(testa, corpo, ...viste.length ? [] : [crea("p", "hint", tutte.length ? T`Nessuna evidenza corrisponde ai filtri.` : T`Qui compaiono i passaggi di tutti i documenti, man mano che li salvi.`)]);
  g.scrollTop = su; g.scrollLeft = sx;
  righe(true); azioni(); mostraCella();
}
const VAI = new Set(["documento", "pagina"]); // un clic porta al passaggio
let da = -1, a = -1;
function righe(tutto) {
  const g = $("dgriglia"), corpo = g.querySelector(".dcorpo"); if (!corpo) return;
  const x = Math.max(0, Math.floor(g.scrollTop / ALTA) - 8), y = Math.min(viste.length, Math.ceil((g.scrollTop + g.clientHeight) / ALTA) + 8);
  if (!tutto && x === da && y === a) return;
  da = x; a = y;
  corpo.replaceChildren(...viste.slice(x, y).map((r, i) => riga(r, x + i)));
}
function riga(r, n) {
  const x = crea("div", "driga" + (scelte.has(id(r)) ? " presa" : "") + (r.id === archivio.ultima ? " ultima" : "")), s = crea("span", "dsegno"), c = crea("input");
  x.setAttribute("role", "row"); x.setAttribute("aria-rowindex", n + 2); x.setAttribute("aria-selected", scelte.has(id(r))); x.dataset.n = n; x.style.top = n * ALTA + "px"; x.style.setProperty("--c", r.c.colore);
  c.type = "checkbox"; c.tabIndex = -1; c.checked = scelte.has(id(r)); c.setAttribute("aria-label", T`Scegli la riga ${n + 1}`); s.append(c); x.append(s);
  col.forEach((k, i) => {
    const d = crea("div", "dc" + (k.k === "categoria" ? " dcat" : k.k === "citazione" ? " orig" : VAI.has(k.k) ? " vai" : ""), k.v(r));
    if (VAI.has(k.k)) d.title = T`Apri il passaggio nel documento`;
    d.setAttribute("role", "gridcell"); d.setAttribute("aria-colindex", i + 2); d.style.width = k.w + "px"; d.dataset.c = i;
    if (n === cella.r && i === cella.c) { d.classList.add("qui"); d.id = "dqui"; }
    x.append(d);
  });
  return x;
}
function vai(r, c, estendi = false) {
  chiudiEditor();
  cella = { r: Math.max(0, Math.min(viste.length - 1, r)), c: Math.max(0, Math.min(col.length - 1, c)) };
  if (estendi) scegli(ancora, cella.r); else ancora = cella.r;
  const g = $("dgriglia"), alto = cella.r * ALTA, sx = col.slice(0, cella.c).reduce((s, k) => s + k.w, SEGNO), testa = g.querySelector(".dtesta")?.offsetHeight ?? 0;
  if (alto < g.scrollTop) g.scrollTop = alto; else if (alto + ALTA + testa > g.scrollTop + g.clientHeight) g.scrollTop = alto + ALTA + testa - g.clientHeight;
  if (sx - SEGNO < g.scrollLeft) g.scrollLeft = sx - SEGNO; else if (sx + (col[cella.c]?.w ?? 0) > g.scrollLeft + g.clientWidth) g.scrollLeft = Math.min(sx - SEGNO, sx + col[cella.c].w - g.clientWidth);
  righe(true); mostraCella();
}
/** Il testo intero della cella scelta: nella tabella ci sta solo l'inizio. */
function mostraCella() {
  const r = viste[cella.r], c = col[cella.c], b = $("dcella");
  $("dgriglia")[r ? "setAttribute" : "removeAttribute"]("aria-activedescendant", "dqui");
  b.hidden = !r || !c; if (b.hidden) return;
  const p = c.m ? T`Invio per modificare` : c.k === "citazione" ? T`Protetta: Invio apre il passaggio nel documento` : T`Invio apre il passaggio nel documento`;
  b.replaceChildren(crea("b", "", c.nome), crea("span", "", c.v(r) || "—"), crea("small", "", p));
}
function scegli(da, a, si = true) { scelte = new Set(); for (let i = Math.min(da, a); i <= Math.max(da, a); i++) if (si) scelte.add(id(viste[i])); azioni(); }
const inMano = () => scelte.size ? tutte.filter(r => scelte.has(id(r))) : viste[cella.r] ? [viste[cella.r]] : [];
function azioni() {
  const b = $("dazioni"), n = scelte.size; b.hidden = !n; if (!n) return;
  const t = (nome, f, cls = "bordo") => { const x = crea("button", cls, nome); x.onclick = f; return x; };
  b.replaceChildren(crea("b", "", n === 1 ? T`1 riga scelta` : T`${n} righe scelte`), t(T`Modifica un campo…`, massa), ...n > 1 ? [t(T`Unisci i loro appunti`, () => q.unisci(inMano()))] : [], t(T`Copia`, copia), t(T`Elimina`, () => q.elimina(inMano())), t(T`Togli la scelta`, () => { scelte.clear(); righe(true); azioni(); }, ""));
}
function allarga(e, c, h) {
  e.preventDefault(); e.stopPropagation();
  const x = e.clientX, w = c.w, m = e.target; m.setPointerCapture(e.pointerId);
  m.onpointermove = v => { c.w = Math.max(48, Math.min(900, Math.round(w + v.clientX - x))); h.style.width = c.w + "px"; };
  m.onpointerup = m.onpointercancel = () => { m.onpointermove = m.onpointerup = m.onpointercancel = null; larghezza(c.k, c.w); };
}
function larghezza(k, w) { const l = ordinate(); l.find(c => c.k === k).w = Math.max(48, Math.min(900, w)); tieniColonne(l); disegna(); }

// ------------------------------------------------------------ modifiche
const etichette = s => [...new Set(s.split(/[;\n]/).map(x => x.trim()).filter(Boolean))];
/** Cambia un campo in più righe: { path, cambi, inverso } per documento. La citazione originale non passa mai di qui. */
function modifiche(righe, c, valore) {
  const per = new Map(), ora = new Date().toISOString(), s = archivio.schema(), k = chiaveSchema(s);
  for (const r of righe) {
    const m = {};
    if (c.m === "tag") m.tag = etichette(valore);
    else if (c.m === "tag+") m.tag = [...new Set([...r.e.tag ?? [], ...etichette(valore)])];
    else if (c.m === "tag-") { const via = new Set(etichette(valore)); m.tag = (r.e.tag ?? []).filter(t => !via.has(t)); }
    else if (c.campo) m.campi = { ...r.e.campi, [c.campo.id]: valore };
    else m[c.k] = valore;
    if (m.tag && !m.tag.length) m.tag = null;
    if (m.campi) { for (const x in m.campi) if (!m.campi[x]) delete m.campi[x]; if (!Object.keys(m.campi).length) m.campi = null; }
    for (const x in m) { if (m[x] === "") m[x] = null; if (JSON.stringify(m[x]) === JSON.stringify(r.e[x] ?? null)) delete m[x]; }
    if (!Object.keys(m).length) continue;
    if ("categoria" in m) { m.schema = k; if (r.e.sottocategoria && !s.categorie.find(c => c.id === valore)?.sotto?.includes(r.e.sottocategoria)) m.sottocategoria = null; }
    m.modificata = ora;
    if (!per.has(r.path)) per.set(r.path, { path: r.path, cambi: { evidenze: {} }, inverso: { evidenze: {} } });
    const o = per.get(r.path);
    if (m.schema && !r.dati.schemi?.[k]) o.cambi.schemi = { [k]: s };
    o.cambi.evidenze[r.id] = m; o.inverso.evidenze[r.id] = Object.fromEntries(Object.keys(m).map(x => [x, r.e[x] ?? null]));
  }
  return [...per.values()];
}
/** Il campo giusto per una colonna: elenco, o testo. */
function controllo(c, valore, r) {
  const elenco = c.m === "categoria" ? archivio.schema().categorie.map(x => [x.nome, x.id]) : c.m === "stato" ? Object.entries(STATI_EV).map(([v, n]) => [n, v]) : c.m === "scelta" ? ["", ...c.campo.scelte].map(x => [x, x])
    : c.m === "sotto" ? ["", ...new Set(r ? archivio.schema().categorie.find(x => x.id === r.e.categoria)?.sotto ?? [] : archivio.schema().categorie.flatMap(x => x.sotto ?? []))].map(x => [x, x]) : null;
  const x = crea(elenco ? "select" : "textarea");
  if (elenco) { if (valore && !elenco.some(e => e[1] === valore)) elenco.unshift([r && c.m === "categoria" ? r.c.nome : valore, valore]); x.append(...elenco.map(([n, v]) => new Option(n, v))); } else x.rows = 3;
  x.value = valore; x.setAttribute("aria-label", c.nome); return x;
}
const grezzo = (c, r) => c.m === "categoria" ? r.e.categoria : c.m === "stato" ? r.e.stato ?? "" : c.v(r);
function modifica() {
  const r = viste[cella.r], c = col[cella.c]; if (!r || !c) return;
  if (c.m === "idea") return q.idee(r.path, r.id);
  if (!c.m) return q.apri(r.path, r.id);
  const g = $("dgriglia"), x = controllo(c, grezzo(c, r), r), sx = col.slice(0, cella.c).reduce((s, k) => s + k.w, SEGNO);
  x.className = "deditor"; x.style.cssText = `left:${sx}px;top:${cella.r * ALTA}px;width:${Math.max(c.w, x.matches("select") ? 160 : 260)}px`;
  editor = { x, r, c, prima: x.value };
  x.onkeydown = e => {
    e.stopPropagation(); if (e.isComposing) return;
    if (e.key === "Escape") { chiudiEditor(); g.focus(); }
    else if (e.key === "Enter" && !e.shiftKey || e.key === "Tab") { e.preventDefault(); const d = e.key === "Tab" ? [0, e.shiftKey ? -1 : 1] : [1, 0]; salvaEditor().then(() => { vai(cella.r + d[0], cella.c + d[1]); g.focus(); }); }
  };
  x.onblur = () => salvaEditor(); if (x.matches("select")) x.onchange = () => salvaEditor().then(() => g.focus());
  g.querySelector(".dcorpo").append(x); x.focus(); x.select?.();
}
function chiudiEditor() { const e = editor; editor = null; if (e) { e.x.onblur = null; e.x.remove(); } return e; }
async function salvaEditor() {
  const e = editor; if (!e) return;
  const v = e.x.value.trim(); chiudiEditor();
  if (v !== e.prima.trim() && !(await q.esegui(T`modifica alla tabella`, modifiche([e.r], e.c, v)))) { const i = viste.findIndex(r => id(r) === id(e.r)); if (i >= 0) { vai(i, col.findIndex(c => c.k === e.c.k)); modifica(); if (editor) editor.x.value = v; } } // non salvata: torna sotto le mani
}
let campiMassa = [];
function massa() {
  campiMassa = colonne().filter(c => c.m && c.m !== "idea" && c.m !== "tag" && c.k !== "citazione_corretta");
  campiMassa.splice(1, 0, { k: "tag", nome: T`Aggiungi etichette`, m: "tag+" }, { k: "tag", nome: T`Togli etichette`, m: "tag-" });
  $("dmcampo").replaceChildren(...campiMassa.map((c, i) => new Option(c.nome, i)));
  $("dmassat").textContent = scelte.size === 1 ? T`Modifica 1 evidenza` : T`Modifica ${scelte.size} evidenze`;
  valoreMassa(); $("dmassa").showModal();
}
const valoreMassa = () => $("dmvalore").replaceChildren(controllo(campiMassa[+$("dmcampo").value], ""));
async function copia() {
  const l = scelte.size ? viste.filter(r => scelte.has(id(r))) : null, pulisci = s => /[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  // Incollato in un foglio, un testo che comincia per = o simili sarebbe una formula.
  const testo = v => { const s = String(v); return /^[=+\-@\t]/.test(s) ? "'" + s : s; };
  const t = l ? [col.map(c => c.nome).join("\t"), ...l.map(r => col.map(c => pulisci(testo(c.v(r)))).join("\t"))].join("\r\n") : String(viste[cella.r] ? col[cella.c].v(viste[cella.r]) : "");
  if (!t) return;
  try { await navigator.clipboard.writeText(t); q.toast(l ? (l.length === 1 ? T`1 riga copiata: si incolla in Excel` : T`${l.length} righe copiate: si incollano in Excel`) : T`Cella copiata`, { breve: true }); } catch { q.toast("Il browser non mi ha lasciato copiare.", { err: true }); }
}

// ------------------------------------------------------------ filtri e colonne
function disegnaFiltri() {
  const conta = f => { const m = new Map(); for (const r of tutte) for (const [v, n] of f(r)) m.set(v, [n, (m.get(v)?.[1] ?? 0) + 1]); return [...m].sort((a, b) => collatore.compare(a[1][0], b[1][0])); };
  const gruppi = [["cat", T`Categoria`, conta(r => [[r.e.categoria, r.c.nome]])], ["doc", T`Documento`, conta(r => [[r.path, r.nome]])], ["stato", T`Stato`, conta(r => [[r.e.stato, STATI_EV[r.e.stato] ?? r.e.stato ?? "—"]])],
    ["chi", T`Ricercatore`, conta(r => [[r.e.ricercatore ?? "", r.e.ricercatore || T`Senza codice`]])], ["tag", T`Etichette`, conta(r => (r.e.tag ?? []).map(t => [t, t]))]];
  const date = crea("fieldset"), campo = (k, nome) => { const l = crea("label", "", nome + " "), x = crea("input"); x.type = "date"; x.value = filtri[k]; x.onchange = () => { filtri[k] = x.value; disegna(); }; l.append(x); return l; };
  date.append(crea("legend", "", T`Data di raccolta`), campo("da", T`Dal`), campo("a", T`Al`));
  const via = crea("button", "bordo", T`Togli tutti i filtri`); via.onclick = () => { filtri = { ...vuoti(), q: filtri.q }; disegna(); disegnaFiltri(); };
  $("dfiltric").replaceChildren(...gruppi.filter(g => g[2].length).map(([k, nome, voci]) => {
    const f = crea("fieldset"), l = crea("div", "voci"); f.append(crea("legend", "", nome), l);
    l.append(...voci.map(([v, [n, quante]]) => { const x = crea("label"), c = crea("input"); c.type = "checkbox"; c.checked = filtri[k].has(v); c.onchange = () => { filtri[k][c.checked ? "add" : "delete"](v); disegna(); }; x.append(c, crea("span", "", n), crea("small", "", quante)); return x; }));
    return f;
  }), date, via);
}
function disegnaColonne(fuoco) {
  const l = ordinate();
  $("dcolonnec").replaceChildren(...l.map((c, i) => {
    const r = crea("div", "col"), x = crea("label"), si = crea("input"), su = d => { const b = crea("button", "", d < 0 ? "↑" : "↓"); b.disabled = i + d < 0 || i + d >= l.length; b.setAttribute("aria-label", d < 0 ? T`Sposta su ${c.nome}` : T`Sposta giù ${c.nome}`); b.onclick = () => { l.splice(i + d, 0, ...l.splice(i, 1)); tieniColonne(l); disegna(); disegnaColonne([i + d, d]); }; return b; };
    si.type = "checkbox"; si.checked = c.si; si.onchange = () => { c.si = si.checked; tieniColonne(l); disegna(); };
    x.append(si, crea("span", "", c.nome)); r.append(x, su(-1), su(1)); return r;
  }));
  const std = crea("button", "bordo", T`Torna allo standard`); std.onclick = () => { tieniPref({ colonne: null }); disegna(); disegnaColonne(); };
  $("dcolonnec").append(std);
  if (fuoco) { const b = $("dcolonnec").children[fuoco[0]].querySelectorAll("button"), x = b[fuoco[1] < 0 ? 0 : 1]; (x.disabled ? b[fuoco[1] < 0 ? 1 : 0] : x).focus(); }
}

export function avvia(contesto) {
  q = contesto;
  const g = $("dgriglia"); let raf = 0;
  g.onscroll = () => { raf ||= requestAnimationFrame(() => { raf = 0; righe(); }); };
  new ResizeObserver(() => righe()).observe(g);
  g.onclick = e => {
    const x = e.target.closest(".driga"); if (!x || e.target.closest(".deditor")) return;
    const n = +x.dataset.n, d = e.target.closest(".dc");
    if (d && !e.shiftKey && !e.ctrlKey && !e.metaKey) { g.focus({ preventScroll: true }); vai(n, +d.dataset.c); if (VAI.has(col[cella.c].k)) q.apri(viste[n].path, viste[n].id); return; }
    e.preventDefault();
    if (e.shiftKey) scegli(ancora, n); else { const k = id(viste[n]); scelte[scelte.has(k) ? "delete" : "add"](k); ancora = n; azioni(); }
    cella.r = n; setTimeout(() => { righe(true); mostraCella(); }); // dopo che la casella ha finito il suo clic
  };
  g.onmousedown = e => { if (e.shiftKey) e.preventDefault(); }; // niente testo selezionato per sbaglio
  g.ondblclick = e => { if (e.target.closest(".dc")) modifica(); };
  g.onkeydown = e => {
    if (e.target !== g) return;
    const k = e.key, pag = Math.max(1, Math.floor(g.clientHeight / ALTA) - 2), ctrl = comando(e);
    if (e.altKey && /^Arrow(Left|Right)$/.test(k)) { e.preventDefault(); const c = col[cella.c]; if (c) larghezza(c.k, c.w + (k === "ArrowRight" ? 24 : -24)); return; }
    if (e.altKey) return;
    const m = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], PageUp: [-pag, 0], PageDown: [pag, 0], Home: [ctrl ? -1e9 : 0, -1e9], End: [ctrl ? 1e9 : 0, 1e9] }[k];
    if (m) { e.preventDefault(); return vai(cella.r + m[0], cella.c + m[1], e.shiftKey && !!m[0]); }
    if (k === "Enter" || k === "F2") { e.preventDefault(); e.stopPropagation(); modifica(); } // qui si può passare al documento: lo stesso tasto non deve valere anche là
    else if (k === " ") { e.preventDefault(); const r = viste[cella.r]; if (r) { scelte[scelte.has(id(r)) ? "delete" : "add"](id(r)); righe(true); azioni(); } }
    else if (k === "Delete" || APPLE && k === "Backspace") { e.preventDefault(); if (inMano().length) q.elimina(inMano()); }
    else if (ctrl && k.toLowerCase() === "a") { e.preventDefault(); scegli(0, viste.length - 1, viste.length > 0); righe(true); }
    else if (ctrl && k.toLowerCase() === "c") { e.preventDefault(); copia(); }
  };
  $("dq").oninput = () => { filtri.q = $("dq").value; $("dgriglia").scrollTop = 0; disegna(); };
  $("dfiltri").ontoggle = () => { if ($("dfiltri").open) { $("dcolonne").open = false; disegnaFiltri(); } };
  $("dcolonne").ontoggle = () => { if ($("dcolonne").open) { $("dfiltri").open = false; disegnaColonne(); } };
  $("dmcampo").onchange = valoreMassa; $("dmno").onclick = () => $("dmassa").close();
  $("dmassaf").onsubmit = async e => {
    e.preventDefault();
    const c = campiMassa[+$("dmcampo").value], v = $("dmvalore").firstChild.value.trim();
    if (!v && /^tag/.test(c.m)) return $("dmvalore").firstChild.focus();
    $("dmassa").close(); await q.esegui(T`modifica alla tabella`, modifiche(inMano(), c, v)); g.focus();
  };
}
/** Esc chiude prima le tendine. */
export function chiudiTendine() { const l = [...document.querySelectorAll(".tendina[open]")]; for (const d of l) { d.open = false; d.firstElementChild.focus(); } return l.length > 0; }
