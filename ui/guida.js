// Guida iniziale: cinque passi alla prima apertura, da saltare quando si vuole. Si rivede da Impostazioni › Generale.
import { S, ricorda } from "./stato.js";
import { T, LINGUA } from "./testi.js";
const { invoke } = window.__TAURI__.core;
import { WEB, MAC } from "./sistema.js";
const $ = id => document.getElementById(id);
const DITO = WEB && matchMedia("(pointer: coarse)").matches;
let q, i = 0;

const foglio = dentro => `<div class="foglio">${dentro}</div>`, riga = (l, c = "") => `<i class="r ${c}" style="width:${l}%"></i>`;
const PASSI = () => [
  { t: T`Apri un documento`, p: WEB ? T`Scegli un PDF. Il file e le note restano su questo dispositivo.` : MAC ? T`Trascina qui un PDF, oppure premi «Apri». Il file resta sul tuo PC.` : T`Trascina qui un PDF o un Word, oppure premi «Apri». Il file resta sul tuo PC.`,
    d: `<div class="fogli">${foglio(riga(60, "tit") + riga(100) + riga(92) + riga(70))}${foglio(riga(45, "tit") + riga(100) + riga(80) + riga(96))}</div>` },
  { t: T`Scrivi una nota`, p: DITO ? T`Tieni premuto sul testo, regola la selezione e tocca «Annota». Scrivi che cosa non va e salva.` : T`Seleziona un passaggio, scrivi che cosa non va e premi Invio. Le note si salvano da sole.`,
    d: foglio(riga(55, "tit") + riga(100) + riga(74, "evi") + riga(90)) + `<div class="scheda"><b>${T`Correggi`}</b><span>${T`Più breve`}</span></div>` },
  { t: T`Cambia il testo`, p: T`Premi «Modifica», ${DITO ? T`tocca` : T`clicca`} un paragrafo e riscrivilo. Per tornare indietro c'è Annulla.`,
    d: foglio(riga(55, "tit") + riga(100) + `<span class="scrivo">${T`Il testo nuovo`}<u></u></span>` + riga(82)) + `<span class="tasto">${T`Modifica`}</span>` },
  WEB ? { t: T`Fatti aiutare dall'AI`, p: T`Se vuoi, copia le note con «Copia per l'AI» e incollale nella chat che usi già.`, d: foglio(riga(80, "evi") + riga(100) + riga(64, "evi")) + `<span class="tasto">${T`Copia per l'AI`}</span>` }
    : { t: T`Fatti aiutare dall'AI`, p: T`Se vuoi, collega la tua AI dalle Impostazioni: risponde alle note e «Applica» mette le correzioni nel testo.`, d: foglio(riga(80, "evi") + riga(100) + riga(64, "evi")) + `<span class="tasto">${T`Applica`}</span>` },
  { t: T`Salva e consegna`, p: WEB ? T`Dal menu accanto a «Salva» crei una copia del PDF con i commenti dentro, che tutti possono leggere.` : T`«Salva» conserva una versione. Dal menu accanto crei una copia con i commenti dentro, che si apre anche senza Postilla.`,
    d: foglio(riga(55, "tit") + riga(100) + riga(74, "evi") + riga(90)) + `<span class="tasto">${T`Salva`}</span>` },
];

function mostra(n) {
  const passi = PASSI(); i = Math.max(0, Math.min(passi.length - 1, n));
  const { t, p, d } = passi[i], ultimo = i === passi.length - 1;
  $("guidad").innerHTML = d; $("guidat").textContent = t; $("guidap").textContent = p;
  $("guidan").textContent = T`${i + 1} di ${passi.length}`;
  $("guidaind").hidden = !i; $("guidasalta").hidden = ultimo; $("guidaav").hidden = ultimo;
  $("guidaapri").hidden = $("guidaprova").hidden = !ultimo;
  (ultimo ? $("guidaprova") : $("guidaav")).focus();
}
export function apri() { document.querySelector("dialog[open]")?.close(); mostra(0); $("guida").showModal(); mostra(0); }
const chiudi = () => $("guida").close();

/** Un PDF su cui provare: ogni paragrafo dice che cosa fare. Si crea la prima volta e poi resta quello, con le sue note. */
async function esempio() {
  const { PDFDocument, StandardFonts, rgb } = await import("./pdflib/pdf-lib.esm.min.js");
  // I caratteri di base dei PDF non hanno gli ideogrammi: in cinese, giapponese e coreano il documento di prova è in inglese.
  const en = ["zh", "ja", "ko"].includes(LINGUA) && (await import("./testi-en.js")).default, X = en ? ([k]) => en[k] : T;
  const d = await PDFDocument.create(), g = d.addPage([595, 842]), N = await d.embedFont(StandardFonts.Helvetica), B = await d.embedFont(StandardFonts.HelveticaBold);
  d.setTitle(X`Prova Postilla`);
  let y = 750;
  const testo = (s, f, sz, passo) => {
    let r = "";
    for (const w of [...s.split(" "), null]) {
      if (w !== null && f.widthOfTextAtSize(r + " " + w, sz) < 451) { r += (r && " ") + w; continue; }
      g.drawText(r, { x: 72, y, size: sz, font: f, color: rgb(0, 0, 0) }); y -= passo; r = w;
    }
  };
  testo(X`Prova Postilla`, B, 26, 44);
  for (const [t, p] of [
    [X`1. Scrivi una nota`, DITO ? X`Tieni premuto su questa frase troppo lunga, tocca Annota e scrivi: più breve. La nota compare accanto al testo.` : X`Seleziona questa frase troppo lunga con il mouse, scrivi: più breve, e premi Invio. La nota compare qui a destra.`],
    [X`2. Cambia il testo`, DITO ? X`Tocca Modifica in alto, poi questo paragrafo. Cambia una parola e tocca Applica: la parola cambia dentro il documento.` : X`Premi Modifica in alto, poi clicca questo paragrafo. Cambia una parola e premi Invio: la parola cambia dentro il documento.`],
    [X`3. Torna indietro`, X`Premi la freccia Annulla in alto: la modifica sparisce e torna il testo di prima. Vale anche per le note.`],
    [X`4. Salva`, X`Premi Salva in alto per conservare una versione. Quando hai finito di provare, chiudi questa scheda e apri un tuo documento.`],
  ]) { testo(t, B, 14, 21); testo(p, N, 11.5, 17); y -= 18; }
  return invoke("esempio", { nome: T`Prova Postilla` + ".pdf", dati: await d.saveAsBase64() });
}

/** `serve`: il programma è appena stato installato e non sta aprendo un documento. */
export function avvia(altro, serve) {
  q = altro;
  $("guidaav").onclick = () => mostra(i + 1); $("guidaind").onclick = () => mostra(i - 1); $("guidasalta").onclick = chiudi;
  $("guidaapri").onclick = () => { chiudi(); q.scegli(); };
  $("guidaprova").onclick = async () => { chiudi(); try { q.apri([await esempio()]); } catch (e) { q.toast(e, { err: true }); } };
  $("guida").onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); mostra(i + d); } };
  $("guida").onclose = () => { S.guida = true; ricorda(); };
  $("impoguida").onclick = apri;
  if (serve) apri();
}
