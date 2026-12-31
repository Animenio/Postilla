// Confronto tra codifiche dello stesso documento: sovrapposizioni, corrispondenze, decisioni e misure di accordo. Niente interfaccia.
// Quattro cose restano sempre distinte: testo in comune, righe in comune, stessa categoria, stessa idea. L'ultima la decide una persona.
import { norm } from "./testo.js";

// ------------------------------------------------------------ categorie e passaggi a confronto
const chiave = s => norm(String(s ?? "")).out.replaceAll("_", "");
/** La categoria di un'evidenza nello schema del progetto: per identificativo, codice o nome. Altrimenti resta quella della codifica. */
export function categoriaComune(e, schemi, schema) {
  const sua = schemi?.[e.schema]?.categorie?.find(c => c.id === e.categoria) ?? Object.values(schemi ?? {}).flatMap(s => s.categorie ?? []).find(c => c.id === e.categoria);
  const c = schema.categorie.find(c => c.id === e.categoria) ?? (sua && (schema.categorie.find(c => chiave(c.codice) && chiave(c.codice) === chiave(sua.codice)) ?? schema.categorie.find(c => chiave(c.nome) === chiave(sua.nome))));
  return c ?? { id: "x-" + chiave(sua?.nome ?? e.categoria), nome: sua?.nome ?? "?", codice: sua?.codice ?? "", colore: "#a5b4cc", estranea: true };
}
/**
 * I passaggi di un documento, da tutte le codifiche. `fonti`: [{ serie, nome, tipo, documenti }]. La chiave non cambia tra una versione e
 * l'altra della stessa codifica. `trovate`: posizioni verificate aprendo il documento, per i passaggi arrivati senza.
 */
export function nodi(fonti, k, { schema, trovate = {} }) {
  return fonti.flatMap((f, i) => { const d = f.documenti[k]; return Object.entries(d?.evidenze ?? {}).map(([id, e]) => {
    const key = `${f.serie}/${id}`, t = trovate[key]?.posizioni ? trovate[key] : null, ora = t ? { ...e, posizioni: t.posizioni, testo_da: t.testo_da, testo_a: t.testo_a, versione: t.versione, esito: "esatta" } : e;
    return { key, f: i, id, e: ora, c: categoriaComune(e, d.schemi, schema), righe: t?.righe_sha256 ?? d.documento?.versioni?.[e.versione]?.righe_sha256, idee: e.idee.map(i => d.idee?.[i]?.testo).filter(Boolean), nelTesto: trovate[key] ? !!t : null };
  }); });
}

// ------------------------------------------------------------ sovrapposizioni
const parole = new WeakMap();
/** Gruppi di tre parole di una citazione: dicono quanto due citazioni hanno in comune anche senza la posizione. */
function terne(e) {
  if (!parole.has(e)) { const w = (e.citazione ?? "").normalize("NFKD").replace(/\p{M}|[\u00ad\u200b-\u200d]/gu, "").toLowerCase().match(/[\u3040-\u30ff\u3400-\u9fff]|(?:(?![\u3040-\u30ff\u3400-\u9fff])[\p{L}\p{N}])+/gu) ?? [], s = new Set(); if (w.length < 3) { if (w.length) s.add(w.join(" ")); } else for (let i = 0; i + 2 < w.length; i++) s.add(w[i] + " " + w[i + 1] + " " + w[i + 2]); parole.set(e, s); }
  return parole.get(e);
}
/**
 * Quanto testo hanno in comune due passaggi: `corto`, parte del più breve contenuta nell'altro; `unione`, parte comune sul totale.
 * Sulla posizione esatta se è lo stesso file con lo stesso testo numerato, altrimenti sulle parole. Null se non si può dire.
 */
export function sovrapposizione(a, b) {
  const x = a.e, y = b.e, esito = (comune, la, lb, come) => ({ comune, corto: comune / Math.min(la, lb), unione: comune / (la + lb - comune), come });
  if (x.versione && x.versione === y.versione && a.righe && a.righe === b.righe && x.testo_da != null && y.testo_da != null && x.testo_a > x.testo_da && y.testo_a > y.testo_da)
    return esito(Math.max(0, Math.min(x.testo_a, y.testo_a) - Math.max(x.testo_da, y.testo_da)), x.testo_a - x.testo_da, y.testo_a - y.testo_da, "posizione");
  if (!x.citazione && !y.citazione) { // due aree della pagina: si confrontano i rettangoli
    const r = e => e.posizioni[0]?.rett?.length ? [e.posizioni[0].pagina, ...e.posizioni[0].rett.reduce((m, r) => [Math.min(m[0], r[0]), Math.min(m[1], r[1]), Math.max(m[2], r[2]), Math.max(m[3], r[3])], [1e9, 1e9, -1e9, -1e9])] : null, p = r(x), q = r(y);
    if (!p || !q || !x.versione || x.versione !== y.versione) return null;
    const area = z => (z[3] - z[1]) * (z[4] - z[2]), w = Math.min(p[3], q[3]) - Math.max(p[1], q[1]), h = Math.min(p[4], q[4]) - Math.max(p[2], q[2]);
    return area(p) > 0 && area(q) > 0 ? esito(p[0] === q[0] && w > 0 && h > 0 ? w * h : 0, area(p), area(q), "area") : null;
  }
  const s = terne(x), t = terne(y);
  if (!s.size || !t.size) return null;
  let n = 0; for (const w of s.size < t.size ? s : t) if ((s.size < t.size ? t : s).has(w)) n++;
  return esito(n, s.size, t.size, "parole");
}
/** Righe in comune sul totale delle righe toccate. Null se una delle due non ha righe, o se i file sono diversi. */
export function righeComuni(a, b) {
  if (a.e.versione && b.e.versione && a.e.versione !== b.e.versione) return null;
  const p = a.e.posizioni ?? [], q = b.e.posizioni ?? [];
  if (!p.length || !q.length || ![...p, ...q].every(x => x.riga_da)) return null;
  const quante = l => l.reduce((n, x) => n + x.riga_a - x.riga_da + 1, 0);
  let c = 0; for (const x of p) for (const y of q) if (x.pagina === y.pagina) c += Math.max(0, Math.min(x.riga_a, y.riga_a) - Math.max(x.riga_da, y.riga_da) + 1);
  return { comune: c, unione: c / (quante(p) + quante(q) - c) };
}

// ------------------------------------------------------------ corrispondenze
export const coppia = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
/**
 * Le unità del confronto in un documento. Le corrispondenze confermate da una persona valgono sempre; le altre si propongono quando
 * il testo in comune arriva almeno a `soglia` della citazione più breve, un passaggio per codifica, dalla coppia più simile.
 * Una proposta dice soltanto «stesso punto del testo»: che l'idea sia la stessa resta da confermare.
 */
export function gruppi(l, legami = {}, soglia = .5) {
  const crea = () => { const su = l.map((_, i) => i), trova = i => { while (su[i] !== i) i = su[i] = su[su[i]]; return i; }; return { trova, unisci: (a, b) => { su[trova(b)] = trova(a); } }; };
  const tutti = crea(), certi = crea(), posto = new Map(l.map((n, i) => [n.key, i])), no = new Set(), candidate = [];
  for (const [k, v] of Object.entries(legami)) {
    const [a, b] = k.split("|").map(x => posto.get(x));
    if (a == null || b == null) continue;
    if (v.esito === "stessa") { tutti.unisci(a, b); certi.unisci(a, b); } else no.add(k);
  }
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i].f !== l[j].f && !no.has(coppia(l[i].key, l[j].key))) {
    const t = sovrapposizione(l[i], l[j]);
    if (t && t.corto >= soglia && t.comune > 0) candidate.push([i, j, l[i].c.id === l[j].c.id ? 1 : 0, t.unione]);
  }
  candidate.sort((x, y) => y[2] - x[2] || y[3] - x[3] || (coppia(l[x[0]].key, l[x[1]].key) < coppia(l[y[0]].key, l[y[1]].key) ? -1 : 1));
  const membri = new Map(); l.forEach((_, i) => { const r = tutti.trova(i); membri.set(r, [...membri.get(r) ?? [], i]); });
  for (const [i, j] of candidate) {
    const a = tutti.trova(i), b = tutti.trova(j);
    if (a === b) continue;
    const x = membri.get(a), y = membri.get(b), f = new Set(x.map(n => l[n].f));
    if (y.some(n => f.has(l[n].f)) || x.some(n => y.some(m => no.has(coppia(l[n].key, l[m].key))))) continue;
    tutti.unisci(a, b); membri.set(a, [...x, ...y]); membri.delete(b);
  }
  const dove = n => [n.e.posizioni?.[0]?.pagina ?? 1e6, n.e.posizioni?.[0]?.riga_da ?? 1e6, n.e.testo_da ?? 1e9];
  return [...membri.values()].map(m => {
    const nodi = m.map(i => l[i]).sort((a, b) => a.f - b.f || (a.key < b.key ? -1 : 1)), parti = new Map(m.map(i => [l[i].key, certi.trova(i)]));
    return { id: nodi.map(n => n.key).sort().join("+"), nodi, confermato: new Set(parti.values()).size === 1, insieme: (a, b) => parti.get(a.key) === parti.get(b.key) };
  }).sort((a, b) => { const x = a.nodi.map(dove).sort(ordine)[0], y = b.nodi.map(dove).sort(ordine)[0]; return ordine(x, y) || (a.id < b.id ? -1 : 1); });
}
const ordine = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
/** La categoria che una codifica dà a un'unità: null se ne dà più d'una, perché allora non c'è un valore da confrontare. */
export const categoriaDiFonte = (g, f) => { const c = new Map(g.nodi.filter(n => n.f === f).map(n => [n.c.id, n.c])); return c.size === 1 ? [...c.values()][0] : null; };
/** In che cosa differiscono i passaggi di un gruppo. */
export function differenze(g) {
  const { nodi: l } = g, out = { fonti: [...new Set(l.map(n => n.f))], categoria: false, sottocategoria: false, interpretazione: false, posizione: false, testo: null, righe: null };
  out.categoria = new Set(l.map(n => n.c.id)).size > 1;
  out.sottocategoria = !out.categoria && new Set(l.map(n => chiave(n.e.sottocategoria))).size > 1;
  const testi = f => new Set(l.map(n => norm(f(n.e) ?? "").out).filter(Boolean));
  out.interpretazione = testi(e => e.interpretazione).size > 1 || testi(e => e.parafrasi).size > 1;
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i].f !== l[j].f) {
    const t = sovrapposizione(l[i], l[j]), r = righeComuni(l[i], l[j]);
    if (t && (!out.testo || t.unione < out.testo.unione)) out.testo = t;
    if (r && (!out.righe || r.unione < out.righe.unione)) out.righe = r;
  }
  out.posizione = !!out.righe && out.righe.unione < 1;
  return out;
}
/** Passaggi della stessa codifica con la stessa categoria e quasi lo stesso testo: forse sono doppioni. Lo dice, non li tocca. */
export function doppioni(l, soglia = .8) {
  const out = new Map(), metti = (a, b) => out.set(a.key, [...out.get(a.key) ?? [], b.key]);
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i].f === l[j].f && l[i].c.id === l[j].c.id && !l[i].e.idee.some(x => l[j].e.idee.includes(x))) {
    const t = sovrapposizione(l[i], l[j]);
    if (t && t.unione >= soglia) { metti(l[i], l[j]); metti(l[j], l[i]); }
  }
  return out;
}

// ------------------------------------------------------------ decisioni
/** La decisione che vale per ogni gruppo. Se il gruppo è cambiato dopo la decisione, `vecchia`: va guardata di nuovo. */
export function decise(l, decisioni = {}) {
  const intere = new Map(), per = new Map();
  for (const [id, d] of Object.entries(decisioni)) { const v = { id, ...d }; intere.set([...d.membri].sort().join("+"), v); for (const m of d.membri) per.set(m, v); }
  const out = new Map();
  for (const g of l) { const d = intere.get(g.id), v = d ?? g.nodi.map(n => per.get(n.key)).find(Boolean); if (v) out.set(g.id, { ...v, vecchia: !d }); }
  return out;
}

// ------------------------------------------------------------ misure
export const frazione = (num, den, perche = "") => den > 0 ? { valore: num / den, num, den } : { valore: null, num, den, perche: perche || "nessuna_unita" };
/** Kappa di Cohen su coppie di valori [a, b]. Non esiste se il caso darebbe già accordo pieno: tutte le unità con lo stesso valore. */
export function kappa(coppie) {
  const n = coppie.length, a = new Map(), b = new Map(); let uguali = 0;
  for (const [x, y] of coppie) { if (x === y) uguali++; a.set(x, (a.get(x) ?? 0) + 1); b.set(y, (b.get(y) ?? 0) + 1); }
  if (!n) return { valore: null, unita: 0, perche: "nessuna_unita" };
  let atteso2 = 0; for (const [k, v] of a) atteso2 += v * (b.get(k) ?? 0); // interi, per riconoscere senza errori il caso limite
  const po = uguali / n, pe = atteso2 / (n * n);
  if (atteso2 === n * n) return { valore: null, unita: n, uguali, po, pe, perche: "un_solo_valore" };
  return { valore: (po - pe) / (1 - pe), unita: n, uguali, po, pe };
}
/** Alfa di Krippendorff per valori nominali. `unita`: elenchi di valori, uno per codifica; null dove manca. Conta solo dove ce ne sono almeno due. */
export function alfa(unita) {
  const o = new Map(); let n = 0, usate = 0, accordo = 0;
  for (const u of unita) {
    const v = u.filter(x => x != null); if (v.length < 2) continue;
    usate++; n += v.length;
    const c = new Map(); for (const x of v) c.set(x, (c.get(x) ?? 0) + 1);
    for (const [k, q] of c) { o.set(k, (o.get(k) ?? 0) + q); accordo += q * (q - 1) / (v.length - 1); }
  }
  if (!usate) return { valore: null, unita: 0, valori: 0, perche: "nessuna_unita" };
  const s = [...o.values()].reduce((a, q) => a + q * (q - 1), 0);
  if (o.size < 2) return { valore: null, unita: usate, valori: n, perche: "un_solo_valore" };
  return { valore: 1 - (n - 1) * (n - accordo) / (n * (n - 1) - s), unita: usate, valori: n, osservato: 1 - accordo / n, atteso: (n * (n - 1) - s) / (n * (n - 1)) };
}

/**
 * Tutte le misure. `docs`: [{ k, gruppi, decise }]; `fonti`: come in nodi(). Con `provvisorio` le corrispondenze proposte contano come
 * confermate. Ogni misura dice su che cosa è calcolata; se le condizioni non ci sono, il valore è null e `perche` lo spiega.
 */
export function misure({ fonti, docs, schema, provvisorio = false }) {
  const analizza = (f, k) => !!fonti[f].documenti[k]?.analizzato, coppie = fonti.flatMap((_, a) => fonti.slice(a + 1).map((_, i) => [a, a + 1 + i])), has = (g, f) => g.nodi.some(n => n.f === f);
  const insieme = (g, a, b) => provvisorio || g.nodi.some(x => x.f === a && g.nodi.some(y => y.f === b && g.insieme(x, y)));
  const out = { estrazione: [], classificazione: [], presenza: [], riferimento: [], tutte: {} };
  for (const [a, b] of coppie) {
    const comuni = docs.filter(d => analizza(a, d.k) && analizza(b, d.k)), sospesi = comuni.filter(d => d.gruppi.some(g => has(g, a) && has(g, b) && !insieme(g, a, b))), usati = comuni.filter(d => !sospesi.includes(d)), tra = [a, b];
    let entrambi = 0, soloA = 0, soloB = 0, esclusi = 0; const cat = [];
    for (const g of usati.flatMap(d => d.gruppi)) {
      const x = has(g, a), y = has(g, b);
      if (x && y) { entrambi++; const p = categoriaDiFonte(g, a), q = categoriaDiFonte(g, b); if (p && q) cat.push([p.id, q.id]); else esclusi++; } else if (x) soloA++; else if (y) soloB++;
    }
    const conto = { tra, documenti: usati.length, sospesi: sospesi.length, nonComuni: docs.length - comuni.length, entrambi, soloA, soloB, esclusi };
    out.estrazione.push({ ...conto, jaccard: frazione(entrambi, entrambi + soloA + soloB), f1: frazione(2 * entrambi, 2 * entrambi + soloA + soloB) });
    out.classificazione.push({ ...conto, accordo: frazione(cat.filter(([x, y]) => x === y).length, cat.length), kappa: kappa(cat) });
    // Ogni categoria dello schema in ogni documento: qui esistono anche i «no» comuni, e non serve abbinare i passaggi.
    const celle = comuni.flatMap(d => schema.categorie.map(c => tra.map(f => d.gruppi.some(g => g.nodi.some(n => n.f === f && n.c.id === c.id)) ? "si" : "no")));
    out.presenza.push({ tra, documenti: comuni.length, categorie: schema.categorie.length, si: celle.filter(([x, y]) => x === "si" && y === "si").length, no: celle.filter(([x, y]) => x === "no" && y === "no").length, accordo: frazione(celle.filter(([x, y]) => x === y).length, celle.length), kappa: kappa(celle) });
  }
  if (fonti.length > 1) {
    const chiari = docs.filter(d => provvisorio || d.gruppi.every(g => g.confermato));
    out.tutte.classificazione = { documenti: chiari.length, ...alfa(chiari.flatMap(d => d.gruppi.map(g => fonti.map((_, f) => categoriaDiFonte(g, f)?.id ?? null)))) };
    out.tutte.presenza = { documenti: docs.length, ...alfa(docs.flatMap(d => schema.categorie.map(c => fonti.map((_, f) => analizza(f, d.k) ? d.gruppi.some(g => g.nodi.some(n => n.f === f && n.c.id === c.id)) ? "si" : "no" : null)))) };
  }
  // Precision, Recall e F1: contro il riferimento riconciliato, e solo dove è completo.
  const pronti = docs.filter(d => d.gruppi.every(g => { const x = d.decise.get(g.id); return x && !x.vecchia && (g.confermato || provvisorio); }));
  fonti.forEach((_, f) => {
    let vp = 0, fp = 0, fn = 0, vpc = 0; const qui = pronti.filter(d => analizza(f, d.k));
    for (const d of qui) for (const g of d.gruppi) {
      const x = d.decise.get(g.id), sua = has(g, f);
      if (x.esito === "inclusa") { if (sua) { vp++; if (categoriaDiFonte(g, f)?.id === x.evidenza.categoria) vpc++; } else fn++; } else if (sua) fp++;
    }
    const m = v => ({ precision: frazione(v, vp + fp), recall: frazione(v, vp + fn), f1: frazione(2 * v, 2 * vp + fp + fn) });
    out.riferimento.push({ f, documenti: qui.length, incompleti: docs.length - pronti.length, vp, fp, fn, vpc, passaggi: m(vp), categorie: m(vpc), contribuisce: pronti.some(d => [...d.decise.values()].some(x => x.esito === "inclusa" && x.da?.startsWith(fonti[f].serie + "/"))) });
  });
  return out;
}
/** Sotto queste unità una misura si calcola ma dice poco: è una prudenza d'uso comune, non una soglia statistica. */
export const POCHE = 30;
