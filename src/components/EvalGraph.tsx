import { winChance } from '../lib/engine';
import { t } from '../content/strings';

/** 76px area chart: white area (White's chances) over a dark background, coral marker at the current move. */
export default function EvalGraph({ values, current, onPick }: { values: number[]; current?: number; onPick?: (i: number) => void }) {
  const n = values.length;
  if (n < 2) return <div className="h-[76px] rounded-[10px]" style={{ background: 'var(--ink)' }} />;
  const W = 600, H = 76;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (cp: number) => H - (winChance(cp) / 100) * H;
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' L');
  const area = `M0,${H} L${pts} L${W},${H} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-[76px] rounded-[10px] block cursor-pointer" style={{ background: 'var(--ink)' }}
      role="img" aria-label={t.a11y.evalGraph}
      onClick={(e) => {
        if (!onPick) return;
        const r = (e.currentTarget as SVGElement).getBoundingClientRect();
        onPick(Math.round(((e.clientX - r.left) / r.width) * (n - 1)));
      }}>
      <path d={area} fill="#fff" />
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="rgba(154,142,132,.5)" strokeWidth={1} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      {current !== undefined && current >= 0 && (
        <line x1={x(current)} x2={x(current)} y1={0} y2={H} stroke="var(--coral)" strokeWidth={3} vectorEffect="non-scaling-stroke" />
      )}
    </svg>
  );
}
