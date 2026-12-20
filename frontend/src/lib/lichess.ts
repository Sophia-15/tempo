import { guessSide, parsePgn, toGame } from './importPgn';
import { apiFetch, ApiError } from './api';
import { useAuth } from './auth';
import { kvGet, kvSet } from './storage';
import { useStore } from './store';
import { SyncError, type Connection } from './chesscom';
import type { Game } from './types';

export const lichessConnectionKey = 'lichess';

const MIN_LICHESS_SINCE_MS = 1356998400000; // 2013-01-01T00:00:00Z
const PAGE_SIZE = 200;
const STANDARD_PERFS = 'ultraBullet,bullet,blitz,rapid,classical,correspondence';

interface LichessPlayer {
  user?: { name: string; id: string };
  rating?: number;
  aiLevel?: number;
}

interface LichessEntry {
  id: string;
  rated: boolean;
  variant: string;
  speed?: string;
  perf?: string;
  createdAt: number;
  lastMoveAt?: number;
  status: string;
  winner?: 'white' | 'black';
  players: { white: LichessPlayer; black: LichessPlayer };
  opening?: { eco: string; name: string; ply: number };
  clock?: { initial: number; increment: number };
  pgn?: string;
}

export async function loadLichessConnection(): Promise<Connection | null> {
  if (useStore.getState().mode === 'remote') {
    const res = await apiFetch<{ connection: Connection | null }>('/integrations/lichess');
    return res.connection;
  }
  return (await kvGet<Connection | null>(lichessConnectionKey)) ?? null;
}

export async function saveLichessConnection(username: string): Promise<Connection | null> {
  if (useStore.getState().mode === 'remote') {
    if (!username) {
      await apiFetch<void>('/integrations/lichess', { method: 'DELETE' });
      return null;
    }
    const res = await apiFetch<{ connection: Connection }>('/integrations/lichess', {
      method: 'PUT',
      bodyJson: { username },
    });
    return res.connection;
  }
  const next: Connection | null = username ? { username, syncedAt: 0, latest: 0, floor: 0 } : null;
  await kvSet(lichessConnectionKey, next);
  return next;
}

export async function syncRemoteLichessGames(limit: number, incremental: boolean): Promise<{
  connection: Connection; added: number; skipped: number; empty: boolean;
}> {
  try {
    const res = await apiFetch<{ connection: Connection; added: number; skipped: number; empty: boolean }>(
      '/integrations/lichess/sync',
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

async function fetchUserProfile(user: string, signal: AbortSignal): Promise<{ username: string }> {
  const useBackend = useAuth.getState().backendAvailable;
  const url = useBackend
    ? '/api/v1/integrations/lichess/public/user?username=' + encodeURIComponent(user)
    : 'https://lichess.org/api/user/' + encodeURIComponent(user);
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    credentials: 'omit',
  });
  if (response.status === 404) throw new SyncError('missing');
  if (response.status === 429) throw new SyncError('limited');
  if (!response.ok) throw new SyncError('offline');
  return response.json();
}

async function fetchGamesPage(
  user: string,
  max: number,
  sinceMs: number,
  untilMs: number,
  signal: AbortSignal,
): Promise<LichessEntry[]> {
  const useBackend = useAuth.getState().backendAvailable;
  let url: string;
  if (useBackend) {
    const params = new URLSearchParams({ username: user, max: String(max) });
    if (sinceMs >= MIN_LICHESS_SINCE_MS) params.set('since', String(sinceMs));
    if (untilMs >= MIN_LICHESS_SINCE_MS) params.set('until', String(untilMs));
    url = '/api/v1/integrations/lichess/public/games?' + params.toString();
  } else {
    const params = new URLSearchParams({
      pgnInJson: 'true',
      opening: 'true',
      clocks: 'false',
      evals: 'false',
      ongoing: 'false',
      finished: 'true',
      perfType: STANDARD_PERFS,
      sort: 'dateDesc',
      max: String(max),
    });
    if (sinceMs >= MIN_LICHESS_SINCE_MS) params.set('since', String(sinceMs));
    if (untilMs >= MIN_LICHESS_SINCE_MS) params.set('until', String(untilMs));
    url = 'https://lichess.org/api/games/user/' + encodeURIComponent(user) + '?' + params.toString();
  }

  const response = await fetch(url, {
    headers: { Accept: 'application/x-ndjson' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
    credentials: 'omit',
  });
  if (response.status === 404) throw new SyncError('missing');
  if (response.status === 429) throw new SyncError('limited');
  if (!response.ok) throw new SyncError('offline');

  const text = await response.text();
  if (!text.trim()) return [];
  const entries: LichessEntry[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      entries.push(JSON.parse(trimmed) as LichessEntry);
    } catch {
      throw new SyncError('offline');
    }
  }
  return entries;
}

// Lichess exports the game URL in the [Site "https://lichess.org/<id>"] header.
export function lichessGameLink(value: string) {
  const m = value.match(/^https:\/\/(?:www\.)?lichess\.org\/([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?=[/?#]|$)/i);
  return m ? 'https://lichess.org/' + m[1] : undefined;
}

export function lichessPgnLink(pgn: string) {
  return lichessGameLink(pgn.match(/^\[Site "([^"]+)"\]/m)?.[1] ?? '');
}

interface Options {
  username: string;
  limit: number;
  previous?: Connection;
  games: Game[];
  signal: AbortSignal;
  save: (games: Game[]) => Promise<void>;
  progress: (label: string, added: number) => void;
}

const SKIP_STATUSES = new Set(['aborted', 'nostart', 'started', 'created']);

export async function syncLichessGames({ username, limit, previous, games, signal, save, progress }: Options) {
  const user = username.trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,50}$/.test(user)) throw new SyncError('missing');
  const syncedAt = Date.now();
  const profile = await fetchUserProfile(user, signal);
  const displayUser = profile.username || user;

  const known = new Set<string>();
  for (const game of games) {
    if (!game.imported) continue;
    const link = game.imported.externalUrl ?? lichessPgnLink(game.pgn);
    if (link) known.add(link);
  }

  let added = 0, skipped = 0, selected = 0, totalFetched = 0;
  let latest = previous?.latest ?? 0;
  let floor = previous?.floor ?? Infinity;
  const sinceSec = previous ? Math.max(previous.floor, previous.latest - 86400) : 0;
  const sinceMs = sinceSec * 1000 >= MIN_LICHESS_SINCE_MS ? sinceSec * 1000 : 0;
  let untilMs = 0;

  while (selected < limit) {
    signal.throwIfAborted();
    const want = Number.isFinite(limit) ? Math.min(PAGE_SIZE, limit - selected) : PAGE_SIZE;
    const entries = await fetchGamesPage(user, want, sinceMs, untilMs, signal);
    if (!entries.length) break;
    totalFetched += entries.length;

    let batch: Game[] = [];
    const flush = async (label: string) => {
      if (!batch.length) return;
      try { await save(batch); } catch { throw new SyncError('storage'); }
      added += batch.length;
      batch = [];
      progress(label, added);
      await new Promise((resolve) => setTimeout(resolve, 0));
    };

    let oldestCreatedAt = Infinity;
    let lastMonth = '';
    for (const entry of entries) {
      signal.throwIfAborted();
      if (entry.createdAt && entry.createdAt < oldestCreatedAt) {
        oldestCreatedAt = entry.createdAt;
      }
      if (selected >= limit) break;
      const tsMs = entry.lastMoveAt || entry.createdAt;
      const tsSec = Math.floor((entry.createdAt || tsMs) / 1000);
      if (sinceSec > 0 && tsSec < sinceSec) break;
      if (tsMs) {
        lastMonth = new Date(tsMs).toISOString().slice(0, 7).replace('-', '/');
      }

      const extId = entry.id?.trim();
      const link = extId ? lichessGameLink('https://lichess.org/' + extId) : undefined;
      if (
        !link ||
        !extId ||
        (entry.variant && entry.variant.toLowerCase() !== 'standard') ||
        SKIP_STATUSES.has((entry.status ?? '').toLowerCase()) ||
        !entry.pgn ||
        !Number.isFinite(tsMs)
      ) {
        skipped++;
        continue;
      }

      if (!known.has(link)) {
        try {
          const parsed = parsePgn(entry.pgn);
          const side = guessSide(parsed, [user, displayUser]);
          if (!side || parsed.result === '*') { skipped++; continue; }
          const game = await toGame(parsed, side);
          game.id = 'lichess-' + extId;
          game.playedAt = new Date(tsMs).toISOString();
          if (entry.opening?.eco && entry.opening?.name) {
            game.opening = { eco: entry.opening.eco, name: entry.opening.name };
          }
          if (!game.timeControl && entry.clock) {
            game.timeControl = `${entry.clock.initial}+${entry.clock.increment}`;
          }
          Object.assign(game.imported!, {
            source: 'lichess',
            externalId: extId,
            externalUrl: link,
            site: 'Lichess',
            timeClass: (entry.speed || entry.perf || '').toLowerCase() || undefined,
            rated: entry.rated,
          });
          batch.push(game);
          known.add(link);
        } catch {
          skipped++;
          continue;
        }
      }

      latest = Math.max(latest, tsSec);
      floor = Math.min(floor, tsSec);
      selected++;
      if (batch.length >= 10) await flush(lastMonth || 'Lichess');
    }

    await flush(lastMonth || 'Lichess');

    // If Lichess returned fewer than requested or we can't advance the cursor, we're done.
    if (entries.length < want || !Number.isFinite(oldestCreatedAt) || oldestCreatedAt - 1 < MIN_LICHESS_SINCE_MS) {
      break;
    }
    if (untilMs > 0 && oldestCreatedAt - 1 >= untilMs) {
      break;
    }
    untilMs = oldestCreatedAt - 1;
  }

  signal.throwIfAborted();
  const finalFloor = floor === Infinity ? (previous?.floor ?? 0) : (selected >= limit || previous ? floor : 0);
  const connection: Connection = {
    username: displayUser,
    syncedAt,
    latest,
    floor: finalFloor,
  };
  return { connection, added, skipped, empty: totalFetched === 0 && !previous };
}
