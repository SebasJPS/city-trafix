import { type Entry, type Leaderboard, rankOf } from './leaderboard';
import type { OnlineLeaderboard } from './online';

export interface Loaded {
  /** Liste von allen, null ohne Verbindung */
  online: Entry[] | null;
  /** Liste dieses Geräts */
  local: Entry[];
  /** Gesetzt, wenn es hier gar keine gemeinsame Liste gibt */
  localOnly?: true;
}

export type Entered =
  | { ok: false; message: string }
  /** `rank`: Platz des neuen Eintrags in `entries` */
  | { ok: true; entries: Entry[]; rank: number | null; note: string };

const NAME_TAKEN = 'Der Name ist schon vergeben. Wähle einen anderen.';
const NOTE = {
  offline: 'Keine Verbindung: Der Eintrag steht nur auf diesem Gerät.',
  refused: 'Der Server hat den Eintrag nicht angenommen. Er steht nur auf diesem Gerät.',
};

/** Lokale und gemeinsame Bestenliste einer Stufe. */
export class Boards {
  private online: Entry[] | null = null;

  constructor(
    private readonly here: Leaderboard,
    /** null ohne Server für die gemeinsame Liste */
    private readonly shared: OnlineLeaderboard | null,
  ) {}

  async load(): Promise<Loaded> {
    if (!this.shared) return { online: null, local: await this.here.list(), localOnly: true };
    const [online, local] = await Promise.all([this.shared.list(), this.here.list()]);
    this.online = online;
    return { online, local };
  }

  /** Trägt lokal ein und, wenn es für die gemeinsame Liste reicht, auch dort. */
  async enter(name: string, score: number, week: number): Promise<Entered> {
    let note = this.online || !this.shared ? '' : NOTE.offline;
    if (this.shared && this.online && rankOf(this.online, score) !== null) {
      const sent = await this.shared.add(name, score, week);
      if (sent.ok) {
        await this.enterHere(name, score, week);
        return { ok: true, entries: sent.entries, rank: sent.rank, note };
      }
      if (sent.reason === 'nameTaken') return { ok: false, message: NAME_TAKEN };
      note = NOTE[sent.reason];
    }
    return { ok: true, ...(await this.enterHere(name, score, week)), note };
  }

  private async enterHere(name: string, score: number, week: number): Promise<{ entries: Entry[]; rank: number | null }> {
    const rank = rankOf(await this.here.list(), score);
    return { rank, entries: await this.here.add({ name, score, week, at: Date.now() }) };
  }
}
