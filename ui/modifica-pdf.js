// Modifica il testo di un PDF: riconosce i paragrafi e riscrive quello cambiato dentro la pagina.
// Il vecchio testo viene tolto davvero, non coperto. Le righe che non cambiano restano intatte, byte per byte.
import { operatori, lettere, inversa, per } from "./pdf-pagina.js";
import { carattere, codice, latin } from "./pdf-font.js";
import { differenze } from "./confronto.js";

let L, prova; // pdf-lib si carica solo quando serve
const mediana = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
const VOCE = /^(?:[•·▪◦‣–]|\(?\d{1,3}[.)]|\(?[a-z][.)]|\[\d{1,3}\])\s/i;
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
    pag.blocchi = paragrafi(let_, mb);
    pagine.set(p, pag);
    return pag;
  }

  /** Carattere di riserva, aggiunto alla pagina con un nome suo. */
  function riserva(pag, nome) {
    if (!nuovi.has(nome)) nuovi.set(nome, d.embedStandardFont(nome));
    const f = nuovi.get(nome), chiave = "Postilla" + nome.replace(/\W/g, "");
    pag.nodo.setFontDictionary(N.of(chiave), f.ref);
    return { chiave, larg: u => f.widthOfTextAtSize(u, 1000), scrivi: u => { const c = latin(f.encodeText(u).asBytes()); if (c === "?" && u !== "?") throw Error(); return c; } };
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
function paragrafi(tutte, box) {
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
  for (const l of righe) {
    while (l.g.length && !(l.g.at(-1).u ?? "?").trim()) l.g.pop();
    l.prima = 0; // larghezza della prima parola
    for (const g of l.g) { if (g.u === " " || l.prima && g.x - l.g[0].x - l.prima > .17 * l.sz) break; l.prima = g.x + g.w - l.g[0].x; }
  }
  righe.sort((a, b) => b.y - a.y || a.x1 - b.x1);
  const bl = [];
  for (const l of righe) {
    const sopra = bl.filter(b => {
      const u = b.righe.at(-1), v = u.y - l.y, sovr = Math.min(b.x2, l.x2) - Math.max(b.x1, l.x1);
      if (v <= .5 * l.sz || v > 2.3 * l.sz || Math.abs(u.sz - l.sz) > .08 * l.sz || sovr < .5 * Math.min(l.x2 - l.x1, b.x2 - b.x1)) return false;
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
  const divisi = bl.flatMap(b => {
    const fianco = b.righe.filter(l => righe.some(m => m !== l && !b.righe.includes(m) && Math.abs(m.y - l.y) < .3 * l.sz)).length;
    return b.righe.length > 1 && fianco >= .6 * b.righe.length && mediana(b.righe.map(parole)) <= 3 ? b.righe.map(l => ({ righe: [l], x1: l.x1, x2: l.x2, passo: null })) : [b];
  });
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
    else if (fine?.u !== " ") car.push({ u: " ", r, capo: true });
  });
  let at = 0;
  for (const c of car) { c.at = at; at += c.u.length; }
  const sz = mediana(b.righe.map(l => l.sz)), g0 = b.righe[0].g[0];
  const pieni = b.righe.slice(0, -1).filter(l => Math.abs(l.x2 - b.x2) < .4).length;
  const stile = { grazie: g0.F.grazie, fisso: g0.F.fisso, grassetto: mediana(b.righe[0].g.map(g => +g.F.grassetto)) > 0, corsivo: mediana(b.righe[0].g.map(g => +g.F.corsivo)) > 0 };
  const centro = box.x + box.width / 2, solo = b.righe.length === 1;
  return { ...b, id, car, testo: car.map(c => c.u).join(""), sz, passo: b.passo ?? 1.2 * sz, y1: b.righe.at(-1).y - .28 * sz, y2: b.righe[0].y + .95 * sz, stile, modificabile,
    giustificato: pieni >= 2 && pieni >= (b.righe.length - 1) * .8,
    centrato: solo ? Math.abs((b.x1 + b.x2) / 2 - centro) < 2 && b.x2 - b.x1 < .7 * box.width : centrate(b.righe) };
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
  const scrivi = (t, g) => { for (const u of t) seq.push({ u, st: g, nuovo: true }); };
  for (const h of [...cambi, { da: Infinity }]) {
    for (; k < b.car.length && b.car[k].at + b.car[k].u.length <= h.da; k++) seq.push({ ...b.car[k], k, st: b.car[k].g });
    if (h.da === Infinity) break;
    const c = b.car[k], g = h.a > h.da && c?.g && c.u.trim() ? c.g : stileDi(k);
    if (c && c.at < h.da) scrivi(c.u.slice(0, h.da - c.at), c.g ?? g); // a metà di una legatura
    scrivi(h.testo, g);
    while (k < b.car.length && b.car[k].at + b.car[k].u.length <= h.a) { b.car[k].via = true; k++; }
    const d = b.car[k];
    if (d && d.at < h.a) { scrivi(d.u.slice(h.a - d.at), d.g ?? g); k++; }
  }
  while (seq.length && !seq.at(-1).u.trim() && !seq.at(-1).tratto) seq.pop();
  // Si ricomincia dalla riga in cui inizia la prima parola toccata; quelle sopra non cambiano.
  let primo = seq.findIndex((s, i) => s.nuovo || s.k !== i), r0 = b.righe.length - 1;
  if (!seq.length) r0 = 0;
  else {
    if (primo < 0) primo = seq.length;
    let w = Math.max(0, primo - 1); while (w > 0 && seq[w].u !== " ") w--;
    r0 = seq[w]?.r ?? seq.slice(0, primo + 1).findLast(s => s.r !== undefined)?.r ?? 0;
  }
  const inizio = seq.findIndex(s => s.k !== undefined && s.k >= b.righe[r0].da), daQui = seq.length ? seq.slice(r0 === 0 ? 0 : inizio < 0 ? seq.length : Math.min(inizio, primo)) : [];
  const ultimo = seq.findLastIndex((s, i) => s.nuovo || i && s.k !== undefined && seq[i - 1].k !== undefined && s.k !== seq[i - 1].k + 1);
  const finoA = ultimo < 0 ? 0 : seq[ultimo].k ?? seq.slice(ultimo).find(s => s.k !== undefined)?.k ?? Infinity;

  // parole con le loro lettere e gli scarti tra una e l'altra
  const parole = []; let p = null;
  for (const s of daQui) {
    if (s.tratto) continue;
    if (s.u === " ") { p = null; if (s.g || s.st) (parole.at(-1) ?? {}).sp = s.st ?? s.g; continue; }
    if (!p) parole.push(p = { c: [] });
    p.c.push(s);
  }
  const risolte = new Map();
  for (const w of parole) {
    const manca = w.c.some(s => s.nuovo && codice(s.st.F, s.u) === undefined);
    let x = 0; w.p = [];
    w.c.forEach((s, i) => {
      const g = s.st, v = w.c[i - 1];
      let c, larg, fn;
      if (manca || g.F !== w.c[0].st.F && s.nuovo && codice(g.F, s.u) === undefined) {
        const n = simile(g.F); if (!risolte.has(n)) risolte.set(n, riserva(n));
        const R = risolte.get(n); fn = R.chiave;
        try { c = [...s.u].map(u => R.scrivi(u)).join(""); larg = [...s.u].reduce((t, u) => t + R.larg(u), 0) / 1000 * g.sz * g.hz; }
        catch { throw Error(`Il carattere «${s.u}» non è disponibile in questo PDF.`); }
      } else if (s.nuovo) { c = codice(g.F, s.u); fn = g.fn; larg = g.F.larg(c) / 1000 * g.sz * g.hz; }
      else { c = g.c; fn = g.fn; larg = g.w; }
      // tra due lettere che erano già vicine si tiene la distanza originale
      if (v && !manca && !s.nuovo && !v.nuovo && s.k === v.k + 1 && s.r === v.r) x = w.p.at(-1).x + s.g.x - v.g.x;
      const alza = s.nuovo ? (g.y - lineaDi(b, g).y) : g.y - b.righe[s.r].y;
      w.p.push({ x, c, fn, g, alza, larg }); x += larg;
    });
    w.larg = x;
  }
  const normale = (() => { // spazio tra parole
    const s = b.car.filter((c, i) => c.u === " " && !c.capo && b.car[i - 1]?.g && b.car[i + 1]?.g && b.car[i - 1].r === b.car[i + 1].r).map(c => { const i = b.car.indexOf(c), x = b.car[i - 1].g, y = b.car[i + 1].g; return y.x - x.x - x.w; });
    const F = b.righe[0].g[0].F, c = codice(F, " "), n = (c ? F.larg(c) : 250) / 1000 * b.sz * b.righe[0].g[0].hz;
    return !b.giustificato && s.length ? mediana(s) : n || .25 * b.sz;
  })();

  const altri = pag.blocchi.filter(x => x !== b), R = b.righe.length > 1 || b.centrato ? b.x2 : destra(pag, b, altri);
  const libera = y => y - .3 * b.sz > pag.box.y + 30 && !altri.some(a => a.righe.some(l => l.x2 > b.x1 && l.x1 < R && l.y - .28 * l.sz < y + .85 * b.sz && l.y + .85 * l.sz > y - .28 * b.sz));
  const riga = n => n < b.righe.length ? { y: b.righe[n].y, x: b.righe[n].x1 } : { y: b.righe.at(-1).y - (n - b.righe.length + 1) * b.passo, x: (b.righe[1] ?? b.righe[0]).x1, extra: true };
  const maxLarg = b.centrato && b.righe.length === 1 ? Math.min(.8 * pag.box.width, 2 * ((b.x1 + b.x2) / 2 - pag.box.x - 40)) : null;

  function impagina(stringi) {
    const out = []; let w = 0, n = r0;
    while (w < parole.length) {
      const q = riga(n);
      if (q.extra && !libera(q.y)) return { troppo: w, out };
      // Da qui in poi le righe sono identiche a prima: ci si ferma.
      const primaL = parole[w].c[0];
      if (n > r0 && !q.extra && primaL.k !== undefined && primaL.k > finoA && primaL.k === b.righe[n].da && stringi === 1) return { out, fino: n };
      const largo = maxLarg ?? R - (b.centrato ? b.x1 : q.x), ini = w; let x = 0;
      while (w < parole.length) {
        const agg = (w > ini ? normale * stringi : 0) + parole[w].larg * stringi;
        const minimo = b.giustificato ? .82 : .985; // un testo giustificato può stringere un poco gli spazi
        if (w > ini && x + agg - (1 - minimo) * normale * (w - ini) > largo + .6) break;
        x += agg; w++;
      }
      out.push({ ini, fin: w, larg: x, largo, ...q, n }); n++;
    }
    return { out, fino: Math.max(n, b.righe.length) };
  }
  let esito, str = 1;
  for (str of [1, .97, .94, .91]) { esito = impagina(str); if (esito.troppo === undefined) break; }
  if (esito.troppo !== undefined) {
    const oltre = parole.slice(esito.troppo).reduce((t, w) => t + w.c.length + 1, 0);
    throw Error(`Il testo è troppo lungo per lo spazio di questo paragrafo: in un PDF le righe sotto non si spostano. Accorcialo di circa ${oltre} caratteri.`);
  }

  // ---- si tolgono le lettere vecchie e si scrivono quelle nuove al loro posto
  const via = new Set(b.righe.slice(r0, esito.fino).flatMap(l => l.g));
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
      let sp = normale * str, x = b.centrato ? (b.x1 + b.x2) / 2 - l.larg / 2 : l.x;
      if (b.giustificato && vuoti && (!ultimaRiga || l.larg > l.largo)) { const s = sp + (l.largo - l.larg) / vuoti; if (s < 2.6 * normale) sp = s; }
      const pezzi = [];
      for (let w = l.ini; w < l.fin; w++) {
        for (const q of parole[w].p) pezzi.push({ ...q, x: x + q.x * str });
        if (w + 1 < l.fin) { // lo spazio si scrive, se il carattere ce l'ha: chi copia il testo lo ritrova
          const u = parole[w].p.at(-1), c = u.fn === u.g.fn ? codice(u.g.F, " ") : " ";
          if (c !== undefined) pezzi.push({ ...u, x: x + parole[w].larg * str, c, larg: u.fn === u.g.fn ? u.g.F.larg(c) / 1000 * u.g.sz * u.g.hz : .25 * u.g.sz });
        }
        x += parole[w].larg * str + sp;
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
  let out = pag.testo;
  for (const [i, tolte] of [...perOp].sort((a, b) => b[0] - a[0])) {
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
    out = out.slice(0, o.da) + s + " " + out.slice(o.a);
  }
  return out;
}
const lineaDi = (b, g) => b.righe.find(l => l.g.includes(g)) ?? b.righe[0];
/** Fin dove può arrivare una riga sola: il bordo destro degli altri testi della stessa colonna, o il margine. */
function destra(pag, b, altri) {
  const col = altri.filter(a => a.righe.length > 1 && a.x1 < b.x2 && a.x2 > b.x1 && Math.abs(a.sz - b.sz) < b.sz), stessa = altri.filter(a => a.x1 > b.x2 && a.righe.some(l => Math.abs(l.y - b.righe[0].y) < b.sz));
  const r = col.length ? Math.max(...col.map(a => a.x2)) : pag.box.x + pag.box.width - Math.max(30, Math.min(72, b.x1 - pag.box.x));
  return Math.max(b.x2, Math.min(r, ...stessa.map(a => a.x1 - .4 * b.sz)));
}
