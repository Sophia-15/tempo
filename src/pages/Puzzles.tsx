import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Zap, SlidersHorizontal } from 'lucide-react';
import { Card, Pill, PrimaryButton, Tico, TintCard } from '../components/ui';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { tierPosition, LEVELS_PER_TIER } from '../lib/points';
import { THEME_LABELS, themeStats } from '../lib/puzzles';
import type { Difficulty } from '../lib/types';
import { isProvisional } from '../lib/puzzleRating';

export default function Puzzles() {
  const player = useStore((s) => s.player);
  const attempts = useStore((s) => s.attempts);
  const updatePlayer = useStore((s) => s.updatePlayer);
  const rated = attempts.filter((a) => a.mode === 'rated');
  const pct = rated.length ? Math.round((rated.filter((a) => a.solved && !a.usedHint).length / rated.length) * 100) : null;
  const pos = tierPosition(player.puzzlePoints);
  const stats = themeStats(attempts);
  const weakest = stats[0];
  const best = stats.length > 1 ? stats[stats.length - 1] : null;
  const setDiff = (d: Difficulty) => updatePlayer((p) => ({ ...p, settings: { ...p.settings, difficulty: d } }));

  const blockStart = pos.level <= 10 ? 1 : 11;
  const circles = Array.from({ length: 10 }, (_, i) => blockStart + i);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="h1">{t.puzzles.title}</h1>

      <Card className="flex items-center gap-6 flex-wrap">
        <Tico mood="think" size={110} />
        <div className="flex-1 min-w-[240px] flex flex-col gap-3">
          <div className="flex items-baseline gap-3 flex-wrap">
            <span className="big-num text-[64px]">{player.puzzle.value}{isProvisional(player.puzzle) ? '?' : ''}</span>
            <span className="text-[17px] text-muted">{t.puzzles.ratingLine(pct)}</span>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t.a11y.difficulty}>
            {(['standard', 'hard', 'extra', 'random'] as Difficulty[]).map((d) => (
              <Pill key={d} on={player.settings.difficulty === d} onClick={() => setDiff(d)}>{t.puzzles.diff[d]}</Pill>
            ))}
          </div>
        </div>
        <PrimaryButton color="coral" to="/puzzles/rated" className="!min-h-[68px] !px-10 !text-[24px]">{t.common.start}</PrimaryButton>
      </Card>

      <div className="grid grid-cols-1 min-[800px]:grid-cols-3 gap-4">
        <ModeCard to="/puzzles/daily" tint="var(--sun-tint)" color="var(--sun)" icon={<CalendarDays size={24} aria-hidden />} title={t.puzzles.daily} sub={t.puzzles.dailySub} />
        <ModeCard to="/puzzles/rush" tint="var(--berry-tint)" color="var(--berry)" icon={<Zap size={24} aria-hidden />} title={t.puzzles.rush} sub={t.puzzles.rushSub} />
        <ModeCard to="/puzzles/custom" tint="var(--teal-tint)" color="var(--teal)" icon={<SlidersHorizontal size={24} aria-hidden />} title={t.puzzles.custom} sub={t.puzzles.customSub} />
      </div>

      <Card>
        <div className="flex items-baseline justify-between gap-3 flex-wrap mb-5">
          <h2 className="h2">{t.puzzles.trail(pos.tierName, pos.level)}{pos.season > 0 && <span className="text-muted text-[18px] ml-3">{t.puzzles.season(pos.season)}</span>}</h2>
          <span className="mono text-[17px] text-muted">{t.puzzles.points(player.puzzlePoints)}</span>
        </div>
        <ol className="grid grid-cols-5 min-[700px]:grid-cols-10 gap-2.5 list-none p-0 m-0" aria-label={`Levels ${blockStart} to ${blockStart + 9} of ${LEVELS_PER_TIER}`}>
          {circles.map((n) => {
            const done = n < pos.level, cur = n === pos.level;
            return (
              <li key={n} className="aspect-square max-w-[72px] w-full rounded-full flex items-center justify-center font-extrabold text-[18px]"
                aria-label={`Level ${n}${done ? ', done' : cur ? ', current' : ''}`}
                style={done ? { background: 'var(--sun)' } : cur
                  ? { background: 'var(--card)', boxShadow: `inset 0 0 0 4px ${pos.season > 0 ? 'var(--sun-shadow)' : 'var(--coral)'}` }
                  : { background: 'var(--card-soft)', color: 'var(--muted)' }}>
                {cur ? <Tico mood="hi" size={44} /> : n}
              </li>
            );
          })}
        </ol>
        <div className="mt-4 flex items-center gap-3 text-[15px] text-muted">
          <div className="progress flex-1"><span style={{ width: `${(pos.into / pos.need) * 100}%`, background: 'var(--sun)' }} /></div>
          <span className="mono">{pos.into} / {pos.need}</span>
        </div>
      </Card>

      <TintCard tint="var(--coral-tint)" className="flex items-center gap-5 flex-wrap">
        <Tico mood="think" size={64} />
        <div className="flex-1 min-w-[220px]">
          <div className="label" style={{ color: 'var(--coral-shadow)' }}>{t.puzzles.focus}</div>
          {weakest ? (
            <>
              <h2 className="h2 !text-[24px]">{t.puzzles.focusLine(THEME_LABELS[weakest.theme], weakest.pct)}</h2>
              {best && <p className="text-[16px] mt-1">{t.puzzles.focusSub(THEME_LABELS[best.theme], best.pct)}</p>}
            </>
          ) : <p className="text-[17px] mt-1">{t.puzzles.focusEmpty}</p>}
        </div>
        {weakest && <PrimaryButton color="ink" small to={`/puzzles/custom?theme=${weakest.theme}`}>{t.puzzles.practise(THEME_LABELS[weakest.theme])}</PrimaryButton>}
      </TintCard>
      <p className="text-[14px] text-muted">{t.puzzles.credit}</p>
    </div>
  );
}

function ModeCard({ to, tint, color, icon, title, sub }: { to: string; tint: string; color: string; icon: ReactNode; title: string; sub: string }) {
  return (
    <Link to={to} className="tint-card !p-5 flex items-center gap-4 no-underline text-ink hover:brightness-[0.98] transition-[filter]" style={{ background: tint }}>
      <span className="w-12 h-12 rounded-[14px] flex items-center justify-center text-white shrink-0" style={{ background: color }}>{icon}</span>
      <span>
        <span className="block h2 !text-[22px]">{title}</span>
        <span className="block text-[15px] text-ink-2">{sub}</span>
      </span>
    </Link>
  );
}
