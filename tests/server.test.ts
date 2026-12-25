import { describe, expect, test } from 'vitest';

/**
 * Prüft das PHP-Skript gegen einen laufenden Server mit leerer Datenbank:
 * TRAFIX_API=http://127.0.0.1:8080/leaderboard.php npx vitest run tests/server.test.ts
 */
const API = process.env.TRAFIX_API;

const device = (n: number) => n.toString(16).padStart(32, '0');
const game = (over: object = {}) => ({ level: 'normal', name: 'Mia', score: 100, week: 3, device: device(1), ...over });

const post = (body: unknown, type = 'application/json') =>
  fetch(API!, { method: 'POST', headers: { 'Content-Type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const list = async (level = 'normal') => {
  const res = await fetch(`${API}?level=${level}`);
  expect(res.status).toBe(200);
  return ((await res.json()) as { entries: { name: string; score: number; week: number; at: number }[] }).entries;
};
const names = async (level?: string) => (await list(level)).map((e) => e.name);

describe.skipIf(!API)('Bestenliste auf dem Server', () => {
  test('eine leere Datenbank ergibt eine leere Liste', async () => {
    expect(await list()).toEqual([]);
    expect(await list('rushhour')).toEqual([]);
  });

  test('ein Eintrag erscheint mit Rang und Serverzeit, ohne Gerätekennung', async () => {
    const res = await post(game());
    expect(res.status).toBe(201);
    const body = (await res.json()) as { rank: number; entries: { at: number }[] };
    expect(body).toEqual({ rank: 1, entries: [{ name: 'Mia', score: 100, week: 3, at: expect.any(Number) }] });
    expect(Math.abs(body.entries[0]!.at - Date.now())).toBeLessThan(10_000);
    expect(JSON.stringify(await list())).not.toContain(device(1));
    expect(await list('rushhour')).toEqual([]);
  });

  test('bei gleicher Punktzahl steht der ältere Eintrag weiter oben', async () => {
    const res = await post(game({ name: 'Ben', device: device(2) }));
    expect(((await res.json()) as { rank: number }).rank).toBe(2);
    expect(await names()).toEqual(['Mia', 'Ben']);
  });

  test('ein Name gehört dem Gerät, das ihn zuerst benutzt, auch in anderer Schreibweise', async () => {
    const res = await post(game({ name: 'MIA', device: device(3), level: 'rushhour' }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'nameTaken' });
    expect(await list('rushhour')).toEqual([]);
    expect((await post(game({ level: 'rushhour' }))).status).toBe(201);
  });

  test('Namen werden aufgeräumt, bleiben aber reiner Text', async () => {
    const own = { device: device(4), level: 'rushhour' };
    expect((await post(game({ ...own, name: '  <b>Zoë</b> \n 🚗 ', score: 90 }))).status).toBe(201);
    expect((await post(game({ ...own, name: 'a‮b\u0000c', score: 80 }))).status).toBe(201);
    expect((await post(game({ ...own, name: "x'); DROP TABLE", score: 70 }))).status).toBe(201);
    expect(await names('rushhour')).toEqual(['Mia', '<b>Zoë</b> 🚗', 'abc', "x'); DROP TABLE"]);
    expect((await post(game({ ...own, name: '🚲', device: device(5), score: 60 }))).status).toBe(201);
    expect((await post(game({ ...own, name: '🚗', device: device(6), score: 50 }))).status).toBe(201);
  });

  test.each<[string, unknown]>([
    ['kein JSON', '{kaputt'],
    ['keine Angaben', {}],
    ['eine Liste', [1]],
    ['falsche Stufe', game({ level: 'x' })],
    ['leerer Name', game({ name: ' \n ' })],
    ['zu langer Name', game({ name: 'abcdefghijklmnopq' })],
    ['Name als Zahl', game({ name: 5 })],
    ['Punkte als Text', game({ score: '9' })],
    ['Punkte mit Komma', game({ score: 9.5 })],
    ['keine Punkte', game({ score: 0 })],
    ['Woche 0', game({ week: 0 })],
    ['falsche Kennung', game({ device: 'abc' })],
    ['riesige Anfrage', game({ name: 'x'.repeat(100_000) })],
  ])('abgelehnt: %s', async (_name, body) => {
    const before = await names();
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid' });
    expect(await names()).toEqual(before);
  });

  test('abgelehnt: mehr Fahrten, als in dieser Zeit möglich sind', async () => {
    const res = await post(game({ score: 5000, week: 3 }));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'implausible' });
  });

  test('andere Webseiten können nicht über ein Formular eintragen', async () => {
    expect((await post(game(), 'text/plain')).status).toBe(415);
    expect((await fetch(API!, { method: 'PUT' })).status).toBe(405);
    expect((await fetch(`${API}?level=x`)).status).toBe(400);
  });

  test('das Spiel auf GitHub Pages darf die Liste laden und eintragen', async () => {
    const origin = 'https://sebasjps.github.io';
    const asked = await fetch(API!, {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
    });
    expect(asked.status).toBe(204);
    expect(asked.headers.get('access-control-allow-methods')).toContain('POST');
    expect(asked.headers.get('access-control-allow-headers')?.toLowerCase()).toBe('content-type');
    const answers = [
      asked,
      await fetch(`${API}?level=normal`, { headers: { Origin: origin } }),
      // Auch Absagen muss das Spiel lesen können, sonst hält es sie für eine fehlende Verbindung.
      await fetch(API!, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' }),
    ];
    expect(answers.map((r) => r.status)).toEqual([204, 200, 400]);
    expect(answers.map((r) => r.headers.get('access-control-allow-origin'))).toEqual([origin, origin, origin]);
    expect(answers.every((r) => r.headers.get('vary')?.includes('Origin'))).toBe(true);
  });

  test.each(['https://example.com', 'https://sebasjps.github.io.example.com', 'http://sebasjps.github.io', 'null'])(
    'andere Webseiten bekommen keine Freigabe: %s',
    async (origin) => {
      const headers = { Origin: origin };
      const asked = await fetch(API!, { method: 'OPTIONS', headers });
      const listed = await fetch(`${API}?level=normal`, { headers });
      expect([asked, listed].map((r) => r.headers.get('access-control-allow-origin'))).toEqual([null, null]);
    },
  );

  test('zeigt die zehn besten, schlechtere Partien werden nicht gespeichert', async () => {
    for (let i = 0; i < 10; i++) {
      expect((await post(game({ name: `P${i}`, score: 200 + i, device: device(100 + i) }))).status).toBe(201);
    }
    expect((await list()).map((e) => e.score)).toEqual([209, 208, 207, 206, 205, 204, 203, 202, 201, 200]);
    const res = await post(game({ name: 'Neu', score: 150, device: device(7) }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ rank: null });
    // Der Name ist dann auch nicht vergeben.
    expect((await post(game({ name: 'Neu', score: 210, device: device(8) }))).status).toBe(201);
  });

  test('ein Gerät kann nicht beliebig oft eintragen', async () => {
    const own = { name: 'Eile', device: device(9) };
    const status: number[] = [];
    for (let i = 0; i < 25; i++) status.push((await post(game({ ...own, score: 300 + i }))).status);
    expect(status.filter((s) => s === 201)).toHaveLength(20);
    expect(status.at(-1)).toBe(429);
  });
});
