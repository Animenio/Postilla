// La pagina «Le mie note»: ciò che si è segnato leggendo, documento per documento o etichetta per etichetta.
// Nei dati una nota è un'evidenza senza progetto: il suo testo è quello della sua «idea» (vedi idee.js). L'appunto sul documento sta in «appunti», accanto.
import { S, ricorda } from "./stato.js";
import { T, tr } from "./testi.js";
import { norm } from "./testo.js";
import { aggiornaSchema, categoriaDi, eliminazione, ordinate, soltanto } from "./evidenze.js";
import { elenco, scriviIdea } from "./idee.js";
import { APPLE, comando } from "./sistema.js";
import * as archivio from "./archivio.js";
import * as esportazione from "./esportazione.js";
import * as pagine from "./pagine.js";
import * as progetti from "./progetti.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const conta = (n, uno, tanti) => n === 1 ? uno : tanti;
const nomeDi = path => path.split(/[\\/]/).pop();
const MIO = "mio"; // la chiave dell'appunto sul documento

let q, quanti = 30, docs = [], aperti = new Set(), scelti = new Map(), giro = 0, mie = false, sessione = 0, viste = [];
const mondo = archivio.altri; // percorso -> dati di tutti i documenti di questa pagina
export const aperta = () => pagine.aperta() === "notep";

export async function apri() {
  pagine.mostra("notep"); scelti.clear(); disegna(); $("ntchiudi").focus();
  await aggiorna();
}
/** I documenti che Postilla conosce: schede, recenti, progetti e quelli in cui si è già preso un appunto. */
export function conosciuti() {
  const m = new Map(), metti = (path, nome) => { if (path && !m.has(archivio.uguale(path))) m.set(archivio.uguale(path), { path, nome: nome ?? nomeDi(path) }); };
  for (const d of [...S.schede, ...S.recenti]) metti(d.path, d.nome);
  for (const p of archivio.progetti.values()) for (const d of Object.values(p.documenti ?? {})) metti(d.path, d.nome);
  for (const p of S.studiati ?? []) metti(p);
  return [...m.values()];
}
/** Rilegge tutto da capo: dopo l'apertura, o quando cambiano schede e progetti. */
export async function aggiorna() {
  if (!aperta()) return;
  const g = ++giro, l = conosciuti();
  let r;
  try { r = l.length ? await invoke("read_research", { paths: l.map(d => d.path) }) : []; } catch (e) { return q.toast(e, { err: true }); }
  if (g !== giro || !aperta()) return;
  mondo.clear();
  docs = l.map((d, i) => { if (r[i].dati) mondo.set(d.path, r[i].dati); return { ...d, esiste: r[i].esiste, errore: r[i].errore }; });
  for (const [path, d] of mondo) archivio.segna(path, d);
  disegna();
}

// ------------------------------------------------------------ che cosa si vede
/** Le note di un documento: solo ciò che non è di nessun progetto. */
const note = path => ordinate(soltanto(mondo.get(path), e => archivio.libera(e, path)));
const appunto = path => mondo.get(path)?.appunti?.[MIO];
const testoIdea = (path, i) => mondo.get(path)?.idee?.[i]?.testo ?? "";
const etichetta = (path, e) => categoriaDi(e, archivio.etichette(), mondo.get(path));
const perEtichetta = () => S.notePer === "et";

function disegna() {
  if (!aperta()) return;
  for (const b of $("ntper").children) b.setAttribute("aria-pressed", (b.dataset.per === "et") === perEtichetta());
  const k = norm($("ntq").value.trim()).out, ha = (...x) => norm(x.filter(Boolean).join("\n")).out.includes(k), schede = new Set(S.schede.map(s => archivio.uguale(s.path)));
  const tutti = docs.filter(d => d.errore || mondo.has(d.path)).map(d => ({ ...d, aperto: schede.has(archivio.uguale(d.path)), passi: d.errore ? [] : note(d.path), mio: appunto(d.path) }))
    .filter(d => d.aperto || d.passi.length || d.mio?.testo)
    .map(d => ({ ...d, quando: [d.mio?.modificata, ...d.passi.map(e => e.modificata ?? e.creata)].filter(Boolean).sort().at(-1) ?? "" }))
    .sort((a, b) => b.quando.localeCompare(a.quando) || b.aperto - a.aperto);
  viste = !k ? tutti : tutti.map(d => ha(d.nome, d.mio?.testo) ? d : { ...d, trovati: true, passi: d.passi.filter(e => ha(e.citazione, e.parafrasi, e.interpretazione, e.note, ...e.tag ?? [], etichetta(d.path, e).nome, ...e.idee.map(i => testoIdea(d.path, i)))) }).filter(d => !d.trovati || d.passi.length);
  const n = viste.reduce((a, d) => a + d.passi.length, 0), ce = tutti.some(d => d.passi.length);
  $("ntn").textContent = n ? conta(n, T`1 nota`, T`${n} note`) : "";
  $("ntpiede").hidden = !ce; $("ntporta").disabled = $("ntesporta").disabled = !n;
  const idee = new Map(elenco(new Map([...mondo].map(([path, d]) => [path, soltanto(d, e => archivio.libera(e, path))]))).map(i => [i.id, i])), su = $("ntlista").scrollTop;
  const gruppi = perEtichetta() ? etichettate() : viste, carte = gruppi.slice(0, quanti).map(g => perEtichetta() ? cartaEtichetta(g, idee) : cartaDocumento(g, idee));
  if (gruppi.length > quanti) { const b = crea("button", "bordo", conta(gruppi.length - quanti, T`Mostra un altro documento`, T`Mostra altri ${Math.min(30, gruppi.length - quanti)} documenti`)); b.onclick = () => { quanti += 30; disegna(); }; carte.push(b); }
  $("ntlista").replaceChildren(...carte.length ? carte : [vuoto(!!tutti.length && !!k)]); $("ntlista").scrollTop = su;
  barra();
}
function vuoto(cerca) {
  const v = crea("div", "pgvuoto");
  if (cerca) { v.append(crea("p", "", T`Nessuna nota corrisponde.`)); return v; }
  v.append(crea("h2", "", T`Qui ritrovi le tue note`), crea("p", "", T`Apri un documento, premi Note e seleziona un passaggio: scrivi che cosa vuoi ricordare e lo ritrovi qui, sotto il suo documento.`));
  return v;
}
/** Le stesse note, riunite per etichetta: prima quelle dell'elenco, poi le altre, in fondo chi non ne ha. */
function etichettate() {
  const m = new Map(archivio.etichette().categorie.map(c => [c.id, { c, sua: true, voci: [] }]));
  for (const d of viste) for (const e of d.passi) { const c = etichetta(d.path, e); if (!m.has(c.id)) m.set(c.id, { c, voci: [] }); m.get(c.id).voci.push({ d, e }); }
  return [...m.values()].filter(g => g.voci.length || g.sua && !$("ntq").value.trim()).sort((a, b) => !a.c.id - !b.c.id);
}

function cartaDocumento(d, idee) {
  const x = crea("article", "studio"), testa = crea("header"), nome = crea("button", "nome", d.nome);
  nome.title = d.path; nome.disabled = !d.esiste; nome.onclick = () => q.vai(d.path);
  testa.append(nome, crea("small", "", [!d.esiste ? T`file spostato o eliminato` : d.aperto && T`aperto`, d.passi.length && conta(d.passi.length, T`1 nota`, T`${d.passi.length} note`)].filter(Boolean).join(" · ")));
  x.append(testa);
  if (d.errore) { x.append(crea("p", "warn", tr(d.errore))); return x; }
  x.append(campo(d.mio?.testo ?? "", T`Il tuo appunto su questo documento: di che cosa parla, a che cosa ti serve`, { doc: d.path }, t => scriviDoc(d.path, t)), ...griglia("d" + d.path, d.passi.map(e => ({ d, e })), idee, d.trovati));
  return x;
}
function cartaEtichetta({ c, sua, voci }, idee) {
  const x = crea("article", "studio"), testa = crea("header"), nome = crea("b", "et", c.nome || T`Senza etichetta`); nome.style.setProperty("--c", c.colore);
  testa.append(nome, crea("small", "", conta(voci.length, T`1 nota`, T`${voci.length} note`)));
  if (sua) {
    const r = crea("button", "", T`Rinomina`), v = crea("button", "", T`Togli dall'elenco`); v.title = T`Non la offre più quando scrivi una nota. Le note che ce l'hanno la tengono`;
    r.onclick = () => rinomina(c, nome);
    v.onclick = () => { cambiaEtichette(l => l.filter(y => y.id !== c.id)); q.toast(T`Etichetta «${c.nome}» tolta dall'elenco`, { button: "Annulla", run: () => cambiaEtichette(l => [...l, c]) }); };
    testa.append(r, v);
  }
  x.append(testa, ...voci.length ? griglia("e" + c.id, voci, idee) : [crea("p", "hint", T`Nessuna nota con questa etichetta.`)]);
  return x;
}
function cambiaEtichette(f) { const s = archivio.etichette(); archivio.R().etichette = aggiornaSchema(s, f(s.categorie)); ricorda(); disegna(); }
function rinomina(c, nome) {
  const x = crea("input"); x.value = c.nome; x.maxLength = 40; x.setAttribute("aria-label", T`Nome dell'etichetta`);
  let fatto = false;
  const fine = si => { if (fatto) return; fatto = true; const v = x.value.trim(); if (si && v && v !== c.nome) cambiaEtichette(l => l.map(y => y.id === c.id ? { ...y, nome: v } : y)); else disegna(); };
  x.onkeydown = e => { if (e.isComposing) return; if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fine(e.key === "Enter"); } };
  x.onblur = () => fine(true); nome.replaceWith(x); x.focus(); x.select();
}
/** Le prime note di un gruppo, e il pulsante per vederle tutte. */
function griglia(chiave, voci, idee, tutte) {
  if (!voci.length) return [];
  const quante = tutte || aperti.has(chiave) || voci.length <= 9 ? voci.length : 8, u = crea("ul", "foglietti"); u.append(...voci.slice(0, quante).map(v => foglietto(v, idee)));
  if (voci.length === quante) return [u];
  const b = crea("button", "bordo", T`Mostra tutte le ${voci.length} note`); b.onclick = () => { aperti.add(chiave); disegna(); };
  return [u, b];
}
function foglietto({ d, e }, idee) {
  const li = crea("li"), c = etichetta(d.path, e), chiave = d.path + "\n" + e.id, testa = crea("div", "testa"), l = crea("label"), s = crea("input"), dove = crea("button", "passo", perEtichetta() ? T`${d.nome}, p. ${e.posizioni.map(x => x.pagina).join(", ")}` : T`p. ${e.posizioni.map(x => x.pagina).join(", ")}`), via = crea("button", "via", "✕");
  li.style.setProperty("--c", c.colore);
  s.type = "checkbox"; s.checked = scelti.has(chiave); s.setAttribute("aria-label", T`Scegli questa nota`); s.onchange = () => { if (s.checked) scelti.set(chiave, { path: d.path, id: e.id, e }); else scelti.delete(chiave); barra(); };
  l.append(s, ...c.nome && !perEtichetta() ? [crea("b", "et", c.nome)] : []);
  dove.title = T`Apri il passaggio nel documento`; dove.disabled = !d.esiste; dove.onclick = () => { pagine.chiudi(); q.apri(d.path, e.id); };
  via.title = T`Elimina la nota`; via.setAttribute("aria-label", via.title); via.onclick = () => elimina(d.path, e.id);
  testa.append(l, dove, via);
  li.append(testa, crea("p", "cit", e.citazione || T`Area della pagina`));
  for (const t of [e.parafrasi, e.interpretazione, e.note]) if (t) li.append(crea("p", "detto", t));
  for (const i of e.idee) {
    li.append(campo(testoIdea(d.path, i), T`La tua nota`, { idea: i }, t => scriviNota(i, t)));
    const altri = (idee.get(i)?.passaggi ?? []).filter(x => x.id !== e.id || x.path !== d.path);
    if (altri.length) li.append(crea("small", "vale", T`Vale anche per: ${altri.slice(0, 8).map(x => `${x.path === d.path ? "" : nomeDi(x.path) + ", "}p. ${x.e.posizioni[0]?.pagina}`).join(" · ")}`));
  }
  return li;
}
/** Un testo che si salva da solo: poco dopo l'ultima lettera e quando si esce dal campo. */
function campo(testo, invito, dati, salva) {
  const t = crea("textarea"); let timer, scritto = testo, s = 0;
  t.rows = 1; t.value = testo; t.placeholder = invito; t.setAttribute("aria-label", invito); Object.assign(t.dataset, dati);
  const ora = async () => { clearTimeout(timer); const v = t.value.trim(); if (v === scritto) return; const prima = scritto; scritto = v; if (!(await salva(v)(s))) scritto = prima; };
  t.onfocus = () => { s = ++sessione; scritto = (t.dataset.ora ?? scritto).trim(); };
  t.oninput = () => { clearTimeout(timer); timer = setTimeout(ora, 900); }; t.onchange = ora;
  return t;
}
/** La stessa scrittura, a più riprese, si annulla in una volta sola: `s` cambia ogni volta che si entra nel campo. */
async function scrivi(cosa, ops, s) { mie = true; try { return await progetti.esegui(cosa, ops.map(o => ({ ...o, progetto: null })), s); } finally { mie = false; } }
const scriviDoc = (path, testo) => s => {
  const v = appunto(path), ora = new Date().toISOString();
  return scrivi(T`appunto sul documento`, [{ path, cambi: { appunti: { [MIO]: testo ? { testo, modificata: ora, ...!v && { creata: ora } } : null } }, inverso: { appunti: { [MIO]: v ?? null } } }], "d" + s);
};
const scriviNota = (i, testo) => s => scrivi(T`testo della nota`, scriviIdea(mondo, i, testo), "p" + s);
async function elimina(path, id) {
  if (await progetti.esegui(T`nota eliminata`, [{ path, progetto: null, ...eliminazione(mondo.get(path), id) }])) q.toast("Nota eliminata", { button: "Annulla", run: () => progetti.annulla(true) });
}

/** Unire serve solo quando se ne scelgono almeno due: prima non se ne parla. */
function barra() {
  for (const [k, x] of scelti) { const e = mondo.get(x.path)?.evidenze?.[x.id]; if (e) x.e = e; else scelti.delete(k); }
  $("ntporta").textContent = scelti.size ? T`Porta le note scelte in un progetto…` : T`Porta delle note in un progetto…`;
  const b = $("ntscelti"), l = [...scelti.values()]; b.hidden = !l.length; if (b.hidden) return;
  const idee = [...new Set(l.flatMap(x => x.e.idee))], p = crea("button", "primary", T`Porta in un progetto…`), u = crea("button", "bordo", T`Unisci in un solo appunto`), no = crea("button", "", T`Togli la scelta`);
  p.onclick = porta;
  u.disabled = idee.length < 2; u.title = T`I passaggi restano tutti e avranno in comune una nota sola. Se hai scritto testi diversi, restano uno sotto l'altro.`;
  u.onclick = async () => { await progetti.unisciIdee(idee, mondo, null); scelti.clear(); disegna(); };
  no.onclick = () => { scelti.clear(); disegna(); };
  b.replaceChildren(crea("b", "", conta(l.length, T`1 nota scelta`, T`${l.length} note scelte`)), p, ...l.length > 1 ? [u] : [], no);
}
/** Le note scelte o, se non se ne sono scelte, quelle che si vedono. */
function porta() {
  const nomi = new Map(docs.map(d => [d.path, d.nome])), l = scelti.size ? [...scelti.values()] : viste.flatMap(d => d.passi.map(e => ({ path: d.path, id: e.id, e })));
  q.porta({ note: l.map(x => ({ ...x, nome: nomi.get(x.path), dati: mondo.get(x.path) })) });
}
function esporta() {
  const voci = tieni => () => viste.filter(d => d.passi.length).map(d => ({ nome: d.nome, path: d.path, aperto: true, dati: soltanto(mondo.get(d.path), (e, id) => archivio.libera(e, d.path) && tieni(d, id)) })).filter(v => Object.keys(v.dati.evidenze).length);
  const visti = new Set(viste.flatMap(d => d.passi.map(e => d.path + "\n" + e.id))), contesto = { schema: archivio.etichette(), progetto: null }, n = visti.size;
  const l = [{ nome: $("ntq").value.trim() ? conta(n, T`La nota trovata`, T`Le ${n} note trovate`) : conta(n, T`La tua nota`, T`Tutte le tue note (${n})`), file: T`Le mie note`, contesto, voci: voci((d, id) => visti.has(d.path + "\n" + id)) }];
  if (scelti.size) l.unshift({ nome: conta(scelti.size, T`La nota scelta`, T`Le ${scelti.size} note scelte`), file: T`Le mie note`, contesto, voci: voci((d, id) => scelti.has(d.path + "\n" + id)) });
  esportazione.apri(l);
}
/** È cambiato solo un testo scritto qui: si aggiorna dove compare, senza togliere il cursore a chi scrive. */
function allinea() {
  for (const t of $("ntlista").querySelectorAll("textarea")) {
    const v = t.dataset.doc ? appunto(t.dataset.doc)?.testo ?? "" : [...mondo.values()].map(d => d.idee?.[t.dataset.idea]?.testo).find(Boolean) ?? "";
    t.dataset.ora = v; if (t !== document.activeElement) t.value = v;
  }
}

export function tasto(e) {
  if (document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase(), scrive = e.target.closest?.("input:not([type=checkbox]), textarea, select"), ctrl = comando(e);
  if (k === "escape") { if (scrive) e.target.blur(); else pagine.chiudi(); return e.preventDefault(); }
  if (ctrl && k === "f") { e.preventDefault(); return $("ntq").focus(); }
  if (ctrl && !scrive && (k === "z" || k === "y")) { e.preventDefault(); return progetti.annulla(k === "z" && !e.shiftKey); }
  if (ctrl && !(APPLE && k === "h" && !e.shiftKey) && "ohkwstpr,".includes(k) || /^f[357]$/.test(k)) e.preventDefault();
}
export function avvia(contesto) {
  q = contesto;
  $("ntchiudi").onclick = pagine.chiudi; $("ntundo").onclick = () => progetti.annulla(true); $("ntredo").onclick = () => progetti.annulla(false);
  $("ntper").onclick = e => { const v = e.target.closest("button")?.dataset.per; if (v) { S.notePer = v; ricorda(); quanti = 30; $("ntlista").scrollTop = 0; disegna(); } };
  $("ntporta").onclick = porta; $("ntesporta").onclick = esporta;
  $("ntq").oninput = () => { quanti = 30; disegna(); };
  archivio.quandoCambia(cambi => { if (!aperta()) return; if (!cambi) aggiorna(); else if (mie) allinea(); else if (cambi.length) disegna(); });
}
