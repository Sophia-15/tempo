import { EngineEval, EngineLine } from '../types/chess';
import { uciPvToSan } from './stockfishService';
import { fenToEpd } from '../data/openings';

export type ExplorerDatabase = 'masters' | 'lichess';

export interface ExplorerMoveStat {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  total: number;
  averageRating?: number;
}

export interface ExplorerTopGame {
  id: string;
  white: string;
  black: string;
  whiteRating?: number;
  blackRating?: number;
  winner?: 'white' | 'black' | null;
  year?: number;
}

export interface ExplorerResult {
  source: ExplorerDatabase;
  white: number;
  draws: number;
  black: number;
  total: number;
  opening?: { eco: string; name: string } | null;
  moves: ExplorerMoveStat[];
  topGames: ExplorerTopGame[];
}

export interface TablebaseMove {
  uci: string;
  san: string;
  category: string;
  dtz: number | null;
  dtm: number | null;
  checkmate?: boolean;
  stalemate?: boolean;
}

export interface TablebaseResult {
  category: string;
  dtz: number | null;
  dtm: number | null;
  checkmate: boolean;
  stalemate: boolean;
  moves: TablebaseMove[];
}

export function countPiecesInFen(fen: string): number {
  const board = fen.split(' ')[0] || '';
  let count = 0;
  for (const ch of board) {
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      count++;
    }
  }
  return count;
}

const cloudEvalCache = new Map<string, { primary: EngineEval; lines: EngineLine[] } | null>();
const explorerCache = new Map<string, ExplorerResult | null>();
const tablebaseCache = new Map<string, TablebaseResult | null>();

// Rate-limit / offline backoff so batch review never stalls on errors
let cloudEvalCooldownUntil = 0;
let tablebaseCooldownUntil = 0;

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Fetches deep cached Stockfish evaluations (often depth 35–60+) from Lichess Cloud Eval.
 * Returns null gracefully when position is not cached, offline, or rate-limited.
 */
export async function fetchLichessCloudEval(
  fen: string,
  multiPv = 2,
  signal?: AbortSignal
): Promise<{ primary: EngineEval; lines: EngineLine[] } | null> {
  const cacheKey = `${fenToEpd(fen)}|${multiPv}`;
  if (cloudEvalCache.has(cacheKey)) {
    return cloudEvalCache.get(cacheKey) ?? null;
  }
  if (Date.now() < cloudEvalCooldownUntil) return null;

  try {
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
    const res = await fetchWithTimeout(url, 2200, signal);

    if (res.status === 404) {
      cloudEvalCache.set(cacheKey, null);
      return null;
    }
    if (res.status === 429) {
      cloudEvalCooldownUntil = Date.now() + 30_000;
      return null;
    }
    if (!res.ok) return null;

    const data = (await res.json()) as {
      depth?: number;
      pvs?: Array<{ moves: string; cp?: number; mate?: number }>;
    };

    if (!data.pvs || data.pvs.length === 0) {
      cloudEvalCache.set(cacheKey, null);
      return null;
    }

    const depth = data.depth ?? 30;
    const lines: EngineLine[] = data.pvs.map((pv, idx) => {
      const pvUci = pv.moves.trim().split(/\s+/).filter(Boolean);
      const isMate = typeof pv.mate === 'number';
      // Lichess Cloud Eval already reports scores from White's perspective!
      const value = isMate ? pv.mate! : pv.cp ?? 0;
      return {
        multipv: idx + 1,
        type: isMate ? 'mate' : 'cp',
        value,
        depth,
        pvUci,
        pvSan: uciPvToSan(fen, pvUci, 8),
      };
    });

    const top = lines[0];
    const primary: EngineEval = {
      type: top.type,
      value: top.value,
      depth: top.depth,
      bestMoveUci: top.pvUci[0] || '',
      pvUci: top.pvUci,
      source: 'cloud',
    };

    const result = { primary, lines };
    cloudEvalCache.set(cacheKey, result);
    return result;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' && signal?.aborted) {
      throw err;
    }
    return null;
  }
}

/**
 * Queries the Lichess Syzygy 7-piece Endgame Tablebase API when <= 7 pieces remain.
 */
export async function fetchSyzygyTablebase(
  fen: string,
  signal?: AbortSignal
): Promise<TablebaseResult | null> {
  if (countPiecesInFen(fen) > 7) return null;

  const cacheKey = fenToEpd(fen);
  if (tablebaseCache.has(cacheKey)) {
    return tablebaseCache.get(cacheKey) ?? null;
  }
  if (Date.now() < tablebaseCooldownUntil) return null;

  try {
    const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
    const res = await fetchWithTimeout(url, 2500, signal);
    if (res.status === 429) {
      tablebaseCooldownUntil = Date.now() + 30_000;
      return null;
    }
    if (!res.ok) return null;

    const data = (await res.json()) as {
      category?: string;
      dtz?: number | null;
      dtm?: number | null;
      checkmate?: boolean;
      stalemate?: boolean;
      moves?: Array<{
        uci: string;
        san: string;
        category: string;
        dtz: number | null;
        dtm: number | null;
        checkmate?: boolean;
        stalemate?: boolean;
      }>;
    };

    if (!data.category) return null;

    const result: TablebaseResult = {
      category: data.category,
      dtz: data.dtz ?? null,
      dtm: data.dtm ?? null,
      checkmate: Boolean(data.checkmate),
      stalemate: Boolean(data.stalemate),
      moves: (data.moves || []).slice(0, 8),
    };

    tablebaseCache.set(cacheKey, result);
    return result;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' && signal?.aborted) {
      throw err;
    }
    return null;
  }
}

/**
 * Converts a Syzygy tablebase result into an EngineEval + EngineLine list (White's perspective).
 */
export function tablebaseToEngineEval(
  fen: string,
  tb: TablebaseResult
): { primary: EngineEval; lines: EngineLine[] } | null {
  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const sign = turn === 'w' ? 1 : -1;

  const categoryToScore = (
    cat: string,
    dtm: number | null,
    sideSign: number
  ): { type: 'cp' | 'mate'; value: number } => {
    if (dtm !== null && dtm !== 0) {
      const matePlies = Math.max(1, Math.ceil(Math.abs(dtm) / 2));
      return { type: 'mate', value: (dtm > 0 ? matePlies : -matePlies) * sideSign };
    }
    switch (cat) {
      case 'win':
        return { type: 'cp', value: 1200 * sideSign };
      case 'maybe-win':
        return { type: 'cp', value: 600 * sideSign };
      case 'cursed-win':
        return { type: 'cp', value: 80 * sideSign };
      case 'draw':
        return { type: 'cp', value: 0 };
      case 'blessed-loss':
        return { type: 'cp', value: -80 * sideSign };
      case 'maybe-loss':
        return { type: 'cp', value: -600 * sideSign };
      case 'loss':
        return { type: 'cp', value: -1200 * sideSign };
      default:
        return { type: 'cp', value: 0 };
    }
  };

  const mainScore = categoryToScore(tb.category, tb.dtm, sign);
  const topMove = tb.moves[0];

  const primary: EngineEval = {
    type: mainScore.type,
    value: mainScore.value,
    depth: 99,
    bestMoveUci: topMove?.uci || '',
    pvUci: topMove ? [topMove.uci] : [],
    source: 'tablebase',
  };

  // Note: move.category in Syzygy API is from the OPPONENT's perspective after the move!
  const lines: EngineLine[] = tb.moves.slice(0, 3).map((m, idx) => {
    const score = categoryToScore(m.category, m.dtm, -sign);
    return {
      multipv: idx + 1,
      type: score.type,
      value: score.value,
      depth: 99,
      pvUci: [m.uci],
      pvSan: [m.san],
    };
  });

  return { primary, lines };
}

/**
 * Fetches live Opening Explorer statistics from Lichess Masters DB or Lichess Player DB.
 */
export async function fetchOpeningExplorer(
  fen: string,
  source: ExplorerDatabase = 'masters',
  signal?: AbortSignal
): Promise<ExplorerResult | null> {
  const cacheKey = `${source}|${fenToEpd(fen)}`;
  if (explorerCache.has(cacheKey)) {
    return explorerCache.get(cacheKey) ?? null;
  }

  try {
    const endpoint =
      source === 'masters'
        ? `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&topGames=4&moves=8`
        : `https://explorer.lichess.ovh/lichess?fen=${encodeURIComponent(fen)}&ratings=1600,1800,2000,2200,2500&speeds=blitz,rapid,classical&topGames=3&moves=8`;

    const res = await fetchWithTimeout(endpoint, 4000, signal);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      white?: number;
      draws?: number;
      black?: number;
      opening?: { eco: string; name: string } | null;
      moves?: Array<{
        uci: string;
        san: string;
        white: number;
        draws: number;
        black: number;
        averageRating?: number;
      }>;
      topGames?: Array<{
        id: string;
        white?: { name: string; rating?: number };
        black?: { name: string; rating?: number };
        winner?: 'white' | 'black' | null;
        year?: number;
      }>;
    };

    const white = data.white ?? 0;
    const draws = data.draws ?? 0;
    const black = data.black ?? 0;
    const total = white + draws + black;

    const result: ExplorerResult = {
      source,
      white,
      draws,
      black,
      total,
      opening: data.opening ?? null,
      moves: (data.moves || []).map((m) => ({
        uci: m.uci,
        san: m.san,
        white: m.white,
        draws: m.draws,
        black: m.black,
        total: m.white + m.draws + m.black,
        averageRating: m.averageRating,
      })),
      topGames: (data.topGames || []).map((g) => ({
        id: g.id,
        white: g.white?.name || 'White',
        black: g.black?.name || 'Black',
        whiteRating: g.white?.rating,
        blackRating: g.black?.rating,
        winner: g.winner ?? null,
        year: g.year,
      })),
    };

    explorerCache.set(cacheKey, result);
    return result;
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' && signal?.aborted) {
      throw err;
    }
    return null;
  }
}
