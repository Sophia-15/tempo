// Puzzle Points (XP that never goes down), tiers and levels.
import { t } from '../content/strings';
import type { Difficulty } from './types';

export const TIERS: readonly string[] = t.puzzles.tiers;
export const LEVELS_PER_TIER = 20;

/** Points needed to finish level n (1-based) of tier t (0-based). */
export function levelCost(n: number, t: number): number {
  return Math.round(100 * (1 + 0.15 * (n - 1)) * (1 + 0.5 * t));
}

export const SEASON_POINTS = (() => {
  let s = 0;
  for (let t = 0; t < TIERS.length; t++) for (let n = 1; n <= LEVELS_PER_TIER; n++) s += levelCost(n, t);
  return s;
})();

export interface TierPos {
  season: number; tier: number; tierName: string; level: number; // level 1..20 being worked on
  into: number; need: number; // points into the current level / cost of it
}

export function tierPosition(points: number): TierPos {
  const season = Math.floor(points / SEASON_POINTS);
  let left = points - season * SEASON_POINTS;
  for (let t = 0; t < TIERS.length; t++) {
    for (let n = 1; n <= LEVELS_PER_TIER; n++) {
      const c = levelCost(n, t);
      if (left < c) return { season, tier: t, tierName: TIERS[t], level: n, into: left, need: c };
      left -= c;
    }
  }
  return { season: season + 1, tier: 0, tierName: TIERS[0], level: 1, into: 0, need: levelCost(1, 0) };
}

export interface PointsInput {
  difficulty: Difficulty; tier: number; solved: boolean; usedHint: boolean; correctMoves: number;
  solvedToday: number; // including this one
  inARow: number; // consecutive solves including this one
  newHardest: boolean; totalSolved: number; // including this one
  seconds: number;
}

export function puzzlePoints(p: PointsInput): { total: number; parts: { label: string; pts: number }[] } {
  const parts: { label: string; pts: number }[] = [];
  if (!p.solved) return { total: 0, parts };
  if (p.usedHint) {
    parts.push({ label: t.puzzles.pointParts.withHelp, pts: Math.max(1, p.correctMoves) });
  } else {
    const base = { standard: 15, hard: 20, extra: 26, random: 15 }[p.difficulty] + 2 * p.tier;
    parts.push({ label: t.puzzles.pointParts.solved, pts: base });
    if (p.inARow > 1) parts.push({ label: t.puzzles.pointParts.inARow(p.inARow), pts: Math.min(25, 5 * (p.inARow - 1)) });
    if (p.newHardest) parts.push({ label: t.puzzles.pointParts.hardest, pts: 50 });
    if (p.seconds < 10) parts.push({ label: t.puzzles.pointParts.fast, pts: 5 });
  }
  if (p.solvedToday === 3) parts.push({ label: t.puzzles.pointParts.third, pts: 20 });
  if ([100, 200, 500, 1000].includes(p.totalSolved)) parts.push({ label: t.puzzles.pointParts.total(p.totalSolved), pts: 100 });
  return { total: parts.reduce((s, x) => s + x.pts, 0), parts };
}
