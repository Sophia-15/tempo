import React from 'react';
import { Link } from 'react-router-dom';
import type { MoveRating } from '../lib/types';
import { RATING_META } from '../lib/ratingMeta';
import { OTTO } from '../content/characters';
import { t } from '../content/strings';

type Color = 'coral' | 'sun' | 'cobalt' | 'berry' | 'ink' | 'white';

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { color?: Color; small?: boolean; to?: string };

export function PrimaryButton({ color = 'coral', small, to, className = '', children, ...rest }: BtnProps) {
  const cls = `btn btn-${color} ${small ? 'sm' : ''} ${className}`;
  if (to) return <Link to={to} className={cls}>{children}</Link>;
  return <button type="button" className={cls} {...rest}>{children}</button>;
}

export function SecondaryButton({ to, className = '', children, ...rest }: Omit<BtnProps, 'color' | 'small'>) {
  if (to) return <Link to={to} className={`btn2 ${className}`}>{children}</Link>;
  return <button type="button" className={`btn2 ${className}`} {...rest}>{children}</button>;
}

export function Pill({ on, className = '', children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return <button type="button" aria-pressed={!!on} className={`pill ${className}`} {...rest}>{children}</button>;
}

export function Card({ className = '', children, style, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`card ${className}`} style={style} {...rest}>{children}</div>;
}

export function TintCard({ tint, className = '', children, style, ...rest }: React.HTMLAttributes<HTMLDivElement> & { tint: string }) {
  return <div className={`tint-card ${className}`} style={{ background: tint, ...style }} {...rest}>{children}</div>;
}

export function ProgressBar({ value, color = 'var(--cobalt)', track, className = '' }: { value: number; color?: string; track?: string; className?: string }) {
  return (
    <div className={`progress ${className}`} style={track ? { background: track } : undefined} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} />
    </div>
  );
}

export function Chip({ bg, fg = 'var(--ink)', children, className = '', style }: { bg: string; fg?: string; children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return <span className={`chip ${className}`} style={{ background: bg, color: fg, ...style }}>{children}</span>;
}

export function SideChip({ side }: { side: 'w' | 'b' }) {
  return side === 'w'
    ? <Chip bg="#FFFFFF" fg="#221C18" style={{ boxShadow: 'inset 0 0 0 2px rgba(34,28,24,.15)' }}>{t.common.white}</Chip>
    : <Chip bg="#2A2521" fg="#FFFFFF">{t.common.black}</Chip>;
}

export function CharacterAvatar({ src, alt = '', size = 52, className = '', style }: { src: string; alt?: string; size?: number; className?: string; style?: React.CSSProperties }) {
  return <img src={src} alt={alt} width={size} height={size} className={`rounded-full shrink-0 ${className}`} style={{ width: size, height: size, ...style }} />;
}

export type TicoMood = 'hi' | 'cheer' | 'think' | 'oops' | 'time';
const TICO_FILE: Record<TicoMood, string> = { hi: 'tico', cheer: 'tico-cheer', think: 'tico-think', oops: 'tico-oops', time: 'tico-time' };
const TICO_ALT: Record<TicoMood, string> = t.a11y.tico;

export function Tico({ mood = 'hi', size = 64, className = '' }: { mood?: TicoMood; size?: number; className?: string }) {
  return <img src={`/tico/${TICO_FILE[mood]}.svg`} alt={TICO_ALT[mood]} width={size} height={size} className={`shrink-0 ${className}`} style={{ width: size, height: size }} />;
}

export function Logo({ size = 32 }: { size?: number }) {
  // Tico is about 1.5x the cap height of the word.
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="tempo">
      <img src="/tico/tico.svg" alt="" style={{ width: size * 1.62, height: size * 1.62 }} />
      <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: size, letterSpacing: '-0.05em', color: 'var(--ink)', lineHeight: 1 }}>tempo</span>
    </span>
  );
}

export function RatingIcon({ rating, size = 24 }: { rating: MoveRating; size?: number }) {
  const m = RATING_META[rating];
  const len = m.icon.length;
  return (
    <span className="rate-ico" title={m.label} aria-label={m.label} role="img"
      style={{ width: size, height: size, background: m.color, color: m.fg, fontSize: size * (len > 1 ? 0.5 : m.icon === '\u2605' ? 0.72 : 0.62) }}>
      {m.icon}
    </span>
  );
}

/** Speech bubble next to an avatar. */
export function CoachBubble({
  avatar = OTTO.avatar, avatarNode, alt = t.a11y.otto, tint = 'var(--coral-tint)', size = 52, header, children, className = '',
}: {
  avatar?: string; alt?: string; tint?: string; size?: number; className?: string;
  /** Drawn in place of the avatar image (the animated Otto on puzzles). */
  avatarNode?: React.ReactNode;
  header?: { rating?: MoveRating; title: React.ReactNode; chip?: React.ReactNode };
  children?: React.ReactNode;
}) {
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      {avatarNode ?? <CharacterAvatar src={avatar} alt={alt} size={size} />}
      <div className="bubble flex-1 min-w-0" style={{ background: tint }}>
        {header && (
          <div className="flex items-center gap-2.5 mb-1.5 flex-wrap">
            {header.rating && <RatingIcon rating={header.rating} size={28} />}
            <span className="font-display text-[20px] font-extrabold leading-tight" style={{ fontFamily: 'var(--font-display)' }}>{header.title}</span>
            {header.chip && <span className="ml-auto">{header.chip}</span>}
          </div>
        )}
        {children && <div aria-live="polite">{children}</div>}
      </div>
    </div>
  );
}

export function EvalChip({ cp, mate }: { cp?: number; mate?: number | null }) {
  const text = mate ? `${mate > 0 ? '' : '-'}M${Math.abs(mate)}` : `${(cp ?? 0) >= 0 ? '+' : ''}${((cp ?? 0) / 100).toFixed(1)}`;
  const white = mate ? mate > 0 : (cp ?? 0) >= 0;
  return (
    <span className="mono text-[15px] px-2.5 py-1 rounded-[6px]"
      style={{ background: white ? '#FFFFFF' : '#2A2521', color: white ? '#221C18' : '#FFFFFF', boxShadow: white ? 'inset 0 0 0 2px rgba(34,28,24,.12)' : undefined }}>
      {text}
    </span>
  );
}

export function PlayerBar({
  avatar, initial, name, rating, sub, clock, mine, active, right,
}: {
  avatar?: string; initial?: string; name: string; rating?: number | string; sub?: string;
  clock?: string | null; mine?: boolean; active?: boolean; right?: React.ReactNode;
}) {
  return (
    <div className="player-bar flex items-center gap-3 min-h-[60px]">
      <span className="pb-av shrink-0 flex">{avatar ? <CharacterAvatar src={avatar} alt="" size={52} /> : <UserAvatar initial={initial ?? 'Y'} size={52} />}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="font-extrabold text-[18px] truncate">{name}</span>
          {rating !== undefined && <span className="num text-[16px] text-muted">{rating}</span>}
        </div>
        {sub && <div className="text-[14px] font-semibold text-muted truncate">{sub}</div>}
      </div>
      {right}
      {clock != null && (
        <div className="pb-clock mono text-[22px] px-4 py-2 rounded-[8px] min-w-[96px] text-center transition-colors"
          style={mine
            ? { background: 'var(--ink)', color: 'var(--on-ink)', opacity: active ? 1 : 0.75 }
            : { background: 'var(--card)', color: 'var(--ink)', border: '2px solid var(--line)', opacity: active ? 1 : 0.75 }}
          aria-label={`${name} clock ${clock}`}>
          {clock}
        </div>
      )}
    </div>
  );
}

export function UserAvatar({ initial, size = 44 }: { initial: string; size?: number }) {
  return (
    <span className="rounded-full flex items-center justify-center text-white font-extrabold shrink-0"
      style={{ width: size, height: size, background: 'var(--cobalt)', fontSize: size * 0.42, fontFamily: 'var(--font-display)' }} aria-hidden>
      {initial.toUpperCase()}
    </span>
  );
}

export function Modal({ children, onClose, label }: { children: React.ReactNode; onClose?: () => void; label: string }) {
  React.useEffect(() => {
    if (!onClose) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'var(--scrim)' }} role="dialog" aria-modal="true" aria-label={label}
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="card fade-up w-full max-w-[440px]" style={{ padding: 32 }}>{children}</div>
    </div>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 flex-wrap mb-4">
      <h2 className="h2">{children}</h2>
      {right}
    </div>
  );
}
