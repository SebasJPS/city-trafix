import { GOAL_WEEKS, STAR_ORDERS } from '../sim/config';
import type { Reason } from '../sim/game';
import type { OrderGoal } from '../sim/orders';
import type { Item } from '../sim/rewards';
import type { Color, Level } from '../sim/types';
import { read, write } from './storage';

export type Lang = 'de' | 'en';
export type OptionId = 'plain' | 'stop' | 'priority' | 'signal' | 'roundabout';

interface Texts {
  /** Für Datumsangaben und das Dokument */
  locale: string;
  map: string;
  reason: Record<Reason, string>;
  /** Einzahl und Mehrzahl */
  item: Record<Item, [string, string]>;
  level: Record<Level, string>;
  levelText: Record<Level, string>;
  close: string;
  start: {
    intro: string;
    junction: string;
    street: string;
    goals: string;
    patrol: string;
  };
  hint: { warning: string; accident: string; missed: string };
  tool: { road: string; widen: string };
  toolHint: { road: string; widen: string };
  hud: {
    score: string;
    best: string;
    week(week: number, level: Level): string;
    speed: string;
    pause: string;
    pauseKey: string;
    normal: string;
    fast: string;
    overview: string;
  };
  panel: {
    label: string;
    option: Record<OptionId, { label: string; hint: string }>;
    /** Richtungen, wie sie in der schrägen Stadt auf dem Bildschirm liegen */
    arms: readonly [string, string, string, string];
    axes: readonly [string, string];
    accident(seconds: number): string;
    danger: string;
    patrolHere(seconds: number): string;
    patrolIdle: string;
    patrolSend: string;
    patrolReady(seconds: number): string;
  };
  reward: { title(week: number): string; question: string };
  goal: {
    title: string;
    text: string;
    stars(count: number): string;
    done: string;
    neverFull: string;
    orders(count: number): string;
    more: string;
    stop: string;
    /** Bei einer Partie, die nach dem Ziel freiwillig endet */
    stopped: string;
  };
  order: {
    place: Record<Color, string>;
    text(goal: OrderGoal, place: string): string;
    next: string;
    done: string;
    failed: string;
    missed: string;
    bonus: string;
  };
  over: {
    title: string;
    text(week: number): string;
    /** Folgt auf die Zahl */
    trips: string;
    record: string;
    best(score: number): string;
    again: string;
    change: string;
    rank(rank: number, where: 'all' | 'here' | null): string;
    enter: string;
    public: string;
  };
  board: {
    title: string;
    loading: string;
    level: string;
    whose: string;
    all: string;
    here: string;
    offline: string;
    empty: string;
    columns: readonly [string, string, string, string, string];
    earlier: string;
    nameTaken: string;
    savedOffline: string;
    refused: string;
  };
}

const de: Texts = {
  locale: 'de-CH',
  map: 'Stadtplan',
  reason: {
    noStock: 'Davon hast du gerade keine mehr.',
    notJunction: 'Das geht nur an Kreuzungen.',
    badArms: 'Diese Auswahl passt nicht zur Kreuzung.',
    unreachable: 'So käme nicht mehr jedes Auto ans Ziel und zurück.',
    blocked: 'Hier kann keine Strasse hin.',
    occupied: 'Hier fährt gerade ein Auto.',
    notYours: 'Nur eigene Strassenstücke lassen sich entfernen.',
    alreadyWide: 'Diese Strasse ist schon breit.',
    tooTight: 'Hier ist zu wenig Platz zwischen den Kreuzungen.',
    noPatrol: 'Gerade ist keine Streife bereit.',
    alreadyThere: 'Hier ist schon eine Streife.',
    selfRegulated: 'Im Kreisel gibt es für eine Streife nichts zu regeln.',
    notNow: 'Das geht gerade nicht.',
  },
  item: {
    stop: ['Stoppschild', 'Stoppschilder'],
    priority: ['Vorfahrt', 'Vorfahrten'],
    signal: ['Ampel', 'Ampeln'],
    roundabout: ['Kreisel', 'Kreisel'],
    oneWay: ['Einbahn', 'Einbahnen'],
    road: ['Strassenstück', 'Strassenstücke'],
    widen: ['Strassenausbau', 'Strassenausbauten'],
    patrol: ['Streife', 'Streifen'],
  },
  level: { normal: 'Normal', rushhour: 'Rushhour' },
  levelText: {
    normal: 'Regle den wachsenden Verkehr.',
    rushhour: 'Dazu kracht es an Kreuzungen ohne klare Regel.',
  },
  close: 'Schliessen',
  start: {
    intro: `Die Stadt wächst von selbst. Bring sie ${GOAL_WEEKS} Wochen lang ohne Kollaps durch den Verkehr und hol dir drei Sterne.`,
    junction: '<b>Tippe auf eine Kreuzung</b> und wähle Stopp, Vorfahrt, Ampel oder Kreisel.',
    street: '<b>Tippe auf eine Strasse</b>, um sie zur Einbahn zu machen. Nochmals tippen dreht sie um.',
    goals: '<b>Behalte die Ziele im Blick.</b> Ist eine Warteleiste zu lange voll, ist das Spiel vorbei.',
    patrol: '<b>Schick deine Streife</b> an eine Kreuzung. Sie winkt eine Weile die längste Kolonne durch.',
  },
  hint: {
    warning: 'Warnzeichen: hier kracht es bald. Eine feste Regel oder eine Streife hilft.',
    accident: 'Unfall! Tippe auf die Kreuzung und schick eine Streife, sie räumt schneller.',
    missed: 'Auftrag verpasst. Nächste Woche gibt es einen neuen.',
  },
  tool: { road: 'Strassen bauen', widen: 'Strasse verbreitern' },
  toolHint: {
    road: 'Ziehe von einer Strasse aus. Tippe auf ein eigenes Stück, um es zu entfernen.',
    widen: 'Tippe auf eine Strasse, um sie bis zur nächsten Kreuzung zu verbreitern.',
  },
  hud: {
    score: 'Fahrten',
    best: 'Bestwert',
    week: (week, level) => `${level === 'rushhour' ? 'Rushhour, ' : ''}Woche ${week}${week <= GOAL_WEEKS ? ` von ${GOAL_WEEKS}` : ''}`,
    speed: 'Tempo',
    pause: 'Pause',
    pauseKey: 'Leertaste',
    normal: 'Normal',
    fast: 'Schnell',
    overview: 'Ganze Stadt',
  },
  panel: {
    label: 'Regel für diese Kreuzung',
    option: {
      plain: { label: 'Rechts vor links', hint: 'Gratis, stockt aber bei viel Verkehr.' },
      stop: { label: 'Stopp', hint: 'Tippe auf die Arme, die anhalten sollen.' },
      priority: { label: 'Vorfahrt', hint: 'Tippe auf einen Arm, um ihm Vorfahrt zu geben.' },
      signal: { label: 'Ampel', hint: 'Mehr Grün für die Richtung mit mehr Verkehr. Leeres Grün endet früher.' },
      roundabout: { label: 'Kreisel', hint: 'Gut, wenn aus allen Richtungen ähnlich viel kommt.' },
    },
    arms: ['oben rechts', 'unten rechts', 'unten links', 'oben links'],
    axes: ['Grün oben rechts und unten links', 'Grün oben links und unten rechts'],
    accident: (s) => `Unfall! Ohne Streife in ${s} s geräumt.`,
    danger: 'Unfallgefahr! Eine feste Regel senkt das Risiko.',
    patrolHere: (s) => `Streife hier, noch ${s} s`,
    patrolIdle: 'Kreisel braucht keine Streife',
    patrolSend: 'Streife schicken',
    patrolReady: (s) => `Streife bereit in ${s} s`,
  },
  reward: { title: (week) => `Woche ${week} geschafft`, question: 'Was brauchst du als Nächstes?' },
  goal: {
    title: 'Stadt geschafft',
    text: `Du hast den Verkehr ${GOAL_WEEKS} Wochen lang im Griff gehabt.`,
    stars: (count) => `${count} von 3 Sternen`,
    done: `${GOAL_WEEKS} Wochen durchgehalten`,
    neverFull: 'Nie eine überfüllte Warteleiste',
    orders: (count) => `${count} von ${STAR_ORDERS} Aufträgen erfüllt`,
    more: 'Endlos weiterspielen',
    stop: 'Partie beenden',
    stopped: 'Schön geregelt! Deine Fahrten zählen für die Bestenliste.',
  },
  order: {
    place: { red: 'Café', blue: 'Bad', yellow: 'Schule', green: 'Park', purple: 'Kino' },
    text: (goal, place) => {
      switch (goal.kind) {
        case 'calm':
          return `${place}: nie mehr als ${goal.limit} Wartende`;
        case 'calmAll':
          return `Nirgends mehr als ${goal.limit} Wartende`;
        case 'patience':
          return `Kein Auto steht länger als ${goal.limit} s`;
        case 'noPatrol':
          return 'Keine Streife schicken';
        case 'noAccident':
          return 'Kein Unfall';
      }
    },
    next: 'Auftrag für nächste Woche',
    done: 'Auftrag geschafft',
    failed: 'Auftrag verpasst',
    missed: 'verpasst',
    bonus: 'Lohn',
  },
  over: {
    title: 'Verkehrskollaps',
    text: (week) => `An einem Ziel haben zu viele Fahrten zu lange gewartet. Du bist bis Woche ${week} gekommen.`,
    trips: 'Fahrten',
    record: 'Neuer Bestwert!',
    best: (score) => `Bestwert: ${score}`,
    again: 'Nochmals spielen',
    change: 'Stufe wechseln',
    rank: (rank, where) =>
      `Platz ${rank}${where === 'all' ? ' von allen' : where === 'here' ? ' auf diesem Gerät' : ''}! Wie heisst du?`,
    enter: 'Eintragen',
    public: 'Name, Fahrten, Woche und Datum sind für alle sichtbar.',
  },
  board: {
    title: 'Bestenliste',
    loading: 'Bestenliste wird geladen …',
    level: 'Stufe',
    whose: 'Wessen Partien',
    all: 'Alle',
    here: 'Dieses Gerät',
    offline: 'Keine Verbindung zur gemeinsamen Liste. Hier stehen die Partien auf diesem Gerät.',
    empty: 'Noch keine Einträge. Spiel eine Partie zu Ende, um hier zu stehen.',
    columns: ['Rang', 'Name', 'Fahrten', 'Woche', 'Datum'],
    earlier: 'Bisher',
    nameTaken: 'Der Name ist schon vergeben. Wähle einen anderen.',
    savedOffline: 'Keine Verbindung: Der Eintrag steht nur auf diesem Gerät.',
    refused: 'Der Server hat den Eintrag nicht angenommen. Er steht nur auf diesem Gerät.',
  },
};

const en: Texts = {
  locale: 'en-GB',
  map: 'City map',
  reason: {
    noStock: 'You have none of these left right now.',
    notJunction: 'That only works at junctions.',
    badArms: 'That choice does not fit this junction.',
    unreachable: 'Some cars could no longer reach their destination and get back.',
    blocked: 'No road can go here.',
    occupied: 'A car is driving here right now.',
    notYours: 'You can only remove road pieces you built yourself.',
    alreadyWide: 'This road is already wide.',
    tooTight: 'There is too little space between the junctions here.',
    noPatrol: 'No patrol is ready right now.',
    alreadyThere: 'A patrol is already here.',
    selfRegulated: 'A patrol has nothing to direct at a roundabout.',
    notNow: 'That is not possible right now.',
  },
  item: {
    stop: ['stop sign', 'stop signs'],
    priority: ['priority road', 'priority roads'],
    signal: ['traffic light', 'traffic lights'],
    roundabout: ['roundabout', 'roundabouts'],
    oneWay: ['one-way street', 'one-way streets'],
    road: ['road piece', 'road pieces'],
    widen: ['road widening', 'road widenings'],
    patrol: ['patrol', 'patrols'],
  },
  level: { normal: 'Normal', rushhour: 'Rush hour' },
  levelText: {
    normal: 'Control the growing traffic.',
    rushhour: 'On top of that, cars crash at junctions without a clear rule.',
  },
  close: 'Close',
  start: {
    intro: `The city grows by itself. Keep its traffic from collapsing for ${GOAL_WEEKS} weeks and earn three stars.`,
    junction: '<b>Tap a junction</b> and choose a stop sign, priority road, traffic light or roundabout.',
    street: '<b>Tap a street</b> to make it one-way. Tap again to reverse it.',
    goals: '<b>Keep an eye on the destinations.</b> If a waiting bar stays full for too long, the game is over.',
    patrol: '<b>Send your patrol</b> to a junction. For a while it waves the longest queue through.',
  },
  hint: {
    warning: 'Warning sign: a crash is coming here. A clear rule or a patrol helps.',
    accident: 'Accident! Tap the junction and send a patrol, it clears the road faster.',
    missed: 'Task missed. There is a new one next week.',
  },
  tool: { road: 'Build roads', widen: 'Widen a road' },
  toolHint: {
    road: 'Drag starting from a road. Tap a piece you built to remove it.',
    widen: 'Tap a road to widen it up to the next junction.',
  },
  hud: {
    score: 'Trips',
    best: 'Best',
    week: (week, level) =>
      `${level === 'rushhour' ? 'Rush hour, week' : 'Week'} ${week}${week <= GOAL_WEEKS ? ` of ${GOAL_WEEKS}` : ''}`,
    speed: 'Speed',
    pause: 'Pause',
    pauseKey: 'Space',
    normal: 'Normal',
    fast: 'Fast',
    overview: 'Whole city',
  },
  panel: {
    label: 'Rule for this junction',
    option: {
      plain: { label: 'Yield to the right', hint: 'Free, but jams in heavy traffic.' },
      stop: { label: 'Stop sign', hint: 'Tap the arms that should stop.' },
      priority: { label: 'Priority road', hint: 'Tap an arm to give it priority.' },
      signal: { label: 'Traffic light', hint: 'More green for the direction with more traffic. Unused green ends early.' },
      roundabout: { label: 'Roundabout', hint: 'Good when traffic is similar from all directions.' },
    },
    arms: ['top right', 'bottom right', 'bottom left', 'top left'],
    axes: ['Green top right and bottom left', 'Green top left and bottom right'],
    accident: (s) => `Accident! Cleared in ${s} s without a patrol.`,
    danger: 'Risk of a crash! A clear rule lowers it.',
    patrolHere: (s) => `Patrol here, ${s} s left`,
    patrolIdle: 'A roundabout needs no patrol',
    patrolSend: 'Send patrol',
    patrolReady: (s) => `Patrol ready in ${s} s`,
  },
  reward: { title: (week) => `Week ${week} complete`, question: 'What do you need next?' },
  goal: {
    title: 'City complete',
    text: `You kept the traffic under control for ${GOAL_WEEKS} weeks.`,
    stars: (count) => `${count} of 3 stars`,
    done: `Lasted ${GOAL_WEEKS} weeks`,
    neverFull: 'Never an overfull waiting bar',
    orders: (count) => `${count} of ${STAR_ORDERS} tasks completed`,
    more: 'Keep playing endlessly',
    stop: 'End game',
    stopped: 'Well directed! Your trips count for the leaderboard.',
  },
  order: {
    place: { red: 'Café', blue: 'Pool', yellow: 'School', green: 'Park', purple: 'Cinema' },
    text: (goal, place) => {
      switch (goal.kind) {
        case 'calm':
          return `${place}: never more than ${goal.limit} waiting`;
        case 'calmAll':
          return `Nowhere more than ${goal.limit} waiting`;
        case 'patience':
          return `No car stands for more than ${goal.limit} s`;
        case 'noPatrol':
          return 'Send no patrol';
        case 'noAccident':
          return 'No accident';
      }
    },
    next: 'Task for next week',
    done: 'Task complete',
    failed: 'Task missed',
    missed: 'missed',
    bonus: 'Reward',
  },
  over: {
    title: 'Gridlock',
    text: (week) => `Too many trips waited too long at one destination. You made it to week ${week}.`,
    trips: 'trips',
    record: 'New best score!',
    best: (score) => `Best: ${score}`,
    again: 'Play again',
    change: 'Change level',
    rank: (rank, where) =>
      `Rank ${rank}${where === 'all' ? ' overall' : where === 'here' ? ' on this device' : ''}! What is your name?`,
    enter: 'Submit',
    public: 'Name, trips, week and date are visible to everyone.',
  },
  board: {
    title: 'Leaderboard',
    loading: 'Loading leaderboard …',
    level: 'Level',
    whose: 'Whose games',
    all: 'Everyone',
    here: 'This device',
    offline: 'No connection to the shared leaderboard. These are the games on this device.',
    empty: 'No entries yet. Finish a game to appear here.',
    columns: ['Rank', 'Name', 'Trips', 'Week', 'Date'],
    earlier: 'Earlier',
    nameTaken: 'That name is already taken. Choose another one.',
    savedOffline: 'No connection: the entry is only saved on this device.',
    refused: 'The server did not accept the entry. It is only saved on this device.',
  },
};

const TEXTS: Record<Lang, Texts> = { de, en };

let current: Lang = 'de';

export const lang = (): Lang => current;
export const setLang = (l: Lang): void => void (current = l);

const LANG_KEY = 'city-trafix.lang';
const isLang = (l: string | null | undefined): l is Lang => l === 'de' || l === 'en';

/** `?lang=` in der Adresse gilt ab dann immer, sonst entscheidet der Browser. Wer weder Deutsch noch Englisch hat, bekommt Englisch. */
export function chooseLang(search: string, languages: readonly string[]): Lang {
  const wanted = new URLSearchParams(search).get('lang');
  if (isLang(wanted)) {
    write(LANG_KEY, wanted);
    return wanted;
  }
  const stored = read(LANG_KEY);
  return isLang(stored) ? stored : (languages.map((l) => l.slice(0, 2).toLowerCase()).find(isLang) ?? 'en');
}

/** Texte der gewählten Sprache. Erst beim Anzeigen abrufen, nicht beim Laden des Moduls. */
export const t = (): Texts => TEXTS[current];

/** Auftrag als Satz, mit dem Namen des Ziels */
export const orderText = (goal: OrderGoal): string =>
  t().order.text(goal, goal.kind === 'calm' ? t().order.place[goal.color] : '');
