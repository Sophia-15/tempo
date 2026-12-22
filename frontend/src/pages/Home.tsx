import { useEffect, useState } from 'react';
import Board from '../components/Board';
import { CharacterAvatar, PrimaryButton, SecondaryButton, Tico, PlayerAvatar } from '../components/ui';
import { IndeterminateBar } from '../components/Loading';
import { characterById, OTTO } from '../content/characters';
import { opponentOf } from '../lib/opponent';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { fetchDailyPuzzle, puzzleStart, puzzleTitle } from '../lib/puzzles';
import { dayCounts, dayKey, liveStreak } from '../lib/streak';
import { recommendedId, resultWord } from '../lib/gameMeta';
import type { Puzzle } from '../lib/types';

function partOfDay(h: number): 'morning' | 'afternoon' | 'evening' {
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
}

export default function Home() {
  const player = useStore((s) => s.player);
  const games = useStore((s) => s.games);
  const attempts = useStore((s) => s.attempts);
  const activity = useStore((s) => s.activity);
  const [daily, setDaily] = useState<Puzzle | null>(null);
  const [dailySolvedRemote, setDailySolvedRemote] = useState(false);
  useEffect(() => {
    fetchDailyPuzzle().then((res) => {
      setDaily(res.puzzle);
      if (res.solved) setDailySolvedRemote(true);
    }).catch(() => {});
  }, []);

  const hour = new Date().getHours();
  const streak = liveStreak(player.streak);
  const todayDone = dayCounts(activity[dayKey()]);
  const remind = hour >= 18 && !todayDone && streak > 0;

  const rec = characterById(recommendedId(player.rapid.value));
  const dailySolved = dailySolvedRemote || (!!daily && attempts.some((a) => a.mode === 'daily' && a.puzzleId === daily.id && a.solved));

  const last = games[0];
  const lastChar = last ? opponentOf(last) : null;

  return (
    <div className="flex flex-col gap-8">
      <section className="home-greeting flex items-center gap-5 min-[900px]:gap-7">
        <Tico mood={remind ? 'time' : 'hi'} size={120} className="max-[600px]:!w-20 max-[600px]:!h-20" />
        <div className="min-w-0">
          <h1 className="h1">{t.home.greeting(partOfDay(hour), player.name || t.common.friend)}</h1>
          <p className="text-[18px] text-ink-2 mt-2">{remind ? t.home.reminder : t.home.streak(streak)}</p>
        </div>
      </section>

      <section className="home-actions grid grid-cols-1 min-[1000px]:grid-cols-3 gap-5">
        <div className="tint-card flex flex-col gap-3 text-white" style={{ background: 'var(--coral)' }}>
          <span className="label">{t.home.playLabel}</span>
          <CharacterAvatar src={rec.avatar} alt={rec.name} size={104} style={{ border: '4px solid #fff' }} />
          <h2 className="h2 !text-[28px]">{rec.name}</h2>
          <p className="text-[16px] flex-1">{t.home.playWhy(rec, player.rapid.value)}</p>
          <PrimaryButton color="white" small to={`/play?c=${rec.id}`}>{t.home.play}</PrimaryButton>
        </div>

        <div className="tint-card flex flex-col gap-3" style={{ background: 'var(--sun-tint)' }}>
          <span className="label" style={{ color: 'var(--sun-text)' }}>{t.home.dailyLabel}</span>
          <div className="w-[150px]">
            {daily ? <Board fen={puzzleStart(daily).fen} orientation={puzzleStart(daily).side === 'w' ? 'white' : 'black'} label={t.a11y.boards.dailyPos} still />
              : <div className="w-[150px] aspect-square rounded-[8px] bg-card/70 border-2 border-line skeleton-pulse" />}
          </div>
          {daily ? (
            <h2 className="h2 !text-[26px] flex-1">{puzzleTitle(daily)}</h2>
          ) : (
            <div className="flex-1 flex flex-col gap-2 justify-center" role="status">
              <span className="text-[16px] font-bold text-ink-2">{t.loading.pages.daily.title}</span>
              <IndeterminateBar color="var(--sun)" className="max-w-[180px]" />
            </div>
          )}
          <PrimaryButton color="ink" small to="/puzzles/daily">{dailySolved ? t.home.solvedToday : t.home.solve}</PrimaryButton>
        </div>

        <div className="tint-card flex flex-col gap-3" style={{ background: 'var(--cobalt-tint)' }}>
          <span className="label" style={{ color: 'var(--cobalt-text)' }}>{t.home.learnLabel}</span>
          <CharacterAvatar src={OTTO.avatar} alt={OTTO.name} size={104} style={{ border: '4px solid #fff' }} />
          <h2 className="h2 !text-[26px]">{t.learn.tools.openings[0]}</h2>
          <p className="text-[16px] text-ink-2 flex-1">{t.learn.tools.openings[1]}</p>
          <PrimaryButton color="cobalt" small to="/learn/openings">{t.common.continue}</PrimaryButton>
        </div>
      </section>

      <section className="card !py-4 !px-5 flex items-center gap-4 flex-wrap">
        {last && lastChar ? (
          <>
            <PlayerAvatar name={lastChar.name} avatar={lastChar.avatar} />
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
  if (!g.review && !g.reviewSummary) return t.home.notReviewed;
  const accObj = g.review?.accuracy ?? g.reviewSummary!.accuracy;
  const acc = (g.playerColor === 'w' ? accObj.w : accObj.b).toFixed(1);
  let br = 0, gr = 0, bl = 0;
  if (g.review) {
    const mine = g.review.moves.filter((_, i) => {
      const startsBlack = g.startFen?.split(' ')[1] === 'b';
      const white = startsBlack ? i % 2 === 1 : i % 2 === 0;
      return (white ? 'w' : 'b') === g.playerColor;
    });
    br = mine.filter((m) => m.rating === 'brilliant').length;
    gr = mine.filter((m) => m.rating === 'great').length;
    bl = mine.filter((m) => m.rating === 'blunder').length;
  } else if (g.reviewSummary) {
    br = g.playerColor === 'w' ? g.reviewSummary.brilliantW : g.reviewSummary.brilliantB;
    gr = g.playerColor === 'w' ? g.reviewSummary.greatW : g.reviewSummary.greatB;
    bl = g.playerColor === 'w' ? g.reviewSummary.blunderW : g.reviewSummary.blunderB;
  }
  return t.home.reviewLine(acc, t.home.reviewExtra(br, gr, bl));
}
