// Caratteri di un PDF: larghezze, che lettera è ogni codice e quali lettere si possono scrivere.
import { ASIA, gemelli } from "./testo.js";
const NOMI = Object.fromEntries(("space: |exclam:!|quotedbl:\"|numbersign:#|dollar:$|percent:%|ampersand:&|quotesingle:'|quoteright:’|quoteleft:‘|parenleft:(|parenright:)|asterisk:*|plus:+|comma:,|hyphen:-|sfthyphen:-|minus:−|period:.|slash:/|colon::|semicolon:;|less:<|equal:=|greater:>|question:?|at:@|bracketleft:[|backslash:\\|bracketright:]|asciicircum:^|underscore:_|grave:`|braceleft:{|bar:∣|braceright:}|asciitilde:~|" +
  "zero:0|one:1|two:2|three:3|four:4|five:5|six:6|seven:7|eight:8|nine:9|endash:–|emdash:—|quotedblleft:“|quotedblright:”|quotesinglbase:‚|quotedblbase:„|guillemotleft:«|guillemotright:»|guilsinglleft:‹|guilsinglright:›|bullet:•|ellipsis:…|dagger:†|daggerdbl:‡|section:§|paragraph:¶|degree:°|copyright:©|registered:®|trademark:™|Euro:€|sterling:£|yen:¥|cent:¢|" +
  "ff:ff|fi:fi|fl:fl|ffi:ffi|ffl:ffl|germandbls:ß|ae:æ|AE:Æ|oe:œ|OE:Œ|oslash:ø|Oslash:Ø|aring:å|Aring:Å|ccedilla:ç|Ccedilla:Ç|ntilde:ñ|Ntilde:Ñ|dotlessi:ı|multiply:×|divide:÷|plusminus:±|mu:µ|periodcentered:·|nbspace:\u00a0|onehalf:½|onequarter:¼|threequarters:¾|onesuperior:¹|twosuperior:²|threesuperior:³|ordfeminine:ª|ordmasculine:º|exclamdown:¡|questiondown:¿|fraction:⁄|logicalnot:¬|brokenbar:¦|currency:¤|lslash:ł|Lslash:Ł")
  .split("|").map(v => { const i = v.indexOf(":"); return [v.slice(0, i), v.slice(i + 1)]; }));
NOMI.bar = "|";
for (const [s, m] of Object.entries({ grave: "\u0300", acute: "\u0301", circumflex: "\u0302", tilde: "\u0303", dieresis: "\u0308", caron: "\u030c", cedilla: "\u0327" }))
  for (const l of "aeiounyszcrAEIOUNYSZCR") { const c = (l + m).normalize("NFC"); if (c.length === 1) NOMI[l + s] ??= c; }
export function lettera(nome) {
  if (!nome || nome === ".notdef") return null;
  if (NOMI[nome]) return NOMI[nome];
  if (/^[A-Za-z]$/.test(nome)) return nome;
  const u = /^(?:uni([0-9A-F]{4})|u([0-9A-F]{4,6}))$/.exec(nome);
  if (u) return String.fromCodePoint(parseInt(u[1] ?? u[2], 16));
  return nome.includes(".") ? lettera(nome.split(".")[0]) : null;
}
const tavola = cod => { const d = new TextDecoder(cod); return Array.from({ length: 256 }, (_, i) => i < 32 ? null : d.decode(Uint8Array.of(i))); };
const WIN = tavola("windows-1252"), MAC = tavola("macintosh"), STD = WIN.map((c, i) => i < 127 ? c : null);
STD[39] = "’"; STD[96] = "‘";
for (const [i, c] of Object.entries({ 161: "¡", 162: "¢", 163: "£", 164: "⁄", 165: "¥", 167: "§", 169: "'", 170: "“", 171: "«", 172: "‹", 173: "›", 174: "fi", 175: "fl", 177: "–", 178: "†", 179: "‡", 180: "·", 182: "¶", 183: "•", 184: "‚", 185: "„", 186: "”", 187: "»", 188: "…", 208: "—", 225: "Æ", 233: "Ø", 234: "Œ", 241: "æ", 245: "ı", 249: "ø", 250: "œ", 251: "ß" })) STD[i] = c;
for (const t of [WIN, MAC]) t[173] ??= "-";
/** Le legature restano una cosa sola nel PDF ma nel testo sono le loro lettere. */
const sciogli = s => gemelli(s).replace(/[\uFB00-\uFB06]/g, c => c.normalize("NFKC")).replace(/\0/g, "");

const latin = b => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
export { latin };
export const COREA = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/;

/** Tabella ToUnicode: codice (stringa di byte) -> testo. */
export function leggiCMap(s) {
  const m = new Map(), lun = new Set();
  const byte = h => h.replace(/\s+/g, "").replace(/../g, x => String.fromCharCode(parseInt(x, 16)));
  const uni = h => { const b = byte(h); let r = ""; for (let i = 0; i + 1 < b.length; i += 2) r += String.fromCharCode(b.charCodeAt(i) << 8 | b.charCodeAt(i + 1)); return b.length === 1 ? b : r; };
  const num = b => [...b].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
  const cod = (n, l) => { let r = ""; for (let i = 0; i < l; i++) { r = String.fromCharCode(n & 255) + r; n = Math.floor(n / 256); } return r; };
  for (const [, t] of s.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) for (const [, a] of t.matchAll(/<([^>]*)>\s*<[^>]*>/g)) lun.add(byte(a).length);
  for (const [, t] of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, a, b] of t.matchAll(/<([^>]*)>\s*<([^>]*)>/g)) m.set(byte(a), sciogli(uni(b)));
  for (const [, t] of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const [, a, b, c, l] of t.matchAll(/<([^>]*)>\s*<([^>]*)>\s*(?:<([^>]*)>|\[([^\]]*)\])/g)) {
    const da = byte(a), n = num(da), fine = Math.min(num(byte(b)), n + 65535);
    if (l !== undefined) [...l.matchAll(/<([^>]*)>/g)].forEach((x, i) => m.set(cod(n + i, da.length), sciogli(uni(x[1]))));
    else { const base = uni(c); for (let i = 0; n + i <= fine; i++) m.set(cod(n + i, da.length), sciogli(base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + i))); }
  }
  return { m, lun: lun.size === 1 ? [...lun][0] : 0 };
}

/** Descrive un carattere. `L` è pdf-lib, `d` il documento, `misura(nome)` le larghezze dei 14 caratteri di base. */
export function carattere(L, d, f, misura) {
  const { PDFName: N, PDFArray, PDFDict, PDFNumber, PDFRawStream, decodePDFRawStream } = L;
  const get = (o, k) => o?.lookup?.(N.of(k)), nome = o => o instanceof N ? o.decodeText() : "", num = (o, r) => o instanceof PDFNumber ? o.asNumber() : r;
  const testo = s => s instanceof PDFRawStream ? latin(decodePDFRawStream(s).decode()) : null;
  const tipo = nome(get(f, "Subtype")), base = nome(get(f, "BaseFont")).replace(/^[A-Z]{6}\+/, "");
  const tu = testo(get(f, "ToUnicode")), cmap = tu ? leggiCMap(tu) : { m: new Map(), lun: 0 };
  const F = { base, nb: 1, uni: new Map(), larg: () => 0, scrivibili: new Map(), visti: new Map(), ok: tipo !== "Type3" };
  const disc = tipo === "Type0" ? get(f, "DescendantFonts")?.lookup(0) : f, desc = get(disc, "FontDescriptor"), flag = num(get(desc, "Flags"), 0);
  F.grassetto = /bold|black|heavy|semibold|-bd|cmbx/i.test(base) || !!(flag & 0x40000);
  F.corsivo = /italic|oblique|-it\b|cmti|slant/i.test(base) || !!(flag & 64);
  F.fisso = /mono|courier|consol|cmtt/i.test(base) || !!(flag & 1);
  F.grazie = !F.fisso && (/times|serif|roman|caladea|constantia|baskerville|didot|bodoni|tinos|gelasio|garamond|georgia|cambria|book|palatino|minion|cmr|cmbx|cmti|sfrm|lmroman|nimbusrom|libertin|charter/i.test(base) && !/sans/i.test(base) || (!!(flag & 2) && !/sans|arial|helvet|calibri/i.test(base)));
  if (tipo === "Type0") {
    F.nb = 2;
    const enc = nome(get(f, "Encoding"));
    if (/^Uni\w+-(?:UTF16|UCS2)-H$/.test(enc) && !get(desc, "FontFile3") && !get(desc, "FontFile2")) { // il carattere di riserva di modifica-pdf.js: ogni codice è la lettera
      F.uni = { get: b => String.fromCharCode(b.charCodeAt(0) << 8 | b.charCodeAt(1)) }; F.larg = () => 1000;
      F.scrivibili = { get: u => u.length === 1 && (ASIA.test(u) || COREA.test(u)) ? String.fromCharCode(u.charCodeAt(0) >> 8, u.charCodeAt(0) & 255) : undefined };
      return F;
    }
    if (!/^Identity-/.test(enc) || (cmap.lun && cmap.lun !== 2)) F.ok = false;
    const w = new Map(), W = get(disc, "W"), dw = num(get(disc, "DW"), 1000);
    if (W instanceof PDFArray) for (let i = 0; i < W.size();) {
      const c = W.lookup(i).asNumber(), x = W.lookup(i + 1);
      if (x instanceof PDFArray) { for (let k = 0; k < x.size(); k++) w.set(c + k, x.lookup(k).asNumber()); i += 2; }
      else { const v = W.lookup(i + 2).asNumber(); for (let k = c; k <= Math.min(x.asNumber(), c + 65535); k++) w.set(k, v); i += 3; }
    }
    F.larg = b => w.get(b.charCodeAt(0) << 8 | b.charCodeAt(1)) ?? dw;
    F.uni = cmap.m;
    for (const [c, u] of cmap.m) if (c.length === 2 && c !== "\0\0" && u && !F.scrivibili.has(u)) F.scrivibili.set(u, c);
    return F;
  }
  // caratteri semplici, un byte per lettera
  const enc = get(f, "Encoding"), incorporato = ["FontFile", "FontFile2", "FontFile3"].some(k => get(desc, k));
  const bn = enc instanceof PDFDict ? nome(get(enc, "BaseEncoding")) : nome(enc);
  let tab = bn === "WinAnsiEncoding" ? WIN : bn === "MacRomanEncoding" ? MAC : /symbol|dingbat/i.test(base) || incorporato && !(flag & 32) ? [] : STD;
  tab = [...tab];
  const dentro = testo(get(desc, "FontFile"));
  if (dentro && !bn) for (const [, c, n] of dentro.slice(0, 40000).matchAll(/dup\s+(\d+)\s*\/([\w.]+)\s+put/g)) tab[+c] = lettera(n);
  const diff = enc instanceof PDFDict ? get(enc, "Differences") : null;
  if (diff instanceof PDFArray) { let c = 0; for (let i = 0; i < diff.size(); i++) { const x = diff.lookup(i); if (x instanceof PDFNumber) c = x.asNumber(); else tab[c++] = lettera(nome(x)); } }
  for (let c = 0; c < 256; c++) { const k = String.fromCharCode(c), u = cmap.m.get(k) || tab[c]; if (u) F.uni.set(k, sciogli(u)); }
  const W = get(f, "Widths"), primo = num(get(f, "FirstChar"), 0), manca = num(get(desc, "MissingWidth"), 0);
  if (W instanceof PDFArray) F.larg = b => { const i = b.charCodeAt(0) - primo; return i >= 0 && i < W.size() ? num(W.lookup(i), 0) : manca; };
  else { const m = misura(F); F.larg = b => m(F.uni.get(b) ?? " "); }
  // In un carattere ridotto si scrivono solo le lettere che ci sono di sicuro.
  const insieme = get(desc, "CharSet"), presenti = insieme?.decodeText ? new Set([...insieme.decodeText().matchAll(/\/([\w.]+)/g)].map(m => lettera(m[1]))) : null;
  for (const [c, u] of F.uni) if (F.larg(c) > 0 && !F.scrivibili.has(u) && (!incorporato || cmap.m.has(c) || presenti?.has(u))) F.scrivibili.set(u, c);
  return F;
}
/** Codice con cui scrivere `u` in questo carattere, o undefined se la lettera non c'è. */
export const codice = (F, u) => F.scrivibili.get(u) ?? F.visti.get(u);
