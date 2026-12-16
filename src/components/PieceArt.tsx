import { memo, useEffect, useMemo, useRef } from 'react';
import { usePrefs } from '../lib/prefs';
import { usePieceRaster } from '../lib/pieceRaster';
import { REACTIONS, blinkSchedule, face, pieceSrc, pose, reactionMs, type Reaction } from '../lib/pieceFace';

/** A reaction to play. Bump `n` to replay the same one. */
export interface PieceReaction { name: Reaction; n: number; delay?: number }

/** Blink frames, built once per piece kind: a blink only swaps in markup it has seen before. */
const BLINK_STEPS = 8;
const blinkFrames = new Map<string, string[]>();
function blinkFrame(code: string, u: number): string {
  let frames = blinkFrames.get(code);
  if (!frames) {
    frames = Array.from({ length: BLINK_STEPS + 1 }, (_, i) => face(code, -1, 0, Math.sin(Math.PI * (i / BLINK_STEPS)) ** 2));
    blinkFrames.set(code, frames);
  }
  return frames[u >= 1 ? 0 : Math.round(u * BLINK_STEPS)];
}

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * One piece of the Pares set. Faces and motion follow the player's settings unless
 * `faces` / `animate` are passed. Blinks and reactions update the SVG directly, so the
 * board does not re-render on every frame.
 */
export default memo(PieceArt);

function PieceArt({
  code, column = 0, reaction, faces: facesProp, animate: animProp, alt = '', className = '',
}: {
  code: string; column?: number; reaction?: PieceReaction | null;
  faces?: boolean; animate?: boolean; alt?: string; className?: string;
}) {
  const prefFaces = usePrefs((s) => s.faces);
  const prefAnimate = usePrefs((s) => s.animate);
  const faces = facesProp ?? prefFaces;
  const animate = animProp ?? prefAnimate;

  const rootRef = useRef<SVGSVGElement>(null);
  const layerRef = useRef<SVGGElement>(null);
  const busy = useRef(false);
  const facesRef = useRef(faces);
  facesRef.current = faces;
  const rest = useMemo(() => (faces ? face(code) : ''), [code, faces]);
  const src = usePieceRaster(pieceSrc(code, faces));

  // Idle blinking (bishops keep their eyes closed, as in the original set).
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer || !faces || !animate || code[1] === 'B' || reduced()) return;
    let timer = 0, raf = 0;
    const { period, offset } = blinkSchedule(code, column);
    const next = () => {
      const now = performance.now();
      const start = now + period - ((now + offset) % period);
      timer = window.setTimeout(() => {
        if (!layer.isConnected) return;
        if (!busy.current) {
          let shown = '';
          const tick = (time: number) => {
            if (busy.current) return;
            const u = Math.min(1, Math.max(0, (time - start) / 176));
            const markup = blinkFrame(code, u);
            if (markup !== shown) { layer.innerHTML = markup; shown = markup; }
            if (u < 1) raf = requestAnimationFrame(tick);
          };
          raf = requestAnimationFrame(tick);
        }
        next();
      }, Math.max(1, start - now));
    };
    next();
    return () => { window.clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [code, column, faces, animate]);

  // Reactions: a short hop or tilt with a matching expression, then back to rest.
  useEffect(() => {
    const root = rootRef.current, layer = layerRef.current;
    if (!reaction || !animate || !root || !layer) return;
    const i = REACTIONS.indexOf(reaction.name);
    if (i < 0) return;
    const calm = reduced();
    const duration = reactionMs(code, i);
    let raf = 0, start: number | null = null;
    const tick = (now: number) => {
      if (start === null) start = now;
      const u = Math.min(1, Math.max(0, (now - start) / duration));
      const { q, a, lift } = pose(code, i, u);
      if (!calm) root.style.transform = `translateY(${-lift / 5.12}%) rotate(${a}deg)`;
      if (facesRef.current) layer.innerHTML = face(code, i, q);
      if (u < 1) raf = requestAnimationFrame(tick);
      else busy.current = false;
    };
    const timer = window.setTimeout(() => { busy.current = true; raf = requestAnimationFrame(tick); }, reaction.delay ?? 0);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      busy.current = false;
      root.style.transform = '';
      layer.innerHTML = facesRef.current ? face(code) : '';
    };
    // Replays when the reaction's counter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reaction?.n, reaction?.name]);

  return (
    <svg ref={rootRef} viewBox="0 0 512 512" className={`piece-art ${className}`}
      role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
      <image href={src} width="512" height="512" />
      <g ref={layerRef} dangerouslySetInnerHTML={{ __html: rest }} />
    </svg>
  );
}
