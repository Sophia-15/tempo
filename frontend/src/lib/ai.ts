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

/** Runs a quick browser Stockfish check so the AI explains verified lines instead of guessing. */
export async function buildCoachContext(puzzle: Puzzle, wrongMoves: string[] = []): Promise<CoachContext> {
  const { fen, side, setupMove, solution } = parsePuzzlePosition(puzzle);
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
    if (ctx.setupMove) lines.push(`- Último lance do adversário: ${ctx.setupMove}`);
    if (ctx.solution.length) lines.push(`- Solução: ${ctx.solution.join(' ')}`);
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
    if (ctx.setupMove) lines.push(`- Opponent’s last move: ${ctx.setupMove}`);
    if (ctx.solution.length) lines.push(`- Solution: ${ctx.solution.join(' ')}`);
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
