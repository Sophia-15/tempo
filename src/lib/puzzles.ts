// Puzzle set: a few thousand puzzles from the Lichess puzzle database (CC0), spread over ratings.
import { t } from '../content/strings';
import { Chess } from 'chess.js';
import type { Difficulty, Puzzle, PuzzleAttempt } from './types';
import { dayKey } from './streak';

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
