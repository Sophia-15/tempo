import { Chess } from 'chess.js';
import {
  AnalyzedMove,
  ClassificationCounts,
  EngineEval,
  EngineLine,
  GameReviewSummary,
  MoveClassification,
  ParsedGame,
  ParsedMove,
  PhaseTakeaway,
  PieceColor,
  PieceType,
} from '../types/chess';
import { StockfishWorkerClient, uciPvToSan } from './stockfishService';
import {
  analyzeReplyMaterialLoss,
  buildTacticalFeedback,
  computeStaticExchange,
} from './tacticalAnalyzer';
import { detectOpeningByFens, loadEcoDatabase } from '../data/openings';
import {
  countPiecesInFen,
  fetchLichessCloudEval,
  fetchSyzygyTablebase,
  tablebaseToEngineEval,
} from './chessDatabase';

const PIECE_MAT: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function evalToWhiteWinProb(ev: EngineEval): number {
  if (ev.type === 'mate') {
    return ev.value > 0 ? 1.0 : 0.0;
  }
  const clampedCp = Math.max(-1500, Math.min(1500, ev.value));
  return 1 / (1 + Math.exp(-0.00368208 * clampedCp));
}

export function evalToSideWinProb(ev: EngineEval, side: PieceColor): number {
  const whiteWp = evalToWhiteWinProb(ev);
  return side === 'w' ? whiteWp : 1 - whiteWp;
}

export function formatEvalScore(ev: EngineEval, decimals = 2): string {
  if (ev.type === 'mate') {
    const abs = Math.abs(ev.value);
    const sign = ev.value >= 0 ? '+' : '-';
    return `${sign}M${abs}`;
  }
  const pawns = ev.value / 100;
  const sign = pawns > 0.005 ? '+' : '';
  return `${sign}${pawns.toFixed(decimals)}`;
}

export function computeMoveAccuracy(winProbLoss: number): number {
  const lossPct = Math.max(0, winProbLoss * 100);
  const raw = 103.1668 * Math.exp(-0.04354 * lossPct) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

function getMaterialBalanceForSide(fen: string, side: PieceColor): number {
  const board = fen.split(' ')[0];
  let score = 0;
  for (const ch of board) {
    if (ch === '/' || (ch >= '1' && ch <= '8')) continue;
    const isWhite = ch === ch.toUpperCase();
    const pt = ch.toLowerCase() as PieceType;
    const val = PIECE_MAT[pt] || 0;
    score += (isWhite ? 1 : -1) * val;
  }
  return side === 'w' ? score : -score;
}

function isMaterialSacrifice(move: ParsedMove, evalAfter: EngineEval, bestLineUci: string[]): boolean {
  if (move.piece === 'p' || move.piece === 'k') return false;

  const afterChess = new Chess(move.fenAfter);
  if (afterChess.isCheckmate()) return false;

  const movedValue = PIECE_MAT[move.piece];
  const capturedValue = move.captured ? PIECE_MAT[move.captured] : 0;

  const oppMoves = afterChess.moves({ verbose: true });
  const canCaptureMovedPiece = oppMoves.some(
    (m) =>
      m.to === move.to &&
      (PIECE_MAT[m.piece as PieceType] < movedValue || !afterChess.isAttacked(move.to as never, move.color))
  );

  const matBefore = getMaterialBalanceForSide(move.fenBefore, move.color);
  const matAfter = getMaterialBalanceForSide(move.fenAfter, move.color);

  const pvCapturesMoved = bestLineUci.length > 0 && bestLineUci[0].slice(2, 4) === move.to;
  const evalForMover = evalToSideWinProb(evalAfter, move.color);

  return (
    (canCaptureMovedPiece || pvCapturesMoved) &&
    movedValue > capturedValue &&
    matAfter <= matBefore &&
    evalForMover >= 0.58
  );
}

function createEmptyCounts(): ClassificationCounts {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

export function classifySingleMove(params: {
  move: ParsedMove;
  evalBefore: EngineEval;
  linesBefore: EngineLine[];
  evalAfter: EngineEval;
  bestMoveUci: string;
  bookDepth: number;
  prevWasBlunderOrMistake: boolean;
  openingName: string;
}): AnalyzedMove {
  const {
    move,
    evalBefore,
    linesBefore,
    evalAfter,
    bestMoveUci,
    bookDepth,
    prevWasBlunderOrMistake,
    openingName,
  } = params;

  const wpBefore = evalToSideWinProb(evalBefore, move.color);
  const wpAfter = evalToSideWinProb(evalAfter, move.color);
  const winProbLoss = Math.max(0, wpBefore - wpAfter);
  const accuracy = computeMoveAccuracy(winProbLoss);

  const isTopEngineMove = bestMoveUci === move.uci;
  const bestLineUci =
    linesBefore[0]?.pvUci && linesBefore[0].pvUci.length > 0
      ? linesBefore[0].pvUci
      : bestMoveUci
      ? [bestMoveUci]
      : [];
  const bestLineSan =
    linesBefore[0]?.pvSan && linesBefore[0].pvSan.length > 0
      ? linesBefore[0].pvSan
      : bestMoveUci
      ? uciPvToSan(move.fenBefore, [bestMoveUci], 1)
      : [];
  const bestMoveSan = bestLineSan[0] || '';

  let secondBestGap = 0;
  if (linesBefore.length >= 2) {
    const line1Eval: EngineEval = {
      type: linesBefore[0].type,
      value: linesBefore[0].value,
      depth: linesBefore[0].depth,
      bestMoveUci: linesBefore[0].pvUci[0] || '',
      pvUci: linesBefore[0].pvUci,
    };
    const line2Eval: EngineEval = {
      type: linesBefore[1].type,
      value: linesBefore[1].value,
      depth: linesBefore[1].depth,
      bestMoveUci: linesBefore[1].pvUci[0] || '',
      pvUci: linesBefore[1].pvUci,
    };
    secondBestGap =
      evalToSideWinProb(line1Eval, move.color) - evalToSideWinProb(line2Eval, move.color);
  }

  const replyBestUci = evalAfter.bestMoveUci || evalAfter.pvUci[0] || '';
  const replyLoss = analyzeReplyMaterialLoss(
    move.fenAfter,
    replyBestUci,
    evalAfter.pvUci,
    move.color
  );

  // Check if the best move before was a forcing material-winning capture (e.g. punishing a blunder)
  let bestMoveSeeGain = 0;
  if (bestMoveUci && bestMoveUci.length >= 4) {
    const beforeBoard = new Chess(move.fenBefore);
    const bestTarget = beforeBoard.get(bestMoveUci.slice(2, 4) as never);
    if (bestTarget && bestTarget.color !== move.color) {
      bestMoveSeeGain = computeStaticExchange(move.fenBefore, bestMoveUci.slice(2, 4) as never).netGain;
    }
  }

  const moverHadMateBefore =
    evalBefore.type === 'mate' &&
    ((move.color === 'w' && evalBefore.value > 0) || (move.color === 'b' && evalBefore.value < 0));
  const oppHasMateAfter =
    evalAfter.type === 'mate' &&
    ((move.color === 'w' && evalAfter.value < 0) || (move.color === 'b' && evalAfter.value > 0));

  let classification: MoveClassification;

  if (move.ply <= bookDepth && winProbLoss <= 0.12 && !replyLoss.losesMaterial && !oppHasMateAfter) {
    classification = 'book';
  } else if (new Chess(move.fenAfter).isCheckmate()) {
    classification = 'best';
  } else if (
    (isTopEngineMove || winProbLoss <= 0.015) &&
    wpBefore < 0.92 &&
    wpBefore > 0.25 &&
    isMaterialSacrifice(move, evalAfter, evalAfter.pvUci)
  ) {
    classification = 'brilliant';
  } else if (
    (isTopEngineMove || winProbLoss <= 0.01) &&
    secondBestGap >= 0.16 &&
    wpAfter >= 0.45 &&
    move.ply > bookDepth
  ) {
    classification = 'great';
  } else if (isTopEngineMove || winProbLoss <= 0.005) {
    classification = 'best';
  } else if (winProbLoss <= 0.02) {
    classification = 'excellent';
  } else if (winProbLoss <= 0.05) {
    classification = 'good';
  } else if (winProbLoss <= 0.1 && !oppHasMateAfter) {
    classification = 'inaccuracy';
  } else {
    // A "Miss" is specifically failing to seize a forcing win (missed mate, or failing to punish
    // an opponent's immediate blunder) WITHOUT actively hanging your own non-pawn piece or allowing mate.
    // Actively blundering a piece (e.g. 8. Bg5?? into Be7+Qd8 battery -> Bxg5 Nxg5 Qxg5) is ALWAYS a blunder!
    const isMissedMate =
      moverHadMateBefore &&
      !oppHasMateAfter &&
      !replyLoss.losesMaterial &&
      wpAfter >= 0.65;

    const isMissedPunishment =
      prevWasBlunderOrMistake &&
      !oppHasMateAfter &&
      !replyLoss.losesMaterial &&
      winProbLoss >= 0.14 &&
      (bestMoveSeeGain >= 2 || (wpBefore >= 0.72 && wpAfter >= 0.48 && winProbLoss <= 0.32));

    if (isMissedMate || isMissedPunishment) {
      classification = 'miss';
    } else if (winProbLoss <= 0.2 && !oppHasMateAfter && !replyLoss.losesMaterial) {
      classification = 'mistake';
    } else {
      classification = 'blunder';
    }
  }

  const isLastBookMove = classification === 'book' && move.ply === bookDepth;

  const isKeyMoment =
    classification === 'brilliant' ||
    classification === 'great' ||
    classification === 'blunder' ||
    classification === 'miss' ||
    classification === 'mistake';

  const tactical = buildTacticalFeedback({
    move,
    classification,
    bestMoveUci,
    bestMoveSan,
    evalBefore,
    evalAfter,
    openingName,
    isLastBookMove,
    prevMoveWasError: prevWasBlunderOrMistake,
  });

  return {
    ...move,
    evalBefore,
    evalAfter,
    bestMoveUci,
    bestMoveSan,
    bestLineUci,
    bestLineSan,
    replyBestUci: tactical.replyBestUci,
    replyBestSan: tactical.replyBestSan,
    winProbBefore: wpBefore,
    winProbAfter: wpAfter,
    winProbLoss,
    accuracy,
    classification,
    coachTitle: tactical.title,
    coachMessage: tactical.message,
    isKeyMoment,
    isLastBookMove,
    skillEarned: tactical.skillEarned,
    autoArrows: tactical.autoArrows,
  };
}

function computeAggregateAccuracy(moves: AnalyzedMove[]): number {
  if (moves.length === 0) return 0;
  const avg = moves.reduce((acc, m) => acc + m.accuracy, 0) / moves.length;
  const harmonicDenom = moves.reduce((acc, m) => acc + 1 / Math.max(10, m.accuracy), 0);
  const harmonic = moves.length / harmonicDenom;
  return Number((avg * 0.65 + harmonic * 0.35).toFixed(1));
}

function estimateGameRating(accuracy: number, eloStr?: string): number {
  const baseElo = eloStr && !Number.isNaN(Number(eloStr)) ? Number(eloStr) : 1000;
  const accScore = Math.max(100, Math.min(2850, 100 + Math.pow(accuracy / 100, 2.0) * 2500));
  const blended = baseElo * 0.3 + accScore * 0.7;
  return Math.max(100, Math.round(blended / 50) * 50);
}

function computeOpeningGrade(moves: AnalyzedMove[]): string {
  const openingMoves = moves.slice(0, 6);
  if (openingMoves.length === 0) return 'n/a';
  const avgAcc = openingMoves.reduce((s, m) => s + m.accuracy, 0) / openingMoves.length;
  if (avgAcc >= 92) return '★';
  if (avgAcc >= 82) return '✓';
  if (avgAcc >= 70) return '?!';
  if (avgAcc >= 55) return '?';
  return '??';
}

function buildPhaseTakeaways(
  game: ParsedGame,
  whiteMoves: AnalyzedMove[],
  blackMoves: AnalyzedMove[],
  whiteCounts: ClassificationCounts,
  blackCounts: ClassificationCounts
): PhaseTakeaway[] {
  const avg = (arr: AnalyzedMove[]) =>
    arr.length > 0 ? Math.round(arr.reduce((s, m) => s + m.accuracy, 0) / arr.length) : 0;

  // 1. Openings (first 8 moves per side)
  const wOpening = avg(whiteMoves.slice(0, 8));
  const bOpening = avg(blackMoves.slice(0, 8));
  const avgOpening = (wOpening + bOpening) / 2;
  const openingGrade: PhaseTakeaway['grade'] =
    avgOpening >= 82 ? 'strong' : avgOpening >= 68 ? 'ok' : 'needs_work';
  const openingSummary =
    openingGrade === 'strong'
      ? `Strong start in the ${game.openingName}. Development and center control were well handled.`
      : openingGrade === 'ok'
      ? `Solid opening phase in the ${game.openingName}, with a couple of early inaccuracies to tighten up.`
      : `Early slips in the ${game.openingName} created immediate tactical targets. Focus on center control and king safety first.`;

  // 2. Tactics (blunders, misses, great/brilliant, captures of hanging pieces)
  const wTactics = Math.max(
    15,
    Math.min(
      100,
      Math.round(
        88 +
          whiteCounts.brilliant * 8 +
          whiteCounts.great * 4 -
          whiteCounts.blunder * 14 -
          whiteCounts.miss * 9 -
          whiteCounts.mistake * 5
      )
    )
  );
  const bTactics = Math.max(
    15,
    Math.min(
      100,
      Math.round(
        88 +
          blackCounts.brilliant * 8 +
          blackCounts.great * 4 -
          blackCounts.blunder * 14 -
          blackCounts.miss * 9 -
          blackCounts.mistake * 5
      )
    )
  );
  const totalBlundersMisses =
    whiteCounts.blunder + blackCounts.blunder + whiteCounts.miss + blackCounts.miss;
  const totalGreatBrilliant =
    whiteCounts.brilliant + blackCounts.brilliant + whiteCounts.great + blackCounts.great;
  const tacticsGrade: PhaseTakeaway['grade'] =
    totalBlundersMisses <= 2 ? 'strong' : totalBlundersMisses <= 6 ? 'ok' : 'needs_work';
  const tacticsSummary =
    tacticsGrade === 'strong'
      ? `Clean tactical awareness throughout: ${totalGreatBrilliant} key tactical move${totalGreatBrilliant === 1 ? '' : 's'} found with minimal blunders.`
      : tacticsGrade === 'ok'
      ? `Mixed tactical vision: ${totalGreatBrilliant} sharp find${totalGreatBrilliant === 1 ? '' : 's'}, but ${totalBlundersMisses} blunder or missed win swung the evaluation.`
      : `Tactics decided this game (${totalBlundersMisses} blunders & misses). Pause before every move to scan for hanging pieces and forcing checks.`;

  // 3. Strategy (middlegame + endgame consistency, moves 9+)
  const wStrat = avg(whiteMoves.slice(8)) || wOpening;
  const bStrat = avg(blackMoves.slice(8)) || bOpening;
  const avgStrat = (wStrat + bStrat) / 2;
  const strategyGrade: PhaseTakeaway['grade'] =
    avgStrat >= 80 ? 'strong' : avgStrat >= 65 ? 'ok' : 'needs_work';
  const strategySummary =
    strategyGrade === 'strong'
      ? `Good piece activity and middlegame planning kept control through the critical phase.`
      : strategyGrade === 'ok'
      ? `Decent positional structure overall, though a few passive moves let counterplay creep in.`
      : `Piece coordination drifted in the middlegame. Look to improve your least active piece and keep your king shielded.`;

  return [
    {
      id: 'openings',
      title: 'Openings',
      grade: openingGrade,
      summary: openingSummary,
      whiteScore: wOpening,
      blackScore: bOpening,
    },
    {
      id: 'tactics',
      title: 'Tactics',
      grade: tacticsGrade,
      summary: tacticsSummary,
      whiteScore: wTactics,
      blackScore: bTactics,
    },
    {
      id: 'strategy',
      title: 'Strategy',
      grade: strategyGrade,
      summary: strategySummary,
      whiteScore: wStrat,
      blackScore: bStrat,
    },
  ];
}

export function buildReviewSummary(game: ParsedGame, analyzedMoves: AnalyzedMove[]): GameReviewSummary {
  const whiteMoves = analyzedMoves.filter((m) => m.color === 'w');
  const blackMoves = analyzedMoves.filter((m) => m.color === 'b');

  const whiteCounts = createEmptyCounts();
  const blackCounts = createEmptyCounts();

  for (const m of whiteMoves) whiteCounts[m.classification]++;
  for (const m of blackMoves) blackCounts[m.classification]++;

  const whiteAccuracy = computeAggregateAccuracy(whiteMoves);
  const blackAccuracy = computeAggregateAccuracy(blackMoves);

  const whiteSkillPoints = whiteMoves.filter((m) => Boolean(m.skillEarned)).length;
  const blackSkillPoints = blackMoves.filter((m) => Boolean(m.skillEarned)).length;

  const keyMomentPlies = analyzedMoves.filter((m) => m.isKeyMoment).map((m) => m.ply);

  let peakCp = 0;
  let peakMate: number | null = null;
  for (const m of analyzedMoves) {
    if (m.evalAfter.type === 'mate') {
      if (peakMate === null) peakMate = m.evalAfter.value;
    } else if (Math.abs(m.evalAfter.value) > Math.abs(peakCp)) {
      peakCp = m.evalAfter.value;
    }
  }

  let peakAdvantageLabel = 'Balanced';
  if (peakMate !== null) {
    peakAdvantageLabel =
      peakMate > 0 ? `White +M${Math.abs(peakMate)} peak` : `Black -M${Math.abs(peakMate)} peak`;
  } else if (Math.abs(peakCp) >= 50) {
    const val = (Math.abs(peakCp) / 100).toFixed(1);
    peakAdvantageLabel = peakCp > 0 ? `White +${val} peak` : `Black -${val} peak`;
  }

  const totalFullMoves = Math.ceil(analyzedMoves.length / 2);
  const lastMove = analyzedMoves[analyzedMoves.length - 1];
  const endedInMate = lastMove ? new Chess(lastMove.fenAfter).isCheckmate() : false;

  let phaseSummary = `${totalFullMoves} moves`;
  if (endedInMate) {
    phaseSummary = `Checkmate in ${totalFullMoves} moves`;
  } else if (game.headers.Result === '1/2-1/2') {
    phaseSummary = `Draw in ${totalFullMoves} moves`;
  } else if (game.headers.Result === '1-0') {
    phaseSummary = `White won in ${totalFullMoves} moves`;
  } else if (game.headers.Result === '0-1') {
    phaseSummary = `Black won in ${totalFullMoves} moves`;
  }

  // Overview blurb (like Chess.com's top summary sentence)
  let overviewBlurb = 'A competitive game with chances for both sides.';
  if (game.headers.Result === '1-0') {
    overviewBlurb =
      whiteAccuracy >= 82
        ? `${game.headers.White} played cleanly and seized control in the middlegame.`
        : `${game.headers.White} capitalized on key tactical moments to convert the win.`;
  } else if (game.headers.Result === '0-1') {
    overviewBlurb =
      blackAccuracy >= 82
        ? `${game.headers.Black} played with precision and turned the advantage into victory.`
        : `${game.headers.Black} found the decisive tactics to take the game.`;
  } else if (game.headers.Result === '1/2-1/2') {
    overviewBlurb = 'Both sides traded accurate blows in a balanced battle ending in a draw.';
  }

  const totalBlunders = whiteCounts.blunder + blackCounts.blunder;
  const totalBrilliant = whiteCounts.brilliant + blackCounts.brilliant;
  const avgAcc = (whiteAccuracy + blackAccuracy) / 2;
  let strategyLabel = 'Solid';
  if (totalBrilliant > 0) strategyLabel = 'Brilliant';
  else if (avgAcc >= 85) strategyLabel = 'Sharp';
  else if (totalBlunders >= 4) strategyLabel = 'Wild';
  else if (totalFullMoves <= 22) strategyLabel = 'Aggressive';

  const takeaways = buildPhaseTakeaways(game, whiteMoves, blackMoves, whiteCounts, blackCounts);

  return {
    whiteAccuracy,
    blackAccuracy,
    whiteRatingEstimate: estimateGameRating(whiteAccuracy, game.headers.WhiteElo),
    blackRatingEstimate: estimateGameRating(blackAccuracy, game.headers.BlackElo),
    whiteCounts,
    blackCounts,
    whiteSkillPoints,
    blackSkillPoints,
    keyMomentPlies,
    openingName: game.openingName,
    openingEco: game.openingEco,
    phaseSummary,
    overviewBlurb,
    peakAdvantageLabel,
    openingGradeWhite: computeOpeningGrade(whiteMoves),
    openingGradeBlack: computeOpeningGrade(blackMoves),
    strategyLabel,
    takeaways,
  };
}

export interface FullGameAnalysisOptions {
  useCloudEval?: boolean;
  useTablebase?: boolean;
}

export async function analyzeFullGame(
  client: StockfishWorkerClient,
  game: ParsedGame,
  depth: number,
  onProgress: (completedPlies: number, totalPlies: number, partialMoves: AnalyzedMove[]) => void,
  signal?: AbortSignal,
  options: FullGameAnalysisOptions = {}
): Promise<{
  moves: AnalyzedMove[];
  summary: GameReviewSummary;
  initialEval: EngineEval;
  openingName: string;
  openingEco: string;
  bookDepth: number;
}> {
  const { useCloudEval = true, useTablebase = true } = options;

  // Load full offline 3,865-position ECO database (transposition-aware) before classifying book moves
  await loadEcoDatabase();
  const detected = detectOpeningByFens(
    game.moves.map((m) => m.fenAfter),
    game.moves.map((m) => m.san)
  );
  const effectiveOpeningName = game.headers.Opening || detected.name || game.openingName;
  const effectiveOpeningEco = game.headers.ECO || detected.eco || game.openingEco;
  const effectiveBookDepth = Math.max(game.bookDepth, detected.bookDepth);

  const enrichedGame: ParsedGame = {
    ...game,
    openingName: effectiveOpeningName,
    openingEco: effectiveOpeningEco,
    bookDepth: effectiveBookDepth,
  };

  await client.newGame(signal);

  const totalPositions = game.moves.length + 1;
  const fens = [game.initialFen, ...game.moves.map((m) => m.fenAfter)];

  const evals: EngineEval[] = [];
  const allLines: EngineLine[][] = [];
  const analyzedMoves: AnalyzedMove[] = [];

  for (let i = 0; i < totalPositions; i++) {
    if (signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }

    const fen = fens[i];
    let evaluated: { primary: EngineEval; lines: EngineLine[] } | null = null;

    // 1. Exact Syzygy 7-piece endgame tablebase (when enabled and <= 7 pieces)
    if (useTablebase && countPiecesInFen(fen) <= 7) {
      const tb = await fetchSyzygyTablebase(fen, signal);
      if (tb) {
        evaluated = tablebaseToEngineEval(fen, tb);
      }
    }

    // 2. Deep Lichess Cloud Eval (depth 30-60+) for early opening / known positions
    if (!evaluated && useCloudEval && i <= 16) {
      const cloud = await fetchLichessCloudEval(fen, 2, signal);
      if (cloud && cloud.primary.depth >= depth) {
        evaluated = cloud;
      }
    }

    // 3. Local Stockfish 19 engine
    if (!evaluated) {
      evaluated = await client.evaluatePosition(fen, depth, 2, signal);
    }

    const { primary, lines } = evaluated;
    evals.push(primary);
    allLines.push(lines);

    if (i > 0) {
      const move = game.moves[i - 1];
      const evalBefore = evals[i - 1];
      const linesBefore = allLines[i - 1];
      const evalAfter = evals[i];
      const prevMove = analyzedMoves[i - 2];
      const prevWasError =
        prevMove?.classification === 'blunder' || prevMove?.classification === 'mistake';

      const analyzed = classifySingleMove({
        move,
        evalBefore,
        linesBefore,
        evalAfter,
        bestMoveUci: evalBefore.bestMoveUci,
        bookDepth: effectiveBookDepth,
        prevWasBlunderOrMistake: prevWasError,
        openingName: effectiveOpeningName,
      });

      analyzedMoves.push(analyzed);
      onProgress(i, game.moves.length, [...analyzedMoves]);
    } else {
      onProgress(0, game.moves.length, []);
    }
  }

  const summary = buildReviewSummary(enrichedGame, analyzedMoves);
  return {
    moves: analyzedMoves,
    summary,
    initialEval: evals[0],
    openingName: effectiveOpeningName,
    openingEco: effectiveOpeningEco,
    bookDepth: effectiveBookDepth,
  };
}
