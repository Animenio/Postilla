// Stampa: disegna le pagine a parte, bianche e ad alta risoluzione, e apre la finestra di stampa del sistema.
import { T } from "./testi.js";
import { WEB, APPLE } from "./sistema.js";
let turno = 0, corso = false, fogli = null;

function pulisci() {
  if (!fogli) return;
  for (const i of fogli.querySelectorAll("img")) URL.revokeObjectURL(i.src);
  fogli.remove(); fogli = null;
}
export const annulla = () => { if (!corso) return false; turno++; return true; };

/** `ancora` dice se il documento è sempre quello: se cambia a metà, la stampa si ferma. */
export async function stampa(pdf, { toast, ancora }) {
  if (corso) return;
  corso = true; pulisci();
  const mio = ++turno, vivo = () => mio === turno && ancora(), n = pdf.numPages;
  const dpi = WEB || n > 40 ? 200 : 300, misure = new Map(), stile = document.createElement("style"), tela = document.createElement("canvas");
  const f = document.createElement("div"); f.id = "stampa"; f.append(stile);
  const avviso = p => toast(T`Preparo la stampa: pagina ${p} di ${n}`, { resta: true, button: "Annulla", run: annulla });
  try {
    for (let p = 1; p <= n; p++) {
      if (!vivo()) break;
      if (p === 1 || p % 5 === 0) avviso(p);
      const pagina = await pdf.getPage(p), v1 = pagina.getViewport({ scale: 1 });
      const scala = Math.min(dpi / 72, Math.sqrt(16e6 / (v1.width * v1.height))), v = pagina.getViewport({ scale: scala }); // oltre 16 milioni di punti Safari non disegna
      tela.width = Math.floor(v.width); tela.height = Math.floor(v.height);
      await pagina.render({ canvas: tela, viewport: v, intent: "print", background: "#fff" }).promise;
      const dati = await new Promise(ok => tela.toBlob(ok));
      if (!dati) throw Error("Non c'è abbastanza memoria per stampare questo documento.");
      const misura = `${+v1.width.toFixed(2)}pt ${+v1.height.toFixed(2)}pt`, img = new Image(), d = document.createElement("div");
      if (!misure.has(misura)) { misure.set(misura, "foglio" + misure.size); stile.textContent += `@page ${misure.get(misura)} { size: ${misura}; margin: 0 }\n`; }
      d.style.page = misure.get(misura); d.style.width = `${v1.width}pt`; d.style.height = `${v1.height}pt`;
      img.src = URL.createObjectURL(dati); d.append(img); f.append(d);
      await img.decode();
    }
    if (!vivo()) { toast("Stampa annullata"); return; }
    document.getElementById("toast").hidden = true;
    document.body.append(f); fogli = f;
    // Safari dice di aver finito appena apre la finestra di stampa: si aspetta. Se non lo dice, le pagine se ne vanno alla stampa dopo.
    addEventListener("afterprint", () => setTimeout(() => { if (fogli === f) pulisci(); }, WEB || APPLE ? 60000 : 0), { once: true });
    window.print();
  } catch (e) {
    if (vivo()) toast(e, { err: true }); else toast("Stampa annullata");
  } finally {
    corso = false; tela.width = tela.height = 0;
    if (fogli !== f) for (const i of f.querySelectorAll("img")) URL.revokeObjectURL(i.src);
  }
}
