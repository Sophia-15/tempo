import React, { useState } from 'react';
import { AnalyzedMove, EngineEval } from '../types/chess';
import { evalToWhiteWinProb, formatEvalScore } from '../engine/analysisEngine';
import { CLASSIFICATION_META } from './ClassificationBadge';

interface EvalGraphProps {
  initialEval: EngineEval | null;
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
  compact?: boolean;
  showPlayhead?: boolean;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({
  initialEval,
  moves,
  currentPly,
  onSelectPly,
  compact = false,
  showPlayhead = true,
}) => {
  const [hoverPly, setHoverPly] = useState<number | null>(null);

  if (moves.length === 0) {
    return (
      <div
        className={`${
          compact ? 'h-14' : 'h-20'
        } rounded-[14px] bg-[#FBF7F1] border-2 border-[#EADFCF] flex items-center justify-center text-[14px] font-semibold text-[#9A8E84]`}
      >
        Calculating evaluation graph...
      </div>
    );
  }

  const width = 380;
  const height = compact ? 58 : 76;

  const rawPoints: { ply: number; wp: number; ev: EngineEval; move?: AnalyzedMove }[] = [
    {
      ply: 0,
      wp: initialEval ? evalToWhiteWinProb(initialEval) : 0.5,
      ev: initialEval || { type: 'cp', value: 20, depth: 12, bestMoveUci: '', pvUci: [] },
    },
    ...moves.map((m) => ({
      ply: m.ply,
      wp: evalToWhiteWinProb(m.evalAfter),
      ev: m.evalAfter,
      move: m,
    })),
  ];

  const maxPly = Math.max(1, rawPoints.length - 1);
  const toX = (ply: number) => (ply / maxPly) * width;
  const toY = (wp: number) => (1 - Math.max(0.03, Math.min(0.97, wp))) * height;

  const linePath = rawPoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.ply).toFixed(1)} ${toY(pt.wp).toFixed(1)}`)
    .join(' ');
  const whiteFillPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSelectPly(Math.round(relX * maxPly));
  };

  const handleSvgMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverPly(Math.round(relX * maxPly));
  };

  const hovered = hoverPly !== null ? rawPoints[hoverPly] : null;
  const playheadX = toX(Math.min(currentPly, maxPly));

  return (
    <div className="relative rounded-[14px] overflow-hidden bg-[#3A302A] select-none">
      {hovered && (
        <div className="absolute top-1.5 right-2 z-10 bg-white rounded-[8px] px-2 py-1 text-[13px] font-bold text-[#221C18] pointer-events-none flex items-center gap-1.5 shadow">
          <span>
            {hovered.move
              ? `${hovered.move.moveNumber}${hovered.move.color === 'w' ? '.' : '...'} ${hovered.move.san}`
              : 'Start'}
          </span>
          <span className="font-mono text-[#5BAE4C]">{formatEvalScore(hovered.ev, 2)}</span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        onClick={handleSvgClick}
        onMouseMove={handleSvgMove}
        onMouseLeave={() => setHoverPly(null)}
        className={`w-full ${compact ? 'h-[58px]' : 'h-[76px]'} cursor-pointer block`}
      >
        {/* Black advantage dark area */}
        <rect x="0" y="0" width={width} height={height} fill="#3A302A" />

        {/* White advantage bright area (exact Chess.com look from video!) */}
        <path d={whiteFillPath} fill="#FFFFFF" />

        {/* Equal 0.0 midline */}
        <line
          x1="0"
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="rgba(120,115,108,0.45)"
          strokeWidth="1"
        />

        {/* Key moment dots */}
        {rawPoints.map((pt) => {
          const cls = pt.move?.classification;
          if (!cls || !['brilliant', 'great', 'blunder', 'miss', 'mistake'].includes(cls)) {
            return null;
          }
          return (
            <circle
              key={pt.ply}
              cx={toX(pt.ply)}
              cy={toY(pt.wp)}
              r="2.8"
              fill={CLASSIFICATION_META[cls].color}
              stroke="#FFFFFF"
              strokeWidth="0.9"
            />
          );
        })}

        {/* Vertical playhead cursor (exact Chess.com red/orange vertical cursor in video!) */}
        {showPlayhead && (
          <line
            x1={playheadX}
            y1="0"
            x2={playheadX}
            y2={height}
            stroke="#E5553B"
            strokeWidth="4"
          />
        )}
      </svg>
    </div>
  );
};
