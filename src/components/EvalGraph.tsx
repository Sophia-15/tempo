import { winChance } from '../lib/engine';
import { t } from '../content/strings';

/** The center is equal. Only shade the advantage, keeping White above and Black below. */
export default function EvalGraph({ values, current, onPick }: {
  values: number[]; current: number; onPick: (i: number) => void;
}) {
  const last = values.length - 1;
  if (last < 1) return null;
  const x = (i: number) => 100 * i / last;
  const y = (cp: number) => 100 - winChance(cp);
  const points = values.map((cp, i) => `${x(i)},${y(cp)}`).join(' ');
  const marker = x(current);
  return (
    <div className="review-timeline flex gap-3 items-stretch rounded-xl border border-line bg-card-soft p-3">
      <div className="flex flex-col justify-between text-[13px] font-bold text-muted leading-none">
        <span>{t.common.white}</span>
        <span>{t.review.equal}</span>
        <span>{t.common.black}</span>
      </div>
      <div className="relative flex-1 my-1.5 h-16 mr-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cobalt has-[:focus-visible]:outline-offset-4">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 w-full h-full overflow-visible">
          <polygon points={`0,50 ${points} 100,50`} fill="var(--cobalt-text)" opacity=".14" />
          <path d="M0 50H100" stroke="var(--muted)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          <polyline points={points} fill="none" stroke="var(--cobalt-text)" strokeWidth="2.5"
            strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div aria-hidden className="absolute inset-y-0 w-0.5 bg-ink -translate-x-1/2" style={{ left: marker + '%' }} />
        <div aria-hidden className="absolute size-3 rounded-full bg-ink border-2 border-card -translate-x-1/2 -translate-y-1/2"
          style={{ left: marker + '%', top: y(values[current]) + '%' }} />
        <input type="range" min={0} max={last} value={current} aria-label={t.a11y.evalGraph}
          aria-valuetext={t.review.moveOf(current, last)}
          onChange={e => onPick(Math.max(1, e.target.valueAsNumber))}
          className="eval-scrubber absolute inset-0 w-full h-full cursor-crosshair opacity-0" />
      </div>
    </div>
  );
}
