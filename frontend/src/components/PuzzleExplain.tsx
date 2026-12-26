import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Cpu, Hash, Send, X } from 'lucide-react';
import { CharacterAvatar, Chip, PrimaryButton, SecondaryButton } from './ui';
import { OTTO } from '../content/characters';
import { t } from '../content/strings';
import { useAuth } from '../lib/auth';
import { buildCoachContext, formatExternalPrompt, parsePuzzlePosition } from '../lib/ai';
import {
  askCustomWhatIf,
  buildPuzzleWalkthrough,
  fetchWalkthroughCopy,
  type PuzzleWalkthrough,
  type WalkthroughWhatIf,
} from '../lib/puzzleWalkthrough';
import { THEME_LABELS } from '../lib/puzzles';
import { sound } from '../lib/sound';
import type { Arrow, Puzzle } from '../lib/types';

function playSanSound(san?: string) {
  if (!san) { sound.playMove(); return; }
  if (san.includes('+') || san.includes('#')) sound.playCheck();
  else if (san.includes('=')) sound.playPromote();
  else if (san.startsWith('O-O')) sound.playCastle();
  else if (san.includes('x')) sound.playCapture();
  else sound.playMove();
}

export interface WalkthroughBoardView {
  fen: string;
  lastMove: { from: string; to: string } | null;
  arrows: Arrow[];
}

export interface WalkthroughController {
  walkthrough: PuzzleWalkthrough | null;
  loading: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
  requestOpen: () => void;
  /** -1 = Before, 0..steps.length-1 = move index */
  stepIndex: number;
  setStepIndex: (i: number) => void;
  whatIfIndex: number | null;
  setWhatIfIndex: (i: number | null) => void;
  addWhatIf: (wi: WalkthroughWhatIf) => void;
  boardView: WalkthroughBoardView | null;
}

/**
 * On-demand puzzle explanation controller:
 * - Zero API/Stockfish calls until the user explicitly clicks "Show me on the board"
 * - Builds deterministic facts/arrows/points and fetches cached + fact-checked AI copy once
 */
export function usePuzzleWalkthrough(
  puzzle: Puzzle | null,
  done: { solved: boolean; missed?: boolean; usedHint: boolean } | null,
  wrongMoves: string[],
): WalkthroughController {
  const authStatus = useAuth((s) => s.status);
  const [walkthrough, setWalkthrough] = useState<PuzzleWalkthrough | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [whatIfIndex, setWhatIfIndex] = useState<number | null>(null);

  // Reset when puzzle changes or restarts.
  useEffect(() => {
    setWalkthrough(null);
    setLoading(false);
    setOpen(false);
    setStepIndex(0);
    setWhatIfIndex(null);
  }, [puzzle?.id, done === null]);

  const requestOpen = () => {
    if (!puzzle || loading) return;
    if (walkthrough && walkthrough.puzzleId === puzzle.id) {
      setStepIndex(0);
      setWhatIfIndex(null);
      setOpen(true);
      return;
    }
    const targetId = puzzle.id;
    setLoading(true);
    void (async () => {
      try {
        const wt = await buildPuzzleWalkthrough(puzzle, wrongMoves);
        const finalWt = authStatus === 'authenticated' ? await fetchWalkthroughCopy(wt) : wt;
        setWalkthrough((cur) => {
          // Ignore stale result if the user already moved to another puzzle.
          if (puzzle.id !== targetId) return cur;
          return finalWt;
        });
        setStepIndex(0);
        setWhatIfIndex(null);
        setOpen(true);
      } finally {
        setLoading(false);
      }
    })();
  };

  const boardView = useMemo<WalkthroughBoardView | null>(() => {
    if (!open || !walkthrough) return null;
    if (whatIfIndex !== null && walkthrough.whatIfs[whatIfIndex]) {
      const wi = walkthrough.whatIfs[whatIfIndex];
      return { fen: wi.fen, lastMove: wi.lastMove, arrows: wi.arrows };
    }
    if (stepIndex < 0) {
      return { fen: walkthrough.beforeFen, lastMove: walkthrough.beforeLastMove, arrows: [] };
    }
    const st = walkthrough.steps[stepIndex];
    if (!st) return null;
    return { fen: st.fen, lastMove: st.lastMove, arrows: st.arrows };
  }, [open, walkthrough, stepIndex, whatIfIndex]);

  const addWhatIf = (wi: WalkthroughWhatIf) => {
    setWalkthrough((prev) => {
      if (!prev) return prev;
      const next = [...prev.whatIfs, wi];
      setWhatIfIndex(next.length - 1);
      return { ...prev, whatIfs: next };
    });
  };

  return { walkthrough, loading, open, setOpen, requestOpen, stepIndex, setStepIndex, whatIfIndex, setWhatIfIndex, addWhatIf, boardView };
}

/** Compact footer row: theme chips (after solve) + clickable #ID badge. */
export function PuzzleMetaBar({ puzzle, revealed, right }: { puzzle: Puzzle; revealed: boolean; right?: React.ReactNode }) {
  const [copiedId, setCopiedId] = useState(false);
  const s = t.puzzles;

  const themes = useMemo(() => {
    if (!revealed) return [];
    return puzzle.themes.filter((th) => Object.hasOwn(THEME_LABELS, th)).slice(0, 3);
  }, [puzzle.themes, revealed]);

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(puzzle.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 flex-wrap text-[12px] font-bold text-muted">
      <div className="flex items-center gap-1.5 flex-wrap">
        {themes.map((th) => (
          <Chip key={th} bg="var(--card-soft)" fg="var(--ink-2)" className="!text-[12px] !py-0.5 !px-2.5">
            {THEME_LABELS[th]}
          </Chip>
        ))}
        <button
          type="button"
          onClick={() => { void copyId(); }}
          title={s.copyId}
          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-[6px] bg-transparent text-muted hover:text-ink transition-colors cursor-pointer mono text-[12px] border-0"
        >
          {copiedId ? <Check size={12} aria-hidden /> : <Hash size={12} aria-hidden />}
          <span>{copiedId ? s.idCopied : puzzle.id}</span>
        </button>
      </div>
      {right}
    </div>
  );
}

/** Compact on-demand button shown after finishing — zero API calls until clicked. */
export function WhySummaryCard({ puzzle, ctrl }: { puzzle: Puzzle; ctrl: WalkthroughController }) {
  const s = t.puzzles;
  const wt = ctrl.walkthrough;
  const firstMoveSan = useMemo(() => {
    if (wt?.firstMoveSan) return wt.firstMoveSan;
    return parsePuzzlePosition(puzzle).solution[0] ?? '';
  }, [wt?.firstMoveSan, puzzle]);

  if (!firstMoveSan) return null;

  return (
    <div
      className="rounded-[14px] p-3.5 flex flex-col gap-3 fade-up"
      style={{ background: 'var(--cobalt-tint)' }}
    >
      <div className="flex items-center gap-3">
        <CharacterAvatar src={OTTO.avatar} alt={t.a11y.otto} size={40} />
        <div className="min-w-0 flex-1">
          <p className="font-display font-extrabold text-[17px] leading-tight text-ink" style={{ fontFamily: 'var(--font-display)' }}>
            {s.whyMove(firstMoveSan)}
          </p>
          {wt && (
            <p className="text-[13px] text-ink-2 font-semibold mt-0.5 leading-snug">
              {wt.idea}
            </p>
          )}
        </div>
      </div>
      <PrimaryButton
        color="cobalt"
        small
        disabled={ctrl.loading}
        className="w-full !min-h-[44px] !text-[15px]"
        onClick={ctrl.requestOpen}
      >
        {ctrl.loading ? '…' : s.showOnBoard}
      </PrimaryButton>
    </div>
  );
}

/** Full interactive walkthrough card replacing the puzzle panel when open. */
export function PuzzleWalkthroughPanel({
  puzzle,
  wrongMoves,
  ctrl,
  onNextPuzzle,
}: {
  puzzle: Puzzle;
  wrongMoves: string[];
  ctrl: WalkthroughController;
  onNextPuzzle?: () => void | Promise<void>;
}) {
  const authStatus = useAuth((s) => s.status);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [customQ, setCustomQ] = useState('');
  const [asking, setAsking] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const s = t.puzzles;
  const wt = ctrl.walkthrough;

  const analysisUrl = useMemo(() => {
    const { fen, side } = parsePuzzlePosition(puzzle);
    const qs = new URLSearchParams({ fen });
    if (puzzle.moves.length > 1) qs.set('moves', puzzle.moves.slice(1).join(' '));
    if (side === 'b') qs.set('flip', '1');
    return `/analysis?${qs.toString()}`;
  }, [puzzle]);

  if (!wt) return null;

  const { stepIndex, setStepIndex, whatIfIndex, setWhatIfIndex } = ctrl;
  const inWhatIf = whatIfIndex !== null;
  const isLastStep = !inWhatIf && stepIndex >= wt.steps.length - 1;

  const selectStep = (idx: number) => {
    setWhatIfIndex(null);
    setStepIndex(idx);
    playSanSound(idx >= 0 ? wt.steps[idx]?.san : undefined);
  };

  const selectWhatIf = (idx: number | null) => {
    setWhatIfIndex(idx);
    if (idx !== null) sound.playMove();
    else playSanSound(stepIndex >= 0 ? wt.steps[stepIndex]?.san : undefined);
  };

  const handlePrev = () => {
    if (inWhatIf) {
      selectWhatIf(null);
      return;
    }
    const nextIdx = Math.max(-1, stepIndex - 1);
    if (nextIdx !== stepIndex) selectStep(nextIdx);
  };

  const handlePrimary = async () => {
    if (inWhatIf) {
      selectWhatIf(null);
      return;
    }
    if (!isLastStep) {
      selectStep(stepIndex + 1);
      return;
    }
    if (onNextPuzzle) {
      if (advancing) return;
      setAdvancing(true);
      try {
        await onNextPuzzle();
      } finally {
        setAdvancing(false);
      }
    } else {
      selectStep(0);
    }
  };

  const handleCopyPrompt = async () => {
    const ctx = await buildCoachContext(puzzle, wrongMoves);
    try {
      await navigator.clipboard.writeText(formatExternalPrompt(ctx));
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleAskCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = customQ.trim();
    if (!q || asking) return;
    setAsking(true);
    try {
      const currentFen = ctrl.boardView?.fen ?? wt.beforeFen;
      const item = await askCustomWhatIf(wt, currentFen, q, authStatus === 'authenticated');
      ctrl.addWhatIf(item);
      setCustomQ('');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="card flex flex-col gap-4" data-puzzle-walkthrough>
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="h2 !text-[24px]">{s.whyMove(wt.firstMoveSan)}</h2>
        <button
          type="button"
          onClick={() => ctrl.setOpen(false)}
          aria-label={s.closeWalkthrough}
          className="btn2 !min-h-[36px] !px-2.5"
        >
          <X size={16} aria-hidden />
        </button>
      </div>

      {/* Move list with Points column */}
      <div className="flex flex-col gap-1">
        <div className="flex justify-end px-3 text-[12px] font-bold text-muted">
          <span>{s.points}</span>
        </div>

        <button
          type="button"
          onClick={() => selectStep(-1)}
          className={`w-full text-left px-3 py-2 rounded-[10px] border-2 transition-colors cursor-pointer mono text-[14px] ${
            !inWhatIf && stepIndex === -1
              ? 'bg-cobalt-tint border-cobalt/40 text-ink font-bold'
              : 'bg-transparent border-transparent text-muted hover:bg-card-soft'
          }`}
        >
          {s.before}
        </button>

        {wt.steps.map((step, idx) => {
          const active = !inWhatIf && stepIndex === idx;
          const ptsColor = step.pointsTone === 'good'
            ? 'var(--good-text)'
            : step.pointsTone === 'bad'
              ? 'var(--coral-text)'
              : 'var(--muted)';

          return (
            <button
              key={`${idx}-${step.san}`}
              type="button"
              onClick={() => selectStep(idx)}
              className={`w-full text-left px-3 py-2 rounded-[10px] border-2 transition-colors cursor-pointer flex flex-col gap-1.5 ${
                active
                  ? 'bg-cobalt-tint border-cobalt/40 text-ink'
                  : 'bg-transparent border-transparent text-ink-2 hover:bg-card-soft'
              }`}
            >
              <span className="flex items-center justify-between gap-2 w-full">
                <span className="mono text-[14px] font-bold">{step.label}</span>
                <span className="flex items-center gap-2 shrink-0">
                  {step.payoff && (
                    <span
                      className="text-[11px] font-extrabold px-2 py-0.5 rounded-[6px]"
                      style={{ background: 'var(--good-tint)', color: 'var(--good-text)' }}
                    >
                      {s.payoff}
                    </span>
                  )}
                  <span className="num text-[14px]" style={{ color: ptsColor }}>{step.points}</span>
                </span>
              </span>
              {active && (
                <span className="text-[14px] text-ink-2 font-semibold leading-snug">
                  {step.text}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Stepper controls */}
      <div className="flex gap-2">
        <SecondaryButton
          onClick={handlePrev}
          disabled={!inWhatIf && stepIndex <= -1}
          aria-label={s.prevMove}
          className="!px-3.5 !min-h-[48px]"
        >
          <ChevronLeft size={18} aria-hidden />
        </SecondaryButton>
        <PrimaryButton
          color="sun"
          small
          disabled={advancing}
          className="flex-1 !min-h-[48px] !text-[17px]"
          onClick={() => { void handlePrimary(); }}
        >
          {inWhatIf ? s.backToMoves : isLastStep && onNextPuzzle ? s.nextPuzzle : s.nextMove}
        </PrimaryButton>
      </div>

      {/* "But what if..." accordion + custom question input */}
      <div className="flex flex-col gap-2 pt-1">
        <p className="text-[13px] font-extrabold text-muted">{s.butWhatIf}</p>
        {wt.whatIfs.map((wi, idx) => {
          const active = whatIfIndex === idx;
          return (
            <button
              key={idx}
              type="button"
              aria-expanded={active}
              onClick={() => selectWhatIf(active ? null : idx)}
              className={`w-full text-left rounded-[10px] border-2 px-3.5 py-2.5 transition-colors cursor-pointer flex flex-col gap-1.5 ${
                active
                  ? 'bg-cobalt-tint border-cobalt/40 text-ink'
                  : 'bg-card-soft border-transparent text-ink hover:border-line'
              }`}
            >
              <span className="flex items-center justify-between gap-2 w-full font-extrabold text-[14px]">
                <span>{wi.question}</span>
                {active
                  ? <ChevronDown size={16} className="shrink-0 text-muted" aria-hidden />
                  : <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />}
              </span>
              {active && (
                <span className="text-[14px] text-ink-2 font-semibold leading-snug">
                  {wi.text}
                </span>
              )}
            </button>
          );
        })}

        <form onSubmit={(e) => { void handleAskCustom(e); }} className="flex gap-2 pt-0.5">
          <input
            type="text"
            value={customQ}
            onChange={(e) => setCustomQ(e.target.value)}
            placeholder={s.askWhatIfPlaceholder}
            maxLength={160}
            disabled={asking}
            className="flex-1 min-w-0 rounded-[10px] bg-card-soft border-2 border-line px-3 py-2 text-[13px] font-semibold text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
          />
          <button
            type="submit"
            disabled={asking || !customQ.trim()}
            aria-label={s.askWhatIfSend}
            className="btn2 !min-h-[38px] !px-3 shrink-0"
          >
            <Send size={14} aria-hidden />
          </button>
        </form>
      </div>

      {/* Footer links: Open in Analysis + Copy for AI */}
      <div className="flex items-center gap-4 flex-wrap pt-2 border-t border-line text-[13px] font-bold text-muted">
        <Link to={analysisUrl} className="inline-flex items-center gap-1.5 text-muted hover:text-ink no-underline transition-colors">
          <Cpu size={14} aria-hidden />
          <span>{s.openAnalysis}</span>
        </Link>
        <button
          type="button"
          onClick={() => { void handleCopyPrompt(); }}
          className="inline-flex items-center gap-1.5 text-muted hover:text-ink bg-transparent border-0 p-0 cursor-pointer transition-colors"
        >
          {copiedPrompt ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          <span>{copiedPrompt ? s.copiedForAi : s.copyForAi}</span>
        </button>
      </div>
    </div>
  );
}
