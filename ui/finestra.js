// La barra della finestra è la fascia delle schede: segue lo stile del programma e ospita riduci, ingrandisci e chiudi.
// Sul Mac i tre pulsanti sono quelli del sistema, a sinistra, e a tutto schermo spariscono.
import { T } from "./testi.js";
import { MAC } from "./sistema.js";
const win = window.__TAURI__.window.getCurrentWindow();
const $ = id => document.getElementById(id);
const FA = { minimo: () => win.minimize(), massimo: () => win.toggleMaximize(), esci: () => win.close() };

async function stato() {
  if (MAC) return document.documentElement.classList.toggle("tuttoschermo", await win.isFullscreen());
  const si = await win.isMaximized();
  $("massimo").classList.toggle("si", si);
  $("massimo").title = si ? T`Ripristina la finestra` : T`Ingrandisci la finestra`; $("massimo").setAttribute("aria-label", $("massimo").title);
}
/** Dove la fascia è vuota si trascina la finestra; con due clic si ingrandisce. */
function prendi(e) {
  if (e.button) return;
  e.preventDefault(); // il cursore resta dove si scrive
  if (e.detail === 2) win.toggleMaximize(); else if (e.detail === 1) win.startDragging();
}
/** Sotto una finestra di dialogo la fascia non riceve i clic, ma la finestra si deve poter spostare e chiudere lo stesso. */
function sotto(e) {
  const d = e.target;
  if (d.nodeName !== "DIALOG" || !d.open || !(e.clientY < $("titolo").offsetHeight)) return;
  const dentro = (x, r = x.getBoundingClientRect()) => e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
  if (dentro(d)) return;
  e.stopPropagation();
  const b = [...$("finestra").children].find(b => dentro(b));
  if (e.type === "click") { if (b) FA[b.id](); } else if (!b) prendi(e); else e.preventDefault();
}
if (!window.__TAURI__.web) {
  if (MAC) document.documentElement.dataset.mac = "";
  for (const [id, f] of Object.entries(FA)) $(id).onclick = f;
  $("titolo").addEventListener("mousedown", e => { if (["titolo", "tabs", "finestra"].includes(e.target.id)) prendi(e); });
  for (const t of ["mousedown", "click"]) addEventListener(t, sotto, true);
  win.onResized(stato); stato();
}
