// La finestra dello schema di codifica: categorie, campi in più e modelli riutilizzabili.
import { ricorda } from "./stato.js";
import { T, tr } from "./testi.js";
import { R } from "./archivio.js";
import { aggiornaSchema, codiceDi, copiaSchema, erroreCampi, erroreSchema, MODELLI, nuovoId, schemaIniziale, TESTI_CATEGORIA, TINTE } from "./evidenze.js";
const $ = id => document.getElementById(id);
const crea = (tag, cls, testo) => { const e = document.createElement(tag); if (cls) e.className = cls; if (testo != null) e.textContent = testo; return e; };

let base, bozza, campi, finito, toast;
const VOCI = { descrizione: T`Descrizione`, definizione: T`Definizione: quando un passaggio appartiene a questa categoria`, inclusione: T`Criteri di inclusione`, esclusione: T`Criteri di esclusione`, esempi: T`Esempi` };

/** I modelli offerti: quelli di Postilla, uno vuoto e quelli salvati da chi codifica. */
export const modelli = () => [...MODELLI.map(m => [m[0], () => schemaIniziale(m)]), [T`Personalizzato (vuoto)`, () => schemaIniziale([T`Personalizzato`, []])], ...(R().modelli ?? []).map(m => [m.nome, () => copiaSchema(m)])];
export function riempiModelli(select, prima) {
  select.replaceChildren(...prima ? [new Option(prima, "")] : [], ...modelli().map(([n], i) => new Option(n, i)));
}
/** `salva(schema, ricercatore)` riceve lo schema aggiornato. */
export function apri(schema, ricercatore, salva) {
  base = schema; finito = salva; bozza = structuredClone(schema.categorie); campi = structuredClone(schema.campi ?? []);
  $("rsnome").value = schema.nome; $("rchi").value = ricercatore; $("rserr").textContent = "";
  riempiModelli($("rsmod"), T`Scegli…`);
  disegna(); $("rschema").showModal();
}
const campo = (o, k, etichetta, attr = {}) => {
  const x = crea(attr.righe ? "textarea" : "input"), { righe, muto, ...a } = attr;
  Object.assign(x, a); if (righe) x.rows = righe;
  x.value = o[k] ?? ""; x.setAttribute("aria-label", etichetta); if (!attr.type && !muto) x.placeholder = etichetta;
  x.oninput = () => { o[k] = k === "tasto" ? x.value = x.value.toUpperCase() : x.value; $("rserr").textContent = ""; };
  return x;
};
const via = (nome, f) => { const b = crea("button", "", "✕"); b.type = "button"; b.title = T`Togli dallo schema`; b.setAttribute("aria-label", T`Togli ${nome}`); b.onclick = f; return b; };
function disegna(fuoco) {
  $("rsv").textContent = T`Schema «${base.nome}», versione ${base.versione}`;
  $("rcat").replaceChildren(...bozza.map((c, i) => {
    const r = crea("div", "cat"), nome = campo(c, "nome", T`Nome della categoria`, { spellcheck: false, className: "nome" });
    const alt = crea("label", "alt", "Alt +"); alt.append(campo(c, "tasto", T`Scorciatoia da tastiera`, { maxLength: 1, title: T`Scorciatoia da tastiera`, muto: true }));
    const altro = crea("details"), sotto = campo({ v: (c.sotto ?? []).join("\n") }, "v", T`Sottocategorie, una per riga`, { righe: 2 });
    sotto.oninput = () => { c.sotto = sotto.value.split("\n"); };
    altro.append(crea("summary", "", T`Codice, definizione e sottocategorie`), campo(c, "codice", T`Codice`, { spellcheck: false }), ...TESTI_CATEGORIA.map(k => campo(c, k, VOCI[k], { righe: k === "definizione" ? 2 : 1 })), sotto);
    r.append(campo(c, "colore", T`Colore`, { type: "color", title: T`Colore` }), nome, alt, via(c.nome, () => { bozza.splice(i, 1); disegna(); }), altro);
    return r;
  }));
  $("rcampi").replaceChildren(...campi.map((c, i) => {
    const r = crea("div", "campo"), v = { v: (c.scelte ?? []).join("; ") }, scelte = campo(v, "v", T`Valori possibili, separati da un punto e virgola. Vuoto: testo libero`);
    scelte.oninput = () => { c.scelte = scelte.value.split(";"); };
    r.append(campo(c, "nome", T`Nome del campo`, { className: "nome", spellcheck: false }), scelte, via(c.nome, () => { campi.splice(i, 1); disegna(); }));
    return r;
  }));
  if (fuoco) $(fuoco).lastElementChild?.querySelector(".nome").focus();
}
const righe = l => (l ?? []).map(x => x.trim()).filter(Boolean);
/** Ciò che è scritto, ripulito; null se c'è un errore, già mostrato. */
function letto() {
  const l = bozza.map(c => ({ ...c, nome: c.nome.trim(), codice: (c.codice ?? "").trim() || codiceDi(c.nome), ...Object.fromEntries(TESTI_CATEGORIA.map(k => [k, (c[k] ?? "").trim()])), sotto: righe(c.sotto) }));
  const f = campi.map(c => ({ ...c, nome: c.nome.trim(), scelte: righe(c.scelte) }));
  for (const [no, dove] of [[erroreSchema(l), "rcat"], [erroreCampi(f), "rcampi"]]) if (no) { $("rserr").textContent = tr(no[1]); $(dove).children[no[0]]?.querySelector(".nome").focus(); return null; }
  return aggiornaSchema(base, l, { nome: $("rsnome").value.trim() || base.nome, campi: f });
}

export function avvia(contesto) {
  toast = contesto.toast;
  $("rcagg").onclick = () => { bozza.push({ id: nuovoId("ca"), nome: "", codice: "", definizione: "", colore: TINTE.find(t => !bozza.some(c => c.colore === t)) ?? "#a5b4cc", tasto: "" }); disegna("rcat"); };
  $("rfagg").onclick = () => { campi.push({ id: nuovoId("cp"), nome: "" }); disegna("rcampi"); };
  $("rsmod").onchange = () => {
    if ($("rsmod").value === "") return;
    base = modelli()[+$("rsmod").value][1](); bozza = structuredClone(base.categorie); campi = structuredClone(base.campi ?? []);
    $("rsnome").value = base.nome; $("rserr").textContent = ""; disegna();
  };
  $("rsmodello").onclick = () => {
    const s = letto(); if (!s) return;
    const l = R().modelli ??= [], i = l.findIndex(m => m.nome === s.nome);
    if (i < 0) l.push(s); else l[i] = s;
    ricorda(); riempiModelli($("rsmod"), T`Scegli…`); $("rserr").textContent = T`Modello «${s.nome}» salvato: lo ritrovi in «Parti da un modello».`;
  };
  $("rsform").onsubmit = async e => {
    e.preventDefault();
    const s = letto(); if (!s) return;
    try { await finito(s, $("rchi").value.trim()); $("rschema").close(); } catch (x) { toast(x, { err: true }); }
  };
  $("rsno").onclick = () => $("rschema").close();
}
