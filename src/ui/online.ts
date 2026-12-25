import type { Level } from '../sim/types';
import { type Entry, parseEntries } from './leaderboard';
import { read, write } from './storage';

export type Sent =
  | { ok: true; entries: Entry[]; rank: number | null }
  | { ok: false; reason: 'nameTaken' | 'refused' | 'offline' };

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Liegt auf dem Webspace neben dem Spiel, siehe public/api. */
const API_URL = 'api/leaderboard.php';
const TIMEOUT_MS = 5000;
const DEVICE_KEY = 'city-trafix.device';

/** Gemeinsame Liste einer Stufe. Ohne Server, etwa beim Entwickeln, bleibt es bei der lokalen. */
export class OnlineLeaderboard {
  constructor(
    private readonly level: Level,
    private readonly url = API_URL,
    private readonly fetcher: Fetch = (url, init) => fetch(url, init),
  ) {}

  /** Beste zuerst, null ohne Verbindung */
  async list(): Promise<Entry[] | null> {
    const answer = await this.call(`${this.url}?level=${this.level}`);
    return answer?.status === 200 ? parseEntries(answer.body.entries) : null;
  }

  async add(name: string, score: number, week: number): Promise<Sent> {
    const answer = await this.call(this.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: this.level, name, score, week, device: deviceId() }),
    });
    const entries = answer && parseEntries(answer.body.entries);
    if (entries && (answer.status === 200 || answer.status === 201)) {
      const { rank } = answer.body;
      return { ok: true, entries, rank: Number.isSafeInteger(rank) ? (rank as number) : null };
    }
    if (answer?.status === 409) return { ok: false, reason: 'nameTaken' };
    return { ok: false, reason: answer && answer.status < 500 ? 'refused' : 'offline' };
  }

  /** null, wenn keine brauchbare Antwort kommt */
  private async call(url: string, init: RequestInit = {}): Promise<{ status: number; body: Record<string, unknown> } | null> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const res = await this.fetcher(url, { ...init, signal: abort.signal });
      const body: unknown = await res.json();
      return typeof body === 'object' && body !== null ? { status: res.status, body: body as Record<string, unknown> } : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

let device: string | null = null;

/** Zufällige geheime Kennung, damit niemand anderes unter dem eigenen Namen einträgt. */
function deviceId(): string {
  const known = read(DEVICE_KEY) ?? device ?? '';
  if (/^[0-9a-f]{32}$/.test(known)) return known;
  device = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  write(DEVICE_KEY, device);
  return device;
}
