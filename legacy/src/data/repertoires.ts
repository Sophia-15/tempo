import { Chess } from 'chess.js';
import { Repertoire, RepertoireLine, RepertoireStats } from '../types/chess';
import { detectOpening, fenToEpd, getOfflineBookMoves } from './openings';

const CUSTOM_REPERTOIRES_KEY = 'chess_review_custom_repertoires_v1';
const REPERTOIRE_STATS_KEY = 'chess_review_repertoire_stats_v1';

export interface RepertoireBookCandidate {
  san: string;
  uci: string;
  lineId: string;
  lineName: string;
  note?: string;
  plyNote?: string;
}

export const BUILTIN_REPERTOIRES: Repertoire[] = [
  {
    id: 'builtin-caro-kann-black',
    name: 'Caro-Kann Defense',
    eco: 'B10 to B19',
    side: 'b',
    description:
      'Rock-solid counterattacking response to 1. e4. Develop your light-squared bishop outside the pawn chain, strike with ...c5, and punish overextension.',
    isBuiltIn: true,
    createdAt: 1700000001,
    lines: [
      {
        id: 'ck-advance-main',
        name: 'Advance Variation (3. e5 Bf5)',
        moves: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 cxd4 Nxd4 Ne7',
        note: 'Get the c8-bishop outside the pawn chain with 3...Bf5 before playing ...e6, then undermine White’s d4-e5 chain with ...c5.',
        plyNotes: {
          2: '1...c6 prepares 2...d5 to challenge the center with solid pawn support.',
          4: '2...d5 immediately contests e4 and stakes a claim in the center.',
          6: '3...Bf5! Develop the light-squared bishop BEFORE closing it in with ...e6.',
          8: '4...e6 locks in a solid chain and prepares ...c5 and ...Ne7/...Nd7.',
          10: '5...c5! The signature Caro-Kann pawn break attacking the base of White’s center.',
          14: '7...Ne7 develops flexibly toward c6 or g6 without blocking the f-pawn.',
        },
      },
      {
        id: 'ck-advance-short',
        name: 'Advance: Tal / Short Attack (4. h4)',
        moves: 'e4 c6 d4 d5 e5 Bf5 h4 h5 Bd3 Bxd3 Qxd3 e6',
        note: 'Against the aggressive 4. h4, stop h5 with 4...h5 (or ...h6) immediately so your bishop never gets trapped.',
        plyNotes: {
          6: '3...Bf5 develops actively outside the chain.',
          8: '4...h5! Stops 5. h5 trapping your bishop and secures the g4/f5 squares.',
          10: '5...Bxd3 trades off White’s strong attacking bishop.',
          12: '6...e6 solidifies d5 and prepares ...c5 and ...Ne7-f5.',
        },
      },
      {
        id: 'ck-classical',
        name: 'Classical Variation (3. Nc3 dxe4 4. Nxe4 Bf5)',
        moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6',
        note: 'Trade pawns on e4, develop Bf5-g6-h7 safely with ...h6, and play a super-solid structure with great endgame prospects.',
        plyNotes: {
          6: '3...dxe4 releases tension cleanly so your pieces get active diagonals.',
          8: '4...Bf5 develops with tempo against the e4 knight.',
          10: '5...Bg6 retreats along the diagonal while keeping pressure on c2.',
          12: '6...h6! Creates an escape square on h7 before White plays h5.',
          14: '7...Nd7 prevents Ne5 from harassing your bishop and prepares ...Ngf6.',
          16: '8...Bh7 tucks the bishop safely away.',
          18: '9...Bxd3 trades your bishop for White’s active light-squared bishop.',
          20: '10...e6 opens the dark-squared bishop and prepares ...Ngf6 and ...Be7/Qc7.',
        },
      },
      {
        id: 'ck-exchange',
        name: 'Exchange Variation (3. exd5 cxd5)',
        moves: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7',
        note: 'In the Carlsbad structure, develop smoothly with ...Nc6, ...Nf6, ...Bg4, and prepare a queenside minority attack (...b5-b4).',
        plyNotes: {
          6: '3...cxd5 opens the c-file for your rooks and creates a Carlsbad pawn structure.',
          8: '4...Nc6 develops naturally and pressures d4.',
          10: '5...Nf6 controls e4 and prepares ...Bg4.',
          12: '6...Bg4 develops actively outside the pawn chain before ...e6.',
          14: '7...Qd7 defends b7 cleanly without weakening the queenside pawns.',
        },
      },
      {
        id: 'ck-panov',
        name: 'Panov-Botvinnik Attack (4. c4)',
        moves: 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Bb4 cxd5 Nxd5',
        note: 'White creates an Isolated Queen’s Pawn (IQP). Blockade d5 with a knight and trade pieces into a favorable endgame.',
        plyNotes: {
          8: '4...Nf6 immediately reinforces the d5 outpost.',
          10: '5...e6 supports d5 and prepares ...Bb4 or ...Be7.',
          12: '6...Bb4 pins the c3 knight and fights for control of d5.',
          14: '7...Nxd5! Establishes a monster knight blockading White’s isolated d4 pawn.',
        },
      },
      {
        id: 'ck-two-knights',
        name: 'Two Knights Attack (2. Nc3 d5 3. Nf3)',
        moves: 'e4 c6 Nc3 d5 Nf3 Bg4 h3 Bxf3 Qxf3 e6 d4 Nf6 Bd3 dxe4 Nxe4 Qxd4',
        note: 'Pin the f3 knight with 3...Bg4 and gladly give up the bishop pair for a rock-solid dark-square blockade and central counterplay.',
        plyNotes: {
          6: '3...Bg4 pins the knight and fights for the e4/d5 central squares.',
          8: '4...Bxf3 forces White’s queen out early and gives Black a sturdy structure.',
          10: '5...e6 creates a dark-square fortress before developing ...Nf6 and ...Bb4.',
          12: '6...Nf6 develops with pressure on e4.',
          14: '7...dxe4 opens the center cleanly.',
          16: '8...Qxd4 snatches the d4 pawn safely if White leaves it undefended.',
        },
      },
      {
        id: 'ck-fantasy',
        name: 'Fantasy Variation (3. f3)',
        moves: 'e4 c6 d4 d5 f3 dxe4 fxe4 e5 Nf3 exd4 Bc4 Nf6 O-O Be6',
        note: 'Punish 3. f3 by taking on e4 and striking immediately with 4...e5! to exploit White’s weakened kingside dark squares.',
        plyNotes: {
          6: '3...dxe4 takes the pawn and exposes the e1-h4 diagonal.',
          8: '4...e5! Strikes the center immediately, threatening ...Qh4+.',
          10: '5...exd4 wins central space while keeping the king safe.',
          12: '6...Nf6 develops and targets the e4 pawn.',
          14: '7...Be6 neutralizes White’s dangerous c4 bishop.',
        },
      },
    ],
  },
  {
    id: 'builtin-italian-white',
    name: 'Italian Game',
    eco: 'C50 to C55',
    side: 'w',
    description:
      'Classical 1. e4 repertoire for White combining rapid kingside development, c3+d4 central control, and sharp tactical pressure on f7.',
    isBuiltIn: true,
    createdAt: 1700000002,
    lines: [
      {
        id: 'it-giuoco-piano',
        name: 'Giuoco Piano (3...Bc5 4. c3)',
        moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O a6 a4 Ba7',
        note: 'Build a flexible center with c3 and d3, castle early, and preserve your c4 bishop with a4.',
        plyNotes: {
          5: '3. Bc4 aims directly at Black’s weakest square, f7.',
          7: '4. c3 prepares d4 and gives the c4 bishop a retreat to b3/c2.',
          9: '5. d3 defends e4 solidly and opens the c1 bishop.',
          11: '6. O-O gets your king safe before launching central action.',
        },
      },
      {
        id: 'it-two-knights-ng5',
        name: 'Knight Attack vs Two Knights (4. Ng5)',
        moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2',
        note: 'Test Black’s knowledge with 4. Ng5! attacking f7, then keep your extra pawn safely with Bb5+ and Be2.',
        plyNotes: {
          7: '4. Ng5! Attacks f7 twice, forcing Black into sharp theory.',
          9: '5. exd5 accepts the central pawn.',
          11: '6. Bb5+ disrupts Black’s coordination before retreating.',
          15: '8. Be2 keeps the extra pawn with a solid kingside.',
        },
      },
      {
        id: 'it-two-knights-d3',
        name: 'Quiet Italian vs Two Knights (4. d3)',
        moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3 d6 O-O a6 Re1',
        note: 'Steer into a rich positional Italian without letting Black grab the initiative.',
      },
    ],
  },
  {
    id: 'builtin-london-white',
    name: 'London System',
    eco: 'D02 / A48',
    side: 'w',
    description:
      'Reliable, low-theory 1. d4 pyramid setup with Bf4, e3, Nf3, c3, and Nd2. Easy to learn, deadly with a kingside attack.',
    isBuiltIn: true,
    createdAt: 1700000003,
    lines: [
      {
        id: 'lon-main-d5',
        name: 'Classical London vs 1...d5',
        moves: 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3',
        note: 'Build the d4-e3-c3 pyramid and tuck the bishop to g3 so ...Bxg3 opens the h-file for your rook.',
        plyNotes: {
          3: '2. Bf4 develops the dark-squared bishop outside the pawn chain immediately.',
          5: '3. e3 reinforces d4 and creates a retreat for the bishop on g3/h2.',
          7: '4. c3 completes the iconic London pawn triangle.',
          13: '7. Bg3! If Black captures, hxg3 opens the h-file for your h1 rook.',
        },
      },
      {
        id: 'lon-kid',
        name: 'London vs King’s Indian Setup',
        moves: 'd4 Nf6 Bf4 g6 Nc3 d5 e3 Bg7 h4 O-O Be2 c5 h5',
        note: 'Against a fianchettoed kingside, play aggressively with Nc3 and h4-h5 to pry open the h-file.',
      },
    ],
  },
  {
    id: 'builtin-sicilian-najdorf-black',
    name: 'Sicilian Najdorf',
    eco: 'B90 to B99',
    side: 'b',
    description:
      'The sharpest, most ambitious defense against 1. e4. Control b5 with 5...a6 and fight for dynamic counterplay on the queenside and e5.',
    isBuiltIn: true,
    createdAt: 1700000004,
    lines: [
      {
        id: 'naj-english',
        name: 'English Attack (6. Be3 e5)',
        moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7',
        note: 'Meet 6. Be3 with the energetic 6...e5!, kicking the d4 knight and fighting directly for d5.',
        plyNotes: {
          10: '5...a6! The Najdorf signature move. It prevents Bb5/Nb5 and prepares ...e5 or ...b5.',
          12: '6...e5! Gains central space and forces the knight away from d4.',
          14: '7...Be6 controls the d5 square and develops smoothly.',
        },
      },
      {
        id: 'naj-bg5',
        name: 'Main Line (6. Bg5 e6)',
        moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7',
        note: 'Keep the position flexible with 6...e6, ...Be7, and ...Qc7 before counterattacking on the queenside.',
      },
      {
        id: 'naj-alapin',
        name: 'vs Alapin Sicilian (2. c3 Nf6)',
        moves: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6',
        note: 'Counterattack White’s center immediately with 2...Nf6 and 5...Nc6 followed by ...d6.',
      },
    ],
  },
  {
    id: 'builtin-queens-gambit-white',
    name: "Queen's Gambit",
    eco: 'D06 to D69',
    side: 'w',
    description:
      'Classic 1. d4 2. c4 repertoire fighting for central dominance, space, and clean piece coordination.',
    isBuiltIn: true,
    createdAt: 1700000005,
    lines: [
      {
        id: 'qg-qgd',
        name: "Queen's Gambit Declined (2...e6)",
        moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3',
        note: 'The Exchange Variation gives White a clear minority attack plan (b4-b5) or kingside play with Nge2 and f3-e4.',
      },
      {
        id: 'qg-slav',
        name: 'vs Slav Defense (2...c6)',
        moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4',
        note: 'Play 5. a4 to stop ...b5, recover the c4 pawn cleanly, and control e4.',
      },
      {
        id: 'qg-qga',
        name: "vs Queen's Gambit Accepted (2...dxc4)",
        moves: 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6',
        note: 'Develop swiftly, reclaim the c4 pawn with tempo, and castle early.',
      },
    ],
  },
  {
    id: 'builtin-french-black',
    name: 'French Defense',
    eco: 'C00 to C19',
    side: 'b',
    description:
      'Resilient counterattacking structure against 1. e4. Attack White’s d4 pawn chain relentlessly with ...c5, ...Nc6, and ...Qb6.',
    isBuiltIn: true,
    createdAt: 1700000006,
    lines: [
      {
        id: 'fr-advance',
        name: 'Advance Variation (3. e5 c5)',
        moves: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 c4',
        note: 'Pile up maximum pressure on d4 with ...c5, ...Nc6, and ...Qb6.',
      },
      {
        id: 'fr-classical',
        name: 'Classical / Winawer (3. Nc3 Nf6)',
        moves: 'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be3',
        note: 'Strike White’s overextended center immediately with ...c5 and ...Nc6.',
      },
    ],
  },
];

export function parseMovesInputToSan(raw: string): {
  valid: boolean;
  moves: string[];
  error?: string;
  finalFen?: string;
  detectedOpening?: { eco: string; name: string };
} {
  // Strip PGN headers, comments, NAGs, move numbers, results
  const cleaned = raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return { valid: false, moves: [], error: 'Enter at least one legal chess move.' };
  }

  const tokens = cleaned.split(' ').filter(Boolean);
  const chess = new Chess();
  const moves: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    try {
      const m = chess.move(token);
      if (!m) {
        return {
          valid: false,
          moves,
          error: `Illegal move "${token}" at ply ${i + 1}.`,
        };
      }
      moves.push(m.san);
    } catch {
      return {
        valid: false,
        moves,
        error: `Invalid move "${token}" at ply ${i + 1}.`,
      };
    }
  }

  const detected = detectOpening(moves);
  return {
    valid: true,
    moves,
    finalFen: chess.fen(),
    detectedOpening: detected.bookDepth > 0 ? { eco: detected.eco, name: detected.name } : undefined,
  };
}

/**
 * Builds a transposition-aware lookup map from EPD -> candidate repertoire moves.
 * If activeLineId is provided, indexes only that line; otherwise indexes all lines in the repertoire.
 */
export function buildRepertoireBook(
  repertoire: Repertoire,
  activeLineId?: string | null
): Map<string, RepertoireBookCandidate[]> {
  const map = new Map<string, RepertoireBookCandidate[]>();
  const lines = activeLineId
    ? repertoire.lines.filter((l) => l.id === activeLineId)
    : repertoire.lines;

  for (const line of lines) {
    const tokens = line.moves.trim().split(/\s+/).filter(Boolean);
    const chess = new Chess();

    for (let idx = 0; idx < tokens.length; idx++) {
      const epd = fenToEpd(chess.fen());
      let played;
      try {
        played = chess.move(tokens[idx]);
      } catch {
        break;
      }
      if (!played) break;

      const uci = `${played.from}${played.to}${played.promotion || ''}`;
      const ply = idx + 1;
      const candidate: RepertoireBookCandidate = {
        san: played.san,
        uci,
        lineId: line.id,
        lineName: line.name,
        note: line.note,
        plyNote: line.plyNotes?.[ply],
      };

      const existing = map.get(epd) || [];
      if (!existing.some((c) => c.uci === uci && c.lineId === line.id)) {
        existing.push(candidate);
        map.set(epd, existing);
      }
    }
  }

  return map;
}

/**
 * Looks up unique repertoire candidate moves for a given FEN.
 */
export function getRepertoireCandidates(
  fen: string,
  book: Map<string, RepertoireBookCandidate[]>
): RepertoireBookCandidate[] {
  const raw = book.get(fenToEpd(fen)) || [];
  // Deduplicate by UCI while keeping notes
  const byUci = new Map<string, RepertoireBookCandidate>();
  for (const item of raw) {
    if (!byUci.has(item.uci)) {
      byUci.set(item.uci, item);
    }
  }
  return Array.from(byUci.values());
}

/**
 * Picks an opening-aware opponent move for the engine:
 * 1. If the current FEN is inside the active repertoire book, picks a candidate move
 *    (randomizing across variations when training all lines so the engine tests different sidelines!).
 * 2. Otherwise, if still in early opening (ply <= 10) and offline ECO book has a move whose
 *    opening name matches the repertoire's opening family (e.g. "Caro-Kann"), optionally plays it
 *    to keep testing thematic opening theory.
 * 3. Otherwise returns null so Stockfish plays the position.
 */
export function pickRepertoireEngineMove(params: {
  fen: string;
  ply: number;
  repertoire: Repertoire;
  book: Map<string, RepertoireBookCandidate[]>;
  activeLineId?: string | null;
}): { uci: string; san: string; lineName?: string; source: 'repertoire' | 'eco' } | null {
  const { fen, ply, repertoire, book, activeLineId } = params;

  const candidates = getRepertoireCandidates(fen, book);
  if (candidates.length > 0) {
    const chosen =
      activeLineId || candidates.length === 1
        ? candidates[0]
        : candidates[Math.floor(Math.random() * candidates.length)];
    return {
      uci: chosen.uci,
      san: chosen.san,
      lineName: chosen.lineName,
      source: 'repertoire',
    };
  }

  // Fallback: stay inside matching ECO opening family for early sidelines
  if (!activeLineId && ply <= 8) {
    const keyword = repertoire.name.split(/[:(]/)[0].trim().toLowerCase();
    const ecoMoves = getOfflineBookMoves(fen).filter((m) =>
      m.name.toLowerCase().includes(keyword.split(' ')[0])
    );
    if (ecoMoves.length > 0) {
      const pick = ecoMoves[Math.floor(Math.random() * ecoMoves.length)];
      return {
        uci: pick.uci,
        san: pick.san,
        lineName: pick.name,
        source: 'eco',
      };
    }
  }

  return null;
}

export function loadCustomRepertoires(): Repertoire[] {
  try {
    const raw = localStorage.getItem(CUSTOM_REPERTOIRES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomRepertoires(customs: Repertoire[]): void {
  try {
    localStorage.setItem(CUSTOM_REPERTOIRES_KEY, JSON.stringify(customs));
  } catch {
    // ignore storage quota issues
  }
}

export function loadAllRepertoires(): Repertoire[] {
  const customs = loadCustomRepertoires();
  // Allow user overrides of built-ins if they added lines to a built-in repertoire
  const customIds = new Set(customs.map((c) => c.id));
  const builtins = BUILTIN_REPERTOIRES.filter((b) => !customIds.has(b.id));
  return [...customs, ...builtins];
}

export function loadRepertoireStatsMap(): Record<string, RepertoireStats> {
  try {
    const raw = localStorage.getItem(REPERTOIRE_STATS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export function saveRepertoireSessionStats(
  repertoireId: string,
  session: {
    userMoves: number;
    inTheoryMoves: number;
    goodMoves: number;
    errorMoves: number;
    accuracy: number;
  }
): Record<string, RepertoireStats> {
  const map = loadRepertoireStatsMap();
  const prev = map[repertoireId] || {
    sessionsPlayed: 0,
    totalMoves: 0,
    inTheoryMoves: 0,
    bestOrGoodMoves: 0,
    mistakesAndBlunders: 0,
    bestAccuracy: 0,
  };

  map[repertoireId] = {
    sessionsPlayed: prev.sessionsPlayed + 1,
    totalMoves: prev.totalMoves + session.userMoves,
    inTheoryMoves: prev.inTheoryMoves + session.inTheoryMoves,
    bestOrGoodMoves: prev.bestOrGoodMoves + session.goodMoves,
    mistakesAndBlunders: prev.mistakesAndBlunders + session.errorMoves,
    bestAccuracy: Math.max(prev.bestAccuracy, Math.round(session.accuracy)),
    lastPlayedAt: Date.now(),
  };

  try {
    localStorage.setItem(REPERTOIRE_STATS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  return map;
}

export function formatMovesPreview(movesStr: string, maxPlies = 10): string {
  const tokens = movesStr.trim().split(/\s+/).filter(Boolean);
  const parts: string[] = [];
  for (let i = 0; i < Math.min(tokens.length, maxPlies); i++) {
    if (i % 2 === 0) {
      parts.push(`${Math.floor(i / 2) + 1}. ${tokens[i]}`);
    } else {
      parts.push(tokens[i]);
    }
  }
  if (tokens.length > maxPlies) parts.push('…');
  return parts.join(' ');
}
