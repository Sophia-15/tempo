// Opening repertoires: API-first (/api/v1/openings) without downloading the ~1.8 MB replies table.
import { t } from '../content/strings';
import { Chess, type Move } from 'chess.js';
import type { OpeningDef } from '../content/openings';
import type { Rating } from './types';
import { glicko2, newRating } from './rating';
import { lineStatus, type Card } from './fsrs';
import { openingName } from './openingNames';
import { apiFetch } from './api';

export interface RepLine {
  id: string; name: string; moves: string;
  /** Share of the repertoire's games that go down this line (real opponents' choices). */
  weight: number;
  essential: boolean;
}
export interface Repertoire {
  id: string; name: string; side: 'w' | 'b'; tint: string; key: string;
  lines: RepLine[];
  /** Opponent positions: kept on the backend in API mode; populated only in static offline fallback. */
  replies: Record<string, (string | number)[][]>;
  custom?: boolean;
}
export type Tier = 'essentials' | 'full';
export type Track = 'practical' | 'theory';

export const THEORY_SUFFIX = '--theory';
export const isTheoryId = (id: string) => id.endsWith(THEORY_SUFFIX);
export const baseRepId = (id: string) => (isTheoryId(id) ? id.slice(0, -THEORY_SUFFIX.length) : id);
export const theoryRepId = (id: string) => (isTheoryId(id) ? id : `${id}${THEORY_SUFFIX}`);
export const trackOf = (id: string): Track => (isTheoryId(id) ? 'theory' : 'practical');

type RepData = { reps: Repertoire[]; bands: number[]; games: number };
let cache: RepData | null = null;
let loading: Promise<RepData> | null = null;

function localizeRep(r: Partial<Repertoire> & { id: string; name: string; side: 'w' | 'b'; tint: string; key: string; lines: RepLine[] }): Repertoire {
  return {
    ...r,
    replies: r.replies ?? {},
    name: openingName(r.name),
    lines: r.lines.map((l) => ({ ...l, name: openingName(l.name) })),
  };
}

export function loadRepertoires(): Promise<RepData> {
  if (cache) return Promise.resolve(cache);
  loading ??= apiFetch<{ bands: number[]; games: number; repertoires: Repertoire[] }>('/openings')
    .then((j): RepData => {
      if (!j.repertoires?.length) throw new Error('empty catalog');
      const data: RepData = {
        reps: j.repertoires.map(localizeRep),
        bands: j.bands,
        games: j.games,
      };
      cache = data;
      return data;
    })
    .catch(() =>
      fetch('/openings/repertoires.json').then((r) => r.json()).then((j): RepData => {
        const reps = (j.repertoires as Repertoire[]).map(localizeRep);
        const data: RepData = { reps, bands: j.bands, games: j.stats?.games ?? 0 };
        cache = data;
        return data;
      }),
    );
  return loading;
}

export async function fetchRepertoire(repId: string): Promise<Repertoire | null> {
  if (cache) {
    const hit = cache.reps.find((r) => r.id === repId);
    if (hit) return hit;
  }
  try {
    const r = await apiFetch<Repertoire>(`/openings/${encodeURIComponent(repId)}`);
    return localizeRep(r);
  } catch {
    const d = await loadRepertoires();
    return d.reps.find((r) => r.id === repId) ?? null;
  }
}

export async function fetchArenaReply(
  repId: string,
  payload: { fen: string; tier: Tier; ply: number; played: string[]; rating: number },
): Promise<string | null> {
  const res = await apiFetch<{ san: string | null }>(`/openings/${encodeURIComponent(repId)}/arena/reply`, {
    method: 'POST',
    bodyJson: payload,
  });
  return res.san;
}

/** The player's own openings: every line is essential and equally likely. */
export function fromCustom(o: OpeningDef): Repertoire {
  return {
    id: o.id, name: o.name, side: o.side, tint: o.tint, key: o.key, custom: true, replies: {},
    lines: o.lines.map((l) => ({ id: l.id, name: l.name, moves: l.moves, weight: 1 / o.lines.length, essential: true })),
  };
}

export const tierLines = (r: Repertoire, tier: Tier) => (tier === 'essentials' ? r.lines.filter((l) => l.essential) : r.lines);
export const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

// ---------- Coach text, built from the moves ----------

/** "Play the knight to f3", "Take on d5 with the pawn", "Castle kingside". */
export const moveOrder = (m: Move): string => t.moves.order(m);

/** "Black brought the knight to f6." */
export const moveStory = (m: Move): string => t.moves.story(m);

export function verboseMove(fen: string, san: string): Move {
  return new Chess(fen).move(san);
}

// ---------- Arena ----------

export const ARENA_START = 950;
export const ARENA_UNLOCK = 2;
const ARENA_RD = 100;

export function arenaUnlocked(r: Repertoire, srs: Record<string, Card>): boolean {
  return r.lines.filter((l) => srs[l.id]).length >= ARENA_UNLOCK;
}

export function arenaRating(all: Record<string, Rating>, id: string): Rating {
  return all[id] ?? newRating(ARENA_START);
}

/** Rating band of a player rating, as the stats builder split games. */
export function bandOf(bands: number[], rating: number): number {
  let b = 0;
  bands.forEach((lo, i) => { if (rating >= lo) b = i; });
  return b;
}

/**
 * Picks the opponent's reply among the repertoire moves that lead into `pool` lines,
 * as often as players in `band` chose it (with a little smoothing for moves never seen).
 */
export function pickReply(r: Repertoire, fen: string, pool: RepLine[], ply: number, played: string[], band: number): string | null {
  const live = pool.filter((l) => {
    const m = l.moves.split(' ');
    return m.length > ply && played.every((p, i) => m[i] === p);
  });
  const sans = [...new Set(live.map((l) => l.moves.split(' ')[ply]))];
  if (!sans.length) return null;
  const rows = r.replies[posKey(fen)] ?? [];
  const weight = (san: string) => {
    const row = rows.find((x) => x[0] === san);
    const n = row ? Number(row[1 + band] ?? 0) : 0;
    const all = row ? row.slice(1).reduce<number>((a, x) => a + Number(x), 0) : 0;
    return n + 0.1 * all + 0.5;
  };
  const ws = sans.map(weight);
  let x = Math.random() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < sans.length; i++) { x -= ws[i]; if (x <= 0) return sans[i]; }
  return sans[sans.length - 1];
}

/**
 * How hard a line is to keep in memory: longer lines and rarer ones rate higher.
 * Used as the "opponent" rating of an Arena round.
 */
export function lineRating(r: Repertoire, l: RepLine): number {
  const myMoves = l.moves.split(' ').filter((_, i) => (i % 2 === 0) === (r.side === 'w')).length;
  const max = Math.max(...r.lines.map((x) => x.weight));
  const rarity = 1 - Math.sqrt(l.weight / max);
  return Math.round(700 + 30 * myMoves + 300 * rarity);
}

/** Round score: a clean line is a win, a slip gives partial credit for the moves found. */
export function arenaScore(found: number, total: number, clean: boolean): number {
  return clean ? 1 : 0.4 * (found / Math.max(1, total));
}

export function rateArena(rating: Rating, r: Repertoire, l: RepLine, score: number): Rating {
  return glicko2(rating, lineRating(r, l), ARENA_RD, score);
}

export function progressOf(r: Repertoire, tier: Tier, srs: Record<string, Card>) {
  const lines = tierLines(r, tier);
  const seen = lines.filter((l) => srs[l.id]).length;
  const known = lines.filter((l) => lineStatus(srs[l.id]) === 'known').length;
  return { total: lines.length, seen, known };
}
