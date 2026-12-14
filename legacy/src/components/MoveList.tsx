import React, { useEffect, useRef } from 'react';
import { AnalyzedMove, ParsedMove, PhaseTakeaway } from '../types/chess';
import { ClassificationBadge } from './ClassificationBadge';

interface MoveListProps {
  moves: (ParsedMove | AnalyzedMove)[];
  currentPly: number;
  result?: string;
  takeaways?: PhaseTakeaway[];
  activeTakeawayId?: PhaseTakeaway['id'] | null;
  onSelectPly: (ply: number) => void;
  onSelectTakeaway?: (id: PhaseTakeaway['id']) => void;
  onNextHighlight?: () => void;
  onOpenImport?: () => void;
}

function isAnalyzed(move: ParsedMove | AnalyzedMove): move is AnalyzedMove {
  return 'classification' in move;
}

export const MoveList: React.FC<MoveListProps> = ({
  moves,
  currentPly,
  result,
  takeaways,
  activeTakeawayId,
  onSelectPly,
  onSelectTakeaway,
  onNextHighlight,
  onOpenImport,
}) => {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [currentPly, activeTakeawayId]);

  const rows: {
    moveNumber: number;
    white?: ParsedMove | AnalyzedMove;
    black?: ParsedMove | AnalyzedMove;
  }[] = [];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.color === 'w') {
      rows.push({ moveNumber: m.moveNumber, white: m });
    } else if (
      rows.length > 0 &&
      !rows[rows.length - 1].black &&
      rows[rows.length - 1].moveNumber === m.moveNumber
    ) {
      rows[rows.length - 1].black = m;
    } else {
      rows.push({ moveNumber: m.moveNumber, black: m });
    }
  }

  const isActive = (m?: ParsedMove | AnalyzedMove) => Boolean(m && !activeTakeawayId && currentPly === m.ply);
  const cell = (m?: ParsedMove | AnalyzedMove) =>
    m ? (
      <button
        type="button"
        ref={isActive(m) ? activeRef : undefined}
        onClick={() => onSelectPly(m.ply)}
        className="justify-self-start max-w-full flex items-center gap-2 px-2 py-[5px] rounded-[10px] transition-colors cursor-pointer hover:bg-[#221C18]/[0.05]"
        style={isActive(m) ? { background: '#FFE4DC' } : undefined}
      >
        {isAnalyzed(m) && <ClassificationBadge classification={m.classification} size="sm" />}
        <span className="font-mono text-[17px] leading-none truncate">{m.san}</span>
      </button>
    ) : (
      <span />
    );

  return (
    <div className="flex-1 min-h-[140px] overflow-y-auto rounded-[20px] bg-[#FBF7F1] border-2 border-[#EADFCF] p-2 select-none">
      {rows.length === 0 ? (
        <div className="px-2 py-2.5 text-[15px] font-semibold text-[#9A8E84]">No moves yet.</div>
      ) : (
        <>
          {rows.map((row, idx) => (
            <div key={`${row.moveNumber}-${idx}`} className="grid grid-cols-[34px_1fr_1fr] items-center min-h-[40px] px-1">
              <span className="font-mono text-[16px] text-[#9A8E84]">{row.moveNumber}.</span>
              {cell(row.white)}
              {cell(row.black)}
            </div>
          ))}

          {result && result !== '*' && (
            <div className="px-2 pt-2 pb-1">
              <span className="inline-block px-2.5 py-1.5 rounded-[10px] bg-[#221C18] text-white font-mono text-[15px] leading-none">{result}</span>
            </div>
          )}

          {takeaways && takeaways.length > 0 && onSelectTakeaway && (
            <div className="pt-2 flex flex-col gap-1.5">
              {takeaways.map((tk) => {
                const on = activeTakeawayId === tk.id;
                return (
                  <button
                    type="button"
                    key={tk.id}
                    ref={on ? activeRef : undefined}
                    onClick={() => onSelectTakeaway(tk.id)}
                    className="w-full flex items-center justify-between px-3.5 py-3 rounded-[14px] text-[16px] font-bold transition-colors cursor-pointer border-2"
                    style={on ? { background: '#DDE8FF', borderColor: '#3559D6' } : { background: '#FFFFFF', borderColor: '#EADFCF' }}
                  >
                    <span>{tk.title}</span>
                    <span className="font-mono font-medium text-[15px] text-[#6B5F56]">
                      {tk.whiteScore} / {tk.blackScore}
                    </span>
                  </button>
                );
              })}
              <div className="grid grid-cols-2 gap-2 pt-1">
                {onNextHighlight && (
                  <button type="button" onClick={onNextHighlight} className="btn-outline min-h-[46px] text-[15px]">
                    Highlights
                  </button>
                )}
                {onOpenImport && (
                  <button type="button" onClick={onOpenImport} className="btn-outline min-h-[46px] text-[15px]">
                    New game
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
