# Postilla sul Mac App Store

Dove siamo: l'app è adattata all'area protetta di Apple (sandbox). Sul Mac di GitHub, il 2027-01-01, con quei permessi si apre, chiede la cartella, la ricorda dopo la chiusura e risponde all'AI. Non è firmata per Apple e non è stata inviata.

| Che cosa | Dove |
|---|---|
| Permessi che l'app dichiara | `mac/AppStore.entitlements` |
| Permesso alle cartelle, conservato fra un avvio e l'altro | `src/accesso.rs`, `ui/accesso.js` |
| Prepara l'app, la firma e crea il pacchetto, senza inviarlo | `mac/appstore.sh` |
| Prova su un Mac, con foto | `.github/workflows/apple.yml`, «Nell'area protetta del Mac App Store» |

La stessa app funziona anche fuori dallo Store: riconosce da sola l'area protetta, e solo lì chiede le cartelle e nasconde il controllo delle versioni nuove, perché agli aggiornamenti pensa l'App Store.

## Che cosa manca

1. **Iscrizione ad Apple Developer**: solo l'utente. Poi identificativo `it.postilla`, certificati e profilo.
2. **Altre prove su un Mac** con quei permessi: note e versioni salvate accanto al documento, «Salva con nome», stampa, lingue da scaricare.
3. **Compilazione per i due processori** (`--target universal-apple-darwin`) in versione finale, poi `mac/appstore.sh` con la firma.
4. **Crittografia**: App Store Connect chiede quale usa l'app. Postilla scarica le lingue con HTTPS usando una libreria sua (rustls), non quella di Apple: è una dichiarazione dell'utente, da verificare prima di rispondere.
5. **Scheda**: testi da `schede/`, tolti Word e tutto ciò che sul Mac non c'è; schermate nuove, riprese su un Mac.
6. **Trader per l'Unione Europea**: lo dichiara l'utente, sentito il commercialista.
