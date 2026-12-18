// Puzzle catalog: API-first (/api/v1/puzzles/*) with static JSON fallback if backend is offline.
import { t } from '../content/strings';
import { Chess } from 'chess.js';
import type { Difficulty, Puzzle, PuzzleAttempt } from './types';
import { dayKey } from './streak';
import { apiFetch, ApiError } from './api';

let cache: Puzzle[] | null = null;
let loading: Promise<Puzzle[]> | null = null;

export function loadPuzzles(): Promise<Puzzle[]> {
  if (cache) return Promise.resolve(cache);
  if (!loading) {
    loading = fetch('/puzzles/puzzles.json').then((r) => r.json()).then((rows: [string, string, string, number, string][]) => {
      cache = rows.map(([id, fen, moves, rating, themes]) => ({ id, fen, moves: moves.split(' '), rating, themes: themes.split(' ') }));
      return cache;
    });
  }
  return loading;
}

export async function fetchDailyPuzzle(day = dayKey()): Promise<{ puzzle: Puzzle; solved?: boolean; attempted?: boolean }> {
  try {
    return await apiFetch<{ day: string; puzzle: Puzzle; solved: boolean; attempted: boolean }>(
      `/puzzles/daily?day=${encodeURIComponent(day)}`,
    );
  } catch {
    const all = await loadPuzzles();
    return { puzzle: dailyPuzzle(all, day) };
  }
}

export interface NextPuzzleParams {
  mode: 'rated' | 'custom' | 'opening';
  target?: number;
  difficulty?: Difficulty;
  minRating?: number;
  maxRating?: number;
  themes?: string[];
  repId?: string;
  ids?: string[];
  exclude?: Iterable<string>;
}

function buildPuzzleQS(p: Omit<NextPuzzleParams, 'mode'> & { mode?: NextPuzzleParams['mode'] }): string {
  const qs = new URLSearchParams();
  if (p.mode) qs.set('mode', p.mode);
  if (p.target) qs.set('target', String(Math.round(p.target)));
  if (p.difficulty) qs.set('difficulty', p.difficulty);
  if (p.minRating) qs.set('minRating', String(p.minRating));
  if (p.maxRating) qs.set('maxRating', String(p.maxRating));
  if (p.themes?.length) qs.set('themes', p.themes.join(','));
  if (p.repId) qs.set('repId', p.repId);
  if (p.ids?.length) qs.set('ids', p.ids.slice(0, 200).join(','));
  if (p.exclude) {
    const arr = [...p.exclude].slice(-200);
    if (arr.length) qs.set('exclude', arr.join(','));
  }
  return qs.toString();
}

export async function fetchNextPuzzle(params: NextPuzzleParams): Promise<Puzzle | null> {
  try {
    return await apiFetch<Puzzle>(`/puzzles/next?${buildPuzzleQS(params)}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    // Backend offline fallback
    const excludeSet = new Set(params.exclude ?? []);
    if (params.mode === 'opening' && params.repId) {
      const all = await fetch('/openings/puzzles.json').then((r) => r.json()) as Record<string, [string, string, string, number, string][]>;
      const pool = (all[params.repId] ?? []).map(([id, fen, moves, rating, themes]) => ({ id, fen, moves: moves.split(' '), rating, themes: themes.split(' ') }));
      return pickPuzzle(pool, params.target ?? 1000, excludeSet);
    }
    const all = await loadPuzzles();
    const idSet = params.ids?.length ? new Set(params.ids) : null;
    const filter = (p: Puzzle) => {
      if (params.themes?.length && !params.themes.some((th) => p.themes.includes(th))) return false;
      if (idSet) return idSet.has(p.id);
      if (params.minRating && p.rating < params.minRating) return false;
      if (params.maxRating && p.rating >= params.maxRating) return false;
      return true;
    };
    const tgt = params.difficulty ? targetRating(params.target ?? 1000, params.difficulty) : (params.target ?? 1000);
    return pickPuzzle(all, tgt, excludeSet, filter);
  }
}

export async function fetchPuzzleCount(params: Omit<NextPuzzleParams, 'mode' | 'target' | 'difficulty' | 'repId'>): Promise<number> {
  try {
    const res = await apiFetch<{ count: number }>(`/puzzles/count?${buildPuzzleQS(params)}`);
    return res.count;
  } catch {
    const all = await loadPuzzles();
    const excludeSet = new Set(params.exclude ?? []);
    const idSet = params.ids?.length ? new Set(params.ids) : null;
    return all.filter((p) => {
      if (excludeSet.has(p.id)) return false;
      if (params.themes?.length && !params.themes.some((th) => p.themes.includes(th))) return false;
      if (idSet) return idSet.has(p.id);
      if (params.minRating && p.rating < params.minRating) return false;
      if (params.maxRating && p.rating >= params.maxRating) return false;
      return true;
    }).length;
  }
}

export async function fetchRushBatch(startScore: number, count = 15, exclude?: Iterable<string>): Promise<Puzzle[]> {
  try {
    const qs = new URLSearchParams({ startScore: String(startScore), count: String(count) });
    if (exclude) {
      const arr = [...exclude].slice(-200);
      if (arr.length) qs.set('exclude', arr.join(','));
    }
    const res = await apiFetch<{ puzzles: Puzzle[] }>(`/puzzles/rush/batch?${qs.toString()}`);
    return res.puzzles;
  } catch {
    const all = await loadPuzzles();
    const seen = new Set(exclude ?? []);
    const batch: Puzzle[] = [];
    for (let i = 0; i < count; i++) {
      const p = pickPuzzle(all, 500 + (startScore + i) * 70, seen);
      if (!p) break;
      seen.add(p.id);
      batch.push(p);
    }
    return batch;
  }
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** The same puzzle for everyone on a given day: short, mid-rated. */
export function dailyPuzzle(all: Puzzle[], day = dayKey()): Puzzle {
  const pool = all.filter((p) => p.rating >= 900 && p.rating <= 1700 && p.moves.length <= 4);
  return pool[hash(`tempo-${day}`) % pool.length];
}

export function targetRating(rating: number, d: Difficulty): number {
  if (d === 'hard') return rating + 200;
  if (d === 'extra') return rating + 400;
  if (d === 'random') return rating - 600 + Math.random() * 1200;
  return rating;
}

/** A puzzle close to `target` that the player has not seen recently. */
export function pickPuzzle(all: Puzzle[], target: number, seen: Set<string>, filter?: (p: Puzzle) => boolean): Puzzle | null {
  const pool = all.filter((p) => !seen.has(p.id) && (!filter || filter(p)));
  if (!pool.length) return null;
  for (const w of [60, 120, 250, 500, 5000]) {
    const near = pool.filter((p) => Math.abs(p.rating - target) <= w);
    if (near.length) return near[Math.floor(Math.random() * near.length)];
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Position the player solves from (after the opponent's first move), and that move. */
export function puzzleStart(p: Puzzle): { fen: string; lastMove: { from: string; to: string }; side: 'w' | 'b' } {
  const c = new Chess(p.fen);
  const m = c.move({ from: p.moves[0].slice(0, 2), to: p.moves[0].slice(2, 4), promotion: p.moves[0][4] });
  return { fen: c.fen(), lastMove: { from: m.from, to: m.to }, side: c.turn() };
}

export function mateIn(p: Puzzle): number | null {
  const t = p.themes.find((x) => /^mateIn\d$/.test(x));
  return t ? Number(t.slice(6)) : null;
}

export function puzzleTitle(p: Puzzle): string {
  const th = p.themes.find((x) => THEME_LABELS[x] && !GENERIC.has(x));
  return t.puzzles.heading(t.common.side[puzzleStart(p).side], mateIn(p), th ? THEME_LABELS[th] : null);
}

const GENERIC = new Set(['short', 'long', 'veryLong', 'oneMove', 'middlegame', 'opening', 'endgame', 'advantage', 'crushing', 'equality', 'master', 'masterVsMaster', 'superGM']);

export const THEME_LABELS: Record<string, string> = t.puzzles.themes;

/** Themes the player can pick in Custom mode. */
export const CUSTOM_THEMES = ['fork', 'pin', 'skewer', 'discoveredAttack', 'hangingPiece', 'sacrifice', 'deflection', 'backRankMate', 'mateIn1', 'mateIn2', 'promotion', 'endgame'];

/** Solve rate per theme, for themes with enough attempts. */
export function themeStats(attempts: PuzzleAttempt[], min = 4): { theme: string; pct: number; solved: number; n: number }[] {
  const by = new Map<string, { s: number; n: number }>();
  for (const a of attempts) {
    for (const th of new Set(a.themes ?? [])) {
      if (!Object.hasOwn(THEME_LABELS, th) || (GENERIC.has(th) && !CUSTOM_THEMES.includes(th))) continue;
      const v = by.get(th) ?? { s: 0, n: 0 };
      v.n++; if (a.solved && !a.usedHint) v.s++;
      by.set(th, v);
    }
  }
  return [...by.entries()].filter(([, v]) => v.n >= min).map(([theme, v]) => ({ theme, solved: v.s, pct: Math.round((v.s / v.n) * 100), n: v.n }))
    .sort((a, b) => a.pct - b.pct);
}
