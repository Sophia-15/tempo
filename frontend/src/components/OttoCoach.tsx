import { useEffect, useId, useRef } from 'react';
import { holdMs, mountOtto, ottoLevel, reducedMotion, type LandingCue, type OttoPose } from '../lib/reactions';

/**
 * Otto the puzzle coach: a round portrait, or with `peek` just his head and shoulders, cut flat at the
 * bottom so he looks over the edge of whatever is below. Still at rest; when `cue` changes he reacts:
 * a nod and wave for a right move, a long two-wing cheer for the solving move, a wince and
 * a tear for a wrong one. Drawn once; each frame only moves his parts (no React render).
 */
export default function OttoCoach({ cue, size = 52, alt, peek = false }: { cue?: LandingCue | null; size?: number; alt: string; peek?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const pose = useRef<OttoPose | null>(null);
  const mask = `otto${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  useEffect(() => {
    if (!ref.current) return;
    pose.current = mountOtto(ref.current, mask, peek);
    pose.current(0, 0, 0, false, 0, true);
  }, [mask, peek]);

  useEffect(() => {
    const set = pose.current;
    if (!set || !cue) return;
    const still = () => set(0, 0, 0, false, 0, true);
    const reduce = reducedMotion();
    const hold = holdMs(cue.correct, cue.final);
    let raf = 0, start = 0;
    const frame = (now: number) => {
      if (!start) start = now;
      const h = now - start, v = ottoLevel(h, hold, reduce);
      set(h, cue.correct ? v : 0, cue.correct ? 0 : v, cue.final && cue.correct, h, reduce);
      if (h < hold + 430) raf = requestAnimationFrame(frame);
      else still();
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); still(); };
    // Replays when the cue's counter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue?.n]);

  return (
    <svg ref={ref} viewBox={peek ? '50 40 320 320' : '-12 -12 444 444'} role="img" aria-label={alt} className="shrink-0 block"
      style={{ width: size, height: size, overflow: 'visible', clipPath: peek ? 'inset(-60px -60px 0)' : undefined }} />
  );
}
