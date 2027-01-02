// Che cosa fa «Copia per l'AI», cioè il pulsante in alto quando non ci sono correzioni pronte, senza interfaccia: si prova da solo in test/consiglio.test.mjs.

/**
 * @param aperte le note non risolte
 * @param collegata un'AI si è già collegata a Postilla, anche una volta sola
 * @param copia l'utente ha già scelto di copiare le note invece di collegarla
 * @returns "consiglio" propone di collegare l'AI; "scrivi" e "leggi" dicono che prima serve una nota, o che le risposte ci sono già;
 *   "chiedi" dice di rivolgersi all'AI collegata; "copia" copia e basta. "leggi" e "chiedi" copiano anche le note.
 */
export function cheFare({ web = false, collegata = false, copia = false, aperte }) {
  if (web) return "copia";
  if (!collegata && !copia) return "consiglio";
  if (!aperte.length) return "scrivi";
  if (!collegata) return "copia";
  return aperte.every(n => n.risposta?.trim()) ? "leggi" : "chiedi";
}
