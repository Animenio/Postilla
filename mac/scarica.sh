#!/bin/bash
# Da un'app per Mac già compilata prepara Postilla.dmg, da scaricare fuori dall'App Store. Non pubblica nulla.
#   mac/scarica.sh <Postilla.app> <cartella di uscita> <postilla per l'altro processore>
# Le due metà si uniscono qui: «--target universal-apple-darwin» di Tauri unisce solo il primo programma e poi non trova postilla-ai.
# La firma è «ad hoc»: senza, un'app scaricata risulta «danneggiata» e non si apre affatto. Non è però quella di uno sviluppatore
# iscritto ad Apple: al primo avvio l'utente passa da Impostazioni di Sistema. Le istruzioni sono in negozio/sito-mac.md.
set -euo pipefail
ORIGINE="$1"; USCITA="$2"; ALTRA="$3"; DENTRO="$USCITA/dmg"; APP="$DENTRO/Postilla.app"; DMG="$USCITA/Postilla.dmg"
mkdir -p "$DENTRO"
if [ -e "$APP" ] || [ -e "$DMG" ]; then echo "In $USCITA c'è già una copia: spostala o eliminala." >&2; exit 1; fi
ditto "$ORIGINE" "$APP"
# È il programma dell'estensione per Claude Desktop: qui l'AI usa «postilla ai».
rm -f "$APP/Contents/MacOS/postilla-ai"
lipo -create "$ORIGINE/Contents/MacOS/postilla" "$ALTRA" -output "$APP/Contents/MacOS/postilla"
xattr -cr "$APP"
codesign --force --sign - "$APP"
codesign --verify --strict --verbose=2 "$APP"
ln -s /Applications "$DENTRO/Applications"
# hdiutil a volte trova il disco occupato: si riprova, e dopo tre volte è un errore vero.
for n in 1 2 3; do
  if hdiutil create -volname Postilla -srcfolder "$DENTRO" -fs HFS+ -format UDZO -ov "$DMG"; then break; fi
  if [ "$n" = 3 ]; then exit 1; fi
  sleep 5
done
hdiutil verify "$DMG"
shasum -a 256 "$DMG"
