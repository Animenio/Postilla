// Intestazioni, piè di pagina e numeri di pagina: si riconoscono per non farli finire nelle note
// quando una selezione li attraversa. Nel dubbio una riga resta testo.
const FASCIA = .15, LATO = .08, VICINE = [-1, 1, -2, 2, -3, 3];
const NUMERO = /^\W*(?:(?:pag(?:ina|e|\.)?|p\.)\s*)?(\d{1,4}|[ivxlc]{1,7})(?:\s*(?:\/|di|of|su)\s*\d{1,4})?\W*$/i;
const impronta = s => s.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
const romano = s => [...s.toLowerCase()].map(c => ({ i: 1, v: 5, x: 10, l: 50, c: 100 })[c]).reduce((t, v, i, a) => t + (v < (a[i + 1] ?? 0) ? -v : v), 0);
const valore = s => /^\d/.test(s) ? +s : romano(s);
/** Il numero di pagina che una riga può contenere: da solo, all'inizio o alla fine. */
function numeri(testo) {
  const solo = NUMERO.exec(testo);
  if (solo) return [valore(solo[1])];
  return [/^(\d{1,4})(?=\s)/.exec(testo), /\s(\d{1,4})(?:\s*(?:\/|di|of|su)\s*\d{1,4})?$/.exec(testo)].filter(Boolean).map(m => +m[1]);
}

/** Righe di una pagina dall'alto in basso, con i pezzi di testo che le compongono. `v` è la vista a scala 1. */
export function righe(items, v) {
  const out = [], lati = [], [a, b, c, d, e, f] = v.transform;
  let artefatti = []; // i PDF con struttura, come quelli di Word, dichiarano che cosa non è testo
  let i = -1;
  for (const it of items) {
    if (it.str === undefined) {
      if (it.type === "endMarkedContent") artefatti.pop(); else artefatti.push(it.tag === "Artifact");
      continue;
    }
    i++;
    if (!it.str.trim()) continue;
    const t = it.transform, x = a * t[4] + c * t[5] + e, y = b * t[4] + d * t[5] + f;
    if (Math.abs(b * t[0] + d * t[1]) > Math.abs(a * t[0] + c * t[1])) { lati.push({ i, x: x / v.width }); continue; }
    out.push({ y, x, h: it.height || Math.hypot(t[2], t[3]), str: it.str, i, art: artefatti.includes(true) });
  }
  out.sort((p, q) => p.y - q.y || p.x - q.x);
  const linee = [];
  for (const p of out) {
    const l = linee.at(-1);
    if (l && p.y - l.y < Math.max(2, .35 * Math.min(p.h, l.h))) { l.pezzi.push(p); l.h = Math.max(l.h, p.h); } else linee.push({ y: p.y, h: p.h, pezzi: [p] });
  }
  for (const l of linee) {
    l.pezzi.sort((p, q) => p.x - q.x);
    l.testo = l.pezzi.map(p => p.str).join(" ").replace(/\s+/g, " ").trim();
    l.art = l.pezzi.every(p => p.art); l.imp = impronta(l.testo); l.num = numeri(l.testo); l.solo = NUMERO.test(l.testo);
    l.alto = l.y / v.height;
  }
  return { linee, lati, n: i + 1 };
}

/** Indici dei pezzi di testo di `p` che stanno fuori dal testo. `pagina(p)` dà le righe di una pagina, o null. */
export async function fuori(p, pagina) {
  const qui = await pagina(p), ris = new Set();
  if (!qui) return ris;
  const altre = (await Promise.all(VICINE.map(async k => ({ k, r: await pagina(p + k) })))).filter(a => a.r);
  const passi = [qui, ...altre.map(a => a.r)].flatMap(r => r.linee.slice(1).map((l, i) => l.y - r.linee[i].y)).filter(s => s > 3).sort((x, y) => x - y);
  const passo = passi[passi.length >> 1] ?? 14;
  // Una riga è certa se il documento la dichiara o se il numero segue quello delle pagine vicine;
  // una riga che si ripete deve anche essere staccata dal testo: l'intestazione di una tabella non lo è.
  const giudica = l => {
    if (l.art) return 2;
    let ripetuta = false;
    for (const { k, r } of altre) for (const m of r.linee) {
      // La prima pagina di un articolo ha spesso il numero in fondo e le altre in cima: conta la sequenza.
      if (l.solo && (m.alto < FASCIA || m.alto > 1 - FASCIA) && l.num.some(n => m.num.includes(n + k))) return 2;
      if (Math.abs(m.alto - l.alto) > .006) continue;
      if (l.num.some(n => m.num.includes(n + k))) ripetuta = true;
      if (!l.solo && m.imp === l.imp) ripetuta = true;
    }
    return ripetuta ? 1 : l.solo && l.num[0] === p ? 1 : 0;
  };
  for (const linee of [qui.linee, [...qui.linee].reverse()]) {
    const prese = [];
    for (const l of linee) {
      const g = (linee === qui.linee ? l.alto < FASCIA : l.alto > 1 - FASCIA) && giudica(l);
      if (!g) break;
      prese.push(g);
    }
    while (prese.length && prese.at(-1) < 2) {
      const l = linee[prese.length - 1], dopo = linee[prese.length];
      if (dopo && Math.abs(dopo.y - l.y) > 1.3 * passo) break;
      prese.pop();
    }
    for (let i = 0; i < prese.length; i++) for (const q of linee[i].pezzi) ris.add(q.i);
  }
  // Scritte in verticale sul bordo, come «Scaricato da…» o la sigla di arXiv.
  if (qui.lati.length <= 4) for (const l of qui.lati) if (l.x < LATO || l.x > 1 - LATO) ris.add(l.i);
  return ris;
}

/** Per un documento di pdf.js: pagina -> indici fuori dal testo, calcolati una volta sola. */
export function perDocumento(pdf) {
  const pagine = new Map(), esiti = new Map();
  const una = (m, p, f) => { if (!m.has(p)) m.set(p, f()); return m.get(p); };
  const pagina = p => p < 1 || p > pdf.numPages ? null : una(pagine, p, async () => {
    const g = await pdf.getPage(p);
    return righe((await g.getTextContent({ includeMarkedContent: true, disableNormalization: true })).items, g.getViewport({ scale: 1 }));
  });
  return p => una(esiti, p, () => fuori(p, pagina).catch(() => new Set()));
}
