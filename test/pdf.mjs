// PDF di prova costruiti al momento e letti con lo stesso pdf.js dell'app.
import { readFileSync } from "node:fs";
import { PDFDocument, StandardFonts, degrees } from "../ui/pdflib/pdf-lib.esm.min.js";
globalThis.DOMMatrix ??= class {}; globalThis.Path2D ??= class {}; globalThis.ImageData ??= class {};
const base = new URL("../web/pdfjs/build/", import.meta.url);
await import(new URL("pdf.min.mjs", base));
const pdfjs = globalThis.pdfjsLib;
pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", base).href;
import { perDocumento as margini } from "../ui/margini.js";
import { perDocumento as righe } from "../ui/righe.js";

export const W = 595, H = 842;
/** `f(scrivi, pagina)`: scrivi(testo, x, y dall'alto, corpo). */
export async function costruisci(pagine, meta = {}) {
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.TimesRoman);
  if (meta.titolo) d.setTitle(meta.titolo);
  if (meta.autore) d.setAuthor(meta.autore);
  for (const f of pagine) {
    const p = d.addPage([W, H]);
    f((t, x, y, size = 10, giro = 0) => p.drawText(t, { x, y: H - y, size, font, rotate: degrees(giro) }), p, (t, s = 10) => font.widthOfTextAtSize(t, s));
  }
  return d.save();
}
export async function apri(byte) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(byte), useSystemFonts: false, standardFontDataUrl: new URL("../ui/pdfjs/standard_fonts/", import.meta.url).href, verbosity: 0 }).promise;
  return { pdf, righe: righe(pdf, margini(pdf)), chiudi: () => pdf.loadingTask.destroy() };
}
export const daFile = f => apri(readFileSync(f));
/** I pezzi di una pagina che contengono il testo dato, come li darebbe una selezione del mouse. */
export async function segni(pdf, p, da, a = da) {
  const items = (await (await pdf.getPage(p)).getTextContent({ includeMarkedContent: true, disableNormalization: true })).items.filter(i => i.str !== undefined);
  const x = items.findIndex(i => i.str.includes(da)), y = items.findIndex((i, k) => k >= x && i.str.includes(a));
  if (x < 0 || y < 0) throw Error(`Testo non trovato: ${da} / ${a}`);
  const pezzi = [];
  for (let i = x; i <= y; i++) if (items[i].str.trim()) pezzi.push({ i, str: items[i].str, a: i === x ? items[i].str.indexOf(da) : 0, b: i === y ? items[i].str.indexOf(a) + a.length : items[i].str.length });
  return { pagina: p, pezzi };
}
export const testoDi = segni => segni.flatMap(s => s.pezzi.map(p => p.str.slice(p.a, p.b))).join("\n");
