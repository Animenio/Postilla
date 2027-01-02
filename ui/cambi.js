// Che cosa è cambiato davvero in un documento: si confronta tutto il testo di prima con quello di adesso, e non ciò che l'AI dice di aver fatto.
// Contano le parole: a capo, sillabazione e righe che si spostano no. Formattazione e figure non si confrontano.
// Nessuna dipendenza dalla pagina: si prova da solo in test/cambi.test.mjs.
import { legature, norm, oneLine } from "./testo.js";

const L = "(?![\\u3040-\\u30ff\\u3400-\\u9fff])[\\p{L}\\p{N}\\p{M}]", PAROLA = new RegExp(`[\\u3040-\\u30ff\\u3400-\\u9fff]|(?:${L})+(?:[-\\u00ad\\u2010\\u2011]\\n?(?:${L})+)*|\\S`, "gu"), SPEZZATA = /[-\u2010\u2011]\n/g;
/** Parole di un testo, con la posizione. Una parola divisa a fine riga ha due forme: con il trattino e senza. */
const parole = raw => [...raw.matchAll(PAROLA)].map(m => {
  const t = legature(m[0].replace(/\u00ad\n?/g, "")).normalize("NFC"), due = /[-\u2010\u2011]\n/.test(t);
  return { da: m.index, a: m.index + m[0].length, k: due ? t.replace(SPEZZATA, "") : t, ...due && { trattino: t.replace(/\n/g, "") } };
});
export const testo = (raw, pezzi = [], margini = []) => ({ raw, pezzi, margini, parole: parole(raw), get norma() { const v = norm(raw); Object.defineProperty(this, "norma", { value: v }); return v; } });

/** Tutto il testo di un documento di pdf.js, con il posto di ogni pezzo. `fuori(p)`: intestazioni, piè di pagina e numeri, che stanno a parte. */
export async function leggi(pdf, fuori) {
  let raw = ""; const pezzi = [], margini = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const { items, styles } = await (await pdf.getPage(p)).getTextContent({ includeMarkedContent: true }), via = await fuori(p);
    items.filter(i => i.str !== undefined).forEach((it, i) => {
      const q = { p, at: raw.length, str: it.str, x: it.transform[4], y: it.transform[5], h: it.height, w: it.width, font: styles[it.fontName]?.fontFamily };
      if (via.has(i)) { if (it.str.trim()) margini.push(q); return; }
      if (it.str) pezzi.push(q);
      raw += it.str + (it.hasEOL ? "\n" : "");
    });
    if (raw && !raw.endsWith("\n")) raw += "\n";
  }
  return testo(raw, pezzi, margini);
}

let misura;
/** Rettangolo di una parte di un pezzo di testo. Le lettere non sono larghe uguali: si misura quanto occupa davvero ciò che precede. */
export function rettangolo({ str, x, y, h, w, font }, a, b) {
  misura ??= globalThis.document?.createElement("canvas").getContext("2d") ?? { measureText: s => ({ width: s.length }) };
  misura.font = `100px ${font ?? "sans-serif"}`;
  const largo = k => w * misura.measureText(str.slice(0, k)).width / (misura.measureText(str).width || 1);
  return [x + largo(a), y - .22 * h, x + largo(b), y + .88 * h].map(v => Math.round(v * 10) / 10);
}
export function mergeRects(rs) {
  const out = [];
  for (const r of rs) {
    const l = out.at(-1), h = r[3] - r[1];
    if (l) {
      const over = Math.min(l[3], r[3]) - Math.max(l[1], r[1]);
      if (over > .5 * Math.min(h, l[3] - l[1]) && r[0] - l[2] < 1.5 * h && l[0] - r[2] < 1.5 * h) {
        l[0] = Math.min(l[0], r[0]); l[1] = Math.min(l[1], r[1]); l[2] = Math.max(l[2], r[2]); l[3] = Math.max(l[3], r[3]);
        continue;
      }
    }
    out.push([...r]);
  }
  return out;
}
/** Dove sta nelle pagine il testo da `da` ad `a`. */
function aree(t, da, a) {
  const out = [];
  for (const q of t.pezzi) {
    const i = Math.max(0, da - q.at), j = Math.min(q.str.length, a - q.at);
    if (i >= j || !q.str.slice(i, j).trim()) continue;
    if (out.at(-1)?.pagina !== q.p) out.push({ pagina: q.p, rett: [] });
    out.at(-1).rett.push(rettangolo(q, i, j));
  }
  for (const x of out) x.rett = mergeRects(x.rett);
  return out;
}

/** Tratti diversi tra due elenchi di parole: [a0, a1, b0, b1]. Le parole uniche in comune dividono i testi lunghi in parti brevi. */
function tratti(A, B) {
  const out = [], metti = (a0, a1, b0, b1) => { const u = out.at(-1); if (u && u[1] === a0 && u[3] === b0) { u[1] = a1; u[3] = b1; } else out.push([a0, a1, b0, b1]); };
  (function tra(a0, a1, b0, b1) {
    while (a0 < a1 && b0 < b1 && A[a0] === B[b0]) { a0++; b0++; }
    while (a0 < a1 && b0 < b1 && A[a1 - 1] === B[b1 - 1]) { a1--; b1--; }
    if (a0 === a1 && b0 === b1) return;
    if (a0 === a1 || b0 === b1) return metti(a0, a1, b0, b1);
    if ((a1 - a0) * (b1 - b0) <= 1e6) {
      const n = b1 - b0 + 1, T = new Uint32Array((a1 - a0 + 1) * n), at = (a, b) => (a - a0) * n + b - b0;
      for (let a = a1 - 1; a >= a0; a--) for (let b = b1 - 1; b >= b0; b--) T[at(a, b)] = A[a] === B[b] ? T[at(a + 1, b + 1)] + A[a].length : Math.max(T[at(a + 1, b)], T[at(a, b + 1)]);
      for (let a = a0, b = b0; a < a1 || b < b1;) {
        if (a < a1 && b < b1 && A[a] === B[b]) { a++; b++; }
        else if (b === b1 || a < a1 && T[at(a + 1, b)] >= T[at(a, b + 1)]) metti(a, ++a, b, b); else metti(a, a, b, ++b);
      }
      return;
    }
    const conta = (X, i, j) => { const m = new Map(); for (; i < j; i++) m.set(X[i], m.has(X[i]) ? -1 : i); return m; };
    const mb = conta(B, b0, b1), code = [], coppie = [];
    for (const [k, a] of conta(A, a0, a1)) { // la sequenza più lunga di parole uniche nello stesso ordine
      const b = mb.get(k); if (a < 0 || b === undefined || b < 0) continue;
      let i = 0, j = code.length; while (i < j) { const m = i + j >> 1; if (code[m].b < b) i = m + 1; else j = m; }
      code[i] = { a, b, su: code[i - 1] };
    }
    for (let c = code.at(-1); c; c = c.su) coppie.unshift(c);
    if (!coppie.length) return metti(a0, a1, b0, b1);
    for (const c of coppie) { tra(a0, c.a, b0, c.b); a0 = c.a + 1; b0 = c.b + 1; }
    tra(a0, a1, b0, b1);
  })(0, A.length, 0, B.length);
  return out;
}
/** I tratti diversi tra due testi, senza ciò che è solo andato a capo in un altro punto. */
function diversi(x, y) {
  const voc = t => new Set(t.parole.filter(w => !w.trattino).map(w => w.k)), vx = voc(x), vy = voc(y);
  const chiavi = (t, altro) => t.parole.map(w => w.trattino && altro.has(w.trattino) ? w.trattino : w.k), A = chiavi(x, vy), B = chiavi(y, vx);
  const uniti = s => s.replace(/\n/g, "");
  return { A, B, l: tratti(A, B).filter(([a0, a1, b0, b1]) => uniti(fetta(x, a0, a1)) !== uniti(fetta(y, b0, b1))) };
}
const fetta = (t, i, j) => i < j ? t.raw.slice(t.parole[i].da, t.parole[j - 1].a) : "";

/** Le parole [i, j) del passaggio di una nota. Tra più punti uguali vince quello con lo stesso testo intorno. */
function passaggio(t, cerco, prima, dopo, certo) {
  const q = norm(cerco ?? "").out, { out, map } = t.norma, pre = norm(prima ?? "").out, post = norm(dopo ?? "").out;
  let meglio = null;
  for (let i = q ? out.indexOf(q) : -1; i >= 0; i = out.indexOf(q, i + 1)) {
    let s = 0, e = 0;
    while (s < pre.length && out[i - 1 - s] === pre[pre.length - 1 - s]) s++;
    while (e < post.length && out[i + q.length + e] === post[e]) e++;
    if (!meglio || s + e > meglio.punti) meglio = { i, punti: s + e };
  }
  if (!meglio || !certo && q.length < 12 && meglio.punti < 6) return null;
  const da = map[meglio.i], a = map[meglio.i + q.length - 1] + 1, i = t.parole.findIndex(w => w.a > da);
  let j = i; while (j < t.parole.length && t.parole[j].da < a) j++;
  return [i, j];
}

/** Dove sta nelle pagine un testo che si conosce per intero, con ciò che lo precede e lo segue; null se non c'è. */
export function dove(t, cerco, prima, dopo) {
  const r = passaggio(t, cerco, prima, dopo, true);
  return r && r[0] >= 0 && r[0] < r[1] ? aree(t, t.parole[r[0]].da, t.parole[r[1] - 1].a) : null;
}

const segno = s => s.replace(/\s+/g, " ").trim().replace(/\b(?:\d{1,3}|[ivxl]{1,6})\b/gi, "#"); // i numeri di pagina cambiano da soli
/**
 * I cambiamenti da `prima` a `ora`, in ordine. `nota` è la nota che li ha chiesti; null se nessuna nota copre quel punto.
 * Una correzione messa da Postilla ha `originale` e `scritto`: si sa con precisione dove comincia e dove finisce.
 */
export function confronta(prima, ora, note) {
  const { A, B, l } = diversi(prima, ora), vecchi = [], nuovi = [];
  for (const n of note) {
    if (!n.testo) continue;
    const messa = !!n.originale;
    if (!messa && n.tipo === "domanda") continue; // a una domanda si risponde senza toccare il testo
    const v = passaggio(prima, n.originale || n.testo, n.prima, n.dopo, messa), u = messa && passaggio(ora, n.scritto, n.prima, n.dopo, true);
    if (v) vecchi.push({ n, messa, i: v[0], j: v[1] });
    if (u) nuovi.push({ n, i: u[0], j: u[1] });
  }
  const copre = ([a0, a1, b0, b1]) => {
    const v = vecchi.filter(r => r.i <= a0 && a1 <= r.j), u = nuovi.find(r => r.i <= b0 && b1 <= r.j);
    return v.find(r => !r.messa && (a0 < a1 || r.i < a0 && a0 < r.j))?.n ?? (u && v.some(r => r.messa) || b0 === b1 && v.some(r => r.messa && !r.n.scritto) ? v.find(r => r.messa).n
      : u && (b0 < b1 || u.i < b0 && b0 < u.j) && norm(u.n.originale).out.includes(norm(fetta(prima, a0, a1)).out) ? u.n : null); // una correzione sopra un'altra
  };
  /** «molto bello» -> «molto molto bello»: quale dei due è nuovo? Se uno dei posti possibili è in una nota, è quello. */
  const posti = function* ([a0, a1, b0, b1], su, giu) {
    yield [a0, a1, b0, b1];
    if (a0 < a1 && b0 < b1) return;
    const X = a0 < a1 ? A : B, i = a0 < a1 ? a0 : b0, j = a0 < a1 ? a1 : b1;
    for (let s = 1; s <= su && X[i - s] === X[j - s]; s++) yield [a0 - s, a1 - s, b0 - s, b1 - s];
    for (let s = 0; s < giu && X[i + s] === X[j + s]; s++) yield [a0 + s + 1, a1 + s + 1, b0 + s + 1, b1 + s + 1];
  };
  const mx = new Set(prima.margini.map(m => segno(m.str))), my = new Set(ora.margini.map(m => segno(m.str)));
  const spostato = (s, m) => s.trim() && s.split("\n").every(r => !r.trim() || m.has(segno(r))); // una riga che ora passa per intestazione, o non più
  const out = [];
  for (let [k, h] of l.entries()) {
    if (h[0] === h[1] && spostato(fetta(ora, h[2], h[3]), mx) || h[2] === h[3] && spostato(fetta(prima, h[0], h[1]), my)) continue;
    // Una correzione messa da Postilla si riconosce in uno qualsiasi di quei posti; per le altre, nel dubbio il cambiamento è fuori dalla nota.
    const pp = [...posti(h, h[2] - (l[k - 1]?.[3] ?? 0), (l[k + 1]?.[2] ?? B.length) - h[3])], di = pp.map(copre), i = di.findIndex(n => n?.originale);
    const nota = i >= 0 ? di[i] : di.every(Boolean) ? di[0] : null;
    h = pp[i] ?? pp.find(p => /[\p{L}\p{N}]/u.test(p[2] < p[3] ? B[p[2]] : A[p[0]])) ?? h; // «Una frase.» e non «. Una frase»
    const u = out.at(-1);
    if (u && u.nota === (nota?.id ?? null) && h[2] - u.h[3] <= 2 && h[0] - u.h[1] === h[2] - u.h[3]) { u.h[1] = h[1]; u.h[3] = h[3]; } // due cambi quasi attaccati si leggono insieme
    else out.push({ nota: nota?.id ?? null, h: [...h] });
  }
  const cambi = out.map(({ nota, h: [a0, a1, b0, b1] }) => {
    let r;
    if (b0 < b1) r = aree(ora, ora.parole[b0].da, ora.parole[b1 - 1].a);
    else { // tolto: si segna il punto tra la parola di prima e quella dopo
      const w = ora.parole[b0 - 1] ?? ora.parole[b0], x = w ? aree(ora, w.da, w.a).at(-1) : null, q = x?.rett.at(-1), dx = q && (b0 ? q[2] : q[0]);
      r = q ? [{ pagina: x.pagina, rett: [[dx, q[1], dx + 1.5, q[3]]] }] : [];
    }
    // Poche parole intorno: «e» al posto di «,» da solo non dice nulla.
    const su = oneLine(fetta(ora, Math.max(0, b0 - 4), b0)), giu = oneLine(fetta(ora, b1, Math.min(b1 + 4, ora.parole.length)));
    return { nota, su, giu, prima: oneLine(fetta(prima, a0, a1)), dopo: oneLine(fetta(ora, b0, b1)), tolto: b0 === b1, pagina: r[0]?.pagina ?? 1, aree: r };
  });
  // Intestazioni e piè di pagina: basta una volta, anche se si ripetono su ogni pagina.
  const nudo = s => s.replace(/\s+/g, ""), corpo = t => t.corpo ??= nudo(segno(t.raw));
  const soli = (t, altri, altro) => [...new Map(t.margini.filter(m => !altri.has(segno(m.str)) && !corpo(altro).includes(nudo(segno(m.str)))).map(m => [segno(m.str), m])).values()];
  const via = soli(prima, my, ora), nuove = soli(ora, mx, prima);
  for (let i = 0; i < Math.max(via.length, nuove.length); i++) {
    const v = via[i], m = nuove[i];
    cambi.push({ nota: null, prima: v ? oneLine(v.str) : "", dopo: m ? oneLine(m.str) : "", tolto: !m, pagina: Math.min(m?.p ?? v.p, ora.pezzi.at(-1)?.p ?? 1), aree: m ? [{ pagina: m.p, rett: [rettangolo(m, 0, m.str.length)] }] : [] });
  }
  return cambi;
}

/**
 * Il testo di prima, con dentro anche ciò che l'utente ha appena cambiato da sé (da `o` a `n`): così resta diverso solo ciò che ha cambiato l'AI.
 * Dove l'utente ha ritoccato proprio un cambiamento dell'AI il testo di prima non si muove, e quel punto resta segnato.
 */
export function aggiorna(prima, o, n) {
  const ai = diversi(prima, o).l; let { raw } = prima;
  const qui = i => { let d = 0; for (const [a0, a1, b0, b1] of ai) { if (b1 < i || b1 === i && b0 < b1) d = a1 - b1; else if (b0 <= i) return -1; } return i + d; };
  for (const [a0, a1, b0, b1] of diversi(o, n).l.reverse()) {
    const i = qui(a0), j = a0 < a1 ? qui(a1 - 1) + 1 : i; if (i < 0 || j - i !== a1 - a0) continue;
    const da = i < j ? prima.parole[i].da : prima.parole[i - 1]?.a ?? 0, a = i < j ? prima.parole[j - 1].a : da, s = fetta(n, b0, b1);
    raw = raw.slice(0, da) + (i < j ? s : s && ` ${s} `) + raw.slice(a);
  }
  return testo(raw, [], prima.margini);
}
