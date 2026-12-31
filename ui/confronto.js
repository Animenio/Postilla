// Differenze tra due testi, parola per parola: serve a cambiare solo ciò che è cambiato davvero.
// In cinese e in giapponese non ci sono spazi: ogni ideogramma vale come una parola.
const parole = s => s.match(/\s+|[\u3040-\u30ff\u3400-\u9fff]|(?:(?![\u3040-\u30ff\u3400-\u9fff])[\p{L}\p{N}])+|[^\s\p{L}\p{N}]/gu) ?? [];

/** Tratti da sostituire: [{ da, a, testo }], con posizioni nel testo vecchio, in ordine e senza sovrapposizioni. */
export function differenze(vecchio, nuovo) {
  let i = 0, j = vecchio.length, k = nuovo.length;
  while (i < j && i < k && vecchio[i] === nuovo[i]) i++;
  while (j > i && k > i && vecchio[j - 1] === nuovo[k - 1]) { j--; k--; }
  if (i === j && i === k) return [];
  // Si ragiona a parole intere: una lettera uguale per caso non deve tenersi il suo vecchio stile. Le lettere delle formule, come 𝑎, sono coppie da non spezzare.
  const L_ = /(?![\u3040-\u30ff\u3400-\u9fff])[\p{L}\p{N}\p{M}\ud800-\udfff]/u, dentro = (s, p) => p > 0 && p < s.length && L_.test(s[p - 1]) && L_.test(s[p]);
  while (i > 0 && (dentro(vecchio, i) || dentro(nuovo, i))) i--;
  while (j < vecchio.length && (dentro(vecchio, j) || dentro(nuovo, k))) { j++; k++; }
  const A = parole(vecchio.slice(i, j)), B = parole(nuovo.slice(i, k));
  if (!A.length || !B.length || A.length * B.length > 4e6) return [{ da: i, a: j, testo: nuovo.slice(i, k) }];
  const n = B.length + 1, L = new Uint32Array((A.length + 1) * n);
  for (let a = A.length - 1; a >= 0; a--) for (let b = B.length - 1; b >= 0; b--)
    L[a * n + b] = A[a] === B[b] ? L[(a + 1) * n + b + 1] + A[a].length : Math.max(L[(a + 1) * n + b], L[a * n + b + 1]);
  const out = []; let a = 0, b = 0, at = i, h = null;
  while (a < A.length || b < B.length) {
    if (a < A.length && b < B.length && A[a] === B[b]) { h = null; at += A[a].length; a++; b++; continue; }
    if (!h) out.push(h = { da: at, a: at, testo: "" });
    if (b < B.length && (a === A.length || L[a * n + b + 1] >= L[(a + 1) * n + b])) h.testo += B[b++];
    else { at += A[a++].length; h.a = at; }
  }
  return unisci(out, vecchio);
}
/** Due cambi separati solo da spazi o da pochissime lettere si leggono come uno solo. */
function unisci(l, vecchio) {
  const out = [];
  for (const h of l) {
    const u = out.at(-1);
    if (u && !vecchio.slice(u.a, h.da).trim()) { u.testo += vecchio.slice(u.a, h.da) + h.testo; u.a = h.a; } else out.push({ ...h });
  }
  return out;
}
