<img src="assets/icon.svg" width="64" height="64" alt="">

# City Trafix

Ein Verkehrsspiel für den Browser im Stil von Mini Motorways. Die Stadt wächst von selbst, du regelst den Verkehr. Das Spiel endet, wenn an einem Ziel zu viele Fahrten zu lange warten.

## Bedienung

| Aktion | Wirkung |
|---|---|
| Auf eine Kreuzung tippen | Rechts vor links, Stopp, Vorfahrt, Ampel oder Kreisel wählen |
| Auf eine Strasse tippen | Einbahn setzen, nochmals tippen dreht sie um, ein drittes Mal entfernt sie |
| Strassenmodus, dann ziehen | Eigene Strassenstücke bauen, Antippen entfernt sie |
| Strasse verbreitern, dann tippen | Macht einen Abschnitt zur Hauptstrasse mit zwei Spuren pro Richtung, nochmals tippen nimmt den Ausbau zurück |
| Pokal oben rechts | Bestenliste mit den zehn besten Partien in diesem Browser |
| Leertaste, `1`, `2` | Pause, normales Tempo, schnelles Tempo |
| Mausrad oder zwei Finger, `+`, `-` | Zoomen, Ziehen verschiebt dann die Karte |
| `0` oder «Ganze Stadt» | Wieder ganz herauszoomen |
| `Esc` | Panel schliessen oder Strassenmodus verlassen |

Umbauen geht auch in der Pause. Nach jeder Woche wählst du eine von zwei Belohnungen. Der Bestwert bleibt in deinem Browser gespeichert.

## Entwicklung

```bash
npm install
npm run dev      # Entwicklungsserver
npm test         # alle Tests, rund 2 Minuten (viele simulierte Partien)
npm run build    # statische Website in dist/
npm run preview  # dist/ lokal ansehen
```

- `src/sim`: Spiellogik ohne Browserzugriff. Alle Balancewerte stehen in `src/sim/config.ts`.
- `src/render`: Darstellung auf dem Canvas.
- `src/ui`: Bedienung und Texte.
- Mit `?stress=200` spult der Entwicklungsserver vor, bis 200 Autos fahren.

Entwurf und Umsetzungsplan liegen in `docs/superpowers`.
