import React from 'react';
import { PieceColor, PieceType } from '../types/chess';

interface PieceProps {
  color: PieceColor;
  type: PieceType;
  className?: string;
}

/**
 * Piece sets live in public/pieces/<set>/.
 *  - modern:  original set made for this app (scripts/generate-pieces.py) - flat, rounded
 * Open-licensed alternatives from Lichess (lichess-org/lila, public/piece/), each with a LICENSE.txt:
 *  - staunty: sadsnake1, CC BY-NC-SA 4.0 (non-commercial) - modern, bold
 *  - merida:  Armando Hernandez Marroquin, GPLv2+          - traditional
 */
const PIECE_SETS = {
  tempo: '',
  modern: '',
  staunty: 'Pieces: Staunty by sadsnake1 (CC BY-NC-SA 4.0)',
  merida: 'Pieces: Merida by Armando Hernandez Marroquin (GPLv2+)',
} as const;

/** Change this to switch piece sets. */
const PIECE_SET: keyof typeof PIECE_SETS = 'tempo';

export const PIECE_SET_CREDIT = PIECE_SETS[PIECE_SET];

const pieceUrl = (color: PieceColor, type: PieceType) =>
  `/pieces/${PIECE_SET}/${color}${type.toUpperCase()}.svg`;

export const ChessPieceSvg: React.FC<PieceProps> = ({ color, type, className = 'w-full h-full' }) => (
  <img
    src={pieceUrl(color, type)}
    alt=""
    aria-hidden="true"
    draggable={false}
    className={`${className} select-none`}
  />
);

export const MiniPieceIcon: React.FC<{
  type: PieceType;
  color?: PieceColor;
  className?: string;
}> = ({ type, color = 'w', className = 'w-3.5 h-3.5 inline-block' }) => {
  return <ChessPieceSvg type={type} color={color} className={className} />;
};
