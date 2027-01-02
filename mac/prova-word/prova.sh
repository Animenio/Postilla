#!/bin/bash
# Una parte alla volta della prova: info | aperto | converti N tmp|word | apri | chiudi | nota TESTO | fine
# Lavora solo su copie del documento di prova. Non legge documenti e non invia nulla.
set -u
CARTELLA="$(cd "$(dirname "$0")" && pwd)"; R="$CARTELLA/risultato.txt"; JS="$CARTELLA/prova.js"
# Nel risultato non restano il nome utente e la cartella personale.
scrivi() { sed -e "s|$HOME|~|g" -e "s|$(id -un)|utente|g" >> "$R"; }
aperto() { pgrep -x "Microsoft Word" > /dev/null; }
davanti() { lsappinfo info -only name "$(lsappinfo front)" | cut -d= -f2 | tr -d '"'; }
case "$1" in
  info)
    APP=""
    for A in "/Applications/Microsoft Word.app" "$HOME/Applications/Microsoft Word.app"; do if [ -d "$A" ]; then APP="$A"; break; fi; done
    if [ -z "$APP" ]; then APP="$(mdfind "kMDItemCFBundleIdentifier == 'com.microsoft.Word'" | head -1)"; fi
    { echo "Prova di Word per Postilla, versione 1"; echo "macOS $(sw_vers -productVersion), $(uname -m), lingua $(defaults read -g AppleLocale 2>/dev/null)"
      if [ -n "$APP" ]; then echo "Word $(defaults read "$APP/Contents/Info" CFBundleShortVersionString)"; else echo "Word non trovato"; fi; } | scrivi
    if [ -n "$APP" ]; then echo ok; else echo manca; fi ;;
  aperto) if aperto; then echo si; else echo no; fi ;;
  converti)
    N="$2"
    if [ "$3" = tmp ]; then D="${TMPDIR:-/tmp}"; else D="$HOME/Library/Containers/com.microsoft.Word/Data/tmp"; fi
    D="${D%/}/postilla-prova-$N"; DOC="$D/prova-$N.docx"; PDF="$D/prova-$N.pdf"
    if aperto; then STATO="aperto"; else STATO="chiuso"; fi
    { echo; echo "== Prova $N: cartella $3, Word $STATO"; } | scrivi
    INIZIO=$(date +%s); PRIMA="$(davanti)"
    if ! { mkdir -p "$D" && cp "$CARTELLA/prova.docx" "$DOC"; } 2>> "$R.errori"; then
      echo "cartella non accessibile: $(tail -1 "$R.errori")" | scrivi; echo errore; exit 0
    fi
    ( while :; do davanti; sleep 0.3; done ) > "$CARTELLA/davanti.txt" 2>/dev/null & SPIA=$!
    if ! aperto; then open -g -j -b com.microsoft.Word; for _ in $(seq 60); do if aperto; then break; fi; sleep 0.5; done; sleep 3; fi
    ESITO="$(osascript -l JavaScript "$JS" converti "$DOC" "$PDF" 2>&1)"
    kill "$SPIA" 2>/dev/null; wait "$SPIA" 2>/dev/null
    { echo "$ESITO"; echo "secondi: $(( $(date +%s) - INIZIO ))"
      echo "davanti: prima $PRIMA; durante $(sort -u "$CARTELLA/davanti.txt" | paste -sd, -)"
      if aperto; then echo "Word dopo la prova: aperto"; else echo "Word dopo la prova: chiuso"; fi
      if [ -s "$PDF" ]; then echo "PDF: $(stat -f %z "$PDF") byte"; else echo "PDF: non creato"; fi; } | scrivi
    if [ -s "$PDF" ]; then cp "$PDF" "$CARTELLA/prova-$N.pdf"; echo ok; else echo errore; fi
    rm -f "$DOC" "$PDF" "$CARTELLA/davanti.txt"; rmdir "$D" 2>/dev/null || true ;;
  apri) cp "$CARTELLA/prova.docx" "$CARTELLA/altro-documento.docx"; osascript -l JavaScript "$JS" apri "$CARTELLA/altro-documento.docx" 2>&1 | scrivi ;;
  chiudi) if aperto; then osascript -l JavaScript "$JS" chiudi "$CARTELLA/altro-documento.docx" 2>&1 | scrivi; fi ;;
  nota) printf '%s\n' "$2" | scrivi ;;
  fine)
    rm -f "$CARTELLA/altro-documento.docx" "$R.errori"
    ditto -c -k --keepParent "$CARTELLA" "$CARTELLA.zip" && open -R "$CARTELLA.zip" ;;
esac
