import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false } });
const original = globalThis.fetch;
try {
  const { syncGames } = await vite.ssrLoadModule('/src/lib/chesscom.ts');
  const entry = (id, time) => ({
    url: 'https://www.chess.com/game/live/' + id,
    end_time: Date.parse(time) / 1000, rules: 'chess', time_class: 'rapid', rated: true,
    pgn: '[White "Other"]\n[Black "Test"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 0-1',
  });
  const dec = [entry(1, '2025-12-30T00:00Z'), entry(2, '2025-12-31T23:59Z')];
  const jan = [entry(3, '2026-01-01T00:01Z')];
  const archive = { '2025/12': dec };
  let failedMonth;
  globalThis.fetch = async url => {
    if (url === '/openings/eco.json') return Response.json({});
    const path = new URL(url, 'http://localhost').searchParams.get('path');
    if (path === 'test') return Response.json({ username: 'Test' });
    if (path === 'test/games/archives') return Response.json({ archives: Object.keys(archive).map(m => 'test/games/' + m) });
    const month = path.slice(-7);
    return month === failedMonth ? new Response(null, { status: 429 }) : Response.json({ games: archive[month] });
  };
  const games = [];
  const options = {
    username: ' TEST ', games, signal: new AbortController().signal, limit: 1,
    progress() {}, save: async batch => games.push(...batch),
  };
  const first = await syncGames(options);
  assert.equal(games[0].playerColor, 'b');
  assert.equal(games[0].playedAt, '2025-12-31T23:59:00.000Z');
  games[0].review = { accuracy: { b: 88 } };
  archive['2026/01'] = jan;
  const next = await syncGames({ ...options, previous: first.connection, limit: Infinity });
  assert.equal(next.added, 1);
  assert.equal(games.length, 2);
  assert.equal(games[0].review.accuracy.b, 88);
  assert.equal((await syncGames({ ...options, previous: next.connection, limit: Infinity })).added, 0);

  games.length = 0;
  failedMonth = '2025/12';
  await assert.rejects(syncGames({ ...options, limit: Infinity }), { message: 'limited' });
  assert.equal(games.length, 1);
  failedMonth = undefined;
  dec.push({ ...dec[0], rules: 'chess960' }, { ...dec[0], url: dec[0].url + '9', pgn: 'invalid' });
  const retry = await syncGames({ ...options, limit: Infinity });
  assert.equal(retry.skipped, 2);
  assert.equal(retry.added, 2);
  assert.equal(new Set(games.map(g => g.id)).size, 3);
  console.log('Chess.com sync tests passed');
} finally {
  globalThis.fetch = original;
  await vite.close();
}
