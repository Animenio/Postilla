// La scheda di un progetto di ricerca: a che punto è, i suoi documenti, il confronto; e la scheda con la sua tabella. Coprono la lettura finché sono aperte.
import { S, ricorda } from "./stato.js";
import { T, tr, LOC } from "./testi.js";
import { norm } from "./testo.js";
import * as archivio from "./archivio.js";
import * as tabella from "./tabella.js";
import * as esportazione from "./esportazione.js";
import * as confronto from "./riconcilia.js";
import { FINITI, ordinate, soltanto, STATI, statoDi } from "./evidenze.js";
import { adesso, PASSI } from "./percorso.js";
import { aggiungiIdea, collega, elenco, nomeIdea, scriviIdea, separa, unisci } from "./idee.js";
import { durata, riepilogo } from "./tempo.js";
const { invoke } = window.__TAURI__.core;
import { APPLE, MAC, WEB, comando } from "./sistema.js";
import { consenti } from "./accesso.js";
import * as pagine from "./pagine.js";
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const conta = (n, uno, tanti) => n === 1 ? uno : tanti;

let q, NOMI, vista = "doc", scelti = new Set(), idee = [];
const pile = { progetto: { u: [], r: [] }, note: { u: [], r: [] } }; // ciò che si cambia nelle note non si annulla per sbaglio dal progetto, né il contrario
const pila = () => pile[pagine.aperta() === "notep" ? "note" : "progetto"];
const inTabella = () => pagine.aperta() === "tabella";
export const aperta = () => pagine.aperta() === "progetti" || inTabella();

/** Rende attivo un progetto. Ciò che si è annullabile appartiene a quello di prima e si dimentica. */
export async function usa(id) {
  if (S.progetto === id) return archivio.leggi();
  pile.progetto = { u: [], r: [] }; scelti.clear(); vista = "doc";
  await archivio.scegli(id);
}
/** `quale`: "progetti" per la scheda del progetto, "tabella" per i suoi dati. */
export async function apri(quale, id) {
  const lettura = usa(id);
  pagine.mostra(quale); disegna();
  if (inTabella()) $("dgriglia").focus({ preventScroll: true }); else ($("pgadesso").querySelector("button") ?? $("pgchiudi")).focus({ preventScroll: true });
  try {
    await lettura;
    if (S.progetto !== id) return;
    if (inTabella()) tabella.ultima();
    const n = archivio.manca.size ? await archivio.ritrova(archivio.cartelle(), false) : 0;
    if (n) q.toast(conta(n, T`1 documento rinominato ritrovato`, T`${n} documenti rinominati ritrovati`));
  } catch (e) { q.toast(e, { err: true }); }
}
const prova = f => async (...a) => { try { return await f(...a); } catch (e) { q.toast(e, { err: true }); } };

// ------------------------------------------------------------ modifiche
/** `chiave`: le modifiche di fila con la stessa chiave, come uno stesso testo scritto a più riprese, si annullano insieme. */
export async function esegui(cosa, ops, chiave) {
  if (!ops.length) return true;
  try { await archivio.applica(ops); } catch (e) { q.toast(e, { err: true }); return false; }
  const u = pila().u.at(-1);
  if (chiave && u?.chiave === chiave && u.ops.length === ops.length && u.ops.every((o, i) => o.path === ops[i].path)) { u.ops = ops.map((o, i) => ({ ...o, inverso: u.ops[i].inverso })); pila().r = []; bottoni(); }
  else registra({ cosa, ops, chiave });
  return true;
}
/** `op`: { cosa, ops } o { cosa, fai(indietro) }. */
function registra(op) { const p = pila(); p.u.push(op); p.r = []; if (p.u.length > 100) p.u.shift(); bottoni(); }
let girando = false;
export async function annulla(indietro) {
  const p = pila(), da = indietro ? p.u : p.r, op = da.at(-1);
  if (!op) return q.toast(indietro ? "Niente da annullare" : "Niente da ripetere");
  if (girando) return; girando = true;
  try { if (op.fai) await op.fai(indietro); else await archivio.applica(op.ops, indietro ? "inverso" : "cambi"); da.pop(); (indietro ? p.r : p.u).push(op); q.toast(indietro ? T`Annullato: ${op.cosa}` : T`Ripetuto: ${op.cosa}`, { breve: true }); }
  catch (e) { q.toast(e, { err: true }); } finally { girando = false; bottoni(); }
}
function bottoni() {
  $("pgundo").disabled = $("tbundo").disabled = !pile.progetto.u.length; $("pgredo").disabled = $("tbredo").disabled = !pile.progetto.r.length;
  $("ntundo").disabled = !pile.note.u.length; $("ntredo").disabled = !pile.note.r.length;
}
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
/** `mondo` e `progetto`: dove stanno quei passaggi, se non sono quelli della pagina dei progetti. */
export async function unisciIdee(l, mondo = archivio.mondo, progetto) {
  if (l.length < 2) return q.toast("Hanno già lo stesso appunto");
  const ops = unisci(mondo, l).map(o => progetto === undefined ? o : { ...o, progetto });
  if (await esegui(T`appunti uniti`, ops)) q.toast(T`${l.length} appunti uniti: i passaggi ci sono tutti`, { button: "Annulla", run: () => annulla(true) });
}

// ------------------------------------------------------------ disegno
let righe = [];
export function disegna() {
  if (!aperta()) return;
  const p = archivio.attivo(), voci = archivio.visibile(), pid = archivio.pid();
  if (!p) return pagine.chiudi(); // eliminato
  $("pgtit").textContent = $("tbnome").textContent = p.nome; $("pgtit").title = p.descrizione || p.nome;
  const ferma = archivio.congelata(p), cod = archivio.codice(p); $("pgcod").hidden = !p.indipendente && !ferma;
  $("pgcod").textContent = ferma ? T`${cod}: congelata, versione ${ferma.versione}` : cod ? T`Codifica indipendente · ${cod}` : T`Codifica indipendente: manca il tuo codice`;
  $("pgdoc").hidden = vista !== "doc"; $("pgconf").hidden = vista !== "conf";
  idee = elenco(new Map(voci.map(v => [v.path, v.dati])));
  const per = new Map(voci.map(v => [v.path, v]));
  righe = archivio.documenti().map(d => {
    const v = per.get(d.path), n = Object.keys(v?.dati.evidenze ?? {}).length;
    return { ...d, n, idee: [...new Set(Object.values(v?.dati.evidenze ?? {}).flatMap(e => e.idee))].filter(i => v.dati.idee?.[i]?.testo).length, t: riepilogo(v?.dati, pid, n), stato: statoDi(v?.dati, pid, { aperto: !!d.aperto, quante: n, fermo: !!archivio.congelata(p) }), manca: archivio.manca.has(d.path), errore: archivio.illeggibili.get(d.path) };
  });
  const finiti = righe.filter(r => FINITI.has(r.stato)).length, tot = righe.reduce((a, r) => a + r.n, 0), attivo = righe.reduce((a, r) => a + r.t.attivo, 0), scritte = idee.filter(i => i.testo).length, perc = righe.length ? Math.floor(finiti / righe.length * 100) : 0;
  $("pgnumeri").textContent = [T`${finiti} di ${righe.length} documenti completati (${perc}%)`, conta(tot, T`1 passaggio`, T`${tot} passaggi`), conta(scritte, T`1 appunto`, T`${scritte} appunti`), attivo ? T`${durata(attivo).replaceAll(" ", "\u00a0")} di lavoro stimato` : ""].filter(Boolean).join(" · ");
  $("pgbarra").firstElementChild.style.width = perc + "%"; $("pgbarra").setAttribute("aria-valuenow", perc);
  $("pgesporta").disabled = $("tbesporta").disabled = !righe.length; bottoni();
  if (inTabella()) return tabella.aggiorna(idee);
  disegnaPassi(p);
  if (vista === "doc") disegnaDoc(); else confronto.disegna();
}
const NOMI_PASSI = { codifica: T`Codifica`, controlla: T`Controlla`, confronta: T`Confronta con gli altri`, esporta: T`Esporta` };
/** I quattro passi, e il riquadro «Adesso» con la prossima cosa da fare. */
function disegnaPassi(p) {
  const verificare = archivio.visibile().reduce((a, v) => a + Object.values(v.dati.evidenze).filter(e => e.stato === "to_check").length, 0), nome = new Map(righe.map(r => [r, r.nome]));
  const o = ordinati(righe), a = adesso({ documenti: o, codice: archivio.codice(p), indipendente: !!p.indipendente, congelata: !!archivio.congelata(p), verificare }), doc = a.doc && nome.get(a.doc);
  const va = { codifica: () => { vista = "doc"; disegna(); }, controlla: () => q.pagina("tabella", p.id), confronta: () => { vista = "conf"; disegna(); }, esporta };
  $("pgpassi").replaceChildren(...PASSI.map((k, i) => { const li = crea("li", i < PASSI.indexOf(a.passo) ? "fatto" : ""), b = crea("button", (vista === "conf" ? k === "confronta" : k === "codifica") ? "qui" : "", NOMI_PASSI[k]); if (k === a.passo) b.setAttribute("aria-current", "step"); b.disabled = k === "esporta" && !righe.length; b.onclick = prova(va[k]); li.append(b); return li; }));
  const apre = () => apriDoc(a.doc.path), [testo, tasto, f] = {
    aggiungi: () => [T`aggiungi i documenti da codificare.`, T`Scegli i file…`, () => $("pgagg").click()],
    codice: () => [T`scrivi il tuo codice di ricercatore: così si riconosce il tuo lavoro.`, T`Scrivi il codice`, () => { finestra("imposta"); $("pgchi").focus(); }],
    comincia: () => [T`codifica «${doc}». Seleziona un passaggio e tocca la sua categoria.`, T`Comincia`, apre],
    continua: () => [T`continua a codificare «${doc}».`, T`Continua`, apre],
    verifica: () => [T`«${doc}» è da verificare.`, T`Aprilo`, apre],
    ritrova: () => [T`ritrova i documenti che non sono più dov'erano.`],
    controlla: () => [conta(verificare, T`c'è 1 passaggio da verificare.`, T`ci sono ${verificare} passaggi da verificare.`), T`Apri la tabella`, va.controlla],
    congela: () => [T`hai finito i tuoi documenti. Congela la tua codifica, poi confrontala con quella degli altri.`, T`Vai al confronto`, () => { confronto.vai("fonti"); va.confronta(); }],
    confronta: () => [T`confronta la tua codifica con quella degli altri.`, T`Vai al confronto`, va.confronta],
    esporta: () => [T`tutti i documenti sono completati. Controlla la tabella, poi esportala.`, T`Esporta`, esporta],
  }[a.cosa]();
  const t = crea("p"); t.append(crea("b", "", T`Adesso:`), " " + testo);
  $("pgadesso").replaceChildren(t); if (tasto && !(a.cosa === "confronta" && vista === "conf")) { const b = crea("button", "primary", tasto); b.onclick = prova(f); $("pgadesso").append(b); }
}
function ordinati(l) {
  const o = S.ordineDoc ?? { k: "nome" }, val = { nome: r => r.nome, stato: r => STATI.indexOf(r.stato), n: r => r.n, idee: r => r.idee, tempo: r => r.t.attivo }[o.k];
  return [...l].sort((a, b) => { const x = val(a), y = val(b); return (o.giu ? -1 : 1) * (typeof x === "number" ? x - y : x.localeCompare(y, LOC, { numeric: true })); });
}
/** Ciò che si può esportare: tutto, i documenti scelti, i risultati dei filtri, il dataset finale del confronto. */
async function esporta() {
  const p = archivio.attivo(), nome = p.nome, l = [{ nome: conta(righe.length, T`Tutto il progetto (1 documento)`, T`Tutto il progetto (${righe.length} documenti)`), file: nome, voci: () => archivio.visibile() }];
  if (scelti.size && !inTabella()) l.unshift({ nome: conta(scelti.size, T`Il documento scelto`, T`I ${scelti.size} documenti scelti`), file: nome, voci: () => { const s = new Set(righe.filter(r => scelti.has(r.k)).map(r => r.path)); return archivio.visibile().filter(v => s.has(v.path)); } });
  if (inTabella() && tabella.filtrato()) l.unshift({ nome: conta(tabella.quante(), T`Solo i risultati dei filtri (1 passaggio)`, T`Solo i risultati dei filtri (${tabella.quante()} passaggi)`), file: nome, voci: tabella.risultati });
  const f = p.codifiche ? await confronto.finale(p) : null; if (f) l[vista === "conf" && !inTabella() ? "unshift" : "push"](f);
  esportazione.apri(l);
}
function disegnaDoc() {
  const rotti = archivio.rotti.map(r => crea("p", "warn", r.errore));
  const via = righe.filter(r => r.manca), m = $("pgmanca"); m.hidden = !via.length && !rotti.length && !righe.some(r => r.errore);
  if (!m.hidden) {
    const b = crea("button", "bordo", T`Cerca in una cartella…`); b.onclick = prova(async () => { const c = await invoke("pick_folder"); if (!c) return; const n = await archivio.ritrova([c], true); q.toast(n ? conta(n, T`1 documento ritrovato`, T`${n} documenti ritrovati`) : T`In quella cartella non ci sono`, { err: !n }); });
    m.replaceChildren(...via.length ? [crea("span", "", conta(via.length, T`1 documento non è più dov'era. Le sue evidenze ci sono ancora.`, T`${via.length} documenti non sono più dov'erano. Le loro evidenze ci sono ancora.`)), ...WEB ? [] : [b]] : [], ...righe.filter(r => r.errore).map(r => crea("p", "warn", `${r.nome}: ${tr(r.errore)}`)), ...rotti);
  }
  const k = norm($("pgq").value).out, f = $("pgfstato").value, ci = new Set(righe.map(r => r.k)); for (const x of scelti) if (!ci.has(x)) scelti.delete(x);
  const o = S.ordineDoc ?? { k: "nome" }, l = ordinati(righe.filter(r => (!k || norm(r.nome).out.includes(k)) && (!f || r.stato === f)));
  const s = $("pgscelti"); s.hidden = !scelti.size;
  if (scelti.size) {
    const st = crea("select"); st.setAttribute("aria-label", T`Cambia stato`); st.append(new Option(T`Cambia stato…`, ""), ...STATI.filter(k => k !== "congelato").map(k => new Option(NOMI[k], k))); st.onchange = () => { if (st.value) cambiaStato(righe.filter(r => scelti.has(r.k)), st.value); };
    const t = crea("button", "bordo", T`Togli dal progetto`); t.onclick = prova(async () => { const n = scelti.size, indietro = await archivio.togli([...scelti]); q.toast(conta(n, T`1 documento tolto dal progetto. File ed evidenze restano dove sono`, T`${n} documenti tolti dal progetto. File ed evidenze restano dove sono`), { button: "Annulla", run: prova(indietro) }); });
    const x = crea("button", "", T`Togli la scelta`); x.onclick = () => { scelti.clear(); disegna(); };
    s.replaceChildren(crea("b", "", conta(scelti.size, T`1 documento scelto`, T`${scelti.size} documenti scelti`)), st, t, x);
  }
  if (!righe.length) { const v = crea("div", "pgvuoto"); v.append(crea("h2", "", T`Aggiungi i documenti`), crea("p", "", T`Puoi aggiungere file o una cartella intera. I documenti restano dove sono.`)); return $("pglista").replaceChildren(v); }
  const t = crea("table"), testa = crea("tr"), c0 = crea("th"), tutti = crea("input"); tutti.type = "checkbox"; tutti.checked = l.length > 0 && l.every(r => scelti.has(r.k)); tutti.setAttribute("aria-label", T`Scegli tutti i documenti`);
  tutti.onchange = () => { for (const r of l) scelti[tutti.checked ? "add" : "delete"](r.k); disegna(); }; c0.append(tutti); testa.append(c0);
  for (const [k, n] of [["nome", T`Documento`], ["stato", T`Stato`], ["n", T`Passaggi`], ["idee", T`Appunti`], ["tempo", T`Tempo stimato`]]) { const h = crea("th", k === "nome" || k === "stato" ? "" : "num"), b = crea("button", "", n + (o.k === k ? o.giu ? " ↓" : " ↑" : "")); h.setAttribute("aria-sort", o.k === k ? o.giu ? "descending" : "ascending" : "none"); b.onclick = () => { S.ordineDoc = { k, giu: o.k === k && !o.giu }; ricorda(); disegna(); }; h.append(b); testa.append(h); }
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
async function apriDoc(path, id) { const p = S.progetto; pagine.chiudi(); await q.apri(path, id, p); }

// ------------------------------------------------------------ appunti di un passaggio
/** Gli appunti di un passaggio (nei dati: idee). `esegui` applica le modifiche, `mondo()` dà i dati aggiornati, `nomi` i titoli dei documenti. */
export function finestraIdee({ path, id, esegui, mondo, mio, dopo, nomi = new Map(archivio.documenti().map(d => [d.path, d.nome])) }) {
  const passa = async ops => { if (await esegui(ops) !== false) mostra(); };
  function mostra() {
    const m = mondo(), e = m.get(path)?.evidenze?.[id]; if (!e) return $("rideed").close();
    const tutte = elenco(mio());
    $("rideec").textContent = e.citazione || T`Area della pagina`;
    $("rideel").replaceChildren(...e.idee.map(i => {
      const x = tutte.find(t => t.id === i) ?? { id: i, testo: "", passaggi: [] }, r = crea("div", "ridea"), t = crea("textarea"), altri = x.passaggi.filter(p => p.id !== id || p.path !== path), b = crea("button", "bordo", T`Separa`);
      t.rows = 2; t.value = x.testo; t.placeholder = T`Il tuo appunto su questo passaggio`; t.setAttribute("aria-label", t.placeholder); t.onchange = () => passa(scriviIdea(m, i, t.value.trim()));
      b.disabled = !altri.length && e.idee.length === 1; b.title = T`Questo passaggio non usa più questo appunto`; b.onclick = () => passa(separa(m, { path, id }, i));
      r.append(t, crea("small", "", altri.length ? T`Anche: ${altri.slice(0, 12).map(p => `${p.path === path ? "" : (nomi.get(p.path) ?? "") + ", "}p. ${p.e.posizioni[0]?.pagina}`).join(" · ")}` : T`Solo in questo passaggio`), b); return r;
    }));
    $("rideen").onclick = () => passa(aggiungiIdea(m, { path, id }));
    const cerca = () => {
      const k = norm($("rideeq").value).out, l = tutte.filter(i => !e.idee.includes(i.id) && (!k || norm(nomeIdea(i)).out.includes(k))).reverse();
      $("rideea").replaceChildren(...l.slice(0, 40).map(i => { const b = crea("button"), p = i.passaggi[0]; b.append(crea("span", "", nomeIdea(i).slice(0, 200) || T`Area della pagina`), crea("small", "", [!i.testo && T`senza appunto`, conta(i.passaggi.length, T`1 passaggio`, T`${i.passaggi.length} passaggi`), nomi.get(p.path), `p. ${p.e.posizioni[0]?.pagina}`].filter(Boolean).join(" · "))); b.onclick = () => passa(collega(m, { path, id }, i.id)); return b; }),
        ...l.length ? [] : [crea("p", "hint", T`Non ci sono altri appunti da usare.`)]);
    };
    $("rideeq").oninput = cerca; cerca();
  }
  $("rideeq").value = ""; mostra();
  $("rideed").onclose = () => dopo?.(); $("rideed").showModal();
}

// ------------------------------------------------------------ finestre del progetto
let modoF = "imposta";
function finestra(modo) {
  modoF = modo; const p = archivio.attivo();
  $("pgsett").textContent = modo === "duplica" ? T`Duplica il progetto` : T`Impostazioni del progetto`;
  $("pgsi").textContent = modo === "duplica" ? T`Duplica` : T`Salva`;
  $("pgnome").value = modo === "duplica" ? T`${p.nome} (copia)` : p.nome; $("pgdesc").value = p.descrizione ?? ""; $("pgchi").value = p.ricercatore ?? "";
  $("pgconl").hidden = modo === "imposta"; $("pgcon").checked = true; $("pgcont").textContent = T`Copia anche evidenze, idee e stati`;
  $("pgind").checked = !!p.indipendente; $("pgind").closest("label").hidden = modo === "duplica"; firme(); $("pgset").showModal();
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
    else { await archivio.duplica(p.id, nome, con); await archivio.salvaProgetto(archivio.attivo().id, { descrizione, ricercatore }); await q.pagina("progetti", S.progetto); }
    pile.progetto = { u: [], r: [] }; bottoni(); $("pgset").close();
  } catch (x) { q.toast(x, { err: true }); } finally { $("pgsi").disabled = false; }
}
function racconta(r) {
  const m = [conta(r.aggiunti, T`1 documento aggiunto`, T`${r.aggiunti} documenti aggiunti`), r.doppi && conta(r.doppi, T`1 c'era già`, T`${r.doppi} c'erano già`)].filter(Boolean).join(", ");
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
  pile.progetto = { u: [], r: [] }; vista = "doc"; await q.pagina("progetti", r.progetto.id);
  q.toast(conta(r.evidenze, T`Progetto «${r.progetto.nome}» aperto: 1 evidenza nuova o aggiornata`, T`Progetto «${r.progetto.nome}» aperto: ${r.evidenze} evidenze nuove o aggiornate`) + (r.assenti ? "\n" + conta(r.assenti, T`1 documento manca: cercalo dalla lista`, T`${r.assenti} documenti mancano: cercali dalla lista`) : ""), { err: !!r.assenti });
  if (r.progetto.indipendente && !archivio.codice(archivio.attivo())) { finestra("imposta"); $("pgchi").focus(); q.toast("La codifica è indipendente: scrivi il tuo codice di ricercatore, diverso da quello degli altri", { resta: true }); }
});

/** File trascinati mentre il progetto è aperto: entrano nel progetto. */
export function ricevi(paths) {
  if (!aperta() || !archivio.attivo()) return false;
  const cod = paths.filter(p => /\.postilla-codifica$/i.test(p) || vista === "conf" && !inTabella() && /\.(csv|json|tsv|txt)$/i.test(p)); if (cod.length) { codifiche(cod); paths = paths.filter(p => !cod.includes(p)); if (!paths.length) return true; }
  prova(async () => { for (const p of paths.filter(p => /\.postilla-ricerca$/i.test(p))) await importa(p); await aggiungi(paths.filter(p => !/\.postilla(-ricerca)?$/i.test(p))); })();
  return true;
}
/** Codifiche di altri, trascinate o aperte come un documento: si aggiungono al progetto attivo. */
export async function codifiche(paths) {
  if (!archivio.attivo()) return q.toast("Apri prima il progetto a cui appartiene questa codifica", { err: true });
  confronto.vai("fonti"); await q.pagina("progetti", S.progetto); vista = "conf"; disegna();
  await confronto.importa(paths);
}
export function tasto(e) {
  if (document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase(), scrive = e.target.closest?.("input:not([type=checkbox]), textarea, select"), ctrl = comando(e);
  if (k === "escape") { if (!tabella.chiudiTendine() && !scrive) pagine.chiudi(); else if (scrive) e.target.blur(); return e.preventDefault(); }
  if (ctrl && k === "f") { e.preventDefault(); return $(inTabella() ? "dq" : vista === "conf" ? "coq" : "pgq")?.focus(); }
  if (ctrl && !scrive && (k === "z" || k === "y")) { e.preventDefault(); return annulla(k === "z" && !e.shiftKey); }
  if (ctrl && !(APPLE && k === "h" && !e.shiftKey) && "ohkwstpr,".includes(k) || /^f[357]$/.test(k)) e.preventDefault();
}

export function avvia(contesto) {
  q = contesto; NOMI = contesto.stati;
  tabella.avvia({ toast: q.toast, esegui, elimina, apri: apriDoc, unisci: l => unisciIdee([...new Set(l.flatMap(r => r.e.idee))]),
    idee: (path, id) => finestraIdee({ path, id, esegui: ops => esegui(T`appunti del passaggio`, ops), mondo: () => archivio.mondo, mio: archivio.mondoMio, dopo: () => $("dgriglia").focus() }) });
  confronto.avvia({ ...q, registra, annulla: () => annulla(true), impostazioni: () => { finestra("imposta"); $("pgchi").focus(); }, indica: prova(async (path, e) => { const p = S.progetto; pagine.chiudi(); await q.indica(path, e, p); }) });
  $("pgcod").onclick = () => { if (!archivio.codice(archivio.attivo())) return finestra("imposta"); vista = "conf"; confronto.vai("fonti"); disegna(); };
  $("pgind").onchange = $("pgchi").oninput = firme;
  $("rideeno").onclick = () => $("rideed").close();
  $("pgchiudi").onclick = pagine.chiudi; $("tabella").querySelector(".torna").onclick = pagine.chiudi; $("pgundo").onclick = $("tbundo").onclick = () => annulla(true); $("pgredo").onclick = $("tbredo").onclick = () => annulla(false);
  $("pgapri").onclick = () => q.pagina("tabella", S.progetto); $("tbnome").onclick = () => q.pagina("progetti", S.progetto);
  $("pgimpo").onclick = () => finestra("imposta"); $("pgform").onsubmit = salvaFinestra; $("pgno").onclick = () => $("pgset").close();
  $("pgschema").onclick = () => q.schema(archivio.attivo());
  const menu = (id, f) => { $(id).onclick = () => { $("pgmenu").hidePopover(); f(); }; };
  $("pgmenu").ontoggle = () => { const b = $("pgaltro").getBoundingClientRect(), m = $("pgmenu"); if (m.matches(":popover-open")) { m.style.left = Math.max(8, Math.min(b.left, innerWidth - m.offsetWidth - 12)) + "px"; m.style.top = b.bottom + 6 + "px"; } };
  menu("pgduplica", () => finestra("duplica"));
  menu("pgelimina", prova(async () => { const p = archivio.attivo(), indietro = await archivio.elimina(p.id); pile.progetto = { u: [], r: [] }; q.chiudiProgetto(p.id); q.toast(T`Progetto «${p.nome}» eliminato. Documenti ed evidenze restano dove sono`, { button: "Annulla", run: prova(async () => { await indietro(); await q.pagina("progetti", p.id); }), err: true }); }));
  menu("pgporta", () => {
    const l = archivio.documenti().flatMap(d => ordinate(soltanto(archivio.mondo.get(d.path), e => archivio.libera(e, d.path))).map(e => ({ path: d.path, nome: d.nome, id: e.id, e, dati: archivio.mondo.get(d.path) })));
    if (l.length) q.porta({ note: l, progetto: S.progetto }); else q.toast("Su questi documenti non hai preso note");
  });
  $("himporta").onclick = prova(async () => { const l = await invoke("pick_files", { ricerca: true }); const f = l.find(x => /\.postilla-ricerca$/i.test(x)); if (f) await importa(f); else if (l.length) q.toast("Non è la copia di un progetto di ricerca (.postilla-ricerca)", { err: true }); });
  menu("pgcopia", () => { $("pgpacdoc").checked = false; document.querySelector("[name=pgpacche][value=tutto]").checked = true; $("pgpac").showModal(); });
  $("pgpacno").onclick = () => $("pgpac").close();
  $("pgpacsi").onclick = prova(async () => {
    const p = archivio.attivo(), documenti = $("pgpacdoc").checked, perAltri = document.querySelector("[name=pgpacche]:checked").value === "altri"; $("pgpac").close();
    const out = await invoke("ask_save_text", { path: archivio.documenti()[0]?.path ?? null, nome: p.nome.replace(/[<>:"/\\|?*]/g, "-") + ".postilla-ricerca", titolo: T`Salva una copia del progetto` });
    if (!out) return;
    const senza = await invoke("export_research_project", { id: p.id, out, documenti, perAltri });
    esportazione.salvato(out, (perAltri ? T`progetto per un altro ricercatore, senza evidenze` : T`copia del progetto`) + (senza ? "\n" + conta(senza, T`Manca 1 documento, che non è più dov'era`, T`Mancano ${senza} documenti, che non sono più dov'erano`) : ""), !!senza);
  });
  $("pgq").oninput = $("pgfstato").onchange = () => disegna();
  $("pgfstato").replaceChildren(new Option(T`Tutti gli stati`, ""), ...STATI.filter(k => k !== "congelato").map(k => new Option(NOMI[k], k)));
  $("pgagg").onclick = prova(async () => aggiungi((await invoke("pick_files")).filter(f => !/\.postilla(-ricerca|-codifica)?$/i.test(f))));
  $("pgcart").hidden = WEB; $("pgcart").onclick = prova(async () => { const c = await invoke("pick_folder"); if (!c) return; const l = await invoke("folder_docs", { cartella: c }); if (!l.length) return q.toast(MAC ? "In questa cartella non ci sono PDF" : "In questa cartella non ci sono PDF o Word", { err: true }); await aggiungi(l); });
  $("pgaperti").onclick = prova(() => S.schede.length ? aggiungi(S.schede.map(s => s.path)) : q.toast("Non ci sono documenti aperti"));
  $("pgesporta").onclick = $("tbesporta").onclick = prova(esporta);
  archivio.quandoCambia(() => disegna());
}
