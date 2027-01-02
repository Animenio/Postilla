// La finestra «Esporta»: che cosa, in quale formato e con quali colonne. I calcoli sono in esporta.js.
import { S, ricorda } from "./stato.js";
import { T, tr } from "./testi.js";
import * as archivio from "./archivio.js";
import { soltanto } from "./evidenze.js";
import { colonneScelte, file, tabella } from "./esporta.js";
const { invoke } = window.__TAURI__.core;
const WEB = !!window.__TAURI__.web;
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
let q, scelte = [], colonne = [], gruppo;
const base64 = b => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1)); r.onerror = () => ko(r.error); r.readAsDataURL(new Blob([b])); });
const SPIEGA = {
  evidenze: T`Una riga per ogni passaggio, con provenienza, citazione e ciò che hai scritto. Le colonne standard hanno sempre lo stesso ordine.`,
  idee: T`Una riga per appunto, con tutti i suoi passaggi e le loro fonti numerate. Un passaggio senza appunto ha una riga sua.`,
  documenti: T`Una riga per documento: stato, quante evidenze per categoria e tempi di lavoro. 0 vuol dire cercata e assente; vuoto, non ancora analizzata.`,
  categorie: T`Una riga per documento; per ogni categoria il testo e, accanto, da dove viene.`,
};
/** Le preferenze stanno nel progetto; senza progetto, nel programma. */
const pref = () => archivio.progetti.get(schemaOra().progetto?.id)?.esporta ?? archivio.R().esporta ?? {};

/** `offerte`: [{ nome, voci: () => [{ nome, dati, aperto }], file }]. La prima è già scelta. */
export function apri(offerte) {
  scelte = offerte;
  $("rcosa").replaceChildren(...offerte.map((o, i) => {
    const l = crea("label"), r = crea("input"), s = crea("span", "", o.nome);
    r.type = "radio"; r.name = "rcosa"; r.value = i; r.checked = !i; if (o.nota) s.append(crea("small", "", o.nota));
    l.append(r, s); return l;
  }));
  const p = pref();
  $("rformato").value = p.formato ?? "xlsx"; $("rlivello").value = p.livello ?? "evidenze"; $("rsep").value = p.sep ?? archivio.R().sep; $("rtesto").value = p.testo ?? "bom"; $("rdate").value = p.date ?? "iso";
  gruppo = structuredClone(p.colonne ?? {});
  $("resprighe").hidden = !q.righe();
  cambia(); $("resp").showModal();
}
const schemaOra = () => ({ schema: archivio.schema(scelte[0]?.path), progetto: archivio.contesto(scelte[0]?.path ? archivio.ambito(scelte[0].path) : archivio.attivo()), ...scelte[0]?.contesto });
function cambia() {
  const f = $("rformato").value, liv = $("rlivello").value, json = f === "json";
  $("rlivellol").hidden = $("ropz").hidden = json;
  for (const l of document.querySelectorAll("#resp .csv")) l.hidden = f !== "csv";
  $("rspiega").textContent = json ? T`Tutto ciò che Postilla sa di queste evidenze, senza perdite: per altri programmi o per rifare i controlli.` : SPIEGA[liv] + (f === "xlsx" ? " " + T`Gli altri livelli e lo schema stanno negli altri fogli.` : "");
  if (json) return;
  const o = scelte[+document.querySelector("[name=rcosa]:checked").value];
  colonne = colonneScelte(tabella(liv, o.voci(), schemaOra()).colonne, gruppo[liv]);
  disegnaColonne();
}
function disegnaColonne(fuoco) {
  const tieni = () => { gruppo[$("rlivello").value] = colonne; };
  $("rcol").replaceChildren(...colonne.map((c, i) => {
    const r = crea("div", "col"), si = crea("input"), nome = crea("input"), sposta = d => { const b = crea("button", "", d < 0 ? "↑" : "↓"); b.type = "button"; b.disabled = i + d < 0 || i + d >= colonne.length; b.setAttribute("aria-label", d < 0 ? T`Sposta su ${c.k}` : T`Sposta giù ${c.k}`); b.onclick = () => { colonne.splice(i + d, 0, ...colonne.splice(i, 1)); tieni(); disegnaColonne([i + d, d]); }; return b; };
    si.type = "checkbox"; si.checked = c.si; si.setAttribute("aria-label", T`Includi ${c.k}`); si.onchange = () => { c.si = si.checked; tieni(); };
    nome.value = c.nome; nome.placeholder = c.k; nome.title = c.k; nome.spellcheck = false; nome.setAttribute("aria-label", T`Nome della colonna ${c.k}`); nome.oninput = () => { c.nome = nome.value; tieni(); };
    r.append(si, nome, sposta(-1), sposta(1)); return r;
  }));
  if (fuoco) { const b = $("rcol").children[fuoco[0]].querySelectorAll("button"), x = b[fuoco[1] < 0 ? 0 : 1]; (x.disabled ? b[fuoco[1] < 0 ? 1 : 0] : x).focus(); }
}
async function esporta() {
  const o = scelte[+document.querySelector("[name=rcosa]:checked").value], formato = $("rformato").value, livello = $("rlivello").value;
  if (formato !== "json" && !colonne.some(c => c.si)) return q.toast("Scegli almeno una colonna", { err: true });
  const nuove = { formato, livello, sep: $("rsep").value, testo: $("rtesto").value, date: $("rdate").value, colonne: gruppo }, p = schemaOra();
  $("resp").close();
  try {
    if (JSON.stringify(nuove) !== JSON.stringify(pref())) { if (p.progetto) await archivio.salvaProgetto(p.progetto.id, { esporta: nuove }, { data: false }); else { archivio.R().esporta = nuove; ricorda(); } }
    const r = await file(formato, o.voci(), { ...nuove, scelte: gruppo[livello], ...p });
    if (!r.righe) return q.toast("Non ci sono evidenze da esportare");
    const cosa = (r.righe === 1 ? T`1 riga` : T`${r.righe} righe`) + (r.lunghi ? "\n" + (formato === "xlsx" ? T`${r.lunghi} testi superano il limite di Excel (32.767 caratteri per cella): sono interi nel foglio «Long texts».` : T`Attenzione: ${r.lunghi} testi superano il limite di Excel (32.767 caratteri per cella). Nel file sono interi, ma Excel li taglierebbe.`) : "");
    await consegna(`${o.file}.${r.est}`, r.dati, T`Esporta le evidenze`, cosa, !!r.lunghi && formato === "csv");
  } catch (e) { q.toast(e, { err: true }); }
}
/** Chiede dove salvare, scrive e lo dice. `dati`: byte. */
export async function consegna(nome, dati, titolo, cosa, err = false) {
  const out = await invoke("ask_save_text", { path: q.doc()?.path ?? archivio.documenti()[0]?.path ?? null, nome: nome.replace(/[<>:"/\\|?*]/g, "-"), titolo });
  if (!out) return false;
  await invoke("write_export", { out, dati: WEB ? dati : await base64(dati) });
  salvato(out, cosa, err);
  return true;
}
export function salvato(out, cosa, err = false) {
  if (WEB) return q.offri(out, T`Pronto ${out}: ${cosa}`, err);
  q.toast(T`Salvato ${out.split(/[\\/]/).pop()}: ${cosa}`, { err, button: "Mostra nella cartella", run: () => invoke("reveal", { path: out }) });
}

export function avvia(contesto) {
  q = contesto;
  $("rcosa").onchange = $("rformato").onchange = $("rlivello").onchange = cambia;
  $("rcolstd").onclick = () => { delete gruppo[$("rlivello").value]; cambia(); };
  $("respno").onclick = () => $("resp").close(); $("respsi").onclick = esporta;
  $("resprighe").onclick = async () => {
    $("resp").close();
    try { const [nome, testo] = await q.righe()(); await consegna(nome, new TextEncoder().encode(testo), T`Esporta il testo numerato`, T`Testo con i numeri di riga`); } catch (e) { q.toast(e, { err: true }); }
  };
}
