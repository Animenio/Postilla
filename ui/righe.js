// Righe canoniche: la numerazione scientifica del documento.
// Nascono solo dalle coordinate scritte nel PDF, mai da ciò che appare sullo schermo: zoom, finestra, risoluzione
// e dispositivo non le cambiano. Se si cambia una regola qui sotto va cambiato anche METODO: i dati già raccolti
// dicono con quale metodo sono stati numerati.
import { legature, norm } from "./testo.js";
export const METODO = "postilla-righe/1";

const pulisci = s => legature(s).replace(/\s+/g, " ");
const punti = s => { let n = 0; for (const _ of s) n++; return n; }; // caratteri Unicode, come li contano Python e R

/** Raccoglie i pezzi sulla stessa linea di base. Comanda il testo più largo: apici e pedici restano nella sua riga, un capolettera non ne unisce due. */
function linee(pezzi) {
  const out = [];
  for (const p of [...pezzi].sort((a, b) => a.v - b.v || a.u - b.u)) {
    const l = out.at(-1);
    if (l && Math.abs(p.v - l.guida.v) < .45 * (p.w > l.guida.w ? p : l.guida).h) { l.pezzi.push(p); if (p.w > l.guida.w) l.guida = p; }
    else out.push({ guida: p, pezzi: [p] });
  }
  for (const l of out) l.pezzi.sort((a, b) => a.u - b.u || a.i - b.i);
  return out;
}
/** Pezzi vicini della stessa riga: l'unità con cui si riconoscono le colonne. */
function tratti(pezzi) {
  const out = [];
  for (const l of linee(pezzi)) {
    let t = null;
    for (const p of l.pezzi) {
      if (t && p.u - t.u1 < .7 * l.guida.h) { t.pezzi.push(p); t.u1 = Math.max(t.u1, p.u + p.w); }
      else out.push(t = { u0: p.u, u1: p.u + p.w, v: p.v, h: p.h, pezzi: [p] });
    }
  }
  return out;
}
/** Un lato di testo ha almeno quattro righe, è largo e le sue righe ne riempiono buona parte (.4: può contenere altre due colonne). Una tabella no. */
function colonna(t, W) {
  if (t.length < 4) return null;
  const da = Math.min(...t.map(x => x.u0)), a = Math.max(...t.map(x => x.u1)), larghi = t.map(x => x.u1 - x.u0).sort((x, y) => x - y);
  if (a - da < .18 * W) return null;
  let somma = 0; const meta = larghi.reduce((x, y) => x + y, 0) / 2, tipica = larghi.find(l => (somma += l) >= meta);
  return tipica >= .4 * (a - da) ? { alto: Math.min(...t.map(x => x.v)), basso: Math.max(...t.map(x => x.v)) } : null;
}
/** Il corridoio bianco tra due colonne, o null. */
function corridoio(t, W) {
  const da = Math.min(...t.map(x => x.u0)), a = Math.max(...t.map(x => x.u1));
  if (a - da < .4 * W) return null;
  let min = Infinity, tratto = null, corrente = null;
  for (let x = Math.ceil(da + .2 * (a - da)); x <= da + .8 * (a - da); x++) {
    const s = t.filter(k => k.u1 <= x + 2), d = t.filter(k => k.u0 >= x - 2), passano = t.length - s.length - d.length;
    if (passano > min || s.length + d.length < .6 * passano) { corrente = null; continue; }
    const cs = colonna(s, W), cd = colonna(d, W);
    if (!cs || !cd || Math.min(cs.basso, cd.basso) <= Math.max(cs.alto, cd.alto)) { corrente = null; continue; }
    if (passano < min) { min = passano; tratto = null; corrente = null; }
    if (corrente) corrente[1] = x; else corrente = [x, x];
    if (!tratto || corrente[1] - corrente[0] > tratto[1] - tratto[0]) tratto = [...corrente];
  }
  return tratto && (tratto[0] + tratto[1]) / 2;
}
/** Righe nell'ordine di lettura: ciò che attraversa le colonne (titolo, sommario) divide la pagina in fasce. */
function ordine(t, W, giri = 3) {
  const x = giri && t.length ? corridoio(t, W) : null;
  if (x == null) return linee(t.flatMap(k => k.pezzi));
  const out = []; let fascia = [];
  const chiudi = () => {
    if (fascia.length) for (const lato of [fascia.filter(k => (k.u0 + k.u1) / 2 < x), fascia.filter(k => (k.u0 + k.u1) / 2 >= x)]) if (lato.length) out.push(...ordine(lato, W, giri - 1));
    fascia = [];
  };
  const diRiga = new Map(t.flatMap(k => k.pezzi.map(p => [p, k])));
  for (const l of linee(t.flatMap(k => k.pezzi))) {
    const qui = [...new Set(l.pezzi.map(p => diRiga.get(p)))];
    if (qui.some(k => k.u0 < x - 2 && k.u1 > x + 2)) { chiudi(); out.push(...linee(l.pezzi)); }
    else fascia.push(...qui.filter(k => !fascia.includes(k)));
  }
  chiudi();
  return out;
}

/**
 * Righe numerate di una pagina. `items`: testo estratto da pdf.js; `v`: la vista a scala 1; `fuori`: indici di
 * intestazioni, piè di pagina e numeri di pagina, che non contano come righe. Le note a piè di pagina contano.
 * `di` dice per ogni pezzo del PDF a quale riga appartiene e da quale carattere.
 */
export function righePagina(items, v, fuori = new Set()) {
  const [a, b, c, d, e, f] = v.transform, k = Math.hypot(a, b), versi = new Map();
  let i = -1;
  for (const it of items) {
    if (it.str === undefined) continue;
    i++;
    if (!it.str.trim() || fuori.has(i)) continue;
    const t = it.transform, x = a * t[4] + c * t[5] + e, y = b * t[4] + d * t[5] + f;
    const q = (Math.round(Math.atan2(b * t[0] + d * t[1], a * t[0] + c * t[1]) / (Math.PI / 2)) + 4) % 4; // tabelle girate
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][q];
    if (!versi.has(q)) versi.set(q, []);
    versi.get(q).push({ i, str: it.str, u: x * dx + y * dy, v: y * dx - x * dy, w: it.width * k, h: Math.hypot(t[2], t[3]) * k || it.height * k || 1 });
  }
  const righe = [], di = new Map();
  for (const [q, pezzi] of [...versi].sort((x, y) => x[0] - y[0])) {
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][q];
    for (const l of ordine(tratti(pezzi), q % 2 ? v.height : v.width)) {
      let testo = "", prima = null; const n = righe.length;
      for (const p of l.pezzi) {
        // Il grassetto finto ripete le stesse lettere nello stesso punto: si contano una volta.
        if (prima && prima.str === p.str && Math.abs(p.u - prima.u) < .2 * p.h) { di.set(p.i, di.get(prima.i)); continue; }
        let s = pulisci(p.str);
        if (prima && !/\s$/.test(testo) && !/^\s/.test(s) && p.u - (prima.u + prima.w) > .15 * Math.min(p.h, prima.h)) testo += " ";
        const taglio = /^\s/.test(s) && (!testo || /\s$/.test(testo)) ? 1 : 0;
        di.set(p.i, { r: n, at: testo.length - taglio }); testo += s.slice(taglio); prima = p;
      }
      const u0 = Math.min(...l.pezzi.map(p => p.u)), u1 = Math.max(...l.pezzi.map(p => p.u + p.w)), g = l.guida;
      righe.push({ testo: testo.trimEnd(), x: u0 * dx - g.v * dy, y: u0 * dy + g.v * dx, h: g.h, lungo: u1 - u0, verso: q });
    }
  }
  return { righe, di };
}

const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, "0")).join("");

/** Le righe di tutto un documento di pdf.js, calcolate una volta. `margini(p)`: indici fuori dal testo di una pagina. */
export function perDocumento(pdf, margini) {
  const attese = new Map(), pronte = new Map();
  let intero = null;
  const pagina = p => {
    if (!attese.has(p)) attese.set(p, (async () => {
      const g = await pdf.getPage(p), v = g.getViewport({ scale: 1 });
      const { items } = await g.getTextContent({ includeMarkedContent: true, disableNormalization: true });
      const r = { ...righePagina(items, v, await margini(p)), v };
      pronte.set(p, r);
      return r;
    })());
    return attese.get(p);
  };
  /** Testo canonico: una riga per riga numerata. `primaDi[p]`: righe che precedono la pagina p. */
  const tutto = () => intero ??= (async () => {
    const primaDi = [0, 0], righe = [], inizio = []; let at = 0;
    for (let p = 1; p <= pdf.numPages; p++) {
      const l = (await pagina(p)).righe;
      for (const r of l) { righe.push({ p, testo: r.testo }); inizio.push(at); at += punti(r.testo) + 1; }
      primaDi[p + 1] = primaDi[p] + l.length;
    }
    const testo = righe.map(r => r.testo).join("\n");
    return { righe, inizio, primaDi, testo, sha256: await sha256(METODO + "\n" + testo) };
  })();
  return { pagina, pronte, tutto, pagine: pdf.numPages };
}

/**
 * Da una selezione alle righe. `segni`: per ogni pagina i pezzi di testo toccati, { i, a, b } con a e b caratteri del pezzo.
 * `esito`: «esatta»; «verificare», con il motivo, se l'associazione non è affidabile; «assente» se non c'è testo.
 */
export async function colloca(doc, segni, citazione) {
  const { righe, inizio, primaDi } = await doc.tutto(), posizioni = [];
  let da = null, a = null, motivo = "";
  for (const { pagina, pezzi } of segni) {
    const { di, righe: qui } = await doc.pagina(pagina), toccate = new Set();
    for (const p of pezzi) {
      const d = di.get(p.i);
      if (!d) { motivo ||= "fuori_testo"; continue; } // intestazione o numero di pagina
      toccate.add(d.r);
      const g = primaDi[pagina] + d.r, t = righe[g].testo, at = n => inizio[g] + punti(t.slice(0, Math.max(0, d.at + pulisci(p.str.slice(0, n)).length)));
      da = Math.min(da ?? Infinity, at(p.a)); a = Math.max(a ?? 0, at(p.b));
    }
    if (!toccate.size) continue;
    const min = Math.min(...toccate), max = Math.max(...toccate), u = posizioni.at(-1);
    if (max - min + 1 !== toccate.size || (u && (u.doc_a !== primaDi[u.pagina + 1] || min || pagina !== u.pagina + 1))) motivo ||= "non_contigue";
    posizioni.push({ pagina, riga_da: min + 1, riga_a: max + 1, doc_da: primaDi[pagina] + min + 1, doc_a: primaDi[pagina] + max + 1, di: qui.length });
  }
  if (!posizioni.length) return { posizioni, da: null, a: null, esito: "assente", motivo: motivo || "senza_testo" };
  // Prova del nove: nelle righe indicate deve esserci davvero la citazione.
  if (!motivo && !norm(righe.slice(posizioni[0].doc_da - 1, posizioni.at(-1).doc_a).map(r => r.testo).join("\n")).out.includes(norm(citazione).out)) motivo = "testo_diverso";
  return { posizioni, da, a, esito: motivo ? "verificare" : "esatta", motivo };
}

/** Ritrova una citazione quando il documento è cambiato: { posizioni con rettangoli, da, a }, o null se non c'è certezza. */
export async function ritrova(doc, { citazione, prima = "", dopo = "" }) {
  const { testo } = await doc.tutto(), t = doc.norma ??= norm(testo), q = norm(citazione).out, pre = norm(prima).out, post = norm(dopo).out;
  let migliore = null, pari = false;
  for (let i = q ? t.out.indexOf(q) : -1; i >= 0; i = t.out.indexOf(q, i + 1)) {
    let s = 0, e = 0;
    while (s < pre.length && t.out[i - 1 - s] === pre[pre.length - 1 - s]) s++;
    while (e < post.length && t.out[i + q.length + e] === post[e]) e++;
    if (!migliore || s + e > migliore.punti) { migliore = { i, punti: s + e }; pari = false; } else if (s + e === migliore.punti) pari = true;
  }
  if (!migliore || pari || (q.length < 12 && migliore.punti < 6)) return null;
  return posiziona(doc, t.map[migliore.i], t.map[migliore.i + q.length - 1] + 1);
}
/** Quanto è larga circa una lettera: basta per sapere dove cade un passaggio dentro la sua riga, che ha una larghezza nota. */
const peso = c => /[iljtfr.,;:!|()[\]'’‘`]/.test(c) ? .3 : /[mwMW—…%@]/.test(c) ? .8 : c === " " ? .25 : /[A-ZÀ-Þ]/.test(c) ? .68 : .49;
const largo = s => { let n = 0; for (const c of s) n += peso(c); return n; };
/** Pagine, righe e rettangoli di un tratto del testo canonico, dati gli indici della stringa. */
export async function posiziona(doc, da, a) {
  const { righe, primaDi, testo } = await doc.tutto(), posizioni = [];
  let at = 0;
  for (const [g, r] of righe.entries()) {
    const x = Math.max(0, da - at), y = Math.min(r.testo.length, a - at);
    at += r.testo.length + 1;
    if (x >= y) continue;
    const { righe: qui, v } = await doc.pagina(r.p), n = g - primaDi[r.p], l = qui[n], tutta = largo(r.testo), pc = z => l.lungo * largo(r.testo.slice(0, z)) / tutta;
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][l.verso], punto = (u, w) => v.convertToPdfPoint(l.x + u * dx - w * dy, l.y + u * dy + w * dx);
    const [p1, p2] = [punto(pc(x), -.88 * l.h), punto(pc(y), .22 * l.h)], u = posizioni.at(-1);
    const rett = [Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]), Math.max(p1[0], p2[0]), Math.max(p1[1], p2[1])].map(z => Math.round(z * 10) / 10);
    if (u?.pagina === r.p) { u.riga_a = n + 1; u.doc_a = g + 1; u.rett.push(rett); }
    else posizioni.push({ pagina: r.p, riga_da: n + 1, riga_a: n + 1, doc_da: g + 1, doc_a: g + 1, di: qui.length, rett: [rett] });
  }
  return { posizioni, da: punti(testo.slice(0, da)), a: punti(testo.slice(0, a)) };
}

/** Il testo canonico con i numeri, da leggere o conservare: pagina, riga nella pagina, riga nel documento, testo. */
export async function testoNumerato(doc, intestazione) {
  const { righe, primaDi, sha256 } = await doc.tutto();
  return [...intestazione, `metodo: ${METODO}`, `sha256 del testo: ${sha256}`, "", "pagina\triga\triga_documento\ttesto",
    ...righe.map((r, g) => `${r.p}\t${g + 1 - primaDi[r.p]}\t${g + 1}\t${r.testo}`)].join("\r\n") + "\r\n";
}
