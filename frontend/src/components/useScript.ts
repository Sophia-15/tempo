import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { BoardMove } from './Board';
import { playMoveSound, sound } from '../lib/sound';

/**
 * A scripted board task: the player plays solution[0], the reply solution[1] plays itself, and so on.
 * A final mating move may be any mate, not only the scripted one.
 */
export function useScript(fen: string, solution: string[]) {
  const [cur, setCur] = useState(fen);
  const [step, setStep] = useState(0);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [status, setStatus] = useState<'playing' | 'wrong' | 'good' | 'done'>('playing');
  const [shake, setShake] = useState(0);
  const [played, setPlayed] = useState<{ san: string; fenBefore: string }[]>([]);
  const timer = useRef<number | undefined>(undefined);

  const reset = useCallback(() => {
    window.clearTimeout(timer.current);
    setCur(fen); setStep(0); setLastMove(null); setStatus('playing'); setPlayed([]);
  }, [fen]);
  useEffect(() => { reset(); }, [reset, solution]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const onMove = (bm: BoardMove) => {
    if (status === 'done' || step % 2 === 1) return;
    const expected = solution[step];
    const c = new Chess(cur);
    const m = c.move({ from: bm.from, to: bm.to, promotion: bm.promotion });
    const isLast = step === solution.length - 1;
    const ok = m.san === expected || (isLast && expected.includes('#') && c.isCheckmate());
    if (!ok) {
      setShake((s) => s + 1);
      setStatus('wrong');
      sound.playError();
      return;
    }
    playMoveSound(m);
    const after = [...played, { san: m.san, fenBefore: cur }];
    setPlayed(after);
    setCur(c.fen());
    setLastMove({ from: m.from, to: m.to });
    if (isLast) { setStep(step + 1); setStatus('done'); sound.playSuccess(); return; }
    setStatus('good');
    setStep(step + 1);
    timer.current = window.setTimeout(() => {
      const r = c.move(solution[step + 1]);
      playMoveSound(r);
      setPlayed([...after, { san: r.san, fenBefore: c.fen() }]);
      setCur(c.fen());
      setLastMove({ from: r.from, to: r.to });
      if (step + 2 >= solution.length) { setStep(step + 2); setStatus('done'); sound.playSuccess(); }
      else setStep(step + 2);
    }, 450);
  };

  /** The next scripted move, as squares (for Hint and Best). */
  const nextMove = (): { from: string; to: string } | null => {
    if (step >= solution.length || step % 2 === 1) return null;
    try {
      const m = new Chess(cur).move(solution[step]);
      return { from: m.from, to: m.to };
    } catch { return null; }
  };

  const playerTurn = status !== 'done' && step % 2 === 0;
  return { fen: cur, step, lastMove, status, shake, played, onMove, reset, nextMove, playerTurn };
}
