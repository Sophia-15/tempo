// Character bots: pick from Stockfish's MultiPV list with personality biases and controlled mistakes.
import { Chess, type Move } from 'chess.js';
import type { Character } from './types';
import { botEngine } from './engine';

/** The bot answers within this time, whatever its depth: strong enough, and it keeps the game moving. */
const BOT_MAX_MS = 1500;
const evaluate = (fen: string, depth: number, multiPv: number) => botEngine.evaluate(fen, depth, multiPv, BOT_MAX_MS);
import { bookMoves } from './eco';
import { TRAP_LINES } from '../content/traps';

export interface BotChoice { uci: string; san: string; reason: 'book' | 'trap' | 'blunder' | 'engine' | 'forced' }

const toUci = (m: Move) => `${m.from}${m.to}${m.promotion ?? ''}`;

function softmaxPick<T>(items: T[], score: (t: T) => number, temperature: number): T {
  const max = Math.max(...items.map(score));
  const ws = items.map((t) => Math.exp((score(t) - max) / Math.max(1, temperature)));
  const sum = ws.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum;
  for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}

function kingSquare(c: Chess, color: 'w' | 'b') {
  for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === color) return p.square;
  return 'e1';
}
const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function bias(c: Character, m: Move, ply: number, chess: Chess, bestScore: number): number {
  const capture = m.flags.includes('c') || m.flags.includes('e');
  const check = m.san.includes('+') || m.san.includes('#');
  switch (c.bot.bias) {
    case 'captures': return capture ? 100 : 0;
    case 'greedy': return capture ? 200 : 0;
    case 'queen': return m.piece === 'q' && ply < 24 ? 80 : 0;
    case 'quiet': return !capture && !check ? 30 : 0;
    case 'attack': {
      if (check) return 40;
      if (m.piece === 'p') {
        const ek = kingSquare(chess, m.color === 'w' ? 'b' : 'w');
        if (Math.abs(m.to.charCodeAt(0) - ek.charCodeAt(0)) <= 2) return 40;
      }
      return 0;
    }
    case 'trades': {
      if (bestScore > 150 && capture && m.captured && m.captured !== 'p' && Math.abs(VAL[m.captured] - VAL[m.piece]) <= 1) return 40;
      return 0;
    }
    default: return 0;
  }
}

/** Choose the bot's move. `history` is the SAN list from the normal start position (empty if a custom start). */
export async function botMove(c: Character, fen: string, history: string[] | null): Promise<BotChoice> {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 1) return { uci: toUci(legal[0]), san: legal[0].san, reason: 'forced' };
  const ply = history?.length ?? 40;

  // Juniper: follow a trap line while the game matches it.
  if (c.bot.bias === 'traps' && history) {
    const lines = TRAP_LINES.filter((l) => l.moves.length > history.length && history.every((s, i) => l.moves[i] === s));
    const pick = lines[Math.floor(Math.random() * lines.length)];
    const san = pick?.moves[history.length];
    const m = san ? legal.find((x) => x.san === san) : undefined;
    if (m) return { uci: toUci(m), san: m.san, reason: 'trap' };
  }

  // Mistake roll
  if (Math.random() < c.bot.blunder) {
    if (c.bot.bias === 'captures') {
      const caps = legal.filter((m) => m.flags.includes('c'));
      const pool = caps.length && Math.random() < 0.6 ? caps : legal;
      const m = pool[Math.floor(Math.random() * pool.length)];
      return { uci: toUci(m), san: m.san, reason: 'blunder' };
    }
    const all = await evaluate(fen, 1, legal.length);
    const bottom = all.lines.slice(Math.ceil(all.lines.length / 2));
    if (bottom.length) {
      const l = bottom[Math.floor(Math.random() * bottom.length)];
      return { uci: l.uci, san: l.san, reason: 'blunder' };
    }
  }

  const res = await evaluate(fen, c.bot.depth, c.bot.pool);
  if (!res.lines.length) {
    const m = legal[Math.floor(Math.random() * legal.length)];
    return { uci: toUci(m), san: m.san, reason: 'engine' };
  }
  const best = res.lines[0].score;

  // Sable: a long opening book, as long as the book move is about as good as the engine's.
  if (c.bot.bias === 'book' && ply < 40) {
    const book = new Set(bookMoves(fen));
    const ok = res.lines.filter((l) => book.has(l.san) && l.score >= best - 60);
    if (ok.length) {
      const l = ok[Math.floor(Math.random() * ok.length)];
      return { uci: l.uci, san: l.san, reason: 'book' };
    }
  }

  const scored = res.lines.map((l) => {
    const m = legal.find((x) => toUci(x) === l.uci);
    return { l, adj: l.score + (m ? bias(c, m, ply, chess, best) : 0) };
  });
  const choice = softmaxPick(scored, (s) => s.adj, c.bot.temperature);
  return { uci: choice.l.uci, san: choice.l.san, reason: 'engine' };
}
