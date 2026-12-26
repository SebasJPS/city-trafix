# Modellstadt

Gewählt am 26.12.2026 aus drei Entwürfen (Nacht, Modellstadt, Karten-App): die Modellstadt, dazu die Staufarben der Karten-App. Ersetzt den Look «nur Formen».

## Warum

Der flache Look wirkte nicht modern genug und lag nahe an einem bekannten Spiel. Die schräge Ansicht gibt dem Spiel ein eigenes Gesicht.

## Ansicht

- Die Stadt liegt schräg (30 Grad, im Hochformat 40): Norden ist oben rechts. Die Spiellogik rechnet weiter mit dem geraden Raster, nur `camera.ts` kennt die Schräge. Tippen, Zoomen, Bauen und Randmarken laufen darüber.
- Ein Feld entlang einer Strasse ist genau `scale` Pixel lang, Reichweiten für Finger bleiben also gültig.
- Der Ausschnitt richtet sich nach den gebauten Feldern, nicht nach ihrem umschliessenden Rechteck. Das nutzt den Platz besser.
- Das Panel spricht von «oben rechts» statt «Norden», seine Skizze liegt gleich schräg.

## Darstellung

- Häuser mit Giebeldach, Ziele als höhere Gebäude, Bäume, Schatten nach rechts. Auf jedem Dach liegt das Bildzeichen, damit die Farben auch ohne Farbsehen unterscheidbar sind.
- Ziele sind höchstens 0.62 Felder hoch, und vor Strassen stehen keine Bäume. Sonst wären Autos dahinter nicht zu sehen.
- Es bleibt Canvas 2D ohne Bibliothek. Unbewegtes liegt wie bisher in zwei fertigen Ebenen unter und über den Autos.

## Staufarben

Pro Spur zählt das Auto, das am längsten steht: ab etwa 2 Sekunden Orange, nach 14 Sekunden Rot. Die Farbe kommt und geht weich, damit an Kreuzungen nichts flackert.

## Hochformat

Schräg ist die Stadt breiter als von oben, auf hohen, schmalen Schirmen also kleiner. Dort ist der Blick darum steiler (40 statt 30 Grad): die Stadt wird rund 13 % grösser und nutzt mehr von der Höhe, die Häuser wirken flacher. Beim Drehen des Geräts wechselt der Blickwinkel, ein herangezoomter Ausschnitt springt dabei auf die ganze Stadt zurück.
