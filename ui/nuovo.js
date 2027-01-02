// La creazione guidata di un progetto: una domanda per volta, in una scheda sua. Ciò che si è scritto resta anche chiudendo Postilla.
import { S, ricorda } from "./stato.js";
import { T, tr, LOC } from "./testi.js";
import { APPLE, MAC, WEB, comando } from "./sistema.js";
import { consenti } from "./accesso.js";
import { copiaSchema, MODELLI, nuovoId, schemaIniziale, codiceDi, erroreSchema, TINTE } from "./evidenze.js";
import * as archivio from "./archivio.js";
import * as pagine from "./pagine.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const conta = (n, uno, tanti) => n === 1 ? uno : tanti;
const bottone = (testo, f, cls = "bordo") => { const b = crea("button", cls, testo); b.onclick = f; return b; };
const nomeDi = path => path.split(/[\\/]/).pop(), cartellaDi = path => WEB ? "" : path.replace(/[\\/][^\\/]*$/, "");
const PASSI = [T`Nome`, T`Documenti`, T`Chi codifica`, T`Categorie`, T`Pronto`];
let q, creando = false;

/** La bozza: { passo, nome, descrizione, documenti: [{ path, nome, si }], piu, codice, schema, modello }. */
const B = () => S.bozzaProgetto ??= { passo: 0, nome: "", descrizione: "", documenti: [], piu: false, codice: archivio.R().ricercatore, schema: schemaIniziale(), modello: 0 };
const scelti = () => B().documenti.filter(d => d.si);
export function apri() { pagine.mostra("nuovop"); disegna(); $("npcorpo").querySelector("input, button")?.focus(); }

/** Che cosa manca per andare avanti da un passo; "" se va bene. */
function manca(passo) {
  const b = B();
  if (passo === 0 && !b.nome.trim()) return T`Scrivi un nome per il progetto.`;
  if (passo === 2 && b.piu && !b.codice.trim()) return T`Scrivi il tuo codice, per esempio R1.`;
  if (passo === 3) { if (!b.schema.categorie.length) return T`Serve almeno una categoria.`; const no = erroreSchema(pulite()); if (no) return tr(no[1]); }
  return "";
}
const pulite = () => B().schema.categorie.map(c => ({ ...c, nome: c.nome.trim(), codice: c.codice || codiceDi(c.nome) }));
function vai(passo) {
  if (creando) return;
  for (let i = 0; i < passo; i++) { const no = manca(i); if (no) { B().passo = i; disegna(); return dillo(no); } }
  B().passo = passo; ricorda(); disegna(); $("npcorpo").scrollTop = 0;
  $("npcorpo").querySelector("input:not([type=checkbox], [type=radio]), .scelta input:checked, button")?.focus({ preventScroll: true });
}
function dillo(no) { const e = $("npcorpo").querySelector(".errore"); if (e) e.textContent = no; $("npcorpo").querySelector(".serve")?.focus(); }

export function disegna() {
  if (pagine.aperta() !== "nuovop") return;
  const b = B(), ultimo = b.passo === PASSI.length - 1;
  $("npassi").replaceChildren(...PASSI.map((n, i) => { const li = crea("li"), x = bottone(n, () => vai(i), ""); x.disabled = creando; if (i === b.passo) x.setAttribute("aria-current", "step"); if (i < b.passo) li.className = "fatto"; li.append(x); return li; }));
  const c = crea("div", "domanda"); c.append(...[passoNome, passoDocumenti, passoChi, passoCategorie, passoPronto][b.passo](b), crea("p", "errore warn")); c.lastChild.setAttribute("role", "alert");
  $("npcorpo").replaceChildren(c);
  $("npindietro").hidden = !b.passo; $("npindietro").disabled = $("npavanti").disabled = creando; $("npavanti").textContent = ultimo ? creando ? T`Creo il progetto…` : T`Crea il progetto` : T`Avanti`;
}
function riga(titolo, k, attr = {}, tag = "input") {
  const l = crea("label", "riga", titolo + " "), x = crea(tag); Object.assign(x, { autocomplete: "off", ...attr }); x.value = B()[k] ?? "";
  x.oninput = () => { B()[k] = x.value; ricorda(); $("npcorpo").querySelector(".errore").textContent = ""; };
  l.append(x); return l;
}
const passoNome = () => [crea("h2", "", T`Come si chiama il tuo progetto?`), crea("p", "", T`Un progetto riunisce i documenti che codifichi con le stesse categorie, e una sola tabella con tutto ciò che hai trovato.`),
  riga(T`Nome`, "nome", { maxLength: 120, className: "serve", placeholder: T`Per esempio: Revisione della letteratura` }), riga(T`Descrizione (facoltativa)`, "descrizione", { rows: 2 }, "textarea")];

// ------------------------------------------------------------ documenti
function metti(l) {
  const b = B(), ci = new Set(b.documenti.map(d => archivio.uguale(d.path)));
  for (const d of l) if (!ci.has(archivio.uguale(d.path))) { ci.add(archivio.uguale(d.path)); b.documenti.push({ path: d.path, nome: d.nome ?? nomeDi(d.path), si: true }); }
  ricorda(); disegna();
}
const prova = f => async (...a) => { try { return await f(...a); } catch (e) { q.toast(e, { err: true }); } };
async function prendi(paths) { paths = paths.filter(f => !/\.postilla(-ricerca|-codifica)?$/i.test(f)); if (paths.length && await consenti(paths)) metti(paths.map(path => ({ path }))); }
export function ricevi(paths) { if (creando) return true; B().passo = 1; prova(prendi)(paths); return true; }
function passoDocumenti(b) {
  const azioni = crea("div", "azioni"), l = crea("ul", "elenco"), n = scelti().length;
  azioni.append(bottone(T`Scegli i file…`, prova(async () => prendi(await invoke("pick_files"))), b.documenti.length ? "bordo" : "primary"));
  if (!WEB) azioni.append(bottone(T`Scegli una cartella…`, prova(async () => { const c = await invoke("pick_folder"); if (!c) return; const f = await invoke("folder_docs", { cartella: c }); if (!f.length) return q.toast(MAC ? "In questa cartella non ci sono PDF" : "In questa cartella non ci sono PDF o Word", { err: true }); await prendi(f); })));
  if (S.schede.length) azioni.append(bottone(conta(S.schede.length, T`Prendi quello aperto`, T`Prendi i ${S.schede.length} aperti`), () => metti(S.schede)));
  l.append(...b.documenti.map(d => {
    const li = crea("li"), x = crea("label"), s = crea("input"), t = crea("span", "", d.nome), via = bottone("✕", () => { b.documenti = b.documenti.filter(y => y !== d); ricorda(); disegna(); }, "via"); s.type = "checkbox"; s.checked = d.si;
    s.onchange = () => { d.si = s.checked; ricorda(); quanti.textContent = frase(); }; if (cartellaDi(d.path)) t.append(crea("small", "", cartellaDi(d.path)));
    via.setAttribute("aria-label", T`Togli ${d.nome}`); via.title = T`Togli dall'elenco`; x.append(s, t); li.append(x, via); return li;
  }));
  const frase = () => { const n = scelti().length; return n ? conta(n, T`1 documento scelto`, T`${n} documenti scelti`) : T`Puoi anche andare avanti e aggiungerli dopo.`; }, quanti = crea("p", "hint", frase());
  return [crea("h2", "", T`Quali documenti vuoi codificare?`), crea("p", "", T`Uno solo o quanti ne vuoi. Restano dove sono: il progetto ricorda soltanto quali sono.`), azioni, ...b.documenti.length ? [l] : [], quanti];
}

// ------------------------------------------------------------ chi codifica
function scelta(nome, gruppo, si, f, testo, sotto) {
  const l = crea("label", "scelta"), x = crea("input"), t = crea("span"); x.type = "radio"; x.name = gruppo; x.checked = si; x.onchange = f;
  t.append(crea("b", "", nome), crea("small", "", testo), ...sotto ? [crea("small", "sotto", sotto)] : []); l.append(x, t); return l;
}
function passoChi(b) {
  const set = piu => () => { b.piu = piu; ricorda(); disegna(); $("npcorpo").querySelector(piu ? ".serve" : ".scelta input:checked").focus(); };
  return [crea("h2", "", T`Chi codifica?`),
    scelta(T`Solo io`, "npchi", !b.piu, set(false), T`Cominci subito. Potrai coinvolgere altri anche più avanti.`),
    scelta(T`Più persone, in modo indipendente`, "npchi", b.piu, set(true), T`Ognuno codifica gli stessi documenti senza vedere il lavoro degli altri. Alla fine Postilla confronta le codifiche e calcola quanto siete d'accordo.`),
    ...b.piu ? [riga(T`Il tuo codice`, "codice", { maxLength: 40, className: "serve corto", placeholder: "R1", spellcheck: false }), crea("p", "hint", T`Ogni ricercatore ha il suo, diverso da quello degli altri: R1, R2, R3. Creato il progetto, da «Altro» salvi la copia da dare agli altri.`)] : []];
}

// ------------------------------------------------------------ categorie
/** I modelli veri: quelli di Postilla, le categorie che uno si è fatto prima e i modelli salvati, e uno vuoto. */
function offerti() {
  const r = archivio.R(), uso = r.schema, solito = MODELLI.some(m => m[1].length === uso?.categorie.length && m[1].every((c, i) => c[0] === uso.categorie[i].nome));
  return [...MODELLI.map(m => [m[0], () => schemaIniziale(m)]), ...uso?.categorie.length && !solito ? [[T`Quelle che ho usato finora`, () => copiaSchema(uso)]] : [], ...(r.modelli ?? []).map(m => [m.nome, () => copiaSchema(m)]), [T`Le mie categorie`, () => schemaIniziale([T`Le mie categorie`, []])]];
}
function passoCategorie(b) {
  const l = offerti(), chips = crea("div", "chips"), gruppo = crea("div", "scelte"); gruppo.setAttribute("role", "radiogroup"); gruppo.setAttribute("aria-label", T`Categorie di partenza`);
  gruppo.append(...l.map(([nome, fa], i) => { const s = fa(); return scelta(nome, "npmod", b.modello === i, () => { b.modello = i; b.schema = s; ricorda(); disegna(); $("npcorpo").querySelectorAll("[name=npmod]")[i].focus(); }, s.categorie.length ? s.categorie.map(c => c.nome).join(", ") : T`Parti da zero e scrivi le tue.`); }));
  const disegnaChip = nuova => {
    chips.replaceChildren(...b.schema.categorie.map((c, i) => {
      const x = crea("span", "cat"), n = crea("input"), via = bottone("✕", () => { b.schema.categorie.splice(i, 1); ricorda(); disegnaChip(); }, "via");
      x.style.setProperty("--c", c.colore); n.value = c.nome; n.maxLength = 60; n.size = Math.max(6, c.nome.length); n.setAttribute("aria-label", T`Nome della categoria`); n.spellcheck = false;
      n.oninput = () => { c.nome = n.value; c.codice = codiceDi(n.value); n.size = Math.max(6, n.value.length); ricorda(); $("npcorpo").querySelector(".errore").textContent = ""; };
      n.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); e.stopPropagation(); aggiungi(); } };
      via.setAttribute("aria-label", T`Togli ${c.nome}`); x.append(n, via); return x;
    }), bottone(T`+ Aggiungi`, aggiungi, "bordo piu"));
    if (nuova) chips.querySelectorAll(".cat input")[b.schema.categorie.length - 1].focus();
  };
  const aggiungi = () => { const usate = new Set(b.schema.categorie.map(c => c.colore)); b.schema.categorie.push({ id: nuovoId("ca"), nome: "", codice: "", definizione: "", colore: TINTE.find(t => !usate.has(t)) ?? TINTE[b.schema.categorie.length % TINTE.length], tasto: "" }); disegnaChip(true); };
  disegnaChip();
  return [crea("h2", "", T`Che cosa cerchi nei documenti?`), crea("p", "", T`Ogni passaggio che salvi avrà una di queste categorie. Parti da un modello e cambialo come vuoi: si può fare anche dopo.`), gruppo, crea("h3", "", T`Le categorie del progetto`), chips];
}

// ------------------------------------------------------------ fine
function passoPronto(b) {
  const n = scelti().length, dl = crea("dl"), voce = (t, d, passo) => { const x = crea("dd", "", d); x.append(" ", bottone(T`Cambia`, () => vai(passo), "")); dl.append(crea("dt", "", t), x); };
  voce(PASSI[0], b.nome.trim(), 0); voce(PASSI[1], n ? conta(n, T`1 documento`, T`${n.toLocaleString(LOC)} documenti`) : T`Nessuno, per adesso`, 1);
  voce(PASSI[2], b.piu ? T`Più persone, in modo indipendente; tu sei ${b.codice.trim()}` : T`Solo io`, 2); voce(PASSI[3], b.schema.categorie.map(c => c.nome.trim()).join(", "), 3);
  return [crea("h2", "", T`Tutto pronto`), dl, crea("p", "", T`Dopo si apre la scheda del progetto, con i documenti e il prossimo passo da fare.`)];
}
async function fai() {
  const b = B(); for (let i = 0; i < 4; i++) { const no = manca(i); if (no) { b.passo = i; disegna(); return dillo(no); } }
  creando = true; disegna();
  let p = null;
  try {
    const codice = b.piu ? b.codice.trim() : ""; if (codice) { archivio.R().ricercatore ||= codice; ricorda(); }
    p = await archivio.crea({ nome: b.nome.trim(), descrizione: b.descrizione.trim(), ricercatore: codice, schema: { ...b.schema, categorie: pulite() } });
    if (b.piu) await archivio.indipendente(archivio.attivo(), true, codice, false);
    const r = scelti().length ? await archivio.aggiungi(scelti().map(d => d.path)) : { errori: [], doppi: 0 };
    if (r.errori.length || r.doppi) q.toast([r.doppi && conta(r.doppi, T`1 documento ha lo stesso contenuto di un altro: è entrato una volta sola`, T`${r.doppi} documenti hanno lo stesso contenuto di altri: sono entrati una volta sola`), r.errori.length && T`Non aggiunti: ${r.errori.slice(0, 5).join("; ")}`].filter(Boolean).join("\n"), { err: !!r.errori.length });
  } catch (e) { q.toast(e, { err: true }); }
  creando = false;
  if (!p) return disegna(); // non è nato: la bozza resta
  S.bozzaProgetto = null; ricorda(); q.fatto(p.id);
}
export function tasto(e) {
  if (document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase(), scrive = e.target.closest?.("input:not([type=checkbox], [type=radio]), textarea"), ctrl = comando(e);
  if (k === "escape") { if (scrive) e.target.blur(); else pagine.chiudi(); return e.preventDefault(); }
  if (k === "enter" && !e.isComposing && e.target.matches("input")) { e.preventDefault(); return $("npavanti").click(); }
  if (ctrl && !(APPLE && k === "h" && !e.shiftKey) && "fohkwstpr,".includes(k) || /^f[357]$/.test(k)) e.preventDefault();
}
export function avvia(contesto) {
  q = contesto;
  $("npindietro").onclick = () => vai(B().passo - 1);
  $("npavanti").onclick = () => { if (B().passo === PASSI.length - 1) return fai(); const no = manca(B().passo); if (no) dillo(no); else vai(B().passo + 1); };
}
