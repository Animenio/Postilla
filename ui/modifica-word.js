// Modifica il testo di un .docx: cambia solo le lettere toccate, dentro i pezzi di testo che ci sono già.
// Formattazione, commenti, note e campi restano come sono; il testo prodotto da un campo (es. Zotero) non si tocca.
import { apriZip } from "./zip.js";
import { differenze } from "./confronto.js";

const PARTI = /^word\/(document|footnotes|endnotes|header\d*|footer\d*)\.xml$/;
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const esc = s => s.replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Ciò che conta per riconoscere un testo: niente spazi, trattini, accenti, legature, maiuscole (come text.rs). */
export function norma(s) {
  let out = ""; const da = [];
  for (let i = 0; i < s.length;) {
    const c = String.fromCodePoint(s.codePointAt(i));
    for (let x of c.normalize("NFKD")) {
      if (/[\s\p{M}\-\u00ad\u2010-\u2015\u2212\u200b-\u200d]/u.test(x)) continue;
      if ("‘’‛".includes(x)) x = "'"; else if ("“”„".includes(x)) x = '"';
      for (const l of x.toLowerCase()) for (let k = 0; k < l.length; k++) { out += l[k]; da.push(i); }
    }
    i += c.length;
  }
  return { out, da };
}

/** Paragrafi di una parte, con ogni lettera e i byte che occupa nell'XML. */
export function paragrafi(xml) {
  const out = [], pila = [], re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]+>|[^<]+/g;
  let salta = 0, campi = 0, campoSemplice = 0, inT = null, m;
  while ((m = re.exec(xml))) {
    const t = m[0], at = m.index, p = pila.at(-1);
    if (t[0] !== "<") {
      if (inT && p && !salta) for (const [x] of t.matchAll(/&(?:#x?[0-9a-f]+|\w+);|[\s\S]/gi)) {
        const i = at + (inT.n ?? 0); inT.n = (inT.n ?? 0) + x.length;
        const u = x[0] !== "&" || x.length === 1 ? x : ENT[x.slice(1, -1)] ?? String.fromCodePoint(/^&#x/i.test(x) ? parseInt(x.slice(3), 16) : parseInt(x.slice(2), 10) || 32);
        for (let k = 0; k < u.length; k++) p.car.push({ u: u[k], da: i, a: i + x.length, t: inT, fermo: campi > 0 || campoSemplice > 0 });
      }
      continue;
    }
    const chiude = t[1] === "/", vuoto = t.endsWith("/>"), nome = /^<\/?([^\s/>]+)/.exec(t)?.[1];
    if (nome === "w:txbxContent" || nome === "mc:Fallback") { if (!vuoto) salta += chiude ? -1 : 1; continue; }
    if (salta) continue;
    if (nome === "w:p") {
      if (vuoto) continue;
      if (chiude) { p.a = at + t.length; pila.pop(); } else { pila.push({ da: at, car: [], speciali: 0 }); out.push(pila.at(-1)); }
    } else if (nome === "w:t") {
      if (vuoto) continue;
      if (chiude) inT = null; else inT = { da: at, a: at + t.length, tag: t, n: 0 };
    } else if (nome === "w:fldChar") {
      const k = /w:fldCharType="(\w+)"/.exec(t)?.[1];
      if (k === "begin") { campi++; if (p) p.speciali++; } else if (k === "end") campi = Math.max(0, campi - 1);
    } else if (nome === "w:fldSimple") { if (!vuoto) campoSemplice += chiude ? -1 : 1; if (p) p.speciali++; }
    else if (p && !chiude) {
      if ((nome === "w:tab" && /^<w:tab\s*\/>$/.test(t)) || nome === "w:br" || nome === "w:cr") p.car.push({ u: nome === "w:tab" ? "\t" : "\n", da: at, a: at + t.length, fermo: true, segno: true });
      else if (/^(w:sectPr|w:drawing|w:pict|w:object|w:footnoteReference|w:endnoteReference|w:commentReference|m:oMath)$/.test(nome)) p.speciali++;
    }
  }
  return out;
}

export async function apri(byte) {
  const zip = apriZip(byte), parti = [];
  for (const nome of zip.nomi.filter(n => PARTI.test(n)).sort((a, b) => a.includes("document") ? -1 : b.includes("document") ? 1 : 0)) {
    const xml = await zip.testo(nome), par = paragrafi(xml).filter(p => p.car.some(c => c.u.trim()));
    for (const p of par) { p.testo = p.car.map(c => c.u).join(""); p.norma = norma(p.testo); }
    parti.push({ nome, xml, par });
  }
  return {
    /** Trova nel file il paragrafo che si vede nella pagina. `prima` e `dopo` sono i paragrafi vicini, `at` il punto toccato. */
    trova(testo, prima, dopo, at = 0) {
      const togli = testo.replace(/^\s*(?:[•·▪◦‣–—*-]|\(?[\dA-Za-z]{1,4}(?:[.)]\d*)+)\s+/, "");
      const righe = [testo, ...(togli !== testo ? [togli] : [])], a = norma(prima).out, b = norma(dopo).out;
      for (const q0 of righe) {
        const q = norma(q0).out;
        if (!q) continue;
        let meglio = null;
        for (const s of parti) s.par.forEach((p, i) => {
          for (let k = p.norma.out.indexOf(q); k >= 0; k = p.norma.out.indexOf(q, k + 1)) {
            const su = (s.par.slice(Math.max(0, i - 2), i).map(x => x.norma.out).join("") + p.norma.out.slice(0, k)), giu = p.norma.out.slice(k + q.length) + s.par.slice(i + 1, i + 3).map(x => x.norma.out).join("");
            let v = 0; while (v < 60 && v < a.length && su.at(-1 - v) === a.at(-1 - v) && su.length > v) v++;
            let w = 0; while (w < 60 && w < b.length && giu[w] === b[w]) w++;
            const punti = v + w + (q.length === p.norma.out.length ? 5 : 0);
            if (!meglio || punti > meglio.punti) meglio = { parte: s, p, k, punti, pari: 1 }; else if (punti === meglio.punti) meglio.pari++;
          }
        });
        if (meglio && !(meglio.pari > 1 && q.length < 40 && meglio.punti < 8)) {
          // dal punto toccato nella pagina al punto del testo di Word
          const n = norma(q0.slice(0, Math.max(0, at - (testo.length - q0.length)))).out.length, i = meglio.p.norma.da[Math.min(meglio.k + n, meglio.p.norma.da.length - 1)] ?? 0;
          return { parte: meglio.parte.nome, p: meglio.p, testo: meglio.p.testo, at: meglio.k + n >= meglio.p.norma.da.length ? meglio.p.testo.length : i };
        }
      }
      return null;
    },
    async riscrivi({ parte, p }, nuovo) {
      const s = parti.find(x => x.nome === parte), xml = cambia(s.xml, p, nuovo);
      if (xml === null) return null;
      await zip.metti(parte, xml);
      return zip.chiudi();
    },
  };
}

const CAMPO = "Qui il testo è prodotto da un campo di Word, per esempio una citazione di Zotero: si cambia da Word.";
export function cambia(xml, p, nuovo) {
  const cambi = differenze(p.testo, nuovo);
  if (!cambi.length) return null;
  // Tolto tutto il testo, sparisce anche il paragrafo; resta se contiene altro o se è l'unico della cella.
  if (!nuovo.trim() && !p.speciali && !p.car.some(c => c.fermo)) {
    const su = /<\/w:p>\s*$|<w:p(?: [^>]*)?\/>\s*$/.test(xml.slice(Math.max(0, p.da - 400), p.da)), giu = /^\s*<w:p[ >\/]/.test(xml.slice(p.a, p.a + 40));
    if (su || giu) return xml.slice(0, p.da) + xml.slice(p.a);
  }
  const ins = []; // [da, a, testo]
  for (const h of cambi) {
    const tolte = p.car.slice(h.da, h.a);
    if (tolte.some(c => c.fermo && !c.segno)) throw Error(CAMPO);
    if (tolte.some(c => c.segno) && h.testo.includes("\n")) throw Error("Gli a capo di Word non si possono aggiungere da qui.");
    for (const c of tolte) if (ins.at(-1)?.[0] !== c.da) ins.push([c.da, c.a, ""]);
    const testo = h.testo.replace(/[\t\n]+/g, " ");
    if (!testo) continue;
    // Si scrive accanto alla lettera di prima, con la sua formattazione; altrimenti accanto a quella dopo.
    const buona = c => c && !c.fermo, sost = tolte.find(buona), prima = p.car[h.da - 1], dopo = p.car[h.a];
    const at = sost ? sost.da : buona(prima) ? prima.a : buona(dopo) ? dopo.da : null;
    if (at === null) throw Error(CAMPO);
    ins.push([at, at, esc(testo), (sost ?? (buona(prima) ? prima : dopo)).t]);
  }
  for (const t of new Set([...ins.filter(i => i[3]).map(i => i[3]), ...p.car.filter(c => c.t && ins.some(i => i[0] === c.da)).map(c => c.t)]))
    if (!t.tag.includes("xml:space")) ins.push([t.a - 1, t.a - 1, ' xml:space="preserve"']);
  // all'inverso; allo stesso punto prima si toglie, poi si scrive
  ins.map((x, i) => [...x.slice(0, 3), i]).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[3] - a[3]).forEach(([da, a, s]) => { xml = xml.slice(0, da) + s + xml.slice(a); });
  return xml;
}
