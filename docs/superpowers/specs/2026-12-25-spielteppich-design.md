# Eigener Look: Spielteppich

Freigegeben am 25.12.2026 anhand von drei Bildentwürfen (Nachtstadt, Stadtplan, Spielteppich).

## Ziel

City Trafix soll einen eigenen Look haben, auf den ersten Blick verständlich sein und auf dem Handy lesbar bleiben. Am Spielablauf ändert sich nichts.

## Entscheide

- **Spielteppich:** grüne Wiese mit Bäumen, Blumen und Teichen, graue Strassen mit weissen Linien, Häuser mit farbigen Dächern.
- **Farben haben eine Bedeutung:** rot Café, blau Bad, gelb Schule, grün Park, violett Kino. Jede Farbe hat ihr Bildzeichen auf Dach und Ladenschild, damit sie auch ohne Farbsehen erkennbar ist.
- **Warteleiste aus dem Stadtplan-Entwurf:** Unter jedem Ziel zeigt eine Leiste mit zehn Feldern, wie viele Fahrten warten. Ist sie überfüllt, wird sie rot, und am Gebäude stehen die Sekunden bis zum Spielende. Danach erholt sich diese Zeit langsam und bleibt so lange gelb sichtbar. Sie ersetzt die Punkte und den Ring.
- **Bedienung:** Schilder wie an der Strasse oben, ein Holzregal unten, Dialoge auf Papier.
- **Nichts verdeckt Autos:** Gebäude, Schilder und Bäume bleiben in ihrem Feld.
- **Handy:** Herausgezoomt zeigen Ampeln nur noch ein grosses Licht, Schilder werden grösser gezeichnet.

## Aufbau

- `render/pen.ts`: einfache Formen auf dem Canvas.
- `render/scenery.ts`: was auf freien Feldern wächst, fest pro Feld.
- `render/buildings.ts`: Häuser, Ziele und Bildzeichen.
- `render/waiting.ts`: was die Warteleiste zeigt.
- `render/renderer.ts`: Reihenfolge und Kamera. Der unbewegte Teil wird nur neu gezeichnet, wenn sich Kamera oder Stadt ändern.
