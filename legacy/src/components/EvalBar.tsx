import React from 'react';
import { EngineEval } from '../types/chess';
import { evalToWhiteWinProb, formatEvalScore } from '../engine/analysisEngine';

interface EvalBarProps {
  evaluation: EngineEval | null;
  flipped: boolean;
}

export const EvalBar: React.FC<EvalBarProps> = ({ evaluation, flipped }) => {
  const whitePct = evaluation ? Math.max(3, Math.min(97, evalToWhiteWinProb(evaluation) * 100)) : 50;
  const label = evaluation ? formatEvalScore(evaluation, 1).replace(/^\+/, '') : '0.0';
  return (
    <div
      aria-label="Evaluation bar"
      className="relative w-[14px] h-full rounded-[7px] overflow-hidden bg-[#3A302A] select-none shrink-0"
      title={`Evaluation ${evaluation ? formatEvalScore(evaluation, 2) : '0.00'}`}
    >
      <div
        className={`absolute left-0 right-0 bg-white transition-[height] duration-[600ms] ease-[cubic-bezier(.2,.8,.2,1)] ${
          flipped ? 'top-0' : 'bottom-0'
        }`}
        style={{ height: `${whitePct}%` }}
      />
      <span className="sr-only">{label}</span>
    </div>
  );
};
