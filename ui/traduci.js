// Traduzione della selezione, sul PC, dentro la frase in cui si trova.
import { S, ricorda } from "./stato.js";
import { T, tr, LOC } from "./testi.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const nomi = new Intl.DisplayNames(LOC, { type: "language" });
export const lingua = l => nomi.of(l);
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

let worker, seq = 0; const attese = new Map(), caricati = new Map();
function chiama(cmd, a, transfer = []) {
  if (!worker) {
    worker = new Worker(new URL("./mt/worker.js", import.meta.url));
    worker.onmessage = ({ data: d }) => { const p = attese.get(d.id); attese.delete(d.id); "err" in d ? p.ko(Error(d.err)) : p.ok(d.ok); };
    worker.onerror = e => { for (const p of attese.values()) p.ko(Error(e.message || "Il motore di traduzione non si avvia")); attese.clear(); worker = null; caricati.clear(); };
  }
  return new Promise((ok, ko) => { const id = ++seq; attese.set(id, { ok, ko }); worker.postMessage({ id, cmd, ...a }, transfer); });
}

let catalogo;
const leggiCatalogo = () => catalogo ??= invoke("mt_catalog").catch(e => { catalogo = null; throw e; });
/** Direzioni da usare: quella diretta se esiste, altrimenti si passa dall'inglese. */
async function percorso(da, a) {
  const c = await leggiCatalogo(), f = (x, y) => c.find(p => p.da === x && p.a === y);
  const p = f(da, a) ? [f(da, a)] : [f(da, "en"), f("en", a)];
  if (p.some(x => !x)) throw Error(T`La traduzione da ${lingua(da)} a ${lingua(a)} non è disponibile.`);
  return p;
}
function carica(p) {
  const k = p.da + "_" + p.a;
  if (!caricati.has(k)) caricati.set(k, invoke("mt_read", { da: p.da, a: p.a }).then(b => {
    const dati = b instanceof ArrayBuffer ? b : new Uint8Array(b).buffer;
    return chiama("load", { da: p.da, a: p.a, dati }, [dati]);
  }).catch(e => { caricati.delete(k); throw e; }));
  return caricati.get(k);
}

// ---- dalla selezione alle frasi
const A = "\uE000", Z = "\uE001";
const ABBR = /(?:^|[\s(])(?:al|figg?|figs|eqs?|tabb?|refs?|vs|cfr?|e\.g|i\.e|pp?|pagg?|no|nr|n|dr|dott|prof|mr|mrs|st|ca|approx|cap|art|es|sig|vol|ed|eds)\.\s*$/i;
/** Ricompone le righe del PDF e restituisce le frasi toccate dalla selezione, con i segni A e Z. */
export function frasi(prima, testo, dopo) {
  const righe = (prima + A + testo + Z + dopo).split("\n"), max = Math.max(...righe.map(r => r.length));
  let t = "";
  righe.forEach((r, i) => {
    const s = righe[i + 1];
    t += r;
    if (s === undefined) return;
    if (/\p{L}[-\u00AD]$/u.test(r) && /^[\uE000\uE001]?\p{Ll}/u.test(s)) t = t.slice(0, -1);
    // Riga corta seguita da maiuscola: titolo o fine paragrafo, non la stessa frase.
    else t += r.length < .6 * max && /^[\uE000\uE001]?\p{Lu}/u.test(s) && !/[,;:]\s*$/.test(r) ? "\n\n" : " ";
  });
  const out = [];
  for (const par of t.split("\n\n")) {
    let acc = "";
    for (const { segment } of new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(par.replace(/\s+/g, " "))) {
      acc += segment;
      if (!ABBR.test(acc.replace(/[\uE000\uE001]/g, ""))) { out.push(acc); acc = ""; }
    }
    if (acc) out.push(acc);
  }
  const da = out.findIndex(f => f.includes(A)), a = out.findIndex(f => f.includes(Z));
  return out.slice(da, a + 1).map((f, i) => {
    const x = f.indexOf(A) + 1, y = f.indexOf(Z);
    return { prima: x ? f.slice(0, x - 1) : "", sel: f.slice(x, y < 0 ? undefined : y), dopo: y < 0 ? "" : f.slice(y + 1) };
  }).filter(f => f.sel.trim());
}

async function traduci(p, f) {
  await Promise.all(p.map(carica));
  const passi = p.map(x => x.da + "_" + x.a);
  const html = f.map(x => `${esc(x.prima)}<b>${esc(x.sel.trim())}</b>${/\s$/.test(x.sel) ? " " : ""}${esc(x.dopo)}`);
  const pezzi = (await chiama("translate", { passi, html })).map(h => {
    const nodi = [...new DOMParser().parseFromString(h, "text/html").body.childNodes], r = [];
    nodi.forEach((n, i) => {
      // Le parolette tra due parti segnate ("articoli di riviste in lingua") ne fanno parte.
      const w = n.textContent.trim().split(/\s+/), ponte = i && i < nodi.length - 1 && w.length <= 2 && w.every(x => /^[\p{L}'’]{0,3}$/u.test(x));
      const s = n.nodeName === "B" || !!ponte, l = r.at(-1);
      if (l?.b === s) l.t += n.textContent; else r.push({ b: s, t: n.textContent });
    });
    // Un "di" o "la" isolato, segnato lontano dal resto, è un errore di allineamento.
    const lungo = r.some(x => x.b && x.t.trim().length > 3);
    for (const x of r) if (x.b && lungo && x.t.trim().length <= 3) x.b = false;
    return r.filter(x => x.t);
  });
  let parole = pezzi.flatMap(r => r.filter(x => x.b && /[\p{L}\p{N}]/u.test(x.t)).map(x => x.t.trim())), sola = false;
  if (!parole.length) { // corrispondenza non trovata nella frase: traduzione della parola da sola, dichiarata
    parole = await chiama("translate", { passi, html: [esc(f.map(x => x.sel).join(" "))] }); sola = true;
    parole = parole.map(h => new DOMParser().parseFromString(h, "text/html").body.textContent);
  }
  const testo = parole.join(f.length > 1 ? " " : " … ");
  return { parole: p.at(-1).a === "it" ? testo.replace(/\b1o\b/g, "1º") : testo, sola };
}

// ---- riquadro
const el = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; };
const mb = b => (b / 1e6).toLocaleString(LOC, { maximumFractionDigits: 1 }) + " MB";
let giro = 0;
/** Mostra la traduzione in `box`. `dove`: { prima, testo, dopo }, `linguaDoc`: lingua generale del documento; `chiesta`: se non c'è nulla da tradurre si dice perché. */
export async function mostra(box, dove, linguaDoc, ridisponi, chiesta = false) {
  const g = ++giro, vivo = () => g === giro;
  let titolo = T`Lingue…`;
  const testa = () => {
    const t = el("div", "testa"), b = el("button", "", titolo);
    b.title = T`Cambia lingua`; b.onclick = impostazioni;
    t.append(el("b", "", T`Traduzione`), b);
    return t;
  };
  const metti = (...x) => { if (vivo()) { box.replaceChildren(testa(), ...x); ridisponi(); } };
  box.replaceChildren();
  if (!S.trad.on || !dove?.testo?.trim()) return;
  try {
    const a = S.trad.a;
    const da = S.trad.da !== "auto" ? S.trad.da
      : await invoke("detect_lang", { testo: [dove.prima, dove.testo, dove.dopo].join(" ") }) ?? await linguaDoc();
    if (!da) return metti(el("div", "nota", T`Non riconosco la lingua del documento: sceglila da «Lingue…».`));
    if (da === a) return chiesta ? metti(el("div", "nota", T`Questo testo è già in ${lingua(a)}. Per tradurlo in un'altra lingua sceglila da «Lingue…».`)) : undefined;
    titolo = `${lingua(da)} → ${lingua(a)}`;
    const p = await percorso(da, a), mancano = p.filter(x => !x.pronta);
    if (mancano.length) {
      const b = el("button", "primary", T`Scarica ${titolo} (${mb(mancano.reduce((s, x) => s + x.byte, 0))})`);
      b.onclick = async () => {
        b.disabled = true; b.textContent = T`Scarico…`;
        try {
          for (const x of mancano) { await invoke("mt_install", { da: x.da, a: x.a }); x.pronta = true; }
          if (vivo()) mostra(box, dove, linguaDoc, ridisponi, chiesta);
        } catch (e) { metti(el("div", "warn", tr(e)), b); b.disabled = false; b.textContent = T`Riprova`; }
      };
      return metti(el("div", "nota", T`Serve il traduttore di Mozilla, una volta sola. Poi funziona senza rete: i testi restano sul PC.`), b);
    }
    const lento = setTimeout(() => metti(el("div", "nota", T`Traduco…`)), 250);
    const r = await traduci(p, frasi(dove.prima, dove.testo, dove.dopo)).finally(() => clearTimeout(lento));
    const cima = el("div", "parole", r.parole);
    cima.title = T`Clic per copiare`; cima.onclick = () => { navigator.clipboard.writeText(r.parole); cima.classList.add("copiato"); };
    metti(cima, ...(r.sola ? [el("div", "nota", T`Tradotto da solo, senza il contesto della frase.`)] : []));
  } catch (e) { metti(el("div", "warn", tr(e))); }
}

let dopoCambio = () => {};
export function suCambio(f) { dopoCambio = f; }
function disegna() { $("trad").setAttribute("aria-pressed", S.trad.on); }
export async function impostazioni() {
  const riempi = c => {
    const opz = (s, v, l) => { const o = el("option", "", l); o.value = v; s.append(o); };
    const ord = l => [...new Set(l)].sort((x, y) => lingua(x).localeCompare(lingua(y), LOC));
    $("tra").replaceChildren(); $("trda").replaceChildren(); opz($("trda"), "auto", T`Riconosci da sola`);
    for (const l of ord([S.trad.a, "en", ...c.map(p => p.a)])) opz($("tra"), l, lingua(l));
    for (const l of ord(["en", ...(S.trad.da !== "auto" ? [S.trad.da] : []), ...c.map(p => p.da)])) opz($("trda"), l, lingua(l));
    $("tra").value = S.trad.a; $("trda").value = S.trad.da;
  };
  riempi([]); $("trerr").textContent = ""; $("tradset").showModal();
  try { riempi(await leggiCatalogo()); } catch (e) { $("trerr").textContent = tr(e); }
}
export function attiva(on = !S.trad.on) {
  S.trad.on = on; ricorda(); disegna();
  if (on && !S.trad.scelta) impostazioni(); else dopoCambio();
}
$("tradset").onclose = () => { S.trad.a = $("tra").value || S.trad.a; S.trad.da = $("trda").value || "auto"; S.trad.scelta = true; ricorda(); dopoCambio(); };
// Un clic nel riquadro non toglie il cursore dalla nota in scrittura.
$("trads").addEventListener("mousedown", e => e.preventDefault());
$("trad").onclick = () => attiva();
$("trad").oncontextmenu = impostazioni;
$("trset").onclick = impostazioni;
disegna();
