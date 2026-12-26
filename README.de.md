<img src="assets/icon.svg" width="64" height="64" alt="">

# City Trafix

[English](README.md) · **Deutsch**

Ein Verkehrsspiel für den Browser. Die Stadt wächst von selbst, du regelst den Verkehr. Halte ihn acht Wochen lang am Laufen und hol dir bis zu drei Sterne. Das Spiel endet vorzeitig, wenn an einem Ziel zu viele Fahrten zu lange warten.

**[Jetzt spielen](https://sebasjps.github.io/city-trafix/)**

[![Eine Stadt in der Rushhour mit Ampeln, Hauptstrassen und einem Unfall](site/stadt.png)](https://sebasjps.github.io/city-trafix/)

## Bedienung

| Aktion | Wirkung |
|---|---|
| Auf eine Kreuzung tippen | Rechts vor links, Stopp, Vorfahrt, Ampel oder Kreisel wählen |
| Auf eine Kreuzung tippen, dann «Streife schicken» | Die Polizei winkt dort 30 Sekunden lang die längste Kolonne durch und macht dann Pause |
| Auf eine Strasse tippen | Einbahn setzen, nochmals tippen dreht sie um, ein drittes Mal entfernt sie |
| Strassenmodus, dann ziehen | Eigene Strassenstücke bauen, Antippen entfernt sie |
| Strasse verbreitern, dann tippen | Macht einen Abschnitt zur Hauptstrasse mit zwei Spuren pro Richtung, nochmals tippen nimmt den Ausbau zurück |
| Pokal oben rechts | Bestenlisten beider Stufen, von allen und von diesem Gerät |
| Leertaste, `1`, `2` | Pause, normales Tempo, schnelles Tempo |
| Mausrad oder zwei Finger, `+`, `-` | Zoomen, Ziehen verschiebt dann die Karte |
| `0` oder «Ganze Stadt» | Wieder ganz herauszoomen |
| `Esc` | Panel schliessen oder Strassenmodus verlassen |

Das Spiel gibt es auf Deutsch und Englisch, umschalten kannst du beim Start.

Beim Start wählst du die Stufe:

- **Normal**: Du regelst den wachsenden Verkehr.
- **Rushhour**: Treffen an einer Kreuzung ohne klare Regel viele Autos aufeinander, steigt die Unfallgefahr. Zuerst erscheint ein Warnzeichen, dann kracht es und die Kreuzung ist 20 Sekunden lang blockiert, auf Hauptstrassen nur zum Teil. Ampel, Vorfahrt, Stopp und Kreisel senken die Gefahr deutlich, eine Streife räumt dreimal so schnell.

Wo Autos länger stehen, färbt sich die Strasse orange und dann rot.

Umbauen geht auch in der Pause. Nach jeder Woche wählst du eine von zwei Belohnungen.

## Ziel

Nach acht Wochen ist die Stadt geschafft. Je einen Stern gibt es dafür:

- acht Wochen durchgehalten
- nie eine überfüllte Warteleiste
- sechs Wochenaufträge erfüllt

Ab Woche 2 gibt es jede Woche einen Auftrag, zum Beispiel «Bad: nie mehr als 4 Wartende» oder «Keine Streife schicken». Aufträge sind freiwillig: Verpassen kostet nichts, Erfüllen bringt zusätzliches Material. Nach den acht Wochen kannst du endlos weiterspielen, deine Fahrten zählen für die Bestenliste. Sterne und Bestwert bleiben in deinem Browser gespeichert.

## Entwicklung

```bash
npm install
npm run dev      # Entwicklungsserver
npm test         # alle Tests, rund 2 Minuten (viele simulierte Partien)
npm run build    # statische Website in dist/
npm run preview  # dist/ lokal ansehen
npm run build:pages  # Startseite und Spiel für GitHub Pages in dist-pages/
```

- `src/sim`: Spiellogik ohne Browserzugriff. Alle Balancewerte stehen in `src/sim/config.ts`.
- `src/render`: Darstellung auf dem Canvas.
- `src/ui`: Bedienung. Alle Texte in beiden Sprachen stehen in `src/ui/i18n.ts`.
- `site`: Startseite in beiden Sprachen auf GitHub Pages. Ein Push auf `main` testet und veröffentlicht sie zusammen mit dem Spiel.
- Mit `?stress=200` spult der Entwicklungsserver vor, bis 200 Autos fahren.

## Online-Bestenliste

Das Spiel ist eine statische Website, nur die gemeinsame Bestenliste braucht PHP (ab 7.4) und MySQL oder MariaDB. Ohne Server zeigt das Spiel die Liste dieses Geräts.

1. `npm run build` und den Inhalt von `dist/` auf den Webspace laden.
2. Dort im Ordner `api` die Datei `config.example.php` als `config.php` kopieren und die Zugangsdaten der Datenbank eintragen. Sie gehört nur auf den Server, nicht ins Repository.
3. Die Tabellen `trafix_scores` und `trafix_names` entstehen beim ersten Eintrag. Unerwünschte Einträge löschst du dort mit phpMyAdmin.

**Spiel auf GitHub Pages, Liste anderswo:** Lade nur den Ordner `dist/api/` auf einen Webspace mit `https` und richte ihn wie in Schritt 2 und 3 ein. Dann nennst du GitHub die Adresse und veröffentlichst neu:

```bash
gh variable set LEADERBOARD_URL --body "https://deine-domain/api/leaderboard.php"
gh workflow run pages.yml
```

Die Startseite zeigt dann auch den passenden Hinweis zum Datenschutz. Zum Abschalten der gemeinsamen Liste führst du `gh variable delete LEADERBOARD_URL` aus und veröffentlichst neu. Liegt dein Spiel auf einer anderen Domain, trägst du sie in `public/api/leaderboard.php` bei `ORIGINS` ein.

Gespeichert werden Name, Fahrten, Woche, Stufe, Zeitpunkt und ein Hash der zufälligen Gerätekennung. Ein Name gehört dem Gerät, das ihn zuerst einträgt.

Das Skript prüfst du gegen einen laufenden Server mit leerer Datenbank:

```bash
TRAFIX_API=http://127.0.0.1:8080/api/leaderboard.php npx vitest run tests/server.test.ts
```

Entwurf und Umsetzungsplan liegen in `docs/superpowers`.

## Unterstützen

City Trafix ist ein Freizeitprojekt. Wenn es dir gefällt, [spendier mir einen Kaffee](https://buymeacoffee.com/sebasbe).

## Lizenz

[PolyForm Noncommercial 1.0.0](LICENSE.md): Du darfst das Spiel nutzen, weiterentwickeln und weitergeben, aber nicht verkaufen oder anders kommerziell verwenden.
