import React, { useState } from 'react';
import { Card } from '../components/ui';
import Flag from '../components/Flag';
import PieceArt, { type PieceReaction } from '../components/PieceArt';
import { t } from '../content/strings';
import { lang, setLang, type Lang } from '../lib/i18n';
import { useStore } from '../lib/store';
import { BOARD_THEMES, usePrefs, type AppTheme, type BoardTheme } from '../lib/prefs';
import { REACTIONS } from '../lib/pieceFace';

export default function Settings() {
  const player = useStore((s) => s.player);
  const updatePlayer = useStore((s) => s.updatePlayer);
  const prefs = usePrefs();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="h1">{t.settings.title}</h1>

      <div className="flex flex-col gap-5 max-w-[880px]">
        <Card className="flex flex-col gap-5">
          <h2 className="h2 !text-[22px]">{t.settings.profile}</h2>
          <label className="flex flex-col gap-2 max-w-[420px]">
            <span className="label text-muted">{t.progress.name}</span>
            <input defaultValue={player.name} maxLength={24}
              onBlur={(e) => e.target.value.trim() && updatePlayer((p) => ({ ...p, name: e.target.value.trim().slice(0, 24) }))}
              className="min-h-[48px] px-4 rounded-[8px] bg-card font-bold outline-none focus:border-ink" style={{ border: '2px solid var(--line)' }} />
          </label>
          <ToggleRow label={t.settings.sound} sub={t.progress.sound} on={player.settings.sound}
            onChange={(v) => updatePlayer((p) => ({ ...p, settings: { ...p.settings, sound: v } }))} />
        </Card>

        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="h2 !text-[22px]">{t.progress.language}</h2>
            <p className="text-[15px] text-muted mt-1">{t.settings.languageSub}</p>
          </div>
          <div role="radiogroup" aria-label={t.progress.language} className="grid grid-cols-2 min-[640px]:grid-cols-4 gap-3">
            {(['en', 'pt'] as Lang[]).map((l) => (
              <Choice key={l} on={lang === l} onClick={() => setLang(l)} lang={l === 'pt' ? 'pt-BR' : 'en'}>
                <Flag lang={l} width={72} />
                <span className="font-extrabold text-[17px] leading-tight">{t.language[l]}</span>
                <span className="text-[13px] text-muted font-bold -mt-1.5">{t.languageRegion[l]}</span>
              </Choice>
            ))}
          </div>
        </Card>

        <Card className="flex flex-col gap-5">
          <h2 className="h2 !text-[22px]">{t.settings.pieces}</h2>
          <PiecePreview board={BOARD_THEMES.find((b) => b.id === prefs.board) ?? BOARD_THEMES[0]} />
          <ToggleRow label={t.settings.faces} sub={t.settings.facesSub} on={prefs.faces} onChange={(v) => prefs.set({ faces: v })} />
          <ToggleRow label={t.settings.animations} sub={t.settings.animationsSub} on={prefs.animate} onChange={(v) => prefs.set({ animate: v })} />
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="h2 !text-[22px]">{t.settings.board}</h2>
          <div role="radiogroup" aria-label={t.settings.board} className="grid grid-cols-3 min-[800px]:grid-cols-6 gap-2.5 min-[520px]:gap-3">
            {BOARD_THEMES.map((b) => (
              <Choice key={b.id} on={prefs.board === b.id} onClick={() => prefs.set({ board: b.id })}>
                <MiniBoard theme={b} />
                <span className="font-extrabold text-[15px]">{t.settings.boards[b.id]}</span>
              </Choice>
            ))}
          </div>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="h2 !text-[22px]">{t.settings.theme}</h2>
          <div role="radiogroup" aria-label={t.settings.theme} className="grid grid-cols-2 min-[640px]:grid-cols-4 gap-3">
            {(['system', 'light', 'dark', 'midnight'] as AppTheme[]).map((th) => (
              <Choice key={th} on={prefs.theme === th} onClick={() => prefs.set({ theme: th })}>
                <ThemeSwatch theme={th} />
                <span className="font-extrabold text-[15px] leading-tight">{t.settings.themes[th]}</span>
                {th === 'system' && <span className="text-[13px] text-muted font-bold -mt-1.5">{t.settings.systemSub}</span>}
              </Choice>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

/** Big selectable card with a solid bottom edge, like a pressed key. */
function Choice({ on, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={`choice ${on ? 'on' : ''}`} {...rest}>
      {children}
    </button>
  );
}

function ToggleRow({ label, sub, on, onChange }: { label: string; sub?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-4">
      <div className="flex-1 min-w-0">
        <div className="font-extrabold text-[17px]">{label}</div>
        {sub && <div className="text-[15px] text-muted">{sub}</div>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}>
        <span />
      </button>
    </div>
  );
}

const PREVIEW = ['wK', 'wQ', 'wR', 'bB', 'bN', 'bP'];

/** One rank of the board with six pieces; tapping one plays its next reaction. */
function PiecePreview({ board }: { board: BoardTheme }) {
  const [reacts, setReacts] = useState<Record<string, PieceReaction & { i: number }>>({});
  const poke = (code: string) => setReacts((r) => {
    const i = ((r[code]?.i ?? -1) + 1) % REACTIONS.length;
    return { ...r, [code]: { name: REACTIONS[i], n: (r[code]?.n ?? 0) + 1, i } };
  });
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-6 rounded-[4px] overflow-hidden max-w-[480px]" style={{ boxShadow: '0 4px 12px var(--shadow)' }}>
        {PREVIEW.map((code, i) => (
          <button key={code} type="button" onClick={() => poke(code)} className="aspect-square p-0 border-0 cursor-pointer"
            style={{ background: i % 2 ? board.dark : board.light }}
            aria-label={`${t.a11y.pieceAlt(code[0] as 'w' | 'b', code[1].toLowerCase() as 'k')}${reacts[code] ? `, ${t.settings.reactions[reacts[code].name]}` : ''}`}>
            <PieceArt code={code} column={i} reaction={reacts[code]} />
          </button>
        ))}
      </div>
      <p className="text-[14px] text-muted font-bold">{t.settings.tryIt}</p>
    </div>
  );
}

function MiniBoard({ theme }: { theme: BoardTheme }) {
  return (
    <span className="relative grid grid-cols-4 w-full aspect-square rounded-[4px] overflow-hidden">
      {Array.from({ length: 16 }, (_, i) => (
        <span key={i} style={{ background: (Math.floor(i / 4) + i) % 2 ? theme.dark : theme.light }} />
      ))}
      <span className="absolute" style={{ left: '25%', top: '25%', width: '50%', height: '50%' }}>
        <PieceArt code="wN" animate={false} />
      </span>
    </span>
  );
}

/** A tiny window drawn in the theme's own colours (light/dark previews set data-theme locally). */
function ThemeSwatch({ theme }: { theme: AppTheme }) {
  if (theme === 'system') {
    return (
      <span className="relative block w-full aspect-[4/3]">
        <span className="absolute inset-0" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}><Window theme="light" /></span>
        <span className="absolute inset-0" style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}><Window theme="dark" /></span>
      </span>
    );
  }
  return <span className="block w-full aspect-[4/3]"><Window theme={theme} /></span>;
}

function Window({ theme }: { theme: Exclude<AppTheme, 'system'> }) {
  return (
    <span data-theme={theme} className="flex w-full h-full rounded-[6px] overflow-hidden" style={{ background: 'var(--paper)', border: '2px solid var(--line)' }}>
      <span className="w-[28%] h-full flex flex-col gap-1.5 p-1.5" style={{ background: 'var(--card)', borderRight: '2px solid var(--line)' }}>
        <span className="h-2 rounded-[2px]" style={{ background: 'var(--ink)' }} />
        <span className="h-1.5 rounded-[2px] w-3/4" style={{ background: 'var(--muted)', opacity: 0.5 }} />
        <span className="h-1.5 rounded-[2px] w-3/4" style={{ background: 'var(--muted)', opacity: 0.5 }} />
      </span>
      <span className="flex-1 flex flex-col gap-1.5 p-2">
        <span className="h-2.5 w-2/3 rounded-[2px]" style={{ background: 'var(--ink)' }} />
        <span className="flex-1 rounded-[4px] p-1.5 flex flex-col gap-1" style={{ background: 'var(--card)', border: '2px solid var(--line)' }}>
          <span className="h-1.5 w-full rounded-[2px]" style={{ background: 'var(--muted)', opacity: 0.4 }} />
          <span className="h-3 w-1/2 rounded-[3px] mt-auto" style={{ background: 'var(--coral)' }} />
        </span>
      </span>
    </span>
  );
}
