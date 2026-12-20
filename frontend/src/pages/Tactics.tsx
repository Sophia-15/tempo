import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { Lightbulb, Puzzle as PuzzleIcon, RotateCcw, Sparkles } from 'lucide-react';
import BackLink from '../components/BackLink';
import Board, { checkSquare, mateSquare, type BoardMove } from '../components/Board';
import StudyCard, { StudyGrid } from '../components/StudyCard';
import { Card, Chip, CoachBubble, Pill, PrimaryButton, SecondaryButton } from '../components/ui';
import { Layout } from './Play';
import { TACTICS, type TacticCategory, type TacticMotif } from '../content/tactics';
import { t } from '../content/strings';
import { useStore } from '../lib/store';
import { themeStats } from '../lib/puzzles';
import { playMoveSound, sound } from '../lib/sound';
import type { Arrow } from '../lib/types';

type Filter = 'all' | TacticCategory;

export default function Tactics() {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<Filter>('all');
  const attempts = useStore((s) => s.attempts);
  const remoteStats = useStore((s) => s.remoteThemeStats);

  const accuracyByTheme = useMemo(() => {
    const map = new Map<string, { pct: number; n: number }>();
    const rows = remoteStats ?? themeStats(attempts, 1);
    for (const r of rows) map.set(r.theme, { pct: r.pct, n: r.n });
    return map;
  }, [attempts, remoteStats]);

  const active = TACTICS.find((m) => m.id === params.get('t'));
  if (active) {
    return (
      <TacticLesson
        key={active.id}
        motif={active}
        accuracy={accuracyByTheme.get(active.id)}
      />
    );
  }

  const shown = filter === 'all' ? TACTICS : TACTICS.filter((m) => m.category === filter);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="h1">{t.tactics.title}</h1>
          <p className="text-[18px] text-ink-2 mt-1">{t.tactics.sub}</p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t.tactics.filterLabel}>
          {(['all', 'fundamentals', 'intermediate', 'finishing'] as Filter[]).map((f) => (
            <Pill key={f} on={filter === f} onClick={() => setFilter(f)}>
              {t.tactics.categories[f]}
            </Pill>
          ))}
        </div>
      </div>

      <StudyGrid>
        {shown.map((m) => {
          const stat = accuracyByTheme.get(m.id);
          return (
            <StudyCard
              key={m.id}
              title={m.title}
              fen={m.fen}
              tint={m.tint}
              accent={m.accent}
              onOpen={() => setParams({ t: m.id })}
            >
              <p className="text-[15px] text-muted leading-snug">{m.tagline}</p>
              <div className="mt-auto pt-1 flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[14px] font-extrabold text-ink">
                  <Sparkles size={15} aria-hidden />
                  {t.tactics.tryIt}
                </span>
                {stat && (
                  <Chip bg="var(--card-soft)" fg="var(--ink-2)">
                    <span className="num">{stat.pct}%</span>
                  </Chip>
                )}
              </div>
            </StudyCard>
          );
        })}
      </StudyGrid>
    </div>
  );
}

function TacticLesson({ motif, accuracy }: {
  motif: TacticMotif;
  accuracy?: { pct: number; n: number };
}) {
  const [ply, setPly] = useState(0);
  const [wrong, setWrong] = useState(false);
  const [shake, setShake] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  const fen = useMemo(() => {
    const c = new Chess(motif.fen);
    for (let i = 0; i < ply; i++) c.move(motif.moves[i]);
    return c.fen();
  }, [motif.fen, motif.moves, ply]);

  const done = ply >= motif.moves.length;
  const myTurn = !done && ply % 2 === 0;

  // Automatic opponent reply after the player's move.
  useEffect(() => {
    if (done || myTurn) return;
    const id = window.setTimeout(() => {
      const c = new Chess(fen);
      const mv = c.move(motif.moves[ply]);
      playMoveSound(mv);
      setLastMove({ from: mv.from, to: mv.to });
      setPly((p) => p + 1);
    }, 550);
    return () => window.clearTimeout(id);
  }, [done, myTurn, fen, motif.moves, ply]);

  const expected = useMemo(() => {
    if (!myTurn) return null;
    const c = new Chess(fen);
    return c.move(motif.moves[ply]);
  }, [myTurn, fen, motif.moves, ply]);

  const onMove = (bm: BoardMove) => {
    if (!myTurn || !expected) return;
    if (bm.san === expected.san) {
      playMoveSound(bm.move);
      setWrong(false);
      setShowHint(false);
      setLastMove({ from: bm.from, to: bm.to });
      const nextPly = ply + 1;
      setPly(nextPly);
      if (nextPly >= motif.moves.length) sound.playSuccess();
      return;
    }
    setWrong(true);
    setShake((s) => s + 1);
    sound.playError();
  };

  const reset = () => {
    setPly(0);
    setWrong(false);
    setShowHint(false);
    setLastMove(null);
  };

  const mate = mateSquare(fen);
  const arrows: Arrow[] = showHint && expected
    ? [{ from: expected.from, to: expected.to, color: 'var(--arrow-best)' }]
    : [];

  const coachTint = done ? 'var(--good-tint)' : wrong ? 'var(--bad-tint)' : motif.tint;
  const coachText = done
    ? motif.doneLine
    : wrong
      ? t.learn.tryAgain
      : ply > 0 && myTurn
        ? t.tactics.finishIt
        : motif.prompt;

  return (
    <Layout
      board={
        <Board
          fen={fen}
          orientation="white"
          interactive={myTurn}
          movable="w"
          onMove={onMove}
          lastMove={lastMove}
          mate={mate}
          check={mate ? null : checkSquare(fen)}
          arrows={arrows}
          shake={shake}
          label={motif.title}
        />
      }
      panel={
        <Card className="flex flex-col gap-4">
          <header className="flex items-center gap-2 -ml-3">
            <BackLink to="/learn/tactics" label={t.tactics.title} />
            <h1 className="h2 flex-1 min-w-0 truncate">{motif.title}</h1>
            {accuracy && (
              <Chip bg="var(--card-soft)" fg="var(--ink-2)">
                <span className="num">{accuracy.pct}%</span>
              </Chip>
            )}
          </header>

          <CoachBubble tint={coachTint}>{coachText}</CoachBubble>

          <div className="flex flex-col gap-2">
            <p className="text-[16px] text-ink leading-relaxed">{motif.explanation}</p>
            <div className="rounded-[12px] p-3.5 bg-card-soft flex items-start gap-2.5">
              <Lightbulb size={18} aria-hidden className="shrink-0 mt-0.5 text-[var(--sun-text)]" />
              <div className="text-[14px] leading-snug text-ink-2">
                <strong className="text-ink">{t.tactics.spotTitle}: </strong>
                {motif.spotTip}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            {!done ? (
              <SecondaryButton onClick={() => setShowHint(true)} disabled={!myTurn || showHint}>
                <Lightbulb size={18} aria-hidden /> {t.common.hint}
              </SecondaryButton>
            ) : (
              <SecondaryButton onClick={reset}>
                <RotateCcw size={18} aria-hidden /> {t.common.reset}
              </SecondaryButton>
            )}
            <PrimaryButton
              color="coral"
              small
              className="flex-1 !mb-0"
              to={`/puzzles/custom?theme=${encodeURIComponent(motif.id)}&from=tactics`}
            >
              <PuzzleIcon size={18} aria-hidden /> {t.tactics.practice(motif.title)}
            </PrimaryButton>
          </div>
        </Card>
      }
    />
  );
}
