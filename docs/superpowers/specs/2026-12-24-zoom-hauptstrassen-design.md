# Zoom und Hauptstrassen: Design

Freigegeben am 24.12.2026. Ergänzt `2026-12-24-city-trafix-design.md`.

## Absicht

Auf kleinen Schirmen sind die Felder zu klein, und in grossen Städten fehlt der Blick aufs Detail. Verschieden grosse Strassen sollen der Stadt Achsen geben und beim Regeln eine neue Entscheidung bringen.

## Zoom

- Mausrad oder zwei Finger zoomen, Ziehen verschiebt die Karte. Tasten: `+`, `-`, `0`.
- Ganz herausgezoomt folgt die Ansicht der wachsenden Stadt. Näher dran bleibt sie stehen, ein Knopf führt zur ganzen Stadt zurück.
- Droht ausserhalb des Bildes ein Kollaps, zeigt am Rand ein Pfeil in der Farbe des Ziels dorthin.
- Im Strassenmodus baut ein Finger, zwei Finger verschieben und zoomen.

## Strassengrössen

- Quartierstrasse: eine Spur pro Richtung, wie bisher. Hauptstrasse: breit, zwei Spuren pro Richtung, Mittellinie.
- Die Stadt baut selbst einzelne Hauptachsen. Seltene Wochenbelohnung «Ausbau»: verbreitert einen Abschnitt zwischen zwei Kreuzungen.
- Linksabbieger nehmen die linke Spur, Rechtsabbieger die rechte, geradeaus gehen beide.
- Eine Hauptstrasse hat nicht automatisch Vorfahrt. Der Vorschlag im Kreuzungspanel bevorzugt sie.
- Auf Hauptstrassen fährt man etwas schneller. An Kreuzungen ohne Regel dürfen dort Fahrten gleichzeitig los, die sich nicht kreuzen.
- Danach wird die Balance neu abgestimmt. Ergebnis über 64 simulierte Städte mit einem Ausbau alle 30 s: ohne Regeln 96 ± 15 s längere Partien, bei durchgehend geregelten Kreuzungen 10 ± 19 s, also kaum ein Unterschied. Regeln bleiben das wichtigste Werkzeug.

## Was es nicht werden darf

Ausbauen darf nicht jedes Problem lösen, Regeln bleiben das wichtigste Werkzeug.

## Ansätze

| Ansatz | Vorteil | Nachteil |
|---|---|---|
| A) Hauptstrassen nur breiter und schneller | Kleiner Umbau | Löst kaum Staus, weil es an Kreuzungen klemmt |
| **B) Zwei Spuren pro Richtung** | Sichtbarer Unterschied mit echter Wirkung | Grösserer Umbau der Verkehrslogik |

Gewählt: **B**. Zoom und Hauptstrassen kommen als zwei getrennte Schritte.
