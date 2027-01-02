// Impostazioni: tutto ciò che si regola una volta e poi si dimentica.
import { S, ricorda, adesso } from "./stato.js";
import { LINGUA, T } from "./testi.js";
import { LINGUE } from "./lingue.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const pannelli = () => [...$("impo").querySelectorAll("section")];

export function apri(quale) {
  mostra(quale ?? pannelli().find(p => !p.hidden)?.dataset.v ?? "generale");
  $("impolingua").value = S.lingua ?? "auto"; $("imponome").value = S.autore ?? "";
  $("keys").close();
  if (!$("impo").open) $("impo").showModal();
  $("impo").querySelector("nav [aria-selected=true]").focus();
}
function mostra(v) {
  for (const p of pannelli()) p.hidden = p.dataset.v !== v;
  for (const b of $("impo").querySelectorAll("nav button")) { const si = b.dataset.v === v; b.setAttribute("aria-selected", si); b.tabIndex = si ? 0 : -1; }
}
/** `q`: ciò che serve dal resto dell'app. */
export function avvia(q) {
  const nav = $("impo").querySelector("nav");
  nav.onclick = e => { const v = e.target.closest("button")?.dataset.v; if (v) mostra(v); };
  nav.onkeydown = e => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return;
    e.preventDefault();
    const l = [...nav.children].filter(b => b.offsetWidth), b = l[(l.indexOf(document.activeElement) + d + l.length) % l.length];
    mostra(b.dataset.v); b.focus();
  };
  $("impolingua").append(...Object.entries(LINGUE).map(([l, { nome }]) => { const o = new Option(nome, l); o.lang = l; return o; }).sort((a, b) => a.text.localeCompare(b.text)));
  $("impob").onclick = () => apri();
  $("impo").onclick = e => { if (e.target === $("impo")) $("impo").close(); };
  $("impolingua").onchange = async e => {
    const v = e.target.value;
    if (!(await q.lascia())) { e.target.value = S.lingua ?? "auto"; return; } // la nota in corso non si è salvata
    S.lingua = v === "auto" ? null : v;
    await adesso().catch(() => {});
    location.reload();
  };
  // Finché non si scrive nulla resta null: al primo «Salva con nome» Postilla chiede il nome.
  $("imponome").oninput = e => { S.autore = e.target.value.trim(); ricorda(); };
  const pagina = quale => () => invoke("apri_pagina", { quale }).catch(e => q.toast(e, { err: true }));
  $("impoprivacy").onclick = pagina(LINGUA === "it" ? "privacy" : "privacy-en"); $("impolicenza").onclick = pagina(LINGUA === "it" ? "licenza" : "licenza-en"); $("impoversioni").onclick = pagina("versioni"); $("impocodice").onclick = pagina("codice"); $("sugg").onclick = pagina("suggerisci");
  const esito = t => { $("impoesito").textContent = t; };
  $("impo").onclose = () => esito("");
  $("impocartelle").onclick = () => { $("impo").close(); q.cartelle(); };
  $("impodimentica").onclick = () => {
    const tieni = new Set(S.schede.map(s => s.path));
    S.recenti = []; S.studiati = S.studiati?.filter(p => tieni.has(p));
    for (const m of [S.pos, S.storia]) for (const p of Object.keys(m)) if (!tieni.has(p)) delete m[p];
    ricorda(); q.ridisegna(); esito(T`Fatto: l'elenco è vuoto.`);
  };
  $("impocopie").onclick = async () => {
    try { const n = await invoke("svuota_copie", { tieni: q.impronta() }); esito(n ? T`Liberati ${(n / 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB.` : T`Non c'erano copie da eliminare.`); }
    catch (e) { q.toast(e, { err: true }); }
  };
  window.__TAURI__.app.getVersion().then(v => { $("impoversione").textContent = T`Versione ${v}`; }).catch(() => {});
}
