// Un file .xlsx scritto da zero: testi come testo (nessuna formula può partire), numeri come numeri, intestazione
// bloccata e filtri. Excel non apre celle oltre 32.767 caratteri: il testo intero va nel foglio «Long texts».
export const LIMITE = 32767;
const PEZZO = 32000, LUNGHI = "Long texts";
const enc = new TextEncoder();

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
async function comprimi(b) {
  try { return [8, new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer())]; }
  catch { return [0, b]; } // browser meno recenti: il file è solo più grande
}
async function zip(voci) {
  const pezzi = [], indice = []; let at = 0, lungo = 0;
  for (const [nome, testo] of voci) {
    const b = enc.encode(testo), n = enc.encode(nome), [metodo, dati] = await comprimi(b), v = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x800], [4, metodo], [8, 0x21], [22, n.length]].forEach(([p, x]) => v.setUint16(p, x, true));
    [[10, crc(b)], [14, dati.length], [18, b.length]].forEach(([p, x]) => v.setUint32(p, x, true));
    const testa = new DataView(new ArrayBuffer(4)), centro = new DataView(new ArrayBuffer(6)), coda = new DataView(new ArrayBuffer(14));
    testa.setUint32(0, 0x04034b50, true); centro.setUint32(0, 0x02014b50, true); centro.setUint16(4, 20, true); coda.setUint32(10, at, true);
    pezzi.push(testa.buffer, v.buffer, n, dati); indice.push(centro.buffer, v.buffer, coda.buffer, n);
    at += 30 + n.length + dati.length; lungo += 46 + n.length;
  }
  const f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, voci.length, true); f.setUint16(10, voci.length, true); f.setUint32(12, lungo, true); f.setUint32(16, at, true);
  return new Uint8Array(await new Blob([...pezzi, ...indice, f.buffer]).arrayBuffer());
}

/** Testo sicuro in XML: i caratteri che XML non ammette si tolgono, le sequenze _xHHHH_ che Excel tradurrebbe si proteggono. */
const xml = s => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
  .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, "_x005F_").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colonna = i => { let s = ""; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
/** Un nome di foglio valido e diverso dagli altri. */
function nomeFoglio(n, usati) {
  const base = n.replace(/[[\]:*?/\\]/g, " ").trim().replace(/^'|'$/g, "").slice(0, 28) || "Foglio";
  let x = base; for (let i = 2; usati.has(x.toLowerCase()); i++) x = `${base.slice(0, 25)} ${i}`;
  usati.add(x.toLowerCase()); return x;
}

/** `fogli`: [{ nome, colonne: [nomi], righe: [[valori]] }]. `lunghi`: quanti testi sono finiti nel foglio a parte. */
export async function xlsx(fogli) {
  const lunghi = [], usati = new Set([LUNGHI.toLowerCase()]), nomi = fogli.map(f => nomeFoglio(f.nome, usati));
  const foglio = (f, nome) => {
    const cella = (v, r, c, stile = "") => {
      if (v == null || v === "") return "";
      const dove = colonna(c) + r;
      if (typeof v === "number" && Number.isFinite(v)) return `<c r="${dove}"${stile}><v>${v}</v></c>`;
      let s = String(v);
      if (s.length > LIMITE && nome !== LUNGHI) {
        for (let i = 0, n = 1; i < s.length; n++) { let z = Math.min(i + PEZZO, s.length); if (z < s.length && /[\uD800-\uDBFF]/.test(s[z - 1])) z--; lunghi.push([nome, dove, n, s.slice(i, z)]); i = z; }
        s = `${s.slice(0, PEZZO).replace(/[\uD800-\uDBFF]$/, "")} […] → ${LUNGHI}: ${nome}!${dove}`;
      }
      return `<c r="${dove}" t="inlineStr"${stile}><is><t xml:space="preserve">${xml(s)}</t></is></c>`;
    };
    const righe = f.righe.map((r, i) => `<row r="${i + 2}">${r.map((v, c) => cella(v, i + 2, c)).join("")}</row>`).join("");
    const larghe = f.colonne.map((n, c) => { let m = n.length; for (const r of f.righe.slice(0, 200)) m = Math.max(m, String(r[c] ?? "").length); return `<col min="${c + 1}" max="${c + 1}" width="${Math.min(60, Math.max(9, m + 2))}" customWidth="1"/>`; }).join("");
    const fine = `${colonna(Math.max(0, f.colonne.length - 1))}${f.righe.length + 1}`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${fine}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${larghe}</cols><sheetData><row r="1">${f.colonne.map((n, c) => cella(n, 1, c, ' s="1"')).join("")}</row>${righe}</sheetData><autoFilter ref="A1:${fine}"/></worksheet>`;
  };
  const parti = fogli.map((f, i) => foglio(f, nomi[i]));
  if (lunghi.length) { nomi.push(LUNGHI); parti.push(foglio({ colonne: ["sheet", "cell", "part", "text"], righe: lunghi }, LUNGHI)); }
  const T = "http://schemas.openxmlformats.org/", x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', n = parti.map((_, i) => i + 1);
  const dati = await zip([
    ["[Content_Types].xml", `${x}<Types xmlns="${T}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${n.map(i => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${x}<Relationships xmlns="${T}package/2006/relationships"><Relationship Id="rId1" Type="${T}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${x}<workbook xmlns="${T}spreadsheetml/2006/main" xmlns:r="${T}officeDocument/2006/relationships"><sheets>${n.map(i => `<sheet name="${xml(nomi[i - 1])}" sheetId="${i}" r:id="rId${i}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${x}<Relationships xmlns="${T}package/2006/relationships">${n.map(i => `<Relationship Id="rId${i}" Type="${T}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}<Relationship Id="rId${n.length + 1}" Type="${T}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `${x}<styleSheet xmlns="${T}spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`],
    ...parti.map((p, i) => [`xl/worksheets/sheet${i + 1}.xml`, p]),
  ]);
  return { dati, lunghi: new Set(lunghi.map(l => l[0] + l[1])).size };
}
