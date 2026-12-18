import type { CSSProperties, ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Board from './Board';
import { SideChip } from './ui';

type StudyProps = {
  title: string;
  fen: string;
  side?: 'w' | 'b';
  /** Optional opening moves (e.g. "1.e4 c5 2.c3") or short tag shown above the title. */
  notation?: string;
  /** Soft tint CSS value (e.g. "var(--sun-tint)") lightly mixed into the board mat. */
  tint?: string;
  /** Quiet accent CSS value (e.g. "var(--sun)") for the thin edge stripe. */
  accent?: string;
  children: ReactNode;
} & ({ to: string; onOpen?: never } | { onOpen: () => void; to?: never });

export function StudyGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 min-[820px]:grid-cols-2 gap-4">{children}</div>;
}

export default function StudyCard({ title, fen, side, notation, tint, accent, children, to, onOpen }: StudyProps) {
  const style = {
    ...(tint ? { '--study-tint': tint } : {}),
    ...(accent ? { '--study-accent': accent } : {}),
  } as CSSProperties;

  const body = <>
    <div className="study-preview grid place-items-center shrink-0">
      <div className="w-full">
        <Board fen={fen} orientation={side === 'b' ? 'black' : 'white'} label={title} still />
      </div>
    </div>
    <div className="study-body flex flex-1 min-w-0 flex-col gap-2.5 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          {side && <SideChip side={side} />}
          {notation && <span className="mono text-[13px] text-muted truncate">{notation}</span>}
        </div>
        <ArrowUpRight className="shrink-0 text-muted transition-transform duration-150 group-hover:text-ink group-hover:translate-x-0.5 group-hover:-translate-y-0.5" size={19} aria-hidden />
      </div>
      <span className="h2 !text-[20px] sm:!text-[21px] leading-snug">{title}</span>
      {children}
    </div>
  </>;

  const cls = 'study-card group card !p-0 flex flex-row overflow-hidden text-left text-ink no-underline cursor-pointer transition-[transform,border-color,box-shadow] duration-150 hover:-translate-y-0.5';
  return to
    ? <Link className={cls} style={style} to={to}>{body}</Link>
    : <button type="button" className={cls} style={style} onClick={onOpen}>{body}</button>;
}
