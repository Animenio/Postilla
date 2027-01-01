// Chiede a Word di aprire il documento di prova e salvarlo come PDF. Tocca solo il documento che ha aperto lui.
function run(argv) {
  const [cosa, da, a] = argv, nome = da.split("/").pop(), word = Application("com.microsoft.Word");
  let passo = "collegamento";
  const nostro = () => { try { const d = word.activeDocument; return d.name() === nome ? d : null; } catch (e) { return null; } };
  const aspetta = () => { for (let i = 0; i < 60; i++) { const d = nostro(); if (d) return d; delay(0.5); } throw Error("il documento di prova non si apre"); };
  const quanti = () => word.documents.length;
  try {
    if (cosa === "apri") { passo = "apertura"; word.open(Path(da)); aspetta(); return "altro documento aperto"; }
    if (cosa === "chiudi") {
      passo = "chiusura";
      const d = nostro(), cera = d ? "ancora aperto" : "non trovato";
      if (d) d.close({ saving: "no" });
      // Se nel frattempo e' stato aperto un altro documento, Word resta aperto.
      if (quanti() === 0) word.quit();
      return "altro documento alla fine: " + cera;
    }
    const prima = quanti();
    passo = "apertura"; word.open(Path(da));
    const d = aspetta();
    passo = "salvataggio"; d.saveAs({ fileName: a, fileFormat: "format PDF" });
    passo = "chiusura"; const n = nostro(); if (n) n.close({ saving: "no" });
    return "riuscita; documenti aperti: prima " + prima + ", dopo " + quanti() + (n ? "" : "; documento di prova non richiuso");
  } catch (e) {
    const n = cosa === "converti" ? nostro() : null;
    try { if (n) n.close({ saving: "no" }); } catch (_) { /* si segnala il primo errore */ }
    return "ERRORE in " + passo + ": " + (e.errorNumber || "") + " " + e.message;
  }
}
