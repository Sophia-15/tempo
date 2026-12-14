import React from 'react';
import { PieceColor, PieceType } from '../types/chess';
import { MiniPieceIcon } from './ChessPieces';

interface PlayerBarProps {
  name: string;
  elo?: string;
  color: PieceColor;
  capturedPieces: PieceType[];
  materialAdvantage: number;
  clockDisplay?: string;
  isTurn: boolean;
  /** Character portrait; falls back to an initial in a coloured circle. */
  avatarSrc?: string;
  /** Second line under the name (level, status). Captured pieces show when absent. */
  sub?: React.ReactNode;
  /** Anything to pin on the right (opening chip, result pill). Replaces the clock. */
  tag?: React.ReactNode;
}

const initialOf = (name: string) => (name.trim()[0] || '?').toUpperCase();

export const PlayerBar: React.FC<PlayerBarProps> = ({
  name,
  elo,
  color,
  capturedPieces,
  materialAdvantage,
  clockDisplay,
  isTurn,
  avatarSrc,
  sub,
  tag,
}) => {
  const capturedColor: PieceColor = color === 'w' ? 'b' : 'w';
  const showElo = elo && elo !== '?';
  const captured =
    capturedPieces.length > 0 || materialAdvantage > 0 ? (
      <span className="flex items-center">
        <span className="flex items-center -space-x-1.5">
          {capturedPieces.slice(0, 15).map((pt, i) => (
            <MiniPieceIcon key={`${pt}-${i}`} type={pt} color={capturedColor} className="w-[18px] h-[18px]" />
          ))}
        </span>
        {materialAdvantage > 0 && <span className="ml-1.5 font-mono text-[14px] text-[#6B5F56]">+{materialAdvantage}</span>}
      </span>
    ) : null;
  const second = sub ?? captured;

  return (
    <div className="flex items-center gap-3.5 min-h-[52px] select-none">
      {avatarSrc ? (
        <img src={avatarSrc} alt="" className="w-[52px] h-[52px] rounded-full shrink-0" />
      ) : (
        <span
          className="w-[52px] h-[52px] rounded-full shrink-0 flex items-center justify-center font-display text-[22px] text-white"
          style={{ background: color === 'w' ? '#3559D6' : '#221C18' }}
          aria-hidden="true"
        >
          {initialOf(name)}
        </span>
      )}
      <div className="min-w-0 flex flex-col gap-1">
        <span className="font-display text-[20px] leading-[1.1] truncate">
          {name}
          {showElo && <span className="ml-1.5 font-mono font-medium text-[16px] text-[#6B5F56]">{elo}</span>}
        </span>
        {second && <span className="text-[15px] font-semibold leading-none text-[#6B5F56] truncate">{second}</span>}
      </div>
      {tag ? (
        <div className="ml-auto shrink-0">{tag}</div>
      ) : (
        clockDisplay && (
          <span
            className={`ml-auto shrink-0 px-3.5 py-2.5 rounded-[12px] font-mono text-[20px] leading-none transition-colors ${
              isTurn ? 'bg-[#221C18] text-white' : 'bg-white border-2 border-[#EADFCF]'
            }`}
          >
            {clockDisplay}
          </span>
        )
      )}
    </div>
  );
};
