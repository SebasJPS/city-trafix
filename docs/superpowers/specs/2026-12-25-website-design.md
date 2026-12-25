# Öffentliches Repository und Website

Freigegeben am 25.12.2026.

## Ziel

Das Spiel ist öffentlich spielbar, der Code einsehbar, und wer mag, kann spenden.

## Entscheide

- **Website auf GitHub Pages:** Startseite mit Bild, kurzer Erklärung und «Jetzt spielen», das Spiel liegt unter `spielen/`. Ein Push auf `main` veröffentlicht sie, wenn die Tests grün sind.
- **Spenden über Buy Me a Coffee:** Knopf im Repository und Link auf der Startseite, im Spiel selbst keiner. Der Link kommt ohne fremdes Skript aus. GitHub Sponsors war zuerst vorgesehen, braucht aber eine Freigabe.
- **Deutsch und Englisch:** Startseite (`/` und `/en/`), README und Spiel. Im Spiel entscheidet zuerst `?lang=`, dann die letzte Wahl, dann der Browser. Wer weder Deutsch noch Englisch eingestellt hat, bekommt Englisch.
- **Lizenz PolyForm Noncommercial 1.0.0:** Nutzen, weiterentwickeln und weitergeben ist erlaubt, verkaufen nicht.
- **Historie:** Das öffentliche Repository beginnt mit derselben Historie, aber ohne geschäftliche E-Mail-Adresse.

## Aufbau

- `site/`: Startseite aus reinem HTML und CSS.
- `npm run build:pages` baut nach `dist-pages/`: Startseite und Spiel, ohne den PHP-Teil, den GitHub Pages nicht ausführt.
- In diesem Build gibt es keine gemeinsame Bestenliste. Das Spiel fragt keinen Server an und zeigt keinen Hinweis auf eine fehlende Verbindung.
- `npm run build` bleibt unverändert für einen Webspace mit PHP.

## Verworfen

- **Spiel ohne Startseite:** Kein Platz für Erklärung und Spendenlink, ohne das Spiel zu stören.
- **MIT:** Erlaubt auch den Verkauf.
