// Prepara l'interfaccia dell'app per Mac in web/mac: node web/mac.mjs
// È quella di ui/ con il pdf.js "legacy", che funziona anche con la versione di Safari dei Mac non aggiornati.
import { cpSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const qui = dirname(fileURLToPath(import.meta.url)), dove = join(qui, "mac");
rmSync(dove, { recursive: true, force: true });
cpSync(join(qui, "..", "ui"), dove, { recursive: true });
cpSync(join(qui, "pdfjs"), join(dove, "pdfjs"), { recursive: true });
console.log("Interfaccia per Mac in " + dove);
