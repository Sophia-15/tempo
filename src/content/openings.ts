import { Chess } from 'chess.js';

export interface OpeningDef { id: string; name: string; side: 'w' | 'b'; tint: string; key: string; lines: { id: string; name: string; moves: string }[] }

/** Tempo's own hand-written repertoires, merged into public/openings/repertoires.json by
 *  scripts/build-repertoires.ts. Line moves are SAN from move 1; `key` is the opening's key position. */
export const OPENINGS: OpeningDef[] = [
  {
    id: 'najdorf', name: 'Sicilian Najdorf', side: 'b', tint: 'var(--violet-tint)', key: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6',
    lines: [
      { id: 'naj-english', name: 'English Attack', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7' },
      { id: 'naj-bg5', name: 'Main line 6.Bg5', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7 Qf3 Qc7' },
      { id: 'naj-alapin', name: 'Against the Alapin', moves: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6' },
    ],
  },
];

export function fenAfter(moves: string[] | string): string {
  const c = new Chess();
  for (const m of (typeof moves === 'string' ? moves.split(' ') : moves).filter(Boolean)) c.move(m);
  return c.fen();
}
