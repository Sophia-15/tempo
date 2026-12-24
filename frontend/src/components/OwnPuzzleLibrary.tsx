import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { t } from '../content/strings';
import { shortDate } from '../lib/gameMeta';
import { opponentOf } from '../lib/opponent';
import { DAILY, checkmatePuzzle, isDue, leftToday, mixedSet, practiceQueue, puzzleMoveNo, puzzleStart, stateOf, type Found, type PuzzleState } from '../lib/ownPuzzles';
import { keepPuzzle, queueOf, retrySearch, usePuzzleFinder } from '../lib/puzzleFinder';
import { useStore } from '../lib/store';
import { dayKey } from '../lib/streak';
import type { Game, OwnPuzzle } from '../lib/types';
import BackLink from './BackLink';
import Board from './Board';
import { LoadingScreen } from './Loading';
import Pager, { usePage } from './Pager';
import { QueueButton } from './PuzzleQueue';
import { KindLine, OWN_RUN, PuzzleThumb, gameOf, reviewUrl, runState } from './OwnPuzzleBits';
import { Card, Chip, Pill, PlayerAvatar, PrimaryButton, SecondaryButton, Tico, type TicoMood } from './ui';

type Filter = 'all' | 'open' | 'solved';
/** Games per page: each one brings up to three boards. */
const PAGE = 3;
const CHIP: Record<PuzzleState, [string, string]> = {
  new: ['var(--cobalt-tint)', 'var(--cobalt-text)'], solved: ['var(--good-tint)', 'var(--good-text)'],
  tomorrow: ['var(--sun-tint)', 'var(--sun-text)'], again: ['var(--coral-tint)', 'var(--coral-text)'],
};

/** Every puzzle from the player's games, with today's set on top. */
export default function OwnPuzzleLibrary() {
  const finder = usePuzzleFinder();
  const { puzzles: all, failed } = finder;
  const stored = useStore((s) => s.games);
  const [filter, setFilter] = useState<Filter>('all');
  const s = t.ownPuzzles;

  const games = useMemo(() => {
    const by = new Map<string, OwnPuzzle[]>();
    for (const p of all ?? []) if (filter === 'all' || p.solved === (filter === 'solved')) by.set(p.gameId, [...(by.get(p.gameId) ?? []), p]);
    return [...by.values()].map((ps) => ps.sort((a, b) => a.ply - b.ply))
      .sort((a, b) => b[0].playedAt.localeCompare(a[0].playedAt));
  }, [all, filter]);
  const { page, pages, setPage, from, to } = usePage(games.length, PAGE);

  if (!all && !failed) return <LoadingScreen title={t.loading.puzzlesTitle} sub={t.loading.puzzlesSub} accent="coral" />;
  const { now, next } = queueOf(finder);
  const queued = next.length + (now ? 1 : 0);
  const searching = !failed && queued > 0;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 -ml-3">
            <BackLink to="/puzzles" label={t.puzzles.title} />
            <h1 className="h1">{s.title}</h1>
          </div>
          <QueueButton count={queued} />
        </div>
        <p className="text-ink-2">{s.intro}</p>
      </header>
      {failed && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <p role="alert" className="font-bold text-[var(--bad-text)]">{all ? s.interrupted : s.failed}</p>
          <SecondaryButton onClick={retrySearch}>{s.retry}</SecondaryButton>
        </Card>
      )}
      {all && (all.length ? <Today all={all} /> : <Empty searching={searching} games={stored} failed={failed} />)}
      {!!all?.length && (
        <>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={s.filterLabel}>
            {(['all', 'open', 'solved'] as const).map((f) => (
              <Pill key={f} on={filter === f} onClick={() => { setFilter(f); setPage(1); }}>{s.filters[f]}</Pill>
            ))}
            {searching && (
              <span role="status" className="flex items-center gap-2 text-[15px] text-muted sm:ml-auto">
                <LoaderCircle size={18} className="motion-safe:animate-spin shrink-0" aria-hidden />{s.searching}
              </span>
            )}
          </div>
          {!games.length && filter !== 'all' && <p className="text-muted">{s.noMatch[filter]}</p>}
          {games.slice(from, to).map((ps) => <GameCard key={ps[0].gameId} puzzles={ps} />)}
          <Pager page={page} pages={pages} onPage={setPage} />
          <p className="text-[16px] text-muted">
            {s.older} <Link to="/review" className="ml-2 font-extrabold text-[var(--cobalt-text)] no-underline hover:underline">{s.pickGame}</Link>
          </p>
        </>
      )}
    </div>
  );
}

function Hero({ mood, title, sub, children }: { mood: TicoMood; title: string; sub: string; children?: ReactNode }) {
  return (
    <Card className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
      <Tico mood={mood} size={96} />
      <div role="status" className="flex-1 min-w-0">
        <h2 className="h2 !text-[28px]">{title}</h2>
        <p className="text-ink-2 mt-1">{sub}</p>
      </div>
      {children}
    </Card>
  );
}

/** What to solve now: one game's new puzzles, or a small set from several games so an import never piles up. */
function Today({ all }: { all: OwnPuzzle[] }) {
  const s = t.ownPuzzles;
  const start = (set: OwnPuzzle[], label: string) => (
    <PrimaryButton color="coral" to={OWN_RUN} state={runState(set, OWN_RUN)} className="self-start sm:self-center">{label}</PrimaryButton>
  );
  const due = all.filter(isDue);
  if (!due.length) {
    return all.every((p) => p.solved)
      ? <Hero mood="cheer" title={s.allSolved} sub={s.allSolvedSub}>{start(mixedAgain(all), s.again)}</Hero>
      : <Hero mood="cheer" title={s.comeBack} sub={s.comeBackSub} />;
  }
  if (due.every((p) => p.gameId === due[0].gameId)) {
    const date = dayKey(new Date(due[0].playedAt)) === dayKey() ? s.today : shortDate(due[0].playedAt);
    return <Hero mood="cheer" title={s.fresh(due.length)} sub={s.fromGame(gameOf(due[0]).name, date)}>{start(practiceQueue(due), s.solveThem(due.length))}</Hero>;
  }
  const left = leftToday(all);
  const set = mixedSet(all, left || DAILY);
  return left
    ? <Hero mood="cheer" title={s.forToday(set.length)} sub={s.mix}>{start(set, t.common.start)}</Hero>
    : <Hero mood="cheer" title={s.todayDone} sub={s.todayDoneSub(due.length)}>{start(set, s.solveMore(set.length))}</Hero>;
}

/** All solved: the ones seen longest ago. */
const mixedAgain = (all: OwnPuzzle[]) => [...all].sort((a, b) => (a.lastAttemptAt ?? '').localeCompare(b.lastAttemptAt ?? '')).slice(0, DAILY);

function GameCard({ puzzles }: { puzzles: OwnPuzzle[] }) {
  const s = t.ownPuzzles;
  const game = gameOf(puzzles[0]);
  return (
    <Card className="flex flex-col gap-3.5 !p-4 sm:!p-5">
      <div className="flex items-center gap-3.5">
        <PlayerAvatar name={game.name} avatar={game.avatar} size={48} colorful />
        <div className="flex-1 min-w-0">
          <h2 className="!font-[inherit] !font-extrabold text-[18px] leading-tight break-words" style={{ fontFamily: 'inherit' }}>{game.title}</h2>
          <p className="text-[15px] text-muted">{game.sub}</p>
        </div>
        <SecondaryButton to={reviewUrl(puzzles[0].gameId)}>{s.review}</SecondaryButton>
      </div>
      <ul className="own-tiles">
        {puzzles.map((p) => {
          const state = stateOf(p);
          return (
            <li key={p.id}>
              <Link to={OWN_RUN} state={runState([p], OWN_RUN)} className="own-tile">
                <span className="own-tile-board"><PuzzleThumb puzzle={p} /></span>
                <span className="flex-1 min-w-0">
                  <span className="flex flex-wrap items-center justify-between gap-x-2">
                    <span className="font-extrabold text-[18px]">{s.move(puzzleMoveNo(p))}</span>
                    <Chip bg={CHIP[state][0]} fg={CHIP[state][1]}>{s.state[state]}</Chip>
                  </span>
                  <KindLine puzzle={p} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Empty({ searching, games, failed }: { searching: boolean; games: Game[]; failed: boolean }) {
  const s = t.ownPuzzles;
  const last = useMemo(() => [...games].sort((a, b) => b.playedAt.localeCompare(a.playedAt))[0], [games]);
  const mate = useMemo(() => (last ? checkmatePuzzle(last) : null), [last]);
  if (searching) return <Hero mood="think" title={s.lookingFirst} sub={s.lookingFirstSub} />;
  if (failed) return null;
  if (last && mate) return <KeepCheckmate game={last} mate={mate} />;
  return games.length
    ? <Hero mood="think" title={s.noneAtAll} sub={s.noneAtAllSub}><SecondaryButton to="/review" className="self-start sm:self-center">{s.pickGame}</SecondaryButton></Hero>
    : <Hero mood="hi" title={s.empty} sub={s.emptySub}><PrimaryButton to="/play" className="self-start sm:self-center">{s.playGame}</PrimaryButton></Hero>;
}

function KeepCheckmate({ game, mate }: { game: Game; mate: Found }) {
  const s = t.ownPuzzles;
  const navigate = useNavigate();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const opponent = opponentOf(game);
  const start = useMemo(() => puzzleStart(mate), [mate]);
  const keep = async () => {
    setState('busy');
    try {
      const puzzles = await keepPuzzle(game, mate);
      navigate(OWN_RUN, { state: runState(puzzles, OWN_RUN) });
    } catch { setState('failed'); }
  };
  return (
    <Card className="flex flex-col sm:flex-row sm:items-center gap-6 sm:gap-8">
      <div className="w-full max-w-[280px] shrink-0">
        <Board fen={start.fen} lastMove={start.lastMove} orientation={game.playerColor === 'w' ? 'white' : 'black'} label={t.a11y.boards.puzzle} still />
      </div>
      <div className="flex flex-col gap-2 min-w-0 max-w-[480px]">
        <div className="flex items-center gap-2.5 text-muted">
          <PlayerAvatar name={opponent.first} avatar={opponent.avatar} size={40} colorful />
          <span>{s.wonIn(opponent.first, Math.floor(mate.ply / 2) + 1)}</span>
        </div>
        <h2 className="h2 !text-[28px]">{s.keepTitle}</h2>
        <p className="text-ink-2">{s.keepText}</p>
        <div className="flex flex-wrap gap-3 mt-3">
          <PrimaryButton onClick={() => { void keep(); }} disabled={state === 'busy'}>{s.keep}</PrimaryButton>
          <SecondaryButton to="/review">{s.pickAnother}</SecondaryButton>
        </div>
        {state === 'failed' && <p role="alert" className="font-bold text-[var(--bad-text)]">{s.changeFailed}</p>}
      </div>
    </Card>
  );
}
