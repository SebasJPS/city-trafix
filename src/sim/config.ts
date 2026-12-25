export const GRID_W = 32;
export const GRID_H = 20;
/** Fester Zeitschritt in Sekunden. */
export const DT = 1 / 30;

/** Tempo in Feldern pro Sekunde. */
export const CAR_SPEED = 2.0;
/** Tempo auf Hauptstrassen */
export const WIDE_SPEED = 2.5;
export const RIGHT_OF_WAY_SPEED = 0.45;
/** Mit Stoppschildern ist klar, wer fährt, darum geht es zügiger als bei rechts vor links. */
export const STOP_SPEED = 1;
export const PRIORITY_SPEED = 1.2;
export const ROUNDABOUT_SPEED = 1.2;
/** Räumzeit zwischen zwei Ampelphasen in Sekunden. */
export const SIGNAL_CLEAR = 0.5;
/** So lange bleibt eine Ampel mindestens grün, auch wenn niemand kommt. */
export const GREEN_HOLD = 1;
/** Mindesthalt am Stoppschild in Sekunden. */
export const STOP_HOLD = 0.5;

/** Masse in Feldern, Beschleunigungen in Feldern/s². */
export const CAR_LEN = 0.22;
export const GAP = 0.08;
/**
 * Abstand der Haltelinie von der Kreuzungsmitte. Zwei wartende Autos müssen auf ein Feld
 * zwischen zwei Kreuzungen passen: 1 - 2 * JUNCTION_R >= 2 * CAR_LEN + GAP.
 */
export const JUNCTION_R = 0.235;
/** Haltelinie vor einer breiten Querstrasse, deren äussere Spur weiter aussen liegt. */
export const WIDE_JUNCTION_R = 0.42;
/** Breite Kreuzungen sind länger, darum fährt man zügiger darüber. */
export const WIDE_JUNCTION_PACE = WIDE_JUNCTION_R / JUNCTION_R;
export const ACCEL = 4;
export const BRAKE = 6;
/** So nah an der Haltelinie zählt ein Auto als Anwärter auf die Kreuzung. */
export const APPROACH = 0.415;
/** Nach so vielen Sekunden Warten sucht ein Auto einen anderen Weg. */
export const REROUTE_AFTER = 12;
/** Nach so vielen Sekunden Stillstand wird geprüft, ob sich Autos im Kreis blockieren. */
export const RING_AFTER = 8;
/** Zusatzkosten der Wegsuche pro Auto auf einer Spur. */
export const JAM_COST = 0.5;

/** Startring in der Mitte, Eckfelder einschliesslich. */
export const START_RING = { x0: 13, y0: 8, x1: 18, y1: 11 };
export const STREET_ATTEMPTS = 60;
/** Kleinster Abstand zweier Kreuzungen in Feldern. */
export const JUNCTION_SPACING = 2;
/** Längste gerade Verbindung zwischen zwei Strassen. */
export const MAX_STREET_RUN = 10;
/** Kürzere neue Strassen gäben zu enge Häuserblöcke. */
export const MIN_NEW_STREET = 3;
/** So oft wird eine neue Strasse breit, wenn sie an eine breite anschliesst. */
export const WIDE_SHARE = 0.35;
export const DEST_SPACING = 6;
/** Häuser stehen nicht direkt neben ihrem Ziel. */
export const HOUSE_DEST_SPACING = 4;

// --- Balance ---

export const WEEK_S = 60;
export const START_INVENTORY = { stop: 4, priority: 2, signal: 1, roundabout: 0, oneWay: 3, road: 0, widen: 0, patrol: 1 };
/** Belohnungspakete, das erste ist in Woche 1 immer dabei. */
export const REWARDS = [
  { signal: 2 },
  { roundabout: 1, road: 3 },
  { oneWay: 4, stop: 2 },
  { priority: 3, stop: 2 },
  { road: 5, oneWay: 2 },
  { widen: 2 },
  { patrol: 1, stop: 2 },
];
/** Nach so vielen Wochen ist die Stadt geschafft. */
export const GOAL_WEEKS = 8;
/** So viele geschaffte Aufträge braucht es bis dahin für einen Stern, möglich ist einer weniger als Wochen. */
export const STAR_ORDERS = 6;

/** Wochenauftrag: so viele Wartende an allen Zielen erlaubt er mindestens, später einen weniger als Wochen. */
export const CALM_ALL_MIN = 3;
/** So lange darf ein Auto in einem Auftrag höchstens stehen, vor und ab Woche 6. */
export const PATIENCE_S = [4, 6] as const;
/** Lohn für einen geschafften Auftrag */
export const ORDER_BONUS = [{ signal: 1 }, { roundabout: 1 }, { priority: 2 }, { oneWay: 2 }, { widen: 1 }, { road: 3 }];

/** Eine zweite Streife gibt es ab dieser Woche, mehr als so viele nie. */
export const PATROL_FROM_WEEK = 3;
export const PATROL_MAX = 2;
export const GREEN_MIN = 2;
export const GREEN_MAX = 12;

/** Sekunden zwischen zwei Gebäuden, sinkt bis Woche `RAMP_WEEKS` vom ersten zum zweiten Wert. */
export const BUILDING_EVERY = [4.5, 2.5] as const;
export const RAMP_WEEKS = 8;
/** Farben mit weniger Häusern pro Ziel bekommen sofort Nachschub. */
export const MIN_HOUSES_PER_DEST = 2;
/** Sekunden zwischen zwei Fahrtwünschen eines Ziels, sinkt mit seinem Alter bis `PIN_RAMP_S`. */
export const PIN_EVERY = [5, 3] as const;
export const PIN_RAMP_S = 90;
/** Um diesen Anteil nehmen die Fahrtwünsche jede Woche zusätzlich zu. */
export const PIN_GROWTH = 0.08;
export const STREET_EVERY = 28;
export const GROWTH_RETRY = 1;
/** Ab so vielen Häusern pro Ziel bekommt eine Farbe ein weiteres Ziel. */
export const HOUSES_PER_DEST = 4;

/** Baufläche in Woche 1, sie erreicht in Woche `AREA_WEEKS` das ganze Raster. */
export const START_AREA = { x0: 8, y0: 5, x1: 23, y1: 14 };
export const AREA_WEEKS = 6;

export const CARS_PER_HOUSE = 4;
/** Aufenthalt am Ziel in Sekunden. */
export const STAY_S = 1;
/** Mehr Fahrtwünsche als hier lassen den Überlauf steigen. */
export const PIN_LIMIT = 10;
export const OVERFLOW_S = 30;
/** So lange dauert es, bis ein voller Überlauf wieder leer ist. */
export const RECOVER_S = 60;
/** So oft werden freie Autos gesucht. */
export const DISPATCH_EVERY = 0.2;

// --- Polizei und Unfälle ---

/** Einsatz und Pause einer Streife in Sekunden */
export const POLICE_S = 30;
export const POLICE_REST_S = 40;
/** So lange winkt sie mindestens dieselbe Kolonne. */
export const POLICE_HOLD = 3;
/** So viel schneller räumt sie einen Unfall. */
export const POLICE_CLEARS = 3;
export const ACCIDENT_S = 20;
/** So lange steht das Warnzeichen mindestens vor einem Unfall. */
export const ACCIDENT_NOTICE = 12;
/** Risiko pro Begegnung zweier Autos, deren Wege sich kreuzen, ohne Regel. */
export const RISK_PER_MEETING = 0.12;
/** Um so viel sinkt das Risiko pro Sekunde. */
export const RISK_DECAY = 0.014;
/** Ab hier warnt die Kreuzung, erst darunter verschwindet das Zeichen wieder. */
export const RISK_WARN = 0.5;
export const RISK_WARN_ENDS = 0.4;
/** Anteil am Risiko einer Kreuzung ohne Regel */
export const RISK_SHARE = { plain: 1, stop: 0.15, priority: 0.1, signal: 0.05, roundabout: 0.05 };
