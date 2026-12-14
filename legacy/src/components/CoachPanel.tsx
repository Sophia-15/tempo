import React from 'react';
import { ChevronRight } from 'lucide-react';
import { AnalyzedMove, EngineLine, PhaseTakeaway } from '../types/chess';
import { ClassificationBadge } from './ClassificationBadge';
import { KIND_TINT, OttoAvatar, TypedText } from './ui';
import { formatEvalScore } from '../engine/analysisEngine';

interface CoachPanelProps {
  currentMove: AnalyzedMove | null;
  activeTakeaway: PhaseTakeaway | null;
  openingName: string;
  isAnalyzing: boolean;
  progressPct: number;
  showExplain: boolean;
  onToggleExplain: () => void;
  bestPreviewStep: number;
  bestPreviewSanLine: string[];
  onToggleBestPreview: () => void;
  onAdvanceBestPreview: () => void;
  onExitBestPreview: () => void;
  onNextMove: () => void;
  onOpenImport: () => void;
  canGoNext: boolean;
  isFinishedTakeaways: boolean;
  retryMode: boolean;
  retryFeedback: { status: 'idle' | 'success' | 'wrong'; message: string } | null;
  onStartRetry: () => void;
  onCancelRetry: () => void;
  isExploring: boolean;
  onReturnToGame: () => void;
  liveLines: EngineLine[];
  engineName: string;
  onPlayEngineLine: (line: EngineLine) => void;
}

export const CoachPanel: React.FC<CoachPanelProps> = ({
  currentMove,
  activeTakeaway,
  openingName,
  isAnalyzing,
  progressPct,
  showExplain,
  onToggleExplain,
  bestPreviewStep,
  bestPreviewSanLine,
  onToggleBestPreview,
  onAdvanceBestPreview,
  onExitBestPreview,
  onNextMove,
  onOpenImport,
  canGoNext,
  isFinishedTakeaways,
  retryMode,
  retryFeedback,
  onStartRetry,
  onCancelRetry,
  isExploring,
  onReturnToGame,
  liveLines,
  engineName,
  onPlayEngineLine,
}) => {
  const isSuboptimal =
    currentMove &&
    (currentMove.classification === 'inaccuracy' ||
      currentMove.classification === 'mistake' ||
      currentMove.classification === 'miss' ||
      currentMove.classification === 'blunder');

  const canRetry = Boolean(isSuboptimal && currentMove?.bestMoveUci);
  const isPreviewingBest = bestPreviewStep > 0;
  const maxPreviewSteps = Math.min(5, bestPreviewSanLine.length);
  const evalBadgeText = currentMove ? formatEvalScore(currentMove.evalAfter, 2) : '0.00';

  const kind = currentMove?.classification;
  const tint = kind ? KIND_TINT[kind] ?? '#FFE4DC' : '#FFE4DC';
  const evalPill = (text: string) => (
    <span className="ml-auto shrink-0 px-[9px] py-1.5 rounded-[9px] bg-[#221C18] text-white font-mono text-[14px] leading-none">{text}</span>
  );

  let card: React.ReactNode;
  let cardBg = tint;
  if (isAnalyzing) {
    cardBg = '#FFE4DC';
    card = (
      <>
        <span className="font-display text-[21px] leading-[1.15]">Still thinking…</span>
        <span className="flex items-center gap-3">
          <span className="flex-1 h-2.5 rounded-[5px] bg-[#221C18]/10 overflow-hidden">
            <span className="block h-full rounded-[5px] bg-[#E5553B] transition-[width] duration-200" style={{ width: `${progressPct}%` }} />
          </span>
          <span className="font-mono text-[16px]">{progressPct}%</span>
        </span>
      </>
    );
  } else if (activeTakeaway) {
    cardBg = '#DDE8FF';
    card = (
      <>
        <span className="flex items-center gap-2.5">
          <span className="font-display text-[21px] leading-[1.15]">{activeTakeaway.title}</span>
          {evalPill(`${activeTakeaway.whiteScore} / ${activeTakeaway.blackScore}`)}
        </span>
        <p className="m-0 text-[17px] font-semibold leading-[1.45]">{activeTakeaway.summary}</p>
      </>
    );
  } else if (isPreviewingBest && currentMove) {
    cardBg = '#E3F3DC';
    card = (
      <>
        <span className="flex items-center gap-2.5">
          <ClassificationBadge classification="best" size="xl" />
          <span className="font-display text-[21px] leading-[1.15]">The best line</span>
        </span>
        <span className="flex flex-wrap gap-1.5 font-mono text-[16px]">
          {bestPreviewSanLine.slice(0, maxPreviewSteps).map((san, idx) => (
            <span
              key={`${san}-${idx}`}
              className="px-2 py-1 rounded-[8px]"
              style={
                idx === bestPreviewStep - 1
                  ? { background: '#5BAE4C', color: '#FFFFFF' }
                  : idx < bestPreviewStep - 1
                  ? { background: '#FFFFFF' }
                  : { color: '#6B5F56' }
              }
            >
              {san}
            </span>
          ))}
        </span>
        <span className="flex gap-2">
          {bestPreviewStep <= maxPreviewSteps && (
            <button type="button" onClick={onAdvanceBestPreview} className="btn-outline min-h-[40px] px-3.5 text-[15px] flex items-center gap-1">
              {bestPreviewStep === 1 ? `Play ${bestPreviewSanLine[0]}` : `Next: ${bestPreviewSanLine[bestPreviewStep - 1]}`}
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
          <button type="button" onClick={onExitBestPreview} className="min-h-[40px] px-2 text-[15px] font-bold text-[#4A4039] hover:text-[#221C18] cursor-pointer">
            Back to the move
          </button>
        </span>
      </>
    );
  } else if (isExploring) {
    cardBg = '#DDE8FF';
    card = (
      <>
        <span className="flex items-center gap-2.5">
          <span className="font-display text-[21px] leading-[1.15]">Trying your own ideas</span>
        </span>
        <p className="m-0 text-[17px] font-semibold leading-[1.45]">Play any move on the board. The engine lines update below.</p>
        <button type="button" onClick={onReturnToGame} className="btn-outline self-start min-h-[40px] px-3.5 text-[15px]">
          Back to the game
        </button>
      </>
    );
  } else if (retryMode) {
    const ok = retryFeedback?.status === 'success';
    const wrong = retryFeedback?.status === 'wrong';
    cardBg = ok ? '#E3F3DC' : wrong ? '#FDDCDC' : '#FFF0C2';
    card = (
      <>
        <span className="flex items-center gap-2.5">
          <span className="font-display text-[21px] leading-[1.15]">{ok ? 'Great find!' : wrong ? 'Not quite. Try again.' : 'Find a better move'}</span>
        </span>
        <p className="m-0 text-[17px] font-semibold leading-[1.45]">
          {retryFeedback?.message || `Instead of ${currentMove?.san ?? ''}, play a stronger move on the board.`}
        </p>
        <button type="button" onClick={onCancelRetry} className="btn-outline self-start min-h-[40px] px-3.5 text-[15px]">
          Stop trying
        </button>
      </>
    );
  } else if (currentMove) {
    card = (
      <>
        <span className="flex items-center gap-2.5">
          <ClassificationBadge classification={currentMove.classification} size="xl" />
          <span className="font-display text-[21px] leading-[1.15] min-w-0">
            {currentMove.skillEarned ? `${currentMove.san} earns a skill point` : currentMove.coachTitle}
          </span>
          {evalPill(evalBadgeText)}
        </span>
        <p className="m-0 text-[17px] font-semibold leading-[1.45]">
          <TypedText key={`${currentMove.ply}-${currentMove.san}`} text={currentMove.coachMessage} />
        </p>
        {currentMove.classification === 'book' && openingName && (
          <span className="text-[15px] font-bold text-[#8A5A00]">{openingName}</span>
        )}
        {isSuboptimal && currentMove.bestMoveSan && currentMove.bestMoveSan !== currentMove.san && (
          <span className="text-[16px] font-bold">
            Best was <span className="font-mono font-medium">{currentMove.bestMoveSan}</span>
            {canRetry && (
              <>
                {' · '}
                <button type="button" onClick={onStartRetry} className="text-[#3559D6] hover:underline cursor-pointer">
                  try it yourself
                </button>
              </>
            )}
          </span>
        )}
      </>
    );
  } else {
    cardBg = '#FFE4DC';
    card = (
      <>
        <span className="font-display text-[21px] leading-[1.15]">Here we go</span>
        <p className="m-0 text-[17px] font-semibold leading-[1.45]">
          {openingName ? `${openingName}. ` : ''}Press Next, or the right arrow key, to step through the game.
        </p>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-3 items-start">
        <OttoAvatar size={56} />
        <div
          className="flex-1 min-w-0 p-4 flex flex-col gap-2.5 transition-colors duration-300"
          style={{ background: cardBg, borderRadius: '4px 20px 20px 20px' }}
        >
          {card}
        </div>
      </div>

      {isFinishedTakeaways ? (
        <button type="button" onClick={onOpenImport} className="btn-tempo btn-cobalt btn-sm w-full min-h-[54px] text-[19px]">
          Review another game
        </button>
      ) : (
        <div className="grid grid-cols-[1fr_1fr_1.4fr] gap-2.5">
          <button
            type="button"
            onClick={onToggleExplain}
            className={`btn-outline min-h-[54px] text-[16px] ${showExplain ? '!border-[#221C18]' : ''}`}
          >
            {showExplain ? 'Hide lines' : 'Lines'}
          </button>
          <button
            type="button"
            onClick={onToggleBestPreview}
            disabled={!currentMove?.bestMoveUci || Boolean(activeTakeaway)}
            className={`btn-outline min-h-[54px] text-[16px] ${isPreviewingBest ? '!border-[#221C18]' : ''}`}
          >
            {isPreviewingBest ? 'Hide best' : 'Show best'}
          </button>
          <button
            type="button"
            onClick={onNextMove}
            disabled={!canGoNext && !activeTakeaway}
            className="btn-tempo btn-cobalt btn-sm min-h-[54px] text-[19px]"
          >
            Next
          </button>
        </div>
      )}

      {(showExplain || isExploring) && (
        <div className="rounded-[20px] bg-[#FBF7F1] border-2 border-[#EADFCF] p-2 flex flex-col gap-1 animate-modal">
          <span className="px-2 pt-1 pb-1.5 text-[14px] font-extrabold text-[#6B5F56]">{engineName}</span>
          {liveLines.length === 0 ? (
            <span className="px-2 pb-2 text-[15px] font-semibold text-[#9A8E84]">Working out the best lines…</span>
          ) : (
            liveLines.slice(0, 3).map((line) => {
              const score = formatEvalScore(
                { type: line.type, value: line.value, depth: line.depth, bestMoveUci: line.pvUci[0] || '', pvUci: line.pvUci },
                2
              );
              const whiteBetter = line.type === 'mate' ? line.value > 0 : line.value >= 0;
              return (
                <button
                  type="button"
                  key={line.multipv}
                  onClick={() => onPlayEngineLine(line)}
                  title="Play this line on the board"
                  className="w-full flex items-center gap-2.5 text-left px-2 py-1.5 rounded-[12px] hover:bg-white transition-colors cursor-pointer"
                >
                  <span
                    className="font-mono text-[14px] px-2 py-1 rounded-[8px] min-w-[56px] text-center shrink-0"
                    style={whiteBetter ? { background: '#FFFFFF', border: '2px solid #EADFCF' } : { background: '#221C18', color: '#FFFFFF' }}
                  >
                    {score}
                  </span>
                  <span className="truncate font-mono text-[15px] text-[#4A4039]">{line.pvSan.slice(0, 6).join(' ')}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
