import BackLink from '../components/BackLink';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight, FileUp, Info, Pause, Play as PlayIcon, Puzzle } from 'lucide-react';
import Board, { useBoardDrawing, checkSquare, mateSquare, stalemateSquare } from '../components/Board';
import RatingBadge from '../components/RatingBadge';
import EvalBar from '../components/EvalBar';
import EvalGraph from '../components/EvalGraph';
import MoveList from '../components/MoveList';
import { Layout } from './Play';
import { resultWord } from '../lib/gameMeta';
import ImportGames from '../components/ImportGames';
import Select from '../components/Select';
import { Card, Chip, PlayerAvatar, CoachBubble, EvalChip, PlayerBar, PrimaryButton, ProgressBar, SecondaryButton, Tico } from '../components/ui';
import { EngineLoader, IndeterminateBar, LoadingScreen, useEngineStatus } from '../components/Loading';
import { opponentOf, meOf } from '../lib/opponent';
import { t } from '../content/strings';
import { lang, locale } from '../lib/i18n';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { getGame } from '../lib/storage';
import { apiFetch } from '../lib/api';
import { analyseGame, coachLine, gamePerformance, moveNumberLabel, REVIEW_DEPTH, type ReviewMove } from '../lib/classify';
import { ENGINE_NAME, engine } from '../lib/engine';
import { useGamePuzzles, type GamePuzzles } from '../lib/ownPuzzles';
import { RATING_META } from '../lib/ratingMeta';
import { playMoveSound } from '../lib/sound';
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
  const player = useStore((s) => s.player);
  const [importing, setImporting] = useState(false);
  const [filters, setFilters] = useState<string[]>([]);
  const [limit, setLimit] = useState(50);
  const pt = lang === 'pt';
  const source = (g: Game) => !g.imported ? 'Tempo' : g.imported.source === 'chesscom' ? 'Chess.com' : g.imported.source === 'lichess' ? 'Lichess' : 'PGN';
  const labels = pt ? ['Todas as fontes', 'Todos os ritmos', 'Todos os resultados', 'Ambas as cores']
    : ['All sources', 'All formats', 'All results', 'Both colors'];
  const outcomes = pt ? ['Vitória', 'Derrota', 'Empate', 'Em andamento'] : ['Win', 'Loss', 'Draw', 'Unfinished'];
  const options = [['Tempo', 'Chess.com', 'Lichess', 'PGN'], [...new Set(games.map(g => g.imported?.timeClass ?? g.timeControl ?? '—'))],
    outcomes, [t.common.white, t.common.black]];
  const filtered = games.filter(g => {
    const r = resultWord(g);
    const values = [source(g), g.imported?.timeClass ?? g.timeControl ?? '—',
      outcomes[r.open ? 3 : r.draw ? 2 : r.won ? 0 : 1], g.playerColor === 'w' ? t.common.white : t.common.black];
    return values.every((value, i) => !filters[i] || filters[i] === value);
  });
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className="h1">{t.review.pick}</h1>
        <div className="flex gap-2 items-start flex-wrap">
          <PrimaryButton small color="cobalt" onClick={() => setImporting(true)}><FileUp size={20} aria-hidden /> {t.review.import}</PrimaryButton>
        </div>
      </div>
      <ImportGames open={importing} setOpen={setImporting} onImported={() => { setFilters([]); setLimit(50); }} />
      {games.length === 0 ? (
        <Card className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
          <Tico mood="oops" size={96} />
          <div className="flex flex-col gap-3 items-center sm:items-start">
            <p className="text-[18px]">{t.review.noGames}</p>
            <SecondaryButton to="/play">{t.home.play}</SecondaryButton>
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {labels.map((label, i) => <Select key={label} label={label} value={filters[i] ?? ''}
              options={[{ value: '', label }, ...options[i].map(value => ({ value, label: value }))]}
              onChange={value => { const next = [...filters]; next[i] = value; setFilters(next); setLimit(50); }} />)}
          </div>
          {!filtered.length && <p>{pt ? 'Nenhuma partida com esses filtros.' : 'No games match these filters.'}</p>}
          {!!filtered.length && <div className="card !p-0 divide-y divide-line overflow-hidden">
            {filtered.slice(0, limit).map((g) => {
              const c = opponentOf(g);
              const res = resultWord(g);
              const me = meOf(g, player, t.common.you);
              return (
                <Link key={g.id} to={`/review/${g.id}`} className="p-4 flex items-center gap-3 no-underline text-ink hover:bg-card-soft transition-colors">
                  <PlayerAvatar name={c.name} avatar={c.avatar} />
                  <div className="flex-1 min-w-0">
                    <div className="font-extrabold text-[17px] break-words">{me.name} <span className="text-muted num">({me.rating ?? '—'})</span> {res.verb} {c.first} <span className="text-muted num">({c.rating ?? '—'})</span></div>
                    <div className="text-[14px] text-muted">
                      <span className="font-bold">{source(g)}</span> · {[new Date(g.playedAt).toLocaleDateString(locale),
                        g.playerColor === 'w' ? t.common.white : t.common.black, g.imported?.timeClass ?? g.timeControl,
                        g.opening && openingName(g.opening.name), (g.review?.accuracy ?? g.reviewSummary?.accuracy) && (g.review?.accuracy ?? g.reviewSummary!.accuracy)[g.playerColor].toFixed(1) + ' ' + t.review.accuracy,
                      ].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  {g.endReason === 'stalemate'
                    ? <Chip bg="var(--sun-tint)" fg="var(--sun-text)">{t.play.stalemateLabel} · {g.result}</Chip>
                    : <Chip bg={res.won ? 'var(--good-tint)' : res.draw || res.open ? 'var(--card-soft)' : 'var(--bad-tint)'}>{g.result}</Chip>}
                </Link>
              );
            })}
          </div>}
          {filtered.length > limit && <SecondaryButton onClick={() => setLimit(limit + 50)}>{pt ? 'Mostrar mais' : 'Show more'}</SecondaryButton>}
        </div>
      )}
    </div>
  );
}

function GameReview({ gameId }: { gameId: string }) {
  const stored = useStore((s) => s.games.find((g) => g.id === gameId));
  const storeMode = useStore((s) => s.mode);
  const updateGame = useStore((s) => s.updateGame);
  const player = useStore((s) => s.player);
  const userAvatar = useAuth((s) => (s.status === 'authenticated' ? s.user?.avatarUrl || undefined : undefined));
  const needsRemoteDetail = storeMode === 'remote' && (!stored || (!stored.review && !!stored.reviewSummary));
  const [game, setGame] = useState<Game | null | undefined>(needsRemoteDetail ? undefined : stored);
  const [progress, setProgress] = useState(0);
  const [moves, setMoves] = useState<ReviewMove[] | null>((stored?.review?.moves as ReviewMove[] | undefined) ?? null);
  const [accuracy, setAccuracy] = useState(stored?.review?.accuracy ?? null);
  // A puzzle links back to its moment in the game with ?ply=.
  const [params] = useSearchParams();
  const startPly = Number(params.get('ply') ?? -1);
  const [mode, setMode] = useState<'summary' | 'step'>(startPly >= 0 ? 'step' : 'summary');
  const [ply, setPly] = useState(startPly >= 0 ? startPly : -1);
  const [showRatingInfo, setShowRatingInfo] = useState(false);
  const [showBest, setShowBest] = useState(false);
  const [playing, setPlaying] = useState(false);
  const { drawing, pencil } = useBoardDrawing(() => setPlaying(false));
  const [pauseOnMoments, setPauseOnMoments] = useState(true);
  const engineStatus = useEngineStatus(engine);

  useEffect(() => {
    if (game !== undefined) return;
    if (storeMode === 'remote') {
      apiFetch<Game>(`/games/${encodeURIComponent(gameId)}`)
        .then((g) => {
          setGame(g);
          if (g.review) {
            setMoves(g.review.moves as ReviewMove[]);
            setAccuracy(g.review.accuracy);
          }
        })
        .catch(() => setGame(stored ?? null));
    } else {
      getGame(gameId).then((g) => setGame(g ?? null));
    }
  }, [game, gameId, storeMode, stored]);

  useEffect(() => {
    if (!game || moves) return;
    let alive = true;
    analyseGame(game, (p) => alive && setProgress(p)).then(async (r) => {
      if (!alive) return;
      setMoves(r.moves);
      setAccuracy(r.accuracy);
      const g = { ...game, review: { moves: r.moves, accuracy: r.accuracy, engine: ENGINE_NAME, targetDepth: REVIEW_DEPTH } } as Game;
      await updateGame(g);
    });
    return () => { alive = false; };
  }, [game, moves, updateGame]);

  const puzzles = useGamePuzzles(game, moves);

  const momentSet = useMemo(() => {
    if (!moves) return new Set<number>();
    const s = new Set<number>();
    moves.forEach((m, i) => { if (MOMENT_KINDS.includes(m.rating)) s.add(i); });
    if (moves.length) s.add(moves.length - 1);
    return s;
  }, [moves]);

  const stepTo = (i: number, opts?: { playSound?: boolean; keepPlaying?: boolean }) => {
    if (!moves?.length) return;
    const clamped = Math.max(-1, Math.min(moves.length - 1, i));
    setPly(clamped);
    setShowBest(false);
    setMode('step');
    if (!opts?.keepPlaying) setPlaying(false);
    if (opts?.playSound && clamped >= 0) soundFor(moves[clamped]);
  };

  const togglePlay = () => {
    if (!moves?.length) return;
    if (playing) { setPlaying(false); return; }
    if (mode === 'summary' || ply >= moves.length - 1) {
      stepTo(-1, { keepPlaying: true });
      setPlaying(true);
      return;
    }
    const next = ply + 1;
    stepTo(next, { playSound: true, keepPlaying: true });
    setPlaying(next < moves.length - 1 && !(pauseOnMoments && momentSet.has(next)));
  };

  useEffect(() => {
    if (!playing || !moves || mode !== 'step') return;
    if (ply >= moves.length - 1) { setPlaying(false); return; }
    const id = window.setTimeout(() => {
      const next = ply + 1;
      if (next >= moves.length) { setPlaying(false); return; }
      setPly(next);
      setShowBest(false);
      soundFor(moves[next]);
      if (next >= moves.length - 1 || (pauseOnMoments && momentSet.has(next))) {
        setPlaying(false);
      }
    }, 650);
    return () => window.clearTimeout(id);
  }, [playing, ply, moves, mode, pauseOnMoments, momentSet]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (!moves?.length || target?.closest?.('input, textarea')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (mode === 'summary') stepTo(-1);
        else if (ply < moves.length - 1) stepTo(ply + 1, { playSound: true });
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (mode === 'step' && ply >= 0) stepTo(ply - 1);
      }
      if (e.key === ' ' && !target?.closest?.('button')) {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  if (game === null) return <Card className="flex items-center gap-4"><Tico mood="oops" size={80} /><p>{t.review.notFound}</p><BackLink to="/review" label={t.nav.review} /></Card>;
  if (!game) return <LoadingScreen title={t.loading.pages.review.title} sub={t.loading.pages.review.sub} accent="cobalt" />;

  const char = opponentOf(game);
  const me = meOf(game, player, t.common.you);
  const pc = game.playerColor;
  const orientation = pc === 'w' ? 'white' : 'black';
  const startFen = moves?.[0]?.fenBefore ?? new Chess(game.startFen).fen();
  const res = resultWord(game);

  // Fallback board data before analysis finishes
  const plainMoves = (() => {
    if (moves) return null;
    const c = new Chess();
    c.loadPgn(game.pgn);
    return c.history({ verbose: true });
  })();
  // The summary shows the outcome. In step mode, -1 is the position before the first move.
  const cur = moves?.[ply];
  const displayed = mode === 'summary' ? moves?.at(-1) : cur;
  const last = plainMoves?.at(-1);
  const boardFen = displayed ? (showBest ? displayed.fenBefore : displayed.fen) : last?.after ?? startFen;
  const lm = displayed
    ? (showBest ? null : { from: displayed.uci.slice(0, 2), to: displayed.uci.slice(2, 4) })
    : last ? { from: last.from, to: last.to } : null;
  const mate = mateSquare(boardFen);
  const stalemate = mate ? null : stalemateSquare(boardFen);
  const evals = moves ? [0, ...moves.map((m) => m.evalCp)] : [];
  const curEval = showBest ? evals[ply] : displayed?.evalCp ?? 0;
  const isStalemate = game.endReason === 'stalemate';
  const resultChip = res.open ? `${t.play.reason.unfinished} · *`
    : isStalemate ? `${t.play.stalemateLabel} (${t.review.resultShort.draw}) · ${game.result}`
    : `${res.won ? t.review.resultShort.won : res.draw ? t.review.resultShort.draw : t.review.resultShort.lost} ${t.play.reason[game.endReason]} · ${game.result}`;

  const boardCol = (
    <>
      <PlayerBar avatar={char.avatar} name={char.name} rating={char.rating ?? '—'} sub={char.sub}
        right={game.opening && <Chip bg="var(--sun-tint)" className="max-sm:!hidden min-w-0">
          <span className="truncate" title={openingName(game.opening.name)}>{openingName(game.opening.name)}</span>
        </Chip>} />
      <div className="board-row flex gap-3">
        <EvalBar cp={curEval} orientation={orientation} />
        <Board drawing={drawing} fen={boardFen} orientation={orientation} lastMove={lm} mate={mate} stalemate={stalemate} check={mate ? null : checkSquare(boardFen)}
          lastMoveRating={cur && !showBest ? cur.rating : null}
          arrows={cur && showBest ? [{ from: cur.bestUci.slice(0, 2), to: cur.bestUci.slice(2, 4), color: 'var(--arrow-best)' }] : []} />
      </div>
      <PlayerBar avatar={!game.imported || game.imported.source === 'chesscom' || game.imported.source === 'lichess' ? userAvatar : undefined} name={me.name} rating={me.rating ?? '—'}
        right={<>
          {pencil}
          <span title={resultChip} className={`num text-[14px] px-3 py-1.5 rounded-[6px] ${isStalemate ? '' : 'bg-ink text-on-ink'}`}
            style={isStalemate ? { background: 'var(--sun)', color: '#221C18' } : undefined}>
            <span className="hidden sm:inline">{resultChip}</span>
            <span className="sm:hidden">{game.result}</span>
          </span>
        </>} />
    </>
  );

  const reviewHeader = (
    <header className="flex items-center gap-2 -ml-3">
      <BackLink to="/review" label={t.nav.review} />
      <h1 className="h2 flex-1">{moves && accuracy ? t.review.summary : t.nav.review}</h1>
      {game.imported?.externalUrl && <a href={game.imported.externalUrl} target="_blank" rel="noopener noreferrer"
        className="text-sm text-muted font-bold hover:underline">
        {game.imported.source === 'lichess' || game.imported.externalUrl.startsWith('https://lichess.org/') ? 'Lichess' : 'Chess.com'} ↗
      </a>}
    </header>
  );

  if (!moves || !accuracy) {
    const startingEngine = engineStatus === 'loading' || (progress === 0 && engineStatus !== 'ready');
    return (
      <Layout board={boardCol} panel={
        <Card className="review-panel review-loading flex flex-col gap-3 !p-4">
          {reviewHeader}
          {startingEngine ? (
            <EngineLoader accent="cobalt" />
          ) : (
            <>
              <CoachBubble size={42} tint="var(--cobalt-tint)">{t.review.analysing}</CoachBubble>
              <div className="flex items-center gap-3">
                {progress > 0 ? (
                  <>
                    <ProgressBar value={progress} color="var(--cobalt)" className="flex-1" />
                    <span className="num text-sm">{Math.round(progress * 100)}%</span>
                  </>
                ) : (
                  <IndeterminateBar color="var(--cobalt)" className="flex-1" />
                )}
              </div>
            </>
          )}
          <p className="text-sm font-bold text-muted">{ENGINE_NAME} · {t.analysis.targetDepth} {REVIEW_DEPTH}</p>
        </Card>
      } />
    );
  }

  const counts = (col: 'w' | 'b', k: MoveRating) => moves.filter((m) => m.color === col && m.rating === k).length;
  const opp: 'w' | 'b' = pc === 'w' ? 'b' : 'w';

  if (mode === 'summary') {
    const estimates = [gamePerformance(moves, pc), gamePerformance(moves, opp)];
    const hasEstimate = estimates.some(value => value !== null);
    return (
      <Layout board={boardCol} panel={
        <Card className="review-panel flex flex-col gap-3 !p-4">
          {reviewHeader}
          <CoachBubble size={42} tint="var(--cobalt-tint)">{storyLine(game, moves, char.first)}</CoachBubble>
          <table className="w-full table-fixed">
            <caption className="sr-only">{t.review.breakdown}</caption>
            <thead>
              <tr className="text-sm text-muted">
                <th className="w-[42%]" />
                <th className="text-right">{t.common.you}</th>
                <th className="text-right" title={char.first}>{t.a11y.opponent}</th>
              </tr>
            </thead>
            <tbody className="border-b-2 border-line">
              <tr>
                <th scope="row" className="text-left capitalize py-1">{t.review.accuracy}</th>
                {([pc, opp] as const).map(side => (
                  <td key={side} className="num text-right text-[23px] py-1" style={{ color: side === pc ? 'var(--cobalt-text)' : undefined }}>
                    {moves.some(x => x.color === side) ? accuracy[side].toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              {hasEstimate && (
                <tr className="text-muted text-[15px]">
                  <th scope="row" className="text-left">
                    <button type="button" aria-expanded={showRatingInfo} aria-controls="rating-info"
                      onClick={() => setShowRatingInfo(open => !open)}
                      className="flex items-center gap-1.5 min-h-10 text-left leading-tight cursor-pointer hover:text-ink">
                      {t.review.performance}
                      <Info size={16} aria-hidden className="shrink-0" />
                    </button>
                  </th>
                  {estimates.map((estimate, i) => (
                    <td key={i} className="text-right font-bold tabular-nums">{estimate === null ? '—' : `≈${estimate}`}</td>
                  ))}
                </tr>
              )}
              <tr id="rating-info" hidden={!hasEstimate || !showRatingInfo}>
                <td colSpan={3} className="pb-3">
                  <p className="rounded-lg bg-card-soft p-3 text-sm text-ink-2">{t.review.performanceHint}</p>
                </td>
              </tr>
            </tbody>
            <tbody>
              {COUNT_KINDS.map(k => {
                const a = counts(pc, k), b = counts(opp, k);
                if (!a && !b) return null;
                return (
                  <tr key={k} className="h-9">
                    <th scope="row" className="text-left font-bold text-[15px]">
                      <span className="flex gap-2 items-center"><RatingBadge rating={k} size={20} />{RATING_META[k].label}</span>
                    </th>
                    <td className="num text-right">{a || '—'}</td>
                    <td className="num text-right">{b || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {game.review?.engine && <p className="text-sm text-muted">{game.review.engine} · {t.analysis.targetDepth} {game.review.targetDepth}</p>}
          <PuzzlesFromGame state={puzzles} gameId={game.id} />
          <PrimaryButton color="cobalt" small onClick={() => stepTo(-1)} disabled={!moves.length}>{t.review.startReview}</PrimaryButton>
        </Card>
      } />
    );
  }

  // Step state
  const m = cur;
  const line = m && coachLine(m, moveNumberLabel(m.fenBefore), m.color === pc);
  const atStart = ply < 0;
  const atEnd = ply >= moves.length - 1;
  return (
    <Layout board={boardCol} panel={
      <Card className="review-panel flex flex-col gap-3 !p-4">
        <div className="flex items-center justify-between gap-2 text-sm font-bold">
          <span className="truncate tabular-nums">{m ? <>{t.review.moveOf(ply + 1, moves.length)} · {m.color === pc ? t.common.you : char.first}</> : t.review.startPosition}</span>
          <button type="button" onClick={() => { setPlaying(false); setMode('summary'); setPly(-1); setShowBest(false); }}
            className="cursor-pointer hover:underline text-[var(--cobalt-text)]">
            {atEnd ? t.review.finish : t.review.summary}
          </button>
        </div>
        <CoachBubble className="review-coach" size={48} tint={m ? RATING_META[m.rating].tint : 'var(--cobalt-tint)'}
          header={m && line ? { rating: m.rating, title: line.title } : undefined}>
          <div key={ply} className="h-full overflow-y-auto">{line?.text ?? t.review.startHint}</div>
        </CoachBubble>
        <div className="flex items-center justify-between gap-2 h-9">
          {m && <>
            <button type="button" className="text-[15px] font-bold enabled:underline enabled:cursor-pointer disabled:text-muted truncate"
              disabled={m.bestUci === m.uci} onClick={() => { setPlaying(false); setShowBest(v => !v); }} aria-pressed={showBest}>
              {m.bestUci === m.uci ? RATING_META.best.label : showBest ? t.review.hideBest : t.review.showBest} · {m.bestSan}
            </button>
            <EvalChip cp={m.evalCp} mate={m.mate} />
          </>}
        </div>
        <MoveList moves={moves} active={ply} onPick={stepTo} startsBlack={startFen.split(' ')[1] === 'b'}
          startNumber={Number(startFen.split(' ')[5])} className="review-moves h-44" />
        <EvalGraph values={evals} current={ply + 1} onPick={i => stepTo(i - 1)} />
        <div className="grid grid-cols-5 gap-2">
          <SecondaryButton className="!px-0" aria-label={t.review.startPosition} title={t.review.startPosition} disabled={atStart} onClick={() => stepTo(-1)}><ChevronsLeft aria-hidden /></SecondaryButton>
          <SecondaryButton className="!px-0" aria-label={t.review.prevMove} title={t.review.prevMove} disabled={atStart} onClick={() => stepTo(ply - 1)}><ChevronLeft aria-hidden /></SecondaryButton>
          <PrimaryButton small color="cobalt" className="!px-0" aria-label={playing ? t.review.pause : t.review.play} title={playing ? t.review.pause : t.review.play} onClick={togglePlay}>
            {playing ? <Pause size={20} aria-hidden /> : <PlayIcon size={20} aria-hidden />}
          </PrimaryButton>
          <SecondaryButton className="!px-0" aria-label={t.review.nextMove} title={t.review.nextMove} disabled={atEnd} onClick={() => stepTo(ply + 1, { playSound: true })}><ChevronRight aria-hidden /></SecondaryButton>
          <SecondaryButton className="!px-0" aria-label={t.review.lastMove} title={t.review.lastMove} disabled={atEnd} onClick={() => stepTo(moves.length - 1)}><ChevronsRight aria-hidden /></SecondaryButton>
        </div>
        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-[14px] font-bold text-muted">{t.review.pauseOnMoments}</span>
          <button type="button" role="switch" aria-checked={pauseOnMoments} aria-label={t.review.pauseOnMoments}
            className="switch" onClick={() => setPauseOnMoments((v) => !v)}>
            <span />
          </button>
        </div>
      </Card>
    } />
  );
}

/** The puzzles made from this game's mistakes. */
function PuzzlesFromGame({ state, gameId }: { state: GamePuzzles; gameId: string }) {
  const { status, puzzles, progress } = state;
  if (status === 'failed') return null;
  return (
    <section className="rounded-[10px] bg-sun-tint p-3 flex flex-col gap-2.5" aria-label={t.ownPuzzles.inReview}>
      <h2 className="font-extrabold text-[16px] flex items-center gap-2"><Puzzle size={18} aria-hidden /> {t.ownPuzzles.inReview}</h2>
      {status === 'searching' ? (
        <div role="status" className="flex flex-col gap-2">
          <p className="text-[15px] text-ink-2">{t.ownPuzzles.looking}</p>
          {progress > 0 ? <ProgressBar value={progress} color="var(--sun)" /> : <IndeterminateBar color="var(--sun)" />}
        </div>
      ) : !puzzles.length ? (
        <p className="text-[15px] text-ink-2">{t.ownPuzzles.none}</p>
      ) : (
        <>
          <p className="text-[15px] text-ink-2">{t.ownPuzzles.solvedOf(puzzles.filter((p) => p.solved).length, puzzles.length)} · {t.ownPuzzles.private}</p>
          <PrimaryButton small color="sun" state={{ puzzleBack: `/review/${encodeURIComponent(gameId)}` }} to={`/puzzles/own?game=${encodeURIComponent(gameId)}&from=review`}>
            {puzzles.every((p) => p.solved) ? t.ownPuzzles.again : t.ownPuzzles.solveN(puzzles.filter((p) => !p.solved).length)}
          </PrimaryButton>
        </>
      )}
    </section>
  );
}

function soundFor(m: ReviewMove) {
  try {
    const mv = new Chess(m.fenBefore).move(m.san);
    playMoveSound(mv);
  } catch { /* ignore */ }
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
