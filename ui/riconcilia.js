// La vista «Confronto» di un progetto: codifiche congelate e importate, corrispondenze da confermare, decisioni e misure di accordo.
// I calcoli sono in accordo.js, i dati in codifiche.js. Le codifiche originali non si toccano mai: decisioni e dataset finale stanno a parte.
import { T, tr, LOC } from "./testi.js";
import { norm } from "./testo.js";
import * as archivio from "./archivio.js";
import * as esportazione from "./esportazione.js";
import { fonte } from "./esporta.js";
import { chiaveSchema, csv, FINITI, nuovoId, statoDi } from "./evidenze.js";
import { ritrova } from "./righe.js";
import { xlsx } from "./xlsx.js";
import { abbina, apriBusta, daRighe, decodifica, FORMATO, imbusta, istantanea, leggiCsv, leggiJson, schedaDi, sha256, sostanza } from "./codifiche.js";
import { coppia, decise, differenze, doppioni, gruppi, misure, nodi, POCHE } from "./accordo.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const conta = (n, uno, tanti) => n === 1 ? uno : tanti;
const bottone = (testo, f, cls = "bordo") => { const b = crea("button", cls, testo); b.onclick = f; return b; };
const quando = new Intl.DateTimeFormat(LOC, { dateStyle: "medium", timeStyle: "short" }), data = v => { const d = new Date(v); return isNaN(d) ? "" : quando.format(d); };
const SOGLIA = .5, BLOCCO = 60;

const passaggiN = n => conta(n, T`1 passaggio`, T`${n} passaggi`), documentiN = n => conta(n, T`1 documento`, T`${n} documenti`);
let q, vista = "fonti", quante = BLOCCO, fuoco = null;
let c = nuovo(null, ""); // ciò che è caricato: vedi carica()
function nuovo(id, chiave) { return { id, chiave, fonti: [], stati: new Map(), conti: new Map(), errori: [], pronto: false }; }
const prova = f => async (...a) => { try { return await f(...a); } catch (e) { q.toast(e, { err: true }); } };

// ------------------------------------------------------------ le codifiche del progetto
const elenco = p => Object.values(p.codifiche ?? {}).sort((a, b) => (a.tipo === "ai") - (b.tipo === "ai") || a.nome.localeCompare(b.nome) || a.versione - b.versione);
/** Senza una scelta si confronta l'ultima versione di ognuno. */
function scelte(p) {
  const l = elenco(p), s = p.confronto?.fonti?.filter(id => p.codifiche?.[id]);
  return s ?? [...new Map(l.map(x => [x.serie, x.id])).values()];
}
const mieVersioni = p => elenco(p).filter(x => !x.importata && x.nome === archivio.codice(p));
/** Chi codifica in modo indipendente non vede gli altri finché non ha congelato la sua codifica. */
export const chiuso = p => !!p?.indipendente && !archivio.congelata(p) && !p.osservatori?.includes(archivio.codice(p));

function carica(p) {
  const ids = scelte(p), chiave = p.id + ids.join() + Object.keys(p.documenti ?? {}).length + JSON.stringify([p.schema.id, p.schema.versione]);
  if (c.chiave === chiave) return c.attesa;
  const mio = c = nuovo(p.id, chiave);
  return mio.attesa = riempi(mio, p, ids).catch(e => { if (c === mio) c = nuovo(null, ""); throw e; });
}
async function riempi(mio, p, ids) {
  const documenti = archivio.documenti();
  for (const id of ids) {
    const s = p.codifiche[id];
    try {
      const testo = (await invoke("read_research_sets", { id: p.id, prefisso: id }))[0]?.[1];
      if (testo == null) throw Error("Il file di questa codifica non c'è più");
      if (await sha256(testo) !== s.sha256) throw Error("Il contenuto non è più quello congelato: l'impronta non corrisponde. La codifica non si usa");
      const ds = JSON.parse(testo), a = abbina(ds, documenti);
      mio.fonti.push({ id, serie: s.serie, nome: s.nome, tipo: s.tipo, versione: s.versione, scheda: s, schema: ds.schema, documenti: a.documenti, estranei: a.estranei });
    } catch (e) { mio.errori.push(`${s.nome}, ${T`versione ${s.versione}`}: ${tr(e)}`); }
  }
  for (const [nome, testo] of await invoke("read_research_sets", { id: p.id, prefisso: "confronto-" })) mio.stati.set(nome.slice(10), JSON.parse(testo));
  mio.pronto = true;
}
const statoDoc = k => c.stati.get(k) ?? {};
const soglia = () => archivio.attivo()?.confronto?.soglia ?? SOGLIA;
/** Corrispondenze di un documento, calcolate una volta e rifatte solo quando una decisione lo tocca. */
function conto(k) {
  if (!c.conti.has(k)) {
    const s = statoDoc(k), l = nodi(c.fonti, k, { schema: archivio.attivo().schema, trovate: s.trovate }), g = gruppi(l, s.legami, soglia());
    c.conti.set(k, { k, nodi: l, gruppi: g, decise: decise(g, s.decisioni), doppi: doppioni(l) });
  }
  return c.conti.get(k);
}
/** Cambia le decisioni su un documento: si salva subito e si può annullare. `f` riceve una copia da modificare. */
async function cambia(cosa, voci) {
  const id = c.id, prima = new Map(), dopo = new Map();
  for (const [k, f] of voci) { const v = structuredClone(statoDoc(k)); v.formato = 1; prima.set(k, statoDoc(k)); f(v); dopo.set(k, v); }
  const scrivi = async m => { for (const [k, v] of m) { await invoke("save_research_set", { id, nome: "confronto-" + k, testo: JSON.stringify(v) }); if (c.id === id) { c.stati.set(k, v); c.conti.delete(k); } } if (c.id === id) disegna(); };
  await scrivi(dopo);
  if (cosa) q.registra({ cosa, fai: indietro => scrivi(indietro ? prima : dopo) });
}

// ------------------------------------------------------------ disegno
export function disegna() {
  const p = archivio.attivo();
  if (!p || $("pgconf").hidden) return;
  if (chiuso(p) && vista !== "fonti") vista = "fonti";
  for (const b of $("covoci").children) { b.setAttribute("aria-pressed", b.dataset.v === vista); b.disabled = b.dataset.v !== "fonti" && chiuso(p); }
  if (vista === "fonti") return disegnaFonti(p);
  const chiave = c.chiave;
  carica(p).then(() => { if (chiave !== c.chiave) quante = BLOCCO; if (c.pronto && c.id === archivio.attivo()?.id && !$("pgconf").hidden) mostra(p); }).catch(e => q.toast(e, { err: true }));
  if (!c.pronto) $("cocorpo").replaceChildren(crea("p", "hint", T`Leggo le codifiche…`));
}
function mostra(p) {
  if (vista === "fonti") return;
  const avvisi = c.errori.map(e => crea("p", "warn", e));
  if (c.fonti.length < 2) { $("cocorpo").replaceChildren(...avvisi, vuoto(T`Servono almeno due codifiche`, T`Congela la tua e importa quella di un altro ricercatore o di un'AI, poi scegli quali confrontare.`)); return; }
  segnaVisto(p);
  if (vista === "corr") disegnaCorrispondenze(p, avvisi); else disegnaMisure(p, avvisi);
}
function vuoto(titolo, testo) { const v = crea("div", "pgvuoto"), b = bottone(T`Vai alle codifiche`, () => { vista = "fonti"; disegna(); }); v.append(crea("h2", "", titolo), crea("p", "", testo), b); return v; }
/** Chi ha visto il confronto non codifica più in modo indipendente: le versioni che congelerà dopo lo diranno. */
function segnaVisto(p) {
  const chi = archivio.codice(p);
  if (p.indipendente && archivio.congelata(p) && !p.visti?.[chi]) archivio.salvaProgetto(p.id, { visti: { ...p.visti, [chi]: new Date().toISOString() } }, { data: false }).catch(() => {});
}

// ------------------------------------------------------------ vista «Codifiche»
const TIPI = { umano: T`Ricercatore`, ai: T`AI` };
function disegnaFonti(p) {
  const chi = archivio.codice(p), ferma = archivio.congelata(p), a = archivio.avanzamento(), n = archivio.passaggi().length, mie = mieVersioni(p), out = [];
  const mia = crea("section", "coblocco"), azioni = crea("div", "fila2");
  mia.append(crea("h3", "", T`La tua codifica`));
  mia.append(crea("p", "", !chi ? T`Per congelare la tua codifica serve un codice di ricercatore, per esempio R1.`
    : ferma ? T`${chi}: congelata, versione ${ferma.versione}, ${data(ferma.quando)}. Non si può più cambiare; se la riapri, le modifiche formeranno la versione ${mie.length + 1}.`
    : [T`${chi}: ${a.finiti} di ${a.tutti} documenti completati, ${passaggiN(n)}.`, mie.length ? conta(mie.length, T`Hai già congelato 1 versione, che resta com'è.`, T`Hai già congelato ${mie.length} versioni, che restano come sono.`) : "", p.indipendente ? T`La codifica è indipendente: qui vedi solo il tuo lavoro.` : T`La codifica non è indipendente: chi lavora sullo stesso progetto vede le evidenze di tutti.`].filter(Boolean).join(" ")));
  if (!chi) azioni.append(bottone(T`Scrivi il tuo codice`, q.impostazioni, "primary"));
  else if (ferma) azioni.append(bottone(T`Salva il file per gli altri…`, () => esportaCodifica(p, ferma.id), "primary"), bottone(T`Riapri la codifica`, () => riapri(p)));
  else azioni.append(bottone(T`Congela la mia codifica…`, () => chiediCongela(p), "primary"));
  if (p.indipendente) azioni.append(bottone(T`Cronologia…`, () => apriStoria(p)));
  mia.append(azioni); out.push(mia);

  const altre = crea("section", "coblocco"), testa = crea("header"), l = elenco(p), scelti = new Set(scelte(p)), nascosto = chiuso(p);
  testa.append(crea("h3", "", T`Codifiche conservate`), bottone(T`Importa codifiche…`, () => scegliFile()));
  altre.append(testa);
  if (nascosto) {
    altre.append(crea("p", "avviso", T`Il confronto si apre dopo che hai congelato la tua codifica: così nessuno vede in anticipo il lavoro degli altri. Le codifiche importate intanto restano qui, senza mostrare nulla.`));
    if (!n && !mie.length) altre.append(bottone(T`Non codifico in questo progetto: apri il confronto`, prova(() => archivio.salvaProgetto(p.id, { osservatori: [...p.osservatori ?? [], chi], registro: [...p.registro ?? [], { quando: new Date().toISOString(), chi, cosa: "osservatore" }] }))));
  }
  if (!l.length) altre.append(crea("p", "hint", T`Qui compaiono la tua codifica, quando la congeli, e quelle che importi: file .postilla-codifica di altri ricercatori, CSV o JSON preparati da ChatGPT, Codex, Claude o altri programmi.`));
  else {
    const t = crea("table", "cotab"), corpo = crea("tbody"), h = crea("tr"), head = crea("thead");
    h.append(...["", T`Chi`, T`Tipo`, T`Versione`, T`Documenti`, T`Passaggi`, T`Da sapere`, ""].map(x => crea("th", "", x))); head.append(h);
    corpo.append(...l.map(s => {
      const r = crea("tr"), td = (x, cls) => { const d = crea("td", cls); d.append(...[x].flat()); return d; }, ck = crea("input"), segreta = nascosto && s.importata;
      ck.type = "checkbox"; ck.checked = scelti.has(s.id); ck.disabled = nascosto; ck.setAttribute("aria-label", T`Confronta ${s.nome}, versione ${s.versione}`);
      ck.onchange = prova(async () => { const fonti = [...scelti].filter(id => id !== s.id && !(ck.checked && p.codifiche[id].serie === s.serie)); if (ck.checked) fonti.push(s.id); await archivio.salvaProgetto(p.id, { confronto: { ...p.confronto, fonti } }, { data: false }); });
      const note = segreta ? [] : [s.tipo === "umano" && (s.dopo_confronto ? T`congelata dopo aver visto il confronto` : s.indipendente ? T`indipendente` : T`non indipendente`), s.schema && s.tipo === "umano" && s.schema !== chiaveSchema(p.schema) && T`schema diverso da quello di adesso`,
        s.origine && !s.tutti && T`solo i documenti citati nel file`, s.scartate && conta(s.scartate, T`1 riga non usata`, T`${s.scartate} righe non usate`), s.citazioni && T`citazioni ritrovate: ${s.citazioni.si} di ${s.citazioni.si + s.citazioni.no}`].filter(Boolean);
      const f = crea("div", "fila2");
      f.append(bottone(T`Salva il file…`, () => esportaCodifica(p, s.id)));
      if (s.importata && !segreta && s.origine) f.append(bottone(T`Controlla le citazioni`, e => verifica(p, s, e.target)));
      if (s.importata) f.append(bottone(T`Togli`, () => togli(p, s)));
      if (segreta) f.firstChild.remove();
      const nome = crea("b", "", s.nome); nome.title = "SHA-256 " + s.sha256;
      r.append(td(ck), td(nome), td(s.tipo === "ai" ? s.strumento || TIPI.ai : TIPI.umano), td(`${s.versione}, ${data(s.congelata)}`), td(segreta ? "—" : T`${s.analizzati} di ${s.documenti}`, "num"), td(segreta ? "—" : s.evidenze, "num"), td(note.join("; ")), td(f)); return r;
    }));
    t.append(head, corpo); const giro = crea("div", "scorri"); giro.append(t); altre.append(giro);
    altre.append(crea("p", "hint", T`Le codifiche conservate non si possono modificare: a ogni lettura Postilla ne controlla l'impronta. Di ognuno si confronta una versione alla volta.`));
  }
  out.push(altre); $("cocorpo").replaceChildren(...out);
}
async function esportaCodifica(p, id) {
  await prova(async () => {
    const s = p.codifiche[id], testo = (await invoke("read_research_sets", { id: p.id, prefisso: id }))[0]?.[1];
    if (testo == null || await sha256(testo) !== s.sha256) throw "Il contenuto non è più quello congelato: l'impronta non corrisponde. La codifica non si usa";
    await esportazione.consegna(`${p.nome} - ${s.nome} v${s.versione}.postilla-codifica`, new TextEncoder().encode(imbusta(testo, s.sha256)), T`Salva la codifica`, T`codifica di ${s.nome}, versione ${s.versione}`);
  })();
}

// ------------------------------------------------------------ congelare e riaprire
async function chiediCongela(p) {
  await prova(async () => {
    await archivio.leggi();
    if (archivio.illeggibili.size) throw [...archivio.illeggibili.values()][0];
    const a = archivio.avanzamento(), n = archivio.passaggi().length, v = mieVersioni(p).length + 1;
    if (!n && !a.finiti) throw "Non c'è ancora nulla da congelare: raccogli delle evidenze o completa un documento";
    $("ccongt").textContent = T`Congela la versione ${v}`;
    $("ccongp").textContent = T`${archivio.codice(p)}: ${passaggiN(n)} in ${documentiN(a.tutti)}. Dopo, questa versione non si può più modificare; potrai riaprire la codifica, e le modifiche formeranno una versione nuova.`;
    $("ccongw").hidden = a.finiti === a.tutti; $("ccongw").textContent = conta(a.tutti - a.finiti, T`1 documento non è completato: le misure di accordo non lo useranno.`, T`${a.tutti - a.finiti} documenti non sono completati: le misure di accordo non li useranno.`);
    $("ccong").showModal();
  })();
}
async function congela() {
  const p = archivio.attivo(), chi = archivio.codice(p), prime = mieVersioni(p), u = prime.at(-1);
  let ds = istantanea({ progetto: { ...p, schema: p.schema }, chi, voci: archivio.visibile(), versione: (u?.versione ?? 0) + 1, serie: u?.serie, dopoConfronto: !!p.visti?.[chi] });
  const contenuto = await sha256(sostanza(ds));
  if (u?.contenuto === contenuto) {
    await archivio.salvaProgetto(p.id, { congelate: { ...p.congelate, [chi]: { id: u.id, versione: u.versione, quando: u.congelata } } });
    return q.toast(T`Dalla versione ${u.versione} non è cambiato nulla: resta quella`);
  }
  const testo = JSON.stringify(ds), impronta = await sha256(testo), s = schedaDi(ds, impronta, { contenuto });
  await invoke("save_research_set", { id: p.id, nome: ds.id, testo });
  await archivio.salvaProgetto(p.id, { codifiche: { ...p.codifiche, [ds.id]: s }, congelate: { ...p.congelate, [chi]: { id: ds.id, versione: ds.versione, quando: ds.congelata } }, ...sostituisci(p, s) });
  q.toast(T`Codifica di ${chi} congelata, versione ${ds.versione}`, { button: "Salva il file per gli altri…", run: () => esportaCodifica(archivio.attivo(), ds.id) });
}
/** La versione nuova prende il posto di quella vecchia tra le codifiche a confronto. */
const sostituisci = (p, s) => p.confronto?.fonti ? { confronto: { ...p.confronto, fonti: [...p.confronto.fonti.filter(id => p.codifiche?.[id]?.serie !== s.serie), s.id] } } : {};
const riapri = p => prova(async () => {
  const chi = archivio.codice(p), prima = p.congelate[chi];
  await archivio.salvaProgetto(p.id, { congelate: { ...p.congelate, [chi]: undefined } });
  q.toast(T`Codifica riaperta. La versione ${prima.versione} resta com'è`, { button: "Annulla", run: prova(() => { const o = archivio.progetti.get(p.id); return archivio.salvaProgetto(p.id, { congelate: { ...o.congelate, [chi]: prima } }); }) });
})();
const togli = (p, s) => prova(async () => {
  const testo = (await invoke("read_research_sets", { id: p.id, prefisso: s.id }))[0]?.[1], { [s.id]: _, ...resto } = p.codifiche;
  await archivio.salvaProgetto(p.id, { codifiche: resto });
  if (testo != null) await invoke("delete_research_set", { id: p.id, nome: s.id });
  q.toast(T`Codifica di ${s.nome} tolta dal progetto`, { button: "Annulla", run: prova(async () => { if (testo != null) await invoke("save_research_set", { id: p.id, nome: s.id, testo }); await archivio.salvaProgetto(p.id, { codifiche: { ...archivio.progetti.get(p.id).codifiche, [s.id]: s } }); }) });
})();

// ------------------------------------------------------------ importare
let coda = [], arrivo = null;
const scegliFile = prova(async () => importa(await invoke("pick_research_sets")));
export async function importa(paths) {
  if (!archivio.attivo()) return q.toast("Apri prima il progetto a cui appartiene questa codifica", { err: true });
  coda.push(...paths); if (!$("cimp").open) await prossimo();
}
async function prossimo() {
  const path = coda.shift(); if (!path) return;
  const p = archivio.attivo(), file = path.split(/[\\/]/).pop();
  try {
    const byte = new Uint8Array(await invoke("read_doc", { path })), testo = decodifica(byte).replace(/^\uFEFF/, "");
    let json = null; if (/^\s*[[{]/.test(testo)) try { json = JSON.parse(testo); } catch (e) { throw T`${file} non è un JSON valido: ${e.message}`; }
    if (json?.formato === FORMATO) {
      const b = await apriBusta(json), { estranei, documenti } = abbina(b.ds, archivio.documenti());
      if (p.codifiche?.[b.ds.id]) throw T`La codifica di ${b.ds.ricercatore}, versione ${b.ds.versione}, c'è già`;
      if (!Object.keys(documenti).length) throw T`${file}: nessuno dei suoi documenti è in questo progetto`;
      arrivo = { file, busta: b, estranei };
    } else {
      const righe = json ? leggiJson(json) : leggiCsv(testo);
      if (!righe.length) throw T`${file}: non ci sono righe da leggere`;
      arrivo = { file, righe, grezzo: testo, impronta: await sha256(byte) };
      if (!Object.keys(provaRighe("", "ai", false).ds.documenti).length) throw T`${file}: nessuna riga si può usare. Servono un documento del progetto (file_name, file_hash, doi o paper_id), una categoria (category) e una citazione (quote).`;
    }
  } catch (e) { q.toast(e, { err: true }); return prossimo(); }
  const ds = arrivo.busta?.ds; $("cimpt").textContent = arrivo.file; $("cimperr").textContent = "";
  $("cimptipol").hidden = $("cimptuttil").hidden = !!ds; $("cimptipo").value = ds?.tipo ?? "ai"; $("cimptutti").checked = false; $("cimpstr").value = ""; $("cimpnome").value = ds?.ricercatore ?? "";
  aggiornaImporta(); $("cimp").showModal();
}
const documentiConDati = () => archivio.documenti().map(d => ({ ...d, documento: archivio.datiDi(d.path)?.documento ?? {} }));
function provaRighe(nome, tipo, tutti, altro = {}) {
  arrivo.letto = daRighe(arrivo.righe, { progetto: archivio.attivo(), documenti: documentiConDati(), nome, tipo, strumento: tipo === "ai" ? $("cimpstr").value.trim() : "", tutti, origine: { file: arrivo.file, sha256: arrivo.impronta }, ...altro });
  return arrivo.letto;
}
const PERCHE = { documento: T`documento non riconosciuto`, categoria: T`senza categoria`, citazione: T`senza citazione né pagina` };
function aggiornaImporta() {
  const ai = $("cimptipo").value === "ai", b = arrivo.busta, l = [];
  $("cimpstrl").hidden = !!b || !ai;
  if (b) {
    const s = schedaDi(b.ds, b.impronta), nascosto = chiuso(archivio.attivo());
    l.push(crea("p", "", nascosto ? T`Codifica di ${s.nome}, versione ${s.versione}, congelata ${data(s.congelata)}. L'impronta è giusta. Il contenuto si vedrà dopo che hai congelato la tua.` : T`Codifica di ${s.nome}, versione ${s.versione}, congelata ${data(s.congelata)}: ${passaggiN(s.evidenze)}, documenti completati ${s.analizzati} su ${s.documenti}. L'impronta è giusta.`));
    if (!s.indipendente) l.push(crea("p", "hint", T`Non è stata fatta in modo indipendente.`));
    if (arrivo.estranei.length) l.push(crea("p", "warn", T`Non sono in questo progetto: ${arrivo.estranei.slice(0, 8).join(", ")}`));
  } else {
    const { ds, scartate } = provaRighe($("cimpnome").value.trim(), $("cimptipo").value, $("cimptutti").checked), d = Object.values(ds.documenti), n = d.reduce((a, x) => a + Object.keys(x.evidenze).length, 0), nuove = ds.schema.categorie.filter(c => c.estranea).map(c => c.nome);
    l.push(crea("p", "", T`Righe lette: ${arrivo.righe.length}. Trovati ${passaggiN(n)} in ${documentiN(d.filter(x => Object.keys(x.evidenze).length).length)}.`));
    if (nuove.length) l.push(crea("p", "warn", T`Categorie che lo schema non ha: ${nuove.slice(0, 12).join(", ")}`));
    if (scartate.length) { const x = crea("details"), u = crea("ul"); x.append(crea("summary", "", conta(scartate.length, T`1 riga non si può usare`, T`${scartate.length} righe non si possono usare`)), u); u.append(...scartate.slice(0, 100).map(s => crea("li", "", T`Riga ${s.riga}: ${PERCHE[s.perche]}` + (s.file ? ` (${s.file})` : "")))); l.push(x); }
    l.push(crea("p", "hint", T`Pagina e righe sono quelle scritte nel file: Postilla non le ha ancora verificate. Dopo l'importazione usa «Controlla le citazioni».`));
  }
  $("cimpinfo").replaceChildren(...l);
}
const confermaImporta = prova(async e => {
  e.preventDefault();
  const p = archivio.attivo(), b = arrivo.busta, tipo = b?.ds.tipo ?? $("cimptipo").value, nome = $("cimpnome").value.trim() || (!b && tipo === "ai" ? $("cimpstr").value.trim() : ""), gia = elenco(p);
  const no = t => { $("cimperr").textContent = t; $("cimpnome").focus(); };
  if (!nome) return no(T`Scrivi chi ha fatto questa codifica`);
  let s, testo;
  if (b) {
    if (gia.some(x => x.nome === nome && x.serie !== b.ds.serie) || nome === archivio.codice(p) && !gia.some(x => x.serie === b.ds.serie)) return no(T`C'è già una codifica di «${nome}»: scegli un altro nome per questa`);
    testo = b.testo; s = schedaDi(b.ds, b.impronta, { nome });
  } else {
    const prima = gia.filter(x => x.nome === nome);
    if (nome === archivio.codice(p) || prima.some(x => !x.origine || x.tipo !== tipo)) return no(T`C'è già una codifica di «${nome}»: scegli un altro nome per questa`);
    const { ds, scartate } = provaRighe(nome, tipo, $("cimptutti").checked, { serie: prima.at(-1)?.serie, versione: (prima.at(-1)?.versione ?? 0) + 1 });
    ds.grezzo = arrivo.grezzo; testo = JSON.stringify(ds); // il file com'era, insieme a ciò che se ne è letto
    s = schedaDi(ds, await sha256(testo), { origine: ds.origine, tutti: ds.dichiarati_tutti, scartate: scartate.length });
  }
  s.importata = new Date().toISOString();
  await invoke("save_research_set", { id: p.id, nome: s.id, testo });
  await archivio.salvaProgetto(p.id, { codifiche: { ...p.codifiche, [s.id]: s }, ...sostituisci(p, s) });
  $("cimp").close(); q.toast(T`Codifica di ${s.nome} importata, versione ${s.versione}`);
  vista = "fonti"; disegna(); await prossimo();
});

// ------------------------------------------------------------ le citazioni sono davvero nel documento?
let verificando = false;
async function verifica(p, s, b) {
  if (verificando) { verificando = false; return; }
  verificando = true; const scritto = b.textContent;
  let si = 0, no = 0;
  try {
    const ds = JSON.parse((await invoke("read_research_sets", { id: p.id, prefisso: s.id }))[0][1]), { documenti } = abbina(ds, archivio.documenti()), stati = new Map((await invoke("read_research_sets", { id: p.id, prefisso: "confronto-" })).map(([n, t]) => [n.slice(10), JSON.parse(t)])), l = Object.entries(documenti).filter(([, d]) => Object.values(d.evidenze).some(e => e.citazione)), mancano = [];
    for (const [i, [k, d]] of l.entries()) {
      if (!verificando || archivio.attivo()?.id !== p.id) return;
      b.textContent = T`Ferma: ${i} di ${l.length}`;
      const doc = p.documenti[k]; let t;
      try { t = await q.numerato(doc.path); } catch { mancano.push(doc.nome); continue; }
      try {
        const v = stati.get(k) ?? {}, ora = new Date().toISOString(), testo = await t.righe.tutto(); v.formato = 1; v.trovate ??= {};
        for (const [id, e] of Object.entries(d.evidenze)) if (e.citazione) {
          const r = await ritrova(t.righe, e); r ? si++ : no++;
          v.trovate[`${s.serie}/${id}`] = r ? { quando: ora, versione: t.sha256, righe_sha256: testo.sha256, testo_da: r.da, testo_a: r.a, posizioni: r.posizioni.map(({ di: _, ...x }) => x) } : { quando: ora, no: true };
        }
        await invoke("save_research_set", { id: p.id, nome: "confronto-" + k, testo: JSON.stringify(v) });
      } finally { t.chiudi(); }
    }
    c = nuovo(null, "");
    const o = archivio.progetti.get(p.id); await archivio.salvaProgetto(p.id, { codifiche: { ...o.codifiche, [s.id]: { ...o.codifiche[s.id], citazioni: { si, no } } } }, { data: false });
    q.toast(conta(si, T`1 citazione ritrovata alla lettera nei documenti, ${no} no`, T`${si} citazioni ritrovate alla lettera nei documenti, ${no} no`) + (mancano.length ? "\n" + T`Documenti non aperti: ${mancano.slice(0, 5).join(", ")}` : ""), { err: !!no || !!mancano.length });
  } catch (e) { q.toast(e, { err: true }); } finally { verificando = false; b.textContent = scritto; }
}

// ------------------------------------------------------------ vista «Corrispondenze»
const nomeF = f => c.fonti[f].nome;
const umana = f => c.fonti[f].tipo === "umano";
const MOSTRA = {
  tutte: [T`Tutte`, () => true],
  conferma: [T`Da confermare`, g => !g.confermato],
  decidere: [T`Da decidere`, (g, d) => { const x = d.decise.get(g.id); return g.confermato && (!x || x.vecchia); }],
  condivise: [T`Trovate da più di uno`, g => new Set(g.nodi.map(n => n.f)).size > 1],
  uno: [T`Trovate da un solo ricercatore`, g => { const f = [...new Set(g.nodi.map(n => n.f))]; return f.length === 1 && umana(f[0]); }],
  ai: [T`Trovate solo da un'AI`, g => g.nodi.every(n => !umana(n.f))],
  categoria: [T`Categoria diversa`, g => new Set(g.nodi.map(n => n.c.id)).size > 1],
  posizione: [T`Righe diverse`, g => differenze(g).posizione],
  interpretazione: [T`Parafrasi o interpretazione diversa`, g => differenze(g).interpretazione],
  doppi: [T`Possibili doppioni`, (g, d) => g.nodi.some(n => d.doppi.has(n.key))],
  finali: [T`Nel dataset finale`, (g, d) => d.decise.get(g.id)?.esito === "inclusa"],
  escluse: [T`Escluse`, (g, d) => d.decise.get(g.id)?.esito === "esclusa"],
};
let filtroDoc = "", filtroMostra = "tutte", cercato = "";
const documentiConfronto = () => archivio.documenti().filter(d => c.fonti.some(f => f.documenti[d.k]));
function disegnaCorrispondenze(p, avvisi) {
  const docs = documentiConfronto(); if (filtroDoc && !docs.some(d => d.k === filtroDoc)) filtroDoc = "";
  const conti = docs.map(d => [d, conto(d.k)]), tutte = conti.flatMap(([d, x]) => x.gruppi.map(g => ({ d, x, g }))), k = norm(cercato).out;
  const da = tutte.filter(o => !o.g.confermato).length, aperte = tutte.filter(o => MOSTRA.decidere[1](o.g, o.x)).length, finali = tutte.filter(o => MOSTRA.finali[1](o.g, o.x)).length;
  const l = tutte.filter(o => (!filtroDoc || o.d.k === filtroDoc) && MOSTRA[filtroMostra][1](o.g, o.x) && (!k || norm(o.g.nodi.flatMap(n => [n.e.citazione, n.e.parafrasi, n.e.interpretazione, n.c.nome]).join("\n")).out.includes(k)));
  const barra = crea("div", "attrezzi"), cerca = crea("input"), sd = crea("select"), sm = crea("select"), stato = crea("span", "", l.length === tutte.length ? conta(tutte.length, T`1 unità`, T`${tutte.length} unità`) : T`${l.length} di ${tutte.length} unità`);
  cerca.id = "coq"; cerca.placeholder = T`Cerca nelle corrispondenze`; cerca.setAttribute("aria-label", cerca.placeholder); cerca.value = cercato; cerca.oninput = () => { cercato = cerca.value; quante = BLOCCO; mostra(p); const x = $("coq"); x.focus(); x.setSelectionRange(cercato.length, cercato.length); };
  sd.setAttribute("aria-label", T`Documento`); sd.append(new Option(T`Tutti i documenti`, ""), ...docs.map(d => new Option(d.nome, d.k))); sd.value = filtroDoc; sd.onchange = () => { filtroDoc = sd.value; quante = BLOCCO; mostra(p); };
  sm.setAttribute("aria-label", T`Mostra`); sm.append(...Object.entries(MOSTRA).map(([v, [n]]) => new Option(n, v))); sm.value = filtroMostra; sm.onchange = () => { filtroMostra = sm.value; quante = BLOCCO; mostra(p); };
  stato.setAttribute("role", "status"); barra.append(cerca, sd, sm);
  const pieni = l.filter(({ g, x }) => g.confermato && !x.decise.get(g.id) && new Set(g.nodi.map(n => n.f)).size > 1 && uguali(g));
  if (pieni.length > 1) { const b = bottone(T`Accetta ${pieni.length} accordi pieni`, () => accettaPieni(p, pieni)); b.title = T`Stessa idea confermata e stessa categoria: nel dataset finale entra il testo del primo ricercatore`; barra.append(b); }
  barra.append(stato);
  const guida = crea("p", "hint coguida", T`${da} da confermare, ${aperte} da decidere, ${finali} nel dataset finale. Una proposta dice solo che il punto del testo è lo stesso: se l'idea è la stessa lo decidi tu.` + (matchMedia("(pointer: fine)").matches ? " " + T`Tasti: ↑ ↓ per spostarti, S stessa idea, D idee diverse, 1–9 tieni quella, M modifica, E escludi.` : ""));
  const lista = crea("div", "colista"); lista.append(...l.slice(0, quante).map(o => carta(p, o)));
  if (!l.length) lista.append(crea("p", "hint", tutte.length ? T`Nessuna corrispondenza con questi filtri.` : T`Queste codifiche non hanno passaggi negli stessi documenti.`));
  if (l.length > quante) lista.append(bottone(conta(l.length - quante, T`Mostra un'altra unità`, T`Mostra altre ${Math.min(BLOCCO, l.length - quante)} unità`), () => { quante += BLOCCO; mostra(p); }));
  const alto = $("cocorpo").scrollTop; $("cocorpo").replaceChildren(...avvisi, barra, guida, lista); $("cocorpo").scrollTop = alto;
  if (fuoco) { const x = [...lista.querySelectorAll(".unita")].find(e => e.dataset.nodi.split(" ").includes(fuoco)) ?? lista.children[Math.min(posto, lista.children.length - 1)]; fuoco = null; if (x?.matches(".unita")) { x.focus({ preventScroll: true }); x.scrollIntoView({ block: "nearest" }); } }
}
let posto = 0;
const uguali = g => new Set(g.nodi.map(n => n.c.id)).size === 1 && !g.nodi[0].c.estranea && new Set(g.nodi.map(n => norm(n.e.sottocategoria ?? "").out)).size === 1 && new Set(g.nodi.map(n => n.f)).size === g.nodi.length;
const perc = v => new Intl.NumberFormat(LOC, { style: "percent", maximumFractionDigits: 0 }).format(v);
function carta(p, { d, x, g }) {
  const a = crea("article", "unita"), testa = crea("header"), corpo = crea("div", "cofonti"), piede = crea("footer"), diff = differenze(g), fonti = [...new Set(g.nodi.map(n => n.f))], dec = x.decise.get(g.id), singola = fonti.length === 1;
  a.tabIndex = 0; a.dataset.nodi = g.nodi.map(n => n.key).join(" ");
  const chip = (t, cls = "", spiega = "") => { const s = crea("span", "chip " + cls, t); if (spiega) s.title = spiega; testa.append(s); };
  chip(!g.confermato ? T`Da confermare` : singola ? umana(fonti[0]) ? T`Solo ${nomeF(fonti[0])}` : T`Solo AI: ${nomeF(fonti[0])}` : T`Stessa idea`, !g.confermato ? "giallo" : singola ? "" : "verde");
  testa.append(crea("b", "", d.nome));
  if (!singola) {
    if (diff.categoria) chip(T`Categoria diversa`, "rosso"); else if (diff.sottocategoria) chip(T`Sottocategoria diversa`, "rosso");
    if (diff.interpretazione) chip(T`Parafrasi o interpretazione diversa`);
    chip(diff.testo ? T`Testo in comune ${perc(diff.testo.unione)}` : T`Testo in comune: non si può dire`, "", diff.testo ? { posizione: T`Caratteri in comune sul totale, nella stessa versione del documento`, parole: T`Gruppi di tre parole in comune sul totale: manca la posizione esatta`, area: T`Superficie in comune sul totale` }[diff.testo.come] : "");
    chip(diff.righe ? T`Righe in comune ${perc(diff.righe.unione)}` : T`Righe in comune: non si può dire`);
  }
  if (g.nodi.some(n => x.doppi.has(n.key))) chip(T`Possibile doppione`, "giallo", T`Nella stessa codifica c'è un altro passaggio quasi uguale, con la stessa categoria`);
  for (const [f, s] of c.fonti.entries()) {
    const miei = g.nodi.filter(n => n.f === f), col = crea("div", "cofonte"); col.append(crea("h4", "", s.nome));
    if (!miei.length) { const doc = s.documenti[d.k]; col.classList.add("senza"); col.append(crea("p", "hint", doc?.analizzato ? T`Non l'ha trovata` : T`Non ha completato questo documento`)); }
    for (const n of miei) {
      const e = n.e, w = crea("div", "copasso"), cat = crea("p", "cocat", n.c.nome + (e.sottocategoria ? ` · ${e.sottocategoria}` : "")), az = crea("div", "fila2"); cat.style.setProperty("--c", n.c.colore);
      w.append(cat, crea("small", "", e.posizioni.length ? fonte(e) : T`Pagina non indicata`), crea("p", "cit", e.citazione_corretta || e.citazione || T`Area della pagina`));
      if (e.parafrasi) w.append(crea("p", "par", e.parafrasi)); if (e.interpretazione) w.append(crea("p", "", e.interpretazione)); if (n.idee.length) w.append(crea("p", "idea", T`Appunto` + ": " + n.idee.join("; ")));
      if (n.nelTesto === false) w.append(crea("p", "warn", T`Questa citazione non si trova alla lettera nel documento`)); else if (n.nelTesto === null && e.esito !== "esatta" && e.citazione) w.append(crea("p", "hint", T`Posizione non verificata`));
      az.append(bottone(T`Apri nel documento`, () => q.indica(d.path, e))); if (g.nodi.length > 2) az.append(bottone(T`Togli dal gruppo`, () => stacca(d.k, g, n)));
      w.append(az); col.append(w);
    }
    corpo.append(col);
  }
  const fai = f => () => { posto = [...a.parentElement.children].indexOf(a); fuoco = g.nodi[0].key; return f(); }, tasti = {};
  const voce = (nome, tasto, f, cls) => { const b = bottone(nome, fai(f), cls); if (tasto) { tasti[tasto] = b; b.append(crea("kbd", "", tasto.toUpperCase())); b.setAttribute("aria-keyshortcuts", tasto.toUpperCase()); } piede.append(b); return b; };
  if (!g.confermato) { voce(T`Stessa idea`, "s", () => lega(d.k, g, "stessa"), "primary"); voce(T`Idee diverse`, "d", () => lega(d.k, g, "diversa")); }
  else {
    if (dec) {
      const t = crea("p", dec.vecchia ? "warn" : "codec", dec.vecchia ? T`Il gruppo è cambiato dopo la decisione: guardala di nuovo.` : dec.esito === "inclusa" ? T`Nel dataset finale come «${p.schema.categorie.find(k => k.id === dec.evidenza.categoria)?.nome ?? "?"}»` + (dec.modificata ? ", " + T`con un testo tuo` : "") : T`Esclusa dal dataset finale`); piede.append(t);
      if (!dec.vecchia) { const m = crea("input"); m.placeholder = T`Motivo della decisione (facoltativo)`; m.setAttribute("aria-label", m.placeholder); m.value = dec.motivo ?? ""; m.onchange = prova(() => cambia(T`motivo della decisione`, [[d.k, v => { v.decisioni[dec.id].motivo = m.value.trim(); v.decisioni[dec.id].quando = new Date().toISOString(); }]])); piede.append(m); voce(T`Cambia decisione`, "", () => cambia(T`decisione tolta`, [[d.k, v => { delete v.decisioni[dec.id]; }]])); }
    }
    if (!dec || dec.vecchia) {
      g.nodi.slice(0, 9).forEach((n, i) => voce(singola && g.nodi.length === 1 ? T`Tienila` : T`Tieni ${nomeF(n.f)}`, String(i + 1), () => tieni(p, d, g, n)));
      voce(T`Modifica…`, "m", () => apriDecisione(p, d, g)); voce(T`Escludi`, "e", () => decidi(p, d.k, g, { esito: "esclusa" }));
    }
    if (g.nodi.length > 1) voce(T`Separa`, "d", () => lega(d.k, g, "diversa")); else if (x.gruppi.length > 1) voce(T`Collega a un'altra…`, "", () => apriCollega(d, x, g));
  }
  a.onkeydown = e => {
    if (e.target !== a || e.ctrlKey || e.altKey || e.metaKey) return;
    const k = e.key.toLowerCase(), su = { arrowup: "previousElementSibling", arrowdown: "nextElementSibling" }[k];
    if (su) { e.preventDefault(); const y = a[su]; if (y) { y.focus({ preventScroll: true }); y.scrollIntoView({ block: "nearest" }); } } else if (tasti[k]) { e.preventDefault(); tasti[k].click(); }
  };
  a.append(testa, corpo, piede); return a;
}
const adesso = () => ({ quando: new Date().toISOString(), chi: archivio.codice(archivio.attivo()) });
/** «stessa»: tutti i passaggi del gruppo portano la stessa idea. «diversa»: restano separati, ma i passaggi di una stessa codifica no. */
const lega = prova((k, g, esito) => cambia(esito === "stessa" ? T`stessa idea` : T`idee diverse`, [[k, v => { v.legami ??= {}; for (const [i, a] of g.nodi.entries()) for (const b of g.nodi.slice(i + 1)) v.legami[coppia(a.key, b.key)] = { esito, ...adesso() }; }]]));
const stacca = prova((k, g, n) => cambia(T`passaggio tolto dal gruppo`, [[k, v => { v.legami ??= {}; for (const m of g.nodi) if (m !== n) v.legami[coppia(m.key, n.key)] = { esito: "diversa", ...adesso() }; }]]));
/** Una decisione nuova prende il posto di quelle che toccavano gli stessi passaggi. */
function scrivi(v, g, dec) {
  v.decisioni ??= {}; const m = new Set(g.nodi.map(n => n.key));
  for (const [id, d] of Object.entries(v.decisioni)) if (d.membri.some(x => m.has(x))) delete v.decisioni[id];
  v.decisioni[nuovoId("de")] = { membri: [...m], ...dec, ...adesso() };
}
const decidi = prova((p, k, g, dec) => cambia(dec.esito === "inclusa" ? T`evidenza nel dataset finale` : T`evidenza esclusa`, [[k, v => scrivi(v, g, dec)]]));
function daNodo(n, g, cambi = {}) {
  const { progetto: _, schema: __, ricercatore: ___, ...e } = n.e, d = c.fonti[n.f].documenti;
  const testi = Object.fromEntries(n.e.idee.map(i => [i, Object.values(d).map(x => x.idee?.[i]?.testo).find(Boolean)]).filter(x => x[1]));
  return { esito: "inclusa", da: n.key, fonti: g.nodi.map(m => ({ nome: nomeF(m.f), tipo: c.fonti[m.f].tipo, evidenza: m.id, categoria: m.c.nome })), testi, evidenza: { ...e, categoria: n.c.id, ...cambi } };
}
const tieni = (p, d, g, n) => n.c.estranea ? apriDecisione(p, d, g, n) : decidi(p, d.k, g, daNodo(n, g));
const accettaPieni = prova(async (p, l) => {
  const per = new Map(); for (const o of l) per.set(o.d.k, [...per.get(o.d.k) ?? [], o.g]);
  await cambia(T`accordi pieni accettati`, [...per].map(([k, gs]) => [k, v => { for (const g of gs) scrivi(v, g, daNodo(g.nodi.find(n => umana(n.f)) ?? g.nodi[0], g)); }]));
  q.toast(conta(l.length, T`1 evidenza nel dataset finale`, T`${l.length} evidenze nel dataset finale`), { button: "Annulla", run: () => q.annulla() });
});
function apriDecisione(p, d, g, n = g.nodi[0]) {
  const riempi = n => { $("cdeccat").replaceChildren(new Option(T`Scegli…`, ""), ...p.schema.categorie.map(k => new Option(k.nome, k.id))); $("cdeccat").value = n.c.estranea ? "" : n.c.id; $("cdecsub").value = n.e.sottocategoria ?? ""; $("cdecpar").value = n.e.parafrasi ?? ""; $("cdecint").value = n.e.interpretazione ?? ""; $("cdeccit").textContent = n.e.citazione_corretta || n.e.citazione || T`Area della pagina`; };
  $("cdecda").replaceChildren(...g.nodi.map((m, i) => new Option(`${nomeF(m.f)}, ${m.c.nome}`, i))); $("cdecda").value = g.nodi.indexOf(n); $("cdecmot").value = ""; riempi(n);
  $("cdecda").onchange = () => riempi(g.nodi[+$("cdecda").value]);
  $("cdecf").onsubmit = prova(async e => {
    e.preventDefault(); const m = g.nodi[+$("cdecda").value], v = { categoria: $("cdeccat").value, sottocategoria: $("cdecsub").value.trim(), parafrasi: $("cdecpar").value.trim(), interpretazione: $("cdecint").value.trim() };
    if (!v.categoria) { $("cdeccat").focus(); return q.toast("Scegli una categoria", { err: true }); }
    const dec = daNodo(m, g, v), diverso = Object.entries(v).some(([k, x]) => x !== (k === "categoria" ? m.c.id : m.e[k] ?? ""));
    $("cdec").close(); await decidi(p, d.k, g, { ...dec, ...diverso && { modificata: true }, motivo: $("cdecmot").value.trim() });
  });
  $("cdec").showModal();
}
function apriCollega(d, x, g) {
  const pag = g => g.nodi[0].e.posizioni?.[0]?.pagina ?? 0, l = x.gruppi.filter(o => o !== g).sort((a, b) => Math.abs(pag(a) - pag(g)) - Math.abs(pag(b) - pag(g)));
  $("ccolc").textContent = g.nodi[0].e.citazione || T`Area della pagina`;
  $("ccoll").replaceChildren(...l.slice(0, 80).map(o => { const b = crea("button"), n = o.nodi[0]; b.append(crea("small", "", `${[...new Set(o.nodi.map(n => nomeF(n.f)))].join(", ")} · ${n.c.nome} · ${n.e.posizioni.length ? fonte(n.e) : ""}`), crea("span", "", n.e.parafrasi || n.e.citazione || T`Area della pagina`));
    b.onclick = () => { $("ccol").close(); fuoco = g.nodi[0].key; lega(d.k, { nodi: [...g.nodi, ...o.nodi] }, "stessa"); }; return b; }));
  $("ccol").showModal();
}

// ------------------------------------------------------------ vista «Misure»
const numero = v => new Intl.NumberFormat(LOC, { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(v);
const PERCHE_NO = { nessuna_unita: T`Non calcolabile: non ci sono unità da confrontare`, un_solo_valore: T`Non calcolabile: tutte le unità hanno lo stesso valore, e per caso l'accordo sarebbe già pieno` };
const calcolo = () => { const p = archivio.attivo(); return misure({ fonti: c.fonti, docs: documentiConfronto().map(d => conto(d.k)), schema: p.schema, provvisorio: !!p.confronto?.provvisorio }); };
/** Le misure come righe, per la pagina e per il file: { sezione, misura, tra, valore, testo, calcolo, base, nota }. */
function righeMisure(m) {
  const out = [], docN = n => conta(n, T`1 documento`, T`${n} documenti`), metti = (sezione, misura, tra, r, base, nota = []) => out.push({ sezione, misura, tra, valore: r.valore, testo: r.valore == null ? "—" : numero(r.valore), calcolo: r.num != null && r.den ? `${r.num} / ${r.den}` : r.po != null ? T`osservato ${numero(r.po)}, atteso per caso ${numero(r.pe)}` : r.osservato != null ? T`disaccordo osservato ${numero(r.osservato)}, atteso ${numero(r.atteso)}` : "", num: r.num ?? null, den: r.den ?? null, base, nota: [r.valore == null ? PERCHE_NO[r.perche] : "", ...nota].filter(Boolean).join(". ") });
  const pochi = n => n > 0 && n < POCHE ? T`Poche unità (${n}): valore da prendere con prudenza` : "", tra = t => t.map(nomeF).join(" – ");
  for (const x of m.estrazione) {
    const b = T`${docN(x.documenti)}; ${x.entrambi} trovate da entrambi, ${x.soloA} solo da ${nomeF(x.tra[0])}, ${x.soloB} solo da ${nomeF(x.tra[1])}`, n = [x.sospesi ? conta(x.sospesi, T`1 documento escluso: ha corrispondenze da confermare`, T`${x.sospesi} documenti esclusi: hanno corrispondenze da confermare`) : "", x.nonComuni ? conta(x.nonComuni, T`1 documento escluso: non completato da entrambi`, T`${x.nonComuni} documenti esclusi: non completati da entrambi`) : "", pochi(x.jaccard.den)];
    metti("estrazione", T`Accordo percentuale (indice di Jaccard)`, tra(x.tra), x.jaccard, b, n); metti("estrazione", T`F1 tra i due`, tra(x.tra), x.f1, b, []);
  }
  for (const x of m.classificazione) { const u = x.accordo.den, b = conta(u, T`1 unità trovata da entrambi`, T`${u} unità trovate da entrambi`) + (x.esclusi ? "; " + conta(x.esclusi, T`1 esclusa perché con più categorie`, T`${x.esclusi} escluse perché con più categorie`) : ""); metti("classificazione", T`Accordo percentuale`, tra(x.tra), x.accordo, b, [pochi(u)]); metti("classificazione", T`Kappa di Cohen`, tra(x.tra), x.kappa, b); }
  const tutti = c.fonti.map(f => f.nome).join(", ");
  if (m.tutte.classificazione) metti("classificazione", T`Alfa di Krippendorff`, tutti, m.tutte.classificazione, T`${m.tutte.classificazione.unita} unità con almeno due categorie, ${m.tutte.classificazione.valori} valori`, [pochi(m.tutte.classificazione.unita)]);
  for (const x of m.presenza) { const b = T`${docN(x.documenti)} × ${x.categorie} categorie; presente per entrambi ${x.si}, assente per entrambi ${x.no}`; metti("presenza", T`Accordo percentuale`, tra(x.tra), x.accordo, b, [pochi(x.accordo.den)]); metti("presenza", T`Kappa di Cohen`, tra(x.tra), x.kappa, b); }
  if (m.tutte.presenza) metti("presenza", T`Alfa di Krippendorff`, tutti, m.tutte.presenza, T`${m.tutte.presenza.unita} unità, ${m.tutte.presenza.valori} valori`);
  for (const x of m.riferimento) for (const [suffisso, r, v] of [[T`passaggi`, x.passaggi, x.vp], [T`passaggi e categoria`, x.categorie, x.vpc]]) {
    const b = T`${docN(x.documenti)}; giuste ${v}, in più ${x.fp}, mancate ${x.fn}`, n = [x.incompleti ? conta(x.incompleti, T`1 documento escluso: mancano decisioni`, T`${x.incompleti} documenti esclusi: mancano decisioni`) : "", x.contribuisce ? T`Il riferimento usa anche evidenze di ${nomeF(x.f)}: il valore può risultare più alto` : ""];
    metti("riferimento", `Precision (${suffisso})`, nomeF(x.f), r.precision, b, n); metti("riferimento", `Recall (${suffisso})`, nomeF(x.f), r.recall, b); metti("riferimento", `F1 (${suffisso})`, nomeF(x.f), r.f1, b);
  }
  return out;
}
const SEZIONI = {
  estrazione: [T`Hanno trovato le stesse evidenze?`, T`L'unità è un'evidenza trovata da almeno uno dei due. Vale come trovata da entrambi solo se una persona ha confermato che l'idea è la stessa. Contano i documenti completati da entrambi. Kappa e alfa qui non si calcolano: non si può contare quanti passaggi entrambi hanno giustamente lasciato fuori.`],
  classificazione: [T`Hanno dato la stessa categoria?`, T`L'unità è un'evidenza trovata da entrambi e confermata; il valore è la sua categoria. Kappa confronta due codifiche, alfa tutte insieme e accetta valori mancanti. I dati sono nominali: le categorie non hanno un ordine.`],
  presenza: [T`Concordano sulle categorie presenti in ogni documento?`, T`L'unità è una categoria dello schema in un documento; il valore è «presente» o «assente». Non serve abbinare i passaggi, e contano anche le assenze dichiarate completando il documento. Le unità dello stesso documento non sono del tutto indipendenti tra loro.`],
  riferimento: [T`Quanto si avvicinano al dataset finale?`, T`Il riferimento sono le decisioni prese da una persona nelle corrispondenze. Precision: parte delle evidenze di una codifica che è nel dataset finale. Recall: parte del dataset finale che la codifica ha trovato. Contano solo i documenti in cui ogni unità è stata decisa. Un'evidenza che nessuno ha trovato non può risultare mancante.`],
};
function avvisiMetodo(p) {
  const l = [], u = c.fonti.filter(f => f.tipo === "umano"), no = u.filter(f => !f.scheda.indipendente), dopo = u.filter(f => f.scheda.dopo_confronto), ver = c.fonti.filter(f => Object.values(f.documenti).some(d => d.altra_versione)), sch = u.filter(f => f.scheda.schema !== chiaveSchema(p.schema)), est = c.fonti.filter(f => f.estranei.length), nomi = l => l.map(f => f.nome).join(", ");
  if (no.length) l.push(T`Non codificate in modo indipendente: ${nomi(no)}. L'accordo può risultare più alto.`);
  if (dopo.length) l.push(T`Congelate dopo aver visto il confronto: ${nomi(dopo)}. Per l'accordo usa le versioni precedenti.`);
  if (sch.length) l.push(T`Hanno usato un'altra versione dello schema: ${nomi(sch)}. Le categorie si abbinano per identificativo, codice o nome.`);
  if (ver.length) l.push(T`Hanno letto un'altra versione di qualche documento: ${nomi(ver)}. Lì il testo si confronta sulle parole.`);
  if (est.length) l.push(T`Hanno documenti che qui non ci sono: ${nomi(est)}. Non entrano nel confronto.`);
  return l;
}
function disegnaMisure(p, avvisi) {
  const m = calcolo(), righe = righeMisure(m), barra = crea("div", "attrezzi"), l = crea("label", "riga unica"), ck = crea("input"), ls = crea("label", "cosoglia", T`Proposta da ` + " "), ss = crea("select");
  ck.type = "checkbox"; ck.checked = !!p.confronto?.provvisorio; ck.onchange = prova(() => archivio.salvaProgetto(p.id, { confronto: { ...p.confronto, provvisorio: ck.checked } }, { data: false }));
  l.append(ck, crea("span", "", T`Conta anche le corrispondenze da confermare (risultato provvisorio)`));
  ss.append(...[.3, .5, .7, .9].map(v => new Option(T`${perc(v)} di testo in comune`, v))); ss.value = soglia(); ss.title = T`Quanta parte della citazione più breve deve stare nell'altra perché Postilla proponga la corrispondenza`; ss.onchange = prova(async () => { c.conti.clear(); await archivio.salvaProgetto(p.id, { confronto: { ...p.confronto, soglia: +ss.value } }, { data: false }); }); ls.append(ss);
  barra.append(l, ls, bottone(T`Esporta il confronto (Excel)`, () => esportaConfronto(p)));
  const out = [...avvisi, barra];
  if (p.confronto?.provvisorio) out.push(crea("p", "avviso", T`Risultato provvisorio: le corrispondenze da confermare contano come confermate, cioè si misura lo stesso punto del testo, non la stessa idea.`));
  for (const a of avvisiMetodo(p)) out.push(crea("p", "avviso", a));
  for (const [k, [titolo, criterio]] of Object.entries(SEZIONI)) {
    const s = crea("section", "coblocco"), t = crea("table", "cotab"), h = crea("tr"), head = crea("thead"), corpo = crea("tbody"), giro = crea("div", "scorri");
    h.append(...[T`Misura`, k === "riferimento" ? T`Di chi` : T`Tra`, T`Valore`, T`Calcolo`, T`Dati usati`, T`Da sapere`].map(x => crea("th", "", x))); head.append(h);
    corpo.append(...righe.filter(r => r.sezione === k).map(r => { const x = crea("tr"); x.append(crea("td", "", r.misura), crea("td", "", r.tra), crea("td", "num forte", r.testo), crea("td", "", r.calcolo), crea("td", "", r.base), crea("td", "", r.nota)); return x; }));
    t.append(head, corpo); giro.append(t); s.append(crea("h3", "", titolo), crea("p", "hint", criterio), giro); out.push(s);
  }
  $("cocorpo").replaceChildren(...out);
}

// ------------------------------------------------------------ esportare
const STATO_U = g => !g.confermato ? "to_confirm" : new Set(g.nodi.map(n => n.f)).size > 1 ? "same_idea" : umana(g.nodi[0].f) ? "one_researcher" : "ai_only";
const esportaConfronto = prova(async p => {
  const docs = documentiConfronto(), campi = [["category", n => n.c.nome], ["subcategory", n => n.e.sottocategoria], ["quote", n => n.e.citazione], ["paraphrase", n => n.e.parafrasi], ["interpretation", n => n.e.interpretazione], ["location", n => fonte(n.e)], ["evidence_id", n => n.id]];
  const righe = docs.flatMap(d => { const x = conto(d.k); return x.gruppi.map((g, i) => {
    const di = differenze(g), dec = x.decise.get(g.id), f = new Set(g.nodi.map(n => n.f)).size > 1;
    return [d.nome, d.sha256, i + 1, STATO_U(g), f ? di.categoria ? "no" : "yes" : "", f && di.testo ? di.testo.unione : "", f && di.testo ? { posizione: "characters", parole: "word_trigrams", area: "area" }[di.testo.come] : "", f && di.righe ? di.righe.unione : "", g.nodi.some(n => x.doppi.has(n.key)) ? "yes" : "",
      ...c.fonti.flatMap((s, fi) => { const l = g.nodi.filter(n => n.f === fi); return [l.length ? "found" : s.documenti[d.k]?.analizzato ? "not_found" : "not_analysed", ...campi.map(([, v]) => l.map(v).filter(Boolean).join("\n"))]; }),
      dec ? dec.vecchia ? "to_review" : dec.esito === "inclusa" ? "included" : "excluded" : "", dec?.evidenza ? p.schema.categorie.find(k => k.id === dec.evidenza.categoria)?.nome ?? "" : "", dec?.chi, dec?.quando, dec?.motivo];
  }); });
  const mis = righeMisure(calcolo()), S = c.fonti.map(f => f.scheda);
  const r = await xlsx([
    { nome: "Comparison", colonne: ["file_name", "file_hash", "unit", "match_status", "same_category", "text_overlap", "text_overlap_basis", "line_overlap", "possible_duplicate", ...c.fonti.flatMap(f => ["result", ...campi.map(x => x[0])].map(k => `${f.nome} ${k}`)), "decision", "final_category", "decided_by", "decided_at", "decision_note"], righe },
    { nome: "Agreement", colonne: ["section", "criterion", "measure", "coders", "value", "numerator", "denominator", "calculation", "data_used", "notes", "provisional", "match_threshold"], righe: mis.map(x => [SEZIONI[x.sezione][0], SEZIONI[x.sezione][1], x.misura, x.tra, x.valore ?? "", x.num ?? "", x.den ?? "", x.calcolo, x.base, x.nota, p.confronto?.provvisorio ? "yes" : "no", soglia()]) },
    { nome: "Codings", colonne: ["coder", "type", "tool", "version", "frozen_at", "independent", "after_comparison", "codebook", "documents", "documents_analysed", "evidence", "source_file", "coding_id", "sha256"], righe: S.map(s => [s.nome, s.tipo === "ai" ? "ai" : "human", s.strumento, s.versione, s.congelata, s.indipendente ? "yes" : "no", s.dopo_confronto ? "yes" : "no", s.schema, s.documenti, s.analizzati, s.evidenze, s.origine?.file, s.id, s.sha256]) },
  ]);
  await esportazione.consegna(`${p.nome} - ${T`confronto`}.xlsx`, r.dati, T`Esporta il confronto`, conta(righe.length, T`1 unità`, T`${righe.length} unità`));
});
const EXTRA = [["source_coders", d => d.fonti.map(f => f.nome).join("; ")], ["source_evidence_ids", d => d.fonti.map(f => `${f.nome}: ${f.evidenza}`).join("; ")], ["source_categories", d => d.fonti.map(f => `${f.nome}: ${f.categoria}`).join("; ")], ["decided_by", d => d.chi], ["decided_at", d => d.quando], ["decision_note", d => d.motivo], ["edited", d => d.modificata ? "yes" : "no"]];
/** Il dataset finale nella forma di tutti gli altri, così vale ogni formato di esportazione. Null se non c'è ancora nulla. */
export async function finale(p) {
  if (chiuso(p)) return null;
  await carica(p);
  const chiave = chiaveSchema(p.schema), schema = { ...p.schema, campi: [...p.schema.campi ?? [], ...EXTRA.map(([nome]) => ({ id: "x-" + nome, nome }))] };
  const voci = archivio.documenti().map(d => {
    const x = conto(d.k), evidenze = {}, idee = {}, versioni = Object.assign({}, ...c.fonti.map(f => f.documenti[d.k]?.documento?.versioni), archivio.datiDi(d.path)?.documento?.versioni);
    for (const [id, dec] of Object.entries(statoDoc(d.k).decisioni ?? {})) if (dec.esito === "inclusa" && [...x.decise.values()].some(v => v.id === id && !v.vecchia)) {
      evidenze[id] = { ...dec.evidenza, progetto: p.id, schema: chiave, ricercatore: "reconciled", creata: dec.quando, modificata: dec.quando, campi: { ...dec.evidenza.campi, ...Object.fromEntries(EXTRA.map(([n, f]) => ["x-" + n, f(dec)])) } };
      for (const i of dec.evidenza.idee) idee[i] = { testo: dec.testi?.[i] };
    }
    const letto = c.fonti.some(f => f.documenti[d.k]?.analizzato), finito = letto && x.gruppi.every(g => { const v = x.decise.get(g.id); return v && !v.vecchia; }), n = Object.keys(evidenze).length;
    return { k: d.k, nome: d.nome, path: d.path, sha256: d.sha256, aperto: letto, dati: { documento: { ...archivio.datiDi(d.path)?.documento, versioni }, schemi: { [chiave]: p.schema }, idee, evidenze, codifica: { [p.id]: { stato: !letto ? "nuovo" : !finito ? "codifica" : n ? "completato" : "vuoto" } } } };
  });
  const n = voci.reduce((a, v) => a + Object.keys(v.dati.evidenze).length, 0), manca = voci.filter(v => !FINITI.has(statoDi(v.dati, p.id))).length;
  return n ? { nome: conta(n, T`Il dataset finale (1 evidenza decisa)`, T`Il dataset finale (${n} evidenze decise)`), nota: manca ? conta(manca, T`1 documento ha ancora unità da decidere`, T`${manca} documenti hanno ancora unità da decidere`) : "", file: `${p.nome} - ${T`dataset finale`}`, voci: () => voci, contesto: { schema, progetto: { id: p.id, nome: p.nome, descrizione: p.descrizione, creato: p.creato, modificato: p.modificato } } } : null;
}
export const inConfronto = () => vista !== "fonti";

// ------------------------------------------------------------ cronologia
const COSA = { creata: T`nuova`, modificata: T`modificata`, eliminata: T`eliminata` }, DI = { evidenza: T`evidenza`, idea: T`appunto`, stato: T`stato del documento` };
const breve = v => v == null || v === "" ? T`vuoto` : (typeof v === "string" ? v : JSON.stringify(v)).slice(0, 160);
let storia = [];
function apriStoria(p) {
  const chi = archivio.codice(p);
  storia = archivio.documenti().flatMap(d => Object.values(archivio.datiDi(d.path)?.storia ?? {}).filter(s => s.progetto === p.id && s.ricercatore === chi).map(s => ({ ...s, file: d.nome }))).sort((a, b) => b.quando.localeCompare(a.quando));
  $("cstol").replaceChildren(...storia.slice(0, 300).map(s => { const li = crea("li"); li.append(crea("b", "", `${DI[s.di]}, ${COSA[s.cosa]}`), crea("small", "", `${data(s.quando)} · ${s.file}`)); const t = s.campi ? Object.entries(s.campi).map(([k, [a, b]]) => `${k}: «${breve(a)}» → «${breve(b)}»`).join("\n") : s.prima?.citazione; if (t) li.append(crea("p", "", t)); return li; }), ...storia.length ? [] : [crea("li", "hint", T`Non ci sono ancora modifiche.`)]);
  $("cston").textContent = storia.length > 300 ? T`Le ultime 300 di ${storia.length} modifiche. Nel file ci sono tutte.` : ""; $("cstocsv").disabled = !storia.length; $("csto").showModal();
}

export function avvia(contesto) {
  q = contesto;
  $("covoci").onclick = e => { const v = e.target.closest("button")?.dataset.v; if (v) { vista = v; quante = BLOCCO; $("cocorpo").scrollTop = 0; disegna(); } };
  $("ccongno").onclick = () => $("ccong").close(); $("ccongsi").onclick = prova(async () => { $("ccong").close(); await congela(); });
  $("cimpf").onsubmit = confermaImporta; $("cimpno").onclick = () => { $("cimp").close(); prossimo(); };
  $("cimptipo").onchange = $("cimptutti").onchange = $("cimpstr").onchange = aggiornaImporta;
  $("cdecno").onclick = () => $("cdec").close(); $("ccolno").onclick = () => $("ccol").close(); $("cstono").onclick = () => $("csto").close();
  $("cstocsv").onclick = prova(async () => {
    const p = archivio.attivo(), colonne = ["changed_at", "coder_id", "file_name", "object", "object_id", "action", "field", "before", "after"], t = v => v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
    const righe = storia.flatMap(s => { const b = { changed_at: s.quando, coder_id: s.ricercatore, file_name: s.file, object: { evidenza: "evidence", idea: "item", stato: "document_status" }[s.di], object_id: s.id, action: { creata: "created", modificata: "changed", eliminata: "deleted" }[s.cosa] }; return s.campi ? Object.entries(s.campi).map(([k, [x, y]]) => ({ ...b, field: k, before: t(x), after: t(y) })) : [{ ...b, before: t(s.prima) }]; });
    $("csto").close(); await esportazione.consegna(`${p.nome} - ${T`cronologia`} ${archivio.codice(p)}.csv`, new TextEncoder().encode(csv(righe, { sep: archivio.R().sep, colonne }).testo), T`Esporta la cronologia`, conta(righe.length, T`1 riga`, T`${righe.length} righe`));
  });
}
export const vai = v => { vista = v; };
