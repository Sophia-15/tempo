import React from 'react';
import { MoveClassification } from '../types/chess';

export interface ClassificationMeta {
  id: MoveClassification;
  label: string;
  symbol: string;
  color: string;
  textColor: string;
  description: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant',
    symbol: '!!',
    color: '#1BAFA6',
    textColor: '#ffffff',
    description: 'A hard-to-find sacrifice or winning tactical masterstroke',
  },
  great: {
    id: 'great',
    label: 'Great',
    symbol: '!',
    color: '#3D7BE8',
    textColor: '#ffffff',
    description: 'A critical move that changes or saves the game',
  },
  best: {
    id: 'best',
    label: 'Best',
    symbol: '★',
    color: '#5BAE4C',
    textColor: '#ffffff',
    description: 'The #1 top engine recommendation',
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    symbol: '!',
    color: '#8DB33C',
    textColor: '#ffffff',
    description: 'Nearly as strong as the engine’s best move',
  },
  good: {
    id: 'good',
    label: 'Good',
    symbol: '✓',
    color: '#8bbf5a',
    textColor: '#ffffff',
    description: 'A solid, playable move',
  },
  book: {
    id: 'book',
    label: 'Book',
    symbol: 'B',
    color: '#B48A5C',
    textColor: '#ffffff',
    description: 'Established opening theory',
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    symbol: '?!',
    color: '#F2C14E',
    textColor: '#221C18',
    description: 'A slight slip that gives up some advantage',
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    symbol: '?',
    color: '#EE8333',
    textColor: '#ffffff',
    description: 'Noticeably worsens your position',
  },
  miss: {
    id: 'miss',
    label: 'Miss',
    symbol: '✕',
    color: '#E8604E',
    textColor: '#ffffff',
    description: 'Missed a decisive tactical opportunity or checkmate',
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder',
    symbol: '??',
    color: '#D93A3A',
    textColor: '#ffffff',
    description: 'A severe error that loses material or the game',
  },
};

/** Glyphs on a 24x24 grid, optically centered; drawn white with 2.6px rounded strokes. */
const GLYPHS: Record<MoveClassification, string> = {
  "brilliant": "<path d=\"M8.6 6.2V13.4\"/><circle cx=\"8.6\" cy=\"17.9\" r=\"1.75\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M15.4 6.2V13.4\"/><circle cx=\"15.4\" cy=\"17.9\" r=\"1.75\" fill=\"currentColor\" stroke=\"none\"/>",
  "great": "<path d=\"M12 6.2V13.4\"/><circle cx=\"12\" cy=\"17.9\" r=\"1.75\" fill=\"currentColor\" stroke=\"none\"/>",
  "best": "<path d=\"M12 4.6l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z\" fill=\"currentColor\" stroke-width=\"1.6\"/>",
  "excellent": "<path d=\"M5 10.5h2.6v8H5zM9.6 18.5v-7.6l3-5.6c.5-.9 1.7-1 2.3-.2.4.5.5 1.2.3 1.8l-.9 2.9h3.6c1.1 0 1.9 1 1.7 2.1l-1 5c-.2.9-1 1.6-1.9 1.6z\" fill=\"currentColor\" stroke-width=\"1.4\"/>",
  "good": "<path d=\"M6.5 12.4l3.7 3.7 7.3-7.6\"/>",
  "book": "<path d=\"M4.8 6.6c2.5-.9 4.9-.7 7.2.9v10.2c-2.3-1.6-4.7-1.8-7.2-.9zM19.2 6.6c-2.5-.9-4.9-.7-7.2.9v10.2c2.3-1.6 4.7-1.8 7.2-.9z\" fill=\"currentColor\" stroke-width=\"1.4\"/>",
  "inaccuracy": "<path d=\"M6.3999999999999995 8.6a2.8 2.8 0 1 1 4.06 2.38c-.95.5-1.45 1.15-1.45 2.2v.9\"/><circle cx=\"9.2\" cy=\"17.9\" r=\"1.75\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M16.4 6.2V13.4\"/><circle cx=\"16.4\" cy=\"17.9\" r=\"1.75\" fill=\"currentColor\" stroke=\"none\"/>",
  "mistake": "<path d=\"M9.4 8.6a3.1 3.1 0 1 1 4.50 2.63c-.95.5-1.45 1.15-1.45 2.2v.9\"/><circle cx=\"12.5\" cy=\"17.9\" r=\"1.75\" fill=\"currentColor\" stroke=\"none\"/>",
  "miss": "<path d=\"M7.6 7.6l8.8 8.8M16.4 7.6l-8.8 8.8\"/>",
  "blunder": "<path d=\"M5.8500000000000005 8.6a2.45 2.45 0 1 1 3.55 2.08c-.95.5-1.45 1.15-1.45 2.2v.9\"/><circle cx=\"8.3\" cy=\"17.9\" r=\"1.75\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M13.650000000000002 8.6a2.45 2.45 0 1 1 3.55 2.08c-.95.5-1.45 1.15-1.45 2.2v.9\"/><circle cx=\"16.1\" cy=\"17.9\" r=\"1.75\" fill=\"currentColor\" stroke=\"none\"/>"
};

interface BadgeProps {
  classification: MoveClassification;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'board';
  className?: string;
}

export const ClassificationBadge: React.FC<BadgeProps> = ({
  classification,
  size = 'sm',
  className = '',
}) => {
  const meta = CLASSIFICATION_META[classification];

  const sizeClass =
    size === 'xs'
      ? 'w-[18px] h-[18px] text-[9px]'
      : size === 'sm'
      ? 'w-5 h-5 text-[10px]'
      : size === 'md'
      ? 'w-6 h-6 text-[11px]'
      : size === 'lg'
      ? 'w-[26px] h-[26px]'
      : size === 'xl'
      ? 'w-[30px] h-[30px]'
      : 'text-[11px]';

  const isBoard = size === 'board';
  return (
    <span
      title={`${meta.label}: ${meta.description}`}
      style={{
        backgroundColor: meta.color,
        color: meta.textColor,
        ...(isBoard
          ? {
              width: '5cqw',
              height: '5cqw',
              minWidth: 22,
              minHeight: 22,
              border: '0.45cqw solid #FFFFFF',
              boxShadow: '0 0.6cqw 1.4cqw rgba(60,30,10,.35)',
            }
          : {}),
      }}
      className={`inline-flex items-center justify-center rounded-full shrink-0 select-none ${sizeClass} ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className={isBoard ? 'w-[72%] h-[72%]' : 'w-[74%] h-[74%]'}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: GLYPHS[classification] }}
      />
    </span>
  );
};
