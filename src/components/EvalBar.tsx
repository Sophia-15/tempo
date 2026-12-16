import { winChance } from '../lib/engine';
import { t } from '../content/strings';

/** 14px vertical bar: the white share is White's winning chance. */
export default function EvalBar({ cp, mate, orientation = 'white', className = '' }: { cp: number; mate?: number | null; orientation?: 'white' | 'black'; className?: string }) {
  const w = mate ? (mate > 0 ? 100 : 0) : winChance(cp);
  const label = mate ? `M${Math.abs(mate)}` : (Math.abs(cp) / 100).toFixed(1);
  const whiteBottom = orientation === 'white';
  return (
    <div className={`relative w-[14px] shrink-0 rounded-full overflow-hidden self-stretch ${className}`} style={{ background: '#2A2521', boxShadow: 'inset 0 0 0 1px var(--line)' }}
      role="meter" aria-label={t.a11y.evaluation} aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={t.a11y.evalText(Math.round(w), `${cp >= 0 ? '+' : '-'}${label}`)}>
      {/* Scaled, not resized: a height change would make the browser lay out the page every frame. */}
      <div className="absolute inset-0" style={{
        background: '#fff', transform: `scaleY(${w / 100})`, transformOrigin: whiteBottom ? 'bottom' : 'top',
        transition: 'transform 600ms cubic-bezier(.2,.8,.2,1)',
      }} />
    </div>
  );
}
