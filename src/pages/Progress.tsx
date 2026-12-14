import { useMemo, useState } from 'react';
import { Card, Pill, Tico, TintCard } from '../components/ui';
import { t } from '../content/strings';
import { lang, setLang, type Lang } from '../lib/i18n';
import { useStore } from '../lib/store';
import { liveStreak } from '../lib/streak';
import { listAwards } from '../lib/awards';
import { resultWord } from './Review';
import { isProvisional } from '../lib/puzzleRating';

export default function Progress() {
  const player = useStore((s) => s.player);
  const allGames = useStore((s) => s.games);
  const games = useMemo(() => allGames.filter((g) => !g.imported), [allGames]);
  const awardsMap = useStore((s) => s.awards);
  const updatePlayer = useStore((s) => s.updatePlayer);
  const [tab, setTab] = useState<'achievement' | 'opening'>('achievement');

  const monthAgo = Date.now() - 30 * 86400000;
  const hist = player.rapid.history;
  const before = [...hist].reverse().find((h) => new Date(h.date).getTime() <= monthAgo) ?? hist[0];
  const monthDelta = player.rapid.value - (before?.value ?? player.rapid.value);
  const rated = games.filter((g) => !g.startFen);
  const w = rated.filter((g) => resultWord(g).won).length;
  const d = rated.filter((g) => resultWord(g).draw).length;
  const l = rated.length - w - d;
  const streak = liveStreak(player.streak);
  const awards = useMemo(() => listAwards(awardsMap, games), [awardsMap, games]);
  const shown = awards.filter((a) => a.kind === tab).sort((a, b) => Number(!!b.earnedAt) - Number(!!a.earnedAt));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="h1">{t.progress.title}</h1>

      <div className="grid grid-cols-1 min-[800px]:grid-cols-3 gap-4">
        <TintCard tint="var(--coral-tint)">
          <div className="label" style={{ color: 'var(--coral-shadow)' }}>{t.progress.rapid}</div>
          <div className="big-num text-[56px]">{player.rapid.value}</div>
          <div className="text-[15px] font-extrabold" style={{ color: monthDelta >= 0 ? 'var(--good)' : 'var(--bad)' }}>{t.progress.month(monthDelta)}</div>
        </TintCard>
        <TintCard tint="var(--sun-tint)">
          <div className="label" style={{ color: 'var(--sun-shadow)' }}>{t.progress.puzzles}</div>
          <div className="big-num text-[56px]">{player.puzzle.value}{isProvisional(player.puzzle) ? '?' : ''}</div>
          <div className="text-[15px] font-extrabold text-ink-2">{t.progress.bestEver(player.puzzle.best ?? player.puzzle.value)}</div>
        </TintCard>
        <TintCard tint="var(--cobalt-tint)">
          <div className="label" style={{ color: 'var(--cobalt)' }}>{t.progress.streak}</div>
          <div className="big-num text-[56px]">{t.progress.days(streak)}</div>
          <div className="text-[15px] font-extrabold text-ink-2">{t.progress.games(games.length)}</div>
        </TintCard>
      </div>

      <Card>
        <div className="flex items-baseline justify-between gap-3 flex-wrap mb-4">
          <h2 className="h2">{t.progress.chart}</h2>
          <span className="text-[15px] text-muted font-bold">{t.progress.wdl(w, d, l)}</span>
        </div>
        <RatingChart points={hist.filter((h) => new Date(h.date).getTime() >= Date.now() - 92 * 86400000)} />
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
          <h2 className="h2">{t.progress.awards}</h2>
          <div className="flex gap-2" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'achievement'} className={`pill ${tab === 'achievement' ? 'on' : ''}`} onClick={() => setTab('achievement')}>{t.progress.achievements}</button>
            <button type="button" role="tab" aria-selected={tab === 'opening'} className={`pill ${tab === 'opening' ? 'on' : ''}`} onClick={() => setTab('opening')}>{t.progress.openingsPlayed}</button>
          </div>
        </div>
        {shown.length === 0 ? (
          <div className="flex items-center gap-4"><Tico mood="oops" size={64} /><p className="text-[17px]">{t.progress.noOpenings}</p></div>
        ) : (
          <ul className="grid grid-cols-2 min-[600px]:grid-cols-4 min-[1000px]:grid-cols-6 gap-3 list-none p-0 m-0">
            {shown.map((a) => (
              <li key={a.id} className="rounded-[20px] bg-card-soft p-4 flex flex-col items-center gap-2.5 text-center"
                aria-label={`${a.label}${a.earnedAt ? t.progress.earned : t.progress.notEarned}`}>
                <span className="w-14 h-14 rounded-full flex items-center justify-center text-white font-extrabold" aria-hidden
                  style={{ background: a.earnedAt ? a.color : 'var(--line)', color: a.earnedAt ? '#fff' : 'var(--muted)', fontFamily: 'var(--font-display)', fontSize: a.mark.length > 3 ? 15 : 20 }}>{a.mark}</span>
                <span className="text-[14px] font-extrabold leading-tight" style={{ color: a.earnedAt ? 'var(--ink)' : 'var(--muted)' }}>{a.label}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="h2 !text-[22px]">{t.progress.settings}</h2>
        <div className="flex items-center gap-4 flex-wrap">
          <label className="flex items-center gap-3 flex-1 min-w-[240px]">
            <span className="label text-muted w-16">{t.progress.name}</span>
            <input defaultValue={player.name} onBlur={(e) => e.target.value.trim() && updatePlayer((p) => ({ ...p, name: e.target.value.trim().slice(0, 24) }))}
              className="flex-1 min-h-[48px] px-4 rounded-[14px] bg-card font-bold outline-none focus:border-ink" style={{ border: '2px solid var(--line)' }} />
          </label>
          <div className="flex items-center gap-3">
            <span className="label text-muted">{t.progress.sound}</span>
            <Pill on={player.settings.sound} onClick={() => updatePlayer((p) => ({ ...p, settings: { ...p.settings, sound: true } }))}>{t.progress.on}</Pill>
            <Pill on={!player.settings.sound} onClick={() => updatePlayer((p) => ({ ...p, settings: { ...p.settings, sound: false } }))}>{t.progress.off}</Pill>
          </div>
          <div className="flex items-center gap-3" role="radiogroup" aria-label={t.progress.language}>
            <span className="label text-muted">{t.progress.language}</span>
            {(['en', 'pt'] as Lang[]).map((l) => (
              <Pill key={l} on={lang === l} onClick={() => setLang(l)} role="radio" aria-checked={lang === l} lang={l === 'pt' ? 'pt-BR' : 'en'}>{t.language[l]}</Pill>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}

function RatingChart({ points }: { points: { date: string; value: number }[] }) {
  if (points.length < 2) {
    return <div className="flex items-center gap-4 h-[160px]"><Tico mood="oops" size={72} /><p className="text-[17px] text-ink-2">{t.progress.chartEmpty}</p></div>;
  }
  const W = 800, H = 180, P = 14;
  const vals = points.map((p) => p.value);
  const lo = Math.min(...vals) - 20, hi = Math.max(...vals) + 20;
  // Even spacing by game reads better than by time when many games share a day.
  const x = (i: number) => P + (i / (points.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - ((v - lo) / (hi - lo)) * (H - 2 * P);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[180px]" preserveAspectRatio="none" role="img" aria-label={`Rapid rating from ${points[0].value} to ${last.value}`}>
        <path d={`${line} L${x(points.length - 1)},${H} L${x(0)},${H} Z`} fill="var(--coral-tint)" />
        <path d={line} fill="none" stroke="var(--coral)" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute w-4 h-4 rounded-full" style={{ background: 'var(--coral)', left: `calc(${(x(points.length - 1) / W) * 100}% - 8px)`, top: `calc(${(y(last.value) / H) * 180}px - 8px)` }} />
      <div className="flex justify-between mono text-[14px] text-muted mt-1">
        <span>{points[0].value}</span><span>{last.value}</span>
      </div>
    </div>
  );
}
