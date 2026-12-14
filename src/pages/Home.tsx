import { useEffect, useState } from 'react';
import Board from '../components/Board';
import { CharacterAvatar, PrimaryButton, ProgressBar, SecondaryButton, Tico, UserAvatar } from '../components/ui';
import { characterById, OTTO } from '../content/characters';
import { opponentOf } from '../lib/opponent';
import { PATH_ORDER, courseById } from '../content/courses';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { dailyPuzzle, loadPuzzles, puzzleStart, puzzleTitle } from '../lib/puzzles';
import { dayCounts, dayKey, liveStreak } from '../lib/streak';
import { recommendedId } from './Play';
import { resultWord } from './Review';
import type { Puzzle } from '../lib/types';

function partOfDay(h: number): 'morning' | 'afternoon' | 'evening' {
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
}

export default function Home() {
  const player = useStore((s) => s.player);
  const games = useStore((s) => s.games);
  const lessons = useStore((s) => s.lessons);
  const attempts = useStore((s) => s.attempts);
  const activity = useStore((s) => s.activity);
  const [daily, setDaily] = useState<Puzzle | null>(null);
  useEffect(() => { loadPuzzles().then((all) => setDaily(dailyPuzzle(all))); }, []);

  const hour = new Date().getHours();
  const streak = liveStreak(player.streak);
  const todayDone = dayCounts(activity[dayKey()]);
  const remind = hour >= 18 && !todayDone && streak > 0;

  const rec = characterById(recommendedId(player.rapid.value));
  const nextId = PATH_ORDER.find((id) => !lessons[id]?.done);
  const next = nextId ? courseById(nextId)! : null;
  const nextIdx = nextId ? PATH_ORDER.indexOf(nextId) + 1 : 0;
  const nextProgress = next ? (lessons[next.id]?.page ?? 0) / next.pages.length : 1;
  const dailySolved = daily && attempts.some((a) => a.mode === 'daily' && a.puzzleId === daily.id && a.solved);

  const last = games[0];
  const lastChar = last ? opponentOf(last) : null;

  return (
    <div className="flex flex-col gap-8">
      <section className="flex items-center gap-5 min-[900px]:gap-7">
        <Tico mood={remind ? 'time' : 'hi'} size={120} className="max-[600px]:!w-20 max-[600px]:!h-20" />
        <div className="min-w-0">
          <h1 className="h1">{t.home.greeting(partOfDay(hour), player.name || t.common.friend)}</h1>
          <p className="text-[18px] text-ink-2 mt-2">{remind ? t.home.reminder : t.home.streak(streak)}</p>
        </div>
      </section>

      <section className="grid grid-cols-1 min-[1000px]:grid-cols-3 gap-5">
        <div className="tint-card flex flex-col gap-3 text-white" style={{ background: 'var(--coral)' }}>
          <span className="label">{t.home.playLabel}</span>
          <CharacterAvatar src={rec.avatar} alt={rec.name} size={104} style={{ border: '4px solid #fff' }} />
          <h2 className="h2 !text-[28px]">{rec.name}</h2>
          <p className="text-[16px] flex-1">{t.home.playWhy(rec, player.rapid.value)}</p>
          <PrimaryButton color="white" small to={`/play?c=${rec.id}`}>{t.home.play}</PrimaryButton>
        </div>

        <div className="tint-card flex flex-col gap-3" style={{ background: 'var(--sun-tint)' }}>
          <span className="label" style={{ color: 'var(--sun-shadow)' }}>{t.home.dailyLabel}</span>
          <div className="w-[150px]">
            {daily ? <Board fen={puzzleStart(daily).fen} orientation={puzzleStart(daily).side === 'w' ? 'white' : 'black'} label={t.a11y.boards.dailyPos} />
              : <div className="w-[150px] aspect-square rounded-[8px] bg-card-soft" />}
          </div>
          <h2 className="h2 !text-[26px] flex-1">{daily ? puzzleTitle(daily) : t.common.loading}</h2>
          <PrimaryButton color="ink" small to="/puzzles/daily">{dailySolved ? t.home.solvedToday : t.home.solve}</PrimaryButton>
        </div>

        <div className="tint-card flex flex-col gap-3" style={{ background: 'var(--cobalt-tint)' }}>
          <span className="label" style={{ color: 'var(--cobalt)' }}>{t.home.learnLabel}</span>
          <CharacterAvatar src={OTTO.avatar} alt={OTTO.name} size={104} style={{ border: '4px solid #fff' }} />
          <h2 className="h2 !text-[26px] flex-1">{next ? t.home.lesson(nextIdx, next.title) : t.home.allLessonsDone}</h2>
          <ProgressBar value={nextProgress} />
          <PrimaryButton color="cobalt" small to={next ? `/learn/course/${next.id}` : '/learn'}>{t.common.continue}</PrimaryButton>
        </div>
      </section>

      <section className="card !py-4 !px-5 flex items-center gap-4 flex-wrap">
        {last && lastChar ? (
          <>
            {lastChar.avatar ? <CharacterAvatar src={lastChar.avatar} size={52} /> : <UserAvatar initial={lastChar.initial} size={52} />}
            <div className="flex-1 min-w-[200px]">
              <div className="font-extrabold text-[19px]">{t.home.lastGame(resultWord(last).verb, lastChar.first)}</div>
              <div className="text-[15px] text-muted">{lastLine(last)}</div>
            </div>
            <SecondaryButton to={`/review/${last.id}`}>{t.home.reviewIt}</SecondaryButton>
          </>
        ) : (
          <>
            <Tico mood="oops" size={56} />
            <div className="flex-1 font-extrabold text-[18px]">{t.home.lastNone}</div>
            <SecondaryButton to="/play?c=pip">{t.home.play}</SecondaryButton>
          </>
        )}
      </section>
    </div>
  );
}

function lastLine(g: import('../lib/types').Game): string {
  if (!g.review) return t.home.notReviewed;
  const acc = (g.playerColor === 'w' ? g.review.accuracy.w : g.review.accuracy.b).toFixed(1);
  const mine = g.review.moves.filter((_, i) => {
    const startsBlack = g.startFen?.split(' ')[1] === 'b';
    const white = startsBlack ? i % 2 === 1 : i % 2 === 0;
    return (white ? 'w' : 'b') === g.playerColor;
  });
  const br = mine.filter((m) => m.rating === 'brilliant').length;
  const gr = mine.filter((m) => m.rating === 'great').length;
  const bl = mine.filter((m) => m.rating === 'blunder').length;
  return t.home.reviewLine(acc, t.home.reviewExtra(br, gr, bl));
}
