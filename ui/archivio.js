// I progetti di ricerca con le evidenze dei loro documenti, e le etichette delle note. Niente interfaccia.
// Una nota è un'evidenza che non appartiene a nessun progetto: stesso file, stessa provenienza, ma vive nelle Note e non si codifica.
// Le evidenze stanno accanto a ogni documento; il progetto sa quali documenti lo compongono e con quale schema si codifica.
import { S, ricorda } from "./stato.js";
import { LOC, T } from "./testi.js";
import { separatore } from "./lingue.js";
import { chiaveCodifica, passaggio, registro, sua } from "./codifiche.js";
import { categoriaDi, codiceDi, copiaSchema, FINITI, nuovoId, ordinate, schemaIniziale, soltanto, statoDi } from "./evidenze.js";
const { invoke } = window.__TAURI__.core;
const WEB = !!window.__TAURI__.web;

export const R = () => S.ricerca ??= { ricercatore: "", schema: schemaIniziale(), righe: "nessuno", sep: separatore(LOC) };
/** Le etichette facoltative delle note: hanno la forma di uno schema, così ogni nota ricorda la sua anche se poi si toglie dall'elenco. */
export const etichette = () => R().etichette ??= { id: nuovoId("sc"), nome: T`Etichette`, versione: 1, campi: [], categorie: [[T`Idea di ricerca`, "#6cc4ff"], [T`Da citare`, "#ffd400"], [T`Da riprendere`, "#ff9ed1"]].map(([nome, colore]) => ({ id: nuovoId("ca"), nome, codice: codiceDi(nome), definizione: "", colore, tasto: "" })) };
export const progetti = new Map(); // id -> progetto
export const rotti = [];           // progetti che non si leggono: si dicono, non si toccano
export const mondo = new Map();    // percorso -> evidenze, per i documenti del progetto attivo
export const manca = new Set();    // documenti che non sono più dove il progetto li ricorda
export const illeggibili = new Map(); // percorso -> errore
export const altri = new Map();    // percorso -> dati dei documenti della pagina Note
/** L'ultima evidenza salvata in questa seduta: nella tabella si vede subito dov'è. */
export let ultima = null;
export const segnaUltima = id => { ultima = id; };
const ascolta = [];
/** `f(paths)`: evidenze cambiate da un'altra parte dell'app, o null se è cambiato il progetto. */
export const quandoCambia = f => ascolta.push(f);
const avvisa = paths => ascolta.forEach(f => f(paths));

export const uguale = WEB ? p => p : p => p.toLowerCase().replaceAll("/", "\\");
const indici = new WeakMap(); // ogni salvataggio restituisce un progetto nuovo: l'indice si rifà da sé
const indice = p => { if (!indici.has(p)) indici.set(p, new Map(Object.entries(p.documenti ?? {}).map(([k, d]) => [uguale(d.path), k]))); return indici.get(p); };
export const chiaveDi = (p, path) => p && path ? indice(p).get(uguale(path)) : undefined;
export const attivo = () => progetti.get(S.progetto) ?? null;
/** Il progetto che vale per un documento: quello attivo, se ne fa parte. */
export const ambito = path => { const p = attivo(); return chiaveDi(p, path) ? p : null; };
/** Un'evidenza conta solo nel suo progetto. Quelle di progetti che non ci sono, o che non hanno più il documento, sono libere. */
export const libera = (e, path) => !e.progetto || !chiaveDi(progetti.get(e.progetto), path);
export const mia = (path, p = ambito(path)) => p ? sua(p, codice(p)) : e => libera(e, path);
/** I progetti di cui fa parte un documento. */
export const progettiDi = path => [...progetti.values()].filter(p => chiaveDi(p, path));
/** Chi codifica adesso in un progetto. */
export const codice = p => p?.ricercatore || R().ricercatore || "";
/** La versione congelata di chi codifica, se non l'ha riaperta: { id, versione, quando }. */
export const congelata = p => p?.congelate?.[codice(p)] ?? null;
/** Il progetto come serve a stati ed esportazioni: con la chiave di chi codifica e se la sua codifica è ferma. */
export const contesto = p => p ? { ...p, ricercatore: codice(p), chiave: chiaveCodifica(p, codice(p)), fermo: !!congelata(p) } : null;
/** Perché adesso non si può codificare un documento, o "". */
export const fermo = path => fermoDi(path === undefined ? attivo() : ambito(path));
export function fermoDi(p) {
  if (p?.indipendente && !codice(p)) return "La codifica è indipendente: prima scrivi il tuo codice di ricercatore nelle impostazioni del progetto";
  return congelata(p) ? "La tua codifica è congelata. Per cambiarla riaprila nella scheda del progetto, in «Confronta con gli altri»: nascerà una versione nuova" : "";
}
export const schema = path => (path === undefined ? attivo() : ambito(path))?.schema ?? R().schema;
export const chi = path => codice(ambito(path));

export async function carica() {
  progetti.clear(); rotti.length = 0;
  for (const p of await invoke("research_projects")) if (p.errore) rotti.push(p); else progetti.set(p.id, p);
  if (S.progetto && !progetti.has(S.progetto)) S.progetto = null;
}
export async function salvaProgetto(id, cambi, { data = true } = {}) {
  const p = await invoke("save_research_project", { id, cambi: { ...cambi, ...data && { modificato: new Date().toISOString() } } });
  progetti.set(id, p);
  avvisa(null);
  return p;
}
export async function crea({ nome, descrizione = "", ricercatore = "", schema }) {
  const ora = new Date().toISOString(), p = await salvaProgetto(nuovoId("pr"), { nome, descrizione, ricercatore, schema: schema ?? copiaSchema(R().schema), creato: ora, documenti: {} });
  await scegli(p.id);
  return p;
}
/** Cambia progetto attivo; le evidenze degli altri restano nei documenti, ma non si vedono. */
export async function scegli(id) {
  S.progetto = id ?? null; ricorda();
  mondo.clear(); manca.clear(); illeggibili.clear();
  avvisa(null);
  await leggi();
}
export async function elimina(id) {
  const p = progetti.get(id);
  await invoke("delete_research_project", { id });
  progetti.delete(id);
  if (S.progetto === id) await scegli(null); else avvisa(null);
  return async () => { await salvaProgetto(id, { ...p }, { data: false }); await scegli(id); };
}

// ------------------------------------------------------------ evidenze di più documenti
export const documenti = () => { const p = attivo(); return Object.entries(p?.documenti ?? {}).map(([k, d]) => ({ k, ...d })); };
let giro = 0, scritture = 0;
/** Rilegge tutte le evidenze in gioco. */
export async function leggi() {
  const g = ++giro, l = documenti(), prima = scritture;
  const r = l.length ? await invoke("read_research", { paths: l.map(d => d.path) }) : [];
  if (g !== giro) return;
  if (prima !== scritture) return leggi(); // nel frattempo si è salvato: ciò che si è letto è già vecchio
  mondo.clear(); manca.clear(); illeggibili.clear();
  r.forEach((x, i) => { const { path } = l[i]; if (x.dati) mondo.set(path, x.dati); else illeggibili.set(path, x.errore); if (!x.esiste) manca.add(path); });
  avvisa([]);
}
export function ricevi(path, dati) { scritture++; for (const m of [mondo, altri]) for (const k of m.keys()) if (uguale(k) === uguale(path)) m.set(k, dati); segna(path, dati); }
/** I documenti in cui si è preso un appunto o salvato un passaggio: la pagina Note li ritrova anche quando non sono più tra i recenti. */
export function segna(path, dati) {
  if (![dati?.evidenze, dati?.appunti].some(x => Object.keys(x ?? {}).length)) return;
  const l = S.studiati ?? [];
  if (!l.some(p => uguale(p) === uguale(path))) { S.studiati = [path, ...l].slice(0, 1000); ricorda(); }
}
export const datiDi = path => { for (const [k, d] of mondo) if (uguale(k) === uguale(path)) return d; };
/** Le sole evidenze che contano adesso, documento per documento. */
export const visibile = (tieni = () => true) => documenti().filter(d => mondo.has(d.path)).map(d => {
  const f = mia(d.path);
  return { k: d.k, nome: d.nome, path: d.path, sha256: d.sha256, aperto: !!d.aperto, dati: soltanto(mondo.get(d.path), (e, id) => f(e) && tieni({ path: d.path, id, e })) };
});
export const mondoMio = () => new Map(visibile().map(v => [v.path, v.dati]));
/** Una riga per passaggio, già con documento e categoria. */
export const passaggi = () => visibile().flatMap(v => { const s = schema(v.path); return ordinate(v.dati).map(e => ({ path: v.path, nome: v.nome, id: e.id, e, dati: v.dati, c: categoriaDi(e, s, v.dati) })); });
/** La chiave dello stato: del progetto attivo o, con `path`, di quello che vale per un documento. */
export const pidDi = p => chiaveCodifica(p, codice(p));
export const pid = path => pidDi(path === undefined ? attivo() : ambito(path));
export function avanzamento() {
  const l = visibile(), f = !!congelata(attivo()), stati = l.map(v => statoDi(v.dati, pid(), { aperto: v.aperto, fermo: f })), tutti = documenti().length;
  return { tutti, finiti: stati.filter(s => FINITI.has(s)).length };
}
const CODIFICA = ["evidenze", "idee", "codifica"];
/** Prima di scrivere: una codifica congelata non cambia; nella codifica indipendente ogni modifica resta nella cronologia. */
export function prepara(path, cambi, prima = datiDi(path) ?? altri.get(path), p = ambito(path)) {
  if (!CODIFICA.some(k => Object.keys(cambi[k] ?? {}).length)) return cambi;
  const no = fermoDi(p);
  if (no) throw no;
  if (!p?.indipendente) return cambi;
  const storia = registro(prima, cambi, { ricercatore: codice(p), progetto: p.id });
  return Object.keys(storia).length ? { ...cambi, storia } : cambi;
}
/** Applica (o annulla, con `campo` «inverso») le modifiche a uno o più documenti. `progetto`: di chi sono, se non è quello attivo. */
export async function applica(ops, campo = "cambi") {
  if (!ops.length) return;
  ops = ops.map(o => ({ path: o.path, cambi: prepara(o.path, o[campo], undefined, o.progetto === undefined ? undefined : progetti.get(o.progetto) ?? null) })); campo = "cambi";
  try {
    const r = await invoke("update_research", { modifiche: ops.map(o => [o.path, o[campo]]) });
    ops.forEach((o, i) => ricevi(o.path, r[i]));
    avvisa(ops.map((o, i) => [o.path, r[i]]));
  } catch (e) { await leggi().catch(() => {}); avvisa(null); throw e; } // una parte può essere già scritta: si mostra ciò che c'è davvero
}

// ------------------------------------------------------------ documenti di un progetto
/** Aggiunge documenti. Lo stesso contenuto con due nomi entra una volta sola. Le note prese su un documento restano note: nel progetto le porta solo chi lo chiede, vedi porta.js. */
export async function aggiungi(paths) {
  const p = attivo(), nuovi = paths.filter(x => !chiaveDi(p, x)), esito = { aggiunti: 0, doppi: paths.length - nuovi.length, errori: [] };
  const visti = new Set(Object.values(p.documenti ?? {}).map(d => d.sha256)), voci = {};
  for (const d of await invoke("describe_docs", { paths: nuovi })) {
    if (d.errore) { esito.errori.push(`${d.nome}: ${d.errore}`); continue; }
    if (visti.has(d.sha256)) { esito.doppi++; continue; }
    visti.add(d.sha256);
    voci[nuovoId("pd")] = { path: d.path, nome: d.nome, sha256: d.sha256, peso: d.peso, aggiunto: new Date().toISOString() };
  }
  const l = Object.values(voci); esito.aggiunti = l.length;
  if (!l.length) return esito;
  await salvaProgetto(p.id, { documenti: voci });
  await leggi();
  return esito;
}
export async function togli(chiavi) {
  const p = attivo(), prima = Object.fromEntries(chiavi.map(k => [k, p.documenti[k]]));
  await salvaProgetto(p.id, { documenti: Object.fromEntries(chiavi.map(k => [k, null])) });
  await leggi();
  return async () => { await salvaProgetto(p.id, { documenti: prima }); await leggi(); };
}
/** Cerca i documenti spostati dal loro contenuto, nelle cartelle date. Restituisce quanti ne ha ritrovati. */
export async function ritrova(cartelle, profonda) {
  const p = attivo(), via = documenti().filter(d => manca.has(d.path) && d.sha256);
  if (!p || !via.length || !cartelle.length) return 0;
  const r = await invoke("find_docs", { mancanti: via.map(d => ({ chiave: d.k, path: d.path, sha256: d.sha256, peso: d.peso ?? 0 })), cartelle, profonda });
  const voci = Object.fromEntries(Object.entries(r).map(([k, path]) => [k, { path, nome: path.split(/[\\/]/).pop() }]));
  if (!Object.keys(voci).length) return 0;
  await salvaProgetto(p.id, { documenti: voci });
  await leggi();
  return Object.keys(voci).length;
}
export const cartelle = () => [...new Set(documenti().map(d => d.path.replace(/[\\/][^\\/]*$/, "")))];

/** Copia un progetto; con `evidenze`, anche le evidenze, con identificativi nuovi e gli stessi legami tra idee e passaggi. */
export async function duplica(id, nome, evidenze) {
  const { id: _, creato: __, codifiche: ___, congelate: ____, visti: _____, osservatori: ______, registro: _______, ...p } = progetti.get(id), vecchio = progetti.get(id), chiave = chiaveCodifica(vecchio, codice(vecchio)), tieni = sua(vecchio, codice(vecchio)), nuovo = nuovoId("pr"), ora = new Date().toISOString();
  const docs = Object.fromEntries(Object.values(p.documenti ?? {}).map(d => [nuovoId("pd"), evidenze ? d : { ...d, aperto: null }]));
  const l = Object.values(docs), modifiche = [];
  if (evidenze && l.length) {
    const idee = new Map(), nuova = i => { if (!idee.has(i)) idee.set(i, nuovoId("it")); return idee.get(i); };
    (await invoke("read_research", { paths: l.map(d => d.path) })).forEach((x, i) => {
      if (x.errore) throw x.errore;
      const sue = Object.values(x.dati.evidenze ?? {}).filter(tieni), stato = x.dati.codifica?.[chiave];
      if (!sue.length && !stato) return;
      const usate = new Set(sue.flatMap(e => e.idee));
      modifiche.push([l[i].path, { evidenze: Object.fromEntries(sue.map(e => [nuovoId("ev"), { ...e, progetto: nuovo, idee: e.idee.map(nuova) }])), idee: Object.fromEntries([...usate].map(i => [nuova(i), x.dati.idee?.[i] ?? { creata: ora }])), ...stato && { codifica: { [chiaveCodifica({ ...vecchio, id: nuovo }, codice(vecchio))]: stato } } }]);
    });
    if (modifiche.length) await invoke("update_research", { modifiche });
  }
  await salvaProgetto(nuovo, { ...p, nome, creato: ora, documenti: docs });
  await scegli(nuovo);
}

// ------------------------------------------------------------ codifica indipendente
/** Quante evidenze del progetto non sono di `chi`: { senza: non firmate, altre: di altri o di un'AI }. */
export function firme(p, chi) {
  const l = [...mondo.values()].flatMap(d => Object.values(d.evidenze ?? {})).filter(e => e.progetto === p.id);
  return { senza: l.filter(e => !e.ricercatore && !e.ai).length, altre: l.filter(e => e.ai || e.ricercatore && e.ricercatore !== chi).length };
}
/** Evidenze senza firma in una codifica indipendente: non le vede nessuno, finché chi codifica non le firma. */
export function senzaFirma() {
  const p = attivo();
  return p?.indipendente && codice(p) && !congelata(p) ? firme(p, codice(p)).senza : 0;
}
export const firma = () => passaggio(mondo, { id: attivo().id, ricercatore: codice(attivo()), indipendente: true, adotta: true });
/** Accende o spegne la codifica indipendente. Il registro del progetto lo ricorda, perché conta per il metodo. */
export async function indipendente(p, si, ricercatore, adotta) {
  await leggi();
  if (illeggibili.size) throw [...illeggibili.values()][0];
  const ops = passaggio(mondo, { id: p.id, ricercatore, indipendente: si, adotta });
  if (ops.length) await invoke("update_research", { modifiche: ops.map(o => [o.path, o.cambi]) });
  await salvaProgetto(p.id, { indipendente: si, ricercatore, registro: [...p.registro ?? [], { quando: new Date().toISOString(), chi: ricercatore, cosa: si ? "indipendente" : "condivisa" }] });
  await leggi();
}
