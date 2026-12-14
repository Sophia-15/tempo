import React from 'react';
import { AnalyzedMove, EngineEval, GameHeaders, GameReviewSummary, MoveClassification } from '../types/chess';
import { CLASSIFICATION_META, ClassificationBadge } from './ClassificationBadge';
import { Bubble, OttoAvatar, TypedText } from './ui';

interface ReviewSummaryProps {
  headers: GameHeaders;
  summary: GameReviewSummary | null;
  initialEval: EngineEval | null;
  analyzedMoves: AnalyzedMove[];
  currentPly: number;
  isAnalyzing: boolean;
  progressPct: number;
  onStartReview: () => void;
  onOpenImport: () => void;
  onSelectPly: (ply: number) => void;
  onJumpToClassification: (cls: MoveClassification, color: 'w' | 'b') => void;
}

const ROWS: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];
const ALWAYS: MoveClassification[] = ['brilliant', 'great', 'best', 'mistake', 'blunder'];

export const ReviewSummary: React.FC<ReviewSummaryProps> = ({
  headers,
  summary,
  isAnalyzing,
  progressPct,
  onStartReview,
  onOpenImport,
  onJumpToClassification,
}) => {
  const name = (side: 'w' | 'b') => (side === 'w' ? headers.White : headers.Black) || (side === 'w' ? 'White' : 'Black');

  return (
    <div className="t-card flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 overflow-y-auto p-[26px] pb-2 flex flex-col gap-[18px]">
        <div className="flex gap-3 items-start">
          <OttoAvatar size={56} />
          <div className="flex-1 min-w-0">
            {isAnalyzing || !summary ? (
              <div className="t-bubble bg-[#FFE4DC] flex flex-col gap-3" style={{ borderRadius: '4px 20px 20px 20px' }}>
                <span>Hoo! Let me go through your game move by move…</span>
                <span className="flex items-center gap-3">
                  <span className="flex-1 h-2.5 rounded-[5px] bg-[#221C18]/10 overflow-hidden">
                    <span className="block h-full rounded-[5px] bg-[#E5553B] transition-[width] duration-200" style={{ width: `${progressPct}%` }} />
                  </span>
                  <span className="font-mono text-[16px] font-medium">{progressPct}%</span>
                </span>
              </div>
            ) : (
              <Bubble bg="#FFE4DC">
                <TypedText key={summary.overviewBlurb} text={summary.overviewBlurb} />
              </Bubble>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {(['w', 'b'] as const).map((side) => {
            const acc = summary ? (side === 'w' ? summary.whiteAccuracy : summary.blackAccuracy) : null;
            const est = summary ? (side === 'w' ? summary.whiteRatingEstimate : summary.blackRatingEstimate) : null;
            return (
              <div
                key={side}
                className={`rounded-[22px] p-4 flex flex-col gap-2 min-w-0 ${side === 'w' ? 'bg-[#DDE8FF]' : 'bg-[#FBF7F1] border-2 border-[#EADFCF]'}`}
              >
                <span className={`text-[15px] font-bold leading-none truncate ${side === 'w' ? 'text-[#2340A8]' : 'text-[#6B5F56]'}`}>
                  {name(side)}
                </span>
                <span className="font-display text-[44px] leading-none" style={{ letterSpacing: '-0.03em' }}>
                  {acc !== null ? acc.toFixed(1) : 'n/a'}
                </span>
                <span className={`text-[14px] font-semibold leading-none ${side === 'w' ? 'text-[#33384A]' : 'text-[#6B5F56]'}`}>
                  accuracy{est ? ` · plays like ${est}` : ''}
                </span>
              </div>
            );
          })}
        </div>

        {summary && (
          <div className="flex flex-col gap-1">
            {ROWS.filter((c) => ALWAYS.includes(c) || summary.whiteCounts[c] + summary.blackCounts[c] > 0).map((cls) => {
              const w = summary.whiteCounts[cls];
              const b = summary.blackCounts[cls];
              const count = (val: number, side: 'w' | 'b') => (
                <button
                  type="button"
                  disabled={val === 0}
                  onClick={() => onJumpToClassification(cls, side)}
                  title={val ? `Show ${name(side)}'s ${CLASSIFICATION_META[cls].label.toLowerCase()} moves` : undefined}
                  className="text-center font-mono text-[18px] leading-none rounded-[8px] py-1.5 enabled:cursor-pointer enabled:hover:bg-[#F6F0E6]"
                  style={{ color: val ? '#221C18' : '#C4B8AB' }}
                >
                  {val}
                </button>
              );
              return (
                <div key={cls} className="grid grid-cols-[1fr_44px_32px_44px] items-center min-h-[36px]">
                  <span className="text-[17px] font-semibold leading-none">{CLASSIFICATION_META[cls].label}</span>
                  {count(w, 'w')}
                  <span className="flex justify-center">
                    <ClassificationBadge classification={cls} size="lg" />
                  </span>
                  {count(b, 'b')}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="p-[26px] pt-4 grid grid-cols-[1fr_1.8fr] gap-2.5 shrink-0">
        <button type="button" onClick={onOpenImport} className="btn-outline min-h-[58px] text-[16px]">
          New game
        </button>
        <button
          type="button"
          onClick={onStartReview}
          disabled={isAnalyzing || !summary}
          className="btn-tempo btn-cobalt min-h-[58px] text-[22px]"
        >
          {isAnalyzing ? `Analysing… ${progressPct}%` : 'Start review'}
        </button>
      </div>
    </div>
  );
};
