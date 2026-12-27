# Sperduti a Pisa

Gioco multiplayer: ti ritrovi in una strada di Pisa o dintorni, ti guardi intorno e segni sulla mappa dove pensi di essere. Fino a 10 giocatori per stanza, da computer, tablet e telefono.

## Giocare online

https://sperduti-a-pisa.onrender.com da qualsiasi dispositivo. Dopo una pausa la prima apertura può richiedere circa un minuto.

- **Gioca da solo, subito**: gioca uno solo. Il pulsante giallo in alto condivide il link per chi vuole guardare in diretta.
- **Crea una stanza per tutti**: tutti contro tutti, con QR e codice.

## Giocare in casa, con questo PC

1. Solo la prima volta: doppio clic su `Abilita-telefoni.cmd` e conferma. Permette agli altri dispositivi della rete locale di collegarsi alla porta 4321. Per annullare: `Abilita-telefoni.cmd togli`.
2. Doppio clic su `Avvia.cmd`. Il gioco si apre nel browser; la finestra nera deve restare aperta.
3. Crea una stanza. Gli altri, sullo stesso Wi-Fi, inquadrano il QR e scrivono il loro nome.

## Punti

Massimo 5.000 per round, entro 25 metri. Poi si scende con la distanza: a 1 km circa 3.060 con "Tutto il comune di Pisa" e 3.920 con "Pisa e dintorni". Se scade il tempo vale l'ultimo punto segnato, anche se non confermato.

## Comandi

Trascina per girarti, clicca sulla strada o su una freccia per camminare, rotella o due dita per lo zoom. Da tastiera: W A S D o frecce, spazio per confermare la risposta. La bandierina riporta al punto di partenza.

## Immagini

- **Panorami liberi** (già attivi): circa 20.000 panorami a 360° di Panoramax, tutti percorribili. Coprono parte del comune di Pisa (periferia, San Piero a Grado, litorale), Cascina, Crespina Lorenzana e Fauglia. Il centro storico di Pisa non è coperto.
- **Street View**: copre anche il centro. Con la chiave attiva il gioco parte su "Pisa centro", dentro le mura e fino alla stazione, con punteggi più severi (a 400 m circa 1.960 punti). Serve una chiave di Google Maps Platform con "Maps JavaScript API" attiva e un account di fatturazione. Oltre la soglia gratuita mensile Google addebita l'uso: controlla i prezzi attuali, imposta un limite di quota e limita la chiave alla sola Maps JavaScript API e all'indirizzo del gioco. In casa: incollala in `chiave-google.txt` e riavvia. Online: su Render, variabile d'ambiente `GOOGLE_MAPS_KEY`.

## Per chi ci mette mano

`server.mjs` è il server (Node 20+, senza dipendenze), `public/` l'interfaccia, `dati/` i luoghi, `strumenti/` gli script che li hanno raccolti. Prove: `node --test`.

Crediti: foto dei rispettivi autori (indicati nel gioco) con licenze Creative Commons; mappa e confini © OpenStreetMap, ODbL; Leaflet, BSD-2.
