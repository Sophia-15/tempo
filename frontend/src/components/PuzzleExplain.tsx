import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Hash, Microscope, Send, Sparkles } from 'lucide-react';
import { CharacterAvatar, Chip } from './ui';
import { OTTO } from '../content/characters';
import { t } from '../content/strings';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  askPuzzleCoach,
  buildCoachContext,
  checkAIEnabled,
  formatExternalPrompt,
  parsePuzzlePosition,
  type CoachContext,
  type CoachTurn,
} from '../lib/ai';
import { THEME_LABELS } from '../lib/puzzles';
import type { Puzzle } from '../lib/types';

/** Compact bar showing the puzzle's #ID (click to copy) and, once finished, its themes. */
export function PuzzleMetaBar({ puzzle, revealed }: { puzzle: Puzzle; revealed: boolean }) {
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
    <div className="flex items-center gap-1.5 flex-wrap text-[12px] font-bold text-muted">
      <button
        type="button"
        onClick={() => { void copyId(); }}
        title={s.copyId}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-card-soft border border-line text-muted hover:text-ink transition-colors cursor-pointer mono text-[12px]"
      >
        {copiedId ? <Check size={12} aria-hidden /> : <Hash size={12} aria-hidden />}
        <span>{copiedId ? s.idCopied : puzzle.id}</span>
      </button>

      {themes.map((th) => (
        <Chip key={th} bg="var(--card-soft)" fg="var(--ink-2)" className="!text-[12px] !py-0.5 !px-2">
          {THEME_LABELS[th]}
        </Chip>
      ))}
    </div>
  );
}

/** Post-puzzle helper: Explore in Analysis, Copy for AI, and Ask Otto (AI + Stockfish). */
export function PuzzleExplain({ puzzle, wrongMoves }: { puzzle: Puzzle; wrongMoves: string[] }) {
  const authStatus = useAuth((s) => s.status);
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<CoachTurn[]>([]);
  const [question, setQuestion] = useState('');
  const ctxRef = useRef<CoachContext | null>(null);
  const s = t.puzzles;

  useEffect(() => {
    let alive = true;
    void checkAIEnabled().then((ok) => { if (alive) setAiEnabled(ok); });
    return () => { alive = false; };
  }, []);

  // Reset conversation whenever a new puzzle loads.
  useEffect(() => {
    ctxRef.current = null;
    setOpen(false);
    setLoading(false);
    setError(null);
    setTurns([]);
    setQuestion('');
    setCopiedPrompt(false);
  }, [puzzle.id]);

  const analysisUrl = useMemo(() => {
    const { fen, side } = parsePuzzlePosition(puzzle);
    const qs = new URLSearchParams({ fen });
    if (puzzle.moves.length > 1) qs.set('moves', puzzle.moves.slice(1).join(' '));
    if (side === 'b') qs.set('flip', '1');
    return `/analysis?${qs.toString()}`;
  }, [puzzle]);

  const getContext = async () => {
    if (!ctxRef.current) {
      ctxRef.current = await buildCoachContext(puzzle, wrongMoves);
    }
    return ctxRef.current;
  };

  const handleCopyPrompt = async () => {
    const ctx = await getContext();
    try {
      await navigator.clipboard.writeText(formatExternalPrompt(ctx));
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleAskInitial = async () => {
    setOpen(true);
    setError(null);
    if (authStatus !== 'authenticated') {
      setError(s.askOttoSignIn);
      return;
    }
    if (aiEnabled === false) {
      setError(s.askOttoUnavailable);
      return;
    }
    if (turns.length > 0 || loading) return;

    setLoading(true);
    try {
      const ctx = await getContext();
      const reply = await askPuzzleCoach(ctx);
      setTurns([{ role: 'assistant', text: reply }]);
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) setError(s.askOttoUnavailable);
      else if (err instanceof ApiError && err.status === 401) setError(s.askOttoSignIn);
      else setError(s.askOttoError);
    } finally {
      setLoading(false);
    }
  };

  const handleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || loading) return;
    setQuestion('');
    setError(null);
    const nextHistory = [...turns, { role: 'user' as const, text: q }];
    setTurns(nextHistory);
    setLoading(true);
    try {
      const ctx = await getContext();
      const reply = await askPuzzleCoach(ctx, { history: turns, question: q });
      setTurns([...nextHistory, { role: 'assistant', text: reply }]);
    } catch {
      setError(s.askOttoError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 pt-1 border-t border-line">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => { void handleAskInitial(); }}
          className="pill !min-h-[38px] !px-3 !text-[13px] !gap-1.5"
          aria-pressed={open}
        >
          <Sparkles size={15} aria-hidden />
          <span>{s.askOtto}</span>
        </button>

        <Link
          to={analysisUrl}
          className="pill !min-h-[38px] !px-3 !text-[13px] !gap-1.5 no-underline"
        >
          <Microscope size={15} aria-hidden />
          <span>{s.openAnalysis}</span>
        </Link>

        <button
          type="button"
          onClick={() => { void handleCopyPrompt(); }}
          className="pill !min-h-[38px] !px-3 !text-[13px] !gap-1.5"
        >
          {copiedPrompt ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
          <span>{copiedPrompt ? s.copiedForAi : s.copyForAi}</span>
        </button>
      </div>

      {open && (
        <div className="rounded-[12px] bg-card-soft border border-line p-3.5 flex flex-col gap-3">
          {turns.map((turn, i) => (
            <div key={i} className={`flex items-start gap-2.5 ${turn.role === 'user' ? 'justify-end' : ''}`}>
              {turn.role === 'assistant' && <CharacterAvatar src={OTTO.avatar} alt={t.a11y.otto} size={32} />}
              <div
                className={`text-[14px] leading-relaxed whitespace-pre-wrap rounded-[10px] px-3 py-2 max-w-full ${
                  turn.role === 'user'
                    ? 'bg-cobalt-tint text-ink font-bold'
                    : 'bg-card border border-line text-ink font-semibold flex-1'
                }`}
              >
                {turn.text}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2.5 text-[14px] text-muted font-bold">
              <CharacterAvatar src={OTTO.avatar} alt={t.a11y.otto} size={32} />
              <span>{s.askOttoThinking}</span>
            </div>
          )}

          {error && (
            <p role="alert" className="text-[13px] font-bold" style={{ color: 'var(--coral-text)' }}>
              {error}
            </p>
          )}

          {turns.length > 0 && !loading && authStatus === 'authenticated' && aiEnabled !== false && (
            <form onSubmit={(e) => { void handleFollowUp(e); }} className="flex gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={s.askOttoPlaceholder}
                maxLength={600}
                className="flex-1 min-w-0 rounded-[8px] bg-card border-2 border-line px-3 py-1.5 text-[14px] font-semibold text-ink placeholder:text-muted focus:border-cobalt focus:outline-none"
              />
              <button
                type="submit"
                disabled={!question.trim()}
                aria-label={s.askOttoSend}
                className="btn2 !min-h-[38px] !px-3"
              >
                <Send size={15} aria-hidden />
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
