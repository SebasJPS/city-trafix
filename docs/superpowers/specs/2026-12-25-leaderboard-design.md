# Leaderboard: Design

Freigegeben am 25.12.2026. Ergänzt `2026-12-24-city-trafix-design.md`.

## Absicht

Wer spielt, soll sich mit früheren Partien und mit anderen vergleichen können, ohne sich anzumelden.

## Schritt 1: lokale Top 10

- Nach dem Spielende gibt man einen Namen ein, wenn die Partie in die Top 10 kommt. Das Spiel merkt sich den Namen für die nächste Partie. Man darf auch ohne Eintrag weiterspielen.
- Die Liste zeigt Rang, Name, Punkte, Woche und Datum. Der neue Eintrag ist hervorgehoben.
- Sie erscheint am Spielende und jederzeit über einen Pokal-Knopf. Das Spiel steht so lange still.
- Ein bestehender Bestwert wird einmalig als erster Eintrag übernommen.
- Bei gleicher Punktzahl steht der ältere Eintrag weiter oben. Partien ohne eine einzige Fahrt zählen nicht.
- Namen haben höchstens 16 Zeichen und werden immer als reiner Text angezeigt.
- Ohne Speicherzugriff läuft das Spiel ohne Liste weiter.

## Schritt 2: online, zusammen mit dem Hosting

- goneo-Webspace: kleines PHP-Skript und MySQL-Datenbank.
- Nur Name, kein Login. Beim ersten Eintrag erhält jedes Gerät einen geheimen Schlüssel, damit niemand anderes unter dem Namen einträgt.
- Der Server prüft nur, ob Punkte und Spielzeit zusammenpassen. Partien nachzuspielen geht auf PHP-Webspace kaum.

## Ansätze

| Ansatz | Vorteil | Nachteil |
|---|---|---|
| **A) Zuerst lokal, später online, nur Name** | Sofort nutzbar, wenig Daten | Vorerst nur ein Gerät |
| B) Sofort online | Von Anfang an gegen andere | Hosting müsste vorgezogen werden |
| C) Login mit E-Mail | Gleicher Name auf allen Geräten | Registrierung, Mailversand, Datenschutzpflichten |

Gewählt: **A**. Lesen und Schreiben der Liste sind schon im ersten Schritt asynchron gekapselt, damit der zweite nur den Speicher austauscht.

## Umsetzung von Schritt 2

Freigegeben am 25.12.2026.

- **Server:** `public/api/leaderboard.php`, ein Skript mit GET für die Top 10 einer Stufe und POST für einen Eintrag.
- **Name:** Er gehört dem Gerät, das ihn zuerst einträgt, Gross- und Kleinschreibung zählen nicht. Auf einem zweiten Gerät oder nach dem Löschen der Browserdaten braucht man einen anderen.
- **Schutz:** höchstens 60 × Woche² + 60 Fahrten (gemessen sind höchstens rund 45 × Woche² möglich), 20 Einträge pro Gerät und 300 insgesamt pro Stunde. Es werden keine IP-Adressen gespeichert. Wer die Regeln kennt, kann trotzdem glaubwürdige Punktzahlen erfinden.
- **Zwei Listen:** «Alle» und «Dieses Gerät». Reicht eine Partie nur für die eigene Liste, erfährt der Server nichts davon.
- **Ohne Verbindung:** Das Spielende erscheint sofort, die Liste lädt höchstens 5 Sekunden lang nach. Einträge bleiben dann auf dem Gerät und werden nicht nachgereicht. Das steht beim Eintrag.
