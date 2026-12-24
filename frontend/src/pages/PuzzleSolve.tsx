import PuzzleRatingToggle from '../components/PuzzleRatingToggle';
import BackLink from '../components/BackLink';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { ArrowLeft, Check, ChevronDown, ChevronRight, Heart, LoaderCircle, LockKeyhole } from 'lucide-react';
import Board, { LAND_MS, checkSquare, mateSquare, type BoardMove } from '../components/Board';
import { Layout } from './Play';
import { Card, CoachBubble, Pill, PrimaryButton, ProgressBar, SecondaryButton, Tico } from '../components/ui';
import { useAuth } from '../lib/auth';
import { IndeterminateBar, LoadingScreen } from '../components/Loading';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { fetchRepertoire, type Repertoire } from '../lib/repertoire';
import { CUSTOM_THEMES, THEME_LABELS, fetchDailyPuzzle, fetchNextPuzzle, fetchPuzzleCount, fetchRushBatch, mateIn } from '../lib/puzzles';
import { isProvisional, ratePuzzle, speedOf, targetSeconds, type Speed } from '../lib/puzzleRating';
import { puzzlePoints, tierPosition } from '../lib/points';
import { dayKey } from '../lib/streak';
import { playMoveSound, sound } from '../lib/sound';
import type { Arrow, OwnPuzzle, Puzzle, PuzzleAttempt } from '../lib/types';
import { practiceQueue } from '../lib/ownPuzzles';
import { markTried, retrySearch, usePuzzleFinder, wantPuzzles } from '../lib/puzzleFinder';
import { characterById } from '../content/characters';
import { opponentOf } from '../lib/opponent';
import { locale } from '../lib/i18n';
import RatingBadge from '../components/RatingBadge';
import { usePrefs } from '../lib/prefs';
import type { LandingCue } from '../lib/reactions';
import OttoCoach from '../components/OttoCoach';

type Mode = 'rated' | 'daily' | 'rush' | 'custom' | 'opening';
/** `solved` is a clean solve (it earns points); `missed` means a wrong move came first, then the solution. */
interface RunResult { solved: boolean; usedHint: boolean; hintAfterMiss: boolean; seconds: number; correctMoves: number; missed?: boolean }

/**
 * Plays one puzzle: the opponent's first move, then the player's moves with automatic replies.
 * With `retry`, a wrong move does not end it: the player tries again and can still finish,
 * but the attempt counts as missed (no points). Rush passes false: a mistake costs a life.
 */
function useRunner(puzzle: Puzzle | null, onFinish: (r: RunResult) => void, retry = true) {
  const [fen, setFen] = useState('');
  const [side, setSide] = useState<'w' | 'b'>('w');
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [k, setK] = useState(1);
  const [status, setStatus] = useState<'intro' | 'playing' | 'solved' | 'failed'>('intro');
  const [hintLevel, setHintLevel] = useState(0);
  const [hintAfterMiss, setHintAfterMiss] = useState(false);
  const [shake, setShake] = useState(0);
  const [feedback, setFeedback] = useState<'good' | 'bad' | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  /** Reaction to a move (Settings > Puzzle reactions): asked for when the move is made... */
  const [landing, setLanding] = useState<LandingCue | null>(null);
  /** ...and started by the board once the piece has landed, which is when Otto and the sound go. */
  const [landed, setLanded] = useState<LandingCue | null>(null);
  const fx = usePrefs((s) => s.puzzleFx);
  useEffect(() => { if (fx !== 'off') sound.warmReactions(); }, [fx]);
  const onLanding = useCallback((cue: LandingCue) => {
    setLanded(cue);
    sound.playReaction(!cue.correct ? 'incorrect' : cue.final ? 'win' : 'correct');
  }, []);
  const react = (cue: Omit<LandingCue, 'n'>) => setLanding((l) => ({ ...cue, n: (l?.n ?? 0) + 1 }));
  const started = useRef(0);
  const finished = useRef(false);
  const missed = useRef(false);
  /** A wrong move is on the board and about to slide back: no moves until it has. */
  const [undoing, setUndoing] = useState(false);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  useEffect(() => {
    if (!puzzle) return;
    finished.current = false;
    missed.current = false;
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    setUndoing(false);
    // The opponent plays first. Change perspective together with the position.
    setSide(new Chess(puzzle.fen).turn() === 'w' ? 'b' : 'w');
    setFen(puzzle.fen);
    setLastMove(null);
    setK(1);
    setStatus('intro');
    setHintLevel(0);
    setHintAfterMiss(false);
    setFeedback(null);
    setArrows([]);
    setLanding(null);
    setLanded(null);
    const id = window.setTimeout(() => {
      const c = new Chess(puzzle.fen);
      const u = puzzle.moves[0];
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      playMoveSound(m);
      setFen(c.fen());
      setLastMove({ from: m.from, to: m.to });
      setStatus('playing');
      started.current = performance.now();
    }, 500);
    return () => window.clearTimeout(id);
  }, [puzzle]);

  /** `reacted`: the move got a reaction, which brings its own sound and animation. */
  const end = useCallback((solved: boolean, correct: number, reacted: boolean) => {
    if (finished.current) return;
    finished.current = true;
    setStatus(solved ? 'solved' : 'failed');
    const r: RunResult = {
      solved: solved && !missed.current, missed: solved && missed.current,
      usedHint: hintLevel > 0, hintAfterMiss, seconds: Math.round((performance.now() - started.current) / 1000), correctMoves: correct,
    };
    if (!reacted) {
      if (solved) sound.playSuccess(); else sound.playError();
      onFinish(r);
      return;
    }
    // Saving the attempt updates the whole app and opens the result box: do it once the
    // reaction has played, so that work does not land in the middle of the animation.
    window.setTimeout(() => onFinish(r), 900);
  }, [onFinish, hintLevel, hintAfterMiss]);

  const onMove = (bm: BoardMove) => {
    if (!puzzle || status !== 'playing' || undoing) return;
    const expected = puzzle.moves[k];
    const uci = `${bm.from}${bm.to}${bm.promotion ?? ''}`;
    const c = new Chess(fen);
    const m = c.move({ from: bm.from, to: bm.to, promotion: bm.promotion });
    const isLast = k === puzzle.moves.length - 1;
    const ok = uci === expected || (isLast && c.isCheckmate());
    if (!ok) {
      setFeedback('bad');
      // A wrong move reacts in both "every move" and "last move only": it is the moment to notice.
      if (fx !== 'off') react({ square: bm.to, correct: false, final: false });
      if (retry) {
        // The piece goes to the square, gets its reaction there, then slides back to where it was.
        // The player looks again; the attempt no longer earns points.
        missed.current = true;
        const before = fen, beforeMove = lastMove;
        if (fx === 'off') playMoveSound(m);
        setFen(c.fen());
        setLastMove({ from: m.from, to: m.to });
        setUndoing(true);
        // Lands, reacts for a moment, slides back, then the board takes moves again.
        later(() => { setShake((s) => s + 1); if (fx === 'off') sound.playError(); }, LAND_MS);
        later(() => {
          setFen(before);
          setLastMove(beforeMove);
          sound.playMove();
        }, LAND_MS + 600);
        later(() => setUndoing(false), LAND_MS + 720);
        return;
      }
      setShake((s) => s + 1);
      setArrows([{ from: expected.slice(0, 2), to: expected.slice(2, 4), color: 'var(--arrow-best)' }]);
      end(false, (k - 1) / 2, fx !== 'off');
      return;
    }
    const reacts = fx === 'every' || (fx === 'last' && isLast);
    // The reaction's sound has its own wood contact for the landing; no second knock.
    if (!reacts) playMoveSound(m);
    setFen(c.fen());
    setLastMove({ from: m.from, to: m.to });
    setArrows([]);
    setFeedback('good');
    if (reacts) react({ square: m.to, correct: true, final: isLast });
    if (isLast) { end(true, (k + 1) / 2, reacts); return; }
    const reply = puzzle.moves[k + 1];
    setK(k + 2);
    // The reply comes ~0.5 s after the move when a reaction plays (as in the reference video).
    window.setTimeout(() => {
      const r = c.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
      playMoveSound(r);
      setFen(c.fen());
      setLastMove({ from: r.from, to: r.to });
    }, fx === 'every' ? 500 : 350);
  };

  const hint = () => {
    if (!puzzle || status !== 'playing') return;
    const u = puzzle.moves[k];
    setFeedback(null);
    if (hintLevel === 0) {
      setHintAfterMiss(missed.current);
      setHintLevel(1);
    } else { setHintLevel(2); setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'var(--arrow-hint)' }]); }
  };
  const highlights = puzzle && status === 'playing' && hintLevel >= 1 ? [puzzle.moves[k].slice(0, 2)] : [];

  const canMove = status === 'playing' && !undoing;
  return { fen, lastMove, status, canMove, onMove, hint, hintLevel, hintAfterMiss, shake, feedback, arrows, highlights, landing, landed, onLanding, side };
}

export default function PuzzleSolve() {
  const { mode = 'rated' } = useParams();
  const [params] = useSearchParams();
  if (mode === 'own') {
    const game = params.get('game');
    return game ? <OwnGame key={game} gameId={game} fromReview={params.get('from') === 'review'} /> : <OwnPuzzles />;
  }
  const m = (['rated', 'daily', 'rush', 'custom', 'opening'].includes(mode) ? mode : 'rated') as Mode;
  if (m === 'opening') return <OpeningPuzzles />;
  return <PuzzleSession mode={m} />;
}

function PuzzleSession({ mode: m }: { mode: Exclude<Mode, 'opening'> }) {
  if (m === 'rush') return <Rush />;
  if (m === 'custom') return <Custom />;
  return <Single key={m} mode={m} />;
}

/** Records an attempt and returns the rating change and points. */
function useRecord() {
  const recordAttempt = useStore((s) => s.recordAttempt);
  const player = useStore((s) => s.player);
  const attempts = useStore((s) => s.attempts);
  return useCallback(async (mode: Mode, p: Puzzle, r: RunResult) => {
    const solvedToday = attempts.filter((a) => a.solved && dayKey(new Date(a.at)) === dayKey()).length + (r.solved ? 1 : 0);
    let inARow = r.solved ? 1 : 0;
    if (r.solved) for (let i = attempts.length - 1; i >= 0 && attempts[i].solved && !attempts[i].usedHint; i--) inARow++;
    const totalSolved = attempts.filter((a) => a.solved).length + (r.solved ? 1 : 0);
    const newHardest = r.solved && !r.usedHint && player.puzzleBest !== undefined && p.rating > player.puzzleBest;
    const raisesBest = r.solved && !r.usedHint && p.rating > (player.puzzleBest ?? 0);
    const diff = mode === 'rated' ? player.settings.difficulty : 'standard';
    const kind = mode === 'opening' ? 'custom' : mode;
    const pts = puzzlePoints({
      difficulty: diff, tier: tierPosition(player.puzzlePoints).tier, solved: r.solved, usedHint: r.usedHint, correctMoves: r.correctMoves,
      solvedToday, inARow, newHardest, totalSolved, seconds: r.seconds,
    });
    let ratingDelta = 0;
    const ratingFn = (pl: typeof player) => {
      let next = pl;
      if (mode === 'rated') {
        const puzzle = ratePuzzle(pl.puzzle, p, r);
        ratingDelta = puzzle.value - pl.puzzle.value;
        next = { ...next, puzzle };
      }
      if (raisesBest) next = { ...next, puzzleBest: p.rating };
      return next;
    };
    // run once to know the delta for display (the store runs it again on the current player)
    ratingFn(player);
    const a: PuzzleAttempt = {
      puzzleId: p.id, mode: kind, solved: r.solved, usedHint: r.usedHint, seconds: r.seconds, ratingDelta, points: pts.total,
      at: new Date().toISOString(), themes: p.themes, rating: p.rating,
    };
    await recordAttempt(a, { ratingFn, mode, missed: r.missed, hintAfterMiss: r.hintAfterMiss, correctMoves: r.correctMoves });
    return { ratingDelta, points: pts.total, parts: pts.parts };
  }, [attempts, player, recordAttempt]);
}

function Goal({ p, side }: { p: Puzzle; side: 'w' | 'b' }) {
  const color = t.common.side[side];
  const mate = mateIn(p);
  return <>
    <span className="sm:hidden">{t.puzzles.shortGoal(color, mate)}</span>
    <span className="hidden sm:inline">{t.puzzles.goal(color, mate)}</span>
  </>;
}

function fmt(s: number) { return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

function useTicker(active: boolean) {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!active) return;
    setS(0);
    const id = window.setInterval(() => setS((x) => x + 1), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return s;
}

function PuzzleBoard({ run, orientation }: { run: ReturnType<typeof useRunner>; orientation: 'white' | 'black' }) {
  // Once per position, not on every tick of the timer.
  const [mate, check] = useMemo(() => {
    if (!run.fen) return [null, null];
    const m = mateSquare(run.fen);
    return [m, m ? null : checkSquare(run.fen)];
  }, [run.fen]);
  if (!run.fen) return <div className="aspect-square rounded-[10px] bg-card-soft" />;
  // A change of perspective must not animate the pieces across the flipped grid.
  return <Board key={orientation} fen={run.fen} orientation={orientation} lastMove={run.lastMove} interactive={run.canMove} onMove={run.onMove}
    arrows={run.arrows} highlights={run.highlights} shake={run.shake} mate={mate} check={check} label={t.a11y.boards.puzzle}
    outcome={run.status === 'solved' ? run.side : null} landing={run.landing} onLanding={run.onLanding} />;
}

/** What Otto says while the puzzle is on (null: the goal). */
function coachLine(run: ReturnType<typeof useRunner>): string | null {
  if (run.status !== 'playing') return null;
  if (run.feedback === 'good') return t.puzzles.correct;
  if (run.feedback === 'bad') return t.puzzles.tryAgain;
  if (run.hintLevel === 1) return t.puzzles.hintPiece;
  if (run.hintLevel === 2) return t.puzzles.hintArrow;
  return null;
}

/** Otto in the puzzle coach bubble: reacts along with the square when reactions are on. */
function Coach({ run, tint, children }: { run: ReturnType<typeof useRunner>; tint: string; children: ReactNode }) {
  const fx = usePrefs((s) => s.puzzleFx);
  return <CoachBubble className="puzzle-coach" tint={tint} avatarNode={fx === 'off' ? undefined : <OttoCoach cue={run.landed} size={56} alt={t.a11y.otto} />}>{children}</CoachBubble>;
}

function ResultBox({ solved, missed, usedHint, delta, points, speed, onNext, nextLabel = t.puzzles.nextPuzzle, extra }: {
  solved: boolean; missed?: boolean; usedHint: boolean; delta: number | null; /** Left out for practice that never earns points. */ points?: number; speed?: Speed; onNext?: () => void; nextLabel?: string; extra?: ReactNode;
}) {
  return (
    <div className="puzzle-result flex flex-col gap-4 fade-up">
      <div className="puzzle-outcome flex items-center gap-4">
        <Tico mood={solved ? 'cheer' : 'oops'} size={84} />
        <div>
          <h2 className="h2 !text-[16px] sm:!text-[28px]">{missed ? t.puzzles.solvedMissed : solved ? (usedHint ? t.puzzles.withHelp : t.puzzles.solved) : t.puzzles.failed}</h2>
          {solved && !usedHint && speed && <p className="text-[15px] font-extrabold text-ink-2">{t.puzzles.speed[speed]}</p>}
          <div className="flex gap-3 mt-1 flex-wrap">
            {delta !== null && <span className="num text-[18px]" style={{ color: delta >= 0 ? 'var(--good-text)' : 'var(--bad-text)' }}>{delta >= 0 ? '+' : ''}{delta}</span>}
            {points !== undefined && <span className="num text-[18px]" style={{ color: missed ? 'var(--muted)' : 'var(--sun-text)' }}>{missed ? t.puzzles.noPoints : t.puzzles.pointsEarned(points)}</span>}
          </div>
        </div>
      </div>
      {extra}
      {onNext && <PrimaryButton className="puzzle-action" color="sun" onClick={onNext}>{nextLabel}</PrimaryButton>}
    </div>
  );
}

function PlayerPuzzleRating({ stacked = false }: { stacked?: boolean }) {
  const rating = useStore(s => s.player.puzzle);
  return (
    <span className={`inline-flex text-sm font-bold text-muted ${stacked ? 'flex-col leading-tight' : 'items-baseline gap-2'}`}>
      {t.puzzles.yourRating}
      <span className="num text-[20px] text-ink">{rating.value}{isProvisional(rating) ? '?' : ''}</span>
    </span>
  );
}

/** The phone's Back gesture is enough when this puzzle was opened from its parent. */
function PuzzleBack({ to, label, onClick }: { to: string; label: string; onClick?: () => void }) {
  const { state } = useLocation();
  return (
    <div className={state?.puzzleBack === to ? 'hidden sm:block' : undefined}>
      {onClick
        ? <button type="button" onClick={onClick} aria-label={label} className="grid size-12 place-items-center rounded-lg hover:bg-[var(--hover)]"><ArrowLeft aria-hidden /></button>
        : <BackLink to={to} label={label} />}
    </div>
  );
}

function PuzzleHeader({ to = '/puzzles', label = t.puzzles.title, children }: { to?: string; label?: string; children?: ReactNode }) {
  return (
    <div className="puzzle-nav flex items-center justify-between gap-2">
      <div className="hidden min-[1100px]:block"><BackLink to={to} label={label} /></div>
      <PlayerPuzzleRating stacked={!!children} />
      {children}
    </div>
  );
}

function Single({ mode }: { mode: 'rated' | 'daily' }) {
  const navigate = useNavigate();
  const rated = usePrefs(s => s.ratedPuzzles);
  const player = useStore((s) => s.player);
  const record = useRecord();
  const seen = useMemo(() => new Set(useStore.getState().attempts.map((a) => a.puzzleId)), []);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [dailyDone, setDailyDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<{ solved: boolean; missed?: boolean; usedHint: boolean; delta: number | null; points: number; speed?: Speed } | null>(null);

  const loadNext = useCallback(async () => {
    setLoading(true);
    setResult(null);
    try {
      if (mode === 'daily') {
        const res = await fetchDailyPuzzle();
        const done = !!res.attempted || useStore.getState().attempts.some((a) => a.mode === 'daily' && a.puzzleId === res.puzzle.id);
        setDailyDone(done);
        setPuzzle(res.puzzle);
      } else {
        setDailyDone(false);
        const p = await fetchNextPuzzle({
          mode: 'rated',
          target: useStore.getState().player.puzzle.value,
          difficulty: useStore.getState().player.settings.difficulty,
          exclude: seen,
        });
        setPuzzle(p);
      }
    } finally {
      setLoading(false);
    }
  }, [mode, seen]);

  useEffect(() => { void loadNext(); }, [loadNext]);

  const onFinish = useCallback(async (r: RunResult) => {
    if (!puzzle) return;
    seen.add(puzzle.id);
    // Keep selecting puzzles at the chosen difficulty. Save unrated attempts as practice.
    const attemptMode = mode === 'rated' && (!rated || (r.usedHint && !r.hintAfterMiss)) ? 'custom' : mode;
    const res = await record(attemptMode, puzzle, r);
    setResult({ solved: r.solved, missed: r.missed, usedHint: r.usedHint, delta: attemptMode === 'rated' ? res.ratingDelta : null, points: res.points,
      speed: mode === 'rated' ? speedOf(puzzle, r.seconds) : undefined });
  }, [puzzle, record, mode, seen, rated]);
  const run = useRunner(dailyDone ? null : puzzle, onFinish);
  const ticking = useTicker(run.status === 'playing' && mode === 'rated');

  if (loading && !puzzle) {
    const copy = mode === 'daily' ? t.loading.pages.daily : { title: t.loading.puzzlesTitle, sub: t.loading.puzzlesSub };
    return <LoadingScreen title={copy.title} sub={copy.sub} accent="sun" />;
  }
  if (!puzzle) return null;
  const orientation = run.side === 'w' ? 'white' : 'black';

  if (dailyDone) {
    return (
      <Layout board={<Board fen={puzzle.fen} orientation={new Chess(puzzle.fen).turn() === 'w' ? 'black' : 'white'} label={t.a11y.boards.daily} />}
        panel={<div className="card flex flex-col gap-4 items-start"><Tico mood="cheer" size={96} /><p className="text-[18px]">{t.puzzles.dailyDone}</p><SecondaryButton to="/puzzles">{t.puzzles.title}</SecondaryButton></div>} />
    );
  }

  return (
    <Layout board={<PuzzleBoard run={run} orientation={orientation} />} panel={
      <div className="card flex flex-col gap-5">
        {mode === 'rated' ? (
          <PuzzleHeader>
            <PuzzleRatingToggle hinted={run.hintLevel > 0 && !run.hintAfterMiss} locked={run.hintAfterMiss || run.feedback !== null || !!result} />
          </PuzzleHeader>
        ) : !result && <PuzzleHeader />}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="label text-muted">{mode === 'daily' ? t.puzzles.daily : `${t.puzzles.diff[player.settings.difficulty]} · ${puzzle.rating}`}</span>
          {mode === 'rated' && (
            <span className="flex items-baseline gap-2">
              <span className="num tracking-[0.01em] text-[22px] px-3 py-1 rounded-[8px] bg-card-soft" aria-label={t.a11y.time}
                style={{ color: run.status === 'playing' && ticking > targetSeconds(puzzle) ? 'var(--bad-text)' : undefined }}>{fmt(ticking)}</span>
              <span className="text-[13px] font-extrabold text-muted">{t.puzzles.target(fmt(targetSeconds(puzzle)))}</span>
            </span>
          )}
        </div>
        {mode === 'rated' && run.hintLevel > 0 && !result && (
          <p role="status" className="sm:hidden text-sm text-muted">{rated && run.hintAfterMiss ? t.puzzles.hintAfterMiss : t.puzzles.hintUnrated}</p>
        )}
        <Coach run={run} tint="var(--sun-tint)">
          {coachLine(run) ?? <Goal p={puzzle} side={run.side} />}
          {mode === 'rated' && run.hintLevel > 0 && (
            <span role="status" className="hidden sm:block mt-1 text-sm font-semibold">{rated && run.hintAfterMiss ? t.puzzles.hintAfterMiss : t.puzzles.hintUnrated}</span>
          )}
        </Coach>
        {result ? (
          <ResultBox {...result} onNext={mode === 'daily' ? () => navigate('/puzzles') : () => { void loadNext(); }}
            nextLabel={mode === 'daily' ? t.puzzles.title : t.puzzles.nextPuzzle} />
        ) : (
          <PrimaryButton className="puzzle-action" color="sun" onClick={run.hint} disabled={run.status !== 'playing'}>{t.common.hint}</PrimaryButton>
        )}
      </div>
    } />
  );
}

function Rush() {
  const player = useStore((s) => s.player);
  const updatePlayer = useStore((s) => s.updatePlayer);
  const record = useRecord();
  const [config, setConfig] = useState<'3' | '5' | 'survival'>('3');
  const [phase, setPhase] = useState<'setup' | 'run' | 'over'>('setup');
  const [score, setScore] = useState(0);
  const [misses, setMisses] = useState(0);
  const [left, setLeft] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const seen = useRef(new Set<string>());
  const queue = useRef<Puzzle[]>([]);
  const fetching = useRef(false);

  const refill = useCallback(async (fromScore: number) => {
    if (fetching.current) return;
    fetching.current = true;
    try {
      const batch = await fetchRushBatch(fromScore, 15, seen.current);
      for (const p of batch) seen.current.add(p.id);
      queue.current.push(...batch);
    } finally {
      fetching.current = false;
    }
  }, []);

  const next = useCallback(async (s: number) => {
    if (!queue.current.length) {
      await refill(s);
    }
    const p = queue.current.shift() ?? null;
    setPuzzle(p);
    if (queue.current.length < 4) {
      void refill(s + queue.current.length + 1);
    }
  }, [refill]);

  const start = async () => {
    setScore(0); setMisses(0); seen.current = new Set(); queue.current = [];
    setLeft(config === 'survival' ? 0 : Number(config) * 60);
    setPhase('run');
    await next(0);
  };

  const over = useCallback((finalScore: number) => {
    setPhase('over');
    const best = player.rushBest?.[config] ?? 0;
    if (finalScore > best) updatePlayer((p) => ({ ...p, rushBest: { ...p.rushBest, [config]: finalScore } }));
  }, [config, player.rushBest, updatePlayer]);

  const onFinish = useCallback(async (r: RunResult) => {
    if (!puzzle) return;
    await record('rush', puzzle, r);
    const s = score + (r.solved ? 1 : 0), mi = misses + (r.solved ? 0 : 1);
    setScore(s); setMisses(mi);
    window.setTimeout(() => { if (mi >= 3) over(s); else void next(s); }, r.solved ? 500 : 1300);
  }, [puzzle, record, score, misses, next, over]);
  const run = useRunner(phase === 'run' ? puzzle : null, onFinish, false);

  useEffect(() => {
    if (phase !== 'run' || config === 'survival') return;
    const id = window.setInterval(() => setLeft((x) => {
      if (x <= 1) { window.clearInterval(id); over(score); return 0; }
      return x - 1;
    }), 1000);
    return () => window.clearInterval(id);
  }, [phase, config, over, score]);

  if (phase === 'setup' || phase === 'over') {
    return (
      <Layout board={<Board fen={puzzle?.fen ?? new Chess().fen()} label={t.a11y.boards.rush} />} panel={
        <div className="card flex flex-col gap-5">
          <header className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 -ml-3">
                <BackLink to="/puzzles" label={t.puzzles.title} />
                <h1 className="h2 !text-[30px]">{phase === 'over' ? t.puzzles.rushOver : t.puzzles.rush}</h1>
              </div>
              <p className="text-muted">{phase === 'over' ? t.puzzles.rushScore(score) : t.puzzles.rushSub}</p>
            </div>
            <Tico mood="time" size={76} />
          </header>
          <div className="grid grid-cols-[1fr_1fr_minmax(max-content,1fr)] gap-2">
            {(['3', '5', 'survival'] as const).map((c) => <Pill key={c} on={config === c} onClick={() => setConfig(c)} className="!px-2">{t.puzzles.rushTime[c]}</Pill>)}
          </div>
          <p className="num text-[16px] text-muted">{t.puzzles.rushBest(player.rushBest?.[config] ?? 0)}</p>
          <PrimaryButton color="berry" onClick={start}>{phase === 'over' ? t.common.retry : t.puzzles.rushStart}</PrimaryButton>
        </div>
      } />
    );
  }

  if (phase === 'run' && !puzzle) {
    return <LoadingScreen title={t.loading.pages.rush.title} sub={t.loading.pages.rush.sub} accent="berry" />;
  }

  return (
    <Layout board={<PuzzleBoard run={run} orientation={run.side === 'w' ? 'white' : 'black'} />} panel={
      <div className="card flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="big-num text-[56px]" aria-label={`${score} solved`}>{score}</span>
            <PlayerPuzzleRating />
          </div>
          <div className="flex flex-col items-end gap-2">
            {config !== 'survival' && <span className="num tracking-[0.01em] text-[24px] px-3 py-1 rounded-[8px] bg-ink text-on-ink" aria-label={t.a11y.timeLeft}>{fmt(left)}</span>}
            <div className="flex gap-1" aria-label={`${3 - misses} lives left`}>
              {[0, 1, 2].map((i) => <Heart key={i} size={26} fill={i < 3 - misses ? 'var(--berry)' : 'none'} color={i < 3 - misses ? 'var(--berry)' : 'var(--line)'} aria-hidden />)}
            </div>
          </div>
        </div>
        {puzzle && <Coach run={run} tint="var(--berry-tint)"><Goal p={puzzle} side={run.side} /></Coach>}
        <SecondaryButton onClick={() => over(score)}>{t.common.close}</SecondaryButton>
      </div>
    } />
  );
}

const RANGES: [number, number][] = [[400, 1000], [1000, 1400], [1400, 1800], [1800, 2200], [2200, 3000]];

function Custom() {
  const [params] = useSearchParams();
  const attempts = useStore((s) => s.attempts);
  const record = useRecord();
  const requested = params.get('theme') ?? '';
  const initialTheme = Object.hasOwn(THEME_LABELS, requested) ? requested : '';
  const choices = initialTheme && !CUSTOM_THEMES.includes(initialTheme) ? [initialTheme, ...CUSTOM_THEMES] : CUSTOM_THEMES;
  const [themes, setThemes] = useState<string[]>(initialTheme ? [initialTheme] : []);
  const [range, setRange] = useState(() => {
    const target = useStore.getState().player.puzzle.value;
    const idx = RANGES.findIndex(([lo, hi]) => target >= lo && target < hi);
    return idx >= 0 ? idx : 1;
  });
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [available, setAvailable] = useState(0);
  const [counting, setCounting] = useState(true);
  const [starting, setStarting] = useState(false);
  const [phase, setPhase] = useState<'setup' | 'run'>('setup');
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [result, setResult] = useState<{ solved: boolean; missed?: boolean; usedHint: boolean; points: number } | null>(null);
  const seen = useRef(new Set<string>());

  const missedIds = useMemo(() => {
    if (!onlyWrong) return [] as string[];
    const missed = new Set<string>();
    for (const a of attempts) if (!a.solved) missed.add(a.puzzleId);
    for (const a of attempts) if (a.solved) missed.delete(a.puzzleId);
    return [...missed];
  }, [attempts, onlyWrong]);

  useEffect(() => {
    if (phase !== 'setup') return;
    if (onlyWrong && !missedIds.length) {
      setAvailable(0);
      setCounting(false);
      return;
    }
    let alive = true;
    setCounting(true);
    const [lo, hi] = RANGES[range];
    void fetchPuzzleCount({
      themes,
      minRating: onlyWrong ? undefined : lo,
      maxRating: onlyWrong ? undefined : hi,
      ids: onlyWrong ? missedIds : undefined,
      exclude: seen.current,
    }).then((n) => { if (alive) { setAvailable(n); setCounting(false); } });
    return () => { alive = false; };
  }, [phase, themes, range, onlyWrong, missedIds]);

  const next = async () => {
    if (onlyWrong && !missedIds.length) { setPhase('setup'); return; }
    setStarting(true);
    try {
      const [lo, hi] = RANGES[range];
      const p = await fetchNextPuzzle({
        mode: 'custom',
        target: (lo + hi) / 2,
        minRating: onlyWrong ? undefined : lo,
        maxRating: onlyWrong ? undefined : hi,
        themes,
        ids: onlyWrong ? missedIds : undefined,
        exclude: seen.current,
      });
      if (!p) { setPhase('setup'); return; }
      seen.current.add(p.id);
      setResult(null); setPuzzle(p); setPhase('run');
    } finally {
      setStarting(false);
    }
  };

  const onFinish = useCallback(async (r: RunResult) => {
    if (!puzzle) return;
    const res = await record('custom', puzzle, r);
    setResult({ solved: r.solved, missed: r.missed, usedHint: r.usedHint, points: res.points });
  }, [puzzle, record]);
  const run = useRunner(phase === 'run' ? puzzle : null, onFinish);

  if (phase === 'setup') {
    const from = params.get('from');
    const backTo = from === 'progress' ? '/progress' : from === 'tactics' ? '/learn/tactics' : '/puzzles';
    const backLabel = from === 'progress' ? t.nav.progress : from === 'tactics' ? t.nav.tactics : t.puzzles.title;
    return (
      <div className="custom-puzzles flex flex-col gap-5">
        <header className="flex items-center gap-3 -ml-3">
          <BackLink to={backTo} label={backLabel} />
          <h1 className="h1">{t.puzzles.customTitle}</h1>
        </header>
        <Card className="custom-builder !p-0 overflow-hidden">
          <div className="p-4 sm:p-6 flex flex-col gap-6 min-w-0">
            <fieldset>
              <legend className="h2 !text-[24px]">{t.puzzles.customThemes}</legend>
              <p className="text-muted mt-1 mb-4">{t.puzzles.customThemeHint}</p>
              <div className="custom-themes grid gap-2">
                {choices.map((th) => (
                  <Pill key={th} on={themes.includes(th)} onClick={() => setThemes((xs) => xs.includes(th) ? xs.filter((x) => x !== th) : [...xs, th])}>
                    {THEME_LABELS[th]}
                  </Pill>
                ))}
              </div>
            </fieldset>
            <div className="border-t-2 border-line pt-5">
              <fieldset disabled={onlyWrong} className="disabled:opacity-50">
                <legend className="h2 !text-[24px] mb-4">{t.puzzles.customRange}</legend>
                <div className="custom-ranges flex flex-wrap gap-2">
                  {RANGES.map(([lo, hi], i) => (
                    <Pill key={lo} on={range === i && !onlyWrong} onClick={() => setRange(i)}>
                      <span className="num">{lo}–{hi}</span>
                    </Pill>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center gap-3 font-bold cursor-pointer min-h-12 mt-3">
                <input type="checkbox" checked={onlyWrong} onChange={(e) => setOnlyWrong(e.target.checked)} className="size-5 accent-[var(--teal)]" />
                {t.puzzles.onlyWrong}
              </label>
            </div>
          </div>
          <div className="custom-summary bg-teal-tint p-5 sm:p-7 flex flex-col items-center justify-center text-center gap-5">
            <div className="flex items-center gap-4">
              <div className={counting ? 'tico-tick' : undefined}>
                <Tico mood={counting ? 'time' : available ? 'think' : 'oops'} size={104} />
              </div>
              <div role="status">
                <div className="big-num text-[48px]">{counting ? '…' : available}</div>
                <div className="text-lg font-extrabold">{counting ? t.loading.countingPuzzles : t.puzzles.available(available)}</div>
              </div>
            </div>
            {counting ? (
              <IndeterminateBar color="var(--teal)" className="w-full max-w-[240px]" />
            ) : (
              <p className="text-ink-2">{available ? t.puzzles.unrated : onlyWrong ? t.puzzles.noMisses : t.puzzles.noneFound}</p>
            )}
            <PrimaryButton color="ink" className="w-full max-w-[340px]" disabled={counting || starting || !available} onClick={next}>
              {starting ? t.common.loading + '…' : t.puzzles.customStart}
            </PrimaryButton>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <Layout board={<PuzzleBoard run={run} orientation={run.side === 'w' ? 'white' : 'black'} />} panel={
      <div className="card flex flex-col gap-5">
        <PuzzleHeader />
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="label text-muted">{t.puzzles.custom}{puzzle ? ` · ${puzzle.rating}` : ''}</span>
          <SecondaryButton className="!min-h-[44px]" onClick={() => setPhase('setup')}>{t.puzzles.customThemes}</SecondaryButton>
        </div>
        {puzzle && <Coach run={run} tint="var(--teal-tint)">{coachLine(run) ?? <Goal p={puzzle} side={run.side} />}</Coach>}
        {result ? <ResultBox {...result} delta={null} onNext={next} /> : <PrimaryButton className="puzzle-action" color="sun" onClick={run.hint} disabled={run.status !== 'playing'}>{t.common.hint}</PrimaryButton>}
      </div>
    } />
  );
}

/** Puzzles from games that went down one of a repertoire's variations, solved from its side. */
function OpeningPuzzles() {
  const [params] = useSearchParams();
  const repId = params.get('rep') ?? '';
  const player = useStore((s) => s.player);
  const record = useRecord();
  const [rep, setRep] = useState<Repertoire | null>(null);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [result, setResult] = useState<{ solved: boolean; missed?: boolean; usedHint: boolean; points: number } | null>(null);
  const [count, setCount] = useState({ solved: 0, tried: 0 });
  const seen = useRef(new Set<string>());

  const next = useCallback(async () => {
    setResult(null);
    let p = await fetchNextPuzzle({ mode: 'opening', repId, target: player.puzzle.value, exclude: seen.current });
    if (!p && seen.current.size > 0) {
      seen.current = new Set();
      p = await fetchNextPuzzle({ mode: 'opening', repId, target: player.puzzle.value });
    }
    if (p) seen.current.add(p.id);
    setPuzzle(p);
    setLoaded(true);
  }, [repId, player.puzzle.value]);

  useEffect(() => {
    seen.current = new Set();
    setLoaded(false);
    void fetchRepertoire(repId).then(setRep);
    void next();
  }, [repId, next]);

  const onFinish = useCallback(async (r: RunResult) => {
    if (!puzzle) return;
    const res = await record('opening', puzzle, r);
    setCount((c) => ({ solved: c.solved + (r.solved ? 1 : 0), tried: c.tried + 1 }));
    setResult({ solved: r.solved, missed: r.missed, usedHint: r.usedHint, points: res.points });
  }, [puzzle, record]);
  const run = useRunner(puzzle, onFinish);

  if (!loaded) {
    return (
      <LoadingScreen
        title={t.loading.puzzlesTitle}
        sub={t.loading.puzzlesSub}
        accent="teal"
        back={<BackLink to="/learn/openings" label={t.nav.openings} />}
      />
    );
  }
  if (!puzzle) return <Card className="flex flex-col gap-4">
    <BackLink to="/learn/openings" label={t.nav.openings} />
    <p>{t.puzzles.noneFound}</p>
  </Card>;
  return (
    <Layout board={<PuzzleBoard run={run} orientation={run.side === 'w' ? 'white' : 'black'} />} panel={
      <div className="card flex flex-col gap-5">
        <PuzzleHeader to={`/learn/openings?o=${repId}`} label={rep?.name ?? t.nav.openings} />
        <div className="flex items-center justify-between gap-2">
          <span className="label text-muted flex-1">{rep?.name ?? t.openings.modes.puzzles} · {puzzle.rating}</span>
          <span className="num text-[16px]">{count.solved}/{count.tried}</span>
        </div>
        <Coach run={run} tint="var(--teal-tint)">{coachLine(run) ?? <Goal p={puzzle} side={run.side} />}</Coach>
        {result ? <ResultBox {...result} delta={null} onNext={() => { void next(); }} /> : <PrimaryButton className="puzzle-action" color="sun" onClick={run.hint} disabled={run.status !== 'playing'}>{t.common.hint}</PrimaryButton>}
      </div>
    } />
  );
}

const opponentName = (p: OwnPuzzle) => p.opponentName || characterById(p.opponentId).first;

const ownGameUrl = (id: string) => `/puzzles/own?game=${encodeURIComponent(id)}`;
/** The next game with something left to solve, other than `gameId`. */
const nextOpen = (all: OwnPuzzle[] | null, gameId: string) =>
  practiceQueue((all ?? []).filter((p) => !p.solved && p.gameId !== gameId)).sort((a, b) => b.playedAt.localeCompare(a.playedAt))[0];

/** One game's puzzles, started right away. A game not checked yet goes to the front of the line. */
function OwnGame({ gameId, fromReview }: { gameId: string; fromReview: boolean }) {
  const { puzzles, current, outcome, failed } = usePuzzleFinder();
  const [queue, setQueue] = useState<OwnPuzzle[] | null>(null);
  const [round, setRound] = useState(0);
  const asked = useRef(false);
  const s = t.ownPuzzles;
  const back = fromReview ? { to: `/review/${encodeURIComponent(gameId)}`, label: t.nav.review } : { to: '/puzzles/own', label: s.title };

  useEffect(() => {
    if (queue || !puzzles) return;
    const mine = puzzles.filter((p) => p.gameId === gameId);
    if (mine.length) setQueue(practiceQueue(mine));
    else if (!asked.current) { asked.current = true; wantPuzzles(gameId); }
  }, [queue, puzzles, gameId]);

  const next = nextOpen(puzzles, gameId);
  if (queue) {
    return <OwnRun key={round} queue={queue} back={back} next={next && { to: ownGameUrl(next.gameId), label: s.nextGame }}
      onAgain={() => { setQueue(practiceQueue((puzzles ?? []).filter((p) => p.gameId === gameId))); setRound((n) => n + 1); }} />;
  }
  const result = asked.current ? outcome[gameId] ?? (failed ? 'failed' : undefined) : failed ? 'failed' : undefined;
  const progress = current?.id === gameId ? current.progress : 0;
  return (
    <div className="flex flex-col gap-5">
      <OwnHeader back={back} />
      <Card className="flex items-center gap-6 flex-wrap">
        <Tico mood={result ? 'oops' : 'think'} size={96} />
        <div role="status" className="flex-1 min-w-0 basis-[240px] flex flex-col gap-3">
          <p className="text-[18px] font-extrabold">{!result ? s.preparing : result === 'none' ? s.none : s.failed}</p>
          {!result && (progress > 0 ? <ProgressBar value={progress} color="var(--cobalt)" /> : <IndeterminateBar color="var(--cobalt)" />)}
          {!result && next && <p className="text-[15px] text-muted">{s.meanwhile}</p>}
        </div>
        {next
          ? <PrimaryButton color="cobalt" to={ownGameUrl(next.gameId)}>{s.solveOther(opponentName(next))}</PrimaryButton>
          : result && <SecondaryButton to={back.to}>{back.label}</SecondaryButton>}
      </Card>
    </div>
  );
}

function OwnHeader({ back }: { back: { to: string; label: string } }) {
  return (
    <header className="flex items-center gap-3 -ml-3">
      <BackLink to={back.to} label={back.label} />
      <h1 className="h1">{t.ownPuzzles.title}</h1>
    </header>
  );
}

/** What is ready to solve now. The search for more goes on by itself and new puzzles just show up. */
function OwnPuzzles() {
  const navigate = useNavigate();
  const practicing = useLocation().state?.ownPractice === true;
  const { puzzles: all, unchecked, current, failed } = usePuzzleFinder();
  const stored = useStore((s) => s.games);
  const [queue, setQueue] = useState<OwnPuzzle[] | null>(null);
  const [round, setRound] = useState(0);
  const [limit, setLimit] = useState(10);
  const [moreLimit, setMoreLimit] = useState(5);
  const s = t.ownPuzzles;
  const back = { to: '/puzzles', label: t.puzzles.title };

  const games = useMemo(() => {
    const by = new Map<string, OwnPuzzle[]>();
    for (const p of all ?? []) by.set(p.gameId, [...(by.get(p.gameId) ?? []), p]);
    return [...by].map(([id, ps]) => ({ id, name: opponentName(ps[0]), at: ps[0].playedAt, open: ps.filter((p) => !p.solved).length }))
      .sort((a, b) => Number(b.open > 0) - Number(a.open > 0) || b.at.localeCompare(a.at));
  }, [all]);
  const checkingId = current?.id;
  const waiting = useMemo(() => {
    const byId = new Map(stored.map((g) => [g.id, g]));
    return unchecked.flatMap((id) => {
      const g = byId.get(id);
      return g ? [{ id, name: opponentOf(g).first, at: g.playedAt }] : [];
    }).sort((a, b) => Number(b.id === checkingId) - Number(a.id === checkingId)); // the one being checked on top
  }, [stored, unchecked, checkingId]);

  const start = () => {
    setQueue(practiceQueue(all ?? []));
    setRound((n) => n + 1);
    if (!practicing || !queue) navigate('/puzzles/own', { state: { ownPractice: true, puzzleBack: '/puzzles/own' } });
  };
  if (practicing && queue) {
    const left = (all ?? []).filter((p) => !p.solved && !queue.some((q) => q.id === p.id)).length;
    return <OwnRun key={round} queue={queue} back={{ to: '/puzzles/own', label: s.title }} onBack={() => navigate(-1)}
      next={left ? { onClick: start, label: s.solveMore(left) } : undefined} onAgain={start} />;
  }
  if (!all && !failed) return <LoadingScreen title={t.loading.puzzlesTitle} sub={t.loading.puzzlesSub} accent="cobalt" />;

  const open = (all ?? []).filter((p) => !p.solved).length;
  const active = waiting.find((g) => g.id === checkingId);
  const searching = !failed && unchecked.length > 0;
  return (
    <div className="flex flex-col gap-5">
      <OwnHeader back={back} />
      {failed && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <p role="alert" className="font-bold text-[var(--bad-text)]">{all ? s.interrupted : s.failed}</p>
          <SecondaryButton onClick={retrySearch}>{s.retry}</SecondaryButton>
        </Card>
      )}
      {all && (!!all.length || !failed) && (
        <Card className="!p-0 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 sm:p-6">
            <div className="flex items-center gap-3 sm:gap-5 flex-1 min-w-0">
              <Tico mood={open ? 'hi' : all.length ? 'cheer' : 'think'} size={72} />
              <div>
                {open ? (
                  <p className="flex items-baseline gap-2 font-extrabold"><span className="big-num text-[40px]">{open}</span>{s.toSolve(open)}</p>
                ) : <p className="text-[18px] font-extrabold">{all.length ? s.allSolved : searching ? s.lookingFirst : stored.length ? s.noneAtAll : s.empty}</p>}
                <p className="flex items-center gap-1.5 text-[14px] text-muted mt-1"><LockKeyhole size={14} className="shrink-0" aria-hidden />{s.private}</p>
              </div>
            </div>
            {all.length > 0
              ? <PrimaryButton color="cobalt" onClick={start}>{open ? t.common.start : s.again}</PrimaryButton>
              : !searching && <PrimaryButton color="cobalt" to="/play">{s.playGame}</PrimaryButton>}
          </div>
          {active && !failed && (
            <Link to={ownGameUrl(active.id)} state={{ puzzleBack: '/puzzles/own' }} className="flex items-center gap-3 px-4 sm:px-6 py-3 bg-cobalt-tint text-[var(--cobalt-text)] no-underline hover:underline text-[15px] font-bold">
              <LoaderCircle size={18} className="motion-safe:animate-spin shrink-0" aria-hidden />
              <span className="flex-1 break-words min-w-0">{s.checking(active.name)}</span>
              <ChevronRight size={18} aria-hidden />
            </Link>
          )}
        </Card>
      )}
      {games.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="h2">{s.byGame}</h2>
          <GameList rows={games.slice(0, limit)} onMore={games.length > limit ? () => setLimit(limit + 10) : undefined} />
        </section>
      )}
      {waiting.length > 0 && (
        <details className="group" open={!games.length}>
          <summary className="flex items-center gap-2 cursor-pointer font-extrabold py-2 list-none">
            <ChevronDown size={18} className="-rotate-90 group-open:rotate-0" aria-hidden />
            {s.waiting} <span className="text-muted tabular-nums">({waiting.length})</span>
          </summary>
          <p className="text-[15px] text-muted mb-3">{!current && !failed ? s.paused : !failed && s.waitingSub}</p>
          <GameList rows={waiting.slice(0, moreLimit)} checkingId={checkingId}
            onMore={waiting.length > moreLimit ? () => setMoreLimit(moreLimit + 10) : undefined} />
        </details>
      )}
    </div>
  );
}

function GameList({ rows, checkingId, onMore }: {
  rows: { id: string; name: string; at: string; open?: number }[];
  checkingId?: string;
  onMore?: () => void;
}) {
  const s = t.ownPuzzles;
  return (
    <Card className="!p-0 divide-y divide-line overflow-hidden">
      {rows.map((g) => (
        <Link key={g.id} to={ownGameUrl(g.id)} state={{ puzzleBack: '/puzzles/own' }} className="px-4 sm:px-6 py-3 flex items-center gap-3 no-underline text-ink hover:bg-card-soft transition-colors">
          <span className="flex-1 min-w-0 sm:flex sm:items-baseline sm:gap-4">
            <span className="block font-extrabold text-[17px] break-words min-w-0">{s.versus(g.name)}</span>
            <span className="block text-[14px] text-muted shrink-0">{new Date(g.at).toLocaleDateString(locale)}</span>
          </span>
          {g.open !== undefined && (g.open > 0
            ? <span className="text-[14px] font-bold rounded-md px-2 py-1 bg-cobalt-tint text-[var(--cobalt-text)]">{s.openN(g.open)}</span>
            : <span className="flex items-center gap-1 text-muted text-[14px] font-bold"><Check size={16} aria-hidden />{s.solved}</span>)}
          {g.id === checkingId && <span className="text-muted text-[14px] font-bold">{s.checkingNow}</span>}
          <ChevronRight size={18} className="text-muted shrink-0" aria-hidden />
        </Link>
      ))}
      {onMore && <button className="w-full p-3 font-bold hover:bg-card-soft" onClick={onMore}>{s.more}</button>}
    </Card>
  );
}

function OwnRun({ queue, back, onBack, next, onAgain }: {
  queue: OwnPuzzle[]; back: { to: string; label: string }; onBack?: () => void;
  /** What to offer once the queue is done; without it, the same puzzles again. */
  next?: { label: string; to?: string; onClick?: () => void }; onAgain: () => void;
}) {
  const recordOwn = useStore((s) => s.recordOwnPuzzle);
  const [i, setI] = useState(0);
  const [clean, setClean] = useState(0);
  const [result, setResult] = useState<{ solved: boolean; missed?: boolean; usedHint: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const puzzle = queue[i] ?? null;
  const s = t.ownPuzzles;

  const onFinish = useCallback((r: RunResult) => {
    if (!puzzle) return;
    if (r.solved && !r.usedHint) setClean((n) => n + 1);
    setResult({ solved: r.solved, missed: r.missed, usedHint: r.usedHint });
    markTried(puzzle.id, r.solved && !r.usedHint);
    recordOwn(puzzle, r).catch(() => setFailed(true));
  }, [puzzle, recordOwn]);
  const run = useRunner(puzzle, onFinish);
  const last = queue[queue.length - 1];

  if (!puzzle) {
    return (
      <Layout board={<Board fen={new Chess(last.fen).fen()} label={t.a11y.boards.puzzle} />} panel={
        <div className="card flex flex-col gap-5">
          <div className="flex items-center gap-4">
            <Tico mood="cheer" size={84} />
            <div>
              <h1 className="h2 !text-[28px]">{s.done}</h1>
              <p className="text-ink-2">{s.doneSub(clean, queue.length)}</p>
            </div>
          </div>
          {failed && <p role="alert" className="font-bold text-[var(--bad-text)]">{s.notSaved}</p>}
          {next
            ? <PrimaryButton color="cobalt" to={next.to} onClick={next.onClick}>{next.label}</PrimaryButton>
            : <PrimaryButton color="cobalt" onClick={onAgain}>{s.again}</PrimaryButton>}
          {onBack ? <SecondaryButton onClick={onBack}>{back.label}</SecondaryButton> : <SecondaryButton to={back.to}>{back.label}</SecondaryButton>}
        </div>
      } />
    );
  }
  const gameInfo = <>{s.versus(opponentName(puzzle))} · {new Date(puzzle.playedAt).toLocaleDateString(locale)}</>;
  return (
    <Layout board={<PuzzleBoard run={run} orientation={run.side === 'w' ? 'white' : 'black'} />} panel={
      <div className="card flex flex-col gap-5">
        <div className="puzzle-nav own-nav flex items-center justify-between gap-2 -ml-3">
          <PuzzleBack to={back.to} label={back.label} onClick={onBack} />
          <span className="hidden sm:inline num text-[15px] text-muted">{s.count(i + 1, queue.length)}</span>
          <details key={puzzle.id} className="sm:hidden group text-center text-sm text-muted">
            <summary className="inline-flex items-center gap-1 min-h-11 cursor-pointer font-bold list-none">
              {s.count(i + 1, queue.length)}
              <ChevronDown size={16} className="group-open:rotate-180" aria-hidden />
            </summary>
            <p className="break-words">{gameInfo}</p>
            {!result && <p>{s.played(puzzle.playedSan)}</p>}
          </details>
        </div>
        <span className="hidden sm:inline label text-muted">{gameInfo}</span>
        <Coach run={run} tint="var(--cobalt-tint)">
          {coachLine(run) ?? <><Goal p={puzzle} side={run.side} /><span className="hidden sm:block mt-1 text-[15px]">{s.played(puzzle.playedSan)}</span></>}
        </Coach>
        {failed && <p role="alert" className="font-bold text-[var(--bad-text)]">{s.notSaved}</p>}
        {result ? (
          <ResultBox {...result} delta={null} onNext={() => { setResult(null); setI(i + 1); }} nextLabel={i + 1 < queue.length ? t.puzzles.nextPuzzle : s.finish} extra={
            <div className="flex items-center gap-3 text-[15px]">
              <RatingBadge rating={puzzle.mistake} size={24} />
              <span>{s.playedShort(puzzle.playedSan)} <Link to={`/review/${encodeURIComponent(puzzle.gameId)}?ply=${puzzle.ply}`} className="font-bold underline text-ink">{s.seeInGame}</Link></span>
            </div>
          } />
        ) : <PrimaryButton className="puzzle-action" color="sun" onClick={run.hint} disabled={run.status !== 'playing'}>{t.common.hint}</PrimaryButton>}
      </div>
    } />
  );
}
