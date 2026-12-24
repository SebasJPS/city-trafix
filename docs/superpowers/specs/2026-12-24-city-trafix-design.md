# City Trafix: Design

Stand: 2026-12-24. Der Entwurf ist im Gespräch freigegeben. Mit **(Annahme)** markierte Punkte wurden danach ergänzt und sind noch nicht einzeln bestätigt.

## Absicht

Ein Browserspiel im ruhigen, minimalistischen Look von Mini Motorways. Der Kern ist die Verkehrsregelung, nicht der Strassenbau: Ampeln, Einbahnstrassen und Vorfahrt sind nötig, damit die wachsende Stadt nicht im Stau erstickt.

## Ziele

- Regeln sind das wichtigste Werkzeug. Ohne Eingriffe verliert man.
- Die Wirkung einer Regel ist sofort am Verkehr sichtbar.
- Läuft im Browser mit Maus und Touch, ohne Konto und ohne Server.

## Nicht-Ziele der ersten Version

Fussgänger, Trams, weitere Städte, Mehrspieler, Online-Rangliste.

## Was es nicht werden darf

- Eine realistische, trockene Verkehrssimulation.
- Ein Strassenbauspiel, in dem man jedes Problem durch Umbauen löst.

## Ansätze

| Ansatz | Vorteil | Nachteil |
|---|---|---|
| A) Stadt wächst selbst, Spieler regelt nur | Klarster Fokus | Bauen fällt als Spassfaktor weg |
| B) Spieler baut und regelt | Nah am Vorbild, viel Freiheit | Regeln werden zur Nebensache |
| **C) Stadt wächst selbst, seltene Strassenstücke als Bonus** | Regeln bleiben der Kern, etwas Baufreiheit | Wachstum muss gute Kreuzungen erzeugen |

Gewählt: **C**.

## Spielablauf

- Sicht von oben auf eine kleine Stadt. Farbige Autos fahren von Wohnhäusern zu gleichfarbigen Zielen und wieder heim.
- Mit der Zeit kommen Häuser, Ziele und Strassen von selbst dazu.
- Ziele erzeugen Fahrtwünsche. Warten dort zu viele zu lange, läuft ein sichtbarer Timer ab. Ist er voll, endet das Spiel. Baut sich der Rückstand ab, läuft der Timer zurück **(Annahme)**.
- Ein Punkt pro angekommener Fahrt. Der Highscore wird lokal gespeichert.
- Eine Karte, Endlosmodus.

## Verkehrsregeln

| Regel | Wirkung |
|---|---|
| Rechts vor links | Standard, kostenlos. Stockt bei viel Verkehr. |
| Stoppschild | Gilt für eine Zufahrt: anhalten, dann allen anderen Vortritt lassen **(Annahme)**. |
| Vorfahrtsstrasse | Zwei Zufahrten haben Vorfahrt, die übrigen warten. |
| Ampel | Zwei Phasen, Grünzeit je Phase einstellbar. Kommt bei Grün niemand und wartet gegenüber jemand, schaltet sie früher um. |
| Kreisel | Einfahrende warten auf Fahrzeuge im Kreis. |
| Einbahnstrasse | Gilt für einen Strassenabschnitt zwischen zwei Kreuzungen, Richtung umkehrbar. |

- Rechtsverkehr **(Annahme)**.
- Blockieren sich alle Zufahrten gegenseitig, fährt das am längsten wartende Auto zuerst **(Annahme)**.
- Eine Einbahnstrasse wird mit einem Hinweis abgelehnt, wenn dadurch ein Haus eines seiner gleichfarbigen Ziele oder den Heimweg nicht mehr erreicht oder ein Auto unterwegs abgeschnitten wird. Autos, die beim Umstellen schon in der Strasse sind, fahren den Abschnitt noch zu Ende **(Annahme)**.

## Knappheit

- Jede Spielwoche wählt man eine von zwei Belohnungen, zum Beispiel 2 Ampeln oder 1 Kreisel plus 3 Strassenstücke.
- Einbahnstrassen und Schilder sind günstiger als Ampeln: Man startet mit mehr davon und erhält sie in grösserer Zahl.
- Entfernte Elemente kommen ins Inventar zurück **(Annahme)**.

## Bedienung

- Klick auf eine Kreuzung öffnet die Regelauswahl. Klick auf eine Strasse schaltet die Einbahnrichtung um.
- Strassenstücke zieht man zwischen benachbarten Feldern.
- Pause, normal und schnell. Während der Pause kann man weiter umbauen.

## Technik (Annahmen)

- TypeScript, Vite, Canvas 2D für die Stadt, HTML/CSS für die Bedienelemente, Vitest für Tests. Keine Spiel-Engine: Grafik und Physik sind dafür einfach genug.
- Die Simulation ist strikt von der Darstellung getrennt, läuft mit festem Zeitschritt und einem Zufallsgenerator mit Startwert. So ist sie ohne Browser testbar und reproduzierbar.
- Strassen liegen auf einem rechtwinkligen Raster mit gerundeten Kurven. Diagonalen gibt es in der ersten Version nicht.
- Ergebnis ist eine statische Website, die sich überall hosten lässt.
- Sprache der Oberfläche: Deutsch in Schweizer Schreibweise.

## Offen für die Umsetzung

Farben, Tempo, Wachstumskurve, Wartegrenzen und Belohnungsmengen werden durch Spielen abgestimmt. Sie liegen gesammelt in einer Konfigurationsdatei.

## Erfolgskriterien

- In einer automatischen Simulation mit gleichem Startwert hält eine sinnvoll geregelte Stadt länger durch als eine ungeregelte.
- Autos überlappen nicht, fahren nie gegen eine Einbahnstrasse und bleiben nicht dauerhaft verkeilt, solange die Strecke frei werden kann.
- Flüssige Darstellung mit 200 Autos auf einem üblichen Laptop.
