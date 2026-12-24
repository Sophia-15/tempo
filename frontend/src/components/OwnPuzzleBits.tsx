// Small pieces shared by the screens that show puzzles from the player's own games.
import { useMemo } from 'react';
import { characterById } from '../content/characters';
import { t } from '../content/strings';
import { formatName, gameTitle, shortDate, sourceName } from '../lib/gameMeta';
import { isMissed, puzzleStart } from '../lib/ownPuzzles';
import type { OwnPuzzle } from '../lib/types';
import Board from './Board';

/** What the address keeps for a set of puzzles picked on another screen. */
export interface OwnRunState { ownRun: string[]; puzzleBack: string }
export const OWN_RUN = '/puzzles/own';
export const QUEUE = '/puzzles/queue';
export const runState = (puzzles: OwnPuzzle[], back: string): OwnRunState => ({ ownRun: puzzles.map((p) => p.id), puzzleBack: back });

export const gameUrl = (id: string) => `/puzzles/own?game=${encodeURIComponent(id)}`;
export const reviewUrl = (id: string, ply?: number) => `/review/${encodeURIComponent(id)}${ply === undefined ? '' : `?ply=${ply}`}`;

/** Who the game was against, and how to name it. */
export function gameOf(p: OwnPuzzle) {
  const character = p.opponentName ? null : characterById(p.opponentId);
  const name = p.opponentName || character!.first;
  // The puzzle opens on the opponent's move.
  const side = p.fen.split(' ')[1] === 'w' ? 'b' : 'w';
  return {
    name, avatar: character?.avatar, title: gameTitle(name, p.result, side),
    sub: [p.source && sourceName(p.source), formatName(p.timeClass), shortDate(p.playedAt)].filter(Boolean).join(' · '),
  };
}

export function PuzzleThumb({ puzzle }: { puzzle: OwnPuzzle }) {
  const { fen, lastMove, side } = useMemo(() => puzzleStart(puzzle), [puzzle]);
  return <Board fen={fen} orientation={side === 'w' ? 'white' : 'black'} lastMove={lastMove} label={t.a11y.boards.puzzle} still />;
}

export function KindLine({ puzzle, className = '' }: { puzzle: OwnPuzzle; className?: string }) {
  const kind = isMissed(puzzle) ? 'missed' : puzzle.mistake === 'found' ? 'found' : 'checkmate';
  return (
    <span className={`block text-[15px] ${className}`} style={{ color: kind === 'missed' ? 'var(--coral-text)' : 'var(--good-text)' }}>
      {t.ownPuzzles.kind[kind]}
    </span>
  );
}
