import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { apiFetch } from './api';
import { evaluate } from './engine';
import { lang } from './i18n';
import { THEME_LABELS } from './puzzles';
import type { Arrow, Puzzle } from './types';

export interface WalkthroughStep {
  label: string;        // e.g. "1... Bxf2+"
  san: string;
  fen: string;
  lastMove: { from: string; to: string };
  points: string;       // "+1", "+6", "0", "-9", "Mate"
  pointsDelta: number;
  pointsTone: 'good' | 'bad' | 'muted';
  payoff: boolean;
  isSolver: boolean;
  arrows: Arrow[];
  facts: string;
  text: string;         // starts with ready-made fallback; upgraded by verified AI copy
}

export interface WalkthroughWhatIf {
  question: string;
  fen: string;
  lastMove: { from: string; to: string } | null;
  arrows: Arrow[];
  facts: string;
  text: string;
}

export interface PuzzleWalkthrough {
  puzzleId: string;
  firstMoveSan: string;
  solver: Color;
  beforeFen: string;
  beforeLastMove: { from: string; to: string } | null;
  idea: string;
  steps: WalkthroughStep[];
  whatIfs: WalkthroughWhatIf[];
  lineSummary: string;
  themes: string[];
}

const VAL: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const PIECE_EN: Record<PieceSymbol, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const PIECE_PT: Record<PieceSymbol, string> = { k: 'rei', q: 'dama', r: 'torre', b: 'bispo', n: 'cavalo', p: 'peão' };
const pName = (p: PieceSymbol) => (lang === 'pt' ? PIECE_PT[p] : PIECE_EN[p]);

const ARROW_ATTACK = 'var(--coral)';
const ARROW_GUARD = 'var(--good)';

function materialScore(c: Chess, side: Color): number {
  let sum = 0;
  for (const row of c.board()) {
    for (const sq of row) {
      if (!sq) continue;
      sum += sq.color === side ? VAL[sq.type] : -VAL[sq.type];
    }
  }
  return sum;
}

function enemyTargetsFrom(c: Chess, from: Square, mover: Color): { sq: Square; type: PieceSymbol }[] {
  const foe: Color = mover === 'w' ? 'b' : 'w';
  const out: { sq: Square; type: PieceSymbol }[] = [];
  for (const row of c.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== foe) continue;
      if (c.attackers(cell.square, mover).includes(from)) {
        out.push({ sq: cell.square, type: cell.type });
      }
    }
  }
  out.sort((a, b) => {
    const va = a.type === 'k' ? 100 : VAL[a.type];
    const vb = b.type === 'k' ? 100 : VAL[b.type];
    return vb - va;
  });
  return out;
}

function moveLabel(index: number, solver: Color, san: string): string {
  if (solver === 'w') {
    const moveNo = Math.floor(index / 2) + 1;
    return index % 2 === 0 ? `${moveNo}. ${san}` : `${moveNo}... ${san}`;
  }
  const moveNo = Math.floor((index + 1) / 2) + 1;
  return index % 2 === 0 ? `${moveNo - 1}... ${san}` : `${moveNo}. ${san}`;
}

function buildStepArrowsAndFacts(c: Chess, m: Move, solver: Color, delta: number, isMate: boolean): {
  arrows: Arrow[];
  facts: string;
  fallback: string;
} {
  const mover = m.color;
  const foe: Color = mover === 'w' ? 'b' : 'w';
  const guards = c.attackers(m.to, mover);
  const enemyAttackers = c.attackers(m.to, foe);
  const targets = enemyTargetsFrom(c, m.to, mover);

  const arrows: Arrow[] = [];
  const factBits: string[] = [`move ${m.san} (${PIECE_EN[m.piece]} ${m.from}->${m.to})`];
  if (m.captured) factBits.push(`captures ${PIECE_EN[m.captured]} on ${m.to}`);
  if (m.promotion) factBits.push(`promotes to ${PIECE_EN[m.promotion]}`);

  // Green arrows: friendly pieces guarding m.to (up to 2).
  for (const gSq of guards.slice(0, 2)) {
    const gp = c.get(gSq);
    if (gp) {
      arrows.push({ from: gSq, to: m.to, color: ARROW_GUARD });
      factBits.push(`${m.to} guarded by ${PIECE_EN[gp.type]} ${gSq}`);
    }
  }

  // Coral arrows: targets attacked from m.to (up to 2 highest-value targets).
  if (mover === solver) {
    const topTargets = targets.slice(0, 2);
    for (const tgt of topTargets) {
      arrows.push({ from: m.to, to: tgt.sq, color: ARROW_ATTACK });
    }
    if (topTargets.length) {
      factBits.push(`attacks ${topTargets.map((x) => `${PIECE_EN[x.type]} ${x.sq}`).join(', ')}`);
    }
    // If sacrificing onto an attacked square with a non-king attacker, show the attacker too.
    if (enemyAttackers.length && VAL[m.piece] >= 3 && arrows.length < 3) {
      const nonKing = enemyAttackers.find((sq) => c.get(sq)?.type !== 'k');
      if (nonKing) {
        const ep = c.get(nonKing)!;
        arrows.push({ from: nonKing, to: m.to, color: ARROW_ATTACK });
        factBits.push(`attacked by ${PIECE_EN[ep.type]} ${nonKing}`);
      }
    }
  } else if (m.captured) {
    factBits.push(`opponent recaptures on ${m.to}`);
  } else {
    factBits.push(`opponent replies ${m.san}`);
  }

  if (isMate) factBits.push('checkmate');
  else if (c.inCheck()) factBits.push('check');
  factBits.push(`points ${delta > 0 ? '+' + delta : delta}`);

  // Ready-made deterministic fallback sentence (used immediately and if AI is offline/hallucinates).
  let fallback = '';
  if (isMate) {
    fallback = lang === 'pt'
      ? `${m.san} dá xeque-mate e encerra a partida.`
      : `${m.san} delivers checkmate and wins on the spot.`;
  } else if (mover === solver) {
    if (targets.length >= 2 && c.inCheck()) {
      const second = targets[1];
      fallback = lang === 'pt'
        ? `O ${pName(m.piece)} em ${m.to} dá xeque e ataca ${pName(second.type)} em ${second.sq} ao mesmo tempo.`
        : `The ${pName(m.piece)} on ${m.to} gives check and attacks the ${pName(second.type)} on ${second.sq} at once.`;
    } else if (guards.length > 0 && enemyAttackers.some((sq) => c.get(sq)?.type === 'k')) {
      const gp = c.get(guards[0])!;
      fallback = lang === 'pt'
        ? `Parece entregar o ${pName(m.piece)}, mas seu ${pName(gp.type)} em ${guards[0]} defende ${m.to}.`
        : `It looks like giving up the ${pName(m.piece)}, but your ${pName(gp.type)} on ${guards[0]} guards ${m.to}.`;
    } else if (m.captured && delta > 0) {
      fallback = lang === 'pt'
        ? `${m.san} captura ${pName(m.captured)} em ${m.to} e coloca você com +${delta} de material.`
        : `${m.san} wins the ${pName(m.captured)} on ${m.to}, putting you up +${delta} points.`;
    } else if (c.inCheck()) {
      fallback = lang === 'pt'
        ? `${m.san} dá xeque e força a resposta do adversário.`
        : `${m.san} gives check and forces the opponent’s reply.`;
    } else if (targets.length > 0) {
      const top = targets[0];
      fallback = lang === 'pt'
        ? `${m.san} pressiona ${pName(top.type)} em ${top.sq} e mantém a iniciativa.`
        : `${m.san} targets the ${pName(top.type)} on ${top.sq} and keeps the initiative.`;
    } else {
      fallback = lang === 'pt'
        ? `${m.san} prepara a sequência decisiva.`
        : `${m.san} sets up the winning follow-up.`;
    }
  } else {
    if (m.captured) {
      fallback = lang === 'pt'
        ? `O adversário responde tomando em ${m.to}.`
        : `The opponent answers by capturing on ${m.to}.`;
    } else if (m.piece === 'k') {
      fallback = lang === 'pt'
        ? `O rei adversário é forçado a sair para ${m.to}.`
        : `The opponent’s king is forced to move to ${m.to}.`;
    } else {
      fallback = lang === 'pt'
        ? `O adversário tenta se defender com ${m.san}.`
        : `The opponent tries to defend with ${m.san}.`;
    }
  }

  return { arrows, facts: factBits.join('; '), fallback };
}

function buildIdeaFallback(firstStep: WalkthroughStep | undefined, payoffStep: WalkthroughStep | undefined): string {
  if (!firstStep) return '';
  if (payoffStep && payoffStep.points === 'Mate') {
    return lang === 'pt'
      ? `${firstStep.san} inicia uma sequência forçada que leva ao xeque-mate.`
      : `${firstStep.san} starts a forcing sequence that leads to checkmate.`;
  }
  return firstStep.text;
}

/** Builds the deterministic walkthrough (board states, arrows, points, payoffs, and "But what if…" branches). */
export async function buildPuzzleWalkthrough(
  puzzle: Puzzle,
  wrongMoves: string[] = [],
): Promise<PuzzleWalkthrough> {
  const c = new Chess(puzzle.fen);
  let beforeLastMove: { from: string; to: string } | null = null;
  if (puzzle.moves[0]) {
    const u = puzzle.moves[0];
    const setup = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (setup) beforeLastMove = { from: setup.from, to: setup.to };
  }
  const beforeFen = c.fen();
  const solver = c.turn();
  const baseMat = materialScore(c, solver);

  const steps: WalkthroughStep[] = [];
  const solutionUcis = puzzle.moves.slice(1);

  for (let i = 0; i < solutionUcis.length; i++) {
    const u = solutionUcis[i];
    const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (!m) break;
    const isMate = c.isCheckmate();
    const delta = materialScore(c, solver) - baseMat;
    const { arrows, facts, fallback } = buildStepArrowsAndFacts(c, m, solver, delta, isMate);
    steps.push({
      label: moveLabel(i, solver, m.san),
      san: m.san,
      fen: c.fen(),
      lastMove: { from: m.from, to: m.to },
      points: isMate ? 'Mate' : delta > 0 ? `+${delta}` : String(delta),
      pointsDelta: delta,
      pointsTone: isMate || delta > 0 ? 'good' : delta < 0 ? 'bad' : 'muted',
      payoff: false,
      isSolver: m.color === solver,
      arrows,
      facts,
      text: fallback,
    });
  }

  // If the puzzle ended mid-trade (opponent can recapture on the last square), extend by 1 ply via Stockfish.
  if (steps.length > 0 && !c.isGameOver()) {
    const last = steps[steps.length - 1];
    if (last.isSolver) {
      const recaptures = c.moves({ verbose: true }).filter((mv) => mv.to === last.lastMove.to && mv.captured);
      if (recaptures.length > 0) {
        try {
          const ev = await evaluate(c.fen(), 10, 1);
          const u = ev.lines[0]?.uci;
          if (u && u.slice(2, 4) === last.lastMove.to) {
            const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
            if (m) {
              const delta = materialScore(c, solver) - baseMat;
              const { arrows, facts, fallback } = buildStepArrowsAndFacts(c, m, solver, delta, c.isCheckmate());
              steps.push({
                label: moveLabel(steps.length, solver, m.san),
                san: m.san,
                fen: c.fen(),
                lastMove: { from: m.from, to: m.to },
                points: delta > 0 ? `+${delta}` : String(delta),
                pointsDelta: delta,
                pointsTone: delta > 0 ? 'good' : delta < 0 ? 'bad' : 'muted',
                payoff: false,
                isSolver: false,
                arrows,
                facts,
                text: fallback,
              });
            }
          }
        } catch {
          // Stockfish optional
        }
      }
    }
  }

  // Mark the Payoff step (checkmate, or highest positive material jump for solver).
  let payoffStep: WalkthroughStep | undefined;
  const mateStep = steps.find((s) => s.points === 'Mate');
  if (mateStep) {
    mateStep.payoff = true;
    payoffStep = mateStep;
  } else {
    let best: WalkthroughStep | undefined;
    for (const st of steps) {
      if (st.isSolver && st.pointsDelta > 0 && (!best || st.pointsDelta > best.pointsDelta)) {
        best = st;
      }
    }
    if (best) {
      best.payoff = true;
      payoffStep = best;
    }
  }

  // Build up to 3 concrete "But what if…" branches.
  const whatIfs: WalkthroughWhatIf[] = [];
  const foe: Color = solver === 'w' ? 'b' : 'w';

  // 1) "Can the king take the [piece]?" — if a solver move puts a piece adjacent to enemy king & guarded.
  for (const st of steps) {
    if (!st.isSolver) continue;
    const pos = new Chess(st.fen);
    const sq = st.lastMove.to as Square;
    const moved = pos.get(sq);
    if (!moved) continue;
    const guards = pos.attackers(sq, solver);
    const foeKingSq = pos.board().flat().find((x) => x && x.color === foe && x.type === 'k')?.square;
    if (!foeKingSq || guards.length === 0) continue;
    const df = Math.abs(sq.charCodeAt(0) - foeKingSq.charCodeAt(0));
    const dr = Math.abs(Number(sq[1]) - Number(foeKingSq[1]));
    if (df <= 1 && dr <= 1) {
      const gp = pos.get(guards[0])!;
      const question = lang === 'pt'
        ? `O rei pode tomar ${moved.type === 'q' || moved.type === 'r' ? 'a' : 'o'} ${pName(moved.type)}?`
        : `Can the king take the ${pName(moved.type)}?`;
      const fallback = lang === 'pt'
        ? `Não: seu ${pName(gp.type)} em ${guards[0]} defende ${sq}, então o rei não pode capturar.`
        : `No — your ${pName(gp.type)} on ${guards[0]} guards ${sq}, so the king can’t take.`;
      whatIfs.push({
        question,
        fen: st.fen,
        lastMove: st.lastMove,
        arrows: [{ from: guards[0], to: sq, color: ARROW_GUARD }],
        facts: `${sq} guarded by ${PIECE_EN[gp.type]} ${guards[0]}; king on ${foeKingSq} cannot capture ${PIECE_EN[moved.type]} on ${sq}`,
        text: fallback,
      });
      break;
    }
  }

  // 2) Alternative opponent reply after move 1 (e.g. "What if the king goes to h1?").
  if (steps.length >= 2) {
    const afterFirst = new Chess(steps[0].fen);
    const mainReplySan = steps[1].san;
    const altReplies = afterFirst.moves({ verbose: true }).filter((mv) => mv.san !== mainReplySan);
    if (altReplies.length > 0) {
      // Prefer an alternative king move or capture if available.
      const alt = altReplies.find((mv) => mv.piece === 'k') ?? altReplies.find((mv) => mv.captured) ?? altReplies[0];
      afterFirst.move(alt);
      let punishSan = '';
      const arrows: Arrow[] = [];
      try {
        const ev = await evaluate(afterFirst.fen(), 10, 1);
        const u = ev.lines[0]?.uci;
        if (u) {
          const check = new Chess(afterFirst.fen());
          const pm = check.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
          if (pm) {
            punishSan = pm.san;
            arrows.push({ from: pm.from, to: pm.to, color: ARROW_ATTACK });
          }
        }
      } catch {
        // Optional
      }
      const question = lang === 'pt'
        ? (alt.piece === 'k' ? `E se o rei for para ${alt.to}?` : `E se o adversário jogar ${alt.san}?`)
        : (alt.piece === 'k' ? `What if the king goes to ${alt.to}?` : `What if they play ${alt.san}?`);
      const fallback = punishSan
        ? (lang === 'pt'
          ? `Se jogar ${alt.san}, você responde com ${punishSan} e mantém a vantagem decisiva.`
          : `After ${alt.san}, you follow with ${punishSan} and stay clearly winning.`)
        : (lang === 'pt'
          ? `Mesmo com ${alt.san}, sua posição continua ganhadora.`
          : `Even after ${alt.san}, your position remains winning.`);
      whatIfs.push({
        question,
        fen: afterFirst.fen(),
        lastMove: { from: alt.from, to: alt.to },
        arrows,
        facts: `alternative reply ${alt.san} (${PIECE_EN[alt.piece]} ${alt.from}->${alt.to})${punishSan ? `; best follow-up ${punishSan}` : ''}`,
        text: fallback,
      });
    }
  }

  // 3) Player's wrong move OR tempting alternative first move (e.g. "Why not take with the knight?").
  if (steps.length >= 1) {
    const startPos = new Chess(beforeFen);
    const mainFirst = steps[0];
    let altMove: Move | null = null;

    if (wrongMoves[0]) {
      try { altMove = startPos.move(wrongMoves[0]); } catch { altMove = null; }
    }
    if (!altMove) {
      const legal = startPos.moves({ verbose: true }).filter((mv) => mv.san !== mainFirst.san);
      const sameTarget = legal.find((mv) => mv.to === mainFirst.lastMove.to && mv.captured);
      const otherCheck = legal.find((mv) => mv.san.includes('+'));
      const pick = sameTarget ?? otherCheck ?? null;
      if (pick) altMove = startPos.move(pick);
    }

    if (altMove) {
      let refSan = '';
      const arrows: Arrow[] = [];
      try {
        const ev = await evaluate(startPos.fen(), 10, 1);
        const u = ev.lines[0]?.uci;
        if (u) {
          const check = new Chess(startPos.fen());
          const rm = check.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
          if (rm) {
            refSan = rm.san;
            arrows.push({ from: rm.from, to: rm.to, color: ARROW_ATTACK });
          }
        }
      } catch {
        // Optional
      }
      const sameSq = altMove.to === mainFirst.lastMove.to && !!altMove.captured;
      const question = sameSq
        ? (lang === 'pt' ? `Por que não tomar de ${pName(altMove.piece)}?` : `Why not take with the ${pName(altMove.piece)}?`)
        : (lang === 'pt' ? `Por que não jogar ${altMove.san}?` : `Why not play ${altMove.san}?`);
      const fallback = refSan
        ? (lang === 'pt'
          ? `Após ${altMove.san}, o adversário responde com ${refSan} e a tática não funciona.`
          : `After ${altMove.san}, the opponent answers with ${refSan} and the tactic slips away.`)
        : (lang === 'pt'
          ? `${altMove.san} permite que o adversário se defenda.`
          : `${altMove.san} lets the opponent defend.`);
      whatIfs.push({
        question,
        fen: startPos.fen(),
        lastMove: { from: altMove.from, to: altMove.to },
        arrows,
        facts: `alternative first move ${altMove.san} (${PIECE_EN[altMove.piece]} ${altMove.from}->${altMove.to})${refSan ? `; refutation ${refSan}` : ''}`,
        text: fallback,
      });
    }
  }

  const themes = puzzle.themes
    .filter((th) => Object.hasOwn(THEME_LABELS, th))
    .map((th) => THEME_LABELS[th])
    .slice(0, 3);

  return {
    puzzleId: puzzle.id,
    firstMoveSan: steps[0]?.san ?? '',
    solver,
    beforeFen,
    beforeLastMove,
    idea: buildIdeaFallback(steps[0], payoffStep),
    steps,
    whatIfs: whatIfs.slice(0, 3),
    lineSummary: steps.map((s) => s.san).join(' '),
    themes,
  };
}

/** Upgrades the walkthrough's plain sentences using the cached + fact-checked AI endpoint. */
export async function fetchWalkthroughCopy(wt: PuzzleWalkthrough): Promise<PuzzleWalkthrough> {
  try {
    const res = await apiFetch<{ idea: string; moves: string[]; whatIfs: string[] }>('/ai/walkthrough', {
      method: 'POST',
      bodyJson: {
        puzzleId: wt.puzzleId,
        lang,
        side: wt.solver,
        themes: wt.themes,
        lineSummary: wt.lineSummary,
        fallbackIdea: wt.idea,
        moves: wt.steps.map((s) => ({
          label: s.label,
          points: s.points,
          facts: s.facts,
          fallback: s.text,
        })),
        whatIfs: wt.whatIfs.map((w) => ({
          question: w.question,
          facts: w.facts,
          fallback: w.text,
        })),
      },
    });
    return {
      ...wt,
      idea: res.idea || wt.idea,
      steps: wt.steps.map((s, i) => ({ ...s, text: res.moves?.[i] || s.text })),
      whatIfs: wt.whatIfs.map((w, i) => ({ ...w, text: res.whatIfs?.[i] || w.text })),
    };
  } catch {
    return wt;
  }
}

const PT_TO_EN_PIECE: Record<string, string> = { C: 'N', D: 'Q', T: 'R', R: 'K', B: 'B' };

function tryFindLegalMove(fens: string[], question: string): { baseFen: string; move: Move; afterFen: string } | null {
  const tokens = question
    .replace(/[?!.,;:()"'“”]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && tok.length <= 7);

  for (const baseFen of fens) {
    for (const raw of tokens) {
      const candidates = [raw];
      if (PT_TO_EN_PIECE[raw[0]]) {
        candidates.push(PT_TO_EN_PIECE[raw[0]] + raw.slice(1));
      }
      for (const cand of candidates) {
        const c = new Chess(baseFen);
        try {
          const m = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(cand)
            ? c.move({ from: cand.slice(0, 2), to: cand.slice(2, 4), promotion: cand[4] })
            : c.move(cand);
          if (m) return { baseFen, move: m, afterFen: c.fen() };
        } catch {
          // Try next candidate
        }
      }
    }
  }
  return null;
}

function listPiecesCompact(fen: string): string {
  const c = new Chess(fen);
  const sideStr = (color: Color) =>
    c.board()
      .flat()
      .filter((x): x is NonNullable<typeof x> => !!x && x.color === color)
      .map((x) => `${x.type === 'p' ? '' : x.type.toUpperCase()}${x.square}`)
      .join(' ');
  return `White: ${sideStr('w')} | Black: ${sideStr('b')}`;
}

/**
 * Evaluates a user's custom "what if..." question:
 * - Detects any legal move (EN or PT notation) in the current or initial position
 * - Plays it on the board and checks the Stockfish reply + arrow
 * - Calls /api/v1/ai/what-if with strict chess-only guardrails (or falls back deterministically)
 */
export async function askCustomWhatIf(
  wt: PuzzleWalkthrough,
  activeFen: string,
  question: string,
  authenticated: boolean,
): Promise<WalkthroughWhatIf> {
  const q = question.trim();
  const candidateFens = [activeFen, wt.beforeFen, ...(wt.steps[0] ? [wt.steps[0].fen] : [])];
  const uniqueFens = [...new Set(candidateFens.filter(Boolean))];
  const parsed = tryFindLegalMove(uniqueFens, q);

  let fen = activeFen || wt.beforeFen;
  let lastMove: { from: string; to: string } | null = null;
  const arrows: Arrow[] = [];
  let moveFacts = '';
  let fallback = lang === 'pt'
    ? 'Use Abrir na Análise para testar essa ideia livremente no tabuleiro com o Stockfish.'
    : 'Try Open in Analysis to test that idea freely on the board with Stockfish.';

  if (parsed) {
    fen = parsed.afterFen;
    lastMove = { from: parsed.move.from, to: parsed.move.to };
    const afterPos = new Chess(fen);
    if (afterPos.isCheckmate()) {
      moveFacts = `move ${parsed.move.san} (${PIECE_EN[parsed.move.piece]} ${parsed.move.from}->${parsed.move.to}) delivers checkmate`;
      fallback = lang === 'pt'
        ? `${parsed.move.san} dá xeque-mate imediatamente.`
        : `${parsed.move.san} delivers checkmate right away.`;
    } else {
      let replySan = '';
      let evalStr = '';
      try {
        const ev = await evaluate(fen, 10, 1);
        const top = ev.lines[0];
        if (top) {
          evalStr = top.mate !== null
            ? `${top.mate > 0 ? '+' : '-'}M${Math.abs(top.mate)}`
            : `${top.cp >= 0 ? '+' : ''}${(top.cp / 100).toFixed(1)}`;
          const u = top.uci;
          const check = new Chess(fen);
          const rm = check.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
          if (rm) {
            replySan = rm.san;
            arrows.push({ from: rm.from, to: rm.to, color: ARROW_ATTACK });
          }
        }
      } catch {
        // Stockfish optional
      }
      moveFacts = `hypothetical move ${parsed.move.san} (${PIECE_EN[parsed.move.piece]} ${parsed.move.from}->${parsed.move.to})${replySan ? `; best reply ${replySan} (eval ${evalStr})` : ''}`;
      if (replySan) {
        fallback = lang === 'pt'
          ? `Após ${parsed.move.san}, a melhor resposta é ${replySan}.`
          : `After ${parsed.move.san}, the best reply is ${replySan}.`;
      }
    }
  }

  let text = fallback;
  if (authenticated) {
    try {
      const res = await apiFetch<{ answer: string }>('/ai/what-if', {
        method: 'POST',
        bodyJson: {
          puzzleId: wt.puzzleId,
          lang,
          side: wt.solver,
          lineSummary: wt.lineSummary,
          boardPieces: listPiecesCompact(parsed ? parsed.baseFen : fen),
          question: q,
          moveFacts,
          fallback,
        },
      });
      if (res.answer) text = res.answer;
    } catch {
      // Keep deterministic fallback
    }
  }

  return { question: q, fen, lastMove, arrows, facts: moveFacts, text };
}
