import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight, FileUp } from 'lucide-react';
import Board, { checkSquare, mateSquare } from '../components/Board';
import EvalBar from '../components/EvalBar';
import EvalGraph from '../components/EvalGraph';
import MoveList from '../components/MoveList';
import { Layout } from './Play';
import ImportPgn from '../components/ImportPgn';
import { Card, CharacterAvatar, Chip, UserAvatar, CoachBubble, EvalChip, PlayerBar, PrimaryButton, ProgressBar, RatingIcon, SecondaryButton, Tico } from '../components/ui';
import { opponentOf, meOf } from '../lib/opponent';
import { t } from '../content/strings';
import { locale } from '../lib/i18n';
import { useStore } from '../lib/store';
import { getGame } from '../lib/storage';
import { analyseGame, coachLine, moveNumberLabel, type ReviewMove } from '../lib/classify';
import { RATING_META } from '../lib/ratingMeta';
import type { Game, MoveRating } from '../lib/types';
import { openingName } from '../lib/openingNames';

const MOMENT_KINDS: MoveRating[] = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const COUNT_KINDS: MoveRating[] = ['brilliant', 'great', 'best', 'book', 'mistake', 'blunder'];

export default function Review() {
  const { gameId } = useParams();
  if (!gameId) return <GamePicker />;
  return <GameReview key={gameId} gameId={gameId} />;
}

function GamePicker() {
  const games = useStore((s) => s.games);
  const name = useStore((s) => s.player.name);
  const [importing, setImporting] = useState(false);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className="h1">{t.review.pick}</h1>
        <SecondaryButton onClick={() => setImporting(true)}><FileUp size={20} aria-hidden /> {t.review.import}</SecondaryButton>
      </div>
      {importing && <ImportPgn onClose={() => setImporting(false)} />}
      {games.length === 0 ? (
        <Card className="flex items-center gap-5">
          <Tico mood="oops" size={96} />
          <div className="flex flex-col gap-3 items-start">
            <p className="text-[18px]">{t.review.noGames}</p>
            <div className="flex gap-2 flex-wrap">
              <PrimaryButton small to="/play">{t.home.play}</PrimaryButton>
              <SecondaryButton onClick={() => setImporting(true)}>{t.review.import}</SecondaryButton>
            </div>
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {games.slice(0, 50).map((g) => {
            const c = opponentOf(g);
            const res = resultWord(g);
            const me = g.imported ? (g.playerColor === 'w' ? g.imported.white : g.imported.black) : name || t.common.you;
            return (
              <Link key={g.id} to={`/review/${g.id}`} className="card !p-4 flex items-center gap-4 no-underline text-ink hover:bg-card-soft transition-colors">
                {c.avatar ? <CharacterAvatar src={c.avatar} size={52} /> : <UserAvatar initial={c.initial} size={52} />}
                <div className="flex-1 min-w-0">
                  <div className="font-extrabold text-[18px] truncate">{me} {res.verb} {c.first}</div>
                  <div className="text-[15px] text-muted truncate">
                    {new Date(g.playedAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' })} · {g.imported ? `${t.review.imported} · ` : ''}{(g.opening && openingName(g.opening.name)) ?? (g.imported ? '' : t.play.practice)}
                    {g.review ? ` · ${(g.playerColor === 'w' ? g.review.accuracy.w : g.review.accuracy.b).toFixed(1)} accuracy` : ''}
                  </div>
                </div>
                <Chip bg={res.won ? 'var(--good-tint)' : res.draw || res.open ? 'var(--card-soft)' : 'var(--bad-tint)'}>{g.result}</Chip>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function resultWord(g: Game) {
  const open = g.result === '*';
  const draw = g.result === '1/2-1/2';
  const won = !draw && !open && (g.result === '1-0') === (g.playerColor === 'w');
  return { won, draw, open, verb: open ? t.review.verb.played : draw ? t.review.verb.drew : won ? t.review.verb.beat : t.review.verb.lost };
}

function GameReview({ gameId }: { gameId: string }) {
  const stored = useStore((s) => s.games.find((g) => g.id === gameId));
  const updateGame = useStore((s) => s.updateGame);
  const player = useStore((s) => s.player);
  const [game, setGame] = useState<Game | null | undefined>(stored);
  const [progress, setProgress] = useState(0);
  const [moves, setMoves] = useState<ReviewMove[] | null>((stored?.review?.moves as ReviewMove[] | undefined) ?? null);
  const [accuracy, setAccuracy] = useState(stored?.review?.accuracy ?? null);
  const [mode, setMode] = useState<'summary' | 'step'>('summary');
  const [ply, setPly] = useState(-1);
  const [showBest, setShowBest] = useState(false);

  useEffect(() => {
    if (game === undefined) getGame(gameId).then((g) => setGame(g ?? null));
  }, [game, gameId]);

  useEffect(() => {
    if (!game || moves) return;
    let alive = true;
    analyseGame(game, (p) => alive && setProgress(p)).then(async (r) => {
      if (!alive) return;
      setMoves(r.moves);
      setAccuracy(r.accuracy);
      const g = { ...game, review: { moves: r.moves, accuracy: r.accuracy } } as Game;
      await updateGame(g);
    });
    return () => { alive = false; };
  }, [game, moves, updateGame]);

  const moments = useMemo(() => {
    if (!moves) return [];
    const xs = moves.map((m, i) => (MOMENT_KINDS.includes(m.rating) ? i : -1)).filter((i) => i >= 0);
    if (moves.length && !xs.includes(moves.length - 1)) xs.push(moves.length - 1);
    return xs;
  }, [moves]);

  const mIdx = moments.indexOf(ply);
  const goMoment = (k: number) => { if (moments.length) { setPly(moments[Math.max(0, Math.min(moments.length - 1, k))]); setShowBest(false); setMode('step'); } };
  const nextMoment = () => {
    const k = moments.findIndex((p) => p > ply);
    if (k === -1) { setMode('summary'); setPly(-1); } else goMoment(k);
  };
  const prevMoment = () => {
    const ks = moments.filter((p) => p < ply);
    if (!ks.length) { setMode('summary'); setPly(-1); } else goMoment(moments.indexOf(ks[ks.length - 1]));
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!moves || (e.target as HTMLElement)?.closest?.('input, textarea, [role="application"]')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); mode === 'summary' ? goMoment(0) : nextMoment(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); if (mode === 'step') prevMoment(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  if (game === null) return <Card className="flex items-center gap-4"><Tico mood="oops" size={80} /><p>{t.review.notFound}</p></Card>;
  if (!game) return null;

  const char = opponentOf(game);
  const me = meOf(game, player, t.common.you);
  const pc = game.playerColor;
  const orientation = pc === 'w' ? 'white' : 'black';
  const start = new Chess(game.startFen ?? undefined);
  const startFen = start.fen();
  const res = resultWord(game);

  // Fallback board data before analysis finishes
  const plainMoves = (() => {
    if (moves) return null;
    const c = new Chess();
    c.loadPgn(game.pgn);
    return c.history({ verbose: true });
  })();
  const finalFen = moves ? (moves[moves.length - 1]?.fen ?? startFen) : (plainMoves?.length ? plainMoves[plainMoves.length - 1].after : startFen);

  const cur = moves && ply >= 0 ? moves[ply] : null;
  const boardFen = cur ? (showBest ? cur.fenBefore : cur.fen) : finalFen;
  const lm = cur
    ? (showBest ? null : { from: cur.uci.slice(0, 2), to: cur.uci.slice(2, 4) })
    : moves?.length ? { from: moves[moves.length - 1].uci.slice(0, 2), to: moves[moves.length - 1].uci.slice(2, 4) }
    : plainMoves?.length ? { from: plainMoves[plainMoves.length - 1].from, to: plainMoves[plainMoves.length - 1].to } : null;
  const mate = mateSquare(boardFen);
  const evals = moves ? [0, ...moves.map((m) => m.evalCp)] : [];
  const curEval = cur ? (showBest ? (ply > 0 ? moves![ply - 1].evalCp : 0) : cur.evalCp) : evals[evals.length - 1] ?? 0;
  const resultChip = res.open ? `${t.play.reason.unfinished} · *` : `${res.won ? t.review.resultShort.won : res.draw ? t.review.resultShort.draw : t.review.resultShort.lost} ${t.play.reason[game.endReason]} · ${game.result}`;

  const boardCol = (
    <>
      <PlayerBar avatar={char.avatar} initial={char.initial} name={char.name} rating={char.rating} sub={char.sub}
        right={game.opening && <Chip bg="var(--sun-tint)" className="hidden sm:inline-flex max-w-[240px] truncate">{openingName(game.opening.name)}</Chip>} />
      <div className="flex gap-3">
        <EvalBar cp={curEval} orientation={orientation} />
        <Board fen={boardFen} orientation={orientation} lastMove={lm} mate={mate} check={mate ? null : checkSquare(boardFen)}
          lastMoveRating={cur && !showBest ? cur.rating : null}
          arrows={cur && showBest ? [{ from: cur.bestUci.slice(0, 2), to: cur.bestUci.slice(2, 4), color: 'var(--arrow-best)' }] : []} />
      </div>
      <PlayerBar initial={me.initial} name={me.name} rating={me.rating}
        right={<span className="mono text-[14px] px-3 py-1.5 rounded-[10px] bg-ink text-white">{resultChip}</span>} />
    </>
  );

  if (!moves || !accuracy) {
    return (
      <Layout board={boardCol} panel={
        <div className="card flex flex-col gap-5">
          <CoachBubble tint="var(--cobalt-tint)">{t.review.analysing(Math.round(progress * 100))}</CoachBubble>
          <ProgressBar value={progress} />
        </div>
      } />
    );
  }

  const counts = (col: 'w' | 'b', k: MoveRating) => moves.filter((m) => m.color === col && m.rating === k).length;
  const opp = pc === 'w' ? 'b' : 'w';

  if (mode === 'summary') {
    return (
      <Layout board={boardCol} panel={
        <div className="card flex flex-col gap-5">
          <CoachBubble tint="var(--coral-tint)">{storyLine(game, moves, char.first)}</CoachBubble>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[22px] p-4" style={{ background: 'var(--cobalt-tint)' }}>
              <div className="label" style={{ color: 'var(--cobalt-shadow)' }}>{t.common.you}</div>
              <div className="big-num text-[48px]">{accuracy[pc].toFixed(1)}</div>
              <div className="text-[14px] text-muted">{t.review.accuracy}</div>
            </div>
            <div className="rounded-[22px] p-4 bg-card-soft" style={{ border: '2px solid var(--line)' }}>
              <div className="label text-muted">{char.first}</div>
              <div className="big-num text-[48px]">{moves.some((x) => x.color === opp) ? accuracy[opp].toFixed(1) : 'n/a'}</div>
              <div className="text-[14px] text-muted">{t.review.accuracy}</div>
            </div>
          </div>
          <table className="w-full text-[16px]">
            <caption className="sr-only">Move ratings, you and {char.first}</caption>
            <thead className="sr-only"><tr><th>Rating</th><th>{t.common.you}</th><th>Icon</th><th>{char.first}</th></tr></thead>
            <tbody>
              {COUNT_KINDS.map((k) => {
                const a = counts(pc, k), b = counts(opp, k);
                return (
                  <tr key={k} className="h-[38px]">
                    <th scope="row" className="text-left font-bold">{RATING_META[k].label}</th>
                    <td className="mono text-right w-10 pr-3" style={{ color: a ? 'var(--ink)' : 'var(--muted)', opacity: a ? 1 : 0.6 }}>{a}</td>
                    <td className="w-8"><span style={{ opacity: a || b ? 1 : 0.35 }} className="inline-flex"><RatingIcon rating={k} size={24} /></span></td>
                    <td className="mono text-right w-10" style={{ color: b ? 'var(--ink)' : 'var(--muted)', opacity: b ? 1 : 0.6 }}>{b}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <PrimaryButton color="cobalt" onClick={() => goMoment(0)} disabled={!moments.length}>{t.review.startReview}</PrimaryButton>
        </div>
      } />
    );
  }

  // Step state
  const m = cur!;
  const line = coachLine(m, moveNumberLabel(m.fenBefore), m.color === pc);
  const last = mIdx === moments.length - 1 || moments.findIndex((p) => p > ply) === -1;
  return (
    <Layout board={boardCol} panel={
      <div className="card flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="label text-muted">{mIdx >= 0 ? t.review.moment(mIdx + 1, moments.length) : `${moveNumberLabel(m.fenBefore)}${m.san}`}</span>
          <span className="text-[14px] font-bold text-muted">{m.color === pc ? t.common.you : char.first}</span>
        </div>
        <CoachBubble tint={RATING_META[m.rating].tint}
          header={{ rating: m.rating, title: line.title, chip: <EvalChip cp={m.evalCp} mate={m.mate} /> }}>
          {line.text}
        </CoachBubble>
        <div className="grid grid-cols-2 gap-2.5">
          <SecondaryButton onClick={() => setShowBest((v) => !v)} aria-pressed={showBest} disabled={m.bestUci === m.uci}
            style={showBest ? { borderColor: 'var(--good)', background: 'var(--good-tint)' } : undefined}>
            {showBest ? t.review.hideBest : t.review.showBest}{m.bestUci !== m.uci ? `: ${m.bestSan}` : ''}
          </SecondaryButton>
          <PrimaryButton color="cobalt" small onClick={nextMoment}>{last ? t.review.finish : t.review.next}</PrimaryButton>
        </div>
        <MoveList moves={moves.map((x) => ({ san: x.san, rating: x.rating === 'book' || MOMENT_KINDS.includes(x.rating) || x.rating === 'best' ? x.rating : undefined }))}
          active={ply} onPick={(i) => { setPly(i); setShowBest(false); }} startsBlack={startFen.split(' ')[1] === 'b'} startNumber={Number(startFen.split(' ')[5])} className="h-[180px]" />
        <EvalGraph values={evals} current={ply + 1} onPick={(i) => { if (i > 0) { setPly(i - 1); setShowBest(false); } }} />
        <div className="grid grid-cols-4 gap-2">
          <SecondaryButton aria-label={t.review.summary} title={t.review.summary} onClick={() => { setMode('summary'); setPly(-1); }}><ChevronsLeft aria-hidden /></SecondaryButton>
          <SecondaryButton aria-label={t.review.prev} title={t.review.prev} onClick={prevMoment}><ChevronLeft aria-hidden /></SecondaryButton>
          <SecondaryButton aria-label={t.review.nextM} title={t.review.nextM} onClick={nextMoment} disabled={last}><ChevronRight aria-hidden /></SecondaryButton>
          <SecondaryButton aria-label={t.review.last} title={t.review.last} onClick={() => goMoment(moments.length - 1)}><ChevronsRight aria-hidden /></SecondaryButton>
        </div>
      </div>
    } />
  );
}

function storyLine(g: Game, moves: ReviewMove[], opp: string): string {
  const pc = g.playerColor;
  const { won, draw, open } = resultWord(g);
  const n = Math.ceil(moves.length / 2);
  const mine = moves.filter((m) => m.color === pc);
  const brill = mine.find((m) => m.rating === 'brilliant');
  const blunders = mine.filter((m) => m.rating === 'blunder').length;
  const how = t.play.reason[g.endReason];
  return t.review.story({ open, draw, won, opp, n, how, blunders, brilliant: brill ? `${moveNumberLabel(brill.fenBefore)}${brill.san}` : null });
}
