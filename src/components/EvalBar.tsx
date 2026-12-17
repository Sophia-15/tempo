import { winChance } from '../lib/engine';
import { t } from '../content/strings';

/** Vertical eval bar: the white share is White's winning chance, with the numeric score on the leading side. */
export default function EvalBar({ cp, mate, orientation = 'white', className = '' }: { cp: number; mate?: number | null; orientation?: 'white' | 'black'; className?: string }) {
  const w = mate ? (mate > 0 ? 100 : 0) : winChance(cp);
  const absCp = Math.abs(cp);
  const label = mate ? `M${Math.abs(mate)}` : absCp >= 1000 ? String(Math.round(absCp / 100)) : (absCp / 100).toFixed(1);
  const whiteBottom = orientation === 'white';
  const whiteAhead = mate ? mate > 0 : cp >= 0;
  const labelAtBottom = whiteAhead === whiteBottom;
  return (
    <div className={`relative w-[28px] shrink-0 rounded-[6px] overflow-hidden self-stretch select-none ${className}`} style={{ background: '#2A2521', boxShadow: 'inset 0 0 0 1px var(--line)' }}
      role="meter" aria-label={t.a11y.evaluation} aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={t.a11y.evalText(Math.round(w), `${whiteAhead ? '+' : '-'}${label}`)}>
      {/* Scaled, not resized: a height change would make the browser lay out the page every frame. */}
      <div className="absolute inset-0" style={{
        background: '#fff', transform: `scaleY(${w / 100})`, transformOrigin: whiteBottom ? 'bottom' : 'top',
        transition: 'transform 600ms cubic-bezier(.2,.8,.2,1)',
      }} />
      <div className="absolute inset-x-0 top-1/2 h-px pointer-events-none" style={{ background: 'rgba(128, 128, 128, .35)' }} aria-hidden />
      <span
        className={`eval-num num absolute inset-x-0 text-center text-[10px] leading-none tracking-tighter pointer-events-none ${labelAtBottom ? 'bottom-1.5' : 'top-1.5'}`}
        style={{ color: whiteAhead ? '#221C18' : '#FFFFFF' }}
        aria-hidden
      >
        {label}
      </span>
    </div>
  );
}
