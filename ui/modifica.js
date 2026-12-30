// Modalità Modifica: si tocca un paragrafo e lo si riscrive sul posto.
// I motori sono modifica-pdf.js e modifica-word.js; qui ci sono il riquadro, il salvataggio e l'annullamento.
import { apri as apriPdf, indice } from "./modifica-pdf.js";
import { apri as apriWord } from "./modifica-word.js";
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
  $("modb").setAttribute("aria-pressed", si);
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
  const bl = motore.pdf.blocchi(t.p).filter(b => b.testo.trim() && t.x > b.x1 - 6 && t.x < b.x2 + 6 && t.y > b.y1 - 2 && t.y < b.y2 + 2);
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
    w = motore.word.trova(testo, vicini(n - 2, n), vicini(n + 1, n + 3), i);
    if (!w) return q.toast("Non trovo questo testo nel file Word: può essere una casella di testo o un sommario. Cambialo da Word.", { err: true });
    k = w.at + (k - i); i = w.at; testo = w.testo;
  } else if (!b.modificabile) return q.toast("Questo testo non si può modificare: il PDF non dice a quali lettere corrispondono i segni, o è una scansione.", { err: true });
  getSelection().removeAllRanges(); mostra(null); sotto = null;
  aperto = { p: t.p, b, w, testo };
  const r = $("riscrivi"), x = $("nuovotesto");
  x.value = testo; r.hidden = false; $("rerr").textContent = "";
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
  if (testo !== t.testo) q.toast("Modifica scartata", { button: "Recupera", run: () => { if (accesa && motore?.pdf.blocchi(t.p).includes(t.b)) { aperto = t; $("riscrivi").hidden = false; document.body.classList.add("riscrive"); $("nuovotesto").value = testo; colloca(); $("nuovotesto").focus({ preventScroll: true }); } } });
}

/** Scrive un contenuto nel documento aperto e lo ricarica. */
async function scrivi(dati, dopo) {
  const d = q.doc(), nuova = await invoke("write_doc", { path: d.path, impronta: d.impronta, dati: WEB ? dati : await base64(dati) });
  await dopo?.(nuova);
  await q.riapri(d.path);
  return nuova;
}
/** Salva il paragrafo cambiato. Se non riesce, il testo resta nel riquadro. */
export function applica() {
  if (!aperto) return applico ?? Promise.resolve(true);
  return applico ??= (async () => {
    const t = aperto, nuovo = $("nuovotesto").value, d = q.doc();
    $("rerr").textContent = "";
    if (nuovo.trim() === t.testo.trim()) { chiudi(); return true; }
    try {
      const m = await prepara(), prima = m.originale;
      let dati;
      if (t.w) dati = await m.word.riscrivi(t.w, nuovo);
      else dati = m.pdf.riscrivi(t.p, t.b.id, nuovo) ? await m.pdf.salva() : null;
      if (!dati) { chiudi(); return true; }
      if (!versionati.has(d.path)) {
        await invoke("save_version", { path: d.path, quando: q.locale(new Date()), posizione: q.where(), motivo: "prima di modificare il testo" });
        versionati.add(d.path);
      }
      chiudi(); motore = null;
      await scrivi(dati, nuova => { tieni(d.impronta, prima); tieni(nuova, dati); q.record({ k: "testo", da: d.impronta, a: nuova }); });
      if (accesa) await prepara();
      return true;
    } catch (e) {
      motore = null; // il motore può essere rimasto a metà
      if (!aperto && q.doc() === d) { aperto = t; $("riscrivi").hidden = false; document.body.classList.add("riscrive"); colloca(); }
      if (aperto) { $("rerr").textContent = e?.message ?? String(e); $("nuovotesto").focus({ preventScroll: true }); } else q.toast(e, { err: true });
      prepara().then(m => { if (aperto === t && !t.w) aperto.b = m.pdf.blocchi(t.p)[t.b.id] ?? t.b; }).catch(() => {});
      return false;
    }
  })().finally(() => { applico = null; });
}
/** Annulla o ripete una modifica al testo; `false` se quel contenuto non è più in memoria. */
export async function ripristina(impronta) {
  const b = byte.get(impronta);
  if (!b) return false;
  motore = null;
  await scrivi(b);
  if (accesa) await prepara().catch(() => {});
  return true;
}
/** Il documento a schermo è cambiato: con un altro documento la modalità si spegne. */
export function cambiato(altro) {
  sotto = null; mostra(null);
  if (altro) { motore = null; if (aperto) chiudi(); if (accesa) { accesa = false; document.body.classList.remove("modifica"); $("modb").setAttribute("aria-pressed", false); } }
}

export function avvia(contesto) {
  q = contesto;
  const x = $("nuovotesto");
  $("modb").onclick = () => usa(!accesa);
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
