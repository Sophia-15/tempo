import { Chess, Square } from 'chess.js';
import {
  EngineEval,
  MoveClassification,
  ParsedMove,
  PieceColor,
  PieceType,
  SkillEarned,
  TacticalArrow,
} from '../types/chess';
import { uciPvToSan } from './stockfishService';

const PIECE_MAT: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_NAMES: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export interface ExchangeResult {
  /** Net material gained by the side to move in `fen` (in pawn units, >= 0 via minimax). */
  netGain: number;
  /** Capture sequence in SAN, e.g. ['Bxg5', 'Nxg5', 'Qxg5'] */
  sequenceSan: string[];
  /** Number of captures the initial attacker makes in the sequence */
  attackerCount: number;
  /** Number of recaptures the defender makes in the sequence */
  defenderCount: number;
}

/**
 * Exact legal-move Static Exchange Evaluation (SEE) on a single target square.
 * Handles batteries (e.g. Qd8 + Be7 on g5), X-rays, pinned defenders, and promotions.
 */
export function computeStaticExchange(fen: string, targetSquare: Square): ExchangeResult {
  try {
    const chess = new Chess(fen);
    const targetPiece = chess.get(targetSquare);
    const initialTurn = chess.turn();
    if (!targetPiece || targetPiece.color === initialTurn) {
      return { netGain: 0, sequenceSan: [], attackerCount: 0, defenderCount: 0 };
    }

    const gains: number[] = [];
    const sequenceSan: string[] = [];
    let attackerCount = 0;
    let defenderCount = 0;

    // Simulate alternating least-valuable-attacker captures on targetSquare
    for (let ply = 0; ply < 12; ply++) {
      const captures = chess
        .moves({ verbose: true })
        .filter((m) => m.to === targetSquare && Boolean(m.captured));

      if (captures.length === 0) break;

      // Pick least valuable attacking piece (preferring Queen promotion if pawn promotes)
      captures.sort((a, b) => {
        const valA = a.piece === 'k' ? 100 : PIECE_MAT[a.piece as PieceType];
        const valB = b.piece === 'k' ? 100 : PIECE_MAT[b.piece as PieceType];
        if (valA !== valB) return valA - valB;
        const promoA = a.promotion ? PIECE_MAT[a.promotion as PieceType] : 0;
        const promoB = b.promotion ? PIECE_MAT[b.promotion as PieceType] : 0;
        return promoB - promoA;
      });

      const chosen = captures[0];
      const capturedVal = PIECE_MAT[chosen.captured as PieceType] || 0;
      const promoBonus = chosen.promotion ? PIECE_MAT[chosen.promotion as PieceType] - 1 : 0;
      gains.push(capturedVal + promoBonus);
      sequenceSan.push(chosen.san);

      if (chess.turn() === initialTurn) attackerCount++;
      else defenderCount++;

      chess.move(chosen);
    }

    if (gains.length === 0) {
      return { netGain: 0, sequenceSan: [], attackerCount: 0, defenderCount: 0 };
    }

    // Standard negamax rollback: either side can stop recapturing if continuing loses material
    const score = [...gains];
    for (let i = score.length - 2; i >= 0; i--) {
      score[i] = score[i] - Math.max(0, score[i + 1]);
    }

    return {
      netGain: Math.max(0, score[0]),
      sequenceSan,
      attackerCount,
      defenderCount,
    };
  } catch {
    return { netGain: 0, sequenceSan: [], attackerCount: 0, defenderCount: 0 };
  }
}

function getMaterialForColor(chess: Chess, color: PieceColor): number {
  let score = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      const val = PIECE_MAT[cell.type as PieceType] || 0;
      score += cell.color === color ? val : -val;
    }
  }
  return score;
}

export interface ReplyMaterialAnalysis {
  losesMaterial: boolean;
  materialLoss: number;
  exchange?: ExchangeResult;
  capturedSquare?: Square;
  capturedPiece?: PieceType;
}

/**
 * Determines whether the opponent's best reply (via SEE on the capture square or forcing PV captures)
 * wins material against `moverColor`.
 */
export function analyzeReplyMaterialLoss(
  fenAfter: string,
  replyBestUci: string,
  replyPvUci: string[],
  moverColor: PieceColor
): ReplyMaterialAnalysis {
  try {
    const chess = new Chess(fenAfter);
    const baseMat = getMaterialForColor(chess, moverColor);
    let maxLoss = 0;
    let exchange: ExchangeResult | undefined;
    let capturedSquare: Square | undefined;
    let capturedPiece: PieceType | undefined;

    // 1. Direct SEE on opponent's best reply capture square
    if (replyBestUci && replyBestUci.length >= 4) {
      const to = replyBestUci.slice(2, 4) as Square;
      const target = chess.get(to);
      if (target && target.color === moverColor) {
        const see = computeStaticExchange(fenAfter, to);
        if (see.netGain > maxLoss) {
          maxLoss = see.netGain;
          exchange = see;
          capturedSquare = to;
          capturedPiece = target.type as PieceType;
        }
      }
    }

    // 2. Follow forcing captures/checks in the engine's reply PV (up to 6 plies)
    const pv = replyPvUci.length > 0 ? replyPvUci : replyBestUci ? [replyBestUci] : [];
    if (pv.length > 0) {
      const sim = new Chess(fenAfter);
      let sawCapture = false;
      let forcingEndedAtMat = baseMat;

      for (let i = 0; i < Math.min(pv.length, 6); i++) {
        const uci = pv[i];
        if (!uci || uci.length < 4) break;
        const m = sim.move({
          from: uci.slice(0, 2) as Square,
          to: uci.slice(2, 4) as Square,
          promotion: uci[4] as PieceType | undefined,
        });
        if (!m) break;

        const isForcing = Boolean(m.captured || m.promotion || sim.inCheck());
        if (m.captured || m.promotion) sawCapture = true;
        if (isForcing) {
          forcingEndedAtMat = getMaterialForColor(sim, moverColor);
        } else {
          // Quiet move ended the tactical sequence
          break;
        }
      }

      if (sawCapture) {
        const pvLoss = baseMat - forcingEndedAtMat;
        if (pvLoss > maxLoss) {
          maxLoss = pvLoss;
        }
      }
    }

    return {
      losesMaterial: maxLoss >= 2,
      materialLoss: maxLoss,
      exchange,
      capturedSquare,
      capturedPiece,
    };
  } catch {
    return { losesMaterial: false, materialLoss: 0 };
  }
}

function isBackRankMate(chess: Chess): boolean {
  if (!chess.isCheckmate()) return false;
  const loser = chess.turn();
  const backRank = loser === 'w' ? '1' : '8';
  const board = chess.board();
  let kingSq: string | null = null;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (cell && cell.type === 'k' && cell.color === loser) {
        kingSq = cell.square;
      }
    }
  }
  if (!kingSq || kingSq[1] !== backRank) return false;
  const escapeRank = loser === 'w' ? '2' : '7';
  const fileIdx = kingSq.charCodeAt(0) - 97;
  let ownPawnsBlocking = 0;
  for (let df = -1; df <= 1; df++) {
    const f = fileIdx + df;
    if (f < 0 || f > 7) continue;
    const sq = `${String.fromCharCode(97 + f)}${escapeRank}` as Square;
    const p = chess.get(sq);
    if (p && p.color === loser && p.type === 'p') ownPawnsBlocking++;
  }
  return ownPawnsBlocking >= 2;
}

function testMoveProducesBackRankMate(fen: string, uci: string): boolean {
  if (!uci || uci.length < 4) return false;
  try {
    const c = new Chess(fen);
    const m = c.move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: uci[4] as PieceType | undefined,
    });
    if (!m) return false;
    return isBackRankMate(c);
  } catch {
    return false;
  }
}

function inspectUciMove(fen: string, uci: string) {
  if (!uci || uci.length < 4) return null;
  try {
    const c = new Chess(fen);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const targetPiece = c.get(to);
    const mover = c.turn();
    const targetDefended = targetPiece ? c.isAttacked(to, targetPiece.color) : false;
    const m = c.move({
      from,
      to,
      promotion: uci[4] as PieceType | undefined,
    });
    if (!m) return null;
    const deliversMate = c.isCheckmate();
    const deliversCheck = c.inCheck();
    const backRankMate = deliversMate && isBackRankMate(c);
    const isFreeCapture =
      Boolean(targetPiece) &&
      (!targetDefended || PIECE_MAT[m.piece as PieceType] < PIECE_MAT[targetPiece!.type as PieceType]);
    return {
      san: m.san,
      from,
      to,
      piece: m.piece as PieceType,
      captured: m.captured as PieceType | undefined,
      mover,
      deliversMate,
      deliversCheck,
      backRankMate,
      isFreeCapture,
      targetDefended,
    };
  } catch {
    return null;
  }
}

function isCentralSquare(sq: string): boolean {
  return ['d4', 'd5', 'e4', 'e5', 'c4', 'c5', 'f4', 'f5'].includes(sq);
}

/**
 * Inspects exact chess tactics before and after a move to generate Chess.com-style
 * explanations, automatic color-coded board arrows (orange mistake + green best / red threat / cyan opportunity),
 * and Skill Points ('Free Pieces', 'Checks', 'Checkmates', 'Retreats', 'Defends Pieces').
 */
export function buildTacticalFeedback(params: {
  move: ParsedMove;
  classification: MoveClassification;
  bestMoveUci: string;
  bestMoveSan: string;
  evalBefore: EngineEval;
  evalAfter: EngineEval;
  openingName: string;
  isLastBookMove: boolean;
  prevMoveWasError: boolean;
}): {
  title: string;
  message: string;
  autoArrows: TacticalArrow[];
  skillEarned?: SkillEarned;
  replyBestUci: string;
  replyBestSan: string;
} {
  const {
    move,
    classification,
    bestMoveUci,
    bestMoveSan,
    evalBefore,
    evalAfter,
    openingName,
    isLastBookMove,
    prevMoveWasError,
  } = params;

  const san = move.san;
  const pieceName = PIECE_NAMES[move.piece];
  const oppColor: PieceColor = move.color === 'w' ? 'b' : 'w';

  const afterChess = new Chess(move.fenAfter);
  const beforeChess = new Chess(move.fenBefore);
  const isMate = afterChess.isCheckmate();
  const isBackRank = isMate && isBackRankMate(afterChess);
  const isCheck = afterChess.inCheck();

  const replyBestUci = evalAfter.bestMoveUci || evalAfter.pvUci[0] || '';
  const replyBestSan = replyBestUci ? uciPvToSan(move.fenAfter, [replyBestUci], 1)[0] || '' : '';

  const bestInfo = inspectUciMove(move.fenBefore, bestMoveUci);
  const replyInfo = inspectUciMove(move.fenAfter, replyBestUci);

  // Check if moved piece was attacked before moving (for Retreats skill)
  const wasAttackedBefore =
    move.piece !== 'p' &&
    move.piece !== 'k' &&
    beforeChess.isAttacked(move.from as Square, oppColor) &&
    !afterChess.isAttacked(move.to as Square, oppColor);

  // Check if moved piece is left hanging / insufficiently defended after moving (uses exact SEE!)
  const movedPieceAttacked = afterChess.isAttacked(move.to as Square, oppColor);
  const movedPieceDefended = afterChess.isAttacked(move.to as Square, move.color);
  const movedSee =
    move.piece !== 'k' && movedPieceAttacked
      ? computeStaticExchange(move.fenAfter, move.to as Square)
      : { netGain: 0, sequenceSan: [], attackerCount: 0, defenderCount: 0 };
  const replySee =
    replyInfo?.captured && replyBestUci.length >= 4
      ? computeStaticExchange(move.fenAfter, replyInfo.to)
      : { netGain: 0, sequenceSan: [], attackerCount: 0, defenderCount: 0 };

  const movedPieceHanging =
    move.piece !== 'k' &&
    movedPieceAttacked &&
    (!movedPieceDefended ||
      movedSee.netGain >= 2 ||
      (replyInfo?.to === move.to && replyInfo.isFreeCapture));

  // Check if player captured a hanging / vulnerable piece
  const capturedTargetDefendedBefore = move.captured
    ? beforeChess.isAttacked(move.to as Square, oppColor)
    : true;
  const capturedFreePiece =
    Boolean(move.captured) &&
    move.captured !== 'p' &&
    (!capturedTargetDefendedBefore || PIECE_MAT[move.piece] < PIECE_MAT[move.captured!]);

  const oppHasMateAfter =
    evalAfter.type === 'mate' &&
    ((move.color === 'w' && evalAfter.value < 0) || (move.color === 'b' && evalAfter.value > 0));
  const moverHadMateBefore =
    evalBefore.type === 'mate' &&
    ((move.color === 'w' && evalBefore.value > 0) || (move.color === 'b' && evalBefore.value < 0));
  const moverStillHasMateAfter =
    evalAfter.type === 'mate' &&
    ((move.color === 'w' && evalAfter.value > 0) || (move.color === 'b' && evalAfter.value < 0));

  const canDrawBestArrowOnAfter =
    Boolean(bestMoveUci) &&
    bestMoveUci.length >= 4 &&
    bestMoveUci.slice(0, 2) !== move.from &&
    Boolean(afterChess.get(bestMoveUci.slice(0, 2) as Square));

  // 1. CHECKMATE DELIVERED! (earns Checkmates skill point — matches video 2:28!)
  if (isMate) {
    return {
      title: `${san} is best`,
      message: isBackRank
        ? 'Well done, executing a textbook back-rank mate!'
        : `Well done, checkmate with ${san}!`,
      autoArrows: [],
      skillEarned: { id: 'checkmates', label: 'Checkmates' },
      replyBestUci: '',
      replyBestSan: '',
    };
  }

  // 2. BOOK MOVE
  if (classification === 'book') {
    return {
      title: isLastBookMove ? `${san} is the last book move` : `${san} is a book move`,
      message: isLastBookMove
        ? `This concludes standard theory in the ${openingName}.`
        : `Standard opening theory in the ${openingName}.`,
      autoArrows: [],
      replyBestUci,
      replyBestSan,
    };
  }

  // 3. POSITIVE / STRONG MOVES (Brilliant, Great, Best, Excellent, Good) -> check Skill Points!
  const isStrongPositive =
    classification === 'brilliant' ||
    classification === 'great' ||
    classification === 'best' ||
    classification === 'excellent' ||
    classification === 'good';

  if (isStrongPositive) {
    let skillEarned: SkillEarned | undefined;
    if (capturedFreePiece && (classification === 'great' || classification === 'best' || classification === 'brilliant')) {
      skillEarned = { id: 'free_pieces', label: 'Free Pieces' };
    } else if (isCheck && (moverStillHasMateAfter || classification === 'best' || classification === 'great')) {
      skillEarned = { id: 'checks', label: 'Checks' };
    } else if (wasAttackedBefore && (classification === 'best' || classification === 'great')) {
      skillEarned = { id: 'retreats', label: 'Retreats' };
    }

    if (classification === 'brilliant') {
      return {
        title: `${san} is brilliant`,
        message: `A strong ${pieceName} sacrifice! ${san} gives up material to launch a decisive attack.`,
        autoArrows: [],
        skillEarned,
        replyBestUci,
        replyBestSan,
      };
    }

    if (classification === 'great') {
      let message = `You found the critical move to stay in control.`;
      if (capturedFreePiece && move.captured) {
        message = `You captured a vulnerable ${PIECE_NAMES[move.captured]}.`;
      } else if (prevMoveWasError) {
        message = `You punished your opponent's blunder with a strong move.`;
      } else if (moverStillHasMateAfter) {
        message = `You're still on the road to checkmate.`;
      }
      return {
        title: `${san} is a great move`,
        message,
        autoArrows: [],
        skillEarned,
        replyBestUci,
        replyBestSan,
      };
    }

    const label =
      classification === 'best'
        ? `${san} is best`
        : classification === 'excellent'
        ? `${san} is excellent`
        : `${san} is good`;

    let message =
      classification === 'best'
        ? `The engine's top choice, keeping maximum control.`
        : classification === 'excellent'
        ? `Very strong play that keeps nearly all of your advantage.`
        : `A solid, playable move.`;

    if (capturedFreePiece && move.captured) {
      message = `You captured a vulnerable ${PIECE_NAMES[move.captured]}.`;
    } else if (moverStillHasMateAfter) {
      message = isCheck
        ? `Getting closer to the forced checkmate.`
        : `You're still on the road to checkmate.`;
    } else if (move.flags.includes('k') || move.flags.includes('q')) {
      message = `Castling gets the king to safety and brings the rook into play.`;
    } else if (wasAttackedBefore) {
      message = `Good retreat, moving your ${pieceName} away from the threat.`;
    } else if (isCheck) {
      message = `Sharp check that keeps the pressure on the enemy king.`;
    }

    return {
      title: label,
      message,
      autoArrows: [],
      skillEarned,
      replyBestUci,
      replyBestSan,
    };
  }

  // === 4. SUBOPTIMAL MOVES (Inaccuracy, Mistake, Miss, Blunder) ===
  const autoArrows: TacticalArrow[] = [];

  // MISS
  if (classification === 'miss') {
    if (canDrawBestArrowOnAfter) {
      autoArrows.push({
        from: bestMoveUci.slice(0, 2),
        to: bestMoveUci.slice(2, 4),
        kind: 'best',
      });
    } else if (replyBestUci.length >= 4 && replyInfo?.isFreeCapture) {
      autoArrows.push({
        from: replyBestUci.slice(0, 2),
        to: replyBestUci.slice(2, 4),
        kind: 'threat',
      });
    }

    if (moverHadMateBefore) {
      const missedBackRank = testMoveProducesBackRankMate(move.fenBefore, bestMoveUci);
      if (missedBackRank) {
        return {
          title: `${san} is a miss`,
          message: `You had an opportunity to deliver a back-rank mate.`,
          autoArrows,
          replyBestUci,
          replyBestSan,
        };
      }
      if (moverStillHasMateAfter) {
        return {
          title: `${san} is a miss`,
          message: `A faster checkmate was available, but you still hold the winning edge.`,
          autoArrows,
          replyBestUci,
          replyBestSan,
        };
      }
      if (movedPieceHanging) {
        return {
          title: `${san} is a miss`,
          message: `Your move puts your ${pieceName} on an unsafe square. You missed the quickest checkmate, but the game is still yours.`,
          autoArrows,
          replyBestUci,
          replyBestSan,
        };
      }
      return {
        title: `${san} is a miss`,
        message: `You missed a forced checkmate with ${bestMoveSan}.`,
        autoArrows,
        replyBestUci,
        replyBestSan,
      };
    }

    if (bestInfo?.captured) {
      return {
        title: `${san} is a miss`,
        message: `The better move was to capture a ${PIECE_NAMES[bestInfo.captured]} with ${bestMoveSan}.`,
        autoArrows,
        replyBestUci,
        replyBestSan,
      };
    }

    return {
      title: `${san} is a miss`,
      message: `Missed a strong tactical opportunity. Better was ${bestMoveSan}.`,
      autoArrows,
      replyBestUci,
      replyBestSan,
    };
  }

  // BLUNDER, MISTAKE, INACCURACY
  const titleLabel =
    classification === 'blunder'
      ? `${san} is a blunder`
      : classification === 'mistake'
      ? `${san} is a mistake`
      : `${san} is an inaccuracy`;

  // Priority A: Allows forced mate (e.g., video 1:37 a6? M1, 2:23 Kh8? M1 -> CYAN opportunity arrow!)
  if (oppHasMateAfter && replyBestUci.length >= 4) {
    const oppBackRank = replyInfo?.backRankMate;
    autoArrows.push({
      from: replyBestUci.slice(0, 2),
      to: replyBestUci.slice(2, 4),
      kind: 'opportunity',
    });

    if (oppBackRank) {
      return {
        title: titleLabel,
        message: `Allows a chance to deliver a back-rank mate with ${replyBestSan}.`,
        autoArrows,
        replyBestUci,
        replyBestSan,
      };
    }

    const missedCaptureNote =
      bestInfo?.isFreeCapture && bestInfo.captured
        ? ` Missed a chance to capture a free ${PIECE_NAMES[bestInfo.captured]}.`
        : '';

    return {
      title: titleLabel,
      message: `Gives a chance to checkmate the king starting with ${replyBestSan}.${missedCaptureNote}`,
      autoArrows,
      replyBestUci,
      replyBestSan,
    };
  }

  // Priority B: Left the moved piece unprotected / insufficiently defended (e.g. Nf5??, Bg5?? into Be7+Qd8 battery)
  if (movedPieceHanging && replyInfo?.to === move.to && replyBestUci.length >= 4) {
    autoArrows.push({
      from: replyBestUci.slice(0, 2),
      to: replyBestUci.slice(2, 4),
      kind: classification === 'blunder' ? 'threat' : 'opportunity',
    });

    let hangingMsg: string;
    if (!movedPieceDefended) {
      hangingMsg = `That ${pieceName} is unprotected and can be captured right away with ${replyBestSan}.`;
    } else if (movedSee.sequenceSan.length >= 3) {
      hangingMsg = `That ${pieceName} is insufficiently defended: ${replyBestSan} wins material (${movedSee.sequenceSan.slice(0, 3).join(' ')}).`;
    } else {
      hangingMsg = `That ${pieceName} can be won right away with ${replyBestSan}.`;
    }

    return {
      title: titleLabel,
      message: hangingMsg,
      autoArrows,
      replyBestUci,
      replyBestSan,
    };
  }

  // Priority C: Left another piece hanging or overloaded (SEE >= 2 or free capture)
  if (
    replyInfo?.captured &&
    replyInfo.captured !== 'p' &&
    (replyInfo.isFreeCapture || replySee.netGain >= 2) &&
    replyBestUci.length >= 4
  ) {
    autoArrows.push({
      from: replyBestUci.slice(0, 2),
      to: replyBestUci.slice(2, 4),
      kind: classification === 'blunder' ? 'threat' : 'opportunity',
    });
    const missedText =
      bestInfo?.captured && bestInfo.san
        ? ` Missed a chance to capture with ${bestInfo.san}.`
        : '';
    const detailText =
      !replyInfo.targetDefended || replyInfo.isFreeCapture
        ? `Leaves a free ${PIECE_NAMES[replyInfo.captured]} on ${replyInfo.to}, letting it be grabbed with ${replyBestSan}.`
        : `Leaves the ${PIECE_NAMES[replyInfo.captured]} on ${replyInfo.to} insufficiently defended against ${replyBestSan}${
            replySee.sequenceSan.length >= 3 ? ` (${replySee.sequenceSan.slice(0, 3).join(' ')})` : ''
          }.`;
    return {
      title: titleLabel,
      message: `${detailText}${missedText}`,
      autoArrows,
      replyBestUci,
      replyBestSan,
    };
  }

  // Priority D: Threw away forced checkmate
  if (moverHadMateBefore) {
    if (canDrawBestArrowOnAfter) {
      autoArrows.push({
        from: bestMoveUci.slice(0, 2),
        to: bestMoveUci.slice(2, 4),
        kind: 'best',
      });
    }
    return {
      title: titleLabel,
      message: `Throws away a forced checkmate. ${bestMoveSan} sealed the win.`,
      autoArrows,
      replyBestUci,
      replyBestSan,
    };
  }

  // Priority E: Opening center mistake (video 0:39 b6? -> orange arrow on mistake + green arrow on best!)
  if (
    move.ply <= 14 &&
    bestInfo?.piece === 'p' &&
    isCentralSquare(bestInfo.to) &&
    canDrawBestArrowOnAfter
  ) {
    autoArrows.push({ from: move.from, to: move.to, kind: 'mistake' });
    autoArrows.push({
      from: bestMoveUci.slice(0, 2),
      to: bestMoveUci.slice(2, 4),
      kind: 'best',
    });
    return {
      title: titleLabel,
      message: `It's better to put a pawn in the center with ${bestMoveSan}.`,
      autoArrows,
      replyBestUci,
      replyBestSan,
    };
  }

  // Priority F: General mistake/blunder -> show orange played arrow + green best arrow (or red reply)
  if (canDrawBestArrowOnAfter) {
    if (classification === 'mistake' || classification === 'inaccuracy') {
      autoArrows.push({ from: move.from, to: move.to, kind: 'mistake' });
    }
    autoArrows.push({
      from: bestMoveUci.slice(0, 2),
      to: bestMoveUci.slice(2, 4),
      kind: 'best',
    });
  } else if (replyBestUci.length >= 4 && (classification === 'blunder' || classification === 'mistake')) {
    autoArrows.push({
      from: replyBestUci.slice(0, 2),
      to: replyBestUci.slice(2, 4),
      kind: 'threat',
    });
  }

  const fallbackMessage =
    classification === 'blunder'
      ? `This move leads to losing material.${replyBestSan ? ` Watch out for ${replyBestSan}.` : ''}`
      : classification === 'mistake'
      ? `They missed the right idea here.${bestMoveSan ? ` Better was ${bestMoveSan}.` : ''}`
      : `A slight inaccuracy.${bestMoveSan ? ` ${bestMoveSan} kept stronger control.` : ''}`;

  return {
    title: titleLabel,
    message: fallbackMessage,
    autoArrows,
    replyBestUci,
    replyBestSan,
  };
}
