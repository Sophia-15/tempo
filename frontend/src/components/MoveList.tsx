import { useEffect, useRef } from 'react';
import { Puzzle } from 'lucide-react';
import type { MoveRating } from '../lib/types';
import RatingBadge from './RatingBadge';
import { t } from '../content/strings';

export interface MoveItem { san: string; rating?: MoveRating }

/** Rows of move number + white + black. `active` is the ply index (0-based) to highlight. */
export default function MoveList({ moves, active, onPick, startsBlack = false, startNumber = 1, className = '', empty = t.a11y.noMoves, marked }: {
  moves: MoveItem[]; active?: number; onPick?: (i: number) => void; startsBlack?: boolean; startNumber?: number; className?: string; empty?: string;
  /** Plies that are one of the player's puzzles. */
  marked?: Set<number>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector('[data-active="true"]') as HTMLElement | null;
    if (el && ref.current) {
      const box = ref.current;
      const top = el.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTop = top - box.clientHeight / 2;
    } else if (ref.current && active === -1) ref.current.scrollTop = 0;
    else if (ref.current && active === moves.length - 1) ref.current.scrollTop = ref.current.scrollHeight;
  }, [active, moves.length]);

  const rows: { n: number; w?: number; b?: number }[] = [];
  let i = 0, n = startNumber;
  if (startsBlack && moves.length) { rows.push({ n, b: 0 }); i = 1; n++; }
  for (; i < moves.length; i += 2, n++) rows.push({ n, w: i, b: i + 1 < moves.length ? i + 1 : undefined });

  const cell = (idx?: number) => {
    if (idx === undefined) return <span />;
    const m = moves[idx];
    const on = idx === active;
    return (
      <button type="button" data-active={on} disabled={!onPick} onClick={() => onPick?.(idx)}
        className="justify-self-start inline-flex items-center gap-2 px-2.5 py-1 rounded-[6px] mono text-[17px] leading-tight transition-colors enabled:cursor-pointer enabled:hover:bg-[var(--hover)] min-w-0"
        style={on ? { background: 'var(--coral-tint)', color: 'var(--coral-text)' } : undefined}>
        {m.rating && <RatingBadge rating={m.rating} size={22} />}
        <span className="truncate">{m.san}</span>
        {marked?.has(idx) && <Puzzle size={17} className="shrink-0 text-[var(--sun-text)]" aria-label={t.ownPuzzles.isPuzzle} />}
      </button>
    );
  };

  return (
    <div ref={ref} className={`rounded-[12px] bg-card-soft p-2 overflow-y-auto ${className}`} style={{ border: '2px solid var(--line)' }}>
      {rows.length === 0 ? <p className="px-3 py-2 text-[16px] text-muted">{empty}</p> : rows.map((r) => (
        <div key={r.n} className="grid grid-cols-[44px_1fr_1fr] items-center min-h-[40px] px-1.5">
          <span className="mono text-[16px] text-muted">{r.n}.</span>
          {cell(r.w)}
          {cell(r.b)}
        </div>
      ))}
    </div>
  );
}
