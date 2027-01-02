// Postilla nel browser: gli stessi comandi della parte in Rust, con documenti, note e versioni
// conservati nel dispositivo (IndexedDB). Va caricato prima di app.js. Nulla viene inviato in rete.
(() => {
  "use strict";
  const FORMATO = 1;

  // ---------------------------------------------------------------- archivio
  // doc: nome -> { nome, impronta, mtime }        byte: impronta -> ArrayBuffer (una copia sola)
  // note: nome -> { file, mtime }                 versioni: nome -> [{ n, quando, impronta, …, file, ricerca? }]
  // ricerca: nome -> evidenze della Modalità Ricerca (come ricerca.rs)      progetti: id -> progetto (come progetti.rs)
  // codifiche: «progetto/nome» -> testo di una codifica conservata o delle decisioni su un documento
  const NEGOZI = ["doc", "byte", "note", "versioni", "app", "ricerca", "progetti", "codifiche", "richieste"];
  // richieste: nome -> evidenze chieste all'AI e non ancora decise (come proposte.rs)
  let base;
  const apriBase = () => base ??= new Promise((ok, ko) => {
    const r = indexedDB.open("postilla", 5);
    r.onupgradeneeded = () => { for (const n of NEGOZI) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
    r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { r.result.close(); base = null; }; ok(r.result); };
    r.onerror = () => { base = null; ko(Error("Questo browser non permette di conservare i documenti (navigazione privata?).")); };
  });
  const esito = r => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  /** Una transazione sola: o si scrive tutto o niente. `f` riceve leggi, scrivi, togli, chiavi. */
  async function transazione(modo, f) {
    const t = (await apriBase()).transaction(NEGOZI, modo), s = n => t.objectStore(n);
    const fine = new Promise((ok, ko) => { t.oncomplete = ok; t.onabort = t.onerror = () => ko(t.error); });
    fine.catch(() => {});
    try {
      const r = await f({
        leggi: (n, k) => esito(s(n).get(k)), scrivi: (n, k, v) => esito(s(n).put(v, k)),
        togli: (n, k) => esito(s(n).delete(k)), chiavi: n => esito(s(n).getAllKeys()), tutti: n => esito(s(n).getAll()),
      });
      await fine;
      return r;
    } catch (e) {
      try { t.abort(); } catch { /* già chiusa */ }
      if (e?.name === "QuotaExceededError" || t.error?.name === "QuotaExceededError")
        throw Error("NON salvato: lo spazio disponibile su questo dispositivo è esaurito. Esporta ed elimina qualche documento.");
      throw e;
    }
  }
  const legge = f => transazione("readonly", f), scrive = f => transazione("readwrite", f);

  /** FNV-1a a 64 bit, come word::fingerprint: i progetti si scambiano con la versione per Windows. */
  function impronta(b) {
    let hi = 0xcbf29ce4, lo = 0x84222325;
    for (let i = 0; i < b.length; i++) {
      lo = (lo ^ b[i]) >>> 0;
      const t = lo * 435;
      hi = (hi * 435 + Math.floor(t / 4294967296) + lo * 256) % 4294967296;
      lo = t % 4294967296;
    }
    return hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");
  }

  const vuoto = () => ({ istruzioni: "", documento: "", ultimo: 0, note: [] });
  let orologio = 0; // le date devono sempre crescere, anche con due scritture nello stesso millisecondo
  const adesso = () => orologio = Math.max(Date.now(), orologio + 1);

  // ---------------------------------------------------------------- note (come store.rs)
  const NOTA = { id: "", tipo: "", stato: "", pagina: 0, sezione: "", testo: "", commento: "", risposta: "", prima: "", dopo: "", creata: "", impronta: "", aree: [] };
  const numero = n => +(/^n(\d+)$/.exec(n.id)?.[1] ?? 0);
  function aggiungi(file, nota) {
    const n = { ...NOTA, ...nota };
    file.ultimo = Math.max(file.ultimo, 0, ...file.note.map(numero));
    if (!n.id || file.note.some(o => o.id === n.id)) n.id = `n${++file.ultimo}`; // gli id non si riusano
    file.note.push(n);
  }
  const aggiorna = (path, f) => scrive(async t => {
    if (!(await t.leggi("doc", path))) throw Error("Questo documento non è più sul dispositivo.");
    const file = (await t.leggi("note", path))?.file ?? vuoto();
    f(file);
    file.documento = path;
    const note_mtime = adesso();
    await t.scrivi("note", path, { file, mtime: note_mtime });
    return { note: file.note, note_mtime };
  });

  // ---------------------------------------------------------------- versioni (come project.rs)
  const testoNote = f => JSON.stringify([f.note, f.ultimo]);
  async function salvaIn(t, path, quando, posizione, motivo) {
    const d = await t.leggi("doc", path), file = (await t.leggi("note", path))?.file ?? vuoto(), v = await t.leggi("versioni", path) ?? [], u = v.at(-1), ricerca = await t.leggi("ricerca", path);
    if (u && u.impronta === d.impronta && testoNote(u.file) === testoNote(file) && testoRicerca(u.ricerca) === testoRicerca(ricerca)) return [u.n, false];
    const n = (u?.n ?? 0) + 1;
    v.push({ n, quando, impronta: d.impronta, aperte: file.note.filter(n => n.stato !== "risolta").length, totale: file.note.length, posizione, motivo, file, ...ricerca && { ricerca } });
    await t.scrivi("versioni", path, v);
    return [n, true];
  }
  /** Mette in uso documento e note di una versione. */
  async function usa(t, path, v) {
    const d = await t.leggi("doc", path), prima = (await t.leggi("note", path))?.file, mtime = adesso();
    if (d?.impronta !== v.impronta) await t.scrivi("doc", path, { nome: path, impronta: v.impronta, mtime });
    if (prima || v.file.note.length)
      await t.scrivi("note", path, { file: { ...v.file, documento: path, ultimo: Math.max(v.file.ultimo, prima?.ultimo ?? 0) }, mtime });
    if (v.ricerca) await t.scrivi("ricerca", path, v.ricerca); // una versione senza evidenze non cancella quelle raccolte dopo
  }
  const trova = (l, n) => { const v = l?.find(v => v.n === n); if (!v) throw Error("Questa versione non esiste più"); return v; };
  const scheda = ({ file, ricerca, ...v }) => v;
  /** Le evidenze a confronto: Windows scrive i campi in un altro ordine, e non è una differenza. */
  const testoRicerca = r => JSON.stringify(r, (_, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
  /** Toglie i contenuti che nessun documento e nessuna versione usa più. */
  async function pulisci(t) {
    const usati = new Set([...(await t.tutti("doc")).map(d => d.impronta), ...(await t.tutti("versioni")).flat().map(v => v.impronta)]);
    for (const k of await t.chiavi("byte")) if (!usati.has(k)) await t.togli("byte", k);
  }
  const spezza = nome => { const p = nome.lastIndexOf("."); return p > 0 ? [nome.slice(0, p), nome.slice(p)] : [nome, ""]; };
  async function libero(t, nome, etichetta = i => i > 1 ? ` (${i})` : "") {
    const [s, e] = spezza(nome), presi = new Set((await t.chiavi("doc")).map(k => k.toLowerCase()));
    for (let i = 1; ; i++) if (!presi.has((s + etichetta(i) + e).toLowerCase())) return s + etichetta(i) + e;
  }

  // ---------------------------------------------------------------- file .postilla (zip)
  const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
  const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
  /** Zip senza compressione: i PDF sono già compressi e le note pesano poco. */
  function zip(voci) {
    const pezzi = [], indice = []; let at = 0;
    for (const [nome, dati] of voci) {
      const n = new TextEncoder().encode(nome), c = crc(dati), comune = new DataView(new ArrayBuffer(26));
      comune.setUint16(0, 20, true); comune.setUint16(2, 0x800, true); comune.setUint16(8, 0x21, true); // 1 gennaio 1980
      comune.setUint32(10, c, true); comune.setUint32(14, dati.length, true); comune.setUint32(18, dati.length, true); comune.setUint16(22, n.length, true);
      const testa = new DataView(new ArrayBuffer(4)), centro = new DataView(new ArrayBuffer(6)), coda = new DataView(new ArrayBuffer(14));
      testa.setUint32(0, 0x04034b50, true); centro.setUint32(0, 0x02014b50, true); centro.setUint16(4, 20, true); coda.setUint32(10, at, true);
      pezzi.push(testa.buffer, comune.buffer, n, dati);
      indice.push(centro.buffer, comune.buffer, coda.buffer.slice(0, 14), n);
      at += 30 + n.length + dati.length;
    }
    const lungo = voci.reduce((s, [nome]) => s + 46 + new TextEncoder().encode(nome).length, 0), fine = new DataView(new ArrayBuffer(22));
    fine.setUint32(0, 0x06054b50, true); fine.setUint16(8, voci.length, true); fine.setUint16(10, voci.length, true); fine.setUint32(12, lungo, true); fine.setUint32(16, at, true);
    return new Blob([...pezzi, ...indice, fine.buffer], { type: "application/octet-stream" });
  }
  function apriZip(buf) {
    const v = new DataView(buf), voci = new Map();
    let p = buf.byteLength - 22;
    while (p >= 0 && v.getUint32(p, true) !== 0x06054b50) p--;
    if (p < 0) throw Error("non è un progetto di Postilla");
    for (let i = v.getUint16(p + 10, true), q = v.getUint32(p + 16, true); i > 0; i--) {
      const metodo = v.getUint16(q + 10, true), c = v.getUint32(q + 16, true), peso = v.getUint32(q + 20, true), l = v.getUint16(q + 28, true), at = v.getUint32(q + 42, true);
      voci.set(new TextDecoder().decode(new Uint8Array(buf, q + 46, l)), { metodo, c, peso, at });
      q += 46 + l + v.getUint16(q + 30, true) + v.getUint16(q + 32, true);
    }
    return Object.assign(async nome => {
      const e = voci.get(nome);
      if (!e) throw Error(`manca ${nome}`);
      const da = e.at + 30 + v.getUint16(e.at + 26, true) + v.getUint16(e.at + 28, true);
      let dati = new Uint8Array(buf, da, e.peso);
      if (e.metodo === 8) dati = new Uint8Array(await new Response(new Blob([dati]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
      else if (e.metodo) throw Error("compressione non prevista");
      else dati = dati.slice();
      if (crc(dati) !== e.c) throw Error("il file è danneggiato");
      return dati;
    }, { ha: nome => voci.has(nome), nomi: () => [...voci.keys()] });
  }
  const json = b => JSON.parse(new TextDecoder().decode(b));

  // ---------------------------------------------------------------- aggiunta di documenti
  /** Domanda con più risposte; `null` se si annulla. */
  function chiedi(titolo, testo, scelte) {
    const d = document.createElement("dialog"), h = document.createElement("h2"), p = document.createElement("p"), r = document.createElement("div");
    const tr = window.__TAURI__.tr ?? (s => s); // lo mette ui/testi.js
    h.textContent = tr(titolo); p.textContent = tr(testo); r.className = "scelte";
    return new Promise(ok => {
      const fine = v => { d.remove(); ok(v); };
      for (const [v, t] of [...scelte.map(([v, t]) => [v, tr(t)]), [null, window.__TAURI__.annulla ?? "Annulla"]]) { const b = document.createElement("button"); b.textContent = t; b.onclick = () => fine(v); r.append(b); }
      d.oncancel = () => fine(null);
      d.append(h, p, r); document.body.append(d); d.showModal();
    });
  }
  const WORD = /\.(docx?|rtf|odt|pages)$/i;
  const SOLO_PDF = "Su iPhone, iPad e nel browser Postilla legge solo i PDF. Salva prima il documento come PDF, poi aprilo qui.";
  const ora = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19); };
  const PRIMA = "prima di aprire il file aggiornato";
  const progetti = new Map(); // file .postilla e .postilla-ricerca scelti, in attesa di essere aperti

  /** Mette un PDF nell'archivio e restituisce il suo nome, oppure `null` se si annulla. */
  async function importa(file) {
    const nome = file.name.normalize("NFC").replace(/[\\/]/g, "-");
    if (/\.postilla(-ricerca)?(\.zip)?$/i.test(nome)) { const p = nome.replace(/\.zip$/i, ""); progetti.set(p, file); return p; }
    if (WORD.test(nome)) throw Error(`${nome}: ${SOLO_PDF}`);
    const buf = await file.arrayBuffer().catch(() => { throw Error(`Non riesco a leggere ${nome}: se è su iCloud, aspetta che sia scaricato e riprova.`); }), b = new Uint8Array(buf);
    if (!new TextDecoder("latin1").decode(b.subarray(0, 1024)).includes("%PDF-")) throw Error(`${nome} non è un PDF.`);
    navigator.storage?.persist?.().catch(() => {});
    const path = /\.pdf$/i.test(nome) ? nome : nome + ".pdf", fp = impronta(b), c = await legge(t => t.leggi("doc", path));
    if (c?.impronta === fp) return path;
    const scelta = !c ? "nuovo" : await chiedi(`«${path}» c'è già`, "Il file che hai scelto ha lo stesso nome ma un contenuto diverso.", [["aggiorna", "È la versione aggiornata: tieni le note"], ["nuovo", "È un altro documento"]]);
    if (!scelta) return null;
    return scrive(async t => {
      const p = scelta === "nuovo" ? await libero(t, path) : path;
      if (scelta === "aggiorna") await salvaIn(t, path, ora(), null, PRIMA);
      await t.scrivi("byte", fp, buf);
      await t.scrivi("doc", p, { nome: p, impronta: fp, mtime: adesso() });
      return p;
    });
  }
  async function importaTutti(files) {
    const out = [];
    for (const f of files) {
      try { const p = await importa(f); if (p) out.push(p); } // uno alla volta: possono servire domande
      catch (e) { avviso(e.message); }
    }
    return out;
  }
  const avviso = m => dispatchEvent(new CustomEvent("postilla-avviso", { detail: m }));

  async function apriProgetto(nome) {
    const f = progetti.get(nome);
    progetti.delete(nome);
    if (!f) throw Error("Scegli di nuovo il file del progetto.");
    let doc, versioni; const dati = new Map();
    try {
      const voce = apriZip(await f.arrayBuffer()), i = json(await voce("indice.json"));
      if (i.formato > FORMATO) throw Error("è stato salvato con una versione più recente di Postilla");
      doc = i.documento.split(/[\\/]/).pop();
      if (!/\.pdf$/i.test(doc)) throw Error(`contiene «${doc}». ${SOLO_PDF}`);
      versioni = [];
      for (const v of i.versioni) {
        if (!dati.has(v.impronta)) {
          const b = await voce(`documenti/${v.impronta}`);
          if (impronta(b) !== v.impronta) throw Error("il documento salvato è danneggiato");
          dati.set(v.impronta, b.buffer);
        }
        const ricerca = voce.ha(`ricerca/${v.n}.json`) ? json(await voce(`ricerca/${v.n}.json`)) : null;
        versioni.push({ ...v, ...ricerca && { ricerca }, file: { ...vuoto(), ...json(await voce(`note/${v.n}.json`)) } });
      }
      if (!versioni.length) throw Error("è vuoto");
    } catch (e) { throw Error(`Non riesco ad aprire ${nome}: ${e.message}`); }
    navigator.storage?.persist?.().catch(() => {});
    const u = versioni.at(-1);
    const qui = await legge(async t => ({ d: await t.leggi("doc", doc), n: (await t.leggi("note", doc))?.file ?? vuoto(), r: await t.leggi("ricerca", doc) }));
    const uguale = qui.d?.impronta === u.impronta && testoNote(qui.n) === testoNote(u.file) && (!u.ricerca || testoRicerca(qui.r) === testoRicerca(u.ricerca));
    if (uguale) return [doc, null];
    const scelta = !qui.d ? "nuovo" : await chiedi(`«${doc}» c'è già`, "Puoi passare allo stato salvato nel progetto (quello di adesso resta tra le versioni) oppure tenere due documenti separati.", [["usa", "Passa a quello del progetto"], ["nuovo", "Tienili separati"]]);
    if (!scelta) return [null, null];
    return scrive(async t => {
      const p = scelta === "nuovo" ? await libero(t, doc) : doc;
      for (const [k, b] of dati) await t.scrivi("byte", k, b);
      if (scelta === "nuovo") await t.scrivi("versioni", p, versioni);
      else await salvaIn(t, p, ora(), null, "prima di aprire il progetto");
      await usa(t, p, u);
      if (scelta !== "nuovo") { await salvaIn(t, p, ora(), u.posizione, "dal progetto aperto"); await pulisci(t); }
      return [p, scheda(u)];
    });
  }

  // ---------------------------------------------------------------- Modalità Ricerca (come ricerca.rs e progetti.rs)
  const sha256 = async b => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map(x => x.toString(16).padStart(2, "0")).join("");
  const unisciCampi = (a, da) => { for (const [k, v] of Object.entries(da)) if (v === null) delete a[k]; else a[k] = v; };
  const unisciVoci = (tutte, voci) => { for (const [id, m] of Object.entries(voci)) if (m === null) delete tutte[id]; else if (tutte[id]) unisciCampi(tutte[id], m); else tutte[id] = m; };
  /** `cambi`: raccolta -> id -> campi; un valore nullo toglie. */
  async function cambiaRicerca(t, path, cambi) {
    const f = await t.leggi("ricerca", path) ?? {};
    for (const [nome, voci] of Object.entries(cambi)) (nome === "documento" ? unisciCampi : unisciVoci)(f[nome] ??= {}, voci);
    f.formato = 1;
    await t.scrivi("ricerca", path, f);
    return f;
  }
  /** Le evidenze di un'altra copia: vince la voce modificata per ultima, nulla si toglie. */
  async function fondi(t, path, nuovi) {
    const qui = await t.leggi("ricerca", path) ?? {}, cambi = {};
    for (const k of ["schemi", "idee", "evidenze", "codifica", "tempi", "storia", "appunti"]) cambi[k] = Object.fromEntries(Object.entries(nuovi[k] ?? {}).filter(([id, v]) => { const o = qui[k]?.[id]; return !o || (v.modificata ?? "") > (o.modificata ?? ""); }));
    cambi.documento = Object.fromEntries(Object.entries(nuovi.documento ?? {}).filter(([c]) => qui.documento?.[c] === undefined));
    if (qui.documento?.versioni) { const v = { ...qui.documento.versioni }; for (const [h, x] of Object.entries(nuovi.documento?.versioni ?? {})) if (!v[h]) v[h] = { ...x, n: Object.keys(v).length + 1 }; cambi.documento.versioni = v; }
    await cambiaRicerca(t, path, cambi);
    return Object.keys(cambi.evidenze).length;
  }
  /** Impronta -> nome, per tutti i documenti del dispositivo. */
  async function impronte() {
    const out = new Map();
    for (const d of await legge(t => t.tutti("doc"))) { const b = await legge(t => t.leggi("byte", d.impronta)); if (b) out.set(await sha256(b), d.nome); }
    return out;
  }
  /** Di un documento, solo ciò che riguarda un progetto. */
  function solo(d, id) {
    const f = (k, si) => Object.fromEntries(Object.entries(d[k] ?? {}).filter(([i, v]) => si(i, v))), evidenze = f("evidenze", (_, e) => e.progetto === id), l = Object.values(evidenze), idee = new Set(l.flatMap(e => e.idee)), schemi = new Set(l.map(e => e.schema));
    return { formato: 1, documento: d.documento ?? {}, schemi: f("schemi", i => schemi.has(i)), idee: f("idee", i => idee.has(i)), codifica: f("codifica", i => i === id || i.startsWith(id + "@")), tempi: f("tempi", (_, t) => t.progetto === id), storia: f("storia", (_, s) => s.progetto === id), appunti: f("appunti", () => id !== "-"), evidenze };
  }
  const PERSONALI = ["ricercatore", "codifiche", "congelate", "visti", "osservatori", "registro", "tabella", "esporta", "confronto"]; // come in progetti.rs
  const daLeggere = new Map(); // nome -> File scelto da importare
  const conservate = async (t, id, prefisso) => { const l = (await t.chiavi("codifiche")).filter(k => k.startsWith(`${id}/${prefisso}`)), out = []; for (const k of l) out.push([k.slice(id.length + 1), await t.leggi("codifiche", k)]); return out; };
  /** Voce per voce vince la decisione più recente, nulla si toglie. */
  const fondiDecisioni = (qui, nuove) => { const a = JSON.parse(qui); for (const [k, voci] of Object.entries(JSON.parse(nuove))) if (voci && typeof voci === "object") for (const [i, v] of Object.entries(voci)) if (!a[k]?.[i] || (v.quando ?? "") > (a[k][i].quando ?? "")) (a[k] ??= {})[i] = v; return JSON.stringify(a); };
  const ID = /^[a-z0-9-]{1,79}$/i, NUOVO = "Questo progetto è stato salvato con una versione più recente di Postilla: aggiorna il programma per aprirlo.";
  async function pacchetto(path) {
    const f = progetti.get(path);
    if (!f) throw Error("Scegli di nuovo il file del progetto.");
    let voce, p;
    try { voce = apriZip(await f.arrayBuffer()); p = json(await voce("progetto.json")); } catch (e) { throw Error(`Non riesco ad aprire ${path}: ${e.message}`); }
    if ((p.formato ?? 1) > 1) throw Error(NUOVO);
    if (!ID.test(p.id ?? "") || !p.documenti || !Object.keys(p.documenti).every(k => ID.test(k))) throw Error(`Non riesco ad aprire ${path}: non è un progetto di ricerca`);
    return { voce, p };
  }
  const salvaProgetto = async (t, id, { documenti, ...campi }) => {
    const p = await t.leggi("progetti", id) ?? {};
    if (documenti) unisciVoci(p.documenti ??= {}, documenti);
    unisciCampi(p, campi); Object.assign(p, { id, formato: 1 });
    await t.scrivi("progetti", id, p);
    return p;
  };
  const ricercaComandi = {
    research_projects: () => legge(t => t.tutti("progetti")),
    save_research_project: ({ id, cambi }) => scrive(t => salvaProgetto(t, id, cambi)),
    delete_research_project: ({ id }) => scrive(t => t.togli("progetti", id)),
    read_research: ({ paths }) => legge(t => Promise.all(paths.map(async p => ({ esiste: !!(await t.leggi("doc", p)), dati: await t.leggi("ricerca", p) ?? {}, errore: null })))),
    update_research: ({ modifiche }) => scrive(async t => {
      const out = [];
      for (const [p, c] of modifiche) { if (!(await t.leggi("doc", p)) && !(await t.leggi("ricerca", p))) throw Error(`Il documento non c'è più: ${p}`); out.push(await cambiaRicerca(t, p, c)); }
      return out;
    }),
    async describe_docs({ paths }) {
      const out = [];
      for (const path of paths) { const b = await legge(async t => { const d = await t.leggi("doc", path); return d && t.leggi("byte", d.impronta); }); out.push({ path, nome: path, sha256: b ? await sha256(b) : "", peso: b?.byteLength ?? 0, errore: b ? null : "non è più su questo dispositivo" }); }
      return out;
    },
    folder_docs: () => [],
    async find_docs({ mancanti }) {
      const m = await impronte(), out = {};
      for (const d of mancanti) { const p = m.get(d.sha256); if (!p) continue; out[d.chiave] = p; if (p !== d.path) await scrive(async t => { const r = await t.leggi("ricerca", d.path); if (r) await fondi(t, p, r); }); }
      return out;
    },
    save_research_set: ({ id, nome, testo }) => scrive(async t => {
      if (!ID.test(id) || !ID.test(nome)) throw Error("Identificativo non valido");
      if (nome.startsWith("cod-") && await t.leggi("codifiche", `${id}/${nome}`) != null) throw Error("Questa codifica è già conservata: non si può cambiare.");
      await t.scrivi("codifiche", `${id}/${nome}`, testo);
    }),
    read_research_sets: ({ id, prefisso }) => legge(t => conservate(t, id, prefisso)),
    delete_research_set: ({ id, nome }) => scrive(t => t.togli("codifiche", `${id}/${nome}`)),
    pick_research_sets: () => new Promise(ok => {
      const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.hidden = true; i.id = "scegli";
      if (!tocco.matches) i.accept = ".postilla-codifica,.csv,.json,.tsv,.txt";
      i.onchange = () => { i.remove(); for (const f of i.files) daLeggere.set(f.name, f); ok([...i.files].map(f => f.name)); };
      i.oncancel = () => { i.remove(); ok([]); };
      document.getElementById("scegli")?.remove(); document.body.append(i); i.click();
    }),
    async read_doc({ path }) { const f = daLeggere.get(path); if (!f) throw Error("Scegli di nuovo il file."); daLeggere.delete(path); return f.arrayBuffer(); },
    async export_research_project({ id, out, documenti, perAltri }) {
      let senza = 0; const testo = x => new TextEncoder().encode(JSON.stringify(x, null, 2));
      const voci = await legge(async t => {
        const p = await t.leggi("progetti", id), l = [], docs = {};
        for (const [k, { path, ...d }] of Object.entries(p.documenti ?? {})) {
          docs[k] = d; if (perAltri) delete d.aperto;
          l.push([`evidenze/${k}.json`, testo(solo(await t.leggi("ricerca", path) ?? {}, perAltri ? "-" : id))]);
          if (documenti) { const x = await t.leggi("doc", path), b = x && await t.leggi("byte", x.impronta); if (b) l.push([`documenti/${k}/${path}`, new Uint8Array(b)]); else senza++; }
        }
        if (perAltri) for (const k of PERSONALI) delete p[k]; else for (const [n, x] of await conservate(t, id, "")) l.push([`codifiche/${n}.json`, new TextEncoder().encode(x)]);
        return [...l, ["progetto.json", testo({ ...p, documenti: docs })]];
      });
      pronti.clear(); pronti.set(out, new File([zip(voci)], out, { type: "application/octet-stream" }));
      return senza;
    },
    async peek_research_project({ path }) { const { p } = await pacchetto(path); return { id: p.id, nome: p.nome, esiste: !!(await legge(t => t.leggi("progetti", p.id))), documenti: Object.keys(p.documenti).length }; },
    async import_research_project({ path }) {
      const { voce, p } = await pacchetto(path), m = await impronte(), lette = [], cod = [];
      progetti.delete(path);
      for (const n of voce.nomi()) { const k = /^codifiche\/([a-z0-9-]{1,79})\.json$/i.exec(n)?.[1]; if (k) cod.push([k, new TextDecoder().decode(await voce(n))]); }
      for (const [k, d] of Object.entries(p.documenti)) {
        const dentro = voce.nomi().find(n => n.startsWith(`documenti/${k}/`)), byte = dentro && !m.has(d.sha256) && /\.pdf$/i.test(dentro) ? (await voce(dentro)).buffer : null;
        lette.push({ k, d, dati: json(await voce(`evidenze/${k}.json`)), byte, nome: (dentro?.slice(`documenti/${k}/`.length) ?? d.nome).replace(/[\\/]/g, "-") });
      }
      navigator.storage?.persist?.().catch(() => {});
      return scrive(async t => {
        const vecchio = await t.leggi("progetti", p.id), documenti = {}; let evidenze = 0, assenti = 0;
        for (const { k, d, dati, byte, nome } of lette) {
          const gia = vecchio?.documenti?.[k]?.path; let dove = gia && await t.leggi("doc", gia) ? gia : m.get(d.sha256);
          if (!dove) {
            dove = await libero(t, nome);
            if (byte) { const fp = impronta(new Uint8Array(byte)); await t.scrivi("byte", fp, byte); await t.scrivi("doc", dove, { nome: dove, impronta: fp, mtime: adesso() }); } else assenti++;
          }
          evidenze += await fondi(t, dove, dati); documenti[k] = { ...d, path: dove, nome: dove };
        }
        for (const [k, x] of cod) { const n = `${p.id}/${k}`, qui = await t.leggi("codifiche", n); if (qui == null) await t.scrivi("codifiche", n, x); else if (!k.startsWith("cod-")) await t.scrivi("codifiche", n, fondiDecisioni(qui, x)); }
        const { documenti: _, codifiche, ...campi } = p, tieni = vecchio && (vecchio.modificato ?? "") >= (p.modificato ?? "");
        if (vecchio) for (const k of ["ricercatore", "congelate", "visti", "osservatori"]) delete campi[k]; // chi codifica qui resta lo stesso
        const tutte = { ...codifiche, ...vecchio?.codifiche };
        return { progetto: await salvaProgetto(t, p.id, { ...tieni ? {} : campi, ...Object.keys(tutte).length && { codifiche: tutte }, documenti }), evidenze, assenti, cartella: null };
      });
    },
  };

  // ---------------------------------------------------------------- file da consegnare
  const pronti = new Map(); // nome -> File, in attesa di essere condiviso
  const tocco = matchMedia("(pointer: coarse)");
  /** Sul telefono apre il foglio di condivisione ("Salva su File", Mail…), sul computer scarica. */
  async function consegna(nome) {
    const f = pronti.get(nome);
    if (!f) throw Error("Prepara di nuovo il file.");
    if (tocco.matches && navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f] }); return true; }
      catch (e) { if (e.name === "AbortError") return true; if (e.name === "NotAllowedError") return false; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f); a.download = nome;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return true;
  }

  const campo = (n, k) => (n[k] ?? "").trim();
  /** Testo del commento, come export::etichetta. */
  function etichetta(n, autore) {
    if (campo(n, "autore")) {
      const mia = [campo(n, "integrazione"), campo(n, "risposta")].filter(Boolean).join("\n");
      return mia ? `${n.commento}\n↳ ${autore}: ${mia}` : n.commento;
    }
    const [correggi, dubbio, domanda, risposta] = n.voci ?? ["Correggi", "Non chiaro", "Domanda", "Risposta"], tipi = { correggi, dubbio, domanda };
    return `[${tipi[n.tipo] ?? tipi.correggi}] ${n.commento}` + (n.risposta ? `\n${risposta}: ${n.risposta}` : "");
  }
  const TINTE = { dubbio: [242, 212, 117], domanda: [173, 212, 235], correggi: [209, 143, 140] };
  /** Copia del PDF con le note come annotazioni vere; le scrive pdf.js in coda al file, senza toccare il resto. */
  async function commenta(buf, note, autore) {
    const lib = globalThis.pdfjsLib, mancano = [];
    const d = await lib.getDocument({ data: new Uint8Array(buf), enableXfa: false }).promise;
    try {
      let k = 0;
      for (const n of note) {
        let messa = false;
        for (const a of n.aree) {
          if (!a.rett.length || a.pagina < 1 || a.pagina > d.numPages) continue;
          const rect = a.rett.reduce((b, r) => [Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])], [1e9, 1e9, -1e9, -1e9]);
          const comune = { pageIndex: a.pagina - 1, color: TINTE[n.tipo] ?? TINTE.correggi, opacity: 1, rotation: 0, user: autore(n),
            popup: { contents: etichetta(n, autore({})), rect: [rect[2], rect[3] - 100, rect[2] + 180, rect[3]] } };
          const [x1, y1, x2, y2] = rect;
          d.annotationStorage.setValue(`pdfjs_internal_editor_${k++}`, n.testo
            ? { ...comune, annotationType: lib.AnnotationEditorType.HIGHLIGHT, rect,
                quadPoints: a.rett.flatMap(r => [r[0], r[3], r[2], r[3], r[0], r[1], r[2], r[1]]),
                outlines: a.rett.map(r => [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]]) }
            : { ...comune, annotationType: lib.AnnotationEditorType.INK, thickness: 2, rect: [x1 - 2, y1 - 2, x2 + 2, y2 + 2],
                paths: { points: [[x1, y1, x2, y1, x2, y2, x1, y2, x1, y1]],
                  lines: [[NaN, NaN, NaN, NaN, x1, y1, ...[[x2, y1], [x2, y2], [x1, y2], [x1, y1]].flatMap(([x, y]) => [NaN, NaN, NaN, NaN, x, y])]] } });
          messa = true;
        }
        if (!messa) mancano.push(n.id);
      }
      return { dati: k ? await d.saveDocument() : new Uint8Array(buf.slice(0)), mancano };
    } finally { d.loadingTask.destroy(); }
  }

  // ---------------------------------------------------------------- comandi
  const comandi = {
    ...ricercaComandi,
    startup_file: () => null, requests: () => [], lux: () => null, title_bar: () => null, default_folders: () => [], pick_folder: () => null,
    async load_state() { return { ...await legge(t => t.leggi("app", "stato")), cartelle: ["dispositivo"] }; },
    save_state: ({ stato }) => scrive(t => t.scrivi("app", "stato", stato)),
    /** Senza filtro sul tipo: su iPhone i file .postilla risulterebbero non selezionabili. */
    apri_pagina: ({ quale }) => { open("https://github.com/Animenio/Postilla" + { suggerisci: "/issues/new/choose", privacy: "/blob/main/PRIVACY.md", "privacy-en": "/blob/main/PRIVACY.en.md", licenza: "/blob/main/LICENZA.md", "licenza-en": "/blob/main/LICENSE.md", codice: "" }[quale], "_blank", "noopener"); },
    segnalazione: () => null, // sul web l'AI non è collegata: la sua risposta si incolla
    posta: () => "__POSTA__",
    /** Come in src/segnala.rs. */
    invia_segnalazione({ dove, titolo, testo, breve }) {
      const c = s => encodeURIComponent(s.replace(/\r?\n/g, "\r\n"));
      const fai = t => dove === "email" ? `mailto:${comandi.posta()}?subject=${c("[Postilla] " + titolo)}&body=${c(t)}`
        : `https://github.com/Animenio/Postilla/issues/new?template=problema.yml&title=${c(titolo)}&cosa=${c(t)}`;
      const intero = fai(testo).length <= 2000, u = fai(intero ? testo : breve);
      if (dove === "email") location.href = u; else open(u, "_blank", "noopener");
      return intero;
    },
    pick_files: () => new Promise((ok, ko) => {
      const i = document.createElement("input");
      i.type = "file"; i.multiple = true; i.hidden = true; i.id = "scegli";
      if (!tocco.matches) i.accept = ".pdf,.postilla,.postilla-ricerca";
      i.onchange = () => { i.remove(); importaTutti([...i.files]).then(ok, ko); };
      i.oncancel = () => { i.remove(); ok([]); };
      document.getElementById("scegli")?.remove(); document.body.append(i); i.click();
    }),
    open_project: ({ path }) => apriProgetto(path),
    /** Il documento di prova della guida: se c'è già resta com'è, con le sue note. */
    async esempio({ nome, dati }) { return await legge(t => t.leggi("doc", nome)) ? nome : importa(new File([Uint8Array.from(atob(dati), c => c.charCodeAt(0))], nome)); },
    async open_doc({ path }) {
      const { d, n } = await legge(async t => ({ d: await t.leggi("doc", path), n: await t.leggi("note", path) }));
      if (!d) throw Error(`«${path}» non è più su questo dispositivo: aprilo di nuovo.`);
      return { path, nome: d.nome, impronta: d.impronta, doc_mtime: d.mtime, note_mtime: n?.mtime ?? 0, note: n?.file.note ?? [], importati: 0, avviso: null };
    },
    async read_pdf({ impronta }) {
      const b = await legge(t => t.leggi("byte", impronta));
      if (!b) throw Error("Il documento non è più su questo dispositivo: aprilo di nuovo.");
      return b;
    },
    /** Mette al posto del PDF quello modificato, se nel frattempo non è cambiato. */
    write_doc: ({ path, impronta: vecchia, dati }) => scrive(async t => {
      const d = await t.leggi("doc", path), fp = impronta(dati);
      if (d?.impronta !== vecchia) throw Error("Il documento è cambiato nel frattempo: aprilo di nuovo e riprova.");
      await t.scrivi("byte", fp, dati.slice().buffer);
      await t.scrivi("doc", path, { ...d, impronta: fp, mtime: adesso() });
      await pulisci(t);
      return fp;
    }),
    stat: ({ path }) => legge(async t => [(await t.leggi("doc", path))?.mtime ?? 0, (await t.leggi("note", path))?.mtime ?? 0]),
    load_notes: ({ path }) => legge(async t => { const n = await t.leggi("note", path); return { note: n?.file.note ?? [], note_mtime: n?.mtime ?? 0 }; }),
    add_note: ({ path, nota }) => aggiorna(path, f => aggiungi(f, nota)),
    patch_notes: ({ path, modifiche }) => aggiorna(path, f => {
      for (const [id, m] of modifiche) {
        const n = f.note.find(n => n.id === id);
        if (!n) throw Error(`La nota ${id} non esiste più`);
        Object.assign(n, m, { id });
      }
    }),
    delete_note: ({ path, id }) => aggiorna(path, f => { f.note = f.note.filter(n => n.id !== id); }),
    save_version: ({ path, quando, posizione, motivo }) => scrive(t => salvaIn(t, path, quando, posizione, motivo ?? "")),
    versions: ({ path }) => legge(async t => (await t.leggi("versioni", path) ?? []).map(scheda)),
    restore_version: ({ path, n, quando, posizione }) => scrive(async t => {
      const v = trova(await t.leggi("versioni", path), n);
      await salvaIn(t, path, quando, posizione, `prima di tornare alla versione ${n}`);
      await usa(t, path, v);
      await salvaIn(t, path, quando, v.posizione, `ritorno alla versione ${n}`);
      return scheda(v);
    }),
    copy_version: ({ path, n }) => scrive(async t => {
      const v = trova(await t.leggi("versioni", path), n), p = await libero(t, path, i => i > 1 ? ` (versione ${n}, copia ${i})` : ` (versione ${n})`);
      await usa(t, p, v);
      return [p, scheda(v)];
    }),
    summary: ({ paths }) => legge(t => Promise.all(paths.map(async p => {
      const d = await t.leggi("doc", p), n = (await t.leggi("note", p))?.file.note ?? [];
      return [!!d, n.filter(n => n.stato !== "risolta").length, n.length];
    }))),
    scan_library: () => legge(async t => (await t.tutti("doc")).map(d => ({ path: d.nome, nome: d.nome, mtime: d.mtime })).sort((a, b) => b.mtime - a.mtime)),
    rename_doc: ({ path, nome }) => scrive(async t => {
      nome = nome.trim();
      if (!nome || nome.endsWith(".") || /[<>:"/\\|?*\p{Cc}]/u.test(nome)) throw Error('Nome non valido: non può contenere < > : " / \\ | ? * né finire con un punto.');
      const p = nome + spezza(path)[1], d = await t.leggi("doc", path), n = await t.leggi("note", path);
      if (!d) throw Error("Questo documento non è più sul dispositivo.");
      if (p !== path) {
        if ((await t.chiavi("doc")).some(k => k !== path && k.toLowerCase() === p.toLowerCase())) throw Error(`Esiste già ${p}: scegli un altro nome.`);
        const v = await t.leggi("versioni", path), r = await t.leggi("ricerca", path), q = await t.leggi("richieste", path);
        for (const s of ["doc", "note", "versioni", "ricerca", "richieste"]) await t.togli(s, path);
        if (r) await t.scrivi("ricerca", p, r);
        if (q) await t.scrivi("richieste", p, q);
        for (const x of await t.tutti("progetti")) { const l = Object.values(x.documenti ?? {}).filter(d => d.path === path); for (const d of l) d.path = d.nome = p; if (l.length) await t.scrivi("progetti", x.id, x); }
        await t.scrivi("doc", p, { ...d, nome: p });
        if (n) await t.scrivi("note", p, { ...n, file: { ...n.file, documento: p } });
        if (v) await t.scrivi("versioni", p, v);
      }
      return [p, p, n?.mtime ?? 0];
    }),
    async load_research({ path, impronta }) {
      const { d, r } = await legge(async t => ({ d: await t.leggi("doc", path), r: await t.leggi("ricerca", path) }));
      if (d?.impronta !== impronta) throw Error("Il documento è cambiato nel frattempo: aprilo di nuovo e riprova.");
      const b = await comandi.read_pdf({ impronta });
      return { dati: r ?? {}, sha256: await sha256(b), peso: b.byteLength, pagine: null };
    },
    save_research: ({ path, cambi }) => scrive(async t => {
      if (!(await t.leggi("doc", path))) throw Error("Questo documento non è più sul dispositivo.");
      return cambiaRicerca(t, path, cambi);
    }),
    /** Come in src/proposte.rs. */
    load_ai: ({ path }) => legge(async t => await t.leggi("richieste", path) ?? null),
    save_ai: ({ path, cambi: { proposte, ...altri } }) => scrive(async t => {
      const f = await t.leggi("richieste", path) ?? {};
      if (proposte) unisciVoci(f.proposte ??= {}, proposte);
      unisciCampi(f, altri);
      if (!f.richiesta && !Object.keys(f.proposte ?? {}).length) { await t.togli("richieste", path); return null; }
      await t.scrivi("richieste", path, f); return f;
    }),
    ask_save_text: ({ nome }) => nome,
    write_export: ({ out, dati }) => { pronti.clear(); pronti.set(out, new File([dati], out, { type: { csv: "text/csv", txt: "text/plain", json: "application/json", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }[spezza(out)[1].slice(1)] ?? "application/octet-stream" })); },
    ask_save: ({ path, parola }) => `${spezza(path)[0]}.${parola}.pdf`,
    async save_as({ impronta, out, note, autore }) {
      const chi = autore?.trim() || "Revisione";
      const { dati, mancano } = await commenta(await comandi.read_pdf({ impronta }), note, n => n.autore || chi);
      pronti.clear(); pronti.set(out, new File([dati], out, { type: "application/pdf" }));
      return mancano;
    },
    reveal: ({ path }) => consegna(path),

    // Solo nel browser
    elimina_doc: ({ path }) => scrive(async t => { for (const s of ["doc", "note", "versioni", "ricerca", "richieste"]) await t.togli(s, path); await pulisci(t); }),
    /** Documento, note e versioni in un file: per passare a un altro dispositivo e come copia di sicurezza. */
    async esporta_progetto({ path, quando, posizione }) {
      await scrive(t => salvaIn(t, path, quando, posizione, ""));
      const voci = await legge(async t => {
        const v = await t.leggi("versioni", path), testo = x => new TextEncoder().encode(JSON.stringify(x, null, 2)), out = [];
        for (const k of new Set(v.map(v => v.impronta))) out.push([`documenti/${k}`, new Uint8Array(await t.leggi("byte", k))]);
        for (const x of v) { out.push([`note/${x.n}.json`, testo({ ...x.file, istruzioni: "" })]); if (x.ricerca) out.push([`ricerca/${x.n}.json`, testo(x.ricerca)]); }
        return [...out, ["indice.json", testo({ formato: FORMATO, documento: path, versioni: v.map(scheda) })]];
      });
      const nome = path + ".postilla";
      pronti.clear(); pronti.set(nome, new File([zip(voci)], nome, { type: "application/octet-stream" }));
      return nome;
    },
  };

  window.__TAURI__ = {
    web: true,
    app: { getVersion: async () => "__VERSIONE__" },
    chiedi,
    core: { invoke: (cmd, args = {}) => { try { return Promise.resolve(comandi[cmd](args)); } catch (e) { return Promise.reject(e); } } },
    window: { getCurrentWindow: () => ({ setTitle: t => { document.title = t; }, onCloseRequested() {}, destroy() {} }) },
    webview: { getCurrentWebview: () => ({
      /** Trascinare un file nella finestra, sui computer. */
      onDragDropEvent(f) {
        const file = e => [...e.dataTransfer?.types ?? []].includes("Files");
        addEventListener("dragover", e => { if (file(e)) { e.preventDefault(); f({ payload: { type: "over" } }); } });
        addEventListener("dragleave", e => { if (!e.relatedTarget) f({ payload: { type: "leave" } }); });
        addEventListener("drop", async e => { if (!file(e)) return; e.preventDefault(); const l = [...e.dataTransfer.files]; f({ payload: { type: "leave" } }); f({ payload: { type: "drop", paths: await importaTutti(l) } }); });
      },
    }) },
  };

  // ---------------------------------------------------------------- pagina
  document.documentElement.dataset.web = "";
  const colore = () => { document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.documentElement).getPropertyValue("--panel").trim() || "#ffffff"; };
  new MutationObserver(colore).observe(document.documentElement, { attributeFilter: ["data-stile"] });
  if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
})();
