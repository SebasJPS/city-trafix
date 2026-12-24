export const GRID_W = 32;
export const GRID_H = 20;
/** Fester Zeitschritt in Sekunden. */
export const DT = 1 / 30;

/** Tempo in Feldern pro Sekunde. */
export const CAR_SPEED = 2.0;
export const RIGHT_OF_WAY_SPEED = 1.0;
export const ROUNDABOUT_SPEED = 1.2;
/** Räumzeit zwischen zwei Ampelphasen in Sekunden. */
export const SIGNAL_CLEAR = 1;
/** Mindesthalt am Stoppschild in Sekunden. */
export const STOP_HOLD = 0.5;

/** Masse in Feldern, Beschleunigungen in Feldern/s². */
export const CAR_LEN = 0.22;
export const GAP = 0.08;
/** Abstand der Haltelinie von der Kreuzungsmitte. */
export const JUNCTION_R = 0.25;
export const ACCEL = 4;
export const BRAKE = 6;
/** Ab hier zählt ein Auto als Anwärter auf die Kreuzung. */
export const APPROACH_POS = 0.35;
/** Nach so vielen Sekunden Warten sucht ein Auto einen anderen Weg. */
export const REROUTE_AFTER = 12;
/** Zusatzkosten der Wegsuche pro Auto auf einer Spur. */
export const JAM_COST = 0.5;
