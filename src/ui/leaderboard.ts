import type { Level } from '../sim/types';
import { loadHighscore } from './highscore';

export interface Entry {
  name: string;
  score: number;
  /** null bei einem Bestwert aus der Zeit vor der Liste */
  week: number | null;
  /** Zeitpunkt in Millisekunden */
  at: number | null;
}

export interface Leaderboard {
  /** Beste zuerst */
  list(): Promise<Entry[]>;
  /** Trägt eine Partie ein und gibt die neue Liste zurück. */
  add(entry: Entry): Promise<Entry[]>;
}

export const BOARD_SIZE = 10;
export const NAME_MAX = 16;

const BOARD_KEY = 'city-trafix.leaderboard';
const NAME_KEY = 'city-trafix.name';

/** Platz, den eine neue Partie bekäme, null ausserhalb der Liste. */
export function rankOf(entries: readonly Entry[], score: number): number | null {
  const rank = entries.filter((e) => e.score >= score).length + 1;
  return score > 0 && rank <= BOARD_SIZE ? rank : null;
}

/** Ohne unsichtbare Zeichen. Gleiche Regeln wie cleanName auf dem Server. */
export const cleanName = (raw: string): string =>
  [...raw.replace(/\s+/g, ' ').replace(/\p{C}+/gu, '').trim()].slice(0, NAME_MAX).join('').trim();

export const loadName = (): string => cleanName(read(NAME_KEY) ?? '');
export const saveName = (name: string): void => write(NAME_KEY, cleanName(name));

/** Liste einer Stufe in diesem Browser. */
export class LocalLeaderboard implements Leaderboard {
  private readonly key: string;

  /** Übernimmt den Bestwert aus der Zeit vor der Liste, bevor die nächste Partie ihn ändert. */
  constructor(level: Level = 'normal') {
    this.key = `${BOARD_KEY}.${level}`;
    if (read(this.key) !== null) return;
    const score = loadHighscore(level);
    const entries: Entry[] = score > 0 ? [{ name: 'Bisher', score, week: null, at: null }] : [];
    write(this.key, JSON.stringify(entries));
  }

  async list(): Promise<Entry[]> {
    return parse(read(this.key) ?? '[]');
  }

  async add(entry: Entry): Promise<Entry[]> {
    const entries = ranked([...(await this.list()), entry]);
    write(this.key, JSON.stringify(entries));
    return entries;
  }
}

/** Die Sortierung ist stabil: bei gleicher Punktzahl bleibt der frühere Eintrag vorn. */
const ranked = (entries: Entry[]): Entry[] =>
  entries.sort((a, b) => b.score - a.score).slice(0, BOARD_SIZE);

function parse(json: string): Entry[] {
  try {
    return parseEntries(JSON.parse(json)) ?? [];
  } catch {
    return [];
  }
}

/** Gültige Einträge, null wenn es keine Liste ist. */
export function parseEntries(data: unknown): Entry[] | null {
  return Array.isArray(data) ? ranked(data.filter(isEntry)) : null;
}

function isEntry(x: unknown): x is Entry {
  const e = x as Partial<Entry> | null;
  const count = (v: unknown) => v === null || Number.isSafeInteger(v);
  return (
    typeof e?.name === 'string' &&
    e.name !== '' &&
    Number.isSafeInteger(e.score) &&
    e.score! > 0 &&
    count(e.week) &&
    count(e.at)
  );
}

export function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Privater Modus oder gesperrter Speicher: das Spiel läuft ohne Liste weiter.
  }
}
