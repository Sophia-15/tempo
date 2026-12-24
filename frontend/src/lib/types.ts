// Shared data types. Kept independent of storage so a backend can be added later.

export type MoveRating =
  | 'book' | 'forced' | 'brilliant' | 'great' | 'best' | 'excellent'
  | 'good' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder';

export type Difficulty = 'standard' | 'hard' | 'extra' | 'random';

export interface Player {
  id: string; name: string; createdAt: string;
  rapid: Rating; puzzle: Rating;
  streak: { current: number; best: number; lastDay: string; freezeWeek?: string; days?: string[] };
  /** Highest rated puzzle ever solved. */
  puzzleBest?: number;
  rushBest?: Record<string, number>;
  settings: { difficulty: Difficulty; sound: boolean };
}
export interface Rating { value: number; rd: number; vol: number; history: { date: string; value: number }[]; best?: number }

export type ChatSituation = 'start' | 'capture' | 'check' | 'playerBlunder' | 'playerBrilliant' | 'botLosing' | 'botWins' | 'playerWins' | 'draw' | 'explainBlunder' | 'explainSlip';

export interface Character {
  id: string; name: string; first: string; rating: number; level: string;
  tint: string; ink: string; avatar: string; quote: string; style: string;
  bot: { depth: number; pool: number; blunder: number; bias: BotBias; temperature: number };
  lines: Record<ChatSituation, string[]>;
}
export type BotBias = 'captures' | 'greedy' | 'queen' | 'traps' | 'quiet' | 'attack' | 'book' | 'trades';

export interface Game {
  id: string; opponentId: string; playerColor: 'w' | 'b'; timeControl: string | null;
  pgn: string; result: '1-0' | '0-1' | '1/2-1/2' | '*'; endReason: 'mate' | 'resign' | 'time' | 'stalemate' | 'draw' | 'unfinished';
  opening?: { eco: string; name: string }; playedAt: string;
  startFen?: string;
  ratingAfter?: number; ratingDelta?: number;
  playerRating?: number; opponentRating?: number;
  /** Set for games brought in from a PGN: never rated, never counted for streaks or win awards. */
  imported?: {
    white: string; black: string; whiteElo?: number; blackElo?: number; site?: string;
    source?: 'chesscom' | 'lichess' | 'pgn'; externalId?: string; externalUrl?: string;
    timeClass?: string; rated?: boolean;
  };
  review?: {
    engine?: string; targetDepth?: number;
    moves: { san: string; fen: string; evalCp: number; best: string; rating: MoveRating; loss?: number; uci?: string; bestSan?: string; winAfter?: number }[];
    accuracy: { w: number; b: number };
  };
  /** Lightweight summary returned by backend list endpoints (omitting moves array). */
  reviewSummary?: {
    accuracy: { w: number; b: number };
    brilliantW: number; brilliantB: number;
    greatW: number; greatB: number;
    blunderW: number; blunderB: number;
  };
}

export interface Puzzle { id: string; fen: string; moves: string[]; rating: number; themes: string[] }
/** Where an own puzzle comes from: a chance the player missed, a good move they found, or their checkmate. */
export type OwnPuzzleKind = 'mistake' | 'miss' | 'blunder' | 'found' | 'checkmate';
/** A puzzle from one of the player's own games. Only its owner ever sees it. */
export interface OwnPuzzle extends Puzzle {
  gameId: string; ply: number; mistake: OwnPuzzleKind; playedSan: string;
  opponentId: string; opponentName?: string; playedAt: string;
  /** Facts of the game, to name it on a card. */
  result?: Game['result']; endReason?: Game['endReason']; source?: string; timeClass?: string;
  attempts: number;
  /** The latest attempt was a clean solve. */
  solved: boolean;
  lastAttemptAt?: string;
}
export interface PuzzleAttempt {
  id?: number;
  puzzleId: string; mode: 'rated' | 'daily' | 'rush' | 'custom';
  solved: boolean; usedHint: boolean; seconds: number; ratingDelta: number; at: string;
  themes?: string[]; rating?: number;
}

export interface Opening { id: string; name: string; side: 'w' | 'b'; keyFen: string; tint: string; lines: Line[] }
export interface Line {
  id: string; name: string; moves: string[]; // SAN from move 1
}

export interface Course {
  id: string; title: string; topic: 'Openings' | 'Strategy' | 'Tactics' | 'Endgames' | 'Basics';
  minutes: number; teacherId: string; level: string; pages: LessonPage[];
}
export interface LessonPage {
  text: string; fen: string;
  /** Player's moves (SAN). Opponent replies sit between them. */
  task?: { moves: string[] };
  arrows?: { from: string; to: string }[];
  /** The last page of a course is the "Check" puzzle. */
  check?: boolean;
}
export interface Award { id: string; kind: 'achievement' | 'opening'; label: string; mark: string; color: string; earnedAt?: string }

export interface Arrow { from: string; to: string; color: string }
