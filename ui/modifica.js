// Modalità Modifica: si tocca un paragrafo e lo si riscrive sul posto.
// I motori sono modifica-pdf.js e modifica-word.js; qui ci sono il riquadro, il salvataggio e l'annullamento.
import { apri as apriPdf, indice, formula } from "./modifica-pdf.js";
import { apri as apriWord, norma } from "./modifica-word.js";
import { differenze } from "./confronto.js";
import { T, tr } from "./testi.js";
import { oneLine } from "./testo.js";
const { invoke } = window.__TAURI__.core;
const WEB = !!window.__TAURI__.web;
const $ = id => document.getElementById(id);

let q;                  // ciò che serve dal resto dell'app: vedi avvia()
let accesa = false, motore = null, aperto = null, applico = null, sotto = null;
const byte = new Map(); // impronta -> contenuto, per annullare
const versionati = new Set(); // documenti di cui si è già salvata una versione prima di toccarli
export const attiva = () => accesa;
export const inCorso = () => !!aperto;

const base64 = b => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1)); r.onerror = () => ko(r.error); r.readAsDataURL(new Blob([b])); });
function tieni(impronta, b) {
  byte.delete(impronta); byte.set(impronta, b);
  let tot = 0;
  for (const [k, v] of [...byte].reverse()) if ((tot += v.length) > 2e8 && k !== impronta) byte.delete(k);
}

async function prepara() {
  const d = q.doc();
  if (motore?.impronta === d.impronta) return motore;
  const word = /\.docx$/i.test(d.path);
  if (!word && !/\.pdf$/i.test(d.path)) throw Error("Si modificano i PDF e i file .docx: salva questo documento da Word come .docx.");
  const pagine = new Uint8Array(await invoke("read_pdf", { path: d.path, impronta: d.impronta }));
  const m = { impronta: d.impronta, pdf: await apriPdf(pagine) };
  if (word) { m.originale = new Uint8Array(await invoke("read_doc", { path: d.path })); m.word = await apriWord(m.originale); }
  else { m.originale = pagine; if (m.pdf.firmato) throw Error("Questo PDF ha una firma digitale: modificarlo la annullerebbe."); }
  return motore = m;
}

export async function usa(si) {
  if (si === accesa) return;
  if (si) {
    if (!q.doc() || !(await q.commit())) return;
    try { await prepara(); } catch (e) { return q.toast(e, { err: true }); }
    q.toast(q.tocco() ? "Tocca un paragrafo per riscriverlo" : "Clicca un paragrafo, o seleziona le parole da cambiare");
  } else if (!(await applica())) return;
  accesa = si; mostra(null);
  document.body.classList.toggle("modifica", si);
  q.disegnaModi();
}

/** Punto della finestra -> pagina e coordinate del PDF. */
function punto(x, y) {
  const div = [...$("viewer").querySelectorAll(".page")].find(p => { const r = p.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
  if (!div) return null;
  const v = q.viewer.getPageView(+div.dataset.pageNumber - 1), r = v.div.getBoundingClientRect();
  const [a, b] = v.viewport.convertToPdfPoint(x - r.left, y - r.top);
  return { p: v.id, x: a, y: b, v };
}
function blocco(t) {
  if (!t || motore?.impronta !== q.doc()?.impronta) return null;
  const tutti = motore.pdf.blocchi(t.p).filter(b => b.testo.trim());
  let bl = tutti.filter(b => t.x > b.x1 - 6 && t.x < b.x2 + 6 && t.y > b.y1 - 2 && t.y < b.y2 + 2);
  if (!bl.length) bl = tutti.filter(({ cella: c }) => c && t.x > c.x1 && t.x < c.x2 && t.y > c.y1 && t.y < c.y2);
  return bl.sort((a, b) => (a.x2 - a.x1) * (a.y2 - a.y1) - (b.x2 - b.x1) * (b.y2 - b.y1))[0] ?? null;
}
/** Rettangolo del paragrafo dentro il contenitore che scorre. */
function rett(p, b) {
  const s = q.pageBox(p), [x1, y1, x2, y2] = q.toView(s.v.viewport, [b.x1, b.y1, b.x2, b.y2]);
  return { x: s.x + Math.min(x1, x2), y: s.y + Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
}
function mostra(t, b) {
  const c = $("contorno");
  c.hidden = !b; $("container").classList.toggle("sutesto", !!b);
  if (b) { const r = rett(t.p, b); c.style.cssText = `left:${r.x - 5}px;top:${r.y - 3}px;width:${r.w + 10}px;height:${r.h + 6}px`; }
}
export function passa(e) {
  if (!accesa || aperto || e.buttons) return;
  const t = e.target.closest?.(".page") ? punto(e.clientX, e.clientY) : null, b = blocco(t);
  if (b !== sotto) { sotto = b; mostra(t, b); }
}

/** Apre il paragrafo toccato. Con un trascinamento le parole attraversate sono già selezionate. */
export async function tocca(da, a) {
  if (applico) return;
  try { await prepara(); } catch (e) { return q.toast(e, { err: true }); }
  const t = punto(da.x, da.y), b = blocco(t), u = punto(a.x, a.y);
  if (!b) { if (t && !motore.pdf.blocchi(t.p).length) q.toast("In questa pagina non c'è testo modificabile: forse è una scansione."); return; }
  let i = indice(b, t.x, t.y), k = u?.p === t.p && Math.hypot(da.x - a.x, da.y - a.y) > 6 ? indice(b, u.x, u.y) : i;
  if (k < i) [i, k] = [k, i];
  let testo = b.testo.trimEnd(), w = null;
  if (motore.word) {
    const tutti = motore.pdf.blocchi(t.p), n = tutti.indexOf(b), vicini = (x, y) => tutti.slice(Math.max(0, x), y).map(z => z.testo).join(" ");
    w = motore.word.trova(testo, vicini(n - 2, n), vicini(n + 1, n + 3), i, formula(tutti, b));
    if (!w) return q.toast(/^\s*(?:[•·▪◦‣–o]|\(?[\dA-Za-z]{1,4}[.)])\s*$/.test(testo) ? "I punti e i numeri degli elenchi li mette Word: clicca il testo accanto." : "Non trovo questo testo nel file Word: può essere un grafico o un elemento creato da Word. Cambialo da Word.", { err: true });
    k = w.at + (k - i); i = w.at; testo = w.testo;
  } else if (!b.modificabile) return q.toast("Questo testo non si può modificare: il PDF non dice a quali lettere corrispondono i segni, o è una scansione.", { err: true });
  getSelection().removeAllRanges(); mostra(null); sotto = null;
  aperto = { p: t.p, b, w, testo };
  const r = $("riscrivi"), x = $("nuovotesto");
  x.value = testo; r.hidden = false; $("rerr").textContent = "";
  $("rinfo").hidden = !w?.p.formula; $("rinfo").textContent = T`In una formula cambi lettere e numeri. I segni ^ _ √ / indicano esponenti, indici, radici e frazioni: lasciali dove sono.`;
  document.body.classList.add("riscrive");
  colloca();
  x.focus({ preventScroll: true }); x.setSelectionRange(Math.min(i, testo.length), Math.min(k, testo.length));
  const fondo = r.offsetTop + r.offsetHeight + 12 - (q.box.scrollTop + q.box.clientHeight);
  if (!q.stretto() && fondo > 0) q.box.scrollTop += fondo;
}
/** Il riquadro sta sopra il paragrafo, con la stessa grandezza delle lettere. */
export function colloca() {
  if (!aperto) return;
  const { b, p } = aperto, r = rett(p, b), k = q.pageBox(p).v.viewport.scale, x = $("nuovotesto"), s = b.stile;
  const sz = Math.max(13, b.sz * k), largo = Math.max(300, r.w + 34);
  x.style.cssText = `font-size:${sz}px;line-height:${Math.max(1.15, Math.min(1.6, b.passo / b.sz))};font-family:${s.fisso ? "Consolas, monospace" : s.grazie ? '"Times New Roman", Times, serif' : 'Arial, Helvetica, sans-serif'};font-weight:${s.grassetto ? 700 : 400};font-style:${s.corsivo ? "italic" : "normal"}`;
  $("riscrivi").style.cssText = q.stretto() ? "" : `left:${Math.max(6, Math.min(r.x - 16, q.box.scrollLeft + q.box.clientWidth - largo - 12))}px;top:${r.y - 12}px;width:${largo}px`;
}
function chiudi() {
  aperto = null; $("riscrivi").hidden = true; document.body.classList.remove("riscrive");
  q.box.focus({ preventScroll: true });
}
export function lascia() {
  if (!aperto || applico) return;
  const t = aperto, testo = $("nuovotesto").value;
  chiudi();
  if (testo !== t.testo) q.toast("Modifica scartata", { button: "Recupera", run: () => { if ((accesa || t.nota) && motore?.pdf.blocchi(t.p).includes(t.b)) { aperto = t; $("riscrivi").hidden = false; document.body.classList.add("riscrive"); $("nuovotesto").value = testo; colloca(); $("nuovotesto").focus({ preventScroll: true }); } } });
}

/** Scrive un contenuto nel documento aperto e lo ricarica. `mio`: l'ha cambiato l'utente, non una correzione dell'AI. */
async function scrivi(dati, mio, dopo) {
  const d = q.doc(), nuova = await invoke("write_doc", { path: d.path, impronta: d.impronta, dati: WEB ? dati : await base64(dati) });
  await dopo?.(nuova);
  await q.riapri(d.path, mio ? "io" : "");
  return nuova;
}
/** Prima di toccare un documento per la prima volta se ne salva una versione. */
async function versiona(d) {
  if (versionati.has(d.path)) return;
  await invoke("save_version", { path: d.path, quando: q.locale(new Date()), posizione: q.where(), motivo: "prima di modificare il testo" });
  versionati.add(d.path);
}
/**
 * Scrive il documento cambiato e lo aggiunge ad Annulla. `nota` è la nota che cambia insieme al testo; `torna` se la sua correzione esce dal testo
 * invece di entrarci. `mia` è la modifica fatta a mano: vedi mie.js.
 */
async function metti(d, prima, dati, nota, mia) {
  motore = null;
  await scrivi(dati, !nota || nota.torna, async nuova => {
    tieni(d.impronta, prima); tieni(nuova, dati);
    if (nota) await q.nota(nota.id, nota.dopo);
    q.record({ k: "testo", da: d.impronta, a: nuova, ...nota, ...mia && { mia } });
  });
  if (accesa) await prepara();
}

// ---------------------------------------------------------------- correzioni proposte dall'AI
const DA_SOLO = "Usa Modifica e scrivi tu la correzione.";
const L_ = /[\p{L}\p{N}]/u, TRATTO = /[-\u2010-\u2015\u2212]/;
/** Come cambia la nota quando la sua correzione entra nel testo. `originale` e `scritto` servono a mostrare che cosa è cambiato: vedi cambi.js. */
const risolta = (n, nuovo, vecchio) => ({ id: n.id, prima: { stato: n.stato, testo: n.testo, originale: n.originale ?? "", scritto: n.scritto ?? "" }, dopo: { stato: "risolta", testo: nuovo.trim() || n.testo, originale: n.originale || vecchio.trim() || n.testo, scritto: nuovo.trim() } });
/** Mette la risposta di una nota al posto del passaggio, tra `i` e `j` del paragrafo. */
export function innesta(tutto, i, j, nota, tolto = 0) {
  const vecchio = nota.testo.trim(), tra = /^(?:«[^«»]*»|“[^“”]*”|"[^"]*")$/;
  let r = nota.risposta.trim();
  if (/\n\s*\n/.test(r)) throw Error("La risposta ha più paragrafi. " + DA_SOLO);
  r = r.replace(/\s+/g, " ");
  if (tra.test(r) && !tra.test(vecchio)) r = r.slice(1, -1).trim(); // virgolette messe attorno alla proposta
  const voce = vecchio.slice(0, tolto).trim(); // il numero di un elenco Word lo mette da sé
  if (voce && r.startsWith(voce)) r = r.slice(voce.length).trimStart();
  // La ricerca non conta i trattini: se il passaggio comincia o finisce con uno, è dentro anche quello.
  if (TRATTO.test(vecchio.at(-1))) { const k = j + /^\s*/.exec(tutto.slice(j))[0].length; if (TRATTO.test(tutto[k] ?? "")) j = k + 1; }
  if (!tolto && TRATTO.test(vecchio[0])) { const k = tutto.slice(0, i).trimEnd().length - 1; if (TRATTO.test(tutto[k] ?? "")) i = k; }
  // Selezione a metà parola: se la proposta ha la parola intera, il pezzo rimasto fuori non si ripete; se l'ha cambiata non si indovina.
  const testa = L_.test(tutto[i] ?? "") ? /[\p{L}\p{N}]*$/u.exec(tutto.slice(0, i))[0] : "", coda = L_.test(tutto[j - 1] ?? "") ? /^[\p{L}\p{N}]*/u.exec(tutto.slice(j))[0] : "";
  const pezzo = tutto.slice(i, j), prima = /^[\p{L}\p{N}]*/u.exec(pezzo)[0], ultima = /[\p{L}\p{N}]*$/u.exec(pezzo)[0];
  const meta = Error("La nota comincia o finisce a metà di una parola, e la proposta la cambia. " + DA_SOLO);
  if (testa && (r.startsWith(testa + prima) || testa.length > 2 && r.startsWith(testa))) r = r.slice(testa.length);
  else if (testa && /^[\p{L}\p{N}]*/u.exec(r)[0] !== prima) throw meta;
  if (coda && (r.endsWith(ultima + coda) || coda.length > 2 && r.endsWith(coda))) r = r.slice(0, -coda.length);
  else if (coda && /[\p{L}\p{N}]*$/u.exec(r)[0] !== ultima) throw meta;
  if (/[.,;:!?]$/.test(r) && r.at(-1) === tutto[j] && pezzo.at(-1) !== r.at(-1)) r = r.slice(0, -1); // il punto c'è già
  // Spazi, tabulazioni e a capo che non cambiano restano quelli del documento.
  let nuovo = pezzo;
  for (const h of differenze(pezzo.replace(/\s/g, " "), r).reverse()) nuovo = nuovo.slice(0, h.da) + h.testo + nuovo.slice(h.a);
  return { tutto: tutto.slice(0, i) + nuovo + tutto.slice(j), nuovo, vecchio: pezzo };
}
/** Il punto di una pagina del PDF in cui sta il passaggio della nota: conta la posizione, non solo il testo. */
function passaggio(pdf, n) {
  const cerco = norma(n.testo).out, r = n.aree[0]?.rett[0];
  if (!cerco || !r) return null;
  const x = Math.min(r[0], r[2]), y = Math.min(r[1], r[3]);
  let meglio = null;
  for (const b of pdf.blocchi(n.pagina)) {
    const t = norma(b.testo);
    for (let k = t.out.indexOf(cerco); k >= 0; k = t.out.indexOf(cerco, k + 1)) {
      const g = b.car.findLast(c => c.at <= t.da[k] && c.g)?.g;
      const lontano = g ? Math.hypot(g.x - x, g.y - y) : Infinity;
      if (lontano < (meglio?.lontano ?? 3 * b.sz)) meglio = { b, i: t.da[k], j: t.fino(k + cerco.length - 1).fine, lontano };
    }
  }
  return meglio;
}
/** Il paragrafo in cui sta il passaggio della nota, con i suoi estremi `i` e `j`: nel PDF (`b`) e, per un Word, anche nel file (`w`). */
function trova(m, n) {
  const manca = Error("Non trovo con certezza questo passaggio dentro un solo paragrafo. " + DA_SOLO), v = n.impronta === q.doc().impronta || m.word ? passaggio(m.pdf, n) : null;
  if (m.word) {
    const w = m.word.trova(n.testo.trim(), n.prima, n.dopo);
    if (!w?.sicuro) throw manca;
    return { b: v?.b, w, testo: w.testo, i: w.at, j: w.fine, tolto: w.tolto };
  }
  if (!v) throw manca;
  return { b: v.b, testo: v.b.testo, i: v.i, j: v.j };
}
/** Come `correggi`, ma apre il paragrafo con la proposta già dentro: la risposta può essere una spiegazione, decide chi legge. */
export async function proponi(n) {
  if (applico || aperto) return;
  try {
    const t = trova(await prepara(), n);
    if (!t.b) throw Error("Non trovo con certezza questo passaggio dentro un solo paragrafo. " + DA_SOLO);
    let e = null, avviso = "";
    try { e = innesta(t.testo, t.i, t.j, n, t.tolto); } catch (x) { avviso = tr(x); }
    const x = $("nuovotesto"), testo = t.testo.trimEnd();
    getSelection().removeAllRanges(); mostra(null); sotto = null;
    aperto = { p: n.pagina, b: t.b, w: t.w, testo, nota: { n, da: t.i, coda: Math.max(0, testo.length - t.j) } };
    x.value = (e?.tutto ?? testo).trimEnd(); $("riscrivi").hidden = false; $("rerr").textContent = avviso;
    document.body.classList.add("riscrive"); colloca();
    x.focus({ preventScroll: true }); x.setSelectionRange(t.i, e ? t.i + e.nuovo.length : t.j);
    if (e) q.toast("Controlla la proposta: Invio la mette nel testo, Esc la lascia stare");
  } catch (e) { motore = null; q.toast(e, { err: true }); }
}
/** Mette nel testo la correzione proposta per una nota e la segna risolta. Restituisce true se il documento è cambiato. */
export const correggi = n => cambia(n, t => { const { tutto, nuovo, vecchio } = innesta(t.testo, t.i, t.j, n, t.tolto); return { tutto, nota: risolta(n, nuovo, vecchio) }; });
/** Toglie dal testo la correzione di una nota già applicata: torna ciò che c'era, e la nota si riapre con la sua proposta. */
export const ritira = n => cambia({ ...n, testo: n.scritto }, t => ({ tutto: scambia(t, n.scritto, oneLine(n.originale)),
  nota: { id: n.id, torna: true, prima: { stato: n.stato, testo: n.testo, originale: n.originale, scritto: n.scritto }, dopo: { stato: "aperta", testo: oneLine(n.originale), originale: "", scritto: "" } } }));
/** Rimette com'era un paragrafo cambiato a mano: vedi mie.js. */
export const rimetti = m => cambia({ ...m, testo: m.dopo, prima: m.su, dopo: m.giu }, t => ({ tutto: scambia(t, m.dopo, m.prima), mia: { p: m.pagina, su: m.su, giu: m.giu, prima: m.dopo, dopo: m.prima } }));
/** Il paragrafo con `vecchio` al posto di `testo`. La ricerca non conta i trattini: quelli all'inizio e alla fine di `testo` vanno via con lui. */
function scambia({ testo: tutto, i, j }, testo, vecchio) {
  if (norma(tutto).out === norma(testo).out) return vecchio;
  while (TRATTO.test(testo.trim().at(-1)) && TRATTO.test(tutto[j] ?? "")) j++;
  while (TRATTO.test(testo.trim()[0]) && TRATTO.test(tutto[i - 1] ?? "")) i--;
  return tutto.slice(0, i) + vecchio + tutto.slice(j);
}
/** Il contenuto con questa impronta si può rimettere identico, lettera per lettera? */
export const inMemoria = impronta => byte.has(impronta);
/** Riscrive il paragrafo in cui sta il passaggio di `n`. `fai(trovato)` dice il testo nuovo e che cosa ricordare. */
function cambia(n, fai) {
  if (applico || aperto) return Promise.resolve(false);
  return applico = (async () => {
    const d = q.doc();
    try {
      const m = await prepara(), prima = m.originale, t = trova(m, n), { tutto, nota, mia } = fai(t);
      const dati = t.w ? await m.word.riscrivi(t.w, tutto) : m.pdf.riscrivi(n.pagina, t.b.id, tutto) ? await m.pdf.salva() : null;
      if (!dati) throw Error("La correzione è uguale al testo che c'è già.");
      await versiona(d);
      await metti(d, prima, dati, nota, mia);
      return true;
    } catch (e) {
      motore = null; // il motore può essere rimasto a metà
      q.toast(e, { err: true });
      if (accesa) prepara().catch(() => {});
      return false;
    }
  })().finally(() => { applico = null; });
}

/** Salva il paragrafo cambiato. Se non riesce, il testo resta nel riquadro. */
export function applica() {
  if (!aperto) return applico ?? Promise.resolve(true);
  return applico ??= (async () => {
    const t = aperto, nuovo = $("nuovotesto").value, d = q.doc();
    $("rerr").textContent = "";
    if (nuovo.trim() === t.testo.trim()) { chiudi(); return true; }
    try {
      const m = await prepara(), prima = m.originale, tutti = m.pdf.blocchi(t.p), k = tutti.findIndex(b => b.id === t.b.id);
      const mia = { p: t.p, su: tutti[k - 1]?.testo.slice(-80) ?? "", giu: tutti[k + 1]?.testo.slice(0, 80) ?? "", prima: t.testo.trim(), dopo: nuovo.trim() };
      let dati;
      if (t.w) dati = await m.word.riscrivi(t.w, nuovo);
      else dati = m.pdf.riscrivi(t.p, t.b.id, nuovo) ? await m.pdf.salva() : null;
      if (!dati) { chiudi(); return true; }
      await versiona(d);
      chiudi();
      await metti(d, prima, dati, t.nota && risolta(t.nota.n, nuovo.slice(t.nota.da, Math.max(t.nota.da, nuovo.length - t.nota.coda)), t.testo.slice(t.nota.da, t.testo.length - t.nota.coda)), t.nota ? null : mia);
      if (t.nota) q.toast("Correzione applicata");
      return true;
    } catch (e) {
      motore = null; // il motore può essere rimasto a metà
      if (!aperto && q.doc() === d) { aperto = t; $("riscrivi").hidden = false; document.body.classList.add("riscrive"); colloca(); }
      if (aperto) { $("rerr").textContent = tr(e); $("nuovotesto").focus({ preventScroll: true }); } else q.toast(e, { err: true });
      prepara().then(m => { if (aperto === t && !t.w) aperto.b = m.pdf.blocchi(t.p)[t.b.id] ?? t.b; }).catch(() => {});
      return false;
    }
  })().finally(() => { applico = null; });
}
/**
 * Annulla o ripete una modifica al testo: riporta il documento da `ora` a `meta`. Restituisce "fatto", "perso" se quel
 * contenuto non è più in memoria, "cambiato" se nel frattempo il file è stato salvato da altri: riscriverlo cancellerebbe il loro lavoro.
 */
export async function ripristina(ora, meta, mio, dopo) {
  const b = byte.get(meta);
  if (!b) return "perso";
  if (q.doc().impronta !== ora) return "cambiato";
  motore = null;
  await scrivi(b, mio, dopo); // se il file è cambiato e non è ancora stato ricaricato, è write_doc a rifiutare
  if (accesa) await prepara().catch(() => {});
  return "fatto";
}
/** Il documento a schermo è cambiato: con un altro documento la modalità si spegne. */
export function cambiato(altro) {
  sotto = null; mostra(null);
  if (altro) { motore = null; if (aperto) chiudi(); if (accesa) { accesa = false; document.body.classList.remove("modifica"); q.disegnaModi(); } }
}

export function avvia(contesto) {
  q = contesto;
  const x = $("nuovotesto");
  $("rsi").onclick = () => applica(); $("rno").onclick = lascia;
  $("rvuota").onclick = () => { x.value = ""; x.focus(); };
  x.addEventListener("input", () => { $("rerr").textContent = ""; });
  x.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); applica(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); lascia(); }
  });
  q.box.addEventListener("mousemove", passa);
  q.box.addEventListener("mouseleave", () => { sotto = null; mostra(null); });
}
