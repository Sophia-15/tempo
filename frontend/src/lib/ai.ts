import { Chess } from 'chess.js';
import { apiFetch } from './api';
import { evaluate, type EngineLine } from './engine';
import { lang } from './i18n';
import { THEME_LABELS } from './puzzles';
import type { Puzzle } from './types';

export interface CoachEngineLine {
  label: string;
  eval: string;
  pv: string;
}

export interface CoachTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface CoachContext {
  puzzleId: string;
  fen: string;
  side: 'w' | 'b';
  rating: number;
  themes: string[];
  setupMove: string;
  solution: string[];
  wrongMoves: string[];
  boardPieces: string;
  solutionSteps: string[];
  engineLines: CoachEngineLine[];
}

let aiStatusCache: boolean | null = null;
let aiStatusPromise: Promise<boolean> | null = null;

/** Checks whether the backend has an AI provider key configured. */
export function checkAIEnabled(): Promise<boolean> {
  if (aiStatusCache !== null) return Promise.resolve(aiStatusCache);
  if (!aiStatusPromise) {
    aiStatusPromise = apiFetch<{ ai_enabled?: boolean }>('/status')
      .then((res) => {
        aiStatusCache = !!res.ai_enabled;
        return aiStatusCache;
      })
      .catch(() => {
        aiStatusCache = false;
        return false;
      });
  }
  return aiStatusPromise;
}

function fmtEval(line: EngineLine): string {
  if (line.mate !== null) return `${line.mate > 0 ? '+' : '-'}M${Math.abs(line.mate)}`;
  const pawns = (line.cp / 100).toFixed(1);
  return line.cp >= 0 ? `+${pawns}` : pawns;
}

function pvToSan(fen: string, pvUci: string[], maxPlies = 6): string {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const uci of pvUci.slice(0, maxPlies)) {
    try {
      const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (!m) break;
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out.join(' ');
}

/** Extracts the FEN right after the opponent's setup move and converts moves to SAN. */
export function parsePuzzlePosition(puzzle: Puzzle): {
  fen: string;
  side: 'w' | 'b';
  setupMove: string;
  solution: string[];
} {
  const c = new Chess(puzzle.fen);
  let setupMove = '';
  if (puzzle.moves[0]) {
    const u = puzzle.moves[0];
    const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (m) setupMove = m.san;
  }
  const fen = c.fen();
  const side = c.turn();
  const solution: string[] = [];
  for (const u of puzzle.moves.slice(1)) {
    try {
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      if (!m) break;
      solution.push(m.san);
    } catch {
      break;
    }
  }
  return { fen, side, setupMove, solution };
}

const PIECE_NAME: Record<string, string> = {
  k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn',
};
const PIECE_ORDER = ['k', 'q', 'r', 'b', 'n', 'p'] as const;

/** Lists every piece and its exact square so the LLM never has to decode FEN mentally. */
function describeBoard(fen: string): string {
  const c = new Chess(fen);
  const byColor: Record<'w' | 'b', Record<string, string[]>> = {
    w: { k: [], q: [], r: [], b: [], n: [], p: [] },
    b: { k: [], q: [], r: [], b: [], n: [], p: [] },
  };
  for (const row of c.board()) {
    for (const sq of row) {
      if (sq) byColor[sq.color][sq.type].push(sq.square);
    }
  }
  const fmtSide = (color: 'w' | 'b') => {
    const parts: string[] = [];
    for (const p of PIECE_ORDER) {
      const sqs = byColor[color][p];
      if (!sqs.length) continue;
      if (p === 'p') parts.push(`pawns ${sqs.join(' ')}`);
      else parts.push(...sqs.map((s) => `${p.toUpperCase()}${s}`));
    }
    return parts.join(', ');
  };
  return `White: ${fmtSide('w')} | Black: ${fmtSide('b')}`;
}

/** Walks the official solution with chess.js and emits verified tactical facts per move. */
function describeSolution(fen: string, solutionSan: string[]): string[] {
  const c = new Chess(fen);
  const steps: string[] = [];
  for (let i = 0; i < solutionSan.length; i++) {
    const san = solutionSan[i];
    try {
      const m = c.move(san);
      if (!m) break;
      const who = m.color === 'w' ? 'White' : 'Black';
      const foe = m.color === 'w' ? 'b' : 'w';
      const facts: string[] = [`${PIECE_NAME[m.piece]} ${m.from}->${m.to}`];
      if (m.captured) facts.push(`captures ${PIECE_NAME[m.captured]} on ${m.to}`);
      if (m.promotion) facts.push(`promotes to ${PIECE_NAME[m.promotion]}`);
      if (m.flags.includes('k')) facts.push('castles kingside');
      if (m.flags.includes('q')) facts.push('castles queenside');

      // Find enemy pieces directly attacked from the destination square.
      const targets: string[] = [];
      for (const row of c.board()) {
        for (const sq of row) {
          if (!sq || sq.color !== foe) continue;
          if (c.attackers(sq.square, m.color).includes(m.to)) {
            targets.push(`${PIECE_NAME[sq.type]} on ${sq.square}`);
          }
        }
      }
      if (targets.length) facts.push(`attacks ${targets.join(' & ')}`);
      if (c.isCheckmate()) facts.push('checkmate');
      else if (c.inCheck()) facts.push('check');

      steps.push(`${i + 1}. ${who} ${m.san} (${facts.join('; ')})`);
    } catch {
      break;
    }
  }
  return steps;
}

/** Runs a quick browser Stockfish check so the AI explains verified lines instead of guessing. */
export async function buildCoachContext(puzzle: Puzzle, wrongMoves: string[] = []): Promise<CoachContext> {
  const { fen, side, setupMove, solution } = parsePuzzlePosition(puzzle);
  const boardPieces = describeBoard(fen);
  const solutionSteps = describeSolution(fen, solution);
  const themes = puzzle.themes
    .filter((th) => Object.hasOwn(THEME_LABELS, th))
    .map((th) => THEME_LABELS[th])
    .slice(0, 6);

  const engineLines: CoachEngineLine[] = [];
  try {
    const top = await evaluate(fen, 12, 2);
    if (top.lines[0]) {
      engineLines.push({
        label: 'Best line',
        eval: fmtEval(top.lines[0]),
        pv: pvToSan(fen, top.lines[0].pv, 6),
      });
    }
    if (top.lines[1]) {
      engineLines.push({
        label: '2nd best',
        eval: fmtEval(top.lines[1]),
        pv: pvToSan(fen, top.lines[1].pv, 5),
      });
    }

    // Check opponent's alternative reply after the first solution move (e.g. if they decline a sacrifice).
    if (solution[0]) {
      const afterFirst = new Chess(fen);
      try {
        const m1 = afterFirst.move(solution[0]);
        if (m1 && !afterFirst.isGameOver()) {
          const replies = await evaluate(afterFirst.fen(), 12, 2);
          if (replies.lines[1]) {
            engineLines.push({
              label: `If opponent tries 2nd-best reply after ${m1.san}`,
              eval: fmtEval(replies.lines[1]),
              pv: pvToSan(afterFirst.fen(), replies.lines[1].pv, 5),
            });
          }
        }
      } catch {
        // Ignore
      }
    }

    // Also evaluate the refutation of the player's first wrong move, if any.
    const firstWrong = wrongMoves[0];
    if (firstWrong) {
      const c = new Chess(fen);
      try {
        const m = c.move(firstWrong);
        if (m) {
          const ref = await evaluate(c.fen(), 12, 1);
          if (ref.lines[0]) {
            engineLines.push({
              label: `Refutation after ${m.san}`,
              eval: fmtEval(ref.lines[0]),
              pv: pvToSan(c.fen(), ref.lines[0].pv, 5),
            });
          }
        }
      } catch {
        // Ignore invalid SAN
      }
    }
  } catch {
    // Stockfish unavailable: fall back to FEN + official solution + themes.
  }

  return {
    puzzleId: puzzle.id,
    fen,
    side,
    rating: puzzle.rating,
    themes,
    setupMove,
    solution,
    wrongMoves: wrongMoves.slice(0, 4),
    boardPieces,
    solutionSteps,
    engineLines,
  };
}

/** Builds a ready-to-paste prompt for external AIs (ChatGPT, Gemini, Claude). */
export function formatExternalPrompt(ctx: CoachContext): string {
  const sideLabel = lang === 'pt'
    ? (ctx.side === 'w' ? 'Brancas' : 'Pretas')
    : (ctx.side === 'w' ? 'White' : 'Black');

  const lines: string[] = [];
  if (lang === 'pt') {
    lines.push('Explique este problema de xadrez de forma clara e objetiva, focando em por que o primeiro lance da solução funciona:');
    lines.push(`- Puzzle: #${ctx.puzzleId}${ctx.rating ? ` (rating ${ctx.rating})` : ''}`);
    lines.push(`- Vez de: ${sideLabel}`);
    lines.push(`- FEN: ${ctx.fen}`);
    if (ctx.boardPieces) lines.push(`- Peças no tabuleiro: ${ctx.boardPieces}`);
    if (ctx.setupMove) lines.push(`- Último lance do adversário: ${ctx.setupMove}`);
    if (ctx.solution.length) lines.push(`- Solução: ${ctx.solution.join(' ')}`);
    if (ctx.solutionSteps.length) {
      lines.push('- Detalhes verificados dos lances:');
      for (const st of ctx.solutionSteps) lines.push(`  • ${st}`);
    }
    if (ctx.themes.length) lines.push(`- Temas: ${ctx.themes.join(', ')}`);
    if (ctx.wrongMoves.length) lines.push(`- Lance(s) que eu tentei: ${ctx.wrongMoves.join(', ')}`);
    if (ctx.engineLines.length) {
      lines.push('- Linhas do Stockfish:');
      for (const l of ctx.engineLines) lines.push(`  • ${l.label} (${l.eval}): ${l.pv}`);
    }
  } else {
    lines.push('Explain this chess puzzle clearly, focusing on why the first move of the solution works:');
    lines.push(`- Puzzle: #${ctx.puzzleId}${ctx.rating ? ` (rating ${ctx.rating})` : ''}`);
    lines.push(`- Side to move: ${sideLabel}`);
    lines.push(`- FEN: ${ctx.fen}`);
    if (ctx.boardPieces) lines.push(`- Pieces on board: ${ctx.boardPieces}`);
    if (ctx.setupMove) lines.push(`- Opponent’s last move: ${ctx.setupMove}`);
    if (ctx.solution.length) lines.push(`- Solution: ${ctx.solution.join(' ')}`);
    if (ctx.solutionSteps.length) {
      lines.push('- Verified move breakdown:');
      for (const st of ctx.solutionSteps) lines.push(`  • ${st}`);
    }
    if (ctx.themes.length) lines.push(`- Themes: ${ctx.themes.join(', ')}`);
    if (ctx.wrongMoves.length) lines.push(`- Move(s) I tried: ${ctx.wrongMoves.join(', ')}`);
    if (ctx.engineLines.length) {
      lines.push('- Stockfish lines:');
      for (const l of ctx.engineLines) lines.push(`  • ${l.label} (${l.eval}): ${l.pv}`);
    }
  }
  return lines.join('\n');
}

export async function askPuzzleCoach(
  ctx: CoachContext,
  opts: { history?: CoachTurn[]; question?: string } = {},
): Promise<string> {
  const res = await apiFetch<{ reply: string }>('/ai/explain', {
    method: 'POST',
    bodyJson: {
      ...ctx,
      lang,
      history: opts.history ?? [],
      question: opts.question ?? '',
    },
  });
  return res.reply;
}
