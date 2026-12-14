import React from 'react';
import type { AppMode } from '../types/chess';

export type NavMode = AppMode | 'characters' | 'explore';

export const TempoMark: React.FC<{ size?: number }> = ({ size = 40 }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
    <rect width="40" height="40" rx="11" fill="#E5553B" />
    <path d="M20 0h9a11 11 0 0 1 11 11v9H20z" fill="#CF4329" />
    <path d="M0 20h20v20h-9A11 11 0 0 1 0 29z" fill="#CF4329" />
    <circle cx="22" cy="12.4" r="4.4" fill="#221C18" />
    <rect x="17.6" y="17.6" width="8.8" height="2.4" rx="1.2" fill="#221C18" />
    <path d="M18.6 20.6h6.8l2.4 8.4H16.2z" fill="#221C18" />
    <rect x="13.6" y="29" width="16.8" height="4.2" rx="2.1" fill="#221C18" />
    <path d="M6.5 24.5h5.5M8.5 28.8h4" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

const ITEMS: { id: NavMode; label: string; tile: string; fg: string; tint: string; icon: React.ReactNode }[] = [
  {
    id: 'play',
    label: 'Play',
    tile: '#E5553B',
    fg: '#FFFFFF',
    tint: '#FFE4DC',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M7 4.5v15l12.5-7.5z" />
      </svg>
    ),
  },
  {
    id: 'review',
    label: 'Review',
    tile: '#3559D6',
    fg: '#FFFFFF',
    tint: '#DDE8FF',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 17l5-6 4 4 8-9" />
      </svg>
    ),
  },
  {
    id: 'explore',
    label: 'Explore',
    tile: '#221C18',
    fg: '#FFFFFF',
    tint: '#EFE6D8',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M15.5 8.5l-2 5-5 2 2-5z" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'repertoire',
    label: 'Repertoire',
    tile: '#F6B93B',
    fg: '#221C18',
    tint: '#FFF0C2',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
        <path d="M5 17a3 3 0 0 1 3-3h11" />
      </svg>
    ),
  },
  {
    id: 'scenarios',
    label: 'Scenarios',
    tile: '#C93F79',
    fg: '#FFFFFF',
    tint: '#FBDDEA',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="2.5" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'characters',
    label: 'Characters',
    tile: '#1BAFA6',
    fg: '#FFFFFF',
    tint: '#D4F2EE',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="9" r="4" />
        <path d="M5 20c1-4 4-6 7-6s6 2 7 6" />
      </svg>
    ),
  },
];

interface TopNavProps {
  active: NavMode;
  onNavigate: (mode: NavMode) => void;
  right?: React.ReactNode;
}

export const TopNav: React.FC<TopNavProps> = ({ active, onNavigate, right }) => (
  <header className="shrink-0 w-full min-h-[80px] px-4 sm:px-8 py-3 flex flex-wrap items-center gap-x-7 gap-y-3 bg-white border-b-2 border-[#EADFCF]">
    <button
      type="button"
      onClick={() => onNavigate('play')}
      aria-label="Tempo home"
      className="flex items-center gap-2.5 cursor-pointer"
    >
      <TempoMark />
      <span className="font-display text-[30px] leading-none" style={{ letterSpacing: '-0.05em' }}>
        tempo
      </span>
    </button>
    <nav aria-label="Main" className="flex flex-wrap gap-1.5">
      {ITEMS.map((it) => {
        const on = active === it.id;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onNavigate(it.id)}
            aria-current={on ? 'page' : undefined}
            className="flex items-center gap-2.5 min-h-[48px] pl-2 pr-4 rounded-[14px] text-[17px] font-bold leading-none transition-colors cursor-pointer hover:bg-[#F6F0E6]"
            style={on ? { background: it.tint } : undefined}
          >
            <span
              className="w-8 h-8 rounded-[10px] flex items-center justify-center"
              style={{ background: it.tile, color: it.fg }}
            >
              {it.icon}
            </span>
            {it.label}
          </button>
        );
      })}
    </nav>
    {right && <div className="ml-auto flex items-center gap-2.5">{right}</div>}
  </header>
);
