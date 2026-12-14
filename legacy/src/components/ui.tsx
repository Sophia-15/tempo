import React, { useEffect, useState } from 'react';
import type { MoveClassification } from '../types/chess';
import { ClassificationBadge } from './ClassificationBadge';
import { COACH } from '../data/characters';

/** Round character portrait. */
export const Avatar: React.FC<{ src: string; alt?: string; size?: number; ring?: boolean; className?: string }> = ({
  src,
  alt = '',
  size = 52,
  ring,
  className = '',
}) => (
  <img
    src={src}
    alt={alt}
    width={size}
    height={size}
    className={`rounded-full shrink-0 ${className}`}
    style={{ width: size, height: size, border: ring ? '4px solid #FFFFFF' : undefined }}
  />
);

export const OttoAvatar: React.FC<{ size?: number }> = ({ size = 52 }) => (
  <Avatar src={COACH.img} alt="Otto the owl, your coach" size={size} />
);

/** Reveals text a couple of characters at a time, keeping the final height reserved. */
export const TypedText: React.FC<{ text: string; animate?: boolean }> = ({ text, animate = true }) => {
  const [shown, setShown] = useState(animate ? 0 : text.length);
  useEffect(() => {
    if (!animate) {
      setShown(text.length);
      return;
    }
    setShown(0);
    const id = window.setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          window.clearInterval(id);
          return n;
        }
        return n + 2;
      });
    }, 22);
    return () => window.clearInterval(id);
  }, [text, animate]);
  return (
    <>
      {text.slice(0, shown)}
      <span className="invisible">{text.slice(shown)}</span>
    </>
  );
};

/** Speech bubble. `first` gives it the tail corner (top-left). */
export const Bubble: React.FC<{ bg: string; first?: boolean; children: React.ReactNode; className?: string }> = ({
  bg,
  first = true,
  children,
  className = '',
}) => (
  <p
    className={`t-bubble transition-colors duration-300 ${className}`}
    style={{ background: bg, borderRadius: first ? '4px 20px 20px 20px' : '20px' }}
  >
    {children}
  </p>
);

/** Small rounded label. */
export const Chip: React.FC<{ bg: string; fg?: string; border?: string; children: React.ReactNode; className?: string }> = ({
  bg,
  fg = '#221C18',
  border,
  children,
  className = '',
}) => (
  <span
    className={`inline-flex items-center self-start px-2.5 py-1.5 rounded-[10px] text-[14px] font-bold leading-none whitespace-nowrap ${className}`}
    style={{ background: bg, color: fg, border: border ? `2px solid ${border}` : undefined }}
  >
    {children}
  </span>
);

export const SideChip: React.FC<{ side: 'w' | 'b'; prefix?: string }> = ({ side, prefix = '' }) =>
  side === 'w' ? (
    <Chip bg="#FFFFFF" border="rgba(34,28,24,.15)">
      {prefix}White
    </Chip>
  ) : (
    <Chip bg="#221C18" fg="#FFFFFF" border="#221C18">
      {prefix}Black
    </Chip>
  );

/** Pill choices: ink fill when selected, white with beige border otherwise. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  cols,
  height = 50,
}: {
  options: { id: T; label: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  cols?: number;
  height?: number;
}) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols ?? options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            className="rounded-[14px] px-2 text-[16px] font-bold leading-tight transition-colors cursor-pointer border-2"
            style={{
              minHeight: height,
              background: on ? '#221C18' : '#FFFFFF',
              color: on ? '#FFFFFF' : '#221C18',
              borderColor: on ? '#221C18' : '#EADFCF',
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Segmented filter inside a white rail (Repertoire's All / White / Black). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1 p-1 rounded-[16px] bg-white border-2 border-[#EADFCF]">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className="min-h-[44px] px-[18px] rounded-[12px] text-[16px] font-bold leading-none transition-colors cursor-pointer"
          style={o.id === value ? { background: '#221C18', color: '#FFFFFF' } : { color: '#221C18' }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const FieldLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="block text-[15px] font-extrabold leading-none text-[#6B5F56] mb-2.5">{children}</span>
);

export const inputClass =
  'w-full min-h-[48px] px-4 rounded-[14px] bg-white border-2 border-[#EADFCF] text-[16px] font-semibold text-[#221C18] placeholder:text-[#9A8E84] focus:outline-none focus:border-[#221C18] transition-colors';

export interface MoveCell {
  san: string;
  classification?: MoveClassification;
  active?: boolean;
  muted?: boolean;
  onClick?: () => void;
}

/** Two-column move list in DM Mono inside a soft inset box. */
export const MoveRows: React.FC<{
  rows: { n: number; w?: MoveCell; b?: MoveCell }[];
  activeBg?: string;
  activeFg?: string;
  className?: string;
  footer?: React.ReactNode;
  scrollRef?: React.Ref<HTMLDivElement>;
}> = ({ rows, activeBg = '#FFE4DC', activeFg = '#A93119', className = '', footer, scrollRef }) => {
  const cell = (c?: MoveCell) =>
    c ? (
      <button
        type="button"
        onClick={c.onClick}
        disabled={!c.onClick}
        className="justify-self-start flex items-center gap-2 px-2 py-[5px] rounded-[10px] font-mono text-[17px] leading-none transition-colors enabled:cursor-pointer enabled:hover:bg-[#221C18]/[0.05] min-w-0"
        style={c.active ? { background: activeBg, color: activeFg } : { color: c.muted ? '#6B5F56' : '#221C18' }}
      >
        {c.classification && <ClassificationBadge classification={c.classification} size="sm" />}
        <span className="truncate">{c.san}</span>
      </button>
    ) : (
      <span />
    );
  return (
    <div
      ref={scrollRef}
      className={`rounded-[20px] bg-[#FBF7F1] border-2 border-[#EADFCF] p-2 overflow-y-auto ${className}`}
    >
      {rows.length === 0 ? (
        <div className="px-2 py-2.5 text-[15px] font-semibold text-[#9A8E84]">No moves yet.</div>
      ) : (
        rows.map((r) => (
          <div key={r.n} className="grid grid-cols-[40px_1fr_1fr] items-center min-h-[40px] px-2">
            <span className="font-mono text-[16px] text-[#9A8E84]">{r.n}.</span>
            {cell(r.w)}
            {cell(r.b)}
          </div>
        ))
      )}
      {footer}
    </div>
  );
};

/** Pairs a flat ply list into numbered rows. */
export function pairRows<T>(items: T[], startWithBlack = false): { n: number; w?: T; b?: T }[] {
  const out: { n: number; w?: T; b?: T }[] = [];
  let i = 0;
  let n = 1;
  if (startWithBlack && items.length) {
    out.push({ n, b: items[0] });
    i = 1;
    n++;
  }
  for (; i < items.length; i += 2, n++) out.push({ n, w: items[i], b: items[i + 1] });
  return out;
}

export const IconBtn: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; children: React.ReactNode }
> = ({ label, children, className = '', ...rest }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    {...rest}
    className={`btn-outline min-h-[50px] flex items-center justify-center gap-2 text-[16px] ${className}`}
  >
    {children}
  </button>
);

/** Bubble tint per move rating, matching the review screen. */
export const KIND_TINT: Partial<Record<MoveClassification, string>> = {
  brilliant: '#D4F2EE',
  great: '#DDE8FF',
  best: '#E3F3DC',
  excellent: '#E3F3DC',
  good: '#EEF5E0',
  book: '#F3E8DA',
  inaccuracy: '#FFF0C2',
  mistake: '#FFE6CC',
  miss: '#FDDCDC',
  blunder: '#FDDCDC',
};
