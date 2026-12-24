import PuzzleRatingToggle from '../components/PuzzleRatingToggle';
import BackLink from '../components/BackLink';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { ArrowLeft, Check, ChevronDown, ChevronRight, Heart, LoaderCircle, LockKeyhole, RotateCcw, X } from 'lucide-react';
import Board, { LAND_MS, checkSquare, mateSquare, type BoardMove } from '../components/Board';
import { Layout } from './Play';
import { Card, Pill, PrimaryButton, ProgressBar, SecondaryButton, Tico } from '../components/ui';
import { useAuth } from '../lib/auth';
import { IndeterminateBar, LoadingScreen } from '../components/Loading';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { fetchRepertoire, type Repertoire } from '../lib/repertoire';
import { CUSTOM_THEMES, THEME_LABELS, fetchDailyPuzzle, fetchNextPuzzle, fetchPuzzleCount, fetchRushBatch, mateIn } from '../lib/puzzles';
import { isProvisional, ratePuzzle, speedOf, targetSeconds, type Speed } from '../lib/puzzleRating';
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
/** `solved` is a clean solve; `missed` means a wrong move came first, then the solution. */
interface RunResult { solved: boolean; usedHint: boolean; hintAfterMiss: boolean; seconds: number; correctMoves: number; missed?: boolean }
/** The attempt is saved this long after the last move: the work must not land in the middle of the animation. */
const SAVE_AFTER_MS = 560;
/** The opponent answers this long after a right move. */
const REPLY_MS = 250;

/**
 * Plays one puzzle: the opponent's first move, then the player's moves with automatic replies.
 * With `retry`, a wrong move does not end it: the player tries again and can still finish,
 * but the attempt counts as missed. Rush passes false: a mistake costs a life.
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
  /** The outcome, known the moment the last move is made. */
  const [done, setDone] = useState<RunResult | null>(null);
  /** Playing a finished puzzle again: nothing is recorded. */
  const [practice, setPractice] = useState(false);
  const [round, setRound] = useState(0);
  /** Goes up with each new puzzle: its board starts fresh, so pieces don't slide over from the last one. */
  const [boardNo, setBoardNo] = useState(0);
  const lastPuzzle = useRef<Puzzle | null>(null);
  const saving = useRef<{ id: number; save: () => void } | null>(null);
  /** A wrong move is on the board and about to slide back: no moves until it has. */
  const [undoing, setUndoing] = useState(false);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  useEffect(() => {
    if (!puzzle) return;
    if (lastPuzzle.current !== puzzle) { setPractice(false); setBoardNo((n) => n + 1); }
    lastPuzzle.current = puzzle;
    finished.current = false;
    missed.current = false;
    setDone(null);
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
    }, 400);
    return () => window.clearTimeout(id);
  }, [puzzle, round]);

  /** `reacted`: the move got a reaction, which brings its own sound and animation. */
  const end = useCallback((solved: boolean, correct: number, reacted: boolean) => {
    if (finished.current) return;
    finished.current = true;
    setStatus(solved ? 'solved' : 'failed');
    const r: RunResult = {
      solved: solved && !missed.current, missed: solved && missed.current,
      usedHint: hintLevel > 0, hintAfterMiss, seconds: Math.round((performance.now() - started.current) / 1000), correctMoves: correct,
    };
    setDone(r);
    if (!reacted) { if (solved) sound.playSuccess(); else sound.playError(); }
    if (practice) return;
    const save = () => { saving.current = null; onFinish(r); };
    saving.current = { id: window.setTimeout(save, reacted ? SAVE_AFTER_MS : 0), save };
  }, [onFinish, hintLevel, hintAfterMiss, practice]);

  /** Saves a finished attempt right now: the player is moving on before the animation ends. */
  const flush = () => {
    if (!saving.current) return;
    window.clearTimeout(saving.current.id);
    saving.current.save();
  };
  const replay = () => { flush(); setPractice(true); setRound((n) => n + 1); };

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
        // The player looks again; the attempt no longer counts as a clean solve.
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
        }, LAND_MS + 450);
        later(() => setUndoing(false), LAND_MS + 570);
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
    window.setTimeout(() => {
      const r = c.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
      playMoveSound(r);
      setFen(c.fen());
      setLastMove({ from: r.from, to: r.to });
    }, REPLY_MS);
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
  return { fen, lastMove, status, canMove, onMove, hint, hintLevel, hintAfterMiss, shake, feedback, arrows, highlights, landing, landed, onLanding, side, done, practice, flush, replay, boardNo };
}

/** The rating change of the puzzle on the board. One that arrives after the player moved on is dropped. */
function useDelta(puzzle: Puzzle | null): [number | null, (delta: number) => void] {
  const [entry, setEntry] = useState<{ puzzle: Puzzle; delta: number } | null>(null);
  const set = useCallback((delta: number) => { if (puzzle) setEntry({ puzzle, delta }); }, [puzzle]);
  return [entry && entry.puzzle === puzzle ? entry.delta : null, set];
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

/** Records an attempt and returns the rating change. */
function useRecord() {
  const recordAttempt = useStore((s) => s.recordAttempt);
  const player = useStore((s) => s.player);
  return useCallback(async (mode: Mode, p: Puzzle, r: RunResult) => {
    const raisesBest = r.solved && !r.usedHint && p.rating > (player.puzzleBest ?? 0);
    const kind = mode === 'opening' ? 'custom' : mode;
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
      puzzleId: p.id, mode: kind, solved: r.solved, usedHint: r.usedHint, seconds: r.seconds, ratingDelta,
      at: new Date().toISOString(), themes: p.themes, rating: p.rating,
    };
    await recordAttempt(a, { ratingFn, mode, missed: r.missed, hintAfterMiss: r.hintAfterMiss, correctMoves: r.correctMoves });
    return ratingDelta;
  }, [player, recordAttempt]);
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
  const fx = usePrefs((s) => s.puzzleFx);
  // Once per position, not on every tick of the timer.
  const [mate, check] = useMemo(() => {
    if (!run.fen) return [null, null];
    const m = mateSquare(run.fen);
    return [m, m ? null : checkSquare(run.fen)];
  }, [run.fen]);
  if (!run.fen) return <div className="aspect-square rounded-[10px] bg-card-soft" />;
  const solved = fx !== 'off' && run.status === 'solved' && run.lastMove ? { square: run.lastMove.to, label: t.puzzles.solved } : null;
  // Neither a new puzzle nor a change of perspective may slide the pieces across the board.
  return <Board key={`${run.boardNo}-${orientation}`} fen={run.fen} orientation={orientation} lastMove={run.lastMove} interactive={run.canMove} onMove={run.onMove}
    arrows={run.arrows} highlights={run.highlights} shake={run.shake} mate={mate} check={check} label={t.a11y.boards.puzzle}
    outcome={run.status === 'solved' ? run.side : null} landing={run.landing} onLanding={run.onLanding} solved={solved} />;
}

/**
 * Otto in the puzzle coach bubble: whose turn it is, then the result. Always a headline and a line in
 * a box of the same size, so nothing around it moves when the words change.
 */
function Coach({ run, puzzle, note, speed }: { run: ReturnType<typeof useRunner>; puzzle: Puzzle; /** Said instead of the goal where there is room. */ note?: string; speed?: Speed }) {
  const fx = usePrefs((s) => s.puzzleFx);
  const s = t.puzzles;
  const { done } = run;
  const finished = !!done && (done.solved || done.missed);
  let tone = 'turn', title = s.turn(t.common.side[run.side]), line: ReactNode;
  if (done) {
    tone = finished ? 'good' : 'bad';
    title = finished ? s.solved : s.failed;
    line = !finished ? s.wrong : done.missed ? s.afterSlip : done.usedHint ? s.afterHint : speed ? s.speed[speed] : s.praise[done.seconds % s.praise.length];
  } else if (run.status === 'playing' && run.feedback) {
    tone = run.feedback;
    [title, line] = run.feedback === 'good' ? s.correct : s.tryAgain;
  } else if (run.status === 'playing' && run.hintLevel > 0) {
    title = t.common.hint;
    line = run.hintLevel === 1 ? s.hintPiece : s.hintArrow;
  } else {
    const aim = s.aim(mateIn(puzzle));
    line = note ? <><span className="sm:hidden">{aim}</span><span className="hidden sm:inline">{note}</span></> : aim;
  }
  return (
    <div className="puzzle-coach">
      <div className="coach-words" aria-live="polite">
        {/* A new key replays the entrance, so the eye is called each time there is something new to read. */}
        <div key={`${tone}-${title}-${run.hintLevel}`} className={tone === 'turn' ? undefined : 'coach-swap'}>
          <p className={`coach-title ${tone}`}>{title}</p>
          <p className="coach-line">{line}</p>
        </div>
      </div>
      <OttoCoach peek cue={fx === 'off' ? null : run.landed} size={84} alt={t.a11y.otto} />
    </div>
  );
}

/** The button under the board: the hint while solving; try again and next as soon as it is over. */
function PuzzleActions({ run, onNext, nextLabel = t.puzzles.nextPuzzle }: { run: ReturnType<typeof useRunner>; onNext: () => void | Promise<void>; nextLabel?: string }) {
  const [busy, setBusy] = useState(false);
  if (!run.done) return <PrimaryButton className="puzzle-action" color="sun" onClick={run.hint} disabled={run.status !== 'playing'}>{t.common.hint}</PrimaryButton>;
  const go = async () => {
    run.flush();
    setBusy(true);
    try { await onNext(); } finally { setBusy(false); }
  };
  return (
    <div className="puzzle-action flex gap-2">
      <SecondaryButton onClick={run.replay} disabled={busy} aria-label={t.puzzles.replay} title={t.puzzles.replay} className="!px-4"><RotateCcw size={20} aria-hidden /></SecondaryButton>
      <PrimaryButton className="flex-1" color="sun" onClick={() => { void go(); }} disabled={busy}>{nextLabel}</PrimaryButton>
    </div>
  );
}

/** One labelled number in the row under the button. */
function Stat({ label, children }: { label: string; children: ReactNode }) {
  return <div className="stat"><span className="stat-label">{label}</span><span className="stat-value num">{children}</span></div>;
}

function PlayerPuzzleRating({ delta }: { delta?: number | null }) {
  const rating = useStore(s => s.player.puzzle);
  return (
    <Stat label={t.puzzles.yourRating}>
      {rating.value}{isProvisional(rating) ? '?' : ''}
      {typeof delta === 'number' && <span role="status" className="rating-change" style={{ color: delta < 0 ? 'var(--bad-text)' : delta > 0 ? 'var(--good-text)' : undefined }}>{t.puzzles.ratingDelta(delta)}</span>}
    </Stat>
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

function Single({ mode }: { mode: 'rated' | 'daily' }) {
  const navigate = useNavigate();
  const rated = usePrefs(s => s.ratedPuzzles);
  const player = useStore((s) => s.player);
  const record = useRecord();
  const seen = useMemo(() => new Set(useStore.getState().attempts.map((a) => a.puzzleId)), []);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [dailyDone, setDailyDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [delta, setDelta] = useDelta(puzzle);

  /** Only the latest request may show its puzzle, or a slower one would replace it on screen. */
  const request = useRef(0);
  const loadNext = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    try {
      if (mode === 'daily') {
        const res = await fetchDailyPuzzle();
        if (id !== request.current) return;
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
        if (id !== request.current) return;
        if (p) seen.add(p.id);
        setPuzzle(p);
      }
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [mode, seen]);

  useEffect(() => { void loadNext(); }, [loadNext]);

  const onFinish = useCallback(async (r: RunResult) => {
    if (!puzzle) return;
    // Keep selecting puzzles at the chosen difficulty. Save unrated attempts as practice.
    const attemptMode = mode === 'rated' && (!rated || (r.usedHint && !r.hintAfterMiss)) ? 'custom' : mode;
    const change = await record(attemptMode, puzzle, r);
    if (attemptMode === 'rated') setDelta(change);
  }, [puzzle, record, mode, rated, setDelta]);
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
        <Coach run={run} puzzle={puzzle} speed={mode === 'rated' && run.done ? speedOf(puzzle, run.done.seconds) : undefined} />
        <PuzzleActions run={run} onNext={mode === 'daily' ? () => navigate('/puzzles') : loadNext}
          nextLabel={mode === 'daily' ? t.puzzles.title : t.puzzles.nextPuzzle} />
        <div className="puzzle-stats">
          <PlayerPuzzleRating delta={mode === 'rated' && run.done && !run.practice ? delta : null} />
          <Stat label={mode === 'daily' ? t.puzzles.daily : t.puzzles.diff[player.settings.difficulty]}>{puzzle.rating}</Stat>
          {mode === 'rated' && (
            <>
              <Stat label={t.puzzles.timeTarget(fmt(targetSeconds(puzzle)))}>
                <span style={{ color: run.status === 'playing' && ticking > targetSeconds(puzzle) ? 'var(--bad-text)' : undefined }}>{fmt(ticking)}</span>
              </Stat>
              <PuzzleRatingToggle hinted={run.hintLevel > 0 && !run.hintAfterMiss && !run.practice} locked={run.hintAfterMiss || run.feedback !== null || !!run.done || run.practice} />
            </>
          )}
        </div>
        {mode === 'rated' && run.hintLevel > 0 && !run.done && !run.practice && (
          <p role="status" className="text-sm text-muted">{rated && run.hintAfterMiss ? t.puzzles.hintAfterMiss : t.puzzles.hintUnrated}</p>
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
    window.setTimeout(() => { if (mi >= 3) over(s); else void next(s); }, r.solved ? 250 : 1000);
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
        {puzzle && <Coach run={run} puzzle={puzzle} />}
        <SecondaryButton className="puzzle-action" onClick={() => over(score)}>{t.common.close}</SecondaryButton>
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
      setPuzzle(p); setPhase('run');
    } finally {
      setStarting(false);
    }
  };

  const onFinish = useCallback(async (r: RunResult) => {
    if (!puzzle) return;
    await record('custom', puzzle, r);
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
        {puzzle && <Coach run={run} puzzle={puzzle} />}
        <PuzzleActions run={run} onNext={next} />
        <div className="puzzle-stats">
          <PlayerPuzzleRating />
          {puzzle && <Stat label={t.puzzles.custom}>{puzzle.rating}</Stat>}
          <SecondaryButton className="!min-h-[44px]" onClick={() => setPhase('setup')}>{t.puzzles.customThemes}</SecondaryButton>
        </div>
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
  const [count, setCount] = useState({ solved: 0, tried: 0 });
  const seen = useRef(new Set<string>());

  /** Only the latest request may show its puzzle. */
  const request = useRef(0);
  const next = useCallback(async () => {
    const id = ++request.current;
    let p = await fetchNextPuzzle({ mode: 'opening', repId, target: player.puzzle.value, exclude: seen.current });
    if (!p && seen.current.size > 0) {
      seen.current = new Set();
      p = await fetchNextPuzzle({ mode: 'opening', repId, target: player.puzzle.value });
    }
    if (id !== request.current) return;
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
    await record('opening', puzzle, r);
    setCount((c) => ({ solved: c.solved + (r.solved ? 1 : 0), tried: c.tried + 1 }));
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
        <Coach run={run} puzzle={puzzle} />
        <PuzzleActions run={run} onNext={next} />
        <div className="puzzle-stats">
          <PlayerPuzzleRating />
          <Stat label={rep?.name ?? t.openings.modes.puzzles}>{puzzle.rating}</Stat>
          <Stat label={t.puzzles.solved.replace('!', '')}>{count.solved}/{count.tried}</Stat>
        </div>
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
  const [failed, setFailed] = useState(false);
  const puzzle = queue[i] ?? null;
  const s = t.ownPuzzles;

  const onFinish = useCallback((r: RunResult) => {
    if (!puzzle) return;
    if (r.solved && !r.usedHint) setClean((n) => n + 1);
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
            {!run.done && <p>{s.played(puzzle.playedSan)}</p>}
          </details>
        </div>
        <span className="hidden sm:inline label text-muted">{gameInfo}</span>
        <Coach run={run} puzzle={puzzle} note={s.played(puzzle.playedSan)} />
        {failed && <p role="alert" className="font-bold text-[var(--bad-text)]">{s.notSaved}</p>}
        <PuzzleActions run={run} onNext={() => setI(i + 1)} nextLabel={i + 1 < queue.length ? t.puzzles.nextPuzzle : s.finish} />
        {run.done && (
          <div className="flex items-center gap-3 text-[15px] fade-up">
            <RatingBadge rating={puzzle.mistake} size={24} />
            <span>{s.playedShort(puzzle.playedSan)} <Link to={`/review/${encodeURIComponent(puzzle.gameId)}?ply=${puzzle.ply}`} className="font-bold underline text-ink">{s.seeInGame}</Link></span>
          </div>
        )}
      </div>
    } />
  );
}
