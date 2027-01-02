// Documenti del PC: elenco letto solo dopo il consenso, ricerca per nome e cartella.
import { S, ricorda } from "./stato.js";
import { T, LOC } from "./testi.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const piano = s => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
export let docs = [];
let apri = () => {}, scelto = 0, trovati = [], letto = 0;

export const cartella = d => d.path.slice(0, -d.nome.length - 1);
export function riga(d, extra) {
  const b = document.createElement("button"), n = document.createElement("span"), s = document.createElement("small");
  n.textContent = d.nome; s.textContent = [extra, cartella(d)].filter(Boolean).join(" · "); b.title = d.path;
  b.append(n, s); return b;
}
export async function aggiorna() {
  if (!S.cartelle?.length) { docs = []; return; }
  letto = Date.now();
  docs = await invoke("scan_library", { cartelle: S.cartelle });
  for (const d of docs) d.k = piano(d.path), d.kn = piano(d.nome);
}
function cerca() {
  const parole = piano($("libq").value).split(/\s+/).filter(Boolean);
  trovati = docs.filter(d => parole.every(p => d.k.includes(p)))
    .map((d, i) => ({ d, v: parole.filter(p => d.kn.includes(p)).length * 1e6 - i })).sort((a, b) => b.v - a.v).slice(0, 60).map(x => x.d);
  scelto = 0;
  const f = new Intl.DateTimeFormat(LOC, { day: "numeric", month: "short", year: "numeric" });
  $("liblist").replaceChildren(...trovati.map((d, i) => {
    const b = riga(d, f.format(d.mtime)); b.tabIndex = -1; b.onclick = () => vai(i); return b;
  }));
  $("libn").textContent = trovati.length ? (docs.length === 1 ? T`1 documento` : T`${docs.length} documenti`) : docs.length ? T`Nessun documento con questo nome` : window.__TAURI__.web ? T`Ancora nessun documento` : T`Nessun documento nelle cartelle scelte`;
  segna();
}
function segna() {
  [...$("liblist").children].forEach((b, i) => { b.classList.toggle("on", i === scelto); if (i === scelto) b.scrollIntoView({ block: "nearest" }); });
}
function vai(i) { const d = trovati[i]; if (d) { $("lib").close(); apri(d.path); } }

let bozza = []; // cartelle proposte o modificate, non ancora confermate
function disegnaCartelle() {
  $("dirs").replaceChildren(...bozza.map(c => {
    const l = document.createElement("label"), i = document.createElement("input");
    i.type = "checkbox"; i.checked = c.si; i.onchange = () => { c.si = i.checked; }; l.append(i, c.p); return l;
  }));
}
async function chiediCartelle() {
  const base = await invoke("default_folders");
  const tutte = [...new Set([...(S.cartelle ?? []), ...base])];
  bozza = tutte.map(p => ({ p, si: S.cartelle ? S.cartelle.includes(p) : true }));
  disegnaCartelle();
  $("libok").textContent = S.cartelle?.length ? T`Salva` : T`Consenti`;
  $("libno").textContent = S.cartelle?.length ? T`Revoca il consenso` : T`No, grazie`;
  $("consenso").hidden = false; $("ricerca").hidden = true;
}
export async function apriLibreria(cartelle) {
  if (!$("lib").open) $("lib").showModal();
  if (cartelle === true || !S.cartelle?.length) return chiediCartelle();
  $("consenso").hidden = true; $("ricerca").hidden = false;
  $("libq").select(); $("libq").focus(); cerca();
  if (Date.now() - letto > 10000) { await aggiorna(); if (!$("ricerca").hidden) cerca(); }
}
export function avvia(f, cambiato) {
  apri = f;
  $("libq").oninput = cerca;
  $("libq").onkeydown = e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); scelto = Math.max(0, Math.min(trovati.length - 1, scelto + (e.key === "ArrowDown" ? 1 : -1))); segna(); }
    else if (e.key === "Enter") { e.preventDefault(); vai(scelto); }
  };
  $("libdirs").onclick = chiediCartelle;
  const altra = async () => { const p = await invoke("pick_folder"); if (p && !bozza.some(c => c.p === p)) { bozza.push({ p, si: true }); disegnaCartelle(); } };
  $("diradd").onclick = altra;
  $("libok").onclick = async () => {
    if (!bozza.length) await altra(); // nel Mac App Store nessuna cartella è già proposta
    const c = bozza.filter(c => c.si).map(c => c.p);
    if (!c.length) return;
    S.cartelle = c; ricorda(); $("libn").textContent = T`Cerco i documenti…`; await aggiorna(); cambiato(); apriLibreria();
  };
  $("libno").onclick = () => { S.cartelle = null; docs = []; ricorda(); cambiato(); $("lib").close(); };
  $("lib").onclick = e => { if (e.target === $("lib")) $("lib").close(); };
}
