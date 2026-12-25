# Polizei und Unfälle: Design

Freigegeben am 25.12.2026. Ergänzt `2026-12-24-city-trafix-design.md`. Kommt nach Hauptstrassen und Leaderboard.

## Absicht

Unfälle geben geübten Spielern eine zusätzliche Schwierigkeit, die Polizei ein bewegliches Werkzeug dagegen.

## Stufen

- Beim Start wählt man «Normal» (wie bisher) oder «Rushhour».
- Unfälle gibt es nur in «Rushhour», die Polizei in beiden Stufen.
- Jede Stufe hat eine eigene Top 10.

## Unfälle

- Sie sind eine Folge der Planung: vor allem an stark befahrenen Kreuzungen mit rechts vor links. Ampeln, Kreisel und Stoppschilder senken das Risiko deutlich.
- Eine gefährliche Kreuzung zeigt zuerst ein Warnzeichen, sodass man noch reagieren kann.
- Zwei Autos blockieren für etwa 20 Sekunden eine Spur. Auf schmalen Strassen steht dort alles, auf Hauptstrassen geht es auf der anderen Spur weiter.

## Polizei

- Eine Streife ab Beginn, per Tippen an eine Kreuzung geschickt. Eine zweite gibt es später als Wochenbelohnung.
- Sie winkt etwa 30 Sekunden lang die längste Kolonne durch und braucht danach eine Pause.
- An einem Unfall räumt sie etwa dreimal so schnell.

## Ansätze

| Ansatz | Vorteil | Nachteil |
|---|---|---|
| Unfälle rein zufällig | Einfach | Fühlt sich nach Pech an |
| **Unfälle als Folge der Planung, eigene Stufe** | Regeln werden wichtiger, ruhiger Einstieg bleibt | Stufenwahl und zwei Listen |
| Unfälle immer | Keine Stufenwahl | Einstieg wird hektisch |

Gewählt: **eigene Stufe**.

## Was es nicht werden darf

Kein Unfall ohne Vorwarnung, und die Polizei ersetzt keine festen Regeln.

## Umsetzung

- **Risiko ohne Zufall:** Jede Fahrt auf eine Kreuzung, deren Weg ein wartendes Auto kreuzt, erhöht das Risiko dieser Kreuzung, mit der Zeit sinkt es wieder. Feste Regeln zählen nur 5 bis 15 % davon. Ab der Hälfte steht das Warnzeichen, frühestens 12 Sekunden danach kracht es.
- **Unfall:** Ein Auto steht mitten auf der Kreuzung, das zweite davor. Alle Wege, die sie kreuzen, sind gesperrt. Ohne Regel fährt auf schmalen Strassen niemand mehr, auf Hauptstrassen fahren die übrigen Spuren weiter.
- **Streife:** 30 Sekunden Einsatz, 40 Sekunden Pause. Sie räumt zuerst und winkt danach. Im Kreisel winkt sie nicht. Die zweite gibt es ab Woche 3.
- **Gemessen** (64 Städte, mittlere Spieldauer): ohne Eingriffe normal 402 s, Rushhour 341 s, Rushhour mit Streife 396 s. Automatischer Spieler mit Regeln: normal 592 s, Rushhour 555 s, mit Streife 594 s.
