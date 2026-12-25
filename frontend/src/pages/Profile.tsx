import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import AwardGrid from '../components/AwardGrid';
import BackLink from '../components/BackLink';
import PuzzleActivityHeatmap from '../components/PuzzleActivityHeatmap';
import { LoadingScreen } from '../components/Loading';
import { Card, PlayerAvatar, SecondaryButton, Tico, TintCard } from '../components/ui';
import { t } from '../content/strings';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { listAwards } from '../lib/awards';
import { lang, locale } from '../lib/i18n';
import { SECTIONS, loadProfile, type PublicProfile } from '../lib/profiles';
import { isProvisional } from '../lib/puzzleRating';
import Players from './Players';

export default function Profile() {
  const { username = '' } = useParams();
  const status = useAuth((s) => s.status);
  if (status === 'guest') return <Players />;
  return <Loaded key={username} username={username} ready={status === 'authenticated'} />;
}

function Loaded({ username, ready }: { username: string; ready: boolean }) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState<'missing' | 'failed' | null>(null);
  const s = t.profiles;

  useEffect(() => {
    if (!ready) return;
    let on = true;
    loadProfile(username)
      .then((p) => { if (on) setProfile(p); })
      .catch((err) => { if (on) setError(err instanceof ApiError && err.status === 404 ? 'missing' : 'failed'); });
    return () => { on = false; };
  }, [username, ready]);

  if (error) {
    return (
      <Card className="flex items-center gap-4">
        <BackLink to="/players" label={s.title} />
        <Tico mood="oops" size={80} />
        <p>{error === 'missing' ? s.notFound(username) : s.failed}</p>
      </Card>
    );
  }
  if (!profile) return <LoadingScreen title={t.loading.pageTitle} sub={t.loading.pageSub} accent="cobalt" />;

  const { ratings, games, puzzles, streak, awards } = profile;
  // A missing photo may just mean there is none, so only the sections with a clear "hidden" are listed.
  const hidden = SECTIONS.filter((k) => k !== 'photo' && profile[k] === null).map((k) => s.sections[k].toLowerCase());
  const earned = awards && listAwards(awards, []).filter((a) => a.earnedAt);
  const since = new Date(profile.memberSince).toLocaleDateString(locale, { month: 'long', year: 'numeric' });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center gap-4 flex-wrap">
        <span className="-mx-3"><BackLink to="/players" label={s.title} /></span>
        <PlayerAvatar name={profile.displayName} avatar={profile.avatarUrl} size={84} />
        <div className="min-w-0 flex-1 basis-[200px]">
          <h1 className="h1 break-words">{profile.displayName}</h1>
          <p className="text-[16px] text-muted font-bold">@{profile.username} · {s.since(since)}</p>
        </div>
        {profile.isMe && (
          <div className="flex flex-col gap-2 items-start">
            <p className="text-[14px] text-muted">{s.isMe}</p>
            <SecondaryButton to="/settings#public-profile">{s.edit}</SecondaryButton>
          </div>
        )}
      </header>

      {(ratings || games || puzzles || streak) && (
        <div className="grid grid-cols-1 min-[560px]:grid-cols-2 min-[1100px]:grid-cols-3 gap-4">
          {ratings && <Stat tint="coral" label={t.progress.rapid} value={ratings.rapid.value} sub={s.best(ratings.rapid.best)} />}
          {ratings && <Stat tint="sun" label={t.progress.puzzles} value={`${ratings.puzzle.value}${isProvisional(ratings.puzzle) ? '?' : ''}`} sub={s.best(ratings.puzzle.best)} />}
          {streak && <Stat tint="cobalt" label={t.progress.streak} value={t.progress.days(streak.current)} sub={s.best(streak.best)} />}
          {games && <Stat tint="teal" label={s.games} value={games.wins + games.draws + games.losses} sub={s.wdl(games.wins, games.draws, games.losses)} />}
          {puzzles && <Stat tint="berry" label={s.puzzlesSolved} value={puzzles.solved} />}
        </div>
      )}

      {puzzles && <PuzzleActivityHeatmap counts={puzzles.daily ?? {}} since={profile.memberSince} />}

      {earned && (
        <Card>
          <h2 className="h2 mb-5">{t.progress.achievements}</h2>
          {earned.length ? <AwardGrid awards={earned} /> : <p className="text-muted">{s.noAwards}</p>}
        </Card>
      )}

      {hidden.length > 0 && (
        <p className="text-[15px] text-muted">{s.hidden(profile.displayName, new Intl.ListFormat(lang === 'pt' ? 'pt-BR' : 'en').format(hidden))}</p>
      )}
    </div>
  );
}

function Stat({ tint, label, value, sub }: { tint: string; label: string; value: string | number; sub?: string }) {
  return (
    <TintCard tint={`var(--${tint}-tint)`}>
      <div className="label" style={{ color: `var(--${tint}-text)` }}>{label}</div>
      <div className="big-num text-[48px]">{value}</div>
      <div className="text-[15px] font-extrabold text-ink-2">{sub}</div>
    </TintCard>
  );
}
