// Move ratings and accuracy from Stockfish evaluations before and after each move.
import { Chess, type Move, type Square } from 'chess.js';
import type { Game, MoveRating } from './types';
import { evaluate, winChance, terminalCp, type EvalResult } from './engine';
import { ecoAt, identifyEcoFens } from './eco';
import { t } from '../content/strings';
import { moverColor } from './awards';

export const REVIEW_DEPTH = 16;
const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** Static exchange: what the side to move wins by capturing on `sq` (in pawns, >= 0). */
export function see(fen: string, sq: string): number {
  return seeOn(new Chess(fen), sq as Square, 0);
}

/**
 * The exchange on one board, by making and undoing moves (no FEN parsing per step), and only
 * generating moves for the pieces that attack the square: this runs on every move in a game.
 */
function seeOn(c: Chess, sq: Square, depth: number): number {
  if (depth > 12) return 0;
  const target = c.get(sq);
  if (!target) return 0;
  let m: Move | null = null;
  for (const from of c.attackers(sq, c.turn())) {
    for (const x of c.moves({ square: from, verbose: true })) {
      if (x.to === sq && x.flags.includes('c') && (!m || VAL[x.piece] < VAL[m.piece])) m = x;
    }
  }
  if (!m) return 0;
  c.move(m);
  const gain = VAL[target.type] + (m.promotion ? VAL[m.promotion] - 1 : 0) - seeOn(c, sq, depth + 1);
  c.undo();
  return Math.max(0, gain);
}

/** Material (in pawns) the mover gives up with this move, by static exchange. */
export function sacrificeSize(fenBefore: string, uci: string): number {
  const c = new Chess(fenBefore);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  if (!m) return 0;
  if (c.isCheckmate()) return 0;
  const captured = m.captured ? VAL[m.captured] : 0;
  let worst = 0;
  for (const row of c.board()) for (const p of row) {
    if (p && p.color === m.color && p.type !== 'k') worst = Math.max(worst, seeOn(c, p.square, 0));
  }
  return worst - captured;
}

export function accuracyOf(loss: number): number {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
}

export interface ReviewMove {
  san: string; uci: string; fen: string; fenBefore: string; evalCp: number; mate: number | null;
  best: string; bestSan: string; bestUci: string; bestPv: string[]; rating: MoveRating; loss: number; winAfter: number;
  color: 'w' | 'b';
}

/** Rate every move. `evals[i]` is the analysis of the position before ply i; evals[n] is the final position. */
export function classifyMoves(startFen: string, sans: string[], evals: EvalResult[]): ReviewMove[] {
  const c = new Chess(startFen);
  const out: ReviewMove[] = [];
  for (let i = 0; i < sans.length; i++) {
    const before = c.fen();
    const legalCount = c.moves().length;
    const m = c.move(sans[i]);
    const after = c.fen();
    const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
    const e0 = evals[i], e1 = evals[i + 1];
    const bestLine = e0.lines[0];
    const bestScore = bestLine?.score ?? 0;
    const term = terminalCp(after);
    const playedScore = bestLine && bestLine.uci === uci ? bestScore
      : term !== null ? (m.color === 'w' ? term : -term)
      : -(e1.lines[0]?.score ?? 0);
    const wBest = winChance(bestScore), wPlayed = winChance(playedScore);
    const loss = Math.max(0, wBest - wPlayed);
    const isBest = !!bestLine && bestLine.uci === uci;
    const second = e0.lines[1];

    let rating: MoveRating;
    if (i < 24 && ecoAt(after)) rating = 'book';
    else if (legalCount === 1) rating = 'forced';
    else if ((isBest || loss <= 2) && wPlayed >= 50 && sacrificeSize(before, uci) >= 2) rating = 'brilliant';
    else if (isBest && second && winChance(second.score) <= wBest - 10) rating = 'great';
    else if (isBest) rating = 'best';
    else if (loss <= 2) rating = 'excellent';
    else if (loss <= 5) rating = 'good';
    else if (loss <= 10) rating = 'inaccuracy';
    else if (loss <= 20) rating = 'mistake';
    else if (i > 0 && ['mistake', 'blunder'].includes(out[i - 1].rating) && wBest >= 80 && wPlayed < 65) rating = 'miss';
    else rating = 'blunder';

    const whiteAfter = term !== null ? term : (e1.lines[0]?.cp ?? 0);
    out.push({
      san: m.san, uci, fen: after, fenBefore: before, evalCp: whiteAfter, mate: term === null ? e1.lines[0]?.mate ?? null : null,
      best: bestLine?.san ?? m.san, bestSan: bestLine?.san ?? m.san, bestUci: bestLine?.uci ?? uci, bestPv: bestLine?.pv ?? [],
      rating, loss, winAfter: winChance(m.color === 'w' ? whiteAfter : -whiteAfter), color: m.color,
    });
  }
  return out;
}

export function gameAccuracy(moves: ReviewMove[]): { w: number; b: number } {
  const avg = (col: 'w' | 'b') => {
    const xs = moves.filter((m) => m.color === col).map((m) => accuracyOf(m.loss));
    return xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0;
  };
  return { w: avg('w'), b: avg('b') };
}

/** Tempo's single-game estimate, not a calibrated Elo or an update to the player profile.
 * Ignore theory and forced replies. A small prior of four average decisions
 * reduces extreme scores in short games. Round to 50 to avoid false precision.
 */
export function gamePerformance(moves: ReviewMove[], side: 'w' | 'b'): number | null {
  const decisions = moves.filter(m => m.color === side && m.rating !== 'book' &&
    m.rating !== 'forced' && Number.isFinite(m.loss));
  if (decisions.length < 5) return null;
  const total = decisions.reduce((sum, m) => sum + accuracyOf(m.loss), 0);
  const quality = (total + 4 * 75) / (decisions.length + 4);
  // Heuristic scale: 60% ≈ 600, 75% ≈ 1200, 90% ≈ 2000.
  return Math.round((200 + 2500 * (quality / 100) ** 3.2) / 50) * 50;
}

/** Full review of a stored game; reports progress 0..1. */
export async function analyseGame(g: Game, onProgress?: (p: number) => void): Promise<{ moves: ReviewMove[]; accuracy: { w: number; b: number } }> {
  const start = g.startFen ?? new Chess().fen();
  const sans = sansOf(g);
  const c = new Chess(start);
  const fens = [c.fen()];
  for (const s of sans) { c.move(s); fens.push(c.fen()); }
  await identifyEcoFens(fens.slice(1, 26)).catch(() => {});
  const evals: EvalResult[] = [];
  for (let i = 0; i < fens.length; i++) {
    evals.push(await evaluate(fens[i], REVIEW_DEPTH, 2));
    onProgress?.((i + 1) / fens.length);
  }
  const moves = classifyMoves(start, sans, evals);
  return { moves, accuracy: gameAccuracy(moves) };
}

export function sansOf(g: Game): string[] {
  const c = new Chess();
  c.loadPgn(g.pgn); // custom start positions travel in the PGN's FEN header
  return c.history();
}

/** Otto's line for a move, from its rating and the best move. */
export function coachLine(m: ReviewMove, moveNo: string, isPlayer: boolean): { title: string; text: string } {
  const mateIn = m.mate && (m.mate > 0) === (m.color === 'w') ? Math.abs(m.mate) : null;
  let stalemate = false;
  try { stalemate = new Chess(m.fen).isStalemate(); } catch { /* ignore */ }
  return t.coach({ rating: m.rating, san: m.san, bestSan: m.bestSan, mv: `${moveNo}${m.san}`, isPlayer, mateIn, stalemate });
}

export function moveNumberLabel(fenBefore: string): string {
  const p = fenBefore.split(' ');
  return p[1] === 'w' ? `${p[5]}. ` : `${p[5]}... `;
}

export { moverColor };

/**
 * Quick rating for one move during a game, from two single-line evaluations
 * (the position before and after). Same thresholds as the full review, without
 * Great and Miss, which need a second line or the previous move.
 */
export function rateLive(fenBefore: string, evBefore: EvalResult, uci: string, fenAfter: string, evAfter: EvalResult, ply: number): MoveRating {
  const c = new Chess(fenBefore);
  const legalCount = c.moves().length;
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const bestLine = evBefore.lines[0];
  const bestScore = bestLine?.score ?? 0;
  const term = terminalCp(fenAfter);
  const isBest = !!bestLine && bestLine.uci === uci;
  const playedScore = isBest ? bestScore : term !== null ? (m.color === 'w' ? term : -term) : -(evAfter.lines[0]?.score ?? 0);
  const wPlayed = winChance(playedScore);
  const loss = Math.max(0, winChance(bestScore) - wPlayed);
  if (ply < 24 && ecoAt(fenAfter)) return 'book';
  if (legalCount === 1) return 'forced';
  if ((isBest || loss <= 2) && wPlayed >= 50 && sacrificeSize(fenBefore, uci) >= 2) return 'brilliant';
  if (isBest) return 'best';
  if (loss <= 2) return 'excellent';
  if (loss <= 5) return 'good';
  if (loss <= 10) return 'inaccuracy';
  if (loss <= 20) return 'mistake';
  return 'blunder';
}
