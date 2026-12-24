// Our puzzle rating: Glicko-2 with a score between 0 and 1 instead of a plain win or loss.
// Like chess.com, speed counts: a quick solve is a full win, a slow one earns less and,
// past a point, scores below what the rating expects, so it can cost points.
import type { Puzzle, Rating } from './types';
import { glicko2 } from './rating';

/** How sure we are of a puzzle's own rating (Lichess ratings are well settled). */
export const PUZZLE_RD = 75;

/** Scores, all tunable. */
const SLOW_FLOOR = 0.35;   // a correct but very slow solve
const SLOW_AFTER = 4;      // times the target time at which the floor is reached
const PARTIAL_MAX = 0.2;   // failed: up to this much for the moves found before the mistake

/** Moves the player has to find (the first move in the line is the opponent's). */
export function playerMoves(p: Puzzle): number {
  return Math.max(1, Math.floor(p.moves.length / 2));
}

/** Seconds a player at the puzzle's level should need: longer lines and harder puzzles get more time. */
export function targetSeconds(p: Puzzle): number {
  const level = Math.min(1.6, Math.max(0.7, p.rating / 1500));
  return Math.round((10 + 12 * playerMoves(p)) * level);
}

export interface Attempt { solved: boolean; usedHint: boolean; hintAfterMiss: boolean; seconds: number; correctMoves: number }
export type Speed = 'fast' | 'ok' | 'slow';

/** The game score this attempt counts as, from 0 (loss) to 1 (win). */
function puzzleScore(p: Puzzle, a: Attempt): number {
  if (!a.solved) return PARTIAL_MAX * Math.min(1, a.correctMoves / playerMoves(p));
  const T = targetSeconds(p);
  if (a.seconds <= T) return 1;
  const over = Math.min(1, (a.seconds - T) / ((SLOW_AFTER - 1) * T));
  return 1 - over * (1 - SLOW_FLOOR);
}

export function speedOf(p: Puzzle, seconds: number): Speed {
  const T = targetSeconds(p);
  return seconds <= T * 0.5 ? 'fast' : seconds <= T ? 'ok' : 'slow';
}

export function ratePuzzle(r: Rating, p: Puzzle, a: Attempt): Rating {
  if (a.usedHint) {
    // A miss before the first hint counts as a loss, without credit for assisted moves.
    return a.hintAfterMiss ? glicko2(r, p.rating, PUZZLE_RD, 0) : r;
  }
  return glicko2(r, p.rating, PUZZLE_RD, puzzleScore(p, a));
}

/** Shown with a "?" until we know the player well enough. */
export function isProvisional(r: Pick<Rating, 'rd'>): boolean {
  return r.rd > 110;
}
