// Modifica il testo di un .docx: cambia solo le lettere toccate, dentro i pezzi di testo che ci sono già.
// Formattazione, commenti, note e campi restano come sono; il testo prodotto da un campo (es. Zotero) non si tocca.
// Delle equazioni si cambiano lettere e numeri; frazioni, radici ed esponenti si vedono come segni fissi: / √ ^ _.
import { apriZip } from "./zip.js";
import { differenze } from "./confronto.js";

const EQ = "Di una formula qui si cambiano lettere e numeri. Per frazioni, radici, esponenti e parentesi usa Word.";
const NOTA = "Qui c'è il numero di una nota a piè di pagina: si toglie da Word.";
const CAMPO = "Qui il testo è prodotto da un campo di Word, per esempio una citazione di Zotero: si cambia da Word.";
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
  /** Fine della lettera k del testo ridotto, nel testo vero. */
  return { out, da, fino: k => ({ fine: da[k] + String.fromCodePoint(s.codePointAt(da[k])).length }) };
}

const APICI = n => String(n).replace(/\d/g, c => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c]);
const GRECO = Object.fromEntries([..."abcdefghiklmnopqrstuwxyzABCDEFGHIKLMNOPQRSTUWXYZ"].map((c, i) => [c, [..."αβχδεφγηικλμνοπθρστυωξψζΑΒΧΔΕΦΓΗΙΚΛΜΝΟΠΘΡΣΤΥΩΞΨΖ"][i]])); // il carattere Symbol
const attr = (t, k) => new RegExp(`${k}="([^"]*)"`).exec(t)?.[1];
const PEZZI = { "m:num": 1, "m:den": 1, "m:sup": 1, "m:sub": 1, "m:e": 1, "m:deg": 1, "m:lim": 1, "m:fName": 1 };

/**
 * Paragrafi di una parte, con ogni lettera e i byte che occupa nell'XML. Una lettera `fermo` non si cambia; se è anche
 * `falso` nella pagina non c'è, o c'è in un'altra forma, e non serve a riconoscere il testo.
 */
export function paragrafi(xml) {
  const out = [], pila = [], re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]+>|[^<]+/g, contaNote = /numFmt|numRestart/.test(xml);
  let salta = 0, campi = 0, campo = null, semplice = null, inT = null, run = null, eq = null, mat = [], note = 0, m;
  while ((m = re.exec(xml))) {
    const t = m[0], at = m.index, p = pila.at(-1);
    const segna = (s, no = EQ) => { for (const u of s) p?.car.push({ u, fermo: true, falso: true, no, eq, run }); };
    if (t[0] !== "<") {
      if (inT && p && !salta && !run?.nascosto) for (const [x] of t.matchAll(/&(?:#x?[0-9a-f]+|\w+);|[\s\S]/gi)) {
        const i = at + (inT.n ?? 0); inT.n = (inT.n ?? 0) + x.length;
        const u = x[0] !== "&" || x.length === 1 ? x : ENT[x.slice(1, -1)] ?? String.fromCodePoint(/^&#x/i.test(x) ? parseInt(x.slice(3), 16) : parseInt(x.slice(2), 10) || 32);
        for (let k = 0; k < u.length; k++) p.car.push({ u: u[k], da: i, a: i + x.length, t: inT, run, eq, pezzi: eq ? mat.filter(z => PEZZI[z.nome]) : [], fermo: !!(campo || semplice), campo: campo ?? semplice });
      } else if (inT && run?.nascosto && p) p.speciali++;
      continue;
    }
    const chiude = t[1] === "/", vuoto = t.endsWith("/>"), nome = /^<\/?([^\s/>]+)/.exec(t)?.[1], fine = at + t.length;
    if (nome === "mc:Fallback" || nome === "w:moveFrom") { if (!vuoto) salta += chiude ? -1 : 1; continue; }
    if (salta) continue;
    if (nome === "w:p") {
      if (vuoto) continue;
      if (chiude) { p.a = fine; pila.pop(); ({ run, eq, mat } = p.fuori); }
      else { pila.push({ da: at, car: [], speciali: 0, fuori: { run, eq, mat } }); out.push(pila.at(-1)); run = eq = null; mat = []; } // una casella di testo sta dentro un altro paragrafo
    } else if (nome === "w:r") {
      if (vuoto) continue;
      if (chiude) { if (run) { run.a = fine; if (run.chiude) run.chiude.a = fine; } run = null; } else run = { da: at, rPr: "" };
    } else if (nome === "w:rPr" && run && !run.rPr && !chiude && !vuoto) {
      run.rPr = xml.slice(at, xml.indexOf("</w:rPr>", at) + 8); run.nascosto = /<w:vanish(?:\s*\/|\s+w:val="(?:1|true|on)")/.test(run.rPr);
    } else if (nome === "w:t" || nome === "m:t") {
      if (vuoto) continue;
      if (chiude) inT = null; else inT = { da: at, a: fine, tag: t, n: 0 };
    } else if (nome === "w:fldChar") {
      const k = attr(t, "w:fldCharType");
      if (k === "begin") { if (!campi++) campo = { da: run?.da ?? at }; if (p) p.speciali++; }
      else if (k === "end" && campi && !--campi) { if (run) run.chiude = campo; else campo.a = fine; campo = null; }
    } else if (nome === "w:fldSimple") {
      if (!vuoto) { if (chiude) { if (semplice) semplice.a = fine; semplice = null; } else semplice = { da: at }; }
      if (p) p.speciali++;
    } else if (!p) continue;
    else if (nome === "m:oMathPara" || nome === "m:oMath") {
      if (vuoto) continue;
      if (!chiude) { if (!eq) eq = { da: at, nome, para: nome === "m:oMathPara" }; } else if (eq?.nome === nome) { eq.a = fine; eq = null; mat = []; }
    } else if (eq && nome.startsWith("m:")) {
      if (vuoto) continue;
      if (chiude) {
        const x = mat.findLast(z => z.nome === nome); if (!x) continue;
        x.a = fine;
        mat = mat.slice(0, mat.indexOf(x));
        if (x.par) { // parentesi solo se servono a capire dove finisce il pezzo
          const c = p.car.slice(x.par.i);
          if (c.length > 1 && !c.every(z => /[\p{N}.,]/u.test(z.u))) { p.car.splice(x.par.i, 0, { u: "(", fermo: true, falso: true, no: EQ, eq, run: null }); segna(")"); p.car.at(-1).chiude = x; }
        }
        if (nome === "m:d") { segna(x.fine); if (x.fine) p.car.at(-1).chiude = { su: x }; } else if (nome === "m:mr") segna(";"); else if (nome === "m:m") segna("]"); else if (nome === "m:deg" && p.car.length > x.i) segna("]");
        continue;
      }
      const su = mat.at(-1), x = { nome, n: 0, i: p.car.length, su }; if (su && nome === "m:e") su.n++;
      const testa = xml.slice(at, Math.max(at, xml.indexOf("<m:e>", at)));
      if (nome === "m:nary") segna(attr(/<m:chr [^>]*>/.exec(testa.split("<m:sub>")[0])?.[0] ?? "", "m:val") || "∫");
      else if (nome === "m:rad") segna("√");
      else if (nome === "m:deg") { if (!/^<m:deg>\s*<\/m:deg>/.test(xml.slice(at, at + 40)) && /<m:t/.test(xml.slice(at, xml.indexOf("</m:deg>", at)))) segna("["); }
      else if (nome === "m:m") segna("[");
      else if (nome === "m:d") { const k = (n, v) => { const r = new RegExp(`<m:${n} [^>]*>`).exec(testa.split("</m:dPr>")[0]); return r ? attr(r[0], "m:val") ?? "" : v; }; segna(k("begChr", "(")); x.fine = k("endChr", ")"); x.sep = k("sepChr", "|"); }
      else if (nome === "m:den") segna("/"); else if (nome === "m:sup") segna("^"); else if (nome === "m:sub" || nome === "m:lim") segna("_");
      else if (nome === "m:e" && su?.n > 1) segna(su.nome === "m:d" ? su.sep : su.nome === "m:mr" ? "," : ";");
      else if (nome === "m:e" && (su?.nome === "m:func" || su?.nome === "m:nary")) segna(" ");
      if (/^m:(?:num|den|sup|sub|lim)$/.test(nome) || nome === "m:e" && su?.nome === "m:rad") x.par = { i: p.car.length };
      mat = [...mat, x];
    } else if (!chiude) {
      const segno = u => p.car.push({ u, da: at, a: fine, run, fermo: true, segno: true, campo: campo ?? semplice });
      if (nome === "w:tab" && /^<w:tab\s*\/>$/.test(t)) segno("\t"); else if (nome === "w:br" || nome === "w:cr") segno("\n"); else if (nome === "w:noBreakHyphen") segno("\u2011");
      else if (nome === "w:sym") { const k = parseInt(attr(t, "w:char") ?? "", 16) & 0xff; segno((/symbol/i.test(attr(t, "w:font") ?? "") && GRECO[String.fromCharCode(k)]) || "▫"); p.car.at(-1).falso = true; }
      else if (nome === "w:footnoteReference" || nome === "w:endnoteReference") { p.speciali++; segna(contaNote || nome === "w:endnoteReference" ? "*" : APICI(++note), NOTA); }
      else if (/^(w:sectPr|w:drawing|w:pict|w:object|w:commentReference)$/.test(nome)) p.speciali++;
    }
  }
  return out;
}

/** Quante volte compare ogni gruppo di `n` lettere: due testi simili ne hanno molti in comune, anche se non sono uguali. */
const gruppi = (s, n) => { const m = new Map(); for (let i = 0; i + n <= s.length; i++) { const g = s.slice(i, i + n); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
const comuni = (a, b) => { let t = 0; for (const [g, n] of a) t += Math.min(n, b.get(g) ?? 0); return t; };
const soloSegni = s => s.replace(/[^\p{L}\p{N}=+<>±]/gu, "");
/** Per ogni lettera di `a`, la lettera corrispondente di `b`, o -1. */
function allinea(a, b) {
  const r = new Array(a.length).fill(-1), w = b.length + 1;
  if (a.length * b.length > 3e7) return r;
  const L = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i * w + j] = a[i] === b[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
  for (let i = 0, j = 0; i < a.length && j < b.length;) if (a[i] === b[j] && L[i * w + j] === L[(i + 1) * w + j + 1] + 1) r[i++] = j++; else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) i++; else j++;
  return r;
}

export async function apri(byte) {
  const zip = apriZip(byte), parti = [];
  for (const nome of zip.nomi.filter(n => PARTI.test(n)).sort((a, b) => a.includes("document") ? -1 : b.includes("document") ? 1 : 0)) {
    const xml = await zip.testo(nome), par = paragrafi(xml).filter(p => p.car.some(c => c.u.trim()));
    for (const p of par) {
      p.testo = p.car.map(c => c.u).join(""); p.formula = p.car.some(c => c.eq);
      const n = norma(p.testo), si = n.da.map(i => !p.car[i].falso);
      p.norma = { ...n, out: [...n.out].length === n.out.length ? [...n.out].filter((_, i) => si[i]).join("") : n.out.split("").filter((_, i) => si[i]).join(""), da: n.da.filter((_, i) => si[i]) };
      const da = p.norma.da; p.norma.fino = k => ({ fine: da[k] + String.fromCodePoint(p.testo.codePointAt(da[k])).length });
    }
    parti.push({ nome, xml, par });
  }
  const tutti = parti.flatMap(s => s.par.map((p, i) => ({ s, p, i })));
  /** Quanto i paragrafi vicini nel file sono quelli vicini nella pagina: da 0 a 2. */
  const intorno = ({ s, i }, a, b) => { const x = s.par[i - 1]?.norma.out.slice(-16), y = s.par[i + 1]?.norma.out.slice(0, 16); return +!!(x && a.includes(x)) + +!!(y && b.includes(y)); };
  const migliore = (voti, minimo) => {
    const v = voti.filter(x => x.v >= minimo).sort((x, y) => y.v + .05 * y.c - x.v - .05 * x.c);
    return v[0] && (!v[1] || v[0].v + .05 * v[0].c - v[1].v - .05 * v[1].c > .03) ? v[0] : null; // nel dubbio non si apre il paragrafo sbagliato
  };
  /** Paragrafo che nella pagina ha anche altri segni: numeri di note, pezzi di formule, numerazioni di Word. */
  function simile(testo, a, b, at) {
    const q = norma(testo); if (q.out.length < 10) return null;
    const g = gruppi(q.out, 3), tot = q.out.length - 2;
    const m = migliore(tutti.map(x => ({ ...x, v: comuni(g, x.p.g3 ??= gruppi(x.p.norma.out, 3)) / tot, c: 0 })).filter(x => x.v > .3).map(x => ({ ...x, c: intorno(x, a, b) })), .55);
    if (!m) return null;
    const r = allinea(q.out, m.p.norma.out), usati = r.filter(k => k >= 0), n = norma(testo.slice(0, at)).out.length, qui = r.slice(n).find(k => k >= 0);
    if (!usati.length) return null;
    return { parte: m.s.nome, p: m.p, testo: m.p.testo, ...m.p.norma.fino(usati.at(-1)), sicuro: r[0] >= 0 && r.at(-1) >= 0 && usati.length >= .9 * r.length && usati.at(-1) - usati[0] < 1.15 * r.length, tolto: 0, at: qui === undefined ? m.p.testo.length : m.p.norma.da[qui] };
  }
  /** Un pezzo di formula (un esponente, un denominatore): si cerca la formula intera, in qualunque ordine siano i suoi pezzi. */
  function formula(pezzo, gruppo, a, b) {
    const q = soloSegni(norma(gruppo).out); if (!q) return null;
    const g = gruppi(q, 1), m = migliore(tutti.filter(x => x.p.formula).map(x => { const y = x.p.segni ??= soloSegni(x.p.norma.out); return { ...x, v: comuni(g, gruppi(y, 1)) / Math.max(q.length, y.length), c: intorno(x, a, b) }; }), .65);
    if (!m) return null;
    const p = m.p, x = norma(pezzo).out, inizio = p.norma.da.findIndex(i => p.car[i].eq), k = p.norma.out.indexOf(x, inizio), i = p.norma.da[k < 0 ? inizio : k];
    return { parte: m.s.nome, p, testo: p.testo, at: i, fine: k < 0 ? i : p.norma.fino(k + x.length - 1).fine, sicuro: false, tolto: 0 };
  }
  return {
    /**
     * Trova nel file il paragrafo che si vede nella pagina. `prima` e `dopo` sono i paragrafi vicini, `at` il punto toccato,
     * `gruppo` il testo di tutti i pezzi della formula, se quello toccato ne fa parte.
     */
    trova(testo, prima, dopo, at = 0, gruppo = "") {
      const togli = testo.replace(/^\s*(?:[•·▪◦‣–—*-]|\(?[\dA-Za-z]{1,4}(?:[.)]\d*)+)\s+/, "");
      const righe = [testo, ...(togli !== testo ? [togli] : [])], a = norma(prima).out, b = norma(dopo).out;
      if (gruppo && norma(testo).out.length < 12) return formula(testo, gruppo, a, b);
      for (const q0 of righe) {
        const q = norma(q0).out;
        if (!q) continue;
        let meglio = null;
        for (const s of parti) s.par.forEach((p, i) => {
          for (let k = p.norma.out.indexOf(q); k >= 0; k = p.norma.out.indexOf(q, k + 1)) {
            const su = (s.par.slice(Math.max(0, i - 2), i).map(x => x.norma.out).join("") + p.norma.out.slice(0, k)), giu = p.norma.out.slice(k + q.length) + s.par.slice(i + 1, i + 3).map(x => x.norma.out).join("");
            let v = 0; while (v < 60 && v < a.length && su.at(-1 - v) === a.at(-1 - v) && su.length > v) v++;
            let w = 0; while (w < 60 && w < b.length && giu[w] === b[w]) w++;
            const intero = q.length === p.norma.out.length, punti = v + w + (intero ? 5 : 0);
            if (!meglio || punti > meglio.punti) meglio = { parte: s, p, k, punti, intero, pari: 1 }; else if (punti === meglio.punti) meglio.pari++;
          }
        });
        if (meglio && !(meglio.pari > 1 && q.length < 40 && meglio.punti < 8) && !(q.length < 12 && !meglio.intero && meglio.punti < 6)) {
          // dal punto toccato nella pagina al punto del testo di Word
          const n = norma(q0.slice(0, Math.max(0, at - (testo.length - q0.length)))).out.length, i = meglio.p.norma.da[Math.min(meglio.k + n, meglio.p.norma.da.length - 1)] ?? 0;
          return { parte: meglio.parte.nome, p: meglio.p, testo: meglio.p.testo, ...meglio.p.norma.fino(meglio.k + q.length - 1), sicuro: meglio.pari === 1 && (q.length >= 40 || meglio.punti >= 8), tolto: testo.length - q0.length, at: meglio.k + n >= meglio.p.norma.da.length ? meglio.p.testo.length : i };
        }
      }
      return simile(testo, a, b, at) ?? (gruppo ? formula(testo, gruppo, a, b) : null);
    },
    async riscrivi({ parte, p }, nuovo) {
      const s = parti.find(x => x.nome === parte), xml = cambia(s.xml, p, nuovo);
      if (xml === null) return null;
      // Una formula si rilegge: se non è diventata proprio quella scritta, il file non si tocca.
      const piana = s => s.replace(/\s+/g, " ").replace(/\((.|[\d.,]+)\)/gu, "$1").trim();
      if (p.formula && nuovo.trim() && piana(paragrafi(xml).find(x => x.da === p.da)?.car.map(c => c.u).join("") ?? "") !== piana(nuovo)) throw Error(EQ);
      await zip.metti(parte, xml);
      return zip.chiudi();
    },
  };
}

/** «+3» accanto a una formula ne fa parte; una parola o una virgola no. */
const matematica = s => /^[^\s\p{L}]*\p{L}?[^\s\p{L}]*$/u.test(s) && /[\d+\-−=<>*/±×·]/.test(s);
export function cambia(xml, p, nuovo) {
  const stile = c => c.eq ? "eq" : c.run?.rPr ?? "";
  const cambi = differenze(p.testo, nuovo).map(h => {
    // Una parola fatta di pezzi diversi, come m²: le lettere uguali restano dove sono, e l'esponente resta un esponente.
    const c = p.car.slice(h.da, h.a);
    if (!c.length || !c.some(x => x.eq) && c.every(x => stile(x) === stile(c[0]))) return h;
    let { da, a, testo } = h;
    while (da < a && testo && p.testo[da] === testo[0]) { da++; testo = testo.slice(1); }
    while (a > da && testo && p.testo[a - 1] === testo.at(-1)) { a--; testo = testo.slice(0, -1); }
    return { da, a, testo };
  }).filter(h => h.a > h.da || h.testo);
  if (!cambi.length) return null;
  // Tolto tutto il testo, sparisce anche il paragrafo; resta se contiene altro o se è l'unico della cella.
  if (!nuovo.trim() && !p.speciali && !p.car.some(c => c.fermo && !c.eq)) {
    const su = /<\/w:p>\s*$|<w:p(?: [^>]*)?\/>\s*$/.test(xml.slice(Math.max(0, p.da - 400), p.da)), giu = /^\s*<w:p[ >\/]/.test(xml.slice(p.a, p.a + 40));
    if (su || giu) return xml.slice(0, p.da) + xml.slice(p.a);
  }
  const ins = [], scritte = new Set(), via = new Set(); // ins: [da, a, testo, pezzo di testo]
  for (const h of cambi) {
    const tolte = p.car.slice(h.da, h.a), intere = new Set([...new Set(tolte.map(c => c.eq).filter(Boolean))].filter(e => p.car.every(c => c.eq !== e || tolte.includes(c))));
    const ferma = tolte.find(c => c.fermo && !c.segno && !intere.has(c.eq));
    if (ferma) throw Error(ferma.no ?? CAMPO);
    if (tolte.some(c => c.segno && c.campo)) throw Error(CAMPO);
    if (tolte.some(c => c.segno) && h.testo.includes("\n")) throw Error("Gli a capo di Word non si possono aggiungere da qui.");
    for (const e of intere) ins.push([e.da, e.a, ""]); // la formula intera
    for (const c of tolte) if (!intere.has(c.eq)) { via.add(c); if (ins.at(-1)?.[0] !== c.da) ins.push([c.da, c.a, ""]); }
    const testo = h.testo.replace(/[\t\n]+/g, " ");
    if (!testo) continue;
    // Si scrive accanto alla lettera di prima, con la sua formattazione; altrimenti accanto a quella dopo.
    const libera = c => c && !c.fermo && !intere.has(c.eq), buona = c => libera(c) && !c.eq, prima = p.car[h.da - 1], dopo = p.car[h.a];
    const accanto = (c, at) => { ins.push([at, at, esc(testo), c.t]); scritte.add(c); };
    const sost = tolte.find(buona) ?? tolte.find(libera);
    if (sost) { accanto(sost, sost.da); continue; }
    const dentro = prima?.eq && prima.eq === dopo?.eq || prima?.eq && !intere.has(prima.eq) && matematica(testo) || dopo?.eq && !buona(prima) && matematica(testo);
    if (dentro) {
      // «c²+1»: ciò che viene dopo un esponente o una frazione sta fuori, nella formula
      const u = prima?.eq ? prima.pezzi?.at(-1) : null, resta = u && (u.su?.nome === "m:d" || dopo?.chiude === u || p.car.slice(h.a).some(c => c.pezzi?.some(q => q.su === u.su)));
      const z = prima?.eq && (prima.chiude ?? (/^[^\p{L}\p{N}.,]/u.test(testo) && !resta ? u : null));
      if (z?.su?.a) ins.push([z.su.a, z.su.a, `<m:r><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${esc(testo)}</m:t></m:r>`]);
      else if (prima?.eq && libera(prima)) accanto(prima, prima.a); else if (dopo?.eq && libera(dopo)) accanto(dopo, dopo.da); else throw Error(EQ);
      continue;
    }
    if (buona(prima)) { accanto(prima, prima.a); continue; }
    if (buona(dopo)) { accanto(dopo, dopo.da); continue; }
    // Tra una formula, un campo o il numero di una nota e la fine del paragrafo serve un pezzo di testo nuovo.
    const cosa = c => c && (c.eq ? c.eq.para ? null : c.eq : c.campo ?? c.run), e = [...intere][0], o1 = cosa(prima), o2 = cosa(dopo);
    const at = o1?.a ?? o2?.da ?? e?.da, vicino = p.car.slice(0, h.da).findLast(buona) ?? p.car.find(buona);
    if (at === undefined || prima && dopo && o1 && o1 === o2) throw Error((prima ?? dopo)?.eq ? EQ : CAMPO);
    ins.push([at, at, `<w:r>${vicino?.run?.rPr ?? ""}<w:t xml:space="preserve">${esc(testo)}</w:t></w:r>`]);
  }
  // Un numeratore o un esponente rimasto vuoto diventerebbe un quadratino.
  for (const z of new Set([...via].flatMap(c => c.pezzi ?? []))) if (p.car.filter(c => c.pezzi?.includes(z)).every(c => via.has(c) && !scritte.has(c))) throw Error(EQ);
  for (const t of new Set([...ins.filter(i => i[3]).map(i => i[3]), ...[...via].filter(c => c.t).map(c => c.t)]))
    if (!t.tag.includes("xml:space")) ins.push([t.a - 1, t.a - 1, ' xml:space="preserve"']);
  // all'inverso; allo stesso punto prima si toglie, poi si scrive
  ins.map((x, i) => [...x.slice(0, 3), i]).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[3] - a[3]).forEach(([da, a, s]) => { xml = xml.slice(0, da) + s + xml.slice(a); });
  return xml;
}
