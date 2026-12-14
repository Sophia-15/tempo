import { Chess } from 'chess.js';
import { GameHeaders, ParsedGame, ParsedMove, PieceColor, PieceType } from '../types/chess';
import { detectOpeningByFens } from '../data/openings';

function parseClockToSeconds(clockStr: string): number | undefined {
  const parts = clockStr.trim().split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return undefined;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 1) {
    return parts[0];
  }
  return undefined;
}

export function formatClockDisplay(seconds?: number, rawClock?: string): string | undefined {
  if (seconds !== undefined && !Number.isNaN(seconds)) {
    const clamped = Math.max(0, seconds);
    const hrs = Math.floor(clamped / 3600);
    const mins = Math.floor((clamped % 3600) / 60);
    const secs = Math.floor(clamped % 60);
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }
  if (rawClock) {
    return rawClock.replace(/^0:/, '').replace(/\.\d+$/, '');
  }
  return undefined;
}

/**
 * Extract [%clk ...] annotations aligned to ply index by scanning raw PGN move text.
 */
function extractClocksFromPgn(rawPgn: string): string[] {
  // Remove header tags
  const moveSection = rawPgn
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' '); // strip simple inline variations

  const clocks: string[] = [];
  const clkRegex = /\[%clk\s+([0-9:.]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = clkRegex.exec(moveSection)) !== null) {
    clocks.push(match[1]);
  }
  return clocks;
}

/**
 * Clean problematic PGN edge cases (nested variations, stray comments, smart quotes)
 * while preserving headers and main line.
 */
function normalizePgn(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim();
}

export function parsePgnGame(rawInput: string): ParsedGame {
  const cleaned = normalizePgn(rawInput);
  if (!cleaned) {
    throw new Error('Please paste or upload a valid PGN.');
  }

  const chess = new Chess();

  try {
    chess.loadPgn(cleaned, { strict: false });
  } catch {
    // Fallback: try stripping comments & variations manually and feeding SAN tokens
    const withoutHeaders = cleaned.replace(/\[[^\]]*\]/g, ' ');
    const stripped = withoutHeaders
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\$\d+/g, ' ')
      .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
      .replace(/\d+\.+/g, ' ')
      .trim();

    const tokens = stripped.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      throw new Error('Could not find any valid chess moves in this PGN.');
    }
    chess.reset();
    for (const token of tokens) {
      const m = chess.move(token);
      if (!m) {
        throw new Error(`Invalid or unrecognized move "${token}" in PGN.`);
      }
    }
  }

  const rawHeaders = chess.header();
  const headers: GameHeaders = {
    White: rawHeaders.White || 'White',
    Black: rawHeaders.Black || 'Black',
    WhiteElo: rawHeaders.WhiteElo ?? undefined,
    BlackElo: rawHeaders.BlackElo ?? undefined,
    Result: rawHeaders.Result || '*',
    Date: rawHeaders.Date ?? undefined,
    Event: rawHeaders.Event ?? undefined,
    Site: rawHeaders.Site ?? undefined,
    TimeControl: rawHeaders.TimeControl ?? undefined,
    Termination: rawHeaders.Termination ?? undefined,
    ECO: rawHeaders.ECO ?? undefined,
    Opening: rawHeaders.Opening ?? undefined,
  };

  const verboseHistory = chess.history({ verbose: true });
  if (verboseHistory.length === 0) {
    throw new Error('This PGN contains no moves to analyze.');
  }

  // Reconstruct start FEN (supports custom [FEN "..."] games!)
  const startFen = rawHeaders.FEN || new Chess().fen();
  const replay = new Chess(startFen);

  const rawClocks = extractClocksFromPgn(cleaned);
  const hasPerMoveClocks = rawClocks.length === verboseHistory.length;

  // Determine initial time from TimeControl header (e.g., "600" or "600+5")
  let baseSeconds: number | undefined;
  let incrementSeconds = 0;
  if (headers.TimeControl) {
    const tcMatch = headers.TimeControl.match(/^(\d+)(?:\+(\d+))?$/);
    if (tcMatch) {
      baseSeconds = Number(tcMatch[1]);
      incrementSeconds = tcMatch[2] ? Number(tcMatch[2]) : 0;
    }
  }

  const lastClockByColor: Record<PieceColor, number | undefined> = {
    w: baseSeconds,
    b: baseSeconds,
  };

  const moves: ParsedMove[] = [];
  const sanList: string[] = [];

  for (let i = 0; i < verboseHistory.length; i++) {
    const h = verboseHistory[i];
    const fenBefore = replay.fen();
    const applied = replay.move({
      from: h.from,
      to: h.to,
      promotion: h.promotion,
    });
    const fenAfter = replay.fen();

    const ply = i + 1;
    const color: PieceColor = applied.color;
    const moveNumber = Math.floor(i / 2) + 1;
    const uci = `${applied.from}${applied.to}${applied.promotion || ''}`;

    let clock: string | undefined;
    let clockSeconds: number | undefined;
    let timeSpentSec: number | undefined;

    if (hasPerMoveClocks) {
      clock = rawClocks[i];
      clockSeconds = parseClockToSeconds(clock);
      if (clockSeconds !== undefined) {
        const prev = lastClockByColor[color];
        if (prev !== undefined) {
          timeSpentSec = Math.max(0.1, Number((prev + incrementSeconds - clockSeconds).toFixed(1)));
        }
        lastClockByColor[color] = clockSeconds;
      }
    }

    sanList.push(applied.san);
    moves.push({
      ply,
      moveNumber,
      color,
      san: applied.san,
      uci,
      from: applied.from,
      to: applied.to,
      piece: applied.piece as PieceType,
      captured: applied.captured as PieceType | undefined,
      promotion: applied.promotion as PieceType | undefined,
      flags: applied.flags,
      fenBefore,
      fenAfter,
      clock,
      clockSeconds,
      timeSpentSec,
    });
  }

  const detected = detectOpeningByFens(
    moves.map((m) => m.fenAfter),
    sanList
  );
  const openingName = headers.Opening || detected.name;
  const openingEco = headers.ECO || detected.eco;

  // Infer result if missing
  if (headers.Result === '*') {
    if (replay.isCheckmate()) {
      headers.Result = replay.turn() === 'w' ? '0-1' : '1-0';
    } else if (replay.isDraw()) {
      headers.Result = '1/2-1/2';
    }
  }

  return {
    headers,
    pgn: cleaned,
    initialFen: startFen,
    moves,
    openingName,
    openingEco,
    bookDepth: detected.bookDepth,
  };
}

export interface MaterialInfo {
  capturedByWhite: PieceType[]; // Black pieces captured by White
  capturedByBlack: PieceType[]; // White pieces captured by Black
  whiteAdvantage: number; // positive = White up material, negative = Black up
}

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const START_COUNTS: Record<PieceType, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

export function computeMaterialFromFen(fen: string): MaterialInfo {
  const boardPart = fen.split(' ')[0];
  const counts: Record<PieceColor, Record<PieceType, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };

  for (const ch of boardPart) {
    if (ch === '/' || (ch >= '1' && ch <= '8')) continue;
    const isUpper = ch === ch.toUpperCase();
    const color: PieceColor = isUpper ? 'w' : 'b';
    const piece = ch.toLowerCase() as PieceType;
    if (piece in counts[color]) {
      counts[color][piece]++;
    }
  }

  const order: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
  const capturedByWhite: PieceType[] = [];
  const capturedByBlack: PieceType[] = [];

  let whiteScore = 0;
  let blackScore = 0;

  for (const pt of order) {
    whiteScore += counts.w[pt] * PIECE_VALUES[pt];
    blackScore += counts.b[pt] * PIECE_VALUES[pt];

    const missingBlack = Math.max(0, START_COUNTS[pt] - counts.b[pt]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(pt);

    const missingWhite = Math.max(0, START_COUNTS[pt] - counts.w[pt]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(pt);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: whiteScore - blackScore,
  };
}
