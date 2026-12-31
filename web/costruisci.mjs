// Prepara la versione per il browser in web/dist: node web/costruisci.mjs
// È la stessa interfaccia di ui/, con web/piattaforma.js al posto della parte in Rust.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { LINGUE } from "../ui/lingue.js";

const qui = dirname(fileURLToPath(import.meta.url)), ui = join(qui, "..", "ui"), dist = join(qui, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
cpSync(ui, dist, { recursive: true, filter: f => relative(ui, f) !== "mt" }); // il traduttore resta su Windows
for (const f of ["pdfjs", "icone", "piattaforma.js", "manifest.webmanifest"]) // pdf.js "legacy": adatto anche a Safari meno recenti
  cpSync(join(qui, f), join(dist, f), { recursive: true });

const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
const cambia = (s, a, b) => { if (s.split(a).length !== 2) throw Error("index.html è cambiato, non trovo: " + a); return s.replace(a, b); };
// La pagina si presenta in inglese; il programma, una volta aperto, parla la lingua del dispositivo.
const DESCRIZIONE = "Postilla is a free PDF reader for quick reviews: select a passage, write a note and hand everything to your AI. Documents and notes stay on your device.";
// Che cos'è Postilla, in una forma che motori di ricerca e AI leggono senza interpretare la pagina.
const SCHEDA = {
  "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Postilla",
  description: DESCRIZIONE,
  applicationCategory: "BusinessApplication", operatingSystem: "Windows 11, iOS, iPadOS, browser", inLanguage: Object.keys(LINGUE),
  url: "https://animenio.github.io/Postilla/", sameAs: "https://github.com/Animenio/Postilla", offers: { "@type": "Offer", price: 0, priceCurrency: "EUR" },
};
let html = readFileSync(join(dist, "index.html"), "utf8");
html = cambia(html, "<title>Postilla</title>", `<meta http-equiv="Content-Security-Policy" content="${CSP}">
<title>Postilla</title>
<meta name="description" content="${DESCRIZIONE}">
<meta property="og:title" content="Postilla: quick notes on PDF and Word">
<meta property="og:description" content="${DESCRIZIONE}">
<meta property="og:type" content="website">
<meta property="og:url" content="https://animenio.github.io/Postilla/">
<meta property="og:image" content="https://animenio.github.io/Postilla/icone/512.png">
<link rel="canonical" href="https://animenio.github.io/Postilla/">
<script type="application/ld+json">${JSON.stringify(SCHEDA)}</script>
<meta name="theme-color" content="#ffffff">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Postilla">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icone/192.png">
<link rel="apple-touch-icon" href="icone/180.png">`);
html = cambia(html, '<script type="module" src="app.js"></script>', '<script src="piattaforma.js"></script>\n<script type="module" src="app.js"></script>');
writeFileSync(join(dist, "index.html"), html);
const { version } = JSON.parse(readFileSync(join(qui, "..", "tauri.conf.json"), "utf8"));
const posta = readFileSync(join(qui, "..", "posta.txt"), "utf8").replace("\uFEFF", "").trim(); // vedi src/segnala.rs
if (posta && !/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(posta)) throw Error("posta.txt contiene un indirizzo non valido");
writeFileSync(join(dist, "piattaforma.js"), cambia(cambia(readFileSync(join(dist, "piattaforma.js"), "utf8"), "__VERSIONE__", version), "__POSTA__", posta));

const file = readdirSync(dist, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
  .map(f => relative(dist, join(f.parentPath, f.name)).replaceAll("\\", "/")).sort();
const h = createHash("sha256");
for (const f of file) h.update(f).update(readFileSync(join(dist, f)));
const versione = "postilla-" + h.digest("hex").slice(0, 12);
const sw = readFileSync(join(qui, "sw.js"), "utf8").replace("__VERSIONE__", versione).replace("__FILE__", JSON.stringify(["./", ...file.filter(f => f !== "index.html" && !/LICEN[SZ]/.test(f))]));
writeFileSync(join(dist, "sw.js"), sw);
console.log(`${versione}: ${file.length + 1} file in ${dist}`);
