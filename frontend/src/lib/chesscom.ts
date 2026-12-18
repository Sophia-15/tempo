import { guessSide, parsePgn, toGame } from './importPgn';
import { apiFetch, ApiError } from './api';
import { kvGet, kvSet } from './storage';
import { useStore } from './store';
import type { Game } from './types';

export const connectionKey = 'chesscom';

export interface Connection {
  username: string;
  syncedAt: number;
  latest: number;
  floor: number;
}

interface Entry {
  url: string; end_time: number; rules: string; time_class: string;
  rated: boolean; pgn: string;
}

export class SyncError extends Error {
  constructor(readonly key: 'missing' | 'limited' | 'offline' | 'storage') { super(key); }
}

export async function loadChessComConnection(): Promise<Connection | null> {
  if (useStore.getState().mode === 'remote') {
    const res = await apiFetch<{ connection: Connection | null }>('/integrations/chesscom');
    return res.connection;
  }
  return (await kvGet<Connection | null>(connectionKey)) ?? null;
}

export async function saveChessComConnection(username: string): Promise<Connection | null> {
  if (useStore.getState().mode === 'remote') {
    if (!username) {
      await apiFetch<void>('/integrations/chesscom', { method: 'DELETE' });
      return null;
    }
    const res = await apiFetch<{ connection: Connection }>('/integrations/chesscom', {
      method: 'PUT',
      bodyJson: { username },
    });
    return res.connection;
  }
  const next: Connection | null = username ? { username, syncedAt: 0, latest: 0, floor: 0 } : null;
  await kvSet(connectionKey, next);
  return next;
}

export async function syncRemoteChessComGames(limit: number, incremental: boolean): Promise<{
  connection: Connection; added: number; skipped: number; empty: boolean;
}> {
  try {
    const res = await apiFetch<{ connection: Connection; added: number; skipped: number; empty: boolean }>(
      '/integrations/chesscom/sync',
      {
        method: 'POST',
        bodyJson: { limit: Number.isFinite(limit) ? limit : 500, incremental },
      },
    );
    if (res.added > 0) {
      const refreshed = await apiFetch<{ games: Game[] }>('/games?limit=100');
      useStore.setState({ games: refreshed.games ?? [] });
    }
    return res;
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 404) throw new SyncError('missing');
      if (err.status === 429) throw new SyncError('limited');
    }
    throw new SyncError('offline');
  }
}

async function request<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/v1/integrations/chesscom/public?path=' + encodeURIComponent(path), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]), credentials: 'omit',
  });
  if (response.status === 404) throw new SyncError('missing');
  if (response.status === 429) throw new SyncError('limited');
  if (!response.ok) throw new SyncError('offline');
  return response.json();
}

// Chess.com exports the same Link header in downloaded PGNs.
export function gameLink(value: string) {
  return value.match(/^https:\/\/(?:www\.)?chess\.com\/game\/(?:live|daily)\/\d+(?=[/?#]|$)/i)?.[0]
    .toLowerCase().replace('https://chess.com/', 'https://www.chess.com/');
}

export function pgnLink(pgn: string) {
  return gameLink(pgn.match(/^\[Link "([^"]+)"\]/m)?.[1] ?? '');
}

interface Options {
  username: string;
  limit: number;
  previous?: Connection;
  games: Game[];
  signal: AbortSignal;
  save: (games: Game[]) => Promise<void>;
  progress: (month: string, added: number) => void;
}

export async function syncGames({ username, limit, previous, games, signal, save, progress }: Options) {
  const user = username.trim().toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(user)) throw new SyncError('missing');
  const syncedAt = Date.now();
  const profile = await request<{ username: string }>(user, signal);
  const { archives } = await request<{ archives: string[] }>(user + '/games/archives', signal);
  const known = new Set<string>();
  for (const game of games) {
    if (!game.imported) continue;
    const link = game.imported.externalUrl ?? pgnLink(game.pgn);
    if (link) known.add(link);
  }

  let added = 0, skipped = 0, selected = 0;
  let latest = previous?.latest ?? 0;
  let floor = previous?.floor ?? Infinity;
  // Recheck the previous day for cached responses, including across UTC month boundaries.
  const since = previous ? Math.max(previous.floor, previous.latest - 86400) : 0;
  const oldestMonth = new Date(since * 1000).toISOString().slice(0, 7).replace('-', '/');
  for (const archive of [...archives].sort().reverse()) {
    const month = archive.match(/\/(\d{4}\/\d{2})$/)?.[1];
    if (!month) throw new SyncError('offline');
    if (month < oldestMonth || selected >= limit) break;
    progress(month, added);
    const data = await request<{ games: Entry[] }>(user + '/games/' + month, signal);
    let batch: Game[] = [];
    const flush = async () => {
      if (!batch.length) return;
      try { await save(batch); } catch { throw new SyncError('storage'); }
      added += batch.length;
      batch = [];
      progress(month, added);
      await new Promise(resolve => setTimeout(resolve, 0));
    };
    for (const entry of data.games.sort((a, b) => b.end_time - a.end_time)) {
      signal.throwIfAborted();
      if (selected >= limit || entry.end_time < since) break;
      const link = gameLink(entry.url ?? '');
      if (!link || entry.rules !== 'chess' || !entry.pgn || !Number.isFinite(entry.end_time)) {
        skipped++;
        continue;
      }
      // Existing games count toward the requested window, even on retry.
      if (!known.has(link)) {
        try {
          const parsed = parsePgn(entry.pgn);
          const side = guessSide(parsed, [user, profile.username]);
          if (!side || parsed.result === '*') { skipped++; continue; }
          const game = await toGame(parsed, side);
          const externalId = link.split('/game/')[1].replace('/', '-');
          game.id = 'chesscom-' + externalId;
          game.playedAt = new Date(entry.end_time * 1000).toISOString();
          Object.assign(game.imported!, {
            source: 'chesscom', externalId, externalUrl: link,
            timeClass: entry.time_class, rated: entry.rated,
          });
          batch.push(game);
          known.add(link);
        } catch { skipped++; continue; }
      }
      latest = Math.max(latest, entry.end_time);
      floor = Math.min(floor, entry.end_time);
      selected++;
      if (batch.length >= 10) await flush();
    }
    await flush();
  }
  signal.throwIfAborted();
  const connection: Connection = { username: profile.username, syncedAt, latest, floor: selected >= limit || previous ? floor : 0 };
  return { connection, added, skipped, empty: !archives.length };
}
