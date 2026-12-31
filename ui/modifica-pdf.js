// Modifica il testo di un PDF: riconosce i paragrafi e riscrive quello cambiato dentro la pagina.
// Il vecchio testo viene tolto davvero, non coperto. Le righe che non cambiano restano intatte, byte per byte.
import { operatori, lettere, linee, forme, inversa, per } from "./pdf-pagina.js";
import { carattere, codice, COREA, latin } from "./pdf-font.js";
import { ASIA } from "./testo.js";
import { differenze } from "./confronto.js";

let L, prova; // pdf-lib si carica solo quando serve
const mediana = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
const VOCE = /^(?:[•·▪◦‣–]|\(?\d{1,3}[.)]|\(?[a-z][.)]|\[\d{1,3}\])\s/i;
const APRE = /[（「『《〈【〔［｛“‘(]$/, CHIUDE = /^[、。，．・：；？！）」』》〉】〕］｝”’ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ…,.;:!?)]/;
const TRATTO = /[-\u00ad\u2010]$/;

export async function apri(bytes) {
  L ??= await import("./pdflib/pdf-lib.esm.min.js");
  let d;
  try { d = await L.PDFDocument.load(bytes, { updateMetadata: false }); }
  catch (e) { throw Error(/encrypt/i.test(e.message) ? "Il PDF è protetto: non posso modificarne il testo." : "Non riesco a leggere la struttura di questo PDF: il testo non si può modificare."); }
  const { PDFName: N, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream } = L;
  const firme = d.catalog.lookup(N.of("AcroForm"))?.lookup?.(N.of("SigFlags"))?.asNumber?.() ?? 0;
  prova ??= await L.PDFDocument.create();
  const base = new Map(), standard = nome => { if (!base.has(nome)) base.set(nome, prova.embedStandardFont(nome)); return base.get(nome); };
  /** Il carattere di base più simile. */
  const simile = (F, g = F.grassetto, c = F.corsivo) => F.fisso ? "Courier" + (g || c ? "-" : "") + (g ? "Bold" : "") + (c ? "Oblique" : "")
    : F.grazie ? "Times-" + (g ? "Bold" : "") + (c ? "Italic" : "") + (g || c ? "" : "Roman") : "Helvetica" + (g || c ? "-" : "") + (g ? "Bold" : "") + (c ? "Oblique" : "");
  const misura = F => u => { try { return standard(simile(F)).widthOfTextAtSize(u, 1000); } catch { return 500; } };
  const font = new Map(), pagine = new Map(), nuovi = new Map();

  function leggi(p) {
    if (pagine.has(p)) return pagine.get(p);
    const nodo = d.getPage(p - 1).node, c = nodo.Contents(), pezzi = [];
    for (const s of c instanceof PDFArray ? Array.from({ length: c.size() }, (_, i) => c.lookup(i)) : c ? [c] : [])
      pezzi.push(latin(s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getUnencodedContents?.() ?? s.getContents()));
    const testo = pezzi.join("\n"), ops = operatori(testo), dic = nodo.Resources()?.lookup(N.of("Font"));
    const f = nome => {
      const r = dic?.get(N.of(nome)); if (!r) return null;
      if (!font.has(r)) { const o = d.context.lookup(r); font.set(r, o instanceof PDFDict ? carattere(L, d, o, misura) : null); }
      return font.get(r);
    };
    const let_ = lettere(ops, f), mb = d.getPage(p - 1).getCropBox();
    const pag = { p, nodo, testo, ops, let: let_, box: mb, blocchi: [] };
    pag.blocchi = paragrafi(let_, mb, linee(ops)); pag.forme = forme(ops); pag.link = [];
    const an = nodo.Annots();
    for (let i = 0; i < (an?.size() ?? 0); i++) {
      const o = an.lookup(i), r = o?.lookup?.(N.of("Rect")); if (!(r instanceof PDFArray) || o.lookup(N.of("Subtype"))?.decodeText?.() !== "Link") continue;
      const [a, b, c, e] = r.asRectangle ? (({ x, y, width, height }) => [x, y, x + width, y + height])(r.asRectangle()) : [];
      pag.link.push({ x1: a, y1: b, x2: c, y2: e, metti: v => { o.set(N.of("Rect"), d.context.obj(v)); o.delete(N.of("QuadPoints")); } });
    }
    pagine.set(p, pag);
    return pag;
  }

  /** Carattere di riserva, aggiunto alla pagina con un nome suo. */
  function riserva(pag, nome) {
    if (nome.startsWith("Asia-")) return asiatica(pag, nome);
    if (!nuovi.has(nome)) nuovi.set(nome, d.embedStandardFont(nome));
    const f = nuovi.get(nome), chiave = "Postilla" + nome.replace(/\W/g, "");
    pag.nodo.setFontDictionary(N.of(chiave), f.ref);
    return { chiave, larg: u => f.widthOfTextAtSize(u, 1000), scrivi: u => { const c = latin(f.encodeText(u).asBytes()); if (c === "?" && u !== "?") throw Error(); return c; } };
  }

  /** Le lettere di cinese, giapponese e coreano sono troppe per portarle nel file: si usa il carattere di chi legge, come prevede il formato PDF. */
  function asiatica(pag, nome) {
    const [, l, stile, peso] = nome.split("-"), [ordine, mappa, serie, piano] = { zh: ["GB1", "UniGB", "STSong-Light", "AdobeHeitiStd-Regular"], ja: ["Japan1", "UniJIS", "HeiseiMin-W3", "HeiseiKakuGo-W5"], ko: ["Korea1", "UniKS", "HYSMyeongJo-Medium", "HYGoThic-Medium"] }[l];
    if (!nuovi.has(nome)) {
      const base = (stile === "serie" ? serie : piano) + (peso ? ",Bold" : ""), o = v => d.context.obj(v);
      const desc = d.context.register(o({ Type: "FontDescriptor", FontName: base, Flags: stile === "serie" ? 6 : 4, FontBBox: [-25, -254, 1000, 880], ItalicAngle: 0, Ascent: 880, Descent: -120, CapHeight: 700, StemV: peso ? 140 : 80 }));
      const cid = d.context.register(o({ Type: "Font", Subtype: "CIDFontType0", BaseFont: base, CIDSystemInfo: { Registry: L.PDFString.of("Adobe"), Ordering: L.PDFString.of(ordine), Supplement: 2 }, FontDescriptor: desc, DW: 1000 }));
      nuovi.set(nome, d.context.register(o({ Type: "Font", Subtype: "Type0", BaseFont: `${base}-${mappa}-UTF16-H`, Encoding: `${mappa}-UTF16-H`, DescendantFonts: [cid] })));
    }
    const chiave = "Postilla" + nome.replace(/\W/g, ""); pag.nodo.setFontDictionary(N.of(chiave), nuovi.get(nome));
    return { chiave, larg: () => 1000, scrivi: u => String.fromCharCode(u.charCodeAt(0) >> 8, u.charCodeAt(0) & 255) };
  }

  return {
    firmato: !!(firme & 1),
    blocchi: p => leggi(p).blocchi,
    /** Riscrive un paragrafo. Dopo, le posizioni della pagina vanno rilette. */
    riscrivi(p, i, nuovo) {
      const pag = leggi(p), testo = componi(pag, pag.blocchi[i], nuovo.replace(/\s+/g, " ").trim(), n => riserva(pag, n), simile);
      if (testo === null) return false;
      pag.nodo.set(N.of("Contents"), d.context.register(d.context.flateStream(Uint8Array.from(testo, c => c.charCodeAt(0)))));
      pagine.delete(p);
      return true;
    },
    salva: () => d.save({ updateFieldAppearances: false, addDefaultPage: false }),
  };
}

// ---------------------------------------------------------------- paragrafi
function paragrafi(tutte, box, tratti) {
  const buone = tutte.filter(g => g.dritta && g.F && g.sz > 2);
  const righe = [];
  for (const g of buone) {
    const spazio = g.u === " " || g.u === "";
    let l = righe.at(-1);
    const accanto = (l, g) => (Math.abs(g.y - l.y) < .45 * Math.max(l.sz, g.sz) || g.sz < .9 * l.sz && g.y > l.y && g.y - l.y < .75 * l.sz) && g.x >= l.x2 - .35 * l.sz && g.x - l.x2 < 1.15 * Math.max(l.sz, g.sz);
    if (!l || !accanto(l, g)) l = righe.findLast(l => accanto(l, g));
    if (!l) { if (!spazio) righe.push({ y: g.y, sz: g.sz, x1: g.x, x2: g.x + g.w, g: [g] }); continue; }
    l.g.push(g);
    if (!spazio) { l.x2 = Math.max(l.x2, g.x + g.w); if (g.sz > l.sz * 1.1) { l.y = g.y; l.sz = g.sz; } }
  }
  // Pezzi della stessa riga scritti in ordine sparso.
  for (let i = 0; i < righe.length; i++) for (let k = 0; k < righe.length; k++) {
    const a = righe[i], b = righe[k];
    if (i === k || !a || !b || Math.abs(a.y - b.y) > .45 * Math.max(a.sz, b.sz) || b.x1 < a.x2 - .35 * a.sz || b.x1 - a.x2 > .9 * Math.max(a.sz, b.sz)) continue;
    a.g.push(...b.g); a.x2 = Math.max(a.x2, b.x2); if (b.sz > a.sz * 1.1) { a.y = b.y; a.sz = b.sz; }
    righe.splice(k, 1); if (k < i) i--; k = -1;
  }
  // Due celle vicine sembrano una riga sola: le separa una linea, o uno spazio largo che continua nella riga sopra o sotto.
  const spazi = l => { const r = []; let x2 = -Infinity; l.g.forEach((g, i) => { if (!(g.u ?? "?").trim()) return; if (x2 > -Infinity && g.x - x2 > .3 * l.sz) r.push({ i, a: x2, b: g.x }); x2 = Math.max(x2, g.x + g.w); }); return r; };
  const vuoto = (l, { a, b }) => righe.some(m => {
    const v = Math.abs(m.y - l.y); if (v < .5 * l.sz || v > 2.3 * l.sz) return false;
    const g = righe.filter(n => Math.abs(n.y - m.y) < .3 * m.sz).flatMap(n => n.g).filter(g => (g.u ?? "?").trim());
    const s = Math.max(a, ...g.filter(g => g.x < (a + b) / 2).map(g => g.x + g.w)), d = Math.min(b, ...g.filter(g => g.x >= (a + b) / 2).map(g => g.x));
    return g.some(g => g.x < a) && g.some(g => g.x > b - .5 * l.sz) && d - s > .6 * l.sz;
  });
  const linea = (l, { a, b }) => tratti.v.some(t => t.x > a && t.x < b && t.y1 <= l.y + .3 * l.sz && t.y2 >= l.y + .3 * l.sz);
  for (const [l, tagli] of righe.map(l => [l, spazi(l).filter(s => linea(l, s) || s.b - s.a > .75 * l.sz && vuoto(l, s))])) {
    if (!tagli.length) continue;
    const pezzi = [0, ...tagli.map(t => t.i)].map((da, k) => l.g.slice(da, tagli[k]?.i)), larga = g => ({ x1: g[0].x, x2: Math.max(...g.filter(g => (g.u ?? "?").trim()).map(g => g.x + g.w)) });
    Object.assign(l, { g: pezzi[0], ...larga(pezzi[0]) });
    for (const g of pezzi.slice(1)) righe.push({ y: l.y, sz: l.sz, ...larga(g), g });
  }
  for (const l of righe) {
    while (l.g.length && !(l.g.at(-1).u ?? "?").trim()) l.g.pop();
    l.prima = 0; // larghezza della prima parola
    for (const g of l.g) { if (g.u === " " || l.prima && g.x - l.g[0].x - l.prima > .17 * l.sz) break; l.prima = g.x + g.w - l.g[0].x; }
  }
  righe.sort((a, b) => b.y - a.y || a.x1 - b.x1);
  // Bordi della cella in cui sta una riga, se la tabella ha le linee e nella cella non c'è altro sulla stessa riga.
  for (const l of righe) {
    const y = l.y + .3 * l.sz, v = tratti.v.filter(t => t.y1 <= y && t.y2 >= y);
    const s = Math.max(...v.filter(t => t.x <= l.x1 + 1).map(t => t.x)), d = Math.min(...v.filter(t => t.x >= l.x2 - 1).map(t => t.x));
    if (d - s < .75 * box.width && !righe.some(m => m !== l && Math.abs(m.y - l.y) < .3 * l.sz && m.x2 > s && m.x1 < d)) l.cella = [s, d];
  }
  const divise = (u, l) => tratti.o.some(t => t.y < u.y && t.y > l.y + .3 * l.sz && t.x1 < Math.min(u.x1, l.x1) - 1 && t.x2 > Math.max(u.x2, l.x2) + 1);
  const bl = [];
  for (const l of righe) {
    const sopra = bl.filter(b => {
      const u = b.righe.at(-1), v = u.y - l.y, sovr = Math.min(b.x2, l.x2) - Math.max(b.x1, l.x1);
      if (v <= .5 * l.sz || v > 2.3 * l.sz || Math.abs(u.sz - l.sz) > .08 * l.sz || sovr < .5 * Math.min(l.x2 - l.x1, b.x2 - b.x1)) return false;
      if (divise(u, l)) return false; // una linea le separa: sono due righe di una tabella
      if (u.cella) { // la prima parola ci stava, nella cella: è un'altra riga
        const [s, d] = u.cella, bordo = Math.max(0, Math.min(u.x1 - s, d - u.x2, l.x1 - s, d - l.x2));
        if (u.x2 - u.x1 + .3 * l.sz + l.prima < d - s - 2 * bordo - 2) return false;
      }
      if (b.passo ? Math.abs(v - b.passo) > .14 * b.passo : v > 2.1 * l.sz) return false;
      if (VOCE.test(l.g.slice(0, 8).map((g, i) => (i && g.x - l.g[i - 1].x - l.g[i - 1].w > .17 * l.sz ? " " : "") + (g.u ?? "")).join("")) && l.x1 < b.righe[0].x1 + .3 * l.sz) return false; // un'altra voce dell'elenco
      const x2 = Math.max(b.x2, l.x2);
      if (u.x2 + .3 * l.sz + l.prima < x2 - .5 && !centrate([...b.righe, l])) return false; // la prima parola ci stava: è un altro paragrafo
      if (b.righe.length > 1 && Math.abs(l.x1 - b.righe[1].x1) > .6 * l.sz && !centrate([...b.righe, l])) return false;
      return Math.abs(l.x1 - u.x1) < 5 * l.sz;
    });
    const b = sopra.sort((a, b) => a.righe.at(-1).y - b.righe.at(-1).y)[0];
    if (b) { b.passo ??= b.righe[0].y - l.y; b.righe.push(l); b.x1 = Math.min(b.x1, l.x1); b.x2 = Math.max(b.x2, l.x2); }
    else bl.push({ righe: [l], x1: l.x1, x2: l.x2, passo: null });
  }
  // Le colonne di una tabella non sono paragrafi: ogni cella si modifica da sola.
  const parole = l => l.g.map(g => g.u).join("").trim().split(/\s+/).length;
  const accanto = (l, b) => righe.filter(m => m !== l && !b.righe.includes(m) && Math.abs(m.y - l.y) < .3 * l.sz);
  const poche = b => b.righe.length < (b.righe.every(l => l.cella) ? 3 : 2); // con le linee si è già deciso
  const colonna = b => {
    if (poche(b)) return false;
    if (b.righe.filter(l => accanto(l, b).length).length < .6 * b.righe.length) return false;
    const n = mediana(b.righe.map(parole));
    if (n <= 3) return true;
    // Senza linee: se la parola dopo ci stava prima della colonna accanto, chi ha scritto è andato a capo apposta.
    const destra = Math.min(...b.righe.flatMap(l => accanto(l, b)).filter(m => m.x1 > b.x2).map(m => m.x1));
    return n <= 6 && destra < Infinity && b.righe.slice(1).filter((l, i) => b.righe[i].x2 + 1.5 * l.sz + l.prima < destra).length >= .6 * (b.righe.length - 1);
  };
  // Anche una colonna di frasi fa parte della tabella, se ogni sua riga ne ha accanto una breve che sta da sola.
  const sole = new Set(bl.filter(b => b.righe.length === 1 || colonna(b)).flatMap(b => b.righe).filter(l => parole(l) <= 3));
  const divisi = bl.flatMap(b => colonna(b) || !poche(b) && b.righe.every(l => accanto(l, b).some(m => sole.has(m))) ? b.righe.map(l => ({ righe: [l], x1: l.x1, x2: l.x2, passo: null })) : [b])
    .sort((a, b) => righe.indexOf(a.righe[0]) - righe.indexOf(b.righe[0])); // riga per riga, come nel file Word
  for (const b of divisi) { // tutta la cella si può toccare, non solo le parole
    const l = b.righe[0], u = b.righe.at(-1); if (!l.cella) continue;
    const o = tratti.o.filter(t => t.x1 < l.x1 && t.x2 > l.x2).map(t => t.y), y2 = Math.min(...o.filter(y => y > l.y)), y1 = Math.max(...o.filter(y => y < u.y));
    if (y2 - y1 < Infinity) b.cella = { x1: l.cella[0], x2: l.cella[1], y1, y2 };
  }
  return divisi.map((b, i) => finisci(b, i, box));
}
const centrate = r => { const c = r.map(l => (l.x1 + l.x2) / 2); return r.length > 1 && Math.max(...c) - Math.min(...c) < 1.5 && Math.max(...r.map(l => l.x1)) - Math.min(...r.map(l => l.x1)) > 3; };

/** Testo del paragrafo, con la lettera (o lo spazio sottinteso) dietro ogni carattere. */
function finisci(b, id, box) {
  const car = [];
  let modificabile = true;
  b.righe.forEach((l, r) => {
    l.da = car.length;
    l.g.forEach((g, k) => {
      const v = l.g[k - 1];
      if (g.u === undefined || !g.F.ok || g.Tr === 3 || g.Tr === 7) modificabile = false;
      if (v && g.x - v.x - v.w > .17 * l.sz && g.u !== " " && car.at(-1)?.u !== " ") car.push({ u: " ", r });
      if (g.u) car.push({ u: g.u === "\u00ad" ? "-" : g.u, g, r });
    });
    l.a = car.length;
    const poi = b.righe[r + 1];
    if (!poi) return;
    const fine = car.at(-1), prima = car.at(-2)?.u ?? "", dopo = poi.g[0]?.u ?? "";
    if (fine && TRATTO.test(fine.u) && /\p{L}$/u.test(prima) && /^\p{Ll}/u.test(dopo)) { fine.u = ""; fine.tratto = true; }
    else if (fine?.u !== " " && !(fine && ASIA.test(fine.u) && ASIA.test(dopo))) car.push({ u: " ", r, capo: true });
  });
  let at = 0;
  for (const c of car) { c.at = at; at += c.u.length; }
  const sz = mediana(b.righe.map(l => l.sz)), g0 = b.righe[0].g[0];
  const pieni = b.righe.slice(0, -1).filter(l => Math.abs(l.x2 - b.x2) < (mate(b) ? .4 * sz : .4)).length; // una frazione a fine riga sporge un poco
  const stile = { grazie: g0.F.grazie, fisso: g0.F.fisso, grassetto: mediana(b.righe[0].g.map(g => +g.F.grassetto)) > 0, corsivo: mediana(b.righe[0].g.map(g => +g.F.corsivo)) > 0 };
  const centro = box.x + box.width / 2, solo = b.righe.length === 1;
  return { ...b, id, car, testo: car.map(c => c.u).join(""), sz, passo: b.passo ?? 1.2 * sz, y1: b.righe.at(-1).y - .28 * sz, y2: b.righe[0].y + .95 * sz, stile, modificabile,
    giustificato: pieni >= 2 && pieni >= (b.righe.length - 1) * .8,
    centrato: solo ? Math.abs((b.x1 + b.x2) / 2 - centro) < 2 && b.x2 - b.x1 < .7 * box.width : centrate(b.righe) };
}

const MATE = /math|cmmi|cmsy|cmex|msam|msbm/i, SEGNI = /[\u{1D400}-\u{1D7FF}∑∏∫√∞∂∇≤≥≠≈±×÷∈∀∃]/u;
const PEZZI = "In un PDF le parti di una formula non si spostano: qui puoi cambiare lettere e numeri con altri che occupano più o meno lo stesso spazio.";
const mate = b => b.mate ??= b.righe.some(l => l.g.some(g => MATE.test(g.F?.base ?? "") || SEGNI.test(g.u ?? "")));
/** Tutti i pezzi della formula di cui fa parte un blocco: numeratore, denominatore, esponenti. Vuoto se non è una formula. */
function gruppo(tutti, b) {
  const breve = b => b.testo.replace(/\s/g, "").length <= 8 && !/\p{L}{3}/u.test(b.testo);
  const vicini = (a, b) => {
    if ((a.cella ?? b.cella) && (a.cella?.x1 !== b.cella?.x1 || a.cella?.y1 !== b.cella?.y1)) return false; // celle diverse
    const s = Math.max(a.sz, b.sz), v = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1), o = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
    return o > -1.2 * s && v > (breve(a) || breve(b) ? -.35 : .1) * s && !(v < .1 * s && o < 0);
  };
  const g = [b];
  for (const a of g) for (const c of tutti) if (!g.includes(c) && c.testo.trim() && (mate(a) || breve(a)) && (mate(c) || breve(c) && mate(a)) && vicini(a, c)) g.push(c);
  return g.some(mate) ? g : [];
}
/** Il testo di tutti quei pezzi, o "". */
export const formula = (tutti, b) => gruppo(tutti, b).map(x => x.testo).join(" ");

/**
 * Ciò che sta attaccato alle righe di un paragrafo e deve seguirle: `tratti` (sottolineature, evidenziature, collegamenti)
 * che si allungano e vanno a capo con le parole, e `atomi`, pezzi di formula che restano insieme: barre, denominatori, indici.
 * `k0` e `k1` sono le lettere del paragrafo che coprono; un atomo senza lettere sta nel vuoto dopo la lettera `dopo`.
 */
function attaccati(pag, b) {
  const tratti = [], atomi = [], pezzi = gruppo(pag.blocchi, b).filter(c => c !== b);
  const pura = pezzi.length > 0 && !/\p{L}{3}/u.test(b.testo.replace(/[\u{1D400}-\u{1D7FF}]/gu, "0"));
  const vicina = (x, y) => b.righe.reduce((a, l) => Math.abs(l.y - y) < Math.abs(a.y - y) ? l : a);
  const sotto = (l, e, tutte) => { const r = []; for (let k = l.da; k < l.a; k++) { const g = b.car[k].g; if (g && (tutte || b.car[k].u.trim()) && g.x + g.w / 2 > e.x1 - .3 && g.x + g.w / 2 < e.x2 + .3) r.push(k); } return r; };
  const G = k => b.car[k].g, disegni = [...pag.forme.map(e => ({ ...e, e })), ...pag.link.map(e => ({ ...e, e, link: true }))];
  const tratto = (l, e) => {
    const alto = e.y2 - e.y1 >= 2.5, c = (e.y1 + e.y2) / 2 - l.y;
    if (alto ? !(e.y1 < l.y + .15 * l.sz && e.y2 > l.y + .4 * l.sz && e.y2 - e.y1 < 2.2 * l.sz) : !(c > -.45 * l.sz && c < .5 * l.sz)) return null;
    const ks = sotto(l, e, true), v = ks.filter(k => b.car[k].u.trim()); if (!ks.length) return null;
    const a = G(ks[0]), z = G(ks.at(-1));
    if (e.x1 < a.x - .6 * l.sz || e.x2 > z.x + z.w + .6 * l.sz) return null;
    if (v.length && !alto && v.every(k => G(k).sz < .86 * l.sz && Math.abs(G(k).y - l.y) > .1 * l.sz)) return null; // la barra di una frazione
    return ks;
  };
  const usati = new Set();
  for (const l of b.righe) for (const e of disegni) { const ks = tratto(l, e); if (ks) { usati.add(e); tratti.push({ l, da: [e], x1: e.x1, x2: e.x2, y: e.y1, alto: e.y2 - e.y1, link: e.link, col: e.f?.g.col, k0: ks[0], k1: ks.at(-1) }); } }
  tratti.sort((a, b) => a.k0 - b.k0);
  for (let i = 0; i < tratti.length; i++) for (let j = i + 1; j < tratti.length; j++) { // una sottolineatura disegnata a pezzi
    const a = tratti[i], c = tratti[j];
    if (a.link || c.link || a.l !== c.l || a.col !== c.col || Math.abs(a.y - c.y) > .3 || Math.abs(a.alto - c.alto) > .3 || c.x1 > a.x2 + 1 || c.x1 < a.x2 - 1) continue;
    a.da.push(...c.da); a.x2 = c.x2; a.k1 = Math.max(a.k1, c.k1); tratti.splice(j--, 1);
  }
  if (!pura && mate(b)) for (const l of b.righe) {
    const voci = [];
    for (const c of pezzi) {
      if (/\p{L}{3}/u.test(c.testo) || c.x1 < l.x1 - .3 * l.sz || c.x2 > l.x2 + 9 * l.sz) continue;
      if (!c.righe.every(m => { const v = m.y - l.y; return v < 1.3 * l.sz && v > (m.sz < .86 * l.sz ? -1.4 : -1) * l.sz && vicina(0, m.y + (m.y > l.y ? -.3 : .3) * m.sz) === l; })) continue;
      voci.push({ x1: c.x1, x2: c.x2, g: c.righe.flatMap(m => m.g), e: [], blocco: [c] });
    }
    for (const e of disegni) {
      const v = (e.y1 + e.y2) / 2 - l.y; if (e.link || usati.has(e) || e.y2 - e.y1 > 2.5 || v < -.45 * l.sz || v > 1.25 * l.sz) continue;
      const ks = sotto(l, e), stretta = ks.length && e.x1 > G(ks[0]).x - .6 * l.sz && e.x2 < G(ks.at(-1)).x + G(ks.at(-1)).w + .6 * l.sz;
      const accanto = voci.some(c => c.blocco && c.x1 < e.x2 + 1 && c.x2 > e.x1 - 1);
      if (stretta && ks.some(k => MATE.test(G(k).F.base) || SEGNI.test(b.car[k].u)) || accanto && e.x2 - e.x1 < 15 * l.sz) voci.push({ x1: e.x1, x2: e.x2, g: [], e: [e] });
    }
    voci.sort((a, b) => a.x1 - b.x1);
    for (let i = 1; i < voci.length;) {
      const a = voci[i - 1], c = voci[i];
      if (c.x1 < a.x2 + .1 * l.sz) { a.x2 = Math.max(a.x2, c.x2); a.g.push(...c.g); a.e.push(...c.e); a.blocco = [...a.blocco ?? [], ...c.blocco ?? []]; voci.splice(i, 1); } else i++;
    }
    for (const v of voci) {
      const ks = sotto(l, v), prima = b.car.slice(l.da, l.a).findLastIndex(c => c.g && c.u.trim() && c.g.x + c.g.w / 2 < v.x1);
      const a = { ...v, l }; if (ks.length) { a.k0 = ks[0]; a.k1 = ks.at(-1); } else a.dopo = l.da + prima;
      if (!ks.length) { // il vuoto in cui sta
        const s = b.car[a.dopo]?.g, d = b.car.slice(a.dopo + 1, l.a).find(c => c.g && c.u.trim())?.g;
        a.sx = prima >= 0 ? Math.max(0, v.x1 - s.x - s.w) : 0; a.dx = d ? Math.max(0, d.x - v.x2) : undefined;
      }
      atomi.push(a);
    }
  }
  return { tratti, atomi, pura };
}
/** Posizione nel testo del paragrafo più vicina a un punto della pagina. */
export function indice(b, x, y) {
  const l = b.righe.reduce((a, l) => Math.abs(l.y + .3 * l.sz - y) < Math.abs(a.y + .3 * a.sz - y) ? l : a);
  let at = b.car[l.da]?.at ?? 0;
  for (let i = l.da; i < l.a; i++) { const c = b.car[i]; if (c.g ? x > c.g.x + c.g.w / 2 : true) at = c.at + c.u.length; }
  return at;
}

// ---------------------------------------------------------------- composizione
function componi(pag, b, nuovo, riserva, simile) {
  const cambi = differenze(b.testo.trimEnd(), nuovo);
  if (!cambi.length) return null;
  if (!b.modificabile) throw Error("Questo testo non si può modificare: il PDF non dice a quali lettere corrispondono i segni, o è una scansione.");
  // sequenza nuova: lettere tenute (con la loro forma) e lettere scritte (con lo stile di quella accanto)
  const seq = []; let k = 0;
  const piena = c => c.g && c.u.trim() && c.g.sz > .85 * b.sz; // chi scrive dopo un apice non vuole un altro apice
  const stileDi = i => (b.car.slice(0, i).findLast(piena) ?? b.car.find(piena) ?? b.car.find(c => c.g)).g;
  const { tratti, atomi, pura } = attaccati(pag, b), vuoti = atomi.filter(a => a.k0 === undefined);
  const atomo = k => atomi.find(a => k >= a.k0 && k <= a.k1);
  let k1 = 0; // le nuove lettere prendono il posto di quelle da `k` a `k1`
  // Una parola vera scritta accanto a una formula non prende il carattere della formula.
  const testuale = g => b.car.filter(c => piena(c) && !MATE.test(c.g.F.base)).sort((x, y) => Math.abs(x.k_ - k) - Math.abs(y.k_ - k))[0]?.g ?? g;
  b.car.forEach((c, i) => { c.k_ = i; });
  const scrivi = (t, g) => { for (const w of MATE.test(g.F.base) ? t.match(/\s+|\S+/g) ?? [] : [t]) for (const [u, st] of [...w].map(u => [u, MATE.test(g.F.base) && /^\p{L}*[a-zàèéìòù]{2}/u.test(w) && !(t === w && b.car[k - 1]?.g && b.car[k - 1].u.trim()) ? testuale(g) : g])) seq.push({ u, st, nuovo: true, q0: k, q1: k1 }); };
  /** Una lettera della nuova sequenza sta nel tratto da `a` a `z` di quelle vecchie? */
  const nel = (s, a, z) => s.k !== undefined ? s.k >= a && s.k <= z : s.q1 > s.q0 ? s.q0 <= z && s.q1 > a : s.q0 > a && s.q0 <= z;
  const vuotoDopo = i => { for (const a of vuoti) if (a.dopo === i) seq.push({ u: "", box: a, r: b.righe.indexOf(a.l) }); };
  for (const h of cambi) { // una parola fatta di pezzi diversi, come H₂O: le lettere uguali restano dove sono
    const g = b.car.filter(c => c.g && c.at >= h.da && c.at < h.a).map(c => c.g);
    if (!g.some(x => x.F !== g[0].F || Math.abs(x.sz - g[0].sz) > .05 * b.sz || Math.abs(x.y - g[0].y) > .05 * b.sz && x.y - g[0].y < .7 * b.sz) && !g.some(x => MATE.test(x.F.base))) continue;
    const V = [...b.testo.slice(h.da, h.a)], W = [...h.testo];
    while (V.length && W.length && V[0] === W[0]) { h.da += V.shift().length; W.shift(); }
    while (V.length && W.length && V.at(-1) === W.at(-1)) { h.a -= V.pop().length; W.pop(); }
    h.testo = W.join("");
  }
  for (const h of [...cambi, { da: Infinity }]) {
    for (; k < b.car.length && b.car[k].at + b.car[k].u.length <= h.da; k++) { if (!k) vuotoDopo(-1); seq.push({ ...b.car[k], k, st: b.car[k].g }); vuotoDopo(k); }
    if (h.da === Infinity) break;
    k1 = k; while (k1 < b.car.length && b.car[k1].at < h.a) k1++;
    const c = b.car[k], g = h.a > h.da && c?.g && c.u.trim() ? c.g : stileDi(k);
    if (c && c.at < h.da) scrivi(c.u.slice(0, h.da - c.at), c.g ?? g); // a metà di una legatura
    scrivi(h.testo, g);
    while (k < b.car.length && b.car[k].at + b.car[k].u.length <= h.a) { if (!k) vuotoDopo(-1); vuotoDopo(k++); }
    const d = b.car[k];
    if (d && d.at < h.a) { scrivi(d.u.slice(h.a - d.at), d.g ?? g); k++; }
  }
  while (seq.length && !seq.at(-1).u.trim() && !seq.at(-1).tratto && !seq.at(-1).box) seq.pop();
  if (!seq.some(s => s.u.trim())) seq.length = 0; // tolto tutto il testo, spariscono anche le sue formule
  else for (const a of atomi) if (a.k0 !== undefined && a.g.length && !seq.some(s => s.u.trim() && nel(s, a.k0, a.k1))) throw Error(PEZZI);
  // Si ricomincia dalla riga in cui inizia la prima parola toccata; quelle sopra non cambiano.
  const noti = seq.filter(s => !s.box); let primo = seq.indexOf(noti.find((s, i) => s.nuovo || s.k !== i)), r0 = b.righe.length - 1;
  if (!seq.length) r0 = 0;
  else {
    if (primo < 0) primo = seq.length;
    let w = Math.max(0, primo - 1); while (w > 0 && seq[w].u !== " " && !ASIA.test(seq[w].u)) w--;
    r0 = seq[w]?.r ?? seq.slice(0, primo + 1).findLast(s => s.r !== undefined)?.r ?? 0;
  }
  const inizio = seq.findIndex(s => s.k !== undefined && s.k >= b.righe[r0].da), daQui = seq.length ? seq.slice(r0 === 0 ? 0 : inizio < 0 ? seq.length : Math.min(inizio, primo)) : [];
  const ultimo = seq.indexOf(noti.findLast((s, i) => s.nuovo || i && s.k !== undefined && noti[i - 1].k !== undefined && s.k !== noti[i - 1].k + 1));
  const finoA = ultimo < 0 ? 0 : seq[ultimo].k ?? seq.slice(ultimo).find(s => s.k !== undefined)?.k ?? Infinity;

  // parole con le loro lettere e gli scarti tra una e l'altra
  const parole = []; let p = null, stacco;
  for (const s of daQui) {
    if (s.tratto) continue;
    if (s.box) { parole.push({ c: [], box: s.box }); p = null; continue; }
    const lega = p && atomi.find(a => a.k0 !== undefined && p.c.some(x => nel(x, a.k0, a.k1)) && nel(s, a.k0, a.k1)); // dentro una formula non si va a capo
    if (s.u === " " && lega) { p.vuoto = true; continue; }
    if (s.u === " ") { p = null; stacco = s.capo ? undefined : s.k; if (s.g || s.st) (parole.at(-1) ?? {}).sp = s.st ?? s.g; continue; }
    const u = p?.c.at(-1)?.u, attacco = !!u && !p.vuoto && (ASIA.test(s.u) || ASIA.test(u)) && !CHIUDE.test(s.u) && !APRE.test(u); // in cinese e in giapponese si va a capo dopo ogni lettera
    if (!p || attacco) { parole.push(p = { c: [], stacco, attacco }); stacco = undefined; }
    if (p.vuoto) { s.vuoto = true; p.vuoto = false; }
    p.c.push(s);
  }
  const normale = spazio();
  const risolte = new Map(), qui = pag.let.map(g => g.u ?? "").join("") + nuovo, lingua = COREA.test(qui) ? "ko" : /[\u3040-\u30ff]/.test(qui) ? "ja" : "zh";
  const asiatico = F => `Asia-${lingua}-${F.grazie ? "serie" : "piano"}${F.grassetto ? "-bold" : ""}`;
  /** Una lettera nuova in una formula: nel corsivo matematico, se è quello delle altre; poi nello stesso carattere, anche di un altro pezzo della pagina. */
  const inFormula = (s, v) => {
    const g = s.st, corsiva = [g.u, v?.u].some(u => /[\u{1D434}-\u{1D467}\u210e]/u.test(u ?? "")), n = s.u.codePointAt(0);
    const u = !corsiva || !/[a-z]/i.test(s.u) ? s.u : s.u === "h" ? "\u210e" : String.fromCodePoint(n + (n > 96 ? 0x1D44E - 97 : 0x1D434 - 65));
    if (codice(g.F, u) !== undefined) return { u, g };
    const F = pag.let.find(x => x.F?.base === g.F.base && x.F.ok && codice(x.F, u) !== undefined);
    return F ? { u, g: { ...g, F: F.F, fn: F.fn } } : { u: u.normalize("NFKC"), g, corsivo: /\p{L}/u.test(u), altro: true };
  };
  for (const w of parole) {
    if (w.box) { w.p = []; w.larg = w.box.x2 - w.box.x1; continue; }
    for (const [i, s] of w.c.entries()) if (s.nuovo && MATE.test(s.st.F.base)) { s.f = inFormula(s, w.c[i - 1]); s.u = s.f.u; s.st = s.f.g; }
    const lontana = u => ASIA.test(u) || COREA.test(u), asia = w.c.some(s => lontana(s.u)), manca = !asia && w.c.some(s => s.nuovo && !s.f && codice(s.st.F, s.u) === undefined);
    let x = 0; w.p = [];
    w.c.forEach((s, i) => {
      const g = s.st, v = w.c[i - 1];
      let c, larg, fn;
      if (s.vuoto && !(v && !s.nuovo && !v.nuovo)) x += normale;
      if (s.f?.altro || !s.f && ((manca || asia && s.nuovo && codice(g.F, s.u) === undefined) && !MATE.test(g.F.base) || g.F !== w.c[0].st.F && s.nuovo && codice(g.F, s.u) === undefined)) {
        const n = lontana(s.u) ? asiatico(g.F) : simile(g.F, undefined, s.f?.corsivo); if (!risolte.has(n)) risolte.set(n, riserva(n));
        const R = risolte.get(n); fn = R.chiave;
        try { c = [...s.u].map(u => R.scrivi(u)).join(""); larg = [...s.u].reduce((t, u) => t + R.larg(u), 0) / 1000 * g.sz * g.hz; }
        catch { throw Error(`Il carattere «${s.u}» non è disponibile in questo PDF.`); }
      } else if (s.nuovo) { c = codice(g.F, s.u); fn = g.fn; larg = g.F.larg(c) / 1000 * g.sz * g.hz; }
      else { c = g.c; fn = g.fn; larg = g.w; }
      // tra due lettere che erano già vicine si tiene la distanza originale
      if (v && !manca && !s.nuovo && !v.nuovo && (s.k === v.k + 1 || s.vuoto) && s.r === v.r) x = w.p.at(-1).x + s.g.x - v.g.x;
      const alza = s.nuovo ? (g.y - lineaDi(b, g).y) : g.y - b.righe[s.r].y;
      w.p.push({ x, c, fn, g, alza, larg, s }); x += larg;
    });
    if (b.giustificato) for (const a of atomi) { // la barra di una frazione sporge dalle sue lettere
      if (a.k0 === undefined) continue;
      const g0 = b.car[a.k0].g, g1 = b.car[a.k1].g, sin = w.c[0].k === a.k0 ? Math.max(0, g0.x - a.x1) : 0;
      if (sin) { for (const q of w.p) q.x += sin; x += sin; }
      if (w.c.at(-1).k === a.k1) x += Math.max(0, a.x2 - g1.x - g1.w);
    }
    w.larg = x;
  }
  function spazio() { // spazio tra parole
    const s = b.car.filter((c, i) => c.u === " " && !c.capo && b.car[i - 1]?.g && b.car[i + 1]?.g && b.car[i - 1].r === b.car[i + 1].r).map(c => { const i = b.car.indexOf(c), x = b.car[i - 1].g, y = b.car[i + 1].g; return y.x - x.x - x.w; });
    const F = b.righe[0].g[0].F, c = codice(F, " "), n = (c ? F.larg(c) : 250) / 1000 * b.sz * b.righe[0].g[0].hz;
    return !b.giustificato && s.length ? mediana(s) : n || .25 * b.sz;
  }
  const tra = (a, c) => { // accanto a una frazione resta lo spazio che c'era; se il testo non è giustificato, anche tra le altre parole
    if (c.attacco) { const v = a.c.at(-1), s = c.c[0]; return v.g && s.g && s.k === v.k + 1 && s.r === v.r ? s.g.x - v.g.x - v.g.w : 0; }
    if (a.box || c.box) return a.box?.dx ?? c.box?.sx ?? normale;
    if (b.giustificato || c.stacco === undefined) return normale;
    const r = b.car[c.stacco].r, s = b.car.slice(0, c.stacco).findLast(x => x.g && x.u.trim()), d = b.car.slice(c.stacco).find(x => x.g && x.u.trim());
    return s?.r === r && d?.r === r ? Math.max(.1 * b.sz, d.g.x - s.g.x - s.g.w) : normale;
  };
  const simboli = w => w.box || w.c.every(s => MATE.test(s.st.F.base) || SEGNI.test(s.u));
  const lega = parole.map((w, i) => i > 0 && !!simboli(w) && !!simboli(parole[i - 1])); // meglio non spezzare una formula breve

  const miei = new Set(atomi.flatMap(a => a.blocco ?? [])), altri = pag.blocchi.filter(x => x !== b && !miei.has(x)), R = Math.max(b.righe.length > 1 || b.centrato ? b.x2 : destra(pag, b, altri), ...atomi.map(a => a.x2));
  const libera = y => y - .3 * b.sz > pag.box.y + 30 && !altri.some(a => a.righe.some(l => l.x2 > b.x1 && l.x1 < R && l.y - .28 * l.sz < y + .85 * b.sz && l.y + .85 * l.sz > y - .28 * b.sz));
  const riga = n => n < b.righe.length ? { y: b.righe[n].y, x: b.righe[n].x1 } : { y: b.righe.at(-1).y - (n - b.righe.length + 1) * b.passo, x: (b.righe[1] ?? b.righe[0]).x1, extra: true };
  const maxLarg = b.centrato && b.righe.length === 1 ? Math.min(.8 * pag.box.width, 2 * ((b.x1 + b.x2) / 2 - pag.box.x - 40)) : null;

  function impagina(stringi) {
    const out = []; let w = 0, n = r0;
    while (w < parole.length) {
      const q = riga(n);
      if (q.extra && !libera(q.y)) return { troppo: w, out };
      // Da qui in poi le righe sono identiche a prima: ci si ferma.
      const primaL = parole[w].c[0] ?? {};
      if (n > r0 && !q.extra && primaL.k !== undefined && primaL.k > finoA && primaL.k === b.righe[n].da && stringi === 1) return { out, fino: n };
      // I pezzi di una formula a sé non si rimescolano: ogni riga resta quella che è.
      const riga_ = pura ? parole[w].c.find(s => s.r !== undefined)?.r : undefined;
      const largo = pura ? Infinity : maxLarg ?? R - (b.centrato ? b.x1 : q.x), ini = w; let x = 0;
      while (w < parole.length) {
        const agg = (w > ini ? tra(parole[w - 1], parole[w]) * stringi : 0) + parole[w].larg * stringi;
        const minimo = b.giustificato ? .82 : .985; // un testo giustificato può stringere un poco gli spazi
        if (pura && w > ini && riga_ !== undefined && (parole[w].c.find(s => s.r !== undefined)?.r ?? riga_) !== riga_) break;
        let dopo = 0; for (let e = w + 1; e < parole.length && lega[e] && !lega[w]; e++) dopo += (tra(parole[e - 1], parole[e]) + parole[e].larg) * stringi;
        if (dopo > .4 * largo) dopo = 0;
        if (w > ini && x + agg + dopo - (1 - minimo) * normale * (w - ini) > largo + .6) break;
        x += agg; w++;
      }
      out.push({ ini, fin: w, larg: x, largo, ...q, n }); n++;
    }
    return { out, fino: b.righe.length };
  }
  let esito, str = 1;
  for (str of [1, .97, .94, .91]) { esito = impagina(str); if (esito.troppo === undefined) break; }
  if (esito.troppo !== undefined) {
    const oltre = parole.slice(esito.troppo).reduce((t, w) => t + w.c.length + !w.attacco, 0);
    throw Error(`Il testo è troppo lungo per lo spazio di questo paragrafo: in un PDF le righe sotto non si spostano. Accorcialo di circa ${oltre} caratteri.`);
  }

  // I pezzi di una formula a sé (numeratore, denominatore) restano dove sono: si cambia solo ciò che ci sta.
  if (pura && parole.length && esito.out.some(o => !b.righe[o.n] || Math.abs(o.larg - (b.righe[o.n].x2 - b.righe[o.n].x1)) > .75 * b.sz)) throw Error(PEZZI);

  // ---- si tolgono le lettere vecchie e si scrivono quelle nuove al loro posto
  const toccate = new Set(b.righe.slice(r0, esito.fino)), mossi = atomi.filter(a => toccate.has(a.l)), posti = []; // posti: dove finisce ogni lettera
  const via = new Set([...[...toccate].flatMap(l => l.g), ...mossi.flatMap(a => a.g)]);
  const perOp = new Map();
  for (const g of via) { if (!perOp.has(g.i)) perOp.set(g.i, new Set()); perOp.get(g.i).add(g); }
  if (!perOp.size) return null;
  const dove = Math.min(...perOp.keys()), o0 = pag.ops[dove], inv = inversa(o0.g.ctm);
  const n4 = v => { const s = (Math.abs(v) < 1e-7 ? 0 : v).toFixed(6).replace(/\.?0+$/, ""); return s === "-0" ? "0" : s; };
  const hex = c => "<" + Array.from(c, x => x.charCodeAt(0).toString(16).padStart(2, "0")).join("") + ">";
  let agg = "";
  if (esito.out.length) {
    agg = " 0 Tc 0 Tw 0 Ts ";
    for (const l of esito.out) {
      const ultimaRiga = l.fin === parole.length, vuoti = l.fin - l.ini - 1;
      let sp = normale * str, x = b.centrato && !pura ? (b.x1 + b.x2) / 2 - l.larg / 2 : l.x;
      if (b.giustificato && vuoti && (!ultimaRiga || l.larg > l.largo)) { const s = sp + (l.largo - l.larg) / vuoti; if (s < 2.6 * normale) sp = s; }
      const pezzi = [];
      const segui = (a, dx) => { a.nuovo = { dx, y: l.y }; for (const g of a.g) pezzi.push({ c: g.c, fn: g.fn, g, x: g.x + dx, larg: g.w, alza: g.y - a.l.y }); };
      for (let w = l.ini; w < l.fin; w++) {
        const P = parole[w], qui = P.p.map(q => ({ ...q, x: x + q.x * str })); pezzi.push(...qui);
        for (const q of qui) posti.push({ s: q.s, x1: q.x, x2: q.x + q.larg * str, l });
        if (P.box) segui(P.box, x - P.box.x1);
        else for (const a of mossi) { const m = a.k0 === undefined ? [] : qui.filter(q => nel(q.s, a.k0, a.k1)); if (!m.length || a.nuovo) continue; const x1 = Math.min(...m.map(q => q.x)), x2 = Math.max(...m.map(q => q.x + q.larg * str)), g0 = b.car[a.k0].g, g1 = b.car[a.k1].g; a.stira = [x1 - g0.x, x2 - g1.x - g1.w]; segui(a, (a.stira[0] + a.stira[1]) / 2); }
        if (w + 1 < l.fin && parole[w].p.length && !parole[w + 1].attacco) { // lo spazio si scrive, se il carattere ce l'ha: chi copia il testo lo ritrova
          const u = parole[w].p.at(-1), c = u.fn === u.g.fn ? codice(u.g.F, " ") : u.fn.startsWith("PostillaAsia") ? undefined : " ";
          if (c !== undefined) pezzi.push({ ...u, x: x + parole[w].larg * str, c, larg: u.fn === u.g.fn ? u.g.F.larg(c) / 1000 * u.g.sz * u.g.hz : .25 * u.g.sz });
        }
        x += parole[w].larg * str + (w + 1 < l.fin ? tra(P, parole[w + 1]) * str + sp - normale * str : 0);
      }
      let t = null, stato = "";
      for (const q of pezzi) {
        const g = q.g, y = l.y + q.alza, s = [q.fn, n4(g.sz), n4(g.hz), g.col, n4(y), n4(g.ob), g.Tr].join("|");
        if (s !== stato) {
          if (t !== null) agg += t + "] TJ ";
          const m = per([1, 0, g.ob, 1, q.x, y], inv);
          agg += `${g.col} ${n4(g.Tr)} Tr ${n4(g.hz * str * 100)} Tz /${q.fn} ${n4(g.sz)} Tf ${m.map(n4).join(" ")} Tm `;
          t = "["; stato = s; x = q.x;
        }
        const scarto = -(q.x - x) * 1000 / (g.sz * g.hz * str);
        if (Math.abs(scarto) > .5) t += n4(Math.round(scarto * 10) / 10);
        t += hex(q.c); x = q.x + q.larg * str;
      }
      if (t !== null) agg += t + "] TJ\n";
    }
    const g = o0.g; // si rimette tutto com'era
    agg += `${g.col} ${n4(g.Tr)} Tr ${n4(g.Tz * 100)} Tz ${n4(g.Tc)} Tc ${n4(g.Tw)} Tw ${n4(g.Ts)} Ts /${g.fn} ${n4(g.sz)} Tf ${o0.Tl.map(n4).join(" ")} Tm `;
    const av = per(o0.T, inversa(o0.Tl))[4]; // quanto si era già avanzati nella riga
    if (Math.abs(av) > 1e-4) agg += `[${n4(-av * 1000 / (g.sz * g.Tz))}] TJ `;
  }
  // ---- linee, evidenziature e collegamenti seguono le loro lettere
  const spostate = new Map(), sposta = (e, dove) => spostate.set(e.e, dove); // dove: [{ x1, x2, dy }]
  for (const a of mossi) for (const e of a.e) sposta(e, !a.nuovo ? [] : [{ x1: e.x1 + (a.stira?.[0] ?? a.nuovo.dx), x2: e.x2 + (a.stira?.[1] ?? a.nuovo.dx), dy: a.nuovo.y - a.l.y }]);
  for (const t of tratti.filter(t => toccate.has(t.l))) {
    const g0 = b.car[t.k0].g, g1 = b.car[t.k1].g, r = [];
    for (const l of esito.out) { const m = posti.filter(q => q.l === l && nel(q.s, t.k0, t.k1)); if (m.length) r.push({ x1: Math.min(...m.map(q => q.x1)), x2: Math.max(...m.map(q => q.x2)), dy: l.y - t.l.y }); }
    if (r.length) { r[0].x1 += t.x1 - g0.x; r.at(-1).x2 += t.x2 - g1.x - g1.w; }
    if (t.link) { const m = r.sort((a, c) => c.x2 - c.x1 - a.x2 + a.x1)[0], e = t.da[0]; e.e.metti(m ? [m.x1, e.y1 + m.dy, m.x2, e.y2 + m.dy] : [0, 0, 0, 0]); } else t.da.forEach((e, i) => sposta(e, i ? [] : r));
  }
  const cambi_ = [];
  for (const f of new Set([...spostate.keys()].map(e => e.f))) {
    const dis = f.pezzi.map(e => {
      const src = pag.testo.slice(e.da, e.a) + " " + f.op, d = spostate.get(e); if (!d) return src;
      // Un ritaglio fatto su misura, come quello che salta le gambe delle lettere, non vale più: si disegna prima.
      const q = /^f/i.test(f.op) && f.g.fuori && f.g.clip !== o0.g.clip ? f.g.fuori : null;
      if (q) { for (const { x1, x2, dy } of d) { const k = (x2 - x1) / (e.x2 - e.x1); cambi_.push([q.da, q.da, `q ${f.g.col} ${per(per(f.g.ctm, [k, 0, 0, 1, x1 - k * e.x1, dy]), inversa(q.g.ctm)).map(n4).join(" ")} cm ${src} Q `]); } return ""; }
      return d.map(({ x1, x2, dy }) => { const k = (x2 - x1) / (e.x2 - e.x1), M = [k, 0, 0, 1, x1 - k * e.x1, dy]; return `q ${per(per(f.g.ctm, M), inversa(f.g.ctm)).map(n4).join(" ")} cm ${src} Q`; }).join(" ");
    });
    cambi_.push([f.da, f.a, dis.join(" ") + " "]);
  }
  for (const [i, tolte] of perOp) {
    const o = pag.ops[i], arr = o.op === "TJ" ? o.args[0] : [o.args.at(-1)], mie = pag.let.filter(g => g.i === i);
    let r = " [";
    arr.forEach((e, k) => {
      if (typeof e === "number") { r += ` ${n4(e)} `; return; }
      let h = "";
      for (const g of mie.filter(g => g.k === k)) {
        if (!tolte.has(g)) { h += g.c; continue; }
        if (h) { r += hex(h); h = ""; }
        r += ` ${n4(-g.av * 1000 / o.g.sz)} `;
      }
      if (h) r += hex(h);
    });
    // Tc e Tw valgono anche per lo spostamento: è già dentro `av`
    let s = r + "] TJ";
    if (o.op === "'" || o.op === '"') s = (o.op === '"' ? `${n4(o.args[0])} Tw ${n4(o.args[1])} Tc ` : "") + "T* " + (i === dove ? agg : "") + s; else if (i === dove) s = agg + s;
    cambi_.push([o.da, o.a, s + " "]);
  }
  let out = pag.testo;
  for (const [da, a, s] of cambi_.sort((a, b) => b[0] - a[0])) out = out.slice(0, da) + s + out.slice(a);
  return out;
}
const lineaDi = (b, g) => b.righe.find(l => l.g.includes(g)) ?? b.righe[0];
/** Fin dove può arrivare una riga sola: il bordo destro degli altri testi della stessa colonna, o il margine. */
function destra(pag, b, altri) {
  const col = altri.filter(a => a.righe.length > 1 && !(mate(a) && !/\p{L}{3}/u.test(a.testo)) && a.x1 < b.x2 && a.x2 > b.x1 && Math.abs(a.sz - b.sz) < b.sz), stessa = altri.filter(a => a.x1 > b.x2 && a.righe.some(l => Math.abs(l.y - b.righe[0].y) < b.sz));
  const margine = pag.box.x + pag.box.width - Math.max(30, Math.min(72, b.x1 - pag.box.x));
  let r = col.length ? Math.max(...col.map(a => a.x2), ...altri.filter(a => Math.abs(a.x1 - b.x1) < b.sz && Math.abs(a.sz - b.sz) < .15 * b.sz).map(a => a.x2)) : margine;
  if (r - b.x1 < .4 * (margine - b.x1) && !altri.some(a => a.x1 > r + .5 * b.sz)) r = margine; // solo righe corte: non dicono dov'è il margine
  return Math.max(b.x2, Math.min(r, ...stessa.map(a => a.x1 - .4 * b.sz)));
}
