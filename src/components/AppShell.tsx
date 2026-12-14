import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { House, Play, Puzzle, GraduationCap, ChartNoAxesColumn, Menu, X } from 'lucide-react';
import { Logo, UserAvatar } from './ui';
import { useStore } from '../lib/store';
import { t } from '../content/strings';

type Section = 'home' | 'play' | 'puzzles' | 'learn' | 'progress';

const ITEMS: { id: Section; to: string; label: string; Icon: typeof House }[] = [
  { id: 'home', to: '/', label: t.nav.home, Icon: House },
  { id: 'play', to: '/play', label: t.nav.play, Icon: Play },
  { id: 'puzzles', to: '/puzzles', label: t.nav.puzzles, Icon: Puzzle },
  { id: 'learn', to: '/learn', label: t.nav.learn, Icon: GraduationCap },
  { id: 'progress', to: '/progress', label: t.nav.progress, Icon: ChartNoAxesColumn },
];

const SUB: Partial<Record<Section, { to: string; label: string; match: (p: string) => boolean }[]>> = {
  play: [
    { to: '/play', label: t.nav.playCharacter, match: (p) => p.startsWith('/play') },
    { to: '/characters', label: t.nav.characters, match: (p) => p.startsWith('/characters') },
    { to: '/review', label: t.nav.review, match: (p) => p.startsWith('/review') },
  ],
  learn: [
    { to: '/learn', label: t.nav.lessons, match: (p) => p === '/learn' || p.startsWith('/learn/course') || p.startsWith('/learn/endgames') || p.startsWith('/learn/analysis') },
    { to: '/learn/openings', label: t.nav.openings, match: (p) => p.startsWith('/learn/openings') },
    { to: '/learn/scenarios', label: t.nav.scenarios, match: (p) => p.startsWith('/learn/scenarios') },
  ],
};

export function sectionOf(path: string): Section {
  if (path.startsWith('/play') || path.startsWith('/characters') || path.startsWith('/review')) return 'play';
  if (path.startsWith('/puzzles')) return 'puzzles';
  if (path.startsWith('/learn')) return 'learn';
  if (path.startsWith('/progress')) return 'progress';
  return 'home';
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const active = sectionOf(pathname);
  return (
    <nav aria-label={t.a11y.mainNav} className="flex flex-col gap-1.5">
      {ITEMS.map(({ id, to, label, Icon }) => {
        const on = id === active;
        return (
          <div key={id}>
            <Link to={to} onClick={onNavigate} aria-current={on ? 'page' : undefined}
              className="flex items-center gap-3.5 h-[52px] px-4 rounded-[16px] text-[17px] font-extrabold no-underline transition-colors"
              style={on ? { background: 'var(--ink)', color: '#fff' } : { color: 'var(--ink)' }}
              onMouseEnter={(e) => { if (!on) e.currentTarget.style.background = 'var(--card-soft)'; }}
              onMouseLeave={(e) => { if (!on) e.currentTarget.style.background = ''; }}>
              <Icon size={22} strokeWidth={2.4} aria-hidden />
              {label}
            </Link>
            {on && SUB[id] && (
              <div className="ml-[26px] mt-1.5 mb-1 pl-3 flex flex-col gap-0.5" style={{ borderLeft: '2px solid var(--line)' }}>
                {SUB[id]!.map((s) => {
                  const subOn = s.match(pathname);
                  return (
                    <Link key={s.to} to={s.to} onClick={onNavigate} aria-current={subOn ? 'page' : undefined}
                      className="flex items-center min-h-[44px] px-3 rounded-[12px] text-[15px] no-underline transition-colors"
                      style={subOn ? { background: 'var(--card-soft)', color: 'var(--ink)', fontWeight: 800 } : { color: 'var(--muted)', fontWeight: 700 }}>
                      {s.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function Me({ onNavigate }: { onNavigate?: () => void }) {
  const name = useStore((s) => s.player.name) || t.common.you;
  return (
    <NavLink to="/progress" onClick={onNavigate} className="flex items-center gap-3 px-3 py-2.5 rounded-[16px] no-underline text-ink hover:bg-card-soft transition-colors">
      <UserAvatar initial={name[0] ?? 'Y'} size={44} />
      <span className="font-extrabold text-[17px] truncate">{name}</span>
    </NavLink>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => window.scrollTo(0, 0), [pathname]);

  return (
    <div className="min-h-screen flex flex-col min-[900px]:flex-row">
      {/* Desktop side menu */}
      <aside className="hidden min-[900px]:flex flex-col w-[264px] shrink-0 bg-card sticky top-0 h-screen px-5 py-7" style={{ borderRight: '2px solid var(--line)' }}>
        <Link to="/" className="px-2 mb-8 no-underline" aria-label={t.a11y.home}><Logo size={32} /></Link>
        <NavList />
        <div className="mt-auto pt-4" style={{ borderTop: '2px solid var(--line)' }}><Me /></div>
      </aside>

      {/* Mobile top bar */}
      <header className="min-[900px]:hidden sticky top-0 z-40 bg-card flex items-center justify-between px-4 h-[68px]" style={{ borderBottom: '2px solid var(--line)' }}>
        <Link to="/" className="no-underline" aria-label={t.a11y.home}><Logo size={26} /></Link>
        <button type="button" className="btn2 !min-h-[48px] !px-3" aria-label={t.nav.menu} aria-expanded={open} onClick={() => setOpen(true)}>
          <Menu size={24} aria-hidden />
        </button>
      </header>
      {open && (
        <div className="min-[900px]:hidden fixed inset-0 z-50" style={{ background: 'rgba(34,28,24,.4)' }} onClick={() => setOpen(false)}>
          <div className="absolute top-0 inset-x-0 bg-card rounded-b-[28px] p-5 pb-6 fade-up" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t.a11y.menu}>
            <div className="flex items-center justify-between mb-5">
              <Logo size={26} />
              <button type="button" className="btn2 !min-h-[48px] !px-3" aria-label={t.nav.close} onClick={() => setOpen(false)}><X size={24} aria-hidden /></button>
            </div>
            <NavList onNavigate={() => setOpen(false)} />
            <div className="mt-4 pt-3" style={{ borderTop: '2px solid var(--line)' }}><Me onNavigate={() => setOpen(false)} /></div>
          </div>
        </div>
      )}

      <main className="flex-1 min-w-0">
        <div className="mx-auto w-full max-w-[1176px] px-4 py-6 min-[900px]:px-14 min-[900px]:py-12">{children}</div>
      </main>
    </div>
  );
}
