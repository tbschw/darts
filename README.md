# Darts

Zähl-App für Steeldarts als Web-App (PWA) für iPhone und iPad, mit deutscher Spracheingabe.

- Öffnen in Safari, dann Teilen > „Zum Home-Bildschirm“.
- Daten bleiben lokal im Browser (IndexedDB) auf dem jeweiligen Gerät.
- Keine Build-Schritte: reines HTML/CSS/JavaScript (ES-Module).

## Struktur
- `js/x01.js` Spiellogik X01 (Double/Single/Master-In/Out, Legs/Sets, Checkout-Vorschläge)
- `js/stats.js` Statistiken
- `js/speech.js` deutsche Ansagen → Darts („Triple 20, Doppel 16, daneben, zurück“)
- `js/voice.js` Spracherkennung (Web Speech API)
- `js/db.js` Speicher

## Tests
`node --test tests/engine.test.mjs`
