// La finestra «Porta delle note in un progetto»: quale progetto, e quale categoria per ogni etichetta.
import { T, tr } from "./testi.js";
import { categoriaDi } from "./evidenze.js";
import { copiaNote, corrisponde } from "./trasporto.js";
import * as archivio from "./archivio.js";
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };
const conta = (n, uno, tanti) => n === 1 ? uno : tanti;
let q, note = [], verso = new Map();

/** Dove si possono portare: non in una codifica indipendente, che deve nascere da zero, né in una congelata. */
const adatti = () => [...archivio.progetti.values()].filter(p => !p.indipendente && !archivio.congelata(p)).sort((a, b) => a.nome.localeCompare(b.nome));
/** `note`: [{ path, nome, id, e, dati }]; `progetto`: già scelto, se si arriva da lì. */
export function apri({ note: l, progetto }) {
  if (!l.length) return q.toast("Non ci sono note da portare");
  const p = adatti();
  if (progetto && !p.some(x => x.id === progetto)) return q.toast("In una codifica indipendente o congelata non si portano note: si codifica da zero", { err: true });
  note = l.map(n => ({ ...n, c: categoriaDi(n.e, archivio.etichette(), n.dati) })).map(n => ({ ...n, etichetta: n.c.id }));
  if (!p.length) return q.toast("Prima serve un progetto che possa riceverle", { button: T`Crea un progetto`, run: q.nuovo });
  const d = new Set(note.map(n => n.path)).size;
  $("portap").textContent = conta(note.length, T`1 nota`, T`${note.length} note`) + " · " + conta(d, T`1 documento`, T`${d} documenti`);
  $("portaq").replaceChildren(...p.map(x => new Option(x.nome, x.id))); $("portaq").value = progetto ?? (p.some(x => x.id === archivio.attivo()?.id) ? archivio.attivo().id : p[0].id);
  cambia(); $("portad").showModal();
}
function cambia() {
  const p = archivio.progetti.get($("portaq").value), gruppi = new Map();
  for (const n of note) { if (!gruppi.has(n.etichetta)) gruppi.set(n.etichetta, { c: n.c, n: 0 }); gruppi.get(n.etichetta).n++; }
  verso = new Map();
  $("portac").replaceChildren(...[...gruppi].map(([id, { c, n }]) => {
    const r = crea("label", "versa"), s = crea("select"), nome = crea("span", "et", c.nome || T`Senza etichetta`); nome.style.setProperty("--c", c.colore);
    verso.set(id, corrisponde(c, p.schema));
    s.append(new Option(T`Non portarle`, ""), ...p.schema.categorie.map(c => new Option(c.nome, c.id))); s.value = verso.get(id); s.onchange = () => { verso.set(id, s.value); totale(); };
    r.append(nome, crea("small", "", conta(n, T`1 nota`, T`${n} note`)), crea("i", "", "→"), s); return r;
  }));
  totale();
}
function totale() {
  const n = note.filter(x => verso.get(x.etichetta)).length;
  $("portasi").disabled = !n; $("portasi").textContent = n ? conta(n, T`Porta 1 nota`, T`Porta ${n} note`) : T`Scegli una categoria`;
}
async function porta(e) {
  e.preventDefault(); $("portasi").disabled = true;
  try {
    const id = $("portaq").value, l = note.filter(x => verso.get(x.etichetta));
    if (archivio.attivo()?.id !== id) await archivio.scegli(id); else await archivio.leggi();
    const r = await archivio.aggiungi([...new Set(l.map(n => n.path))]), p = archivio.attivo(), dentro = l.filter(n => archivio.chiaveDi(p, n.path)), fuori = l.length - dentro.length;
    const gia = path => new Set(Object.values(archivio.datiDi(path)?.evidenze ?? {}).filter(e => e.progetto === id).map(e => e.nota));
    const c = copiaNote(dentro, verso, p, archivio.codice(p), gia), ops = c.ops.map(o => ({ ...o, progetto: id }));
    await archivio.applica(ops);
    $("portad").close(); await q.apri(id);
    const righe = [conta(c.portate, T`1 nota portata nel progetto «${p.nome}»`, T`${c.portate} note portate nel progetto «${p.nome}»`)];
    if (r.aggiunti) righe.push(conta(r.aggiunti, T`1 documento aggiunto`, T`${r.aggiunti} documenti aggiunti`));
    if (c.gia) righe.push(conta(c.gia, T`1 c'era già`, T`${c.gia} c'erano già`));
    if (fuori) righe.push(conta(fuori, T`1 nota non portata: il suo documento non è entrato nel progetto`, T`${fuori} note non portate: il loro documento non è entrato nel progetto`), ...r.errori.slice(0, 3).map(tr));
    q.toast(righe.join("\n"), { err: !!fuori, ...c.portate && { button: "Annulla", run: () => archivio.applica(ops, "inverso").catch(x => q.toast(x, { err: true })) } });
  } catch (x) { q.toast(x, { err: true }); totale(); }
}
export function avvia(contesto) {
  q = contesto;
  $("portaq").onchange = cambia; $("portaf").onsubmit = porta; $("portano").onclick = () => $("portad").close();
}
