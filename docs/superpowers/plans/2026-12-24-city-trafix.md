# City Trafix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein spielbares Browserspiel, in dem man eine selbst wachsende Stadt mit Ampeln, Schildern, Kreiseln und Einbahnstrassen am Laufen hält.

**Architecture:** `src/sim` enthält die ganze Spiellogik ohne Browserzugriff, mit festem Zeitschritt und Zufall mit Startwert. Autos fahren eindimensional auf gerichteten Spuren. Kreuzungen vergeben Einfahrten über reine Regelfunktionen. `src/render` zeichnet den Zustand auf Canvas, `src/ui` schickt Befehle an die Klasse `Game`.

**Tech Stack:** TypeScript (strict), Vite, Canvas 2D, HTML/CSS, Vitest, jsdom

**Spec:** [2026-12-24-city-trafix-design.md](../specs/2026-12-24-city-trafix-design.md)

## Global Constraints

- Keine Spiel-Engine und keine Laufzeit-Abhängigkeiten, nur Dev-Dependencies.
- `src/sim` importiert nichts aus `src/render` oder `src/ui` und nutzt weder `Math.random`, `Date` noch DOM.
- Fester Zeitschritt `DT = 1/30` s. Gleicher Startwert und gleiche Befehle ergeben denselben Verlauf.
- Rechtsverkehr. Rechtwinkliges Raster, keine Diagonalen.
- Oberfläche auf Deutsch in Schweizer Schreibweise (kein «ß»). Bezeichner im Code auf Englisch.
- Maus und Touch, kein Konto, kein Server. Ergebnis ist eine statische Website.
- Alle Balancewerte liegen in `src/sim/config.ts`.
- Jeder Task endet mit `npm test && npx tsc --noEmit` ohne Fehler und einem Commit.

## Review Focus

1. **Tab war im Hintergrund:** Das Spiel läuft danach normal weiter und holt die verpasste Zeit nicht nach (Task 7).
2. **Regel wird geändert, während Autos auf der Kreuzung sind:** Kein Zusammenstoss, keine dauerhaft gesperrte Kreuzung (Task 4).
3. **Einbahnstrasse wird unter fahrenden Autos gesetzt:** Autos fahren den Abschnitt fertig, keines bleibt ohne Route (Task 6).
4. **localStorage gesperrt oder beschädigt:** Das Spiel startet, der Highscore ist 0 (Task 8).
5. **Kleines Handy, gedrehter Bildschirm, hohe Pixeldichte:** Ein Tipp trifft das Feld unter dem Finger (Task 7).

## Dateien

| Datei | Aufgabe |
|---|---|
| `src/sim/types.ts`, `config.ts`, `rng.ts` | Gemeinsame Typen, Balancewerte, Zufall |
| `src/sim/network.ts` | Strassen, Zufahrten, Spuren, Abschnitte, Einbahnen |
| `src/sim/routing.ts` | Wegsuche und Erreichbarkeit |
| `src/sim/junctions.ts` | Reine Vortrittsregeln |
| `src/sim/traffic.ts` | Autos bewegen, Einfahrten vergeben |
| `src/sim/growth.ts` | Strassen und Gebäude wachsen lassen |
| `src/sim/rewards.ts` | Inventar und Belohnungen |
| `src/sim/game.ts` | Spielzustand, Befehle, Nachfrage, Wochen, Ende |
| `src/render/camera.ts`, `pose.ts`, `renderer.ts` | Bildschirm und Welt, Autoposition, Zeichnen |
| `src/ui/hud.ts`, `junctionPanel.ts`, `dialogs.ts`, `input.ts`, `highscore.ts`, `messages.ts` | Bedienung und Texte |
| `src/loop.ts`, `src/main.ts`, `index.html`, `src/style.css` | Zeitsteuerung und Start |

Tests liegen unter `tests/` mit gleichem Namen, etwa `tests/network.test.ts`.

---

### Task 1: Projektgerüst und Strassennetz

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts` (`base: './'`), `.gitignore`, `index.html`, `src/main.ts` (leer), `src/sim/{types,config,rng,network}.ts`; Test `tests/network.test.ts`, `tests/rng.test.ts`

**Interfaces (Produces):**

```ts
export type NodeId = number;          // y * GRID_W + x
export type Dir = 0 | 1 | 2 | 3;      // N, O, S, W
export type LaneId = number;          // from * 4 + dir
export type Color = 'red' | 'blue' | 'yellow' | 'green' | 'purple';
export interface Rng { next(): number; int(min: number, maxIncl: number): number; pick<T>(a: readonly T[]): T }
export function createRng(seed: number): Rng;   // mulberry32

export class Network {
  addStreet(a: NodeId, b: NodeId): void;
  removeStreet(a: NodeId, b: NodeId): void;
  addDriveway(building: NodeId, street: NodeId): void;
  streetArms(n: NodeId): Dir[];
  drivewayArms(n: NodeId): Dir[];
  isStreet(n: NodeId): boolean;
  isBuilding(n: NodeId): boolean;
  isJunction(n: NodeId): boolean;        // mindestens 3 Strassenarme
  isGated(n: NodeId): boolean;           // mindestens 3 Arme inkl. Zufahrten
  canAddStreet(a: NodeId, b: NodeId): boolean;
  hasLane(l: LaneId): boolean;
  isOpen(l: LaneId): boolean;            // false gegen die Einbahnrichtung
  segment(l: LaneId): LaneId[];          // Spuren in Fahrtrichtung bis zur nächsten Kreuzung
  setOneWay(lanes: LaneId[]): void;      // schliesst die Gegenspuren
  clearOneWay(lanes: LaneId[]): void;
  clone(): Network;
}
// Hilfen in network.ts: laneFrom(l), laneTo(l), laneDir(l), reverse(l), opposite(d), nodeAt(x, y)
```

Raster `GRID_W = 32`, `GRID_H = 20`. Eine Zufahrt macht ein Feld nie zur steuerbaren Kreuzung: `canAddStreet` lehnt einen dritten Strassenarm an einem Feld mit Zufahrt ab, ebenso Felder mit Gebäuden, nicht benachbarte Felder, Felder ausserhalb des Rasters und bestehende Strassen.

- [ ] **Step 1:** `npm init -y`, `npm install -D vite typescript vitest jsdom`, Skripte `dev`, `build` (`tsc --noEmit && vite build`), `test` (`vitest run`).
- [ ] **Step 2:** Fehlschlagende Tests schreiben:
  - `gleicher Startwert ergibt gleiche Folge`: 100 Werte von `createRng(7)` zweimal identisch.
  - `T-Stück ist Kreuzung, Gerade mit Zufahrt nicht`: `isJunction` true bzw. false, `isGated` in beiden Fällen true.
  - `Abschnitt endet an Kreuzungen`: Strasse mit 4 Kanten zwischen zwei T-Stücken ergibt `segment(l).length === 4`.
  - `Abschnitt in einem Ring ohne Kreuzung endet`: Ring aus 20 Kanten ergibt Länge 20.
  - `Einbahn schliesst nur die Gegenrichtung`: `isOpen(l)` true, `isOpen(reverse(l))` false, nach `clearOneWay` beide true.
  - `canAddStreet lehnt ungültige Stücke ab`: je ein Fall pro Ablehnungsgrund oben, plus Rasterrand `(31,3)`→`(0,4)`.
  - `Klon ist unabhängig`: Änderung am Klon ändert das Original nicht.
- [ ] **Step 3:** `npm test`. Erwartet: FAIL, Module fehlen.
- [ ] **Step 4:** Implementieren, bis `npm test` grün ist.
- [ ] **Step 5:** Commit `feat: add project scaffold and road network`

### Task 2: Wegsuche

**Files:** Create `src/sim/routing.ts`; Test `tests/routing.test.ts`

**Interfaces:**
- Consumes: `Network`
- Produces:

```ts
export function findRoute(net: Network, start: LaneId, goal: NodeId, extraCost?: (l: LaneId) => number): LaneId[] | null; // inkl. start
export function driveOut(net: Network, building: NodeId): LaneId;   // einzige Spur aus dem Gebäude
export function canReach(net: Network, fromBuilding: NodeId, toBuilding: NodeId): boolean;
```

Dijkstra über Spuren statt Knoten, damit Wenden verboten werden kann. Kosten pro Spur sind 1 plus `extraCost`. Bei Gleichstand gewinnt die kleinere `LaneId`. Eine geschlossene Spur ist nur von einer geschlossenen Spur desselben Abschnitts aus erreichbar, so können Autos einen Abschnitt fertig fahren.

- [ ] **Step 1:** Fehlschlagende Tests:
  - `findet kürzesten Weg`: im Ring mit zwei Gebäuden die kürzere Seite.
  - `wendet nie`: keine zwei Folgespuren mit `next === reverse(current)`.
  - `meidet Einbahn in Gegenrichtung`: der Weg nimmt die längere Seite.
  - `fährt angefangenen gesperrten Abschnitt fertig`: Start auf geschlossener Spur liefert eine Route.
  - `liefert null ohne Verbindung`.
  - `weicht hohen Zusatzkosten aus`.
- [ ] **Step 2:** `npm test -- routing`. Erwartet: FAIL.
- [ ] **Step 3:** Implementieren, Tests grün.
- [ ] **Step 4:** Commit `feat: add lane-based routing`

### Task 3: Vortrittsregeln

**Files:** Create `src/sim/junctions.ts`; Modify `src/sim/types.ts`, `config.ts`; Test `tests/junctions.test.ts`

**Interfaces (Produces):**

```ts
export interface Movement { from: Dir; to: Dir }    // Arm der Einfahrt, Arm der Ausfahrt
export type Control =
  | { kind: 'rightOfWay'; stops: Dir[] }
  | { kind: 'priority'; main: [Dir, Dir] }
  | { kind: 'signal'; green: [number, number]; since: number }  // Phase 0: N/S, Phase 1: O/W
  | { kind: 'roundabout' }
  | { kind: 'driveway'; minor: Dir[] };             // automatisch, nicht wählbar
export interface Candidate { movement: Movement; waitedS: number; stoppedS: number }

export function conflicts(c: Control, a: Movement, b: Movement): boolean;
export function yieldsTo(c: Control, me: Movement, other: Movement): boolean;
export function signalShows(c: Control & { kind: 'signal' }, time: number, from: Dir): 'green' | 'yellow' | 'red';
export function mayEnter(c: Control, me: Candidate, others: Candidate[], inside: Movement[], time: number): boolean;
export function entrySpeed(c: Control, from: Dir): number;
```

Konfliktregel, weil sie sich aus den Tests nicht eindeutig ergibt:

- **Normal:** Einfahrt von Arm `d` liegt auf Punkt `2d`, Ausfahrt auf `2d+1` eines Kreises mit 8 Punkten. Zwei Bewegungen stehen im Konflikt, wenn sich ihre Sehnen kreuzen oder die Ausfahrt gleich ist. Gleiche Einfahrt mit anderer Ausfahrt ist ebenfalls ein Konflikt. Identische Bewegungen sind keiner, dort regelt der Abstand.
- **Kreisel:** Fahrt gegen den Uhrzeigersinn. Von `d` nach `t` werden die Viertel `d, d-1, …` belegt, Anzahl `(d - t + 4) % 4`. Konflikt bei gemeinsamem Viertel.

Vortritt:

- `rightOfWay`: wer von rechts kommt (`(from + 3) % 4`), fährt zuerst. Linksabbieger warten auf Gegenverkehr. Zufahrten mit Stopp warten auf alle anderen und halten mindestens 0.5 s. Es ist immer nur eine Bewegung gleichzeitig auf der Kreuzung.
- `priority` und `driveway`: Nebenarme warten auf Hauptarme, untereinander gilt rechts vor links. Linksabbieger auf der Hauptstrasse warten auf Gegenverkehr.
- `signal`: Rot und Gelb sperren die Einfahrt, `SIGNAL_CLEAR = 1` s zwischen den Phasen. Bei Grün warten Linksabbieger auf Gegenverkehr.
- `roundabout`: nur `inside` zählt. Bei gleichzeitiger Einfahrt fährt, wer länger wartet.
- Warten alle Kandidaten aufeinander, fährt der mit der grössten `waitedS`, bei Gleichstand der kleinste `from`-Arm.

`entrySpeed`: 1.0 bei rechts vor links, 1.2 im Kreisel, sonst `CAR_SPEED = 2.0` Felder/s.

- [ ] **Step 1:** Fehlschlagende Tests:
  - `conflicts` als Tabelle: N→S/S→N nein, N→S/O→W ja, N→O/S→N ja, N→O/S→W nein, N→W/S→W ja.
  - `Kreisel`: N→S/S→N nein, N→S/W→O ja, vier Rechtsabbieger paarweise nein.
  - `rechts hat Vortritt`: N wartet auf W, W wartet nicht auf N.
  - `Linksabbieger wartet auf Gegenverkehr` für alle Regeltypen ausser Kreisel.
  - `Stopp hält 0.5 s`: `stoppedS: 0.4` false, `0.5` true bei leerer Kreuzung.
  - `Vorfahrt`: Nebenarm false, solange ein Hauptarm-Kandidat im Konflikt steht.
  - `Ampelzyklus` mit `green: [5, 3]`: N ist bei t=4.9 grün, 5.5 gelb, 6.5 rot, 10.1 wieder grün. O ist bei 6.5 grün.
  - `vier Autos blockieren sich`: genau ein Kandidat darf einfahren, der am längsten wartende.
- [ ] **Step 2:** `npm test -- junctions`. Erwartet: FAIL.
- [ ] **Step 3:** Implementieren, Tests grün.
- [ ] **Step 4:** Commit `feat: add junction right-of-way rules`

### Task 4: Fahrende Autos

**Files:** Create `src/sim/traffic.ts`; Modify `config.ts`; Test `tests/traffic.test.ts`

**Interfaces:**
- Consumes: `Network`, `findRoute`, `mayEnter`, `entrySpeed`, `Control`
- Produces:

```ts
export interface Car {
  id: number; color: Color; home: NodeId; dest: NodeId; phase: 'toDest' | 'toHome';
  route: LaneId[]; leg: number;     // aktuelle Spur: route[leg]
  pos: number;                      // Front, 0..1 auf der Spur
  speed: number; waitedS: number; stoppedS: number; granted: NodeId | null;
  grantedBy: Control | null;        // Regel, unter der eingefahren wurde
}
export class Traffic {
  readonly cars: Car[];
  constructor(net: Network, controlAt: (n: NodeId) => Control);
  trySpawn(car: Omit<Car, 'leg' | 'pos' | 'speed' | 'waitedS' | 'stoppedS' | 'granted' | 'grantedBy'>): boolean; // false, wenn kein Platz
  step(dt: number, time: number): Car[];   // angekommene Autos, bereits entfernt
  rerouteAll(): void;
  carsOnLane(l: LaneId): readonly Car[];   // vorderstes zuerst
}
```

Werte: `CAR_LEN 0.22`, `GAP 0.08`, `JUNCTION_R 0.25`, Beschleunigung 4, Bremsen 6 (Felder/s²).

Ablauf pro Schritt: Einfahrten vergeben, Geschwindigkeiten aus dem Zustand davor berechnen, dann bewegen.

- Haltelinie bei `1 - JUNCTION_R` vor jedem Feld mit `isGated`. Ein Auto fragt an, sobald sein Bremsweg die Linie erreicht. Als Kandidat zählt das vorderste Auto jeder Spur ab `pos 0.35`.
- Sichere Geschwindigkeit bei freiem Abstand `gap`: `v = -b*dt + sqrt((b*dt)² + 2*b*gap)`, mindestens 0.
- Einfahrt nur, wenn die Zielspur für dieses und alle schon eingelassenen Autos Platz hat. Wer keinen Platz hat, zählt nicht als Kandidat und blockiert andere nicht.
- Freigabe der Kreuzung, sobald das Heck draussen ist (`pos >= JUNCTION_R + CAR_LEN` auf der nächsten Spur).
- Nach einem Regelwechsel lässt eine Kreuzung erst wieder Autos ein, wenn sie leer ist.
- Der Vordermann wird auch auf der nächsten Spur der Route gesucht.
- Nach 12 s Warten sucht ein Auto neu, mit 0.5 Zusatzkosten pro Auto auf einer Spur.

- [ ] **Step 1:** Testhilfe `assertNoOverlap(traffic)`: Autos auf derselben Spur haben mindestens `CAR_LEN` Abstand, und keine zwei Bewegungen im Konflikt sind gleichzeitig auf einer Kreuzung (geprüft mit `grantedBy`).
- [ ] **Step 2:** Fehlschlagende Tests:
  - `Auto kommt an`: Route aus 10 Spuren, Ankunft nach 5 bis 7 s.
  - `Kolonne hält Abstand hinter Rot`: 5 Autos, 20 s, `assertNoOverlap` in jedem Schritt.
  - `volle Kreuzung bleibt kollisionsfrei`: je Regeltyp 60 s mit 4 Zuflüssen, `assertNoOverlap` in jedem Schritt und mindestens 10 Ankünfte.
  - `Regelwechsel mit Autos auf der Kreuzung`: alle 0.7 s ein anderer Typ während 60 s, `assertNoOverlap`, danach in 10 s weitere Ankünfte.
  - `Kreuzung wird nicht blockiert`: bei voller Zielspur bleibt das Auto vor der Haltelinie, Querverkehr fährt.
  - `Ampel schafft bei starkem Verkehr mehr als rechts vor links`: 120 s, gleiche Zuflüsse, mindestens 1.3-mal so viele Ankünfte.
  - `keine Einbahn in Gegenrichtung`: neue Einfahrten auf geschlossene Spuren kommen nie vor.
- [ ] **Step 3:** `npm test -- traffic`. Erwartet: FAIL.
- [ ] **Step 4:** Implementieren, Tests grün.
- [ ] **Step 5:** Commit `feat: simulate cars and junction entry`

### Task 5: Wachsende Stadt

**Files:** Create `src/sim/growth.ts`; Modify `config.ts`; Test `tests/growth.test.ts`

**Interfaces:**
- Consumes: `Network`, `Rng`, `canReach`
- Produces:

```ts
export interface Building { node: NodeId; color: Color; kind: 'house' | 'dest'; street: NodeId }
export function createStartCity(rng: Rng): { net: Network; buildings: Building[] };
export function growStreet(net: Network, rng: Rng, area: Area, canTouch: (n: NodeId) => boolean): boolean;
export function growBuilding(net: Network, buildings: Building[], rng: Rng, area: Area, kind: Building['kind'], color: Color, canTouch: (n: NodeId) => boolean): Building | null;
export interface Area { x0: number; y0: number; x1: number; y1: number }
```

- **Start:** Strassenring von 6×4 Feldern in der Mitte, zwei rote Häuser, ein rotes Ziel.
- **Strassen wachsen als Schlaufen**, damit es immer Alternativen gibt und Einbahnen sinnvoll sind. Ab einem zufälligen Strassenfeld 3 bis 5 Felder nach aussen, 0 bis 7 seitwärts, zurück bis zur nächsten Strasse. Höchstens 60 Versuche.
- Eine neue Strasse liegt ausser an den Enden nie direkt neben einer bestehenden. Neue Kreuzungen haben mindestens 2 Felder Abstand zu anderen und liegen nie an einem Feld mit Zufahrt.
- **Gebäude** stehen direkt neben einer Strasse mit höchstens 2 Strassenarmen und haben genau eine Zufahrt. Ziele derselben Farbe liegen mindestens 6 Felder auseinander.
- Bestehende Felder werden nur angeschlossen, wenn `canTouch` true liefert. `Game` übergibt true, wenn auf den angrenzenden Spuren kein Auto ist. Klappt ein Wachstum nicht, folgt der nächste Versuch nach 1 s.
- Wachstum, das die Erreichbarkeit gleichfarbiger Gebäude bei bestehenden Einbahnen verletzt, wird verworfen.

- [ ] **Step 1:** Fehlschlagende Tests:
  - `Startstadt ist verbunden`: Hin- und Rückweg aller gleichfarbigen Paare.
  - `50 Startwerte, je 15 Strassen und 30 Gebäude`: alle Paare erreichbar, keine Kreuzung mit Zufahrt, Kreuzungsabstand mindestens 2, alles in `area`.
  - `Stadt hat genug Kreuzungen`: nach 6 erfolgreichen Strassen mindestens 8 Kreuzungen.
  - `gesperrte Felder bleiben unberührt`: Felder mit `canTouch` false erhalten keinen neuen Arm.
  - `volle Fläche`: `growStreet` gibt false zurück, `growBuilding` null, Netz unverändert.
  - `gleicher Startwert ergibt gleiche Stadt`.
- [ ] **Step 2:** `npm test -- growth`. Erwartet: FAIL.
- [ ] **Step 3:** Implementieren, Tests grün.
- [ ] **Step 4:** Commit `feat: grow city streets and buildings`

### Task 6: Spielregeln und Befehle

**Files:** Create `src/sim/rewards.ts`, `src/sim/game.ts`; Modify `config.ts`; Test `tests/rewards.test.ts`, `tests/game.test.ts`

**Interfaces:**
- Consumes: alles aus Task 1 bis 5
- Produces:

```ts
export type Item = 'stop' | 'priority' | 'signal' | 'roundabout' | 'oneWay' | 'road';
export type Inventory = Record<Item, number>;
export type Reward = Partial<Inventory>;
export function offerRewards(week: number, rng: Rng): [Reward, Reward];

export type Reason = 'noStock' | 'notJunction' | 'badArms' | 'unreachable' | 'blocked' | 'occupied' | 'notYours' | 'notNow';
export type Result = { ok: true } | { ok: false; reason: Reason };
export interface Destination { building: Building; pins: number; overflow: number }  // overflow 0..1

export class Game {
  constructor(seed: number);
  readonly net: Network; readonly buildings: Building[]; readonly traffic: Traffic;
  readonly destinations: Destination[]; readonly inventory: Inventory;
  readonly time: number; readonly week: number; readonly weekProgress: number; readonly score: number;
  readonly status: 'running' | 'reward' | 'over'; readonly offer: [Reward, Reward] | null;
  controlAt(n: NodeId): Control;
  step(): void;                                         // genau DT, nur bei 'running'
  setControl(n: NodeId, c: SelectableControl): Result;  // Control ohne 'driveway'
  cycleOneWay(l: LaneId): Result;                       // keine → hin → zurück → keine
  addRoad(a: NodeId, b: NodeId): Result;
  removeRoad(a: NodeId, b: NodeId): Result;             // nur selbst gebaute, leere Stücke
  chooseReward(i: 0 | 1): Result;
}
```

Startwerte zum Abstimmen:

- **Inventar:** 4 Stopp, 2 Vorfahrt, 1 Ampel, 0 Kreisel, 3 Einbahn, 0 Strasse.
- **Belohnungen:** 2 Ampeln · 1 Kreisel + 3 Strassen · 4 Einbahnen + 2 Stopp · 3 Vorfahrt + 2 Stopp · 5 Strassen + 2 Einbahnen. Immer zwei verschiedene, in Woche 1 ist das Ampelpaket dabei.
- **Zeit:** Woche 75 s. Gebäude alle 14 s, sinkend bis 6 s. Strasse alle 25 s. Neue Farbe jede Woche bis 5 Farben. Die Fläche wächst von 16×10 auf 32×20 bis Woche 6.
- **Nachfrage:** 2 Autos pro Haus. Ein Ziel erzeugt alle 6 s einen Fahrtwunsch, sinkend bis 2.5 s. Aufenthalt 1 s. Das nächstgelegene freie Auto derselben Farbe fährt. Ein Fahrtwunsch verschwindet bei Ankunft und gibt 1 Punkt.
- **Ende:** Bei mehr als 6 Fahrtwünschen füllt sich `overflow` in 30 s, sonst sinkt er halb so schnell. Bei 1 ist das Spiel vorbei.

Regeln für Befehle:

- Stopp kostet 1 pro Schild. Ein Wechsel gibt das Alte zurück, bevor das Neue abgezogen wird. Änderungen an Grünzeit (2 bis 12 s) oder Hauptarmen sind kostenlos.
- Eine Einbahn kostet 1 pro Abschnitt. Teilt eine neue Kreuzung den Abschnitt, bleibt sie ein einziges Element.
- Jede Netzänderung wird zuerst am Klon geprüft: Alle gleichfarbigen Paare und alle fahrenden Autos brauchen eine Route, sonst `unreachable` ohne jede Änderung. Danach `rerouteAll()`.
- `addRoad` und `removeRoad` liefern `occupied`, wenn auf den angrenzenden Spuren ein Auto ist.
- Verliert eine Kreuzung ihren dritten Arm, geht das Element ins Inventar zurück.
- Befehle sind auch bei Status `reward` erlaubt, bei `over` liefern sie `notNow`.

- [ ] **Step 1:** Fehlschlagende Tests:
  - `Belohnungen`: 100 Startwerte, immer verschieden, Woche 1 enthält `{ signal: 2 }`.
  - `Fahrt gibt einen Punkt und das Auto kehrt heim`.
  - `Rückstand beendet das Spiel` nach 30 s über dem Limit, `Abbau lässt den Timer sinken`.
  - `Woche endet`: Status `reward`, `step()` ändert `time` nicht. Doppeltes `chooseReward` liefert beim zweiten Mal `notNow` und bucht nur einmal.
  - `Inventar`: Ampel setzen 1→0, durch Vorfahrt ersetzen 0→1. Ohne Vorrat `noStock` und unveränderte Kreuzung.
  - `ungültige Arme`: `main: [0, 0]` oder nicht vorhandener Arm ergibt `badArms`.
  - `Einbahn unter fahrenden Autos`: 40 Umstellungen während 120 s, jedes Auto hat immer eine Route und `assertNoOverlap` gilt.
  - `abgeschnittenes Haus`: `unreachable`, Netz und Inventar unverändert.
  - `Reproduzierbarkeit`: zwei Spiele mit gleichem Startwert und gleichen Befehlen sind nach 300 s gleich.
- [ ] **Step 2:** `npm test -- rewards game`. Erwartet: FAIL.
- [ ] **Step 3:** Implementieren, Tests grün.
- [ ] **Step 4:** Commit `feat: add game rules, inventory and commands`

### Task 7: Stadt sichtbar machen

**Files:** Create `src/render/{camera,pose,renderer}.ts`, `src/loop.ts`, `src/style.css`; Modify `index.html`, `src/main.ts`; Test `tests/camera.test.ts`, `tests/pose.test.ts`, `tests/loop.test.ts`

**Interfaces:**
- Consumes: `Game`, `Car`, `Network`
- Produces:

```ts
export interface Camera { scale: number; ox: number; oy: number }   // CSS-Pixel
export function fitCamera(w: number, h: number, area: Area): Camera;
export function toWorld(c: Camera, px: number, py: number): { x: number; y: number };
export function toScreen(c: Camera, x: number, y: number): { x: number; y: number };
export function carPose(car: Car): { x: number; y: number; angle: number };
export interface Selection { node: NodeId | null; lane: LaneId | null; roadPreview: [NodeId, NodeId] | null }
export class Renderer { constructor(canvas: HTMLCanvasElement); camera: Camera; resize(): void; draw(game: Game, sel: Selection): void }
export class Loop { speed: 0 | 1 | 3; constructor(step: () => void, draw: () => void); frame(nowMs: number): void }
```

- `Loop.frame` zählt höchstens 0.25 s Echtzeit pro Bild.
- `carPose` versetzt Autos 0.14 Felder nach rechts und verbindet in Kurven `pos 0.75` und `0.25` mit einer quadratischen Bézierkurve.
- Look: heller Sandton als Grund, weisse breite Strassen mit runden Ecken, weiche Schatten, kräftige Farben nur für Häuser, Ziele und Autos. Ziele zeigen Fahrtwünsche als Punkte und den Überlauf als Ring. Regeln sind direkt auf der Strasse sichtbar: Ampelfarbe je Zufahrt, Stopplinie, Vorfahrtsraute, Kreiselinsel, Einbahnpfeile.
- Farbe nie allein: Jede Farbe hat zusätzlich eine eigene Form auf Haus und Ziel.

- [ ] **Step 1:** Fehlschlagende Tests:
  - `Kamera hin und zurück` für 320×568, 844×390 und 1920×1080: `toWorld(toScreen(p))` weicht höchstens 1e-6 ab, die ganze Fläche ist sichtbar.
  - `Position springt nicht`: Fahrt über Gerade, Links- und Rechtskurve, zwischen zwei Schritten höchstens 0.12 Felder.
  - `Rechtsverkehr`: Auto nach Osten hat `y` grösser als die Strassenmitte.
  - `Hintergrund-Tab`: `frame(0)`, `frame(60000)` ergibt bei `speed 1` höchstens 8 Schritte.
  - `Pause`: `speed 0` ergibt keine Schritte, zeichnet aber.
- [ ] **Step 2:** Tests rot, implementieren, Tests grün.
- [ ] **Step 3:** `npm run dev` im Browser öffnen. Erwartet: Autos fahren zwischen Häusern und Ziel, die Stadt wächst, Grösse ändern verzerrt nichts.
- [ ] **Step 4:** Commit `feat: render the living city`

### Task 8: Bedienung

**Files:** Create `src/ui/{input,hud,junctionPanel,dialogs,highscore,messages}.ts`; Modify `src/main.ts`, `index.html`, `src/style.css`; Test `tests/input.test.ts`, `tests/ui.test.ts` (jsdom), `tests/highscore.test.ts`

**Interfaces:**
- Consumes: `Game`, `Renderer`, `Loop`, `Result`, `Reason`
- Produces:

```ts
export type Hit = { kind: 'junction'; node: NodeId } | { kind: 'street'; lane: LaneId } | { kind: 'none' };
export function hitTest(net: Network, wx: number, wy: number): Hit;   // Kreuzung bis 0.5 Felder, Strasse bis 0.4
export function loadHighscore(): number;                              // 0 bei Fehler oder ungültigem Wert
export function saveHighscore(score: number): void;                   // wirft nie, nur wenn höher
export const REASON_TEXT: Record<Reason, string>;
```

- **Oben:** Punkte, Bestwert, Wochenfortschritt. **Unten:** Inventar, Strassenmodus, Pause, 1×, 3×. Tasten: Leertaste, `1`, `2`, `Esc`.
- **Kreuzungspanel:** fünf Optionen mit Restbestand und eine kleine Skizze mit antippbaren Armen. Bei Stopp schaltet ein Arm das Schild um, bei Vorfahrt wählt man zwei Arme. Bei der Ampel gibt es zwei Regler von 2 bis 12 s.
- **Strasse antippen** ruft `cycleOneWay` auf. Im **Strassenmodus** zieht man von Feld zu Feld, Antippen eines eigenen Stücks entfernt es.
- **Dialoge:** Start mit drei kurzen Hinweisen, Belohnungswahl mit zwei Karten, Spielende mit Punkten, Bestwert und «Nochmals spielen».
- Pointer Events für Maus und Touch, `touch-action: none` auf dem Canvas, Bedienflächen mindestens 44 px.
- Texte: `noStock` «Davon hast du gerade keine mehr.», `unreachable` «So käme nicht mehr jedes Auto ans Ziel und zurück.», `occupied` «Hier fährt gerade ein Auto.», `blocked` «Hier kann keine Strasse hin.», `notYours` «Nur eigene Strassenstücke lassen sich entfernen.», `notJunction` «Das geht nur an Kreuzungen.», `badArms` «Diese Auswahl passt nicht zur Kreuzung.», `notNow` «Das geht gerade nicht.»

- [ ] **Step 1:** Fehlschlagende Tests:
  - `hitTest`: Kreuzung vor Strasse, Gebäude und leeres Feld ergeben `none`.
  - `Highscore`: gesperrter `localStorage` und Wert `"abc"` ergeben 0, tieferer Wert überschreibt nicht.
  - `Panel setzt Ampel`: Klick ruft `setControl` mit `kind: 'signal'` auf. Ohne Vorrat ist die Option deaktiviert.
  - `Belohnung bucht einmal` bei schnellem Doppelklick.
  - `Ablehnung zeigt Text` für jeden `Reason`.
  - `Umbauen in der Pause`: `setControl` wirkt bei `speed 0`.
- [ ] **Step 2:** Tests rot, implementieren, Tests grün.
- [ ] **Step 3:** Im Browser mit Maus und in Handygrösse eine Runde bis zur zweiten Woche spielen. Jede Regel einmal setzen und entfernen.
- [ ] **Step 4:** Commit `feat: add controls, panels and dialogs`

### Task 9: Balance und Abschluss

**Files:** Create `tests/balance.test.ts`, `tests/helpers/autoPlayer.ts`; Modify `src/sim/config.ts`, `README.md`

**Interfaces:** Consumes `Game`. Produces `autoPlay(game: Game): void`: Alle 5 s bekommt die Kreuzung mit der höchsten summierten Wartezeit das beste vorhandene Element in der Reihenfolge Ampel, Kreisel, Vorfahrt. Bei Belohnungen gewinnt das Paket mit mehr Ampeln und Kreiseln, sonst das erste.

- [ ] **Step 1:** Tests schreiben, 10 feste Startwerte, höchstens 20 Spielminuten:
  - `Regeln lohnen sich`: Median der Überlebenszeit mit `autoPlay` ist mindestens 1.3-mal so lang wie ohne Eingriffe.
  - `Einstieg ist fair`: Ohne Eingriffe endet kein Spiel vor 2 Minuten.
  - `Ohne Eingriffe verliert man`: Jedes Spiel endet innerhalb von 20 Minuten.
  - `200 Autos` direkt über `Traffic` in einer gewachsenen Stadt: 60 Spielsekunden rechnen in unter 6 s.
- [ ] **Step 2:** `npm test -- balance`. Nur Werte in `config.ts` anpassen, bis alles grün ist. Die Grenzwerte im Test bleiben.
- [ ] **Step 3:** Bildrate im Browser bei 200 Autos messen, über `?stress=200` in `src/main.ts`, nur aktiv bei `import.meta.env.DEV`. Erwartet: mindestens 55 Bilder/s.
- [ ] **Step 4:** README auf Deutsch: Spielidee, Bedienung, `npm install`, `npm run dev`, `npm test`, `npm run build`.
- [ ] **Step 5:** `npm run build && npx vite preview`. Erwartet: Das Spiel läuft aus `dist/`.
- [ ] **Step 6:** Commit `feat: balance game and document it`
