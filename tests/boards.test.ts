// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Boards } from '../src/ui/boards';
import { type Entry, LocalLeaderboard } from '../src/ui/leaderboard';
import { OnlineLeaderboard } from '../src/ui/online';

const entry = (name: string, score: number, week: number | null = 3): Entry => ({ name, score, week, at: 1000 });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const setup = (fetcher: Fetch) => {
  const local = new LocalLeaderboard('normal');
  const fetched = vi.fn(fetcher);
  return { local, fetched, boards: new Boards(local, new OnlineLeaderboard('normal', 'api', fetched)) };
};
const sent = (f: ReturnType<typeof vi.fn<Fetch>>) =>
  f.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(init!.body as string));

beforeEach(() => localStorage.clear());

describe('Laden', () => {
  test('liefert beide Listen, fehlerhafte Einträge fallen weg', async () => {
    const { boards, local, fetched } = setup(async () => json(200, { entries: [entry('Ben', 9), { name: 5 }, entry('Zoë', 20)] }));
    await local.add(entry('Mia', 7));
    expect(await boards.load()).toEqual({ online: [entry('Zoë', 20), entry('Ben', 9)], local: [entry('Mia', 7)] });
    expect(fetched.mock.calls[0]![0]).toBe('api?level=normal');
  });

  test.each<[string, Fetch]>([
    ['keine Verbindung', async () => Promise.reject(new TypeError('offline'))],
    ['Serverfehler', async () => json(503, { error: 'unavailable' })],
    ['kein PHP, die Datei kommt als Text', async () => new Response('<?php ...')],
    ['unerwartete Antwort', async () => json(200, { entries: 'x' })],
    ['leere Antwort', async () => json(200, null)],
  ])('%s: nur die lokale Liste', async (_name, fetcher) => {
    const { boards, local } = setup(fetcher);
    await local.add(entry('Mia', 7));
    expect(await boards.load()).toEqual({ online: null, local: [entry('Mia', 7)] });
  });

  test('wartet nicht ewig auf den Server', async () => {
    vi.useFakeTimers();
    const { boards } = setup((_url, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))));
    const loading = boards.load();
    await vi.advanceTimersByTimeAsync(6000);
    expect((await loading).online).toBeNull();
    vi.useRealTimers();
  });
});

describe('Eintragen', () => {
  const online = (post: () => Response, entries: Entry[] = []): Fetch => async (_url, init) =>
    init?.method === 'POST' ? post() : json(200, { entries });

  test('trägt überall ein und zeigt die gemeinsame Liste mit dem Rang vom Server', async () => {
    const after = [entry('Ben', 50), entry('Mia', 40)];
    const { boards, local, fetched } = setup(online(() => json(201, { entries: after, rank: 2 })));
    await boards.load();
    expect(await boards.enter('Mia', 40, 3)).toEqual({ ok: true, entries: after, rank: 2, note: '' });
    expect(sent(fetched)).toEqual([{ level: 'normal', name: 'Mia', score: 40, week: 3, device: expect.stringMatching(/^[0-9a-f]{32}$/) }]);
    expect((await local.list()).map((e) => e.name)).toEqual(['Mia']);
  });

  test('das Gerät behält seine Kennung', async () => {
    const { boards, fetched } = setup(online(() => json(201, { entries: [], rank: 1 })));
    await boards.load();
    await boards.enter('Mia', 40, 3);
    await boards.enter('Mia', 50, 3);
    const [a, b] = sent(fetched);
    expect(a.device).toBe(b.device);
  });

  test('vergebener Name: nichts ist eingetragen, man kann einen anderen wählen', async () => {
    const { boards, local } = setup(online(() => json(409, { error: 'nameTaken' })));
    await boards.load();
    expect(await boards.enter('Mia', 40, 3)).toEqual({ ok: false, message: expect.stringContaining('vergeben') });
    expect(await local.list()).toEqual([]);
  });

  test.each([
    ['Server weg', 503],
    ['zu viele Einträge', 429],
    ['nicht glaubwürdig', 422],
  ])('%s: der Eintrag bleibt auf diesem Gerät und das steht auch da', async (_name, status) => {
    const { boards, local } = setup(online(() => json(status, { error: 'x' })));
    await boards.load();
    const result = await boards.enter('Mia', 40, 3);
    expect(result).toMatchObject({ ok: true, rank: 1, note: expect.stringContaining('auf diesem Gerät') });
    expect((await local.list()).map((e) => e.name)).toEqual(['Mia']);
  });

  test('reicht es nur für die eigene Liste, erfährt der Server nichts', async () => {
    const full = Array.from({ length: 10 }, (_, i) => entry(`P${i}`, 100 - i));
    const { boards, fetched } = setup(online(() => json(201, {}), full));
    await boards.load();
    expect(await boards.enter('Mia', 40, 3)).toMatchObject({ ok: true, rank: 1, entries: [{ name: 'Mia' }] });
    expect(sent(fetched)).toEqual([]);
  });

  test('ohne Verbindung beim Laden wird gar nicht erst gesendet, das steht aber da', async () => {
    const { boards, fetched } = setup(async () => json(503, {}));
    await boards.load();
    expect(await boards.enter('Mia', 40, 3)).toMatchObject({ ok: true, rank: 1, note: expect.stringContaining('auf diesem Gerät') });
    expect(sent(fetched)).toEqual([]);
  });

  test('inzwischen überholt: die gemeinsame Liste ohne eigenen Rang', async () => {
    const after = [entry('Ben', 50)];
    const { boards } = setup(online(() => json(200, { entries: after, rank: null })));
    await boards.load();
    expect(await boards.enter('Mia', 40, 3)).toMatchObject({ ok: true, entries: after, rank: null });
  });
});

describe('Ohne gemeinsame Liste, etwa auf GitHub Pages', () => {
  test('nur die eigene Liste, der Eintrag kommt ohne Hinweis auf eine Verbindung aus', async () => {
    const boards = new Boards(new LocalLeaderboard('normal'), null);
    expect(await boards.load()).toEqual({ online: null, local: [], localOnly: true });
    expect(await boards.enter('Mia', 40, 3)).toMatchObject({ ok: true, rank: 1, entries: [{ name: 'Mia' }], note: '' });
  });
});
