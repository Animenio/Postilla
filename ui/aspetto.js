// Stile del programma; tema delle pagine e luminosità, a mano o in base alla luce della stanza.
import { S, ricorda } from "./stato.js";
import { T } from "./testi.js";
const { invoke } = window.__TAURI__.core;
const $ = id => document.getElementById(id);
const TEMI = ["chiaro", "grigio", "scuro"];
const STILI = ["bianco", "grigio", "antracite", "nero"], scuroWin = matchMedia("(prefers-color-scheme: dark)");
const stileOra = () => STILI.includes(S.stile) ? S.stile : scuroWin.matches ? "nero" : "bianco";
let inStampa = false; // stampando, il sistema si dichiara chiaro: lo schermo non deve cambiare
addEventListener("beforeprint", () => { inStampa = true; }); addEventListener("afterprint", () => { inStampa = false; vesti(); });
function vesti() {
  if (inStampa) return;
  document.documentElement.dataset.stile = stileOra();
  for (const b of document.querySelectorAll("#stili button")) b.setAttribute("aria-pressed", b.dataset.s === (STILI.includes(S.stile) ? S.stile : "windows"));
}
function usaStile(s) {
  S.stile = s; ricorda(); vesti();
  invoke("title_bar", { scura: STILI.includes(s) ? s === "antracite" || s === "nero" : null }).catch(() => {});
}
export const prossimoStile = () => usaStile(STILI[(STILI.indexOf(stileOra()) + 1) % 4]);
let auto = null; // { tema, lum, testo } calcolati dalla luce, senza toccare le scelte manuali

function mostra() {
  const tema = S.auto && auto ? auto.tema : S.tema, lum = S.auto && auto ? auto.lum : S.lum;
  document.documentElement.dataset.tema = tema;
  document.documentElement.style.setProperty("--velo", (1 - lum).toFixed(3));
  for (const b of document.querySelectorAll("#temi button")) b.setAttribute("aria-pressed", b.dataset.t === tema);
  $("lum").value = Math.round(lum * 100); $("lumv").textContent = Math.round(lum * 100) + "%";
  $("auto").setAttribute("aria-pressed", S.auto);
  $("autoinfo").textContent = S.auto ? auto?.testo ?? T`Leggo la luce…` : T`Luce automatica spenta: scegli tu.`;
}

// Soglie in lux, diverse in salita e in discesa: un'ombra non fa cambiare tema.
const temaPer = (lux, ora) =>
  lux < (ora === "scuro" ? 15 : 7) ? "scuro" : lux < (ora === "chiaro" ? 60 : 130) ? "grigio" : "chiaro";
let media = null, candidato = null;
async function leggi() {
  if (!S.auto || document.hidden) return;
  const lux = await invoke("lux").catch(() => null);
  if (!S.auto) return;
  if (lux == null) {
    const h = new Date().getHours();
    const tema = h >= 8 && h < 18 ? "chiaro" : h >= 7 && h < 21 ? "grigio" : "scuro";
    auto = { tema, lum: { chiaro: 1, grigio: .9, scuro: .8 }[tema], testo: T`Nessun sensore di luce: uso l'ora del giorno.` };
    return mostra();
  }
  const l = Math.log10(lux + 1);
  media = media == null ? l : media + .4 * (l - media);
  const nuovo = temaPer(10 ** media - 1, auto?.tema);
  // Il tema cambia solo se due letture di seguito sono d'accordo.
  const tema = !auto || nuovo === auto.tema || nuovo === candidato ? nuovo : auto.tema;
  candidato = nuovo;
  auto = { tema, lum: Math.min(1, .75 + .25 * media / Math.log10(301)), testo: T`Luce nella stanza: ${Math.round(lux)} lux` };
  mostra();
}
export function usaAuto(on) { S.auto = on; auto = media = candidato = null; ricorda(); mostra(); leggi(); }
export function usaTema(t) { S.tema = t; if (S.auto) { S.lum = auto?.lum ?? S.lum; S.auto = false; } ricorda(); mostra(); }
export const prossimoTema = () => usaTema(TEMI[(TEMI.indexOf(document.documentElement.dataset.tema) + 1) % 3]);

$("stili").onclick = e => { const s = e.target.closest("[data-s]")?.dataset.s; if (s) usaStile(s); };
scuroWin.onchange = vesti; usaStile(S.stile);
$("temi").onclick = e => { if (e.target.dataset.t) usaTema(e.target.dataset.t); };
$("lum").oninput = e => { if (S.auto) { S.tema = auto?.tema ?? S.tema; S.auto = false; } S.lum = e.target.value / 100; ricorda(); mostra(); };
$("auto").onclick = () => usaAuto(!S.auto);
mostra(); leggi(); setInterval(leggi, 2000);
