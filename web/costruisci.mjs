// Prepara la versione per il browser in web/dist: node web/costruisci.mjs
// È la stessa interfaccia di ui/, con web/piattaforma.js al posto della parte in Rust.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const qui = dirname(fileURLToPath(import.meta.url)), ui = join(qui, "..", "ui"), dist = join(qui, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
cpSync(ui, dist, { recursive: true, filter: f => relative(ui, f) !== "mt" }); // il traduttore resta su Windows
for (const f of ["pdfjs", "icone", "piattaforma.js", "manifest.webmanifest"]) // pdf.js "legacy": adatto anche a Safari meno recenti
  cpSync(join(qui, f), join(dist, f), { recursive: true });

const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
const cambia = (s, a, b) => { if (s.split(a).length !== 2) throw Error("index.html è cambiato, non trovo: " + a); return s.replace(a, b); };
let html = readFileSync(join(dist, "index.html"), "utf8");
html = cambia(html, "<title>Postilla</title>", `<meta http-equiv="Content-Security-Policy" content="${CSP}">
<title>Postilla</title>
<meta name="description" content="Leggi un PDF, evidenzi, scrivi la nota.">
<meta name="theme-color" content="#ffffff">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Postilla">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icone/192.png">
<link rel="apple-touch-icon" href="icone/180.png">`);
html = cambia(html, '<script type="module" src="app.js"></script>', '<script src="piattaforma.js"></script>\n<script type="module" src="app.js"></script>');
writeFileSync(join(dist, "index.html"), html);

const file = readdirSync(dist, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
  .map(f => relative(dist, join(f.parentPath, f.name)).replaceAll("\\", "/")).sort();
const h = createHash("sha256");
for (const f of file) h.update(f).update(readFileSync(join(dist, f)));
const versione = "postilla-" + h.digest("hex").slice(0, 12);
const sw = readFileSync(join(qui, "sw.js"), "utf8").replace("__VERSIONE__", versione).replace("__FILE__", JSON.stringify(["./", ...file.filter(f => f !== "index.html" && !/LICEN[SZ]/.test(f))]));
writeFileSync(join(dist, "sw.js"), sw);
console.log(`${versione}: ${file.length + 1} file in ${dist}`);
