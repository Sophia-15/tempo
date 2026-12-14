import React, { useMemo } from 'react';
import { Chess } from 'chess.js';
import { ChessPieceSvg } from './ChessPieces';
import type { PieceColor, PieceType } from '../types/chess';

const LIGHT = '#F1DFC0';
const DARK = '#B98A5E';
const HL_L = '#F7E27A';
const HL_D = '#DDB948';
const FILES = 'abcdefgh';

/** Play a space-separated SAN line from the start; returns the final FEN and the last move squares. */
export function positionAfter(moves: string, maxPlies = 99): { fen: string; last: [string, string] | null } {
  const chess = new Chess();
  let last: [string, string] | null = null;
  for (const san of moves.split(/\s+/).filter(Boolean).slice(0, maxPlies)) {
    try {
      const m = chess.move(san);
      last = [m.from, m.to];
    } catch {
      break;
    }
  }
  return { fen: chess.fen(), last };
}

interface MiniBoardProps {
  fen: string;
  last?: [string, string] | null;
  flipped?: boolean;
}

/** Static, non-interactive board used for thumbnails (opening cards). */
export const MiniBoard: React.FC<MiniBoardProps> = ({ fen, last, flipped }) => {
  const grid = useMemo(() => {
    const rows = fen.split(' ')[0].split('/');
    return rows.map((row) => {
      const out: string[] = [];
      for (const c of row) {
        if (/\d/.test(c)) for (let i = 0; i < +c; i++) out.push('');
        else out.push(c);
      }
      return out;
    });
  }, [fen]);

  const cells = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const f = flipped ? 7 - x : x;
      const r = flipped ? y + 1 : 8 - y;
      const c = grid[8 - r]?.[f] ?? '';
      const sq = `${FILES[f]}${r}`;
      const light = (f + r) % 2 === 1;
      const hl = last && (last[0] === sq || last[1] === sq);
      cells.push(
        <div key={sq} className="relative" style={{ background: hl ? (light ? HL_L : HL_D) : light ? LIGHT : DARK }}>
          {c && (
            <div className="absolute inset-[2%]">
              <ChessPieceSvg
                color={(c === c.toUpperCase() ? 'w' : 'b') as PieceColor}
                type={c.toLowerCase() as PieceType}
              />
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <div className="relative w-full aspect-square" style={{ containerType: 'inline-size' }}>
      <div
        className="absolute inset-0 grid grid-cols-8 grid-rows-8 overflow-hidden"
        style={{ borderRadius: '2.4cqw', boxShadow: '0 2.5cqw 6cqw rgba(90,55,20,.22), 0 0 0 0.6cqw #8E6440' }}
      >
        {cells}
      </div>
    </div>
  );
};
