import { useMemo, useState } from 'react';
import { ListOrdered, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { t } from '../content/strings';
import { formatName, gameTitle, shortDate, sourceKey, sourceName } from '../lib/gameMeta';
import { opponentOf } from '../lib/opponent';
import { cancelChecks, queueOf, retrySearch, usePuzzleFinder } from '../lib/puzzleFinder';
import { useStore } from '../lib/store';
import type { Game } from '../lib/types';
import BackLink from './BackLink';
import { IndeterminateBar, LoadingScreen } from './Loading';
import { OWN_RUN, QUEUE } from './OwnPuzzleBits';
import Pager, { usePage } from './Pager';
import { Card, PlayerAvatar, ProgressBar, SecondaryButton, Tico } from './ui';

const PAGE = 10;

/** The way into the queue, with how many games are in it. */
export function QueueButton({ count }: { count: number }) {
  const s = t.ownPuzzles.queue;
  return (
    <SecondaryButton to={QUEUE}>
      <ListOrdered size={20} aria-hidden /> {count ? s.openN(count) : s.open}
    </SecondaryButton>
  );
}

/** The game being checked for puzzles and the ones after it, each of which can be cancelled. */
export default function PuzzleQueue() {
  const finder = usePuzzleFinder();
  const games = useStore((st) => st.games);
  const [params] = useSearchParams();
  const [cancelled, setCancelled] = useState<{ n: number; undo: () => void } | null>(null);
  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const { now, next } = queueOf(finder);
  const { page, pages, setPage, from, to } = usePage(next.length, PAGE);
  const s = t.ownPuzzles, q = s.queue;
  const back = params.get('from') === 'review' ? { to: '/review', label: t.nav.review } : { to: OWN_RUN, label: s.title };

  if (!finder.puzzles && !finder.failed) return <LoadingScreen title={t.loading.puzzlesTitle} sub={t.loading.puzzlesSub} accent="coral" />;
  const cancel = (ids: string[]) => setCancelled({ n: ids.length, undo: cancelChecks(ids) });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-1 -ml-3">
          <BackLink to={back.to} label={back.label} />
          <h1 className="h1">{q.title}</h1>
        </div>
        <p className="text-ink-2">{q.intro}</p>
      </header>
      {finder.failed && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <p role="alert" className="font-bold text-[var(--bad-text)]">{finder.puzzles ? s.interrupted : s.failed}</p>
          <SecondaryButton onClick={retrySearch}>{s.retry}</SecondaryButton>
        </Card>
      )}
      {cancelled && (
        <Card className="flex flex-wrap items-center justify-between gap-3 !py-3">
          <p role="status">{q.cancelled(cancelled.n)}</p>
          <SecondaryButton onClick={() => { cancelled.undo(); setCancelled(null); }}>{s.undo}</SecondaryButton>
        </Card>
      )}
      {now && (
        <section className="flex flex-col gap-3">
          <h2 className="h2">{q.now}</h2>
          <Row game={byId.get(now)} progress={finder.current?.progress ?? 0} onCancel={() => cancel([now])} />
        </section>
      )}
      {next.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="h2">{q.next(next.length)}</h2>
            <SecondaryButton onClick={() => cancel(now ? [now, ...next] : next)}>{q.cancelAll}</SecondaryButton>
          </div>
          {next.slice(from, to).map((id) => <Row key={id} game={byId.get(id)} onCancel={() => cancel([id])} />)}
          <Pager page={page} pages={pages} onPage={setPage} />
        </section>
      )}
      {!now && !next.length && !finder.failed && (
        <Card className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
          <Tico mood="hi" size={96} />
          <div className="flex-1 min-w-0">
            <h2 className="h2 !text-[28px]">{q.empty}</h2>
            <p className="text-ink-2 mt-1">{q.emptySub}</p>
          </div>
          <SecondaryButton to="/review" className="self-start sm:self-center">{s.pickGame}</SecondaryButton>
        </Card>
      )}
    </div>
  );
}

/** With `progress`, the game being checked. A game too old for the loaded list has no details to show. */
function Row({ game: g, progress, onCancel }: { game?: Game; progress?: number; onCancel: () => void }) {
  const q = t.ownPuzzles.queue;
  const opponent = g && opponentOf(g);
  const title = g && opponent ? gameTitle(opponent.first, g.result, g.playerColor) : q.olderGame;
  return (
    <Card className="flex items-center gap-3.5 !py-3.5 !px-4 sm:!px-5">
      {opponent && <PlayerAvatar name={opponent.name} avatar={opponent.avatar} size={48} colorful />}
      <div className="flex-1 min-w-0">
        <p className="font-extrabold text-[18px] leading-tight break-words">{title}</p>
        {g && <p className="text-[15px] text-muted">{[sourceName(sourceKey(g)), formatName(g.imported?.timeClass), shortDate(g.playedAt)].filter(Boolean).join(' · ')}</p>}
        {progress !== undefined && (
          <div className="mt-2.5">{progress > 0 ? <ProgressBar value={progress} color="var(--coral)" /> : <IndeterminateBar color="var(--coral)" />}</div>
        )}
      </div>
      <SecondaryButton className="shrink-0 !px-3.5" onClick={onCancel} aria-label={q.cancelGame(title)}>
        <X size={20} aria-hidden /><span className="hidden sm:inline">{q.cancel}</span>
      </SecondaryButton>
    </Card>
  );
}
