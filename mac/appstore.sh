#!/bin/bash
# Da un'app per Mac già compilata prepara quella per il Mac App Store, nell'area protetta. Non invia nulla.
#   mac/appstore.sh <Postilla.app> <cartella di uscita>
# Senza altro firma «ad hoc»: basta per provarla su questo Mac. Per Apple servono, dall'ambiente:
#   FIRMA      «Apple Distribution: …»            SQUADRA    il Team ID
#   PROFILO    file .provisionprofile             FIRMA_PKG  «3rd Party Mac Developer Installer: …»
set -euo pipefail
ORIGINE="$1"; USCITA="$2"; QUI="$(cd "$(dirname "$0")" && pwd)"
APP="$USCITA/Postilla.app"; DIRITTI="$USCITA/diritti.plist"; FIRMA="${FIRMA:--}"
mkdir -p "$USCITA"
if [ -e "$APP" ]; then echo "C'è già $APP: spostala o eliminala." >&2; exit 1; fi
ditto "$ORIGINE" "$APP"
# È il programma dell'estensione per Claude Desktop: qui l'AI usa «postilla ai», che vede gli stessi dati dell'app.
rm -f "$APP/Contents/MacOS/postilla-ai"
cp "$QUI/AppStore.entitlements" "$DIRITTI"
if [ "$FIRMA" != "-" ]; then
  ID="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Contents/Info.plist")"
  /usr/libexec/PlistBuddy -c "Add :com.apple.application-identifier string ${SQUADRA:?}.$ID" -c "Add :com.apple.developer.team-identifier string $SQUADRA" "$DIRITTI"
  cp "${PROFILO:?}" "$APP/Contents/embedded.provisionprofile"
  xattr -cr "$APP"
fi
codesign --force --options runtime --entitlements "$DIRITTI" --sign "$FIRMA" "$APP"
codesign --verify --strict --verbose=2 "$APP"
if [ -n "${FIRMA_PKG:-}" ]; then
  productbuild --component "$APP" /Applications --sign "$FIRMA_PKG" "$USCITA/Postilla.pkg"
fi
