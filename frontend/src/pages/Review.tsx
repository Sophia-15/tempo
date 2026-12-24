import BackLink from '../components/BackLink';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight, FileUp, ChevronDown, Info, Pause, Play as PlayIcon, Puzzle, X } from 'lucide-react';
import Board, { checkSquare, mateSquare, stalemateSquare } from '../components/Board';
import RatingBadge from '../components/RatingBadge';
import EvalBar from '../components/EvalBar';
import EvalGraph from '../components/EvalGraph';
import MoveList from '../components/MoveList';
import { Layout } from './Play';
import { formatName, gameTitle, resultWord, shortDate, sourceKey, sourceName } from '../lib/gameMeta';
import { KindLine, OWN_RUN, PuzzleThumb, QUEUE, gameUrl, reviewUrl, runState } from '../components/OwnPuzzleBits';
import Pager, { usePage } from '../components/Pager';
import ImportGames from '../components/ImportGames';
import Select from '../components/Select';
import { Card, Chip, PlayerAvatar, CoachBubble, EvalChip, PlayerBar, PrimaryButton, ProgressBar, SecondaryButton, Tico } from '../components/ui';
import { EngineLoader, IndeterminateBar, LoadingScreen, useEngineStatus } from '../components/Loading';
import { opponentOf, meOf } from '../lib/opponent';
import { t } from '../content/strings';
import { lang } from '../lib/i18n';
import { useStore } from '../lib/store';
import { useAuth } from '../lib/auth';
import { getGame } from '../lib/storage';
import { apiFetch } from '../lib/api';
import { analyseGame, coachLine, gamePerformance, moveNumberLabel, REVIEW_DEPTH, type ReviewMove } from '../lib/classify';
import { ENGINE_NAME, engine } from '../lib/engine';
import { checkmatePuzzle, isDue, isMissed, puzzleMoveNo, puzzleStart } from '../lib/ownPuzzles';
import { checkOf, gamesImported, useGamePuzzles, usePuzzleFinder, wantPuzzles, type GameCheck, type GamePuzzles } from '../lib/puzzleFinder';
import { RATING_META } from '../lib/ratingMeta';
import { playMoveSound } from '../lib/sound';
import type { Game, MoveRating, OwnPuzzle } from '../lib/types';
import { openingName } from '../lib/openingNames';

const MOMENT_KINDS: MoveRating[] = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const COUNT_KINDS: MoveRating[] = ['brilliant', 'great', 'best', 'book', 'mistake', 'blunder'];

export default function Review() {
  const { gameId } = useParams();
  if (!gameId) return <GamePicker />;
  return <GameReview key={gameId} gameId={gameId} />;
}

const GAMES_PER_PAGE = 10;

function GamePicker() {
  const games = useStore((s) => s.games);
  const finder = usePuzzleFinder();
  const byGame = useMemo(() => {
    const by = new Map<string, OwnPuzzle[]>();
    for (const p of finder.puzzles ?? []) by.set(p.gameId, [...(by.get(p.gameId) ?? []), p]);
    return by;
  }, [finder.puzzles]);
  const [importing, setImporting] = useState(false);
  const [filters, setFilters] = useState<string[]>([]);
  const pt = lang === 'pt';
  const source = (g: Game) => sourceName(sourceKey(g));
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
  const { page, pages, setPage, from, to } = usePage(filtered.length, GAMES_PER_PAGE);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className="h1">{t.review.pick}</h1>
        <div className="flex gap-2 items-center flex-wrap">
          <PrimaryButton small color="cobalt" onClick={() => setImporting(true)}><FileUp size={20} aria-hidden /> {t.review.import}</PrimaryButton>
        </div>
      </div>
      <ImportGames open={importing} setOpen={setImporting} onImported={(ids) => { setFilters([]); setPage(1); gamesImported(ids); }} />
      <ImportNews ids={finder.imported} finder={finder} byGame={byGame} />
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
              options={[{ value: '', label }, ...options[i].map(value => ({ value, label: i === 1 ? formatName(value) ?? value : value }))]}
              onChange={value => { const next = [...filters]; next[i] = value; setFilters(next); setPage(1); }} />)}
          </div>
          {!filtered.length && <p>{pt ? 'Nenhuma partida com esses filtros.' : 'No games match these filters.'}</p>}
          {filtered.slice(from, to).map((g) => <GameRow key={g.id} game={g} check={checkOf(finder, byGame, g.id)} />)}
          <Pager page={page} pages={pages} onPage={setPage} />
        </div>
      )}
    </div>
  );
}

/** The whole row opens the game; what it says about puzzles is a button of its own. */
function GameRow({ game: g, check }: { game: Game; check: GameCheck | null }) {
  const s = t.ownPuzzles;
  const c = opponentOf(g);
  const res = resultWord(g);
  const [bg, fg] = res.won ? ['var(--good-tint)', 'var(--good-text)'] : res.open ? ['var(--card-soft)', 'var(--muted)']
    : res.draw ? ['var(--sun-tint)', 'var(--sun-text)'] : ['var(--bad-tint)', 'var(--bad-text)'];
  return (
    <div className="game-row card">
      <PlayerAvatar name={c.name} avatar={c.avatar} size={48} colorful />
      <div className="flex-1 min-w-0">
        <Link to={reviewUrl(g.id)} className="game-row-link font-extrabold text-[18px] leading-tight break-words no-underline text-ink">{gameTitle(c.first, g.result, g.playerColor)}</Link>
        <p className="text-[15px] text-muted">
          {[sourceName(sourceKey(g)), formatName(g.imported?.timeClass), g.playerColor === 'w' ? t.common.white : t.common.black, shortDate(g.playedAt)].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className="game-row-end">
        {check?.is === 'ready' ? (
          <Link to={gameUrl(g.id)} className="game-row-puzzles"><Puzzle size={19} aria-hidden />{s.puzzlesN(check.puzzles.length)}</Link>
        ) : check?.is === 'ask' ? (
          <SecondaryButton className="relative !min-h-[44px] !px-3.5" onClick={() => wantPuzzles(g.id)}>{s.find}</SecondaryButton>
        ) : check?.is === 'checking' || check?.is === 'waiting' ? (
          <Link to={`${QUEUE}?from=review`} title={s.queue.title} className="inline-flex items-center min-h-[44px] text-[15px] text-muted underline underline-offset-4 hover:text-ink">{check.is === 'checking' ? s.checking : s.waiting}</Link>
        ) : check && (
          <span className="text-[15px] text-muted">{s.noFair}</span>
        )}
        <Chip bg={bg} fg={fg} className="min-w-[60px] justify-center">{res.open ? '*' : res.won ? t.review.resultShort.won : res.draw ? t.review.resultShort.draw : t.review.resultShort.lost}</Chip>
      </div>
    </div>
  );
}

/** After an import: how many puzzles it gave so far. Gone once they have all been tried. */
function ImportNews({ ids, finder, byGame }: { ids: string[]; finder: ReturnType<typeof usePuzzleFinder>; byGame: Map<string, OwnPuzzle[]> }) {
  const s = t.ownPuzzles;
  if (!ids.length || !finder.puzzles) return null;
  const found = ids.flatMap((id) => byGame.get(id) ?? []);
  const due = found.filter(isDue);
  const searching = !finder.failed && ids.some((id) => finder.auto.includes(id) || finder.wanted.includes(id));
  if (!searching && found.length && !due.length) return null;
  return (
    <section className="tint-card !p-5 flex flex-col sm:flex-row sm:items-center gap-4" style={{ background: 'var(--sun-tint)' }}>
      <Tico mood={searching ? 'think' : due.length ? 'cheer' : 'hi'} size={64} />
      <div role="status" className="flex-1 min-w-0">
        <p className="font-extrabold text-[19px]">
          {!searching ? s.importedDone(ids.length, found.length) : found.length ? s.importedN(ids.length, found.length) : s.importedLooking(ids.length)}
        </p>
        <p className="text-[16px] text-ink-2">{!searching ? s.importedEnd : found.length ? s.importedMore : s.importedStart}</p>
      </div>
      {due.length > 0 && <PrimaryButton color="sun" className="self-start sm:self-center" to={OWN_RUN} state={runState(due, '/review')}>{s.solveN(due.length)}</PrimaryButton>}
    </section>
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
  /** The puzzle the summary shows on the board. */
  const [preview, setPreview] = useState<OwnPuzzle | null>(null);
  const [playing, setPlaying] = useState(false);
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
  const puzzlePlies = useMemo(() => new Set(puzzles.puzzles.map((p) => p.ply)), [puzzles.puzzles]);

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
    setPreview(null);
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
  const shown = mode === 'summary' && preview ? puzzleStart(preview) : null;
  const boardFen = shown ? shown.fen : displayed ? (showBest ? displayed.fenBefore : displayed.fen) : last?.after ?? startFen;
  const lm = shown ? shown.lastMove : displayed
    ? (showBest ? null : { from: displayed.uci.slice(0, 2), to: displayed.uci.slice(2, 4) })
    : last ? { from: last.from, to: last.to } : null;
  const mate = mateSquare(boardFen);
  const stalemate = mate ? null : stalemateSquare(boardFen);
  const evals = moves ? [0, ...moves.map((m) => m.evalCp)] : [];
  const curEval = shown && preview ? evals[preview.ply] : showBest ? evals[ply] : displayed?.evalCp ?? 0;
  const isStalemate = game.endReason === 'stalemate';
  const resultChip = res.open ? `${t.play.reason.unfinished} · *`
    : isStalemate ? `${t.play.stalemateLabel} (${t.review.resultShort.draw}) · ${game.result}`
    : `${res.won ? t.review.resultShort.won : res.draw ? t.review.resultShort.draw : t.review.resultShort.lost} ${t.play.reason[game.endReason]} · ${game.result}`;

  const boardCol = (
    <>
      <PlayerBar colorful avatar={char.avatar} name={char.name} rating={char.rating ?? '—'} sub={game.imported ? game.opening && openingName(game.opening.name) : char.sub}
        right={game.imported ? (
          <Chip bg="var(--card)" style={{ boxShadow: 'inset 0 0 0 2px var(--line)' }}>{[sourceName(sourceKey(game)), formatName(game.imported.timeClass)].filter(Boolean).join(' · ')}</Chip>
        ) : game.opening && <Chip bg="var(--sun-tint)" className="max-sm:!hidden min-w-0">
          <span className="truncate" title={openingName(game.opening.name)}>{openingName(game.opening.name)}</span>
        </Chip>} />
      <div className="board-row flex gap-3">
        <EvalBar cp={curEval} orientation={orientation} />
        <Board fen={boardFen} orientation={orientation} lastMove={lm} mate={mate} stalemate={stalemate} check={mate ? null : checkSquare(boardFen)}
          lastMoveRating={cur && !showBest ? cur.rating : null}
          arrows={cur && showBest ? [{ from: cur.bestUci.slice(0, 2), to: cur.bestUci.slice(2, 4), color: 'var(--arrow-best)' }] : []} />
      </div>
      <PlayerBar avatar={!game.imported || game.imported.source === 'chesscom' || game.imported.source === 'lichess' ? userAvatar : undefined} name={me.name} rating={me.rating ?? '—'}
        right={<>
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
      <h1 className="h2 flex-1">{moves && accuracy ? resultTitle(game) : t.nav.review}</h1>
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
          <CoachBubble size={48} tint="var(--cobalt-tint)">{storyLine(game, moves, puzzles)}</CoachBubble>
          <details className="review-details group border-b-2 border-line">
            <summary className="flex items-baseline gap-x-2.5 pb-2.5 cursor-pointer list-none">
              <span className="mr-auto text-[16px] text-muted capitalize">{t.review.accuracy}</span>
              {([pc, opp] as const).map((side) => (
                <span key={side} className={`text-[16px] text-muted flex items-baseline gap-1 ${side === pc ? 'shrink-0' : 'min-w-0'}`}><span className="truncate">{side === pc ? t.common.you : char.first}</span>
                  <span className="num text-[22px]" style={{ color: side === pc ? 'var(--cobalt-text)' : 'var(--ink)' }}>{moves.some((x) => x.color === side) ? accuracy[side].toFixed(1) : '—'}</span>
                </span>
              ))}
              <ChevronDown size={18} className="shrink-0 self-center text-muted group-open:rotate-180" aria-label={t.review.details} />
            </summary>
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
          {game.review?.engine && <p className="text-sm text-muted py-2">{game.review.engine} · {t.analysis.targetDepth} {game.review.targetDepth}</p>}
          </details>
          <PuzzlesFromGame state={puzzles} game={game} preview={preview} setPreview={setPreview} />
          <SecondaryButton className="shrink-0" onClick={() => stepTo(-1)} disabled={!moves.length}>{t.review.reviewGame}</SecondaryButton>
        </Card>
      } />
    );
  }

  // Step state
  const m = cur;
  const line = m && coachLine(m, moveNumberLabel(m.fenBefore), m.color === pc);
  const puzzle = puzzles.puzzles.find((p) => p.ply === ply);
  // Until the puzzle is solved, nothing here gives its answer away.
  const secret = !!puzzle && isMissed(puzzle) && !puzzle.solved;
  const plies = [...puzzlePlies].sort((a, b) => a - b);
  const nextMoment = plies.find((p) => p > ply) ?? plies.find((p) => p !== ply);
  const atStart = ply < 0;
  const atEnd = ply >= moves.length - 1;
  return (
    <Layout board={boardCol} panel={
      <Card className="review-panel flex flex-col gap-3 !p-4">
        <div className="flex items-center justify-between gap-2 text-sm font-bold">
          <span className="tabular-nums text-[16px] font-extrabold min-w-0 break-words">{m ? t.review.movePlayed(Number(m.fenBefore.split(' ')[5]), m.color === pc ? null : char.first, m.san) : t.review.startPosition}</span>
          <button type="button" onClick={() => { setPlaying(false); setMode('summary'); setPly(-1); setShowBest(false); }}
            className="shrink-0 text-[16px] font-extrabold cursor-pointer hover:underline text-[var(--cobalt-text)]">
            {atEnd ? t.review.finish : t.review.summary}
          </button>
        </div>
        <CoachBubble className="review-coach" size={48} tint={m ? RATING_META[m.rating].tint : 'var(--cobalt-tint)'}
          header={m && line && !secret ? { rating: m.rating, title: line.title } : undefined}>
          <div key={ply} className="h-full overflow-y-auto">{secret ? t.ownPuzzles.slipped : line?.text ?? t.review.startHint}</div>
        </CoachBubble>
        {puzzle && <PuzzleMoment key={puzzle.id} puzzle={puzzle} onRemove={() => puzzles.remove(puzzle)} />}
        {!secret && <div className="flex items-center justify-between gap-2 h-9">
          {m && <>
            <button type="button" className="text-[15px] font-bold enabled:underline enabled:cursor-pointer disabled:text-muted truncate"
              disabled={m.bestUci === m.uci} onClick={() => { setPlaying(false); setShowBest(v => !v); }} aria-pressed={showBest}>
              {m.bestUci === m.uci ? RATING_META.best.label : showBest ? t.review.hideBest : t.review.showBest} · {m.bestSan}
            </button>
            <EvalChip cp={m.evalCp} mate={m.mate} />
          </>}
        </div>}
        <MoveList moves={moves} active={ply} onPick={stepTo} startsBlack={startFen.split(' ')[1] === 'b'}
          startNumber={Number(startFen.split(' ')[5])} className="review-moves h-44" marked={puzzlePlies} />
        <div className="review-graph"><EvalGraph values={evals} current={ply + 1} onPick={i => stepTo(i - 1)} /></div>
        <div className="grid grid-cols-5 gap-2">
          <SecondaryButton className="!px-0" aria-label={t.review.startPosition} title={t.review.startPosition} disabled={atStart} onClick={() => stepTo(-1)}><ChevronsLeft aria-hidden /></SecondaryButton>
          <SecondaryButton className="!px-0" aria-label={t.review.prevMove} title={t.review.prevMove} disabled={atStart} onClick={() => stepTo(ply - 1)}><ChevronLeft aria-hidden /></SecondaryButton>
          <PrimaryButton small color="cobalt" className="!px-0" aria-label={playing ? t.review.pause : t.review.play} title={playing ? t.review.pause : t.review.play} onClick={togglePlay}>
            {playing ? <Pause size={20} aria-hidden /> : <PlayIcon size={20} aria-hidden />}
          </PrimaryButton>
          <SecondaryButton className="!px-0" aria-label={t.review.nextMove} title={t.review.nextMove} disabled={atEnd} onClick={() => stepTo(ply + 1, { playSound: true })}><ChevronRight aria-hidden /></SecondaryButton>
          <SecondaryButton className="!px-0" aria-label={t.review.lastMove} title={t.review.lastMove} disabled={atEnd} onClick={() => stepTo(moves.length - 1)}><ChevronsRight aria-hidden /></SecondaryButton>
        </div>
        {nextMoment !== undefined && (
          <SecondaryButton onClick={() => stepTo(nextMoment)}><Puzzle size={20} aria-hidden />{t.ownPuzzles.nextMoment}</SecondaryButton>
        )}
        <div className="review-pause flex items-center justify-between gap-3 pt-1">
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

/** On the summary: this game's puzzles, to look at, remove or solve. */
function PuzzlesFromGame({ state, game, preview, setPreview }: {
  state: GamePuzzles; game: Game; preview: OwnPuzzle | null; setPreview: (p: OwnPuzzle | null) => void;
}) {
  const s = t.ownPuzzles;
  const { status, puzzles, progress } = state;
  const [removed, setRemoved] = useState<OwnPuzzle | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const mate = useMemo(() => checkmatePuzzle(game), [game]);
  if (status === 'failed') return null;
  const change = async (work: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try { await work(); } catch { setFailed(true); } finally { setBusy(false); }
  };
  const remove = (p: OwnPuzzle) => change(async () => {
    await state.remove(p);
    setRemoved(p);
    if (preview?.id === p.id) setPreview(null);
  });
  const open = puzzles.filter((p) => !p.solved).length;
  return (
    <>
      <section className="flex flex-col gap-2" aria-label={puzzles.length ? s.fromThis(puzzles.length) : s.title}>
        {status === 'searching' ? (
          <div role="status" className="flex flex-col gap-2.5">
            <p className="text-[16px] text-ink-2">{s.looking}</p>
            {progress > 0 ? <ProgressBar value={progress} color="var(--coral)" /> : <IndeterminateBar color="var(--coral)" />}
          </div>
        ) : puzzles.length ? (
          <>
            <h2 className="h2 !text-[22px] flex items-center gap-2"><Puzzle size={22} className="shrink-0" aria-hidden />{s.fromThis(puzzles.length)}</h2>
            <p className="text-[15px] text-muted">{s.fromThisSub(puzzles.length)}</p>
            <ul className="flex flex-col gap-2">
              {puzzles.map((p) => {
                const n = puzzleMoveNo(p), on = preview?.id === p.id;
                return (
                  <li key={p.id} className="own-row" data-on={on}>
                    <button type="button" aria-pressed={on} className="own-row-main" onClick={() => setPreview(on ? null : p)}>
                      <span className="w-[86px] shrink-0"><PuzzleThumb puzzle={p} /></span>
                      <span className="min-w-0">
                        <span className="block font-extrabold text-[17px]">{s.move(n)}</span>
                        <KindLine puzzle={p} />
                        {p.solved && <span className="block text-[14px] text-muted">{s.state.solved}</span>}
                      </span>
                    </button>
                    <button type="button" className="own-row-x" disabled={busy} aria-label={s.removeLabel(n)} title={s.remove} onClick={() => { void remove(p); }}><X size={18} strokeWidth={3} aria-hidden /></button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : !removed && (mate ? (
          <div className="rounded-[10px] bg-sun-tint p-4 flex flex-col gap-2.5 items-start">
            <h2 className="h2 !text-[20px]">{s.keepHereTitle}</h2>
            <p className="text-[15px] text-ink-2">{s.keepHere}</p>
            <PrimaryButton small color="sun" disabled={busy} onClick={() => { void change(() => state.keep(mate)); }}>{s.keep}</PrimaryButton>
          </div>
        ) : <p className="text-[15px] text-muted">{s.none}</p>)}
        {removed && (
          <p role="status" className="text-[15px] text-muted">{s.removed}{' '}
            <button type="button" disabled={busy} className="font-extrabold text-[var(--cobalt-text)] cursor-pointer hover:underline"
              onClick={() => { void change(async () => { await state.keep(removed); setRemoved(null); }); }}>{s.undo}</button>
          </p>
        )}
        {failed && <p role="alert" className="text-[15px] font-bold text-[var(--bad-text)]">{s.changeFailed}</p>}
      </section>
      {puzzles.length > 0 && (
        <PrimaryButton to={`${gameUrl(game.id)}&from=review`}>{open ? s.solveN(open) : s.again}</PrimaryButton>
      )}
    </>
  );
}

/** While stepping through the game, on a move that is one of the puzzles. */
function PuzzleMoment({ puzzle, onRemove }: { puzzle: OwnPuzzle; onRemove: () => Promise<void> }) {
  const s = t.ownPuzzles;
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  return (
    <section className="puzzle-moment rounded-[10px] bg-sun-tint p-3.5 flex flex-col gap-2.5">
      <h2 className="flex items-center gap-2 text-[17px]" style={{ fontFamily: 'inherit' }}><Puzzle size={20} aria-hidden />{s.isPuzzle}</h2>
      <div className="flex items-center gap-4">
        <PrimaryButton small color="sun" className="flex-1" to={OWN_RUN} state={runState([puzzle], reviewUrl(puzzle.gameId, puzzle.ply))}>{puzzle.solved ? s.again : s.solveNow}</PrimaryButton>
        <button type="button" disabled={state === 'busy'} className="min-h-11 px-2 text-[16px] font-extrabold underline underline-offset-4 cursor-pointer"
          onClick={() => { setState('busy'); onRemove().catch(() => setState('failed')); }}>{s.remove}</button>
      </div>
      {state === 'failed' && <p role="alert" className="text-[15px] font-bold text-[var(--bad-text)]">{s.changeFailed}</p>}
    </section>
  );
}

function soundFor(m: ReviewMove) {
  try {
    const mv = new Chess(m.fenBefore).move(m.san);
    playMoveSound(mv);
  } catch { /* ignore */ }
}

function resultTitle(g: Game): string {
  const { won, draw, open } = resultWord(g);
  const s = t.review.title;
  return open ? s.open : draw ? s.draw : won ? s.won : g.endReason === 'time' ? s.lostOnTime : s.lost;
}

function storyLine(g: Game, moves: ReviewMove[], { status, puzzles }: GamePuzzles): string {
  const { won, open } = resultWord(g);
  const missed = puzzles.filter(isMissed).length;
  return t.review.story({
    won, mated: g.endReason === 'mate', n: Math.ceil(moves.length / 2), how: open ? null : t.play.reason[g.endReason],
    puzzles: status === 'ready' ? { missed, good: puzzles.length - missed } : null,
  });
}
