import Collapse from './Collapse';
import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { House, Play, Puzzle, GraduationCap, ChartNoAxesColumn, ChevronDown, Menu, Settings, Users, X } from 'lucide-react';
import { Logo, PlayerAvatar } from './ui';
import GoogleSignIn from './GoogleSignIn';
import ErrorBoundary from './ErrorBoundary';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { t } from '../content/strings';

type Section = 'home' | 'play' | 'puzzles' | 'learn' | 'progress' | 'players' | 'settings';

const ITEMS: { id: Section; to: string; label: string; Icon: typeof House }[] = [
  { id: 'home', to: '/', label: t.nav.home, Icon: House },
  { id: 'play', to: '/play', label: t.nav.play, Icon: Play },
  { id: 'puzzles', to: '/puzzles', label: t.nav.puzzles, Icon: Puzzle },
  { id: 'learn', to: '/learn/openings', label: t.nav.learn, Icon: GraduationCap },
  { id: 'progress', to: '/progress', label: t.nav.progress, Icon: ChartNoAxesColumn },
  { id: 'players', to: '/players', label: t.nav.players, Icon: Users },
];

const SUB: Partial<Record<Section, { to: string; label: string; match: (p: string) => boolean }[]>> = {
  learn: [
    { to: '/learn/openings', label: t.nav.openings, match: (p) => p.startsWith('/learn/openings') },
    { to: '/learn/tactics', label: t.nav.tactics, match: (p) => p.startsWith('/learn/tactics') },
    { to: '/review', label: t.nav.review, match: (p) => p.startsWith('/review') },
    { to: '/learn/endgames', label: t.nav.endgames, match: (p) => p.startsWith('/learn/endgames') },
    { to: '/learn/analysis', label: t.nav.analysis, match: (p) => p.startsWith('/learn/analysis') },
  ],
};

export function sectionOf(path: string): Section {
  if (path.startsWith('/play')) return 'play';
  if (path.startsWith('/characters')) return 'settings';
  if (path.startsWith('/puzzles')) return 'puzzles';
  if (path.startsWith('/learn') || path.startsWith('/review')) return 'learn';
  if (path.startsWith('/progress')) return 'progress';
  if (path.startsWith('/players') || path.startsWith('/u/')) return 'players';
  // Settings has its own button (the gear next to your name), not a place in the main list.
  if (path.startsWith('/settings')) return 'settings';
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
            <Link to={to} onClick={onNavigate} aria-expanded={SUB[id] ? on : undefined} aria-current={on ? 'page' : undefined}
              className="flex items-center gap-3.5 h-[52px] px-4 rounded-[10px] text-[17px] font-extrabold no-underline transition-colors"
              style={on ? { background: 'var(--ink)', color: 'var(--on-ink)' } : { color: 'var(--ink)' }}
              onMouseEnter={(e) => { if (!on) e.currentTarget.style.background = 'var(--card-soft)'; }}
              onMouseLeave={(e) => { if (!on) e.currentTarget.style.background = ''; }}>
              <Icon size={22} strokeWidth={2.4} aria-hidden />
              {label}
              {SUB[id] && <ChevronDown size={18} strokeWidth={2.4} aria-hidden
                className={`ml-auto shrink-0 transition-transform duration-250 ease-out motion-reduce:transition-none ${on ? 'rotate-180' : ''}`} />}
            </Link>
            {SUB[id] && (
              <Collapse open={on}>
                <div className="ml-[26px] mt-1.5 mb-1 pl-3 flex flex-col gap-0.5" style={{ borderLeft: '2px solid var(--line)' }}>
                  {SUB[id]!.map((s) => {
                    const subOn = s.match(pathname);
                    return (
                      <Link key={s.to} to={s.to} onClick={onNavigate} aria-current={subOn ? 'page' : undefined}
                        className="flex items-center min-h-[44px] px-3 rounded-[8px] text-[15px] no-underline transition-colors"
                        style={subOn ? { background: 'var(--card-soft)', color: 'var(--ink)', fontWeight: 800 } : { color: 'var(--muted)', fontWeight: 700 }}>
                        {s.label}
                      </Link>
                    );
                  })}
                </div>
              </Collapse>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function Me({ onNavigate }: { onNavigate?: () => void }) {
  const localName = useStore((s) => s.player.name);
  const authStatus = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const googleEnabled = useAuth((s) => s.googleEnabled);
  const name = (authStatus === 'authenticated' ? user?.displayName : '') || localName || t.common.you;

  return (
    <div className="flex flex-col gap-2">
      <NavLink to="/settings" onClick={onNavigate} title={t.nav.settings}
        className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-[10px] no-underline text-ink hover:bg-card-soft transition-colors ${isActive ? 'bg-card-soft' : ''}`}>
        {authStatus === 'authenticated' && user?.avatarUrl ? (
          <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className="w-11 h-11 rounded-full border-2 border-line object-cover shrink-0" />
        ) : (
          <PlayerAvatar name={name} size={44} />
        )}
        <span className="font-extrabold text-[17px] truncate">{name}</span>
        <span className="sr-only">{t.nav.settings}</span>
        <Settings size={22} strokeWidth={2.4} className="ml-auto shrink-0 text-muted" aria-hidden />
      </NavLink>
      {authStatus === 'guest' && googleEnabled && <GoogleSignIn compact />}
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  // Braces so neither effect returns a value: newer browsers return a Promise from scrollTo,
  // and React would try to call it as the cleanup on the next route change.
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="min-h-screen flex flex-col min-[900px]:flex-row">
      {/* Desktop side menu */}
      <aside className="hidden min-[900px]:flex flex-col w-[240px] shrink-0 bg-card sticky top-0 h-screen px-4 py-7" style={{ borderRight: '2px solid var(--line)' }}>
        <Link to="/" className="px-2 mb-8 no-underline" aria-label={t.a11y.home}><Logo size={32} /></Link>
        <div className="overflow-y-auto"><NavList /></div>
        <div className="mt-auto pt-4" style={{ borderTop: '2px solid var(--line)' }}><Me /></div>
      </aside>

      {/* Mobile top bar */}
      <header className="min-[900px]:hidden sticky top-0 z-40 bg-card flex items-center justify-between px-4 h-[52px]" style={{ borderBottom: '2px solid var(--line)' }}>
        <Link to="/" className="no-underline" aria-label={t.a11y.home}><Logo size={22} /></Link>
        <button type="button" className="btn2 !min-h-[40px] !px-2.5" aria-label={t.nav.menu} aria-expanded={open} onClick={() => setOpen(true)}>
          <Menu size={24} aria-hidden />
        </button>
      </header>
      {open && (
        <div className="min-[900px]:hidden fixed inset-0 z-50" style={{ background: 'var(--scrim)' }} onClick={() => setOpen(false)}>
          <div className="absolute top-0 inset-x-0 max-h-dvh overflow-y-auto bg-card rounded-b-[12px] p-5 pb-6 fade-up" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t.a11y.menu}>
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
        <div className="page"><ErrorBoundary key={pathname}>{children}</ErrorBoundary></div>
      </main>
    </div>
  );
}
