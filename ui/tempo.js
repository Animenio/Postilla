// Tempo di lavoro su un documento. È una stima: si conta da sola solo mentre la finestra è in primo piano,
// non è in pausa e si usa davvero mouse, tastiera o schermo. Il tempo dichiarato dal ricercatore resta a parte.
export const COSE = ["lettura", "codifica", "revisione"];
export class Cronometro {
  constructor(ora, sogliaMinuti = 3) { this.ultimo = this.mosso = ora; this.soglia = sogliaMinuti * 60000; this.inizio = ora; this.ms = { aperto: 0, lettura: 0, codifica: 0, revisione: 0 }; }
  /** Un segno di vita dell'utente. */
  vivo(ora) { this.mosso = ora; }
  /** Da chiamare spesso. `cosa`: lettura, codifica o revisione. Un salto lungo è il PC in sospensione: non conta. */
  passo(ora, cosa, { fuoco = true, pausa = false } = {}) {
    const dt = ora - this.ultimo;
    this.ultimo = ora;
    if (dt <= 0 || dt > 10000) return false;
    this.ms.aperto += dt;
    if (!fuoco || pausa || ora - this.mosso >= this.soglia) return false;
    this.ms[cosa] += dt;
    return true;
  }
  sessione(altro) { return { ...altro, inizio: new Date(this.inizio).toISOString(), fine: new Date(this.ultimo).toISOString(), ...Object.fromEntries(Object.entries(this.ms).map(([k, v]) => [k + "_s", Math.round(v / 1000)])) }; }
}
/** Totali, in secondi, delle sessioni di un progetto. Nella codifica indipendente la chiave è «progetto@ricercatore»: contano solo le sue. */
export function riepilogo(dati, progetto, evidenze) {
  const i = (progetto ?? "").indexOf("@"), id = i < 0 ? progetto : progetto.slice(0, i), chi = i < 0 ? null : progetto.slice(i + 1);
  const l = Object.values(dati?.tempi ?? {}).filter(t => t.progetto === id && (chi === null || (t.ricercatore ?? "") === chi)), s = k => l.reduce((a, t) => a + (t[k + "_s"] ?? 0), 0);
  const r = { sessioni: l.length, aperto: s("aperto"), lettura: s("lettura"), codifica: s("codifica"), revisione: s("revisione") }, attivo = r.lettura + r.codifica + r.revisione;
  return { ...r, attivo, medio: evidenze && attivo ? attivo / evidenze : null, dichiarato: dati?.codifica?.[progetto]?.tempo_dichiarato ?? null };
}
/** 45 s, 12 min, 1 h 05 min */
export const durata = s => s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${String(Math.floor(s % 3600 / 60)).padStart(2, "0")} min`;
