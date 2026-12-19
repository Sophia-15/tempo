import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Cpu } from 'lucide-react';
import PieceArt from './PieceArt';
import { Tico } from './ui';
import { t } from '../content/strings';
import type { EngineStatus } from '../lib/engine';

export type LoadingAccent = 'coral' | 'sun' | 'cobalt' | 'teal' | 'berry';

const ACCENT_VARS: Record<LoadingAccent, { fill: string; tint: string; text: string }> = {
  coral: { fill: 'var(--coral)', tint: 'var(--coral-tint)', text: 'var(--coral-text)' },
  sun: { fill: 'var(--sun)', tint: 'var(--sun-tint)', text: 'var(--sun-text)' },
  cobalt: { fill: 'var(--cobalt)', tint: 'var(--cobalt-tint)', text: 'var(--cobalt-text)' },
  teal: { fill: 'var(--teal)', tint: 'var(--teal-tint)', text: 'var(--teal-text)' },
  berry: { fill: 'var(--berry)', tint: 'var(--berry-tint)', text: 'var(--berry-text)' },
};

interface EngineSubscribable {
  getStatus: () => EngineStatus;
  subscribe: (fn: () => void) => () => void;
}

/** Reactively tracks whether a Stockfish worker is idle, loading, ready, or errored. */
export function useEngineStatus(eng: EngineSubscribable): EngineStatus {
  return useSyncExternalStore(eng.subscribe, eng.getStatus, eng.getStatus);
}

/** Shows a rotating chess tip only if a load lingers long enough to need reassurance. */
function useSlowTip(enabled: boolean) {
  const tips = t.loading.tips;
  const [idx, setIdx] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled || !tips.length) return;
    let intervalId = 0;
    const startId = window.setTimeout(() => {
      setIdx(Math.floor(Math.random() * tips.length));
      intervalId = window.setInterval(() => {
        setIdx((i) => ((i ?? 0) + 1) % tips.length);
      }, 4500);
    }, 1200);
    return () => {
      window.clearTimeout(startId);
      if (intervalId) window.clearInterval(intervalId);
    };
  }, [enabled, tips.length]);
  return idx !== null ? tips[idx] : null;
}

export function IndeterminateBar({ color = 'var(--sun)', className = '' }: { color?: string; className?: string }) {
  return (
    <div className={`progress progress-indeterminate ${className}`} role="progressbar" aria-busy="true">
      <span style={{ background: color }} />
    </div>
  );
}

export function LoadingScreen({
  title = t.loading.pageTitle,
  sub = t.loading.pageSub,
  accent = 'sun',
  fullPage = false,
  delay = false,
  showTip = true,
  back,
}: {
  title?: string;
  sub?: string;
  accent?: LoadingAccent;
  fullPage?: boolean;
  delay?: boolean;
  showTip?: boolean;
  back?: ReactNode;
}) {
  const colors = ACCENT_VARS[accent];
  const tip = useSlowTip(showTip);

  const card = (
    <section
      role="status"
      aria-live="polite"
      className={`w-full max-w-[440px] mx-auto overflow-hidden rounded-[20px] border-2 border-line bg-card text-center shadow-[0_6px_0_var(--line)] ${delay ? 'loading-delay' : 'fade-up'}`}
    >
      <div
        aria-hidden
        className="flex justify-center items-end gap-2 pt-5 pb-4 px-6"
        style={{
          backgroundColor: colors.tint,
          backgroundImage: `conic-gradient(from 90deg, ${colors.fill} 25%, transparent 0 50%, ${colors.fill} 0 75%, transparent 0)`,
          backgroundSize: '72px 72px',
          backgroundBlendMode: 'soft-light',
        }}
      >
        <div className="piece-float w-14 h-14 shrink-0 -rotate-12 opacity-90">
          <PieceArt code="wN" animate={false} className="w-full h-full" />
        </div>
        <div className="tico-tick">
          <Tico mood="time" size={112} />
        </div>
        <div className="piece-float-alt w-14 h-14 shrink-0 rotate-12 opacity-90">
          <PieceArt code="bP" animate={false} className="w-full h-full" />
        </div>
      </div>

      <div className="flex flex-col items-center gap-3.5 px-6 py-6 sm:px-8 sm:py-7">
        <div className="flex flex-col gap-1">
          <h2 className="h2 !text-[24px] leading-tight">{title}</h2>
          <p className="text-[16px] text-ink-2 text-balance">{sub}</p>
        </div>
        <IndeterminateBar color={colors.fill} className="w-full max-w-[260px] mt-1" />
        {tip && (
          <p className="fade-up mt-1 rounded-[12px] bg-card-soft border border-line px-3.5 py-2.5 text-[14px] font-semibold text-ink-2 text-balance">
            {tip}
          </p>
        )}
      </div>
    </section>
  );

  if (fullPage) {
    return (
      <main className="min-h-dvh flex items-center justify-center p-4">
        {card}
      </main>
    );
  }

  return (
    <div className="flex flex-col gap-4 py-6 sm:py-12">
      {back && <div className="self-start">{back}</div>}
      {card}
    </div>
  );
}

/** Route-aware Suspense fallback so each screen gets its own themed loading card. */
export function RouteLoading() {
  const { pathname } = useLocation();
  const p = t.loading.pages;

  let cfg: { title: string; sub: string; accent: LoadingAccent } = {
    title: t.loading.pageTitle,
    sub: t.loading.pageSub,
    accent: 'sun',
  };

  if (pathname.startsWith('/play')) cfg = { ...p.play, accent: 'coral' };
  else if (pathname.startsWith('/puzzles/daily')) cfg = { ...p.daily, accent: 'sun' };
  else if (pathname.startsWith('/puzzles/rush')) cfg = { ...p.rush, accent: 'berry' };
  else if (pathname.startsWith('/puzzles')) cfg = { ...p.puzzles, accent: 'sun' };
  else if (pathname.startsWith('/learn/openings')) cfg = { ...p.openings, accent: 'cobalt' };
  else if (pathname.startsWith('/learn/analysis')) cfg = { ...p.analysis, accent: 'cobalt' };
  else if (pathname.startsWith('/learn/endgames')) cfg = { ...p.endgames, accent: 'teal' };
  else if (pathname.startsWith('/review')) cfg = { ...p.review, accent: 'cobalt' };
  else if (pathname.startsWith('/characters')) cfg = { ...p.characters, accent: 'coral' };
  else if (pathname.startsWith('/progress')) cfg = { ...p.progress, accent: 'teal' };
  else if (pathname.startsWith('/settings')) cfg = { ...p.settings, accent: 'cobalt' };

  return <LoadingScreen title={cfg.title} sub={cfg.sub} accent={cfg.accent} delay />;
}

/** Reassuring inline banner while Stockfish WebAssembly downloads & initializes. */
export function EngineLoader({
  title = t.loading.engineTitle,
  sub = t.loading.engineSub,
  accent = 'cobalt',
  compact = false,
  className = '',
}: {
  title?: string;
  sub?: string;
  accent?: LoadingAccent;
  compact?: boolean;
  className?: string;
}) {
  const colors = ACCENT_VARS[accent];
  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-[14px] border-2 border-line flex flex-col gap-2.5 fade-up ${compact ? 'p-3' : 'p-4'} ${className}`}
      style={{ background: colors.tint }}
    >
      <div className="flex items-center gap-3">
        {compact ? (
          <span
            className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-white skeleton-pulse"
            style={{ background: colors.fill }}
            aria-hidden
          >
            <Cpu size={18} />
          </span>
        ) : (
          <div className="tico-tick shrink-0">
            <Tico mood="time" size={52} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="font-extrabold text-[15px] leading-snug" style={{ color: colors.text }}>
            {title}
          </div>
          {sub && <p className="text-[13px] font-semibold text-ink-2 leading-snug mt-0.5">{sub}</p>}
        </div>
      </div>
      <IndeterminateBar color={colors.fill} />
    </div>
  );
}
