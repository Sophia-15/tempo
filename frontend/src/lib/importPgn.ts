// Bring outside games (chess.com, Lichess, any PGN) into Tempo for review.
import { Chess } from 'chess.js';
import type { Game } from './types';
import { identifyEcoFens } from './eco';

export const IMPORTED = 'imported';
const NAME_KEY = 'tempo-import-name';

export const rememberedName = () => localStorage.getItem(NAME_KEY) ?? '';
export const rememberName = (n: string) => n.trim() && localStorage.setItem(NAME_KEY, n.trim());

/** A file can hold many games: split before each [Event ...] header block. */
export function splitPgn(text: string): string[] {
  const clean = text.replace(/\r\n?/g, '\n').replace(/^﻿/, '').trim();
  if (!clean) return [];
  return clean.split(/\n\s*\n(?=\[Event\s)/).map((s) => s.trim()).filter(Boolean);
}

export interface ParsedPgn {
  pgn: string; white: string; black: string; whiteElo?: number; blackElo?: number;
  result: Game['result']; endReason: Game['endReason']; startFen?: string; plies: number;
  date?: string; site?: string; timeControl: string | null; fens: string[];
}

export function parsePgn(text: string): ParsedPgn {
  const c = new Chess();
  c.loadPgn(text);
  const h = c.getHeaders();
  const hist = c.history();
  if (!hist.length) throw new Error('no moves');
  const startFen = h.FEN && h.SetUp !== '0' ? h.FEN : undefined;
  const replay = new Chess(startFen);
  const fens = hist.map((s) => { replay.move(s); return replay.fen(); });

  let result = (h.Result ?? '*') as Game['result'];
  if (c.isCheckmate()) result = c.turn() === 'w' ? '0-1' : '1-0';
  else if (c.isDraw()) result = '1/2-1/2';
  if (!['1-0', '0-1', '1/2-1/2'].includes(result)) result = '*';

  const term = (h.Termination ?? '').toLowerCase();
  const endReason: Game['endReason'] = c.isCheckmate() ? 'mate'
    : c.isStalemate() ? 'stalemate'
    : result === '*' ? 'unfinished'
    : /time|flag/.test(term) ? 'time'
    : result === '1/2-1/2' ? 'draw'
    : /checkmate/.test(term) ? 'mate' : 'resign';

  const elo = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
  const date = h.UTCDate ?? h.Date;
  const tc = h.TimeControl && h.TimeControl !== '-' ? h.TimeControl : null;
  return {
    pgn: c.pgn(), white: clean(h.White) || 'White', black: clean(h.Black) || 'Black',
    whiteElo: elo(h.WhiteElo), blackElo: elo(h.BlackElo), result, endReason, startFen, plies: hist.length,
    date: date && /^\d{4}\.\d{2}\.\d{2}$/.test(date) ? date.replace(/\./g, '-') : undefined,
    site: clean(h.Site), timeControl: tc, fens,
  };
}
const clean = (s?: string) => (s && s !== '?' ? s.trim() : '');

/** Which side the user played, from the names in the PGN. */
export function guessSide(p: Pick<ParsedPgn, 'white' | 'black'>, names: string[]): 'w' | 'b' | null {
  const ns = names.map((n) => n.trim().toLowerCase()).filter(Boolean);
  if (ns.includes(p.white.toLowerCase())) return 'w';
  if (ns.includes(p.black.toLowerCase())) return 'b';
  return null;
}

export async function toGame(p: ParsedPgn, side: 'w' | 'b'): Promise<Game> {
  const opening = p.startFen ? undefined : (await identifyEcoFens(p.fens.slice(0, 40)).catch(() => null)) ?? undefined;
  return {
    id: crypto.randomUUID(), opponentId: IMPORTED, playerColor: side, timeControl: p.timeControl,
    pgn: p.pgn, result: p.result, endReason: p.endReason,
    opening,
    playedAt: p.date ? new Date(`${p.date}T12:00:00`).toISOString() : new Date().toISOString(),
    startFen: p.startFen,
    imported: { white: p.white, black: p.black, whiteElo: p.whiteElo, blackElo: p.blackElo, site: p.site || undefined },
  };
}
