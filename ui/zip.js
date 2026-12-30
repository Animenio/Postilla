// Legge e riscrive un file zip (.docx) cambiando solo alcune parti: le altre passano così come sono.
const flusso = async (b, t) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(t)).arrayBuffer());
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0; };

export function apriZip(byte) {
  const v = new DataView(byte.buffer, byte.byteOffset, byte.byteLength), voci = [];
  let p = byte.length - 22;
  while (p >= 0 && v.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw Error("Il file Word non è leggibile.");
  let q = v.getUint32(p + 16, true);
  for (let i = v.getUint16(p + 10, true); i > 0; i--) {
    if (v.getUint32(q, true) !== 0x02014b50) throw Error("Il file Word non è leggibile.");
    const l = v.getUint16(q + 28, true), x = v.getUint16(q + 30, true), c = v.getUint16(q + 32, true), at = v.getUint32(q + 42, true), peso = v.getUint32(q + 20, true);
    if (peso === 0xffffffff || at === 0xffffffff) throw Error("Il file Word è troppo grande per modificarlo qui.");
    const da = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    voci.push({ nome: new TextDecoder().decode(byte.subarray(q + 46, q + 46 + l)), testa: byte.slice(q, q + 46 + l + x + c), l, metodo: v.getUint16(q + 10, true), dati: byte.subarray(da, da + peso) });
    q += 46 + l + x + c;
  }
  const trova = nome => voci.find(e => e.nome === nome);
  return {
    nomi: voci.map(e => e.nome),
    async testo(nome) {
      const e = trova(nome);
      if (!e) return null;
      return new TextDecoder("utf-8", { ignoreBOM: true }).decode(e.metodo === 8 ? await flusso(e.dati, new DecompressionStream("deflate-raw")) : e.dati);
    },
    async metti(nome, testo) {
      const e = trova(nome), b = new TextEncoder().encode(testo), t = new DataView(e.testa.buffer);
      e.dati = await flusso(b, new CompressionStream("deflate-raw")); e.metodo = 8;
      t.setUint16(10, 8, true); t.setUint32(16, crc(b), true); t.setUint32(20, e.dati.length, true); t.setUint32(24, b.length, true);
    },
    chiudi() {
      const pezzi = [], indice = []; let at = 0;
      for (const e of voci) {
        const t = new DataView(e.testa.buffer), h = new Uint8Array(30 + e.l), w = new DataView(h.buffer);
        t.setUint16(8, t.getUint16(8, true) & ~8, true); // le misure stanno in testa, non in coda
        w.setUint32(0, 0x04034b50, true); h.set(e.testa.subarray(6, 28), 4); w.setUint16(26, e.l, true); h.set(e.testa.subarray(46, 46 + e.l), 30);
        t.setUint32(42, at, true); pezzi.push(h, e.dati); indice.push(e.testa); at += h.length + e.dati.length;
      }
      const lungo = indice.reduce((s, i) => s + i.length, 0), fine = new Uint8Array(22), f = new DataView(fine.buffer);
      f.setUint32(0, 0x06054b50, true); f.setUint16(8, voci.length, true); f.setUint16(10, voci.length, true); f.setUint32(12, lungo, true); f.setUint32(16, at, true);
      const out = new Uint8Array(at + lungo + 22); let i = 0;
      for (const b of [...pezzi, ...indice, fine]) { out.set(b, i); i += b.length; }
      return out;
    },
  };
}
