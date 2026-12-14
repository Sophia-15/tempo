import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHARACTERS, characterById } from '../data/characters';
import { Chess, Square } from 'chess.js';
import {
  BoardArrow,
  EngineDifficulty,
  EngineEval,
  EngineLine,
  MoveClassification,
  ParsedMove,
  PieceColor,
  PieceType,
} from '../types/chess';
import { StockfishWorkerClient } from '../engine/stockfishService';
import { classifySingleMove } from '../engine/analysisEngine';
import { detectOpening, loadEcoDatabase } from '../data/openings';
import { soundManager } from '../utils/sound';
import { CLASSIFICATION_META } from '../components/ClassificationBadge';

/* ------------------------------------------------------------------ */
/* Opponent levels. Below ~1300 Stockfish can't play weakly enough on   */
/* its own, so a share of the bot's moves are picked at random.         */
/* ------------------------------------------------------------------ */

export interface CoachLevel {
  id: string;
  label: string;
  elo: number;
  /** Share of moves chosen at random instead of by the engine (0..1). */
  randomness: number;
  engine: EngineDifficulty;
}

export const COACH_LEVELS: CoachLevel[] = CHARACTERS.map((c) => ({
  id: c.id,
  label: c.level,
  elo: c.rating,
  randomness: c.randomness,
  engine: c.engine,
}));

export type ColorChoice = PieceColor | 'random';
export type CoachPhase = 'setup' | 'playing' | 'over';

export interface PlayedMove {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  color: PieceColor;
  fenBefore: string;
  fenAfter: string;
  byUser: boolean;
  classification?: MoveClassification;
}

export interface CoachMessage {
  id: number;
  text: string;
  tone: 'neutral' | 'good' | 'bad' | 'hint';
  classification?: MoveClassification;
}

/** Time to type out and read a coach remark (typing runs at about 11 ms per character). */
const readingPause = (text: string) => Math.min(3200, Math.max(1400, 900 + text.length * 30));

/** Longest we wait for one engine answer before restarting the engine and moving on. */
const ENGINE_TIMEOUT_MS = 8000;
/** After this long, the waiting indicator adds a "still thinking" note. */
const SLOW_NOTICE_MS = 4000;

class EngineTimeout extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new EngineTimeout('Engine did not answer in time')), ms);
    p.then(
      (v) => {
        window.clearTimeout(t);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(t);
        reject(e);
      }
    );
  });
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/** How long a rated move stays tinted and badged on the board, then how long it fades. */
const FLASH_MS = 2500;
const FLASH_FADE_MS = 400;

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EVAL_DEPTH = 12;

const PIECE_NAMES: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const GREETINGS = [
  'Nothing like a friendly game to learn something new!',
  "Let's play. I'll tell you what I think of your moves.",
  'Ready when you are. Take your time on each move.',
];

const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function soundFor(move: { san: string; captured?: string; promotion?: string; flags: string }) {
  if (move.san.includes('#')) return soundManager.playGameEnd();
  if (move.san.includes('+')) return soundManager.playCheck();
  if (move.flags.includes('k') || move.flags.includes('q')) return soundManager.playCastle();
  if (move.promotion) return soundManager.playPromote();
  if (move.captured) return soundManager.playCapture();
  soundManager.playMove();
}

function gameOverText(chess: Chess, userColor: PieceColor): { text: string; winner: PieceColor | null } {
  if (chess.isCheckmate()) {
    const winner: PieceColor = chess.turn() === 'w' ? 'b' : 'w';
    return winner === userColor
      ? { text: 'Checkmate! You won. Great game.', winner }
      : { text: "Checkmate. Let's review it together and see where it turned.", winner };
  }
  if (chess.isStalemate()) return { text: "Stalemate. It's a draw.", winner: null };
  if (chess.isThreefoldRepetition()) return { text: "Draw by repetition.", winner: null };
  if (chess.isInsufficientMaterial()) return { text: 'Draw: not enough material left to mate.', winner: null };
  return { text: 'Draw.', winner: null };
}


const PIECE_VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/**
 * A short, plain-language reason for a move, like a coach would say it:
 * "It develops a piece and attacks my queen."
 */
function moveReason(fenBefore: string, san: string, ply: number): string | null {
  const chess = new Chess(fenBefore);
  let m;
  try {
    m = chess.move(san);
  } catch {
    return null;
  }
  const reasons: string[] = [];
  const them: PieceColor = m.color === 'w' ? 'b' : 'w';

  if (m.flags.includes('k') || m.flags.includes('q')) return 'It tucks your king away to safety.';
  if (m.captured) reasons.push(`wins my ${PIECE_NAMES[m.captured as PieceType]}`);

  // Opponent pieces the moved piece now attacks (only worth mentioning if valuable or undefended)
  const targets: PieceType[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== them || cell.type === 'k') continue;
      if (!chess.attackers(cell.square, m.color).includes(m.to as Square)) continue;
      const defended = chess.isAttacked(cell.square, them);
      if (PIECE_VALUE[cell.type as PieceType] > PIECE_VALUE[m.piece as PieceType] || !defended) {
        targets.push(cell.type as PieceType);
      }
    }
  }
  if (san.includes('+')) reasons.push('puts my king in check');
  else if (targets.length) {
    const best = targets.sort((a, b) => PIECE_VALUE[b] - PIECE_VALUE[a])[0];
    reasons.push(`attacks my ${PIECE_NAMES[best]}`);
  }

  const backRank = m.color === 'w' ? '1' : '8';
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === backRank && ply <= 24) reasons.unshift('develops a piece');
  if (m.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(m.to) && ply <= 16) reasons.unshift('claims the center');

  if (!reasons.length) return null;
  const list = reasons.slice(0, 2).join(' and ');
  return `It ${list}.`;
}

export function usePlayCoach({ onFlipToSide }: { onFlipToSide: (side: PieceColor) => void }) {
  const [phase, setPhase] = useState<CoachPhase>('setup');
  const [levelId, setLevelId] = useState<string>('biscuit');
  const [colorChoice, setColorChoice] = useState<ColorChoice>('w');
  const [userColor, setUserColor] = useState<PieceColor>('w');
  const [moves, setMoves] = useState<PlayedMove[]>([]);
  const [messages, setMessages] = useState<CoachMessage[]>([
    { id: 0, text: pick(GREETINGS), tone: 'neutral' },
  ]);
  const [isThinking, setIsThinking] = useState(false);
  // Engine work the user is waiting on that isn't the opponent's move: rating a move, a hint.
  const [workCount, setWorkCount] = useState(0);
  const isWorking = workCount > 0;
  const [isSlow, setIsSlow] = useState(false);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [hintStage, setHintStage] = useState(0);
  const [result, setResult] = useState<{ text: string; winner: PieceColor | null } | null>(null);
  const [openingName, setOpeningName] = useState('');
  // A just-rated move: its squares are tinted and badged briefly, then it fades away.
  const [flash, setFlash] = useState<{ ply: number; classification: MoveClassification; fading: boolean } | null>(null);
  const flashTimersRef = useRef<number[]>([]);

  const clientRef = useRef<StockfishWorkerClient | null>(null);
  const tokenRef = useRef(0);
  const abortRef = useRef<AbortController>(new AbortController());
  const evalCacheRef = useRef(new Map<string, Promise<{ primary: EngineEval; lines: EngineLine[] }>>());
  const openingRef = useRef('');
  const msgIdRef = useRef(1);

  const level = COACH_LEVELS.find((l) => l.id === levelId) ?? COACH_LEVELS[2];
  const fen = moves.length ? moves[moves.length - 1].fenAfter : START_FEN;

  useEffect(() => {
    clientRef.current = new StockfishWorkerClient('lite');
    loadEcoDatabase().catch(() => {});
    return () => {
      abortRef.current.abort();
      clientRef.current?.terminate();
    };
  }, []);

  const say = useCallback((text: string, tone: CoachMessage['tone'] = 'neutral', classification?: MoveClassification) => {
    setMessages((prev) => [...prev.slice(-1), { id: msgIdRef.current++, text, tone, classification }]);
  }, []);

  /** Invalidate everything in flight (takeback, resign, new game). */
  const clearFlash = useCallback(() => {
    flashTimersRef.current.forEach((t) => window.clearTimeout(t));
    flashTimersRef.current = [];
    setFlash(null);
  }, []);

  const showFlash = useCallback(
    (ply: number, classification: MoveClassification) => {
      clearFlash();
      setFlash({ ply, classification, fading: false });
      flashTimersRef.current = [
        window.setTimeout(() => setFlash((f) => (f && f.ply === ply ? { ...f, fading: true } : f)), FLASH_MS),
        window.setTimeout(() => setFlash((f) => (f && f.ply === ply ? null : f)), FLASH_MS + FLASH_FADE_MS),
      ];
    },
    [clearFlash]
  );

  useEffect(() => () => flashTimersRef.current.forEach((t) => window.clearTimeout(t)), []);

  const cancelInFlight = useCallback(() => {
    clearFlash();
    tokenRef.current += 1;
    abortRef.current.abort();
    abortRef.current = new AbortController();
    setIsThinking(false);
    return { token: tokenRef.current, signal: abortRef.current.signal };
  }, [clearFlash]);

  /** A stuck engine is replaced with a fresh one; cached answers that never came are dropped. */
  const restartEngine = useCallback(() => {
    clientRef.current?.terminate();
    evalCacheRef.current.clear();
  }, []);

  const evaluate = useCallback(
    async (f: string, signal: AbortSignal) => {
      // Share one engine request per position; forget it if it fails so it can be retried
      let p = evalCacheRef.current.get(f);
      if (!p) {
        p = withTimeout(clientRef.current!.evaluatePosition(f, EVAL_DEPTH, 2, signal), ENGINE_TIMEOUT_MS);
        evalCacheRef.current.set(f, p);
        p.catch((e) => {
          evalCacheRef.current.delete(f);
          if (e instanceof EngineTimeout) restartEngine();
        });
      }
      return p;
    },
    [restartEngine]
  );

  /** Count engine work the user is waiting on, so the panel can show it. */
  const tracked = useCallback(async <T,>(work: Promise<T>): Promise<T> => {
    setWorkCount((n) => n + 1);
    try {
      return await work;
    } finally {
      setWorkCount((n) => Math.max(0, n - 1));
    }
  }, []);

  useEffect(() => {
    if (!isThinking && !isWorking) return;
    const t = window.setTimeout(() => setIsSlow(true), SLOW_NOTICE_MS);
    return () => {
      window.clearTimeout(t);
      setIsSlow(false);
    };
  }, [isThinking, isWorking]);

  const pickBotMove = useCallback(
    async (f: string, signal: AbortSignal): Promise<string> => {
      const chess = new Chess(f);
      const legal = chess.moves({ verbose: true });
      if (legal.length === 0) return '';
      if (Math.random() < level.randomness) {
        // Weak bots: a random move, with a soft preference for captures and checks
        const tempting = legal.filter((m) => m.captured || m.san.includes('+'));
        const pool = tempting.length && Math.random() < 0.5 ? tempting : legal;
        const m = pick(pool);
        return `${m.from}${m.to}${m.promotion || ''}`;
      }
      try {
        return await withTimeout(clientRef.current!.getBestMoveForDifficulty(f, level.engine, signal), ENGINE_TIMEOUT_MS);
      } catch (e) {
        if (isAbort(e) || signal.aborted) throw e;
        // Engine stalled or failed: restart it and play a sensible quick move instead of freezing.
        restartEngine();
        const tempting = legal.filter((m) => m.captured || m.san.includes('+'));
        const m = pick(tempting.length ? tempting : legal);
        return `${m.from}${m.to}${m.promotion || ''}`;
      }
    },
    [level, restartEngine]
  );

  const finishIfOver = useCallback(
    (chess: Chess, uc: PieceColor) => {
      if (!chess.isGameOver()) return false;
      const r = gameOverText(chess, uc);
      setResult(r);
      setPhase('over');
      say(r.text, r.winner === uc ? 'good' : r.winner ? 'bad' : 'neutral');
      soundManager.playGameEnd();
      return true;
    },
    [say]
  );

  /** Engine-rate the last move of `history`; null if cancelled. Records it on the move and flashes it. */
  const rateMove = useCallback(
    async (history: PlayedMove[], token: number, signal: AbortSignal) => {
      const mv = history[history.length - 1];
      const before = await evaluate(mv.fenBefore, signal);
      const after = await evaluate(mv.fenAfter, signal);
      if (tokenRef.current !== token) return null;
      const chess = new Chess(mv.fenBefore);
      const v = chess.move(mv.san);
      const parsed: ParsedMove = {
        ply: mv.ply,
        moveNumber: Math.ceil(mv.ply / 2),
        color: mv.color,
        san: mv.san,
        uci: mv.uci,
        from: mv.from,
        to: mv.to,
        piece: v.piece as PieceType,
        captured: v.captured as PieceType | undefined,
        promotion: v.promotion as PieceType | undefined,
        flags: v.flags,
        fenBefore: mv.fenBefore,
        fenAfter: mv.fenAfter,
      };
      const op = detectOpening(history.map((m) => m.san));
      const analyzed = classifySingleMove({
        move: parsed,
        evalBefore: before.primary,
        linesBefore: before.lines,
        evalAfter: after.primary,
        bestMoveUci: before.primary.bestMoveUci,
        bookDepth: op.bookDepth >= mv.ply ? mv.ply : 0,
        prevWasBlunderOrMistake: false,
        openingName: op.name,
      });
      if (op.name && op.bookDepth >= mv.ply) {
        openingRef.current = op.name;
        setOpeningName(op.name);
      }

      setMoves((prev) => prev.map((m) => (m.ply === mv.ply ? { ...m, classification: analyzed.classification } : m)));
      showFlash(mv.ply, analyzed.classification);
      return analyzed;
    },
    [evaluate, showFlash]
  );

  const botMove = useCallback(
    async (history: PlayedMove[], uc: PieceColor, token: number, signal: AbortSignal) => {
      const f = history.length ? history[history.length - 1].fenAfter : START_FEN;
      setIsThinking(true);
      const started = performance.now();
      let uci = '';
      try {
        uci = await pickBotMove(f, signal);
      } catch {
        return;
      }
      // Human-feeling pause, so replies never snap back instantly
      const minThink = 900 + Math.random() * 900;
      const remaining = minThink - (performance.now() - started);
      if (remaining > 0) await sleep(remaining);
      if (tokenRef.current !== token || signal.aborted || !uci) return;

      const chess = new Chess(f);
      const played = chess.move({
        from: uci.slice(0, 2) as Square,
        to: uci.slice(2, 4) as Square,
        promotion: (uci[4] as PieceType) || undefined,
      });
      const record: PlayedMove = {
        ply: history.length + 1,
        san: played.san,
        uci,
        from: played.from,
        to: played.to,
        color: played.color,
        fenBefore: f,
        fenAfter: chess.fen(),
        byUser: false,
      };
      const next = [...history, record];
      // Append rather than replace: ratings that arrived meanwhile live only in state.
      setMoves((prev) => [...prev, record]);
      setIsThinking(false);
      soundFor(played);

      // Short, occasional remarks about the bot's own move
      const op = detectOpening(next.map((m) => m.san));
      if (op.name && op.bookDepth >= next.length) {
        if (openingRef.current !== op.name) say(`That's the ${op.name}.`);
        openingRef.current = op.name;
        setOpeningName(op.name);
      } else if (played.san.includes('#')) {
        // handled by game over
      } else if (played.san.includes('+')) {
        say('Check.');
      } else if (played.captured) {
        say(`I'm taking your ${PIECE_NAMES[played.captured as PieceType]}.`);
      }

      if (finishIfOver(chess, uc)) return;
      // Rate the opponent's move too (this also warms up the evaluation for the user's turn)
      rateMove(next, token, signal).catch(() => {});
    },
    [pickBotMove, finishIfOver, rateMove, say]
  );

  const startGame = useCallback(() => {
    const { token, signal } = cancelInFlight();
    const uc: PieceColor = colorChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : colorChoice;
    setUserColor(uc);
    onFlipToSide(uc);
    setMoves([]);
    setResult(null);
    setOpeningName('');
    openingRef.current = '';
    setHintArrow(null);
    setHintStage(0);
    setPhase('playing');
    setMessages([
      { id: msgIdRef.current++, text: characterById(levelId).quote, tone: 'neutral' },
      {
        id: msgIdRef.current++,
        text: uc === 'w' ? 'You have the white pieces. Your move!' : "You're black. I'll start.",
        tone: 'neutral',
      },
    ]);
    clientRef.current?.newGame(signal).catch(() => {});
    if (uc === 'b') botMove([], uc, token, signal);
    else evaluate(START_FEN, signal).catch(() => {});
  }, [cancelInFlight, colorChoice, onFlipToSide, botMove, evaluate, levelId]);

  const coachUserMove = useCallback(
    async (history: PlayedMove[], token: number, signal: AbortSignal): Promise<string> => {
      const mv = history[history.length - 1];
      try {
        const analyzed = await tracked(rateMove(history, token, signal));
        if (!analyzed || tokenRef.current !== token) return '';
        const bad = ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(analyzed.classification);
        const great = ['brilliant', 'great'].includes(analyzed.classification);
        let text: string;
        if (bad) {
          text = `${analyzed.coachTitle}. ${analyzed.coachMessage}`;
        } else {
          const why = analyzed.classification === 'book' ? null : moveReason(mv.fenBefore, mv.san, mv.ply);
          text = why ? `${analyzed.coachTitle}. ${why}` : great ? `${analyzed.coachTitle}. ${analyzed.coachMessage}` : `${analyzed.coachTitle}.`;
        }
        say(text.replace(/\.\.$/, '.'), bad ? 'bad' : great ? 'good' : 'neutral', analyzed.classification);
        if (great) soundManager.playBrilliant();
        return text;
      } catch {
        // aborted or engine unavailable: stay quiet
        return '';
      }
    },
    [rateMove, say, tracked]
  );

  const handleUserMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (phase !== 'playing' || isThinking) return false;
      const chess = new Chess(fen);
      if (chess.turn() !== userColor) return false;
      let played;
      try {
        played = chess.move({ from: from as Square, to: to as Square, promotion: promotion || 'q' });
      } catch {
        return false;
      }
      const record: PlayedMove = {
        ply: moves.length + 1,
        san: played.san,
        uci: `${played.from}${played.to}${played.promotion || ''}`,
        from: played.from,
        to: played.to,
        color: played.color,
        fenBefore: fen,
        fenAfter: chess.fen(),
        byUser: true,
      };
      const next = [...moves, record];
      setMoves((prev) => [...prev, record]);
      setHintArrow(null);
      setHintStage(0);
      soundFor(played);

      const token = tokenRef.current;
      const signal = abortRef.current.signal;
      (async () => {
        const said = await coachUserMove(next, token, signal);
        if (tokenRef.current !== token) return;
        if (finishIfOver(chess, userColor)) return;
        // Let the rating type out and be read before the opponent starts to move.
        if (said) await sleep(readingPause(said));
        if (tokenRef.current !== token || signal.aborted) return;
        botMove(next, userColor, token, signal);
      })();
      return true;
    },
    [phase, isThinking, fen, userColor, moves, coachUserMove, finishIfOver, botMove]
  );

  const requestHint = useCallback(async () => {
    if (phase !== 'playing' || isThinking) return;
    if ((fen.split(' ')[1] as PieceColor) !== userColor) return; // only on your own turn
    const signal = abortRef.current.signal;
    const token = tokenRef.current;
    const at = fen;
    try {
      const res = await tracked(evaluate(at, signal));
      if (tokenRef.current !== token) return;
      const best = res.primary.bestMoveUci;
      if (!best) return;
      const chess = new Chess(at);
      const piece = chess.get(best.slice(0, 2) as Square);
      const isCastle = piece?.type === 'k' && Math.abs(best.charCodeAt(0) - best.charCodeAt(2)) === 2;
      if (hintStage === 0 && piece) {
        say(isCastle ? 'Hint: think about castling.' : `Hint: look at your ${PIECE_NAMES[piece.type as PieceType]} on ${best.slice(0, 2)}.`, 'hint');
        setHintStage(1);
      } else {
        setHintArrow({ from: best.slice(0, 2), to: best.slice(2, 4), color: '#F08A24', opacity: 0.85 });
        say('Hint: follow the orange arrow.', 'hint');
        setHintStage(2);
      }
    } catch (e) {
      if (!isAbort(e) && tokenRef.current === token) say("Sorry, I couldn't work out a hint just now. Try again.", 'hint');
    }
  }, [phase, isThinking, fen, userColor, evaluate, hintStage, say, tracked]);

  const takeback = useCallback(() => {
    if (phase !== 'playing' || moves.length === 0) return;
    const { signal } = cancelInFlight();
    // Undo back to (and including) the user's last move
    let cut = moves.length - 1;
    while (cut >= 0 && !moves[cut].byUser) cut--;
    if (cut < 0) return;
    const next = moves.slice(0, cut);
    setMoves(next);
    setHintArrow(null);
    setHintStage(0);
    say('Sure, take it back. Try another idea.');
    evaluate(next.length ? next[next.length - 1].fenAfter : START_FEN, signal).catch(() => {});
  }, [phase, moves, cancelInFlight, say, evaluate]);

  const resign = useCallback(() => {
    if (phase !== 'playing') return;
    cancelInFlight();
    const r = { text: "You resigned. Let's review it together and see where it turned.", winner: (userColor === 'w' ? 'b' : 'w') as PieceColor };
    setResult(r);
    setPhase('over');
    say(r.text);
    soundManager.playGameEnd();
  }, [phase, cancelInFlight, userColor, say]);

  const backToSetup = useCallback(() => {
    cancelInFlight();
    setPhase('setup');
    setMoves([]);
    setResult(null);
    setOpeningName('');
    openingRef.current = '';
    setHintArrow(null);
    setMessages([{ id: msgIdRef.current++, text: 'Up for another one? Pick a level.', tone: 'neutral' }]);
  }, [cancelInFlight]);

  const getPgn = useCallback(() => {
    const chess = new Chess();
    for (const m of moves) chess.move(m.san);
    const bot = characterById(level.id).name;
    chess.header('White', userColor === 'w' ? 'You' : bot, 'Black', userColor === 'b' ? 'You' : bot);
    if (userColor === 'w') chess.header('BlackElo', String(level.elo));
    else chess.header('WhiteElo', String(level.elo));
    let res = '*';
    if (result) res = result.winner === 'w' ? '1-0' : result.winner === 'b' ? '0-1' : '1/2-1/2';
    chess.header('Result', res);
    return chess.pgn();
  }, [moves, level, userColor, result]);

  const boardDisplay = useMemo(() => {
    const last = moves[moves.length - 1];
    const flashing = flash && last && flash.ply === last.ply ? flash : null;
    const turn = fen.split(' ')[1] as PieceColor;
    return {
      fen,
      lastMove: last ? { from: last.from, to: last.to } : null,
      arrows: hintArrow ? [hintArrow] : [],
      classification: flashing ? flashing.classification : null,
      lastMoveTint: flashing ? CLASSIFICATION_META[flashing.classification].color : null,
      flashFading: Boolean(flashing?.fading),
      interactive: phase === 'playing' && !isThinking && turn === userColor,
    };
  }, [moves, fen, hintArrow, phase, isThinking, userColor, flash]);

  return {
    phase,
    level,
    levelId,
    setLevelId,
    colorChoice,
    setColorChoice,
    userColor,
    moves,
    messages,
    isThinking,
    isWorking,
    isSlow,
    result,
    openingName,
    boardDisplay,
    startGame,
    handleUserMove,
    requestHint,
    takeback,
    resign,
    backToSetup,
    getPgn,
  };
}
