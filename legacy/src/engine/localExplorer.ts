import { Chess } from 'chess.js';
import type { ExplorerResult } from './chessDatabase';

/**
 * Tempo's own opening explorer, built from the Lichess open database by
 * scripts/build-explorer.mjs into public/explorer/lichess/. Key and hash must match that script.
 */
const BASE = '/explorer/lichess';

export interface LocalExplorerMeta {
  source: string;
  month: string | null;
  minRating: number;
  speeds: string[];
  plies: number;
  games: number;
  positions: number;
  shards: number;
  builtAt: string;
}

type ShardRow = [san: string, white: number, draws: number, black: number];

const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

function shardOf(key: string, shards: number): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % shards;
}

let metaPromise: Promise<LocalExplorerMeta | null> | null = null;
const shardCache = new Map<number, Promise<Record<string, ShardRow[]> | null>>();

/** Null when the database hasn't been built yet. */
export function loadLocalExplorerMeta(): Promise<LocalExplorerMeta | null> {
  metaPromise ??= fetch(`${BASE}/meta.json`)
    .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null))
    .catch(() => null);
  return metaPromise;
}

function loadShard(i: number) {
  let p = shardCache.get(i);
  if (!p) {
    p = fetch(`${BASE}/${i}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    shardCache.set(i, p);
  }
  return p;
}

export async function fetchLocalExplorer(fen: string): Promise<ExplorerResult | null> {
  const meta = await loadLocalExplorerMeta();
  if (!meta) return null;
  const key = positionKey(fen);
  const shard = await loadShard(shardOf(key, meta.shards));
  if (!shard) return null;
  const rows = shard[key] ?? [];

  const chess = new Chess(fen);
  let white = 0;
  let draws = 0;
  let black = 0;
  const moves = rows.flatMap(([san, w, d, b]) => {
    white += w;
    draws += d;
    black += b;
    try {
      const mv = chess.move(san);
      chess.undo();
      return [{ uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`, san: mv.san, white: w, draws: d, black: b, total: w + d + b }];
    } catch {
      return [];
    }
  });

  return {
    source: 'lichess',
    white,
    draws,
    black,
    total: white + draws + black,
    opening: null,
    moves: moves.slice(0, 12),
    topGames: [],
  };
}
