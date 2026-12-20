import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Card, CharacterAvatar, PrimaryButton } from '../components/ui';
import AccountPanel from '../components/AccountPanel';
import { loadChessComConnection, saveChessComConnection, type Connection } from '../lib/chesscom';
import { loadLichessConnection, saveLichessConnection } from '../lib/lichess';
import { CHARACTERS } from '../content/characters';
import Flag from '../components/Flag';
import PieceArt, { type PieceReaction } from '../components/PieceArt';
import OttoCoach from '../components/OttoCoach';
import { SquareFx } from '../components/Board';
import { t } from '../content/strings';
import { lang, setLang, type Lang } from '../lib/i18n';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { BOARD_THEMES, PUZZLE_FX, usePrefs, type AppTheme, type BoardTheme, type Prefs } from '../lib/prefs';
import type { LandingCue } from '../lib/reactions';
import { REACTIONS } from '../lib/pieceFace';
import { sound } from '../lib/sound';

const profileInput = 'w-full min-w-0 min-h-12 px-4 rounded-xl bg-card font-bold border-2 border-line focus:border-ink focus-visible:!outline-offset-[-3px]';

function ExternalUsername({ id, label, load, persist }: {
  id: 'chesscom' | 'lichess';
  label: string;
  load: () => Promise<Connection | null>;
  persist: (username: string) => Promise<Connection | null>;
}) {
  const storeMode = useStore((s) => s.mode);
  const [saved, setSaved] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const s = t.settings;
  useEffect(() => {
    let active = true;
    setBusy(true);
    load().then(connection => {
      if (!active) return;
      setSaved(connection?.username ?? '');
      setDraft(connection?.username ?? '');
    }).catch(() => setMessage(s.chessError)).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [load, s, storeMode]);

  async function save(username: string) {
    if (busy || username.toLowerCase() === saved.toLowerCase()) return;
    if (username && !/^[a-z0-9_-]{2,50}$/i.test(username)) {
      setMessage(s.chessInvalid);
      return;
    }
    setBusy(true);
    try {
      await persist(username);
      setDraft(username);
      setSaved(username);
      setMessage(username ? s.chessSaved : s.chessRemoved);
    } catch { setMessage(s.chessError); }
    finally { setBusy(false); }
  }

  return (
    <form className="flex flex-col gap-2 min-w-0" onSubmit={e => { e.preventDefault(); if (draft.trim()) void save(draft.trim()); }}>
      <label htmlFor={id} className="label text-muted">{label}</label>
      <div className="flex items-start gap-2 max-w-[420px]">
        <input id={id} className={profileInput + ' flex-1 scroll-mt-24'} value={draft} readOnly={busy}
          autoFocus={window.location.hash === `#${id}`} autoCapitalize="none" autoComplete="off" spellCheck={false}
          onChange={e => { setDraft(e.target.value); setMessage(''); }} />
        <PrimaryButton small color="ink" type="submit" className="!px-4 !min-h-[43px] !mb-0 shrink-0"
          disabled={busy || !draft.trim() || draft.trim().toLowerCase() === saved.toLowerCase()}>{s.chessSave}</PrimaryButton>
      </div>
      <p className="text-[15px] text-muted">{s.chessHint}</p>
      {message && <p role="status" className="text-sm font-bold">{message}</p>}
      {saved && <div className="flex flex-wrap gap-4 text-sm font-bold">
        <Link to="/review" className="underline">{t.review.import}</Link>
        <button type="button" className="cursor-pointer underline" disabled={busy} onClick={() => save('')}>{s.chessForget}</button>
      </div>}
    </form>
  );
}

export default function Settings() {
  const player = useStore((s) => s.player);
  const updatePlayer = useStore((s) => s.updatePlayer);
  const syncProfilePatch = useAuth((s) => s.syncProfilePatch);
  const syncPrefsPatch = useAuth((s) => s.syncPrefsPatch);
  const prefs = usePrefs();

  const updatePrefs = (patch: Partial<Prefs>) => {
    prefs.set(patch);
    void syncPrefsPatch(patch);
  };

  return (
    <div className="flex flex-col gap-6">
      <h1 className="h1">{t.settings.title}</h1>

      <div className="flex flex-col gap-5 max-w-[880px]">
        <AccountPanel />

        <Card className="flex flex-col gap-5">
          <h2 className="h2 !text-[22px]">{t.settings.profile}</h2>
          <label className="flex flex-col gap-2 max-w-[420px]">
            <span className="label text-muted">{t.progress.name}</span>
            <input defaultValue={player.name} maxLength={24}
              onBlur={(e) => {
                const next = e.target.value.trim().slice(0, 24);
                if (!next) return;
                updatePlayer((p) => ({ ...p, name: next }));
                void syncProfilePatch({ displayName: next });
              }}
              className={profileInput} />
          </label>
          <ExternalUsername id="chesscom" label={t.settings.chessUser} load={loadChessComConnection} persist={saveChessComConnection} />
          <ExternalUsername id="lichess" label={t.settings.lichessUser} load={loadLichessConnection} persist={saveLichessConnection} />
          <ToggleRow label={t.settings.sound} sub={t.progress.sound} on={player.settings.sound}
            onChange={(v) => {
              updatePlayer((p) => ({ ...p, settings: { ...p.settings, sound: v } }));
              void syncPrefsPatch({ sound: v });
            }} />
        </Card>

        <Link to="/characters" className="card flex items-center gap-3 text-ink no-underline hover:bg-card-soft transition-colors">
          <div className="flex-1 min-w-0">
            <h2 className="h2 !text-[22px]">{t.nav.characters}</h2>
            <p className="text-[15px] text-muted mt-1">{t.characters.sub}</p>
            <div className="grid grid-cols-4 sm:grid-cols-8 w-fit gap-2 mt-4" aria-hidden>
              {CHARACTERS.map(c => <CharacterAvatar key={c.id} src={c.avatar} size={40} />)}
            </div>
          </div>
          <ChevronRight className="shrink-0 text-muted" aria-hidden />
        </Link>

        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="h2 !text-[22px]">{t.progress.language}</h2>
            <p className="text-[15px] text-muted mt-1">{t.settings.languageSub}</p>
          </div>
          <div role="radiogroup" aria-label={t.progress.language} className="grid grid-cols-2 min-[640px]:grid-cols-4 gap-3">
            {(['en', 'pt'] as Lang[]).map((l) => (
              <Choice key={l} on={lang === l} onClick={() => { void syncProfilePatch({ locale: l }).finally(() => setLang(l)); }} lang={l === 'pt' ? 'pt-BR' : 'en'}>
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
          <ToggleRow label={t.settings.faces} sub={t.settings.facesSub} on={prefs.faces} onChange={(v) => updatePrefs({ faces: v })} />
          <ToggleRow label={t.settings.animations} sub={t.settings.animationsSub} on={prefs.animate} onChange={(v) => updatePrefs({ animate: v })} />
        </Card>

        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="h2 !text-[22px]">{t.settings.puzzleFx}</h2>
            <p className="text-[15px] text-muted mt-1">{t.settings.puzzleFxSub}</p>
          </div>
          <PuzzleFxPreview board={BOARD_THEMES.find((b) => b.id === prefs.board) ?? BOARD_THEMES[0]} off={prefs.puzzleFx === 'off'} />
          <div role="radiogroup" aria-label={t.settings.puzzleFx} className="grid grid-cols-3 gap-2.5 min-[520px]:gap-3 max-w-[560px]">
            {PUZZLE_FX.map((m) => (
              <Choice key={m} on={prefs.puzzleFx === m} onClick={() => updatePrefs({ puzzleFx: m })}>
                <span className="font-extrabold text-[15px] leading-tight">{t.settings.puzzleFxModes[m]}</span>
              </Choice>
            ))}
          </div>
        </Card>

        <Card className="flex flex-col gap-5">
          <ToggleRow label={t.settings.liveReview} sub={t.settings.liveReviewSub} on={prefs.liveReview}
            onChange={(v) => updatePrefs({ liveReview: v })} />
          <div className="flex flex-col gap-4 pl-4 transition-opacity"
            style={{ borderLeft: '2px solid var(--line)', opacity: prefs.liveReview ? 1 : 0.45 }}>
            <ToggleRow label={t.settings.liveBadges} sub={t.settings.liveBadgesSub} on={prefs.liveBadges}
              disabled={!prefs.liveReview} onChange={(v) => updatePrefs({ liveBadges: v })} />
            <ToggleRow label={t.settings.liveTips} sub={t.settings.liveTipsSub} on={prefs.liveTips}
              disabled={!prefs.liveReview} onChange={(v) => updatePrefs({ liveTips: v })} />
            <ToggleRow label={t.settings.liveEvalBar} sub={t.settings.liveEvalBarSub} on={prefs.liveEvalBar}
              disabled={!prefs.liveReview} onChange={(v) => updatePrefs({ liveEvalBar: v })} />
          </div>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="h2 !text-[22px]">{t.settings.board}</h2>
          <div role="radiogroup" aria-label={t.settings.board} className="grid grid-cols-3 min-[800px]:grid-cols-6 gap-2.5 min-[520px]:gap-3">
            {BOARD_THEMES.map((b) => (
              <Choice key={b.id} on={prefs.board === b.id} onClick={() => updatePrefs({ board: b.id })}>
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
              <Choice key={th} on={prefs.theme === th} onClick={() => updatePrefs({ theme: th })}>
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

function ToggleRow({ label, sub, on, disabled, onChange }: { label: string; sub?: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-4">
      <div className="flex-1 min-w-0">
        <div className="font-extrabold text-[17px]">{label}</div>
        {sub && <div className="text-[15px] text-muted">{sub}</div>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
        className="switch disabled:cursor-not-allowed" onClick={() => !disabled && onChange(!on)}>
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

/** Otto and one square. Each tap plays the next reaction: right move, solving move, wrong move. */
function PuzzleFxPreview({ board, off }: { board: BoardTheme; off: boolean }) {
  const [cue, setCue] = useState<LandingCue | null>(null);
  const [piece, setPiece] = useState<PieceReaction | null>(null);
  const play = () => {
    if (off) return;
    const n = (cue?.n ?? 0) + 1;
    const step = (n - 1) % 3;
    const next: LandingCue = { square: 'a1', correct: step < 2, final: step === 1, n };
    setCue(next);
    setPiece({ name: next.correct ? 'win' : 'lose', n });
    sound.playReaction(!next.correct ? 'incorrect' : next.final ? 'win' : 'correct');
  };
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={play} disabled={off} aria-label={t.settings.puzzleFxTry}
        className="flex items-center gap-5 p-0 border-0 bg-transparent cursor-pointer disabled:cursor-default self-start" style={{ opacity: off ? 0.45 : 1 }}>
        <OttoCoach cue={cue} size={84} alt={t.a11y.otto} />
        <span className="relative block w-[84px] h-[84px] rounded-[4px]" style={{ background: board.dark }}>
          <PieceArt code="wQ" reaction={piece} />
          {cue && <span key={cue.n} className="absolute inset-0 pointer-events-none"><SquareFx correct={cue.correct} /></span>}
        </span>
      </button>
      {!off && <p className="text-[14px] text-muted font-bold">{t.settings.puzzleFxTry}</p>}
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
