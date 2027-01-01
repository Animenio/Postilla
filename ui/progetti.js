// La pagina dei progetti di ricerca: documenti con il loro stato, dataset e idee. Copre la lettura finché è aperta.
import { S, ricorda } from "./stato.js";
import { T, tr, LOC } from "./testi.js";
import { norm } from "./testo.js";
import * as archivio from "./archivio.js";
import * as tabella from "./tabella.js";
import * as esportazione from "./esportazione.js";
import * as confronto from "./riconcilia.js";
import { modelli, riempiModelli } from "./schema.js";
import { categoriaDi, copiaSchema, FINITI, STATI, statoDi } from "./evidenze.js";
import { aggiungiIdea, collega, elenco, nomeIdea, scriviIdea, separa, unisci } from "./idee.js";
import { durata, riepilogo } from "./tempo.js";
const { invoke } = window.__TAURI__.core;
import { APPLE, MAC, WEB, comando } from "./sistema.js";
import { consenti } from "./accesso.js";
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const conta = (n, uno, tanti) => n === 1 ? uno : tanti;

let q, NOMI, vista = "doc", scelti = new Set(), ideeScelte = new Set(), idee = [], quanteIdee = 100;
const pila = { u: [], r: [] }; // le modifiche fatte da questa pagina: si annullano qui
export const aperta = () => !$("progetti").hidden;

export async function apri(dove) {
  if (dove) vista = dove;
  $("progetti").hidden = false;
  for (const id of ["tabs", "bar", "main"]) $(id).inert = true;
  disegna(); $("pgvoci").querySelector("[aria-selected=true]").focus();
  try {
    await archivio.leggi();
    const n = archivio.manca.size ? await archivio.ritrova(archivio.cartelle(), false) : 0;
    if (n) q.toast(conta(n, T`1 documento rinominato ritrovato`, T`${n} documenti rinominati ritrovati`));
  } catch (e) { q.toast(e, { err: true }); }
}
export function chiudi() {
  if (!aperta()) return;
  $("progetti").hidden = true;
  for (const id of ["tabs", "bar", "main"]) $(id).inert = false;
  q.box.focus({ preventScroll: true }); q.chiusa();
}
const prova = f => async (...a) => { try { return await f(...a); } catch (e) { q.toast(e, { err: true }); } };

// ------------------------------------------------------------ modifiche
export async function esegui(cosa, ops) {
  if (!ops.length) return true;
  try { await archivio.applica(ops); } catch (e) { q.toast(e, { err: true }); return false; }
  registra({ cosa, ops }); return true;
}
/** `op`: { cosa, ops } o { cosa, fai(indietro) }. */
function registra(op) { pila.u.push(op); pila.r = []; if (pila.u.length > 100) pila.u.shift(); bottoni(); }
let girando = false;
async function annulla(indietro) {
  const da = indietro ? pila.u : pila.r, op = da.at(-1);
  if (!op) return q.toast(indietro ? "Niente da annullare" : "Niente da ripetere");
  if (girando) return; girando = true;
  try { if (op.fai) await op.fai(indietro); else await archivio.applica(op.ops, indietro ? "inverso" : "cambi"); da.pop(); (indietro ? pila.r : pila.u).push(op); q.toast(indietro ? T`Annullato: ${op.cosa}` : T`Ripetuto: ${op.cosa}`, { breve: true }); }
  catch (e) { q.toast(e, { err: true }); } finally { girando = false; bottoni(); }
}
function bottoni() { $("pgundo").disabled = !pila.u.length; $("pgredo").disabled = !pila.r.length; }
async function elimina(righe) {
  const per = new Map();
  for (const r of righe) { if (!per.has(r.path)) per.set(r.path, []); per.get(r.path).push(r.id); }
  const ops = [...per].map(([path, ids]) => {
    const d = archivio.mondo.get(path), via = new Set(ids), restano = new Set(Object.entries(d.evidenze).filter(([id]) => !via.has(id)).flatMap(([, e]) => e.idee));
    const orfane = [...new Set(ids.flatMap(id => d.evidenze[id].idee))].filter(i => !restano.has(i) && d.idee?.[i]);
    return { path, cambi: { evidenze: Object.fromEntries(ids.map(id => [id, null])), idee: Object.fromEntries(orfane.map(i => [i, null])) }, inverso: { evidenze: Object.fromEntries(ids.map(id => [id, d.evidenze[id]])), idee: Object.fromEntries(orfane.map(i => [i, d.idee[i]])) } };
  });
  if (await esegui(T`evidenze eliminate`, ops)) q.toast(conta(righe.length, T`1 evidenza eliminata`, T`${righe.length} evidenze eliminate`), { button: "Annulla", run: () => annulla(true) });
}
const unisciIdee = l => l.length < 2 ? q.toast("Hanno già la stessa idea") : esegui(T`idee unite`, unisci(archivio.mondo, l)).then(ok => { if (ok) { ideeScelte.clear(); disegna(); q.toast(T`${l.length} idee unite: i passaggi ci sono tutti`, { button: "Annulla", run: () => annulla(true) }); } });

// ------------------------------------------------------------ disegno
let righe = [];
export function disegna() {
  if (!aperta()) return;
  const p = archivio.attivo(), voci = archivio.visibile(), pid = archivio.pid();
  $("progetti").classList.toggle("senza", !p); if (!p && vista === "conf") vista = "doc";
  const ferma = archivio.congelata(p), cod = archivio.codice(p); $("pgcod").hidden = !p?.indipendente && !ferma;
  $("pgcod").textContent = ferma ? T`${cod}: congelata, versione ${ferma.versione}` : cod ? T`Codifica indipendente · ${cod}` : T`Codifica indipendente: manca il tuo codice`;
  $("pgquale").replaceChildren(new Option(T`Nessun progetto: documenti aperti`, ""), ...[...archivio.progetti.values()].sort((a, b) => a.nome.localeCompare(b.nome)).map(x => new Option(x.nome, x.id)));
  $("pgquale").value = p?.id ?? "";
  for (const b of $("pgvoci").children) { const si = b.dataset.v === vista; b.setAttribute("aria-selected", si); b.tabIndex = si ? 0 : -1; $("pg" + b.dataset.v).hidden = !si; }
  idee = elenco(new Map(voci.map(v => [v.path, v.dati])));
  const per = new Map(voci.map(v => [v.path, v]));
  righe = archivio.documenti().map(d => {
    const v = per.get(d.path), n = Object.keys(v?.dati.evidenze ?? {}).length;
    return { ...d, n, idee: new Set(Object.values(v?.dati.evidenze ?? {}).flatMap(e => e.idee)).size, t: riepilogo(v?.dati, pid, n), stato: statoDi(v?.dati, pid, { aperto: !!d.aperto, quante: n, fermo: !!archivio.congelata(p) }), manca: archivio.manca.has(d.path), errore: archivio.illeggibili.get(d.path) };
  });
  const finiti = righe.filter(r => FINITI.has(r.stato)).length, tot = righe.reduce((a, r) => a + r.n, 0), attivo = righe.reduce((a, r) => a + r.t.attivo, 0), perc = righe.length ? Math.floor(finiti / righe.length * 100) : 0;
  $("pgnumeri").textContent = [p && T`${finiti} di ${righe.length} documenti completati (${perc}%)`, conta(tot, T`1 passaggio`, T`${tot} passaggi`), conta(idee.length, T`1 idea`, T`${idee.length} idee`), attivo ? T`${durata(attivo).replaceAll(" ", "\u00a0")} di lavoro stimato` : ""].filter(Boolean).join(" · ");
  $("pgbarra").firstElementChild.style.width = perc + "%"; $("pgbarra").setAttribute("aria-valuenow", perc);
  $("pgesporta").disabled = !righe.length; bottoni();
  if (vista === "doc") disegnaDoc(p); else if (vista === "tab") tabella.aggiorna(idee); else if (vista === "idee") disegnaIdee(); else confronto.disegna();
}
const orario = new Intl.DateTimeFormat(LOC, { dateStyle: "medium" });
function disegnaDoc(p) {
  const rotti = archivio.rotti.map(r => crea("p", "warn", r.errore));
  if (!p) {
    $("pgmanca").hidden = $("pgscelti").hidden = true;
    const l = [...archivio.progetti.values()].sort((a, b) => (b.modificato ?? "").localeCompare(a.modificato ?? ""));
    const v = crea("div", "pgvuoto"), b = crea("button", "primary", T`Crea un progetto`); b.onclick = () => finestra("nuovo");
    v.append(crea("h2", "", l.length ? T`Scegli un progetto` : T`Il tuo primo progetto`), crea("p", "", T`Un progetto riunisce molti documenti: uno schema di codifica, un solo dataset, le idee e lo stato di ogni documento. Senza progetto puoi comunque codificare: nel dataset vedi i documenti aperti.`), b, ...rotti);
    if (l.length) { const u = crea("ul", "docs"); u.append(...l.map(x => { const li = crea("li"), a = crea("button"), n = Object.keys(x.documenti ?? {}).length; a.append(crea("b", "", x.nome), crea("small", "", [conta(n, T`1 documento`, T`${n} documenti`), x.descrizione, x.modificato && T`modificato il ${orario.format(new Date(x.modificato))}`].filter(Boolean).join(" · "))); a.onclick = prova(() => archivio.scegli(x.id)); li.append(a); return li; })); v.append(u); }
    return $("pglista").replaceChildren(v);
  }
  const via = righe.filter(r => r.manca), m = $("pgmanca"); m.hidden = !via.length && !rotti.length && !righe.some(r => r.errore);
  if (!m.hidden) {
    const b = crea("button", "bordo", T`Cerca in una cartella…`); b.onclick = prova(async () => { const c = await invoke("pick_folder"); if (!c) return; const n = await archivio.ritrova([c], true); q.toast(n ? conta(n, T`1 documento ritrovato`, T`${n} documenti ritrovati`) : T`In quella cartella non ci sono`, { err: !n }); });
    m.replaceChildren(...via.length ? [crea("span", "", conta(via.length, T`1 documento non è più dov'era. Le sue evidenze ci sono ancora.`, T`${via.length} documenti non sono più dov'erano. Le loro evidenze ci sono ancora.`)), ...WEB ? [] : [b]] : [], ...righe.filter(r => r.errore).map(r => crea("p", "warn", `${r.nome}: ${tr(r.errore)}`)), ...rotti);
  }
  const k = norm($("pgq").value).out, f = $("pgfstato").value, ci = new Set(righe.map(r => r.k)); for (const x of scelti) if (!ci.has(x)) scelti.delete(x);
  const o = S.ordineDoc ?? { k: "nome" }, val = { nome: r => r.nome, stato: r => STATI.indexOf(r.stato), n: r => r.n, idee: r => r.idee, tempo: r => r.t.attivo }[o.k];
  const l = righe.filter(r => (!k || norm(r.nome).out.includes(k)) && (!f || r.stato === f)).sort((a, b) => { const x = val(a), y = val(b); return (o.giu ? -1 : 1) * (typeof x === "number" ? x - y : x.localeCompare(y, LOC, { numeric: true })); });
  const s = $("pgscelti"); s.hidden = !scelti.size;
  if (scelti.size) {
    const st = crea("select"); st.setAttribute("aria-label", T`Cambia stato`); st.append(new Option(T`Cambia stato…`, ""), ...STATI.filter(k => k !== "congelato").map(k => new Option(NOMI[k], k))); st.onchange = () => { if (st.value) cambiaStato(righe.filter(r => scelti.has(r.k)), st.value); };
    const t = crea("button", "bordo", T`Togli dal progetto`); t.onclick = prova(async () => { const n = scelti.size, indietro = await archivio.togli([...scelti]); q.toast(conta(n, T`1 documento tolto dal progetto. File ed evidenze restano dove sono`, T`${n} documenti tolti dal progetto. File ed evidenze restano dove sono`), { button: "Annulla", run: prova(indietro) }); });
    const x = crea("button", "", T`Togli la scelta`); x.onclick = () => { scelti.clear(); disegna(); };
    s.replaceChildren(crea("b", "", conta(scelti.size, T`1 documento scelto`, T`${scelti.size} documenti scelti`)), st, t, x);
  }
  if (!righe.length) { const v = crea("div", "pgvuoto"); v.append(crea("h2", "", T`Aggiungi i documenti`), crea("p", "", T`Puoi aggiungere file o una cartella intera. I documenti restano dove sono; se hanno già evidenze libere, entrano nel progetto con loro.`)); return $("pglista").replaceChildren(v); }
  const t = crea("table"), testa = crea("tr"), c0 = crea("th"), tutti = crea("input"); tutti.type = "checkbox"; tutti.checked = l.length > 0 && l.every(r => scelti.has(r.k)); tutti.setAttribute("aria-label", T`Scegli tutti i documenti`);
  tutti.onchange = () => { for (const r of l) scelti[tutti.checked ? "add" : "delete"](r.k); disegna(); }; c0.append(tutti); testa.append(c0);
  for (const [k, n] of [["nome", T`Documento`], ["stato", T`Stato`], ["n", T`Passaggi`], ["idee", T`Idee`], ["tempo", T`Tempo stimato`]]) { const h = crea("th", k === "nome" || k === "stato" ? "" : "num"), b = crea("button", "", n + (o.k === k ? o.giu ? " ↓" : " ↑" : "")); h.setAttribute("aria-sort", o.k === k ? o.giu ? "descending" : "ascending" : "none"); b.onclick = () => { S.ordineDoc = { k, giu: o.k === k && !o.giu }; ricorda(); disegna(); }; h.append(b); testa.append(h); }
  const corpo = crea("tbody"), head = crea("thead"); head.append(testa);
  corpo.append(...l.map(r => {
    const x = crea("tr"), c = crea("input"), a = crea("button", "nome", r.nome), st = crea("select"), td = (e, cls) => { const d = crea("td", cls); d.append(e); return d; };
    c.type = "checkbox"; c.checked = scelti.has(r.k); c.setAttribute("aria-label", T`Scegli ${r.nome}`); c.onchange = () => { scelti[c.checked ? "add" : "delete"](r.k); disegna(); };
    a.title = r.path; a.disabled = r.manca; a.onclick = () => apriDoc(r.path); if (r.manca) x.className = "manca";
    st.append(...STATI.filter(k => k !== "congelato" || k === r.stato).map(k => new Option(NOMI[k], k))); st.value = r.stato; st.disabled = !!r.errore; st.setAttribute("aria-label", T`Stato di ${r.nome}`); st.dataset.s = r.stato; st.onchange = () => cambiaStato([r], st.value);
    x.append(td(c), td(a, "doc"), td(st), td(r.n, "num"), td(r.idee, "num"), td(r.t.attivo ? durata(r.t.attivo) : "—", "num")); return x;
  }));
  t.append(head, corpo); $("pglista").replaceChildren(t);
}
async function cambiaStato(l, stato) {
  const no = l.filter(r => r.n && ["nuovo", "lettura", "vuoto"].includes(stato)), pid = archivio.pid(), si = l.filter(r => !no.includes(r) && !r.errore), ora = new Date().toISOString();
  const ops = si.map(r => { const c = archivio.mondo.get(r.path)?.codifica?.[pid]; return { path: r.path, cambi: { codifica: { [pid]: { stato, modificata: ora, ricercatore: archivio.chi(r.path) } } }, inverso: { codifica: { [pid]: c ? { stato: c.stato ?? null, modificata: c.modificata ?? null, ricercatore: c.ricercatore ?? null } : null } } }; });
  await esegui(T`stato dei documenti`, ops); disegna();
  if (no.length) q.toast(conta(no.length, T`«${no[0].nome}» ha già delle evidenze: non può essere «${NOMI[stato]}»`, T`${no.length} documenti hanno già delle evidenze: non possono essere «${NOMI[stato]}»`), { err: true });
}
async function apriDoc(path, id) { chiudi(); await q.apri(path, id); }

// ------------------------------------------------------------ idee
function disegnaIdee() {
  const k = norm($("iq").value).out, m = $("imostra").value, ci = new Set(idee.map(i => i.id)); for (const x of ideeScelte) if (!ci.has(x)) ideeScelte.delete(x);
  const l = idee.filter(i => (m === "tutte" || (m === "piu" ? i.passaggi.length > 1 : !i.testo)) && (!k || norm([i.testo, ...i.passaggi.flatMap(x => [x.e.citazione, x.e.parafrasi])].join("\n")).out.includes(k)));
  $("in").textContent = l.length === idee.length ? conta(idee.length, T`1 idea`, T`${idee.length} idee`) : T`${l.length} di ${idee.length} idee`; $("iunisci").disabled = ideeScelte.size < 2;
  const nomi = new Map(archivio.documenti().map(d => [d.path, d.nome])), carte = l.slice(0, quanteIdee).map(i => {
    const x = crea("article", "idea"), testa = crea("header"), c = crea("input"), t = crea("textarea"), u = crea("ul");
    c.type = "checkbox"; c.checked = ideeScelte.has(i.id); c.setAttribute("aria-label", T`Scegli questa idea`); c.onchange = () => { ideeScelte[c.checked ? "add" : "delete"](i.id); $("iunisci").disabled = ideeScelte.size < 2; };
    t.rows = 1; t.value = i.testo; t.placeholder = T`Scrivi l'idea con parole tue`; t.setAttribute("aria-label", T`Testo dell'idea`); t.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); t.blur(); } else if (e.key === "Escape") { e.stopPropagation(); t.value = i.testo; t.blur(); } };
    t.onchange = () => esegui(T`testo dell'idea`, scriviIdea(archivio.mondo, i.id, t.value.trim()));
    testa.append(c, t); x.append(testa, u);
    u.append(...i.passaggi.map(({ path, id, e }) => { const li = crea("li"), b = crea("button"), cat = categoriaDi(e, archivio.schema(), archivio.mondo.get(path)); b.style.setProperty("--c", cat.colore); b.append(crea("b", "", cat.nome), crea("small", "", `${nomi.get(path)}, p. ${e.posizioni.map(p => p.pagina).join(", ")}`), crea("span", "", e.parafrasi || e.citazione || T`Area della pagina`)); b.onclick = () => apriDoc(path, id); li.append(b); return li; }));
    return x;
  });
  if (l.length > quanteIdee) { const b = crea("button", "bordo", conta(l.length - quanteIdee, T`Mostra un'altra idea`, T`Mostra altre ${Math.min(100, l.length - quanteIdee)} idee`)); b.onclick = () => { quanteIdee += 100; disegnaIdee(); }; carte.push(b); }
  $("ilista").replaceChildren(...carte.length ? carte : [crea("p", "hint", idee.length ? T`Nessuna idea corrisponde.` : T`Ogni passaggio che raccogli porta un'idea. Qui le vedi tutte, con i passaggi che le sostengono.`)]);
}
/** Le idee di un passaggio. `esegui` applica le modifiche, `mondo()` dà i dati aggiornati. */
export function finestraIdee({ path, id, esegui, mondo, mio, dopo }) {
  const passa = async ops => { if (await esegui(ops) !== false) mostra(); };
  function mostra() {
    const m = mondo(), e = m.get(path)?.evidenze?.[id]; if (!e) return $("rideed").close();
    const tutte = elenco(mio()), nomi = new Map(archivio.documenti().map(d => [d.path, d.nome]));
    $("rideec").textContent = e.citazione || T`Area della pagina`;
    $("rideel").replaceChildren(...e.idee.map(i => {
      const x = tutte.find(t => t.id === i) ?? { id: i, testo: "", passaggi: [] }, r = crea("div", "ridea"), t = crea("textarea"), altri = x.passaggi.filter(p => p.id !== id || p.path !== path), b = crea("button", "bordo", T`Separa`);
      t.rows = 2; t.value = x.testo; t.placeholder = T`Scrivi l'idea con parole tue`; t.setAttribute("aria-label", T`Testo dell'idea`); t.onchange = () => passa(scriviIdea(m, i, t.value.trim()));
      b.disabled = !altri.length && e.idee.length === 1; b.title = T`Questo passaggio non sostiene più questa idea`; b.onclick = () => passa(separa(m, { path, id }, i));
      r.append(t, crea("small", "", altri.length ? T`Anche: ${altri.slice(0, 12).map(p => `${p.path === path ? "" : (nomi.get(p.path) ?? "") + ", "}p. ${p.e.posizioni[0]?.pagina}`).join(" · ")}` : T`Solo in questo passaggio`), b); return r;
    }));
    $("rideen").onclick = () => passa(aggiungiIdea(m, { path, id }));
    const cerca = () => {
      const k = norm($("rideeq").value).out, l = tutte.filter(i => !e.idee.includes(i.id) && (!k || norm(nomeIdea(i)).out.includes(k))).reverse();
      $("rideea").replaceChildren(...l.slice(0, 40).map(i => { const b = crea("button"), p = i.passaggi[0]; b.append(crea("span", "", nomeIdea(i).slice(0, 200) || T`Area della pagina`), crea("small", "", [conta(i.passaggi.length, T`1 passaggio`, T`${i.passaggi.length} passaggi`), nomi.get(p.path), `p. ${p.e.posizioni[0]?.pagina}`].filter(Boolean).join(" · "))); b.onclick = () => passa(collega(m, { path, id }, i.id)); return b; }),
        ...l.length ? [] : [crea("p", "hint", T`Non ci sono altre idee da collegare.`)]);
    };
    $("rideeq").oninput = cerca; cerca();
  }
  $("rideeq").value = ""; mostra();
  $("rideed").onclose = () => dopo?.(); $("rideed").showModal();
}

// ------------------------------------------------------------ finestre del progetto
let modoF = "nuovo";
function finestra(modo) {
  modoF = modo; const p = archivio.attivo();
  $("pgsett").textContent = { nuovo: T`Nuovo progetto`, imposta: T`Impostazioni del progetto`, duplica: T`Duplica il progetto` }[modo];
  $("pgsi").textContent = { nuovo: T`Crea il progetto`, imposta: T`Salva`, duplica: T`Duplica` }[modo];
  $("pgnome").value = modo === "nuovo" ? "" : modo === "duplica" ? T`${p.nome} (copia)` : p.nome; $("pgdesc").value = modo === "nuovo" ? "" : p.descrizione ?? ""; $("pgchi").value = modo === "nuovo" ? archivio.R().ricercatore : p.ricercatore ?? "";
  $("pgmodl").hidden = modo !== "nuovo"; riempiModelli($("pgmod"), T`Come le categorie che uso adesso`);
  const aperti = S.schede.length; $("pgconl").hidden = modo === "imposta" || modo === "nuovo" && !aperti; $("pgcon").checked = true;
  $("pgcont").textContent = modo === "duplica" ? T`Copia anche evidenze, idee e stati` : conta(aperti, T`Aggiungi il documento aperto`, T`Aggiungi i ${aperti} documenti aperti`);
  $("pgind").checked = modo !== "nuovo" && !!p.indipendente; $("pgind").closest("label").hidden = modo === "duplica"; firme(); $("pgset").showModal();
}
/** Passando alla codifica indipendente, le evidenze senza firma non sarebbero di nessuno: si chiede di firmarle. */
function firme() {
  const p = archivio.attivo(), n = modoF === "imposta" && $("pgind").checked && !p.indipendente ? archivio.firme(p, $("pgchi").value.trim()) : { senza: 0 };
  $("pgfirl").hidden = !n.senza; $("pgfirt").textContent = conta(n.senza, T`Firma con il tuo codice l'evidenza che non ha firma`, T`Firma con il tuo codice le ${n.senza} evidenze che non hanno firma`);
}
async function salvaFinestra(e) {
  e.preventDefault();
  const nome = $("pgnome").value.trim(), descrizione = $("pgdesc").value.trim(), ricercatore = $("pgchi").value.trim(), con = !$("pgconl").hidden && $("pgcon").checked, p = archivio.attivo();
  const ind = $("pgind").checked && modoF !== "duplica", cambia = modoF === "imposta" && ind !== !!p.indipendente;
  if (!nome) return $("pgnome").focus();
  if (ind && !ricercatore && !archivio.R().ricercatore) { $("pgchi").focus(); return q.toast("Per la codifica indipendente serve il tuo codice di ricercatore, per esempio R1", { err: true }); }
  if (cambia && archivio.congelata(p)) return q.toast("La tua codifica è congelata: riaprila prima di cambiare il modo di codificare", { err: true });
  $("pgsi").disabled = true;
  try {
    if (modoF === "imposta") {
      const prima = archivio.codice(p); await archivio.salvaProgetto(p.id, { nome, descrizione, ricercatore });
      const chi = archivio.codice(archivio.attivo());
      if (cambia) {
        await archivio.indipendente(archivio.attivo(), ind, chi, !$("pgfirl").hidden && $("pgfir").checked);
        const n = ind ? archivio.firme(p, chi) : { altre: 0, senza: 0 }, via = n.altre + n.senza;
        q.toast(ind ? T`Codifica indipendente: da adesso vedi solo le evidenze di ${chi}` + (via ? "\n" + conta(via, T`1 evidenza di altri è nascosta`, T`${via} evidenze di altri sono nascoste`) : "") : T`Codifica condivisa: da adesso si vedono le evidenze di tutti`);
      } else if (ind && chi !== prima) q.toast(T`Adesso codifica ${chi}: si vedono solo le sue evidenze`);
    }
    else if (modoF === "duplica") { await archivio.duplica(p.id, nome, con); await archivio.salvaProgetto(archivio.attivo().id, { descrizione, ricercatore }); }
    else {
      if (ricercatore) { archivio.R().ricercatore ||= ricercatore; ricorda(); }
      const m = $("pgmod").value; await archivio.crea({ nome, descrizione, ricercatore, schema: m === "" ? copiaSchema(archivio.R().schema) : modelli()[+m][1]() });
      if (ind) await archivio.indipendente(archivio.attivo(), true, ricercatore || archivio.R().ricercatore, false);
      if (con) racconta(await archivio.aggiungi(S.schede.map(s => s.path)));
    }
    pila.u = []; pila.r = []; $("pgset").close();
  } catch (x) { q.toast(x, { err: true }); } finally { $("pgsi").disabled = false; }
}
function racconta(r) {
  const m = [conta(r.aggiunti, T`1 documento aggiunto`, T`${r.aggiunti} documenti aggiunti`), r.adottate && conta(r.adottate, T`con 1 evidenza già raccolta`, T`con ${r.adottate} evidenze già raccolte`), r.doppi && conta(r.doppi, T`1 c'era già`, T`${r.doppi} c'erano già`)].filter(Boolean).join(", ");
  const senza = archivio.senzaFirma(), righe = [m];
  if (senza) righe.push(conta(senza, T`1 evidenza non ha firma: finché non la firmi non la vedi`, T`${senza} evidenze non hanno firma: finché non le firmi non le vedi`));
  if (r.errori.length) righe.push(T`Non aggiunti: ${r.errori.slice(0, 5).join("; ")}`);
  q.toast(righe.join("\n"), { err: !!r.errori.length, resta: !!senza, ...senza && { button: T`Firma come ${archivio.codice(archivio.attivo())}`, run: () => esegui(T`firma`, archivio.firma()) } });
}
async function aggiungi(paths) {
  if (!paths?.length || !(await consenti(paths))) return;
  $("pgnumeri").textContent = conta(paths.length, T`Leggo 1 documento…`, T`Leggo ${paths.length} documenti…`);
  try { racconta(await archivio.aggiungi(paths)); } finally { disegna(); }
}
/** Apre la copia di un progetto, da qui, trascinata o aperta come un documento. */
export const importa = prova(async file => {
  const p = await invoke("peek_research_project", { path: file });
  let cartella = null;
  if (!WEB) { q.toast(p.esiste ? T`«${p.nome}» c'è già: unisco le evidenze, senza togliere nulla. Scegli la cartella dei documenti` : T`Scegli la cartella dei documenti di «${p.nome}», o dove metterli`, { resta: true }); cartella = await invoke("pick_folder"); if (!cartella) return q.toast("Progetto non aperto", { breve: true }); }
  const r = await invoke("import_research_project", { path: file, cartella });
  await archivio.carica(); await archivio.scegli(r.progetto.id);
  pila.u = []; pila.r = []; if (!aperta()) await apri("doc"); else { vista = "doc"; disegna(); }
  q.toast(conta(r.evidenze, T`Progetto «${r.progetto.nome}» aperto: 1 evidenza nuova o aggiornata`, T`Progetto «${r.progetto.nome}» aperto: ${r.evidenze} evidenze nuove o aggiornate`) + (r.assenti ? "\n" + conta(r.assenti, T`1 documento manca: cercalo dalla lista`, T`${r.assenti} documenti mancano: cercali dalla lista`) : ""), { err: !!r.assenti });
  if (r.progetto.indipendente && !archivio.codice(archivio.attivo())) { finestra("imposta"); $("pgchi").focus(); q.toast("La codifica è indipendente: scrivi il tuo codice di ricercatore, diverso da quello degli altri", { resta: true }); }
});

/** File trascinati mentre la pagina è aperta: entrano nel progetto. */
export function ricevi(paths) {
  if (!aperta() || !archivio.attivo()) return false;
  const cod = paths.filter(p => /\.postilla-codifica$/i.test(p) || vista === "conf" && /\.(csv|json|tsv|txt)$/i.test(p)); if (cod.length) { codifiche(cod); paths = paths.filter(p => !cod.includes(p)); if (!paths.length) return true; }
  prova(async () => { for (const p of paths.filter(p => /\.postilla-ricerca$/i.test(p))) await importa(p); await aggiungi(paths.filter(p => !/\.postilla(-ricerca)?$/i.test(p))); })();
  return true;
}
/** Codifiche di altri, trascinate o aperte come un documento: si aggiungono al progetto attivo. */
export async function codifiche(paths) {
  if (!archivio.attivo()) return q.toast("Apri prima il progetto a cui appartiene questa codifica", { err: true });
  confronto.vai("fonti"); if (!aperta()) await apri("conf"); else { vista = "conf"; disegna(); }
  await confronto.importa(paths);
}
export function tasto(e) {
  if (document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase(), scrive = e.target.closest?.("input:not([type=checkbox]), textarea, select"), ctrl = comando(e);
  if (k === "escape") { if (!tabella.chiudiTendine() && !scrive) chiudi(); else if (scrive) e.target.blur(); return e.preventDefault(); }
  if (ctrl && k === "f") { e.preventDefault(); return $({ doc: "pgq", tab: "dq", idee: "iq", conf: "coq" }[vista])?.focus(); }
  if (ctrl && !scrive && (k === "z" || k === "y")) { e.preventDefault(); return annulla(k === "z" && !e.shiftKey); }
  if (ctrl && !(APPLE && k === "h" && !e.shiftKey) && "ohkwstpr,".includes(k) || /^f[357]$/.test(k)) e.preventDefault();
}

export function avvia(contesto) {
  q = contesto; NOMI = contesto.stati;
  tabella.avvia({ toast: q.toast, esegui, elimina, apri: apriDoc, unisci: l => unisciIdee([...new Set(l.flatMap(r => r.e.idee))]),
    idee: (path, id) => finestraIdee({ path, id, esegui: ops => esegui(T`idee del passaggio`, ops), mondo: () => archivio.mondo, mio: archivio.mondoMio, dopo: () => $("dgriglia").focus() }) });
  confronto.avvia({ ...q, registra, annulla: () => annulla(true), impostazioni: () => { finestra("imposta"); $("pgchi").focus(); }, indica: prova(async (path, e) => { chiudi(); await q.indica(path, e); }) });
  $("pgcod").onclick = () => { if (!archivio.codice(archivio.attivo())) return finestra("imposta"); vista = "conf"; confronto.vai("fonti"); disegna(); };
  $("pgind").onchange = $("pgchi").oninput = firme;
  $("rideeno").onclick = () => $("rideed").close();
  $("pgchiudi").onclick = chiudi; $("pgundo").onclick = () => annulla(true); $("pgredo").onclick = () => annulla(false);
  $("pgquale").onchange = prova(async () => { pila.u = []; pila.r = []; scelti.clear(); await archivio.scegli($("pgquale").value || null); if (archivio.manca.size) await archivio.ritrova(archivio.cartelle(), false); });
  $("pgnuovo").onclick = () => finestra("nuovo"); $("pgimpo").onclick = () => finestra("imposta"); $("pgform").onsubmit = salvaFinestra; $("pgno").onclick = () => $("pgset").close();
  $("pgschema").onclick = () => q.schema(archivio.attivo());
  const menu = (id, f) => { $(id).onclick = () => { $("pgmenu").hidePopover(); f(); }; };
  $("pgmenu").ontoggle = () => { const b = $("pgaltro").getBoundingClientRect(), m = $("pgmenu"); if (m.matches(":popover-open")) { m.style.left = Math.max(8, Math.min(b.left, innerWidth - m.offsetWidth - 12)) + "px"; m.style.top = b.bottom + 6 + "px"; } };
  menu("pgduplica", () => finestra("duplica"));
  menu("pgelimina", prova(async () => { const p = archivio.attivo(), indietro = await archivio.elimina(p.id); pila.u = []; pila.r = []; q.toast(T`Progetto «${p.nome}» eliminato. Documenti ed evidenze restano dove sono`, { button: "Annulla", run: prova(indietro), err: true }); }));
  menu("pgimporta", prova(async () => { const l = await invoke("pick_files", { ricerca: true }); const f = l.find(x => /\.postilla-ricerca$/i.test(x)); if (f) await importa(f); else if (l.length) q.toast("Non è la copia di un progetto di ricerca (.postilla-ricerca)", { err: true }); }));
  menu("pgcopia", () => { $("pgpacdoc").checked = false; document.querySelector("[name=pgpacche][value=tutto]").checked = true; $("pgpac").showModal(); });
  $("pgpacno").onclick = () => $("pgpac").close();
  $("pgpacsi").onclick = prova(async () => {
    const p = archivio.attivo(), documenti = $("pgpacdoc").checked, perAltri = document.querySelector("[name=pgpacche]:checked").value === "altri"; $("pgpac").close();
    const out = await invoke("ask_save_text", { path: archivio.documenti()[0]?.path ?? null, nome: p.nome.replace(/[<>:"/\\|?*]/g, "-") + ".postilla-ricerca", titolo: T`Salva una copia del progetto` });
    if (!out) return;
    const senza = await invoke("export_research_project", { id: p.id, out, documenti, perAltri });
    esportazione.salvato(out, (perAltri ? T`progetto per un altro ricercatore, senza evidenze` : T`copia del progetto`) + (senza ? "\n" + conta(senza, T`Manca 1 documento, che non è più dov'era`, T`Mancano ${senza} documenti, che non sono più dov'erano`) : ""), !!senza);
  });
  $("pgvoci").onclick = e => { const v = e.target.closest("button")?.dataset.v; if (v) { vista = v; disegna(); } };
  $("pgvoci").onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return; const l = [...$("pgvoci").children], b = l[(l.findIndex(x => x.dataset.v === vista) + d + l.length) % l.length]; vista = b.dataset.v; disegna(); b.focus(); };
  $("pgq").oninput = $("pgfstato").onchange = () => disegna();
  $("pgfstato").replaceChildren(new Option(T`Tutti gli stati`, ""), ...STATI.filter(k => k !== "congelato").map(k => new Option(NOMI[k], k)));
  $("pgagg").onclick = prova(async () => aggiungi((await invoke("pick_files")).filter(f => !/\.postilla(-ricerca|-codifica)?$/i.test(f))));
  $("pgcart").hidden = WEB; $("pgcart").onclick = prova(async () => { const c = await invoke("pick_folder"); if (!c) return; const l = await invoke("folder_docs", { cartella: c }); if (!l.length) return q.toast(MAC ? "In questa cartella non ci sono PDF" : "In questa cartella non ci sono PDF o Word", { err: true }); await aggiungi(l); });
  $("pgaperti").onclick = prova(() => S.schede.length ? aggiungi(S.schede.map(s => s.path)) : q.toast("Non ci sono documenti aperti"));
  $("iq").oninput = $("imostra").onchange = () => { quanteIdee = 100; disegnaIdee(); }; $("iunisci").onclick = () => unisciIdee([...ideeScelte]);
  $("pgesporta").onclick = prova(async () => {
    const p = archivio.attivo(), nome = p?.nome ?? T`Evidenze`, tutto = { nome: p ? conta(righe.length, T`Tutto il progetto (1 documento)`, T`Tutto il progetto (${righe.length} documenti)`) : T`Tutti i documenti aperti nelle schede (${S.schede.length})`, file: nome, voci: () => archivio.visibile() }, l = [tutto];
    if (scelti.size) l.unshift({ nome: conta(scelti.size, T`Il documento scelto`, T`I ${scelti.size} documenti scelti`), file: nome, voci: () => { const s = new Set(righe.filter(r => scelti.has(r.k)).map(r => r.path)); return archivio.visibile().filter(v => s.has(v.path)); } });
    if (vista === "tab" && tabella.filtrato()) l.unshift({ nome: conta(tabella.quante(), T`Solo i risultati dei filtri (1 passaggio)`, T`Solo i risultati dei filtri (${tabella.quante()} passaggi)`), file: nome, voci: tabella.risultati });
    const f = p?.codifiche ? await confronto.finale(p) : null; if (f) l[vista === "conf" ? "unshift" : "push"](f);
    esportazione.apri(l);
  });
  archivio.quandoCambia(() => disegna());
}
