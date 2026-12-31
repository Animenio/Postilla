// Prepara target/scheda-store, la cartella con tutte le schede del Microsoft Store in un colpo solo:
// Partner Center > Postilla > Store listings > Import listings > Import folder.
// I codici dei campi sono quelli delle esportazioni di Partner Center. I video stanno solo sul PC.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const qui = dirname(fileURLToPath(import.meta.url)), NOME = "scheda-store", fuori = join(qui, "..", "target", NOME);
const LINGUE = { en: "en-us", it: "it-it", es: "es-es", fr: "fr-fr", de: "de-de", pt: "pt-br", "pt-PT": "pt-pt", zh: "zh-cn", ja: "ja-jp", ko: "ko-kr" };
const FOTO = ["1-note", "2-modifica", "3-ricerca", "4-dataset", "5-scuro", "6-chiedi"];
const TESTO = "Text", FILE = "Relative path (or URL to file in Partner Center)";
rmSync(fuori, { recursive: true, force: true });
const metti = (da, a) => { const p = join(fuori, a); mkdirSync(dirname(p), { recursive: true }); cpSync(join(qui, da), p); return `${NOME}/${a}`; };
const righe = new Map();
const scrivi = (campo, id, tipo, colonna, valore) => {
  if (!righe.has(campo)) righe.set(campo, { id, tipo });
  if (valore) righe.get(campo)[colonna] = valore;
};
for (const [l, c] of Object.entries(LINGUE)) {
  const s = Object.fromEntries(readFileSync(join(qui, "schede", l + ".md"), "utf8").replaceAll("\r", "").split(/^# /m).slice(1).map(p => { const i = p.indexOf("\n"); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
  const elenco = n => s[n].split("\n").map(r => r.replace(/^- /, "").trim()).filter(Boolean);
  scrivi("Description", 2, TESTO, c, s.Description);
  scrivi("Title", 4, TESTO, c, s.Name);
  scrivi("ShortDescription", 8, TESTO, c, s["Short description"]);
  FOTO.forEach((f, i) => scrivi(`DesktopScreenshot${i + 1}`, 100 + i, FILE, c, metti(`schermate/${l}/${f}.png`, `${l}/${f}.png`)));
  elenco("Features").forEach((t, i) => scrivi(`Feature${i + 1}`, 700 + i, TESTO, c, t));
  elenco("Search terms").forEach((t, i) => scrivi(`SearchTerm${i + 1}`, 900 + i, TESTO, c, t));
  if (existsSync(join(qui, "video", l + ".mp4"))) {
    const v = metti(`video/${l}.mp4`, `${l}/video.mp4`);
    scrivi("TrailerToPlayAtTopOfListing", 999, FILE, c, v);
    scrivi("Trailer1", 1000, FILE, c, v);
    scrivi("TrailerTitle1", 1020, TESTO, c, s.Name);
    scrivi("TrailerThumbnail1", 1040, FILE, c, metti(`video/${l}.png`, `${l}/copertina.png`));
  } else console.log("Manca il video:", l);
}
for (const [campo, id, f] of [["StoreLogo720x1080", 600, "locandina-720x1080"], ["StoreLogo1080x1080", 601, "logo-1080x1080"], ["StoreLogo300x300", 602, "logo-300x300"], ["PromoImage1920x1080", 606, "SuperHero-1920x1080"]])
  scrivi(campo, id, FILE, "default", metti(`scheda-immagini/${f}.png`, `${f}.png`));
const col = ["default", ...Object.values(LINGUE)], q = v => /[",\r\n]/.test(v ?? "") ? `"${v.replaceAll('"', '""').replaceAll("\n", "\r\n")}"` : v ?? "";
const csv = [["Field", "ID", "Type (Type)", ...col], ...[...righe].sort((a, b) => a[1].id - b[1].id).map(([n, r]) => [n, String(r.id), r.tipo, ...col.map(c => r[c])])];
writeFileSync(join(fuori, "schede.csv"), "\uFEFF" + csv.map(r => r.map(q).join(",")).join("\r\n") + "\r\n");
console.log(`Pronta: ${fuori}`);
