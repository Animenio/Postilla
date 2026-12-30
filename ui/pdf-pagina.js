// Legge il contenuto di una pagina PDF: gli operatori e dove cade ogni lettera.
const SP = new Set("\0\t\n\f\r ".split("")), DEL = new Set("()<>[]{}/%".split(""));

/** Operatori della pagina con argomenti e posizione nel testo. Le stringhe restano byte (latin1). */
export function operatori(s) {
  const out = []; let i = 0, args = [], da = -1;
  const oct = /[0-7]/;
  function valore() {
    const c = s[i];
    if (c === "(") {
      let r = "", liv = 1; i++;
      while (i < s.length) {
        const x = s[i++];
        if (x === "\\") {
          const y = s[i++];
          if (oct.test(y)) { let n = y; while (n.length < 3 && oct.test(s[i])) n += s[i++]; r += String.fromCharCode(parseInt(n, 8) & 255); }
          else if (y === "\r") { if (s[i] === "\n") i++; } else if (y !== "\n") r += { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[y] ?? y;
        } else if (x === "(") { liv++; r += x; } else if (x === ")") { if (!--liv) break; r += x; } else r += x;
      }
      return { s: r };
    }
    if (c === "<" && s[i + 1] !== "<") { const f = s.indexOf(">", i), h = s.slice(i + 1, f).replace(/[^0-9a-f]/gi, ""); i = f + 1; return { s: (h.length % 2 ? h + "0" : h).replace(/../g, x => String.fromCharCode(parseInt(x, 16))) }; }
    if (c === "[") { const r = []; i++; for (;;) { salta(); if (i >= s.length || s[i] === "]") { i++; return r; } r.push(valore()); } }
    if (c === "<") { i += 2; for (;;) { salta(); if (i >= s.length) return {}; if (s[i] === ">") { i += 2; return {}; } valore(); } }
    if (c === "/") { const b = i++; while (i < s.length && !SP.has(s[i]) && !DEL.has(s[i])) i++; return { n: s.slice(b + 1, i) }; }
    const b = i; while (i < s.length && !SP.has(s[i]) && !DEL.has(s[i])) i++;
    if (i === b) { i++; return null; }
    const t = s.slice(b, i);
    return /^[+-]*[\d.]/.test(t) ? parseFloat(t.replace(/^-+/, "-")) || 0 : { k: t };
  }
  function salta() { for (;;) { while (i < s.length && SP.has(s[i])) i++; if (s[i] !== "%") return; while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++; } }
  for (;;) {
    salta();
    if (i >= s.length) return out;
    const b = i, v = valore();
    if (da < 0) da = b;
    if (v?.k === undefined || v.k === "true" || v.k === "false" || v.k === "null") { args.push(v); continue; }
    if (v.k === "BI") { // immagine nel testo: si salta fino a EI
      const m = /\sID\s/g; m.lastIndex = i; const x = m.exec(s); let f = x ? x.index + 4 : s.length;
      for (;;) { f = s.indexOf("EI", f); if (f < 0) { f = s.length; break; } if (SP.has(s[f - 1]) && (f + 2 >= s.length || SP.has(s[f + 2]))) break; f += 2; }
      i = Math.min(s.length, f + 2);
    }
    out.push({ op: v.k, args, da, a: i }); args = []; da = -1;
  }
}

const per = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
export const inversa = m => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
export { per };

/** Lettere della pagina nell'ordine in cui sono scritte, con posizione e stile. `font(nome)` dà il carattere. */
export function lettere(ops, font) {
  const out = [];
  let g = { ctm: [1, 0, 0, 1, 0, 0], f: null, fn: "", sz: 0, Tc: 0, Tw: 0, Tz: 1, TL: 0, Ts: 0, Tr: 0, col: "0 g" }, pila = [], T = [1, 0, 0, 1, 0, 0], Tl = T;
  const muovi = (x, y) => { T = Tl = per([1, 0, 0, 1, x, y], Tl); };
  const mostra = (i, parti) => {
    parti.forEach((p, k) => {
      if (typeof p === "number") { T = per([1, 0, 0, 1, -p / 1000 * g.sz * g.Tz, 0], T); return; }
      const F = g.f, nb = F?.nb ?? 1;
      for (let q = 0; q < (p?.s?.length ?? 0); q += nb) {
        const c = p.s.slice(q, q + nb), w = (F?.larg(c) ?? 0) / 1000 * g.sz, av = w + g.Tc + (nb === 1 && c === " " ? g.Tw : 0);
        const M = per(T, g.ctm), x = g.Ts * M[2] + M[4], y = g.Ts * M[3] + M[5];
        const u = F?.uni.get(c);
        out.push({ i, k, q, c, u: u === "\u00a0" ? " " : u, F, fn: g.fn, x, y, dx: M[0] * g.Tz, sz: M[3] * g.sz, w: w * g.Tz * M[0], av, dritta: Math.abs(M[1]) < .001 * Math.abs(M[0]) && Math.abs(M[2]) < .4 * Math.abs(M[3]) && M[0] > 0 && M[3] * g.sz > 0, ob: M[2] / M[3], hz: M[0] * g.Tz / M[3], col: g.col, Tr: g.Tr });
        if (u && F.larg(c) > 0) F.visti.set(u, F.visti.get(u) ?? c);
        T = per([1, 0, 0, 1, av * g.Tz, 0], T);
      }
    });
  };
  ops.forEach((o, i) => {
    const a = o.args;
    o.g = g; o.T = T; o.Tl = Tl; // stato prima dell'operatore
    switch (o.op) {
      case "q": pila.push(g); g = { ...g }; break;
      case "Q": if (pila.length) g = pila.pop(); break;
      case "cm": g = { ...g, ctm: per(a, g.ctm) }; break;
      case "BT": T = Tl = [1, 0, 0, 1, 0, 0]; break;
      case "Tf": g = { ...g, fn: a[0]?.n, f: font(a[0]?.n), sz: a[1] }; break;
      case "Tc": g = { ...g, Tc: a[0] }; break;
      case "Tw": g = { ...g, Tw: a[0] }; break;
      case "Tz": g = { ...g, Tz: a[0] / 100 }; break;
      case "TL": g = { ...g, TL: a[0] }; break;
      case "Ts": g = { ...g, Ts: a[0] }; break;
      case "Tr": g = { ...g, Tr: a[0] }; break;
      case "gs": break;
      case "g": case "rg": case "k": g = { ...g, col: a.join(" ") + " " + o.op }; break;
      case "cs": g = { ...g, cs: `/${a[0]?.n} cs`, col: `/${a[0]?.n} cs` }; break;
      case "sc": case "scn": g = { ...g, col: `${g.cs ?? ""} ${a.map(x => x?.n !== undefined ? "/" + x.n : x).join(" ")} ${o.op}`.trim() }; break;
      case "Td": muovi(a[0], a[1]); break;
      case "TD": g = { ...g, TL: -a[1] }; muovi(a[0], a[1]); break;
      case "Tm": T = Tl = a.slice(0, 6); break;
      case "T*": muovi(0, -g.TL); break;
      case "Tj": mostra(i, [a[0]]); break;
      case "TJ": mostra(i, a[0] ?? []); break;
      case "'": muovi(0, -g.TL); o.T = T; mostra(i, [a[0]]); break;
      case '"': g = { ...g, Tw: a[0], Tc: a[1] }; o.g = g; muovi(0, -g.TL); o.T = T; mostra(i, [a[2]]); break;
    }
  });
  return out;
}
