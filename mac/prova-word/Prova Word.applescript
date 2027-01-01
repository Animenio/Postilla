-- PROVA DI WORD PER POSTILLA
-- Premi il pulsante con il triangolo, in alto, e segui le finestre. Dura circa tre minuti.
-- Chiede a Word di aprire un documento di prova e di salvarlo come PDF, cinque volte.
-- Non legge i tuoi documenti e non invia nulla: alla fine trovi un file .zip da rimandare a chi ti ha chiesto la prova.

property titolo : "Prova di Word per Postilla"
property cartella : ""

-- I comandi della prova
property testoShell : "#!/bin/bash
# Una parte alla volta della prova: info | aperto | converti N tmp|word | apri | chiudi | nota TESTO | fine
# Lavora solo su copie del documento di prova. Non legge documenti e non invia nulla.
set -u
CARTELLA=\"$(cd \"$(dirname \"$0\")\" && pwd)\"; R=\"$CARTELLA/risultato.txt\"; JS=\"$CARTELLA/prova.js\"
# Nel risultato non restano il nome utente e la cartella personale.
scrivi() { sed -e \"s|$HOME|~|g\" -e \"s|$(id -un)|utente|g\" >> \"$R\"; }
aperto() { pgrep -x \"Microsoft Word\" > /dev/null; }
davanti() { lsappinfo info -only name \"$(lsappinfo front)\" | cut -d= -f2 | tr -d '\"'; }
case \"$1\" in
  info)
    APP=\"\"
    for A in \"/Applications/Microsoft Word.app\" \"$HOME/Applications/Microsoft Word.app\"; do if [ -d \"$A\" ]; then APP=\"$A\"; break; fi; done
    if [ -z \"$APP\" ]; then APP=\"$(mdfind \"kMDItemCFBundleIdentifier == 'com.microsoft.Word'\" | head -1)\"; fi
    { echo \"Prova di Word per Postilla, versione 1\"; echo \"macOS $(sw_vers -productVersion), $(uname -m), lingua $(defaults read -g AppleLocale 2>/dev/null)\"
      if [ -n \"$APP\" ]; then echo \"Word $(defaults read \"$APP/Contents/Info\" CFBundleShortVersionString)\"; else echo \"Word non trovato\"; fi; } | scrivi
    if [ -n \"$APP\" ]; then echo ok; else echo manca; fi ;;
  aperto) if aperto; then echo si; else echo no; fi ;;
  converti)
    N=\"$2\"
    if [ \"$3\" = tmp ]; then D=\"${TMPDIR:-/tmp}\"; else D=\"$HOME/Library/Containers/com.microsoft.Word/Data/tmp\"; fi
    D=\"${D%/}/postilla-prova-$N\"; DOC=\"$D/prova-$N.docx\"; PDF=\"$D/prova-$N.pdf\"
    if aperto; then STATO=\"aperto\"; else STATO=\"chiuso\"; fi
    { echo; echo \"== Prova $N: cartella $3, Word $STATO\"; } | scrivi
    INIZIO=$(date +%s); PRIMA=\"$(davanti)\"
    if ! { mkdir -p \"$D\" && cp \"$CARTELLA/prova.docx\" \"$DOC\"; } 2>> \"$R.errori\"; then
      echo \"cartella non accessibile: $(tail -1 \"$R.errori\")\" | scrivi; echo errore; exit 0
    fi
    ( while :; do davanti; sleep 0.3; done ) > \"$CARTELLA/davanti.txt\" 2>/dev/null & SPIA=$!
    if ! aperto; then open -g -j -b com.microsoft.Word; for _ in $(seq 60); do if aperto; then break; fi; sleep 0.5; done; sleep 3; fi
    ESITO=\"$(osascript -l JavaScript \"$JS\" converti \"$DOC\" \"$PDF\" 2>&1)\"
    kill \"$SPIA\" 2>/dev/null; wait \"$SPIA\" 2>/dev/null
    { echo \"$ESITO\"; echo \"secondi: $(( $(date +%s) - INIZIO ))\"
      echo \"davanti: prima $PRIMA; durante $(sort -u \"$CARTELLA/davanti.txt\" | paste -sd, -)\"
      if aperto; then echo \"Word dopo la prova: aperto\"; else echo \"Word dopo la prova: chiuso\"; fi
      if [ -s \"$PDF\" ]; then echo \"PDF: $(stat -f %z \"$PDF\") byte\"; else echo \"PDF: non creato\"; fi; } | scrivi
    if [ -s \"$PDF\" ]; then cp \"$PDF\" \"$CARTELLA/prova-$N.pdf\"; echo ok; else echo errore; fi
    rm -f \"$DOC\" \"$PDF\" \"$CARTELLA/davanti.txt\"; rmdir \"$D\" 2>/dev/null || true ;;
  apri) cp \"$CARTELLA/prova.docx\" \"$CARTELLA/altro-documento.docx\"; osascript -l JavaScript \"$JS\" apri \"$CARTELLA/altro-documento.docx\" 2>&1 | scrivi ;;
  chiudi) if aperto; then osascript -l JavaScript \"$JS\" chiudi \"$CARTELLA/altro-documento.docx\" 2>&1 | scrivi; fi ;;
  nota) printf '%s\\n' \"$2\" | scrivi ;;
  fine)
    rm -f \"$CARTELLA/altro-documento.docx\" \"$R.errori\"
    ditto -c -k --keepParent \"$CARTELLA\" \"$CARTELLA.zip\" && open -R \"$CARTELLA.zip\" ;;
esac
"

-- Che cosa si chiede a Word
property testoWord : "// Chiede a Word di aprire il documento di prova e salvarlo come PDF. Tocca solo il documento che ha aperto lui.
function run(argv) {
  const [cosa, da, a] = argv, nome = da.split(\"/\").pop(), word = Application(\"com.microsoft.Word\");
  let passo = \"collegamento\";
  const nostro = () => { try { const d = word.activeDocument; return d.name() === nome ? d : null; } catch (e) { return null; } };
  const aspetta = () => { for (let i = 0; i < 60; i++) { const d = nostro(); if (d) return d; delay(0.5); } throw Error(\"il documento di prova non si apre\"); };
  const quanti = () => word.documents.length;
  try {
    if (cosa === \"apri\") { passo = \"apertura\"; word.open(Path(da)); aspetta(); return \"altro documento aperto\"; }
    if (cosa === \"chiudi\") {
      passo = \"chiusura\";
      const d = nostro(), cera = d ? \"ancora aperto\" : \"non trovato\";
      if (d) d.close({ saving: \"no\" });
      // Se nel frattempo e' stato aperto un altro documento, Word resta aperto.
      if (quanti() === 0) word.quit();
      return \"altro documento alla fine: \" + cera;
    }
    const prima = quanti();
    passo = \"apertura\"; word.open(Path(da));
    const d = aspetta();
    passo = \"salvataggio\"; d.saveAs({ fileName: a, fileFormat: \"format PDF\" });
    passo = \"chiusura\"; const n = nostro(); if (n) n.close({ saving: \"no\" });
    return \"riuscita; documenti aperti: prima \" + prima + \", dopo \" + quanti() + (n ? \"\" : \"; documento di prova non richiuso\");
  } catch (e) {
    const n = cosa === \"converti\" ? nostro() : null;
    try { if (n) n.close({ saving: \"no\" }); } catch (_) { /* si segnala il primo errore */ }
    return \"ERRORE in \" + passo + \": \" + (e.errorNumber || \"\") + \" \" + e.message;
  }
}
"

-- Il documento Word di prova
property documento : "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"

on esegui(argomenti)
	return do shell script "/bin/bash " & quoted form of (cartella & "/prova.sh") & " " & argomenti
end esegui

on scriviFile(nome, testo)
	do shell script "printf '%s' " & quoted form of testo & " | tr '\\r' '\\n' > " & quoted form of (cartella & "/" & nome)
end scriviFile

on chiedi(frase)
	activate
	set risposta to button returned of (display dialog frase & return & return & "Quante richieste di permesso sono comparse adesso?" buttons {"Nessuna", "Una", "Diverse"} default button 1 with title titolo)
	esegui("nota " & quoted form of ("richieste viste: " & risposta))
end chiedi

on prova(numero, luogo)
	set esito to esegui("converti " & numero & " " & luogo)
	if esito is "ok" then
		set frase to "Prova " & numero & " di 5: riuscita."
	else
		set frase to "Prova " & numero & " di 5: non riuscita. Va bene lo stesso, serve saperlo."
	end if
	chiedi(frase)
end prova

on run
	display dialog "Questa prova controlla se Word sul Mac sa trasformare un documento in PDF quando glielo chiede un altro programma." & return & return & "Usa solo un documento di prova. Non legge i tuoi documenti e non invia nulla." & return & return & "Se compare una richiesta di permesso, accettala e tieni il conto: dopo ogni prova ti chiedo quante ne hai viste." & return & return & "Se per un minuto non succede nulla, fai clic sull'icona di Word nel Dock: la richiesta potrebbe essere nascosta." buttons {"Annulla", "Comincia"} default button 2 cancel button 1 with title titolo
	set cartella to do shell script "d=\"$HOME/Prova Postilla $(date +%H%M%S)\"; mkdir \"$d\" && printf '%s' \"$d\""
	scriviFile("prova.sh", testoShell)
	scriviFile("prova.js", testoWord)
	do shell script "printf '%s' " & quoted form of documento & " | /usr/bin/base64 -D > " & quoted form of (cartella & "/prova.docx")
	if esegui("info") is "manca" then
		display dialog "Su questo Mac non trovo Microsoft Word, quindi la prova non si fa." buttons {"OK"} default button 1 with title titolo
		return
	end if
	repeat while esegui("aperto") is "si"
		display dialog "Word deve essere chiuso. Salva i tuoi documenti, esci da Word e poi premi Continua." buttons {"Annulla", "Continua"} default button 2 cancel button 1 with title titolo
	end repeat
	try
		prova(1, "tmp")
		prova(2, "tmp")
		prova(3, "word")
		prova(4, "word")
		esegui("apri")
		chiedi("Ho aperto in Word un secondo documento di prova.")
		prova(5, "word")
	on error messaggio number codice
		esegui("nota " & quoted form of ("prova interrotta: " & codice & " " & messaggio))
	end try
	esegui("chiudi")
	activate
	set commento to text returned of (display dialog "Ultima domanda: che cosa chiedevano le finestre? Scrivi anche se Word si mette davanti o si blocca. Puoi lasciare vuoto." default answer "" buttons {"Fine"} default button 1 with title titolo)
	esegui("nota " & quoted form of ("commento: " & commento))
	esegui("fine")
	display dialog "Grazie, hai finito. Nella finestra appena aperta trovi selezionato un file .zip: rimandalo a chi ti ha chiesto la prova." & return & return & "Poi puoi eliminare il file .zip e la cartella con lo stesso nome." buttons {"OK"} default button 1 with title titolo
end run
