// Motore di traduzione Bergamot (lo stesso di Firefox) in un worker: non blocca la lettura.
importScripts("bergamot-translator.js");
const ALIGN = { model: 256, lex: 64, vocab: 64, srcvocab: 64, trgvocab: 64 };
const CONFIG = `beam-size: 1
normalize: 1.0
word-penalty: 0
max-length-break: 128
mini-batch-words: 1024
workspace: 128
max-length-factor: 2.0
skip-cost: true
cpu-threads: 0
quiet: true
quiet-translation: true
gemm-precision: int8shiftAlphaAll
alignment: soft
`;
let engine, service;
const models = new Map();
const ready = () => engine ??= new Promise((ok, ko) => {
  const m = loadBergamot({
    INITIAL_MEMORY: 41943040, print() {}, locateFile: f => f,
    onAbort: () => ko(Error("Il motore di traduzione non si avvia")),
    onRuntimeInitialized: () => Promise.resolve().then(() => { service = new m.BlockingService({ cacheSize: 0 }); ok([m]); }),
  });
});

async function load({ da, a, dati }) {
  const [m] = await ready(), key = da + "_" + a;
  if (models.has(key)) return;
  const n = new DataView(dati).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(dati, 4, n)));
  const mem = {}; let at = 4 + n;
  for (const [t, len] of head) {
    mem[t] = new m.AlignedMemory(len, ALIGN[t]);
    mem[t].getByteArrayView().set(new Uint8Array(dati, at, len));
    at += len;
  }
  const v = new m.AlignedMemoryList();
  if (mem.vocab) v.push_back(mem.vocab); else { v.push_back(mem.srcvocab); v.push_back(mem.trgvocab); }
  models.set(key, new m.TranslationModel(da, a, CONFIG, mem.model, mem.lex ?? null, v, null));
}

/** Traduce HTML: il segno <b> intorno alla selezione viene riportato sulle parole corrispondenti. */
async function translate({ passi, html }) {
  const [m] = await ready();
  const ms = new m.VectorString(), o = new m.VectorResponseOptions();
  let r;
  try {
    for (const h of html) { ms.push_back(h); o.push_back({ qualityScores: false, alignment: true, html: true }); }
    const [x, y] = passi.map(p => models.get(p));
    r = y ? service.translateViaPivoting(x, y, ms, o) : service.translate(x, ms, o);
    return html.map((_, i) => r.get(i).getTranslatedText());
  } finally { r?.delete(); o.delete(); ms.delete(); }
}
onmessage = async ({ data: { id, cmd, ...a } }) => {
  try { postMessage({ id, ok: await { load, translate }[cmd](a) }); }
  catch (e) { postMessage({ id, err: e?.message ?? String(e) }); }
};
