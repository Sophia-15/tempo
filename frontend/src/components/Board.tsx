import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { Chess, type Square, type Move, type PieceSymbol } from 'chess.js';
import type { Arrow, MoveRating } from '../lib/types';
import RatingBadge, { type BadgeKind } from './RatingBadge';
import { RATING_META } from '../lib/ratingMeta';
import { t } from '../content/strings';
import PieceArt, { type PieceReaction } from './PieceArt';
import type { Reaction } from '../lib/pieceFace';
import { LANDING_MS, mountLanding, reducedMotion, type LandingCue } from '../lib/reactions';

export interface BoardMove { from: string; to: string; promotion?: string; san: string; move: Move }

export interface BoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  lastMove?: { from: string; to: string } | null;
  selected?: string | null;
  dots?: string[];
  arrows?: Arrow[];
  /** Supply a mode when the pencil is in an external toolbar. */
  drawing?: 'off' | 'right-click' | 'pencil';
  badge?: { square: string; kind: MoveRating } | null;
  /** Rating of the last move: tints its two squares in the rating colour and pops the badge onto the piece. */
  lastMoveRating?: MoveRating | null;
  check?: string | null;
  mate?: string | null;
  stalemate?: string | null;
  interactive?: boolean;
  /** Which side the player may move. Defaults to the side to move. */
  movable?: 'w' | 'b' | 'both';
  onMove?: (m: BoardMove) => void;
  /** Extra squares tinted yellow (hints). */
  highlights?: string[];
  shake?: number;
  /** Game result shown by the pieces: the winners cheer, the losers droop. Leave undefined to react to checkmate on the board by itself. */
  outcome?: 'w' | 'b' | 'draw' | null;
  /** Thumbnail boards: pieces keep still (no blinks or reactions), however the settings are. */
  still?: boolean;
  /** Puzzle reaction: a ring and sparks on the square a move landed on (bump `n` to replay). */
  landing?: LandingCue | null;
  /** Called when the landing reaction starts (once the piece has arrived), to sync sound and Otto. */
  onLanding?: (cue: LandingCue) => void;
  className?: string;
  label?: string;
}

const FILES = 'abcdefgh';

/** How long a piece takes to slide to its square (the .piece transition in app.css). */
export const SLIDE_MS = 90;
/** When a landing reaction starts after the move: the slide, plus a beat (as in the reference video). */
export const LAND_MS = 110;

/** `col` is the file the piece started on: it keeps its own blink rhythm as it moves. */
interface Placed { id: string; sq: string; color: 'w' | 'b'; type: string; col: number }

function sqToRC(sq: string, flip: boolean) {
  const f = sq.charCodeAt(0) - 97, r = 8 - Number(sq[1]);
  return flip ? { c: 7 - f, r: 7 - r } : { c: f, r };
}
function rcToSq(c: number, r: number, flip: boolean) {
  const f = flip ? 7 - c : c, rr = flip ? 7 - r : r;
  return `${FILES[f]}${8 - rr}`;
}

function placementOf(fen: string): Omit<Placed, 'id' | 'col'>[] {
  const rows = fen.split(' ')[0].split('/');
  const out: Omit<Placed, 'id' | 'col'>[] = [];
  rows.forEach((row, ri) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        out.push({ sq: `${FILES[f]}${8 - ri}`, color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() });
        f++;
      }
    }
  });
  return out;
}

let idSeq = 0;
/** Keep piece identities between positions so moved pieces slide instead of jumping. */
function track(prev: Placed[], fen: string): Placed[] {
  const next = placementOf(fen);
  const result: (Placed | null)[] = next.map(() => null);
  const used = new Set<string>();
  // 1) same square, same piece
  next.forEach((p, i) => {
    const m = prev.find((q) => !used.has(q.id) && q.sq === p.sq && q.color === p.color && q.type === p.type);
    if (m) { used.add(m.id); result[i] = { ...p, id: m.id, col: m.col }; }
  });
  // 2) moved pieces: nearest unused piece of same kind (or a pawn that promoted)
  next.forEach((p, i) => {
    if (result[i]) return;
    const dist = (q: Placed) => Math.abs(q.sq.charCodeAt(0) - p.sq.charCodeAt(0)) + Math.abs(Number(q.sq[1]) - Number(p.sq[1]));
    const cands = prev.filter((q) => !used.has(q.id) && q.color === p.color && (q.type === p.type || (q.type === 'p' && (p.sq[1] === '8' || p.sq[1] === '1'))));
    cands.sort((a, b) => dist(a) - dist(b) + (a.type === p.type ? 0 : 0.5) - (b.type === p.type ? 0 : 0.5));
    const m = cands[0];
    if (m && dist(m) <= 8) { used.add(m.id); result[i] = { ...p, id: m.id, col: m.col }; }
    else result[i] = { ...p, id: `p${idSeq++}`, col: p.sq.charCodeAt(0) - 97 };
  });
  // Keep each piece where it was in the list. If a piece changed places in the list, React would
  // move its element in the page, and the browser cancels the slide of a moved element: it would jump.
  const order = new Map(prev.map((q, i) => [q.id, i]));
  return (result as Placed[]).sort((x, y) => (order.get(x.id) ?? Infinity) - (order.get(y.id) ?? Infinity));
}

interface Cue { id: string; name: Reaction; delay?: number }

/** Whole-side reactions at the end of a game, rippling out from the king's file. */
function endCues(pieces: Placed[], winner: 'w' | 'b'): Cue[] {
  const king = (c: 'w' | 'b') => pieces.find((p) => p.type === 'k' && p.color === c);
  return pieces.map((p) => {
    const k = king(p.color);
    const away = k ? Math.max(Math.abs(p.sq.charCodeAt(0) - k.sq.charCodeAt(0)), Math.abs(Number(p.sq[1]) - Number(k.sq[1]))) : 0;
    return { id: p.id, name: p.color === winner ? 'win' : 'lose', delay: 200 + away * 70 };
  });
}

/**
 * What the pieces do after one move: the capturer pounces, its neighbours on the losing side
 * flinch, a checked king startles, and checkmate ends in cheers and droops.
 * Jumps through a game (several pieces changing at once) stay quiet.
 */
function moveCues(prev: Placed[], next: Placed[], fen: string, endOnMate: boolean): Cue[] {
  const before = new Map(prev.map((p) => [p.id, p]));
  const moved = next.filter((p) => { const q = before.get(p.id); return q && q.sq !== p.sq; });
  const born = next.filter((p) => !before.has(p.id)).length;
  const lost = prev.length - next.length;
  if (moved.length + born === 0 || moved.length + born > 2 || lost > 1 || lost < 0) return [];
  const mover = moved.find((p) => p.type === 'k') ?? moved[0];
  const cues: Cue[] = [];
  if (lost === 1 && mover) {
    cues.push({ id: mover.id, name: 'capture' });
    const near = (sq: string) => Math.max(Math.abs(sq.charCodeAt(0) - mover.sq.charCodeAt(0)), Math.abs(Number(sq[1]) - Number(mover.sq[1]))) <= 1;
    next.filter((p) => p.color !== mover.color && near(p.sq)).forEach((p) => cues.push({ id: p.id, name: 'fright', delay: 120 }));
  }
  let c: Chess | null = null;
  try { c = new Chess(fen); } catch { /* invalid position: no check cues */ }
  if (c?.inCheck()) {
    const king = next.find((p) => p.type === 'k' && p.color === c!.turn());
    if (c.isCheckmate() && endOnMate) return [...cues, ...endCues(next, c.turn() === 'w' ? 'b' : 'w')];
    if (king) cues.push({ id: king.id, name: 'check', delay: 150 });
  } else if (c?.isStalemate()) {
    const king = next.find((p) => p.type === 'k' && p.color === c!.turn());
    if (king) cues.push({ id: king.id, name: 'fright', delay: 150 });
  }
  return cues;
}

/** Same value for the board's purposes: lists and small objects by content, callbacks always (see Board). */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a === 'function' && typeof b === 'function') return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => Object.is(x, bb[i]) || (typeof x === 'object' && same(x, bb[i])));
  }
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
const sameProps = (a: BoardProps, b: BoardProps) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof BoardProps>;
  for (const k of keys) if (!same(a[k], b[k])) return false;
  return true;
};

const BoardView = memo(BoardImpl, sameProps);

const desktopDrawing = window.matchMedia('(min-width: 640px) and (pointer: fine)');

/** Boards with their own controls can place the same pencil in their toolbar. */
export function useBoardDrawing(onToggle?: () => void) {
  const [active, setActive] = useState(false);
  const [enabled, setEnabled] = useState(desktopDrawing.matches);
  useEffect(() => {
    const update = () => {
      setEnabled(desktopDrawing.matches);
      if (!desktopDrawing.matches) setActive(false);
    };
    desktopDrawing.addEventListener('change', update);
    return () => desktopDrawing.removeEventListener('change', update);
  }, []);
  const drawing = !enabled ? 'off' : active ? 'pencil' : 'right-click';
  const pencil = enabled && (
    <button type="button" aria-pressed={active} aria-label={t.review.draw}
      title={active ? t.review.stopDrawing : t.review.drawHelp}
      className={`flex size-10 shrink-0 items-center justify-center rounded-lg cursor-pointer ${active ? 'bg-cobalt text-white' : 'bg-card-soft text-muted hover:text-ink'}`}
      onClick={() => { onToggle?.(); setActive(!active); }}>
      <Pencil size={20} aria-hidden />
    </button>
  );
  return { drawing, pencil, stopDrawing: () => setActive(false) } as const;
}

/**
 * The board only redraws when what it shows changes. Pages re-render often (Play's clock ticks ten
 * times a second) and pass fresh arrays and callbacks each time; the callbacks reach the board
 * through refs, so they always run the page's latest version.
 */
export default function Board(props: BoardProps) {
  const latest = useRef(props);
  latest.current = props;
  const onMove = useCallback((m: BoardMove) => latest.current.onMove?.(m), []);
  const onLanding = useCallback((c: LandingCue) => latest.current.onLanding?.(c), []);
  const { drawing, pencil } = useBoardDrawing();
  return <>
    <BoardView {...props} drawing={props.drawing ?? drawing} onMove={props.onMove && onMove} onLanding={props.onLanding && onLanding} />
    {!props.drawing && !props.still && pencil && <div className="flex justify-end">{pencil}</div>}
  </>;
}

function BoardImpl({
  fen, orientation = 'white', lastMove, selected, dots, arrows = [], drawing, badge, lastMoveRating, check, mate, stalemate,
  interactive = false, movable, onMove, highlights = [], shake = 0, outcome, still = false, landing, onLanding, className = '', label = t.a11y.board,
}: BoardProps) {
  const flip = orientation === 'black';
  const chess = useMemo(() => { try { return new Chess(fen); } catch { return null; } }, [fen]);
  const turn = (fen.split(' ')[1] ?? 'w') as 'w' | 'b';
  const canMoveColor = (c: 'w' | 'b') => interactive && (movable === 'both' ? true : (movable ?? turn) === c) && c === turn;

  // Pieces follow the position in the same render as the new FEN (not in an effect afterwards),
  // so a move starts sliding on the first frame, without an extra render of the board first.
  // `own`: the position changed because the player moved here, so the piece snaps in a little faster.
  const ownMove = useRef(false);
  const [placed, setPlaced] = useState<{ fen: string; prev: Placed[]; pieces: Placed[]; own?: boolean }>(() => ({ fen, prev: [], pieces: track([], fen) }));
  let pieces = placed.pieces;
  if (placed.fen !== fen) {
    pieces = track(placed.pieces, fen);
    setPlaced({ fen, prev: placed.pieces, pieces, own: ownMove.current });
    ownMove.current = false;
  }
  const piecesRef = useRef(pieces);
  piecesRef.current = pieces;

  const [reacts, setReacts] = useState<Record<string, PieceReaction>>({});
  const cueN = useRef(0);
  const cue = (cues: Cue[]) => {
    if (!cues.length) return;
    setReacts((r) => {
      const next = { ...r };
      for (const c of cues) next[c.id] = { name: c.name, n: ++cueN.current, delay: c.delay };
      return next;
    });
  };

  useEffect(() => {
    if (!placed.prev.length) return;
    // After the slide has started: reactions are a nice extra and can wait a frame.
    const id = requestAnimationFrame(() => cue(moveCues(placed.prev, placed.pieces, placed.fen, outcome === undefined)));
    return () => cancelAnimationFrame(id);
    // Only a new position should trigger reactions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed]);

  useEffect(() => {
    if (outcome === 'w' || outcome === 'b') cue(endCues(piecesRef.current, outcome));
  }, [outcome]);

  const [sel, setSel] = useState<string | null>(selected ?? null);
  useEffect(() => setSel(selected ?? null), [selected, fen]);

  // The picked-up piece perks up.
  useEffect(() => {
    if (!sel || !interactive) return;
    const p = piecesRef.current.find((x) => x.sq === sel);
    if (p) cue([{ id: p.id, name: 'select' }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  const [promo, setPromo] = useState<{ from: string; to: string; color: 'w' | 'b' } | null>(null);
  useEffect(() => setPromo(null), [fen]);

  const boardRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; from: string; moved: boolean; wasSel: boolean } | null>(null);
  /** Where the dragged piece is, written straight to its element: a drag does not redraw the board. */
  const dragAt = useRef({ x: 0, y: 0, w: 0, h: 0, el: null as HTMLElement | null });
  const dragTransform = () => { const d = dragAt.current; return `translate(${d.x - d.w / 16}px, ${d.y - d.h / 16}px) scale(1.08)`; };
  const [hoverSq, setHoverSq] = useState<string | null>(null);
  /** Piece just dropped by hand: it lands where it was let go, without sliding back from the cursor. */
  const [snapId, setSnapId] = useState<string | null>(null);
  const [grab, setGrab] = useState(false);
  const [focusSq, setFocusSq] = useState<string | null>(null);
  const [shakeOn, setShakeOn] = useState(false);
  useEffect(() => {
    if (!shake) return;
    setShakeOn(true);
    const id = window.setTimeout(() => setShakeOn(false), 400);
    return () => window.clearTimeout(id);
  }, [shake]);

  // The landing reaction starts when the piece arrives: at once if it was dropped by hand, after
  // the slide otherwise. The piece cheers or droops too, unless the whole side is about to
  // (a solved puzzle sets `outcome`, which makes every winning piece cheer).
  const [landed, setLanded] = useState<LandingCue | null>(null);
  const onLandingRef = useRef(onLanding);
  onLandingRef.current = onLanding;
  useEffect(() => {
    if (!landing) return;
    const dropped = !!snapId && piecesRef.current.find((x) => x.id === snapId)?.sq === landing.square;
    const id = window.setTimeout(() => {
      setLanded(landing);
      onLandingRef.current?.(landing);
      const p = piecesRef.current.find((x) => x.sq === landing.square);
      if (p && !(landing.correct && landing.final) && !still) cue([{ id: p.id, name: landing.correct ? 'win' : 'lose' }]);
    }, dropped ? 0 : LAND_MS);
    return () => window.clearTimeout(id);
    // Replays when the cue's counter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landing?.n]);

  const legalFrom = (sq: string): Move[] => {
    if (!chess) return [];
    try { return chess.moves({ square: sq as Square, verbose: true }); } catch { return []; }
  };
  const selMoves = sel ? legalFrom(sel) : [];
  const dotSquares = dots ?? (sel && (interactive || selected) ? selMoves.map((m) => m.to) : []);

  const pieceAt = (sq: string) => chess?.get(sq as Square) ?? null;

  const tryMove = (from: string, to: string): boolean => {
    const cands = legalFrom(from).filter((m) => m.to === to);
    if (!cands.length) return false;
    if (cands.some((m) => m.promotion)) {
      setPromo({ from, to, color: cands[0].color });
      return true;
    }
    finish(cands[0]);
    return true;
  };
  const finish = (m: Move) => {
    ownMove.current = true;
    setSel(null);
    setPromo(null);
    onMove?.({ from: m.from, to: m.to, promotion: m.promotion, san: m.san, move: m });
  };
  const choosePromotion = (p: string) => {
    if (!promo) return;
    const m = legalFrom(promo.from).find((x) => x.to === promo.to && x.promotion === p);
    if (m) finish(m);
  };

  const squareFromPoint = (clientX: number, clientY: number): string | null => {
    const el = boardRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const c = Math.floor(((clientX - r.left) / r.width) * 8), rr = Math.floor(((clientY - r.top) / r.height) * 8);
    if (c < 0 || c > 7 || rr < 0 || rr > 7) return null;
    return rcToSq(c, rr, flip);
  };

  // Equal endpoints denote a painted square. Store board coordinates so drawings scale and flip with the pieces.
  const [marks, setMarks] = useState<Arrow[]>([]);
  const [stroke, setStroke] = useState<{ pointerId: number; from: string; to: string | null } | null>(null);
  const clearDrawings = useCallback(() => {
    setStroke(null);
    setMarks(current => current.length ? [] : current);
  }, []);
  useEffect(clearDrawings, [fen, clearDrawings]);
  useEffect(() => {
    if (drawing === 'pencil') setSel(null);
    else clearDrawings();
  }, [drawing, clearDrawings]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (promo || stroke || !e.isPrimary || drag) return;
    if ((drawing !== 'off' && e.button === 2) || (drawing === 'pencil' && e.button === 0)) {
      const from = squareFromPoint(e.clientX, e.clientY);
      if (!from) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setStroke({ pointerId: e.pointerId, from, to: from });
      return;
    }
    if (e.button !== 0) return;
    if (marks.length) clearDrawings();
    if (!interactive) return;
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    const p = pieceAt(sq);
    if (sel && sel !== sq && (!p || p.color !== pieceAt(sel)?.color)) {
      if (tryMove(sel, sq)) return;
    }
    if (p && canMoveColor(p.color)) {
      const wasSel = sel === sq;
      setSel(sq);
      setSnapId(null);
      const placed = pieces.find((x) => x.sq === sq);
      if (placed) {
        const r = boardRef.current!.getBoundingClientRect();
        const el = boardRef.current!.querySelector<HTMLElement>(`[data-piece="${placed.id}"]`);
        dragAt.current = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, el };
        setDrag({ id: placed.id, from: sq, moved: false, wasSel });
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }
    } else setSel(null);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (stroke) {
      if (e.pointerId !== stroke.pointerId) return;
      const to = squareFromPoint(e.clientX, e.clientY);
      if (to !== stroke.to) setStroke({ ...stroke, to });
      return;
    }
    if (!drag) {
      if (!interactive || e.pointerType !== 'mouse') return;
      const sq = squareFromPoint(e.clientX, e.clientY);
      const p = sq ? pieceAt(sq) : null;
      const g = !!p && canMoveColor(p.color);
      if (g !== grab) setGrab(g);
      return;
    }
    const r = boardRef.current!.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const d = dragAt.current;
    if (!drag.moved) {
      // A few pixels of wobble on a click is not a drag.
      if (Math.hypot(x - d.x, y - d.y) <= 4) return;
      setDrag({ ...drag, moved: true });
    }
    d.x = x; d.y = y;
    if (d.el) d.el.style.transform = dragTransform();
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (sq !== hoverSq) setHoverSq(sq);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (stroke) {
      if (e.pointerId !== stroke.pointerId) return;
      const { from } = stroke;
      const to = squareFromPoint(e.clientX, e.clientY);
      setStroke(null);
      if (!to) return;
      const matches = (mark: Arrow) => mark.from === from && mark.to === to;
      setMarks(current => current.some(matches)
        ? current.filter(mark => !matches(mark))
        : [...current, { from, to, color: 'var(--cobalt)' }]);
      return;
    }
    if (!drag) return;
    const sq = squareFromPoint(e.clientX, e.clientY);
    const d = drag;
    setDrag(null);
    setHoverSq(null);
    if (d.moved && sq && sq !== d.from) {
      if (tryMove(d.from, sq)) setSnapId(d.id);
      else setSel(null);
    } else if (!d.moved && d.wasSel) {
      // Clicking the picked-up piece again puts it back down.
      setSel(null);
    }
  };

  // Keyboard play: arrows move a focus ring, Enter/Space picks up and drops.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') clearDrawings();
    if (!interactive || drawing === 'pencil') return;
    const cur = focusSq ?? sel ?? (flip ? 'h8' : 'a1');
    const { c, r } = sqToRC(cur, flip);
    const delta: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (delta[e.key]) {
      e.preventDefault();
      const nc = Math.max(0, Math.min(7, c + delta[e.key][0])), nr = Math.max(0, Math.min(7, r + delta[e.key][1]));
      setFocusSq(rcToSq(nc, nr, flip));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const p = pieceAt(cur);
      if (sel && sel !== cur && tryMove(sel, cur)) return;
      if (p && canMoveColor(p.color)) setSel(cur);
      else setSel(null);
    } else if (e.key === 'Escape') setSel(null);
  };

  const hl = new Set<string>(highlights);
  if (lastMove) { hl.add(lastMove.from); hl.add(lastMove.to); }
  const rated = lastMove && lastMoveRating ? RATING_META[lastMoveRating] : null;
  const dropOk = !!(drag?.moved && hoverSq && hoverSq !== drag.from);
  const dotSet = new Set(dotSquares);

  const painted = new Set<string>();
  const visibleArrows = [...arrows];
  for (const mark of marks) {
    if (mark.from === mark.to) painted.add(mark.from);
    else visibleArrows.push(mark);
  }
  if (stroke?.to && stroke.from !== stroke.to) {
    visibleArrows.push({ from: stroke.from, to: stroke.to, color: 'var(--cobalt)' });
  }

  const squares = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = rcToSq(c, r, flip);
      const light = (r + c) % 2 === 0; // a8 and h1 are both light.
      const occupied = !!pieceAt(sq);
      squares.push(
        <div key={sq} data-square={sq}
          className={`sq ${light ? 'light' : 'dark'} ${hl.has(sq) ? 'hl' : ''} ${sel === sq ? 'sel' : ''}`}
          style={rated && (sq === lastMove!.from || sq === lastMove!.to) && sel !== sq ? { ['--rate' as string]: rated.color } : undefined}>
          {rated && (sq === lastMove!.from || sq === lastMove!.to) && sel !== sq && <div className="rate-tint" />}
          {painted.has(sq) && <div className="painted-square" />}
          {dropOk && hoverSq === sq && <div className="drop-target" />}
          {(check === sq || mate === sq) && <div className="check-glow" />}
          {stalemate === sq && <div className="stalemate-glow" />}
          {c === 0 && <span className="coord rank">{sq[1]}</span>}
          {r === 7 && <span className="coord file">{sq[0]}</span>}
          {dotSet.has(sq) && (occupied ? <span className="ring" /> : <span className="dot" />)}
          {focusSq === sq && <span className="kbd-focus" />}
        </div>,
      );
    }
  }

  const badgeEl = (sq: string, kind: BadgeKind) => {
    const { c, r } = sqToRC(sq, flip);
    return (
      <div className="board-badge" key={`b-${sq}-${kind}`}
        style={{ left: `${(c + 1) * 12.5 - (c === 7 ? 5.5 : 3.6)}%`, top: `${r * 12.5 + (r === 0 ? 0.3 : -1.6)}%` }}>
        <RatingBadge rating={kind} size="5.2cqw" />
      </div>
    );
  };

  const describe = () => {
    const parts: string[] = [];
    if (lastMove) parts.push(t.a11y.lastMove(lastMove.from, lastMove.to));
    if (sel) parts.push(t.a11y.selected(sel));
    if (focusSq) {
      const p = pieceAt(focusSq);
      parts.push(t.a11y.focus(focusSq, p ? t.a11y.pieceLower(p.color, p.type) : null));
    }
    return parts.join(' ');
  };

  return (
    <div className={`board-wrap ${className}`}>
      <div
        ref={boardRef}
        className={`board ${drawing === 'pencil' ? 'drawing' : ''} ${interactive ? 'interactive' : ''} ${shakeOn ? 'shake' : ''} ${placed.own ? 'own' : ''}`}
        role="application"
        aria-label={`${label}. ${interactive ? t.a11y.keys : ''}`}
        tabIndex={interactive ? 0 : -1}
        onKeyDown={onKeyDown}
        onBlur={() => setFocusSq(null)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onContextMenu={e => e.preventDefault()}
        onLostPointerCapture={e => { if (stroke?.pointerId === e.pointerId) setStroke(null); }}
        onPointerCancel={e => {
          if (stroke?.pointerId === e.pointerId) setStroke(null);
          setDrag(null);
          setHoverSq(null);
        }}
        onPointerLeave={() => setGrab(false)}
        style={{ cursor: drawing === 'pencil' || stroke ? 'crosshair' : drag?.moved ? 'grabbing' : interactive && (grab || (sel && !drag)) ? (grab ? 'grab' : 'pointer') : 'default' }}
      >
        {squares}
        {pieces.map((p) => {
          const { c, r } = sqToRC(p.sq, flip);
          const dragging = drag?.id === p.id && drag.moved;
          const style: React.CSSProperties = { transform: dragging ? dragTransform() : `translate(${c * 100}%, ${r * 100}%)` };
          return (
            <div key={p.id} data-piece={p.id} className={`piece ${dragging || snapId === p.id ? 'dragging' : ''}`} style={style}>
              <PieceArt code={`${p.color}${p.type.toUpperCase()}`} column={p.col} reaction={reacts[p.id]} animate={still ? false : undefined} alt={t.a11y.pieceAlt(p.color, p.type as PieceSymbol)} />
            </div>
          );
        })}
        {visibleArrows.length > 0 && (
          <svg className="arrows" viewBox="0 0 800 800" aria-hidden>
            {visibleArrows.map((a, i) => {
              const f = sqToRC(a.from, flip), to = sqToRC(a.to, flip);
              const x1 = f.c * 100 + 50, y1 = f.r * 100 + 50, x2 = to.c * 100 + 50, y2 = to.r * 100 + 50;
              const dc = Math.abs(to.c - f.c), dr = Math.abs(to.r - f.r);
              if ((dc === 1 && dr === 2) || (dc === 2 && dr === 1)) {
                // Knight: go the long way first, then turn, like the piece moves.
                const cx = dr === 2 ? x1 : x2, cy = dr === 2 ? y2 : y1;
                const ang = Math.atan2(y2 - cy, x2 - cx);
                const ex = x2 - Math.cos(ang) * 38, ey = y2 - Math.sin(ang) * 38;
                const a0 = Math.atan2(cy - y1, cx - x1);
                const sx = x1 + Math.cos(a0) * 22, sy = y1 + Math.sin(a0) * 22;
                const px = Math.cos(ang + Math.PI / 2), py = Math.sin(ang + Math.PI / 2);
                return (
                  <g key={i} opacity={0.85} fill={a.color}>
                    <polyline points={`${sx},${sy} ${cx},${cy} ${ex},${ey}`} fill="none" stroke={a.color} strokeWidth={17} strokeLinejoin="miter" strokeLinecap="round" />
                    <polygon points={`${x2 - Math.cos(ang) * 6},${y2 - Math.sin(ang) * 6} ${ex + px * 26},${ey + py * 26} ${ex - px * 26},${ey - py * 26}`} />
                  </g>
                );
              }
              const ang = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1);
              const head = 38, w = 17;
              const ex = x1 + Math.cos(ang) * (len - head), ey = y1 + Math.sin(ang) * (len - head);
              const sx = x1 + Math.cos(ang) * 22, sy = y1 + Math.sin(ang) * 22;
              const px = Math.cos(ang + Math.PI / 2), py = Math.sin(ang + Math.PI / 2);
              return (
                <g key={i} opacity={0.85} fill={a.color}>
                  <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={a.color} strokeWidth={w} strokeLinecap="round" />
                  <polygon points={`${x2 - Math.cos(ang) * 6},${y2 - Math.sin(ang) * 6} ${ex + px * 26},${ey + py * 26} ${ex - px * 26},${ey - py * 26}`} />
                </g>
              );
            })}
          </svg>
        )}
        {!badge && lastMoveRating && lastMove && badgeEl(lastMove.to, lastMoveRating)}
        {badge && badgeEl(badge.square, badge.kind)}
        {mate && badgeEl(mate, 'checkmate')}
        {stalemate && badgeEl(stalemate, 'stalemate')}
        {promo && (
          <div className="promo" onPointerDown={(e) => e.stopPropagation()}>
            <div className="promo-box" role="dialog" aria-label={t.a11y.choosePiece}>
              <span className="promo-title">{t.a11y.promotionTitle}</span>
              {(['q', 'r', 'b', 'n'] as const).map((p) => (
                <button key={p} type="button" onClick={() => choosePromotion(p)} aria-label={t.a11y.promoteTo(p)} autoFocus={p === 'q'}>
                  <PieceArt code={`${promo.color}${p.toUpperCase()}`} animate={false} />
                  <span className="promo-name">{t.a11y.pieceNames[p]}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {landed && <LandingFx key={landed.n} cue={landed} flip={flip} onDone={() => setLanded(null)} />}
      <span className="sr-only" aria-live="polite">{describe()}</span>
    </div>
  );
}

/** The ring and sparks over one square, drawn frame by frame outside the board's clipped edge. */
function LandingFx({ cue, flip, onDone }: { cue: LandingCue; flip: boolean; onDone: () => void }) {
  const { c, r } = sqToRC(cue.square, flip);
  return (
    <div className="landing-fx" style={{ left: `${c * 12.5}%`, top: `${r * 12.5}%` }} aria-hidden>
      <SquareFx correct={cue.correct} onDone={onDone} />
    </div>
  );
}

/** The landing effect itself; fills its parent (a square-sized box). Plays once on mount. */
export function SquareFx({ correct, onDone }: { correct: boolean; onDone?: () => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const draw = mountLanding(svg, correct);
    const reduce = reducedMotion();
    let raf = 0, start = 0;
    const frame = (now: number) => {
      if (!start) start = now;
      const h = now - start;
      draw(h, reduce);
      if (h <= LANDING_MS) raf = requestAnimationFrame(frame);
      else done.current?.();
    };
    draw(0, reduce);
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [correct]);
  return <svg ref={ref} viewBox="0 0 56 56" style={{ display: 'block', width: '100%', height: '100%', overflow: 'visible' }} />;
}

/** Square of the king of the side to move if in check. */
export function checkSquare(fen: string): string | null {
  try {
    const c = new Chess(fen);
    if (!c.inCheck()) return null;
    return kingSquare(c, c.turn());
  } catch { return null; }
}
export function mateSquare(fen: string): string | null {
  try {
    const c = new Chess(fen);
    return c.isCheckmate() ? kingSquare(c, c.turn()) : null;
  } catch { return null; }
}
export function stalemateSquare(fen: string): string | null {
  try {
    const c = new Chess(fen);
    return c.isStalemate() ? kingSquare(c, c.turn()) : null;
  } catch { return null; }
}
function kingSquare(c: Chess, color: 'w' | 'b'): string | null {
  for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === color) return p.square;
  return null;
}
