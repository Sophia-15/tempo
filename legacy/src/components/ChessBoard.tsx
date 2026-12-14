import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Chess, Square } from 'chess.js';
import {
  BoardArrow,
  BoardTheme,
  MoveClassification,
  PieceColor,
  PieceType,
} from '../types/chess';
import { ChessPieceSvg } from './ChessPieces';
import { ClassificationBadge } from './ClassificationBadge';

export const BOARD_THEMES: Record<string, BoardTheme> = {
  tempo: {
    id: 'tempo',
    name: 'Tempo Wood',
    light: '#F1DFC0',
    dark: '#B98A5E',
    highlightLight: '#F7E27A',
    highlightDark: '#DDB948',
  },
  sky: {
    id: 'sky',
    name: 'Sky',
    light: '#e4ebf8',
    dark: '#8ba3d9',
    highlightLight: '#ffe58a',
    highlightDark: '#f0c95c',
  },
  classic: {
    id: 'classic',
    name: 'Classic Green',
    light: '#ebecd0',
    dark: '#739552',
    highlightLight: '#f5f682',
    highlightDark: '#b9ca43',
  },
  walnut: {
    id: 'walnut',
    name: 'Walnut',
    light: '#f0d9b5',
    dark: '#b58863',
    highlightLight: '#f7ec74',
    highlightDark: '#d9b549',
  },
  ocean: {
    id: 'ocean',
    name: 'Slate Blue',
    light: '#e6ebf2',
    dark: '#647a96',
    highlightLight: '#f6d05d',
    highlightDark: '#e2b13a',
  },
  slate: {
    id: 'slate',
    name: 'Graphite',
    light: '#d5dae0',
    dark: '#525c6b',
    highlightLight: '#d8e396',
    highlightDark: '#92a357',
  },
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

interface ChessBoardProps {
  fen: string;
  flipped: boolean;
  theme: BoardTheme;
  lastMove?: { from: string; to: string } | null;
  moveClassification?: MoveClassification | null;
  /** Colour that briefly tints the last move's squares (the move's rating colour). */
  lastMoveTint?: string | null;
  /** True while the rating badge and tint are fading out. */
  flashFading?: boolean;
  /** Optional floating callout pill above destination square (e.g., 'Free Pieces', 'Checks', 'Checkmate', 'Great!') */
  squareCallout?: { square: string; label: string; color: string } | null;
  /** Optional 'Winner' badge on winning king square when game ends in checkmate */
  winnerKingSquare?: string | null;
  arrows?: BoardArrow[];
  interactive?: boolean;
  onUserMove?: (from: string, to: string, promotion?: PieceType) => boolean;
  retryPrompt?: string | null;
}

function squareToCoords(sq: string, flipped: boolean): { x: number; y: number } {
  const { col, row } = squareToColRow(sq, flipped);
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

function squareToColRow(sq: string, flipped: boolean): { col: number; row: number } {
  const fileIdx = sq.charCodeAt(0) - 97; // 0..7
  const rankIdx = 8 - parseInt(sq[1], 10); // 0..7 (rank 8 -> 0)
  return { col: flipped ? 7 - fileIdx : fileIdx, row: flipped ? 7 - rankIdx : rankIdx };
}

/* ------------------------------------------------------------------ */
/* Piece identity tracking: lets pieces slide between squares instead  */
/* of teleporting whenever the FEN changes.                            */
/* ------------------------------------------------------------------ */

/** Slide timing measured from the chess.com reference recording (~170ms, strong ease-out). */
const MOVE_ANIM_MS = 170;
const MOVE_EASING = 'cubic-bezier(0.22, 0.8, 0.3, 1)';

interface PlacedPiece {
  id: string;
  square: string;
  color: PieceColor;
  type: PieceType;
}

interface PieceLayout {
  fen: string;
  pieces: PlacedPiece[];
  /** Pieces that left the board this update; shown until the mover lands on them. */
  removed: PlacedPiece[];
  /** Pieces that changed square this update. */
  moves: { id: string; from: string; to: string }[];
}

function squareDistance(a: string, b: string): number {
  return Math.hypot(a.charCodeAt(0) - b.charCodeAt(0), a.charCodeAt(1) - b.charCodeAt(1));
}

function computeLayout(prev: PieceLayout | null, fen: string, chess: Chess): PieceLayout {
  const next: Omit<PlacedPiece, 'id'>[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) next.push({ square: cell.square, color: cell.color, type: cell.type as PieceType });
    }
  }

  if (!prev) {
    return {
      fen,
      pieces: next.map((p) => ({ ...p, id: `${p.color}${p.type}-${p.square}` })),
      removed: [],
      moves: [],
    };
  }

  const prevBySquare = new Map(prev.pieces.map((p) => [p.square, p]));
  const pieces: PlacedPiece[] = [];
  const added: Omit<PlacedPiece, 'id'>[] = [];
  const kept = new Set<string>();

  for (const p of next) {
    const old = prevBySquare.get(p.square);
    if (old && old.color === p.color && old.type === p.type) {
      pieces.push(old);
      kept.add(old.id);
    } else {
      added.push(p);
    }
  }

  let removed = prev.pieces.filter((p) => !kept.has(p.id));
  const moves: PieceLayout['moves'] = [];

  const takeMatch = (p: Omit<PlacedPiece, 'id'>, allowPromotion: boolean) => {
    let best: PlacedPiece | null = null;
    for (const r of removed) {
      if (r.color !== p.color) continue;
      const sameType = r.type === p.type;
      const promo = allowPromotion && r.type === 'p' && (p.square[1] === '1' || p.square[1] === '8');
      if (!sameType && !promo) continue;
      if (!best || squareDistance(r.square, p.square) < squareDistance(best.square, p.square)) best = r;
    }
    if (best) removed = removed.filter((r) => r !== best);
    return best;
  };

  const unmatched: Omit<PlacedPiece, 'id'>[] = [];
  for (const p of added) {
    const m = takeMatch(p, false);
    if (m) {
      pieces.push({ ...p, id: m.id });
      moves.push({ id: m.id, from: m.square, to: p.square });
    } else unmatched.push(p);
  }
  for (const p of unmatched) {
    const m = takeMatch(p, true); // pawn -> promoted piece keeps sliding
    if (m) {
      pieces.push({ ...p, id: m.id });
      moves.push({ id: m.id, from: m.square, to: p.square });
    } else {
      pieces.push({ ...p, id: `${p.color}${p.type}-${p.square}-${fen}` });
    }
  }

  return { fen, pieces, removed, moves };
}

interface DragInfo {
  from: string;
  piece: { color: PieceColor; type: PieceType };
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
  wasSelected: boolean;
  sqSize: number;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  flipped,
  theme,
  lastMove,
  moveClassification,
  lastMoveTint,
  flashFading = false,
  squareCallout,
  winnerKingSquare,
  arrows = [],
  interactive = true,
  onUserMove,
  retryPrompt,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const pieceEls = useRef(new Map<string, HTMLDivElement>());
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [rightDragFrom, setRightDragFrom] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragInfo | null>(null);
  const dragRef = useRef<DragInfo | null>(null);
  const [hoverSquare, setHoverSquare] = useState<string | null>(null);
  /** Set when a move is completed by dropping: the piece is already where the user let go, so no slide. */
  const droppedMoveRef = useRef<{ from: string; to: string } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
    color: PieceColor;
  } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  // Stable piece identities across FEN changes
  const layoutRef = useRef<PieceLayout | null>(null);
  const layout = useMemo(
    () => (layoutRef.current?.fen === fen ? layoutRef.current : computeLayout(layoutRef.current, fen, chess)),
    [fen, chess]
  );

  // Clear selection/user-arrows when FEN changes
  const prevFenRef = useRef(fen);
  if (prevFenRef.current !== fen) {
    prevFenRef.current = fen;
    if (selectedSquare) setSelectedSquare(null);
    if (userArrows.length > 0) setUserArrows([]);
    if (pendingPromotion) setPendingPromotion(null);
  }

  // Run slide animations for pieces that changed square (before paint, so nothing flickers)
  useLayoutEffect(() => {
    if (layoutRef.current === layout) return;
    layoutRef.current = layout;
    const dropped = droppedMoveRef.current;
    droppedMoveRef.current = null;

    for (const m of layout.moves) {
      const el = pieceEls.current.get(m.id);
      if (!el) continue;
      el.getAnimations().forEach((a) => a.cancel());
      if (dropped && dropped.from === m.from && dropped.to === m.to) continue;
      const a = squareToColRow(m.from, flipped);
      const b = squareToColRow(m.to, flipped);
      el.style.zIndex = '2';
      const anim = el.animate(
        [
          { transform: `translate(${(a.col - b.col) * 100}%, ${(a.row - b.row) * 100}%)` },
          { transform: 'translate(0, 0)' },
        ],
        { duration: MOVE_ANIM_MS, easing: MOVE_EASING }
      );
      anim.onfinish = anim.oncancel = () => {
        el.style.zIndex = '';
      };
    }

    // Captured pieces stay visible until the capturing piece arrives, then vanish
    for (const r of layout.removed) {
      const el = pieceEls.current.get(r.id);
      if (!el) continue;
      const instant = dropped && dropped.to === r.square;
      el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.999 }, { opacity: 0 }], {
        duration: instant ? 0 : MOVE_ANIM_MS,
        fill: 'forwards',
      });
    }
  }, [layout, flipped]);

  // Legal targets for the selected square
  const legalTargets = useMemo(() => {
    if (!selectedSquare || !interactive) return new Map<string, boolean>();
    const moves = chess.moves({ square: selectedSquare as Square, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, selectedSquare, interactive]);

  // Locate king in check
  const checkedKingSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (cell && cell.type === 'k' && cell.color === turn) {
          return cell.square;
        }
      }
    }
    return null;
  }, [chess]);

  /** Returns true if a move was made (or a promotion picker opened). */
  const tryCommitMove = (from: string, to: string, viaDrop: boolean): boolean => {
    if (!onUserMove) return false;
    const moves = chess.moves({ square: from as Square, verbose: true });
    const matching = moves.filter((m) => m.to === to);
    if (matching.length === 0) return false;

    const needsPromo = matching.some((m) => m.promotion);
    if (needsPromo) {
      const piece = chess.get(from as Square);
      setPendingPromotion({ from, to, color: piece ? piece.color : 'w' });
      setSelectedSquare(null);
      if (viaDrop) droppedMoveRef.current = { from, to };
      return true;
    }

    droppedMoveRef.current = viaDrop ? { from, to } : null;
    const ok = onUserMove(from, to);
    if (!ok) droppedMoveRef.current = null;
    setSelectedSquare(null);
    return ok !== false;
  };

  const getSquareFromPoint = (clientX: number, clientY: number): string | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const relX = (clientX - rect.left) / rect.width;
    const relY = (clientY - rect.top) / rect.height;
    if (relX < 0 || relX >= 1 || relY < 0 || relY >= 1) return null;
    const col = Math.floor(relX * 8);
    const row = Math.floor(relY * 8);
    const fileIdx = flipped ? 7 - col : col;
    const rankIdx = flipped ? 7 - row : row;
    return `${FILES[fileIdx]}${RANKS[rankIdx]}`;
  };

  /** Position the dragged piece centered under the pointer, writing straight to the DOM (no re-render). */
  const positionGhost = (clientX: number, clientY: number) => {
    const ghost = ghostRef.current;
    const board = boardRef.current;
    const d = dragRef.current;
    if (!ghost || !board || !d) return;
    const rect = board.getBoundingClientRect();
    const x = clientX - rect.left - d.sqSize / 2;
    const y = clientY - rect.top - d.sqSize / 2;
    ghost.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };

  // Keep the latest handlers reachable from window listeners
  const latest = useRef({ tryCommitMove, getSquareFromPoint, positionGhost, layout, flipped });
  latest.current = { tryCommitMove, getSquareFromPoint, positionGhost, layout, flipped };

  // Place ghost before first paint of a new drag
  useLayoutEffect(() => {
    if (drag) positionGhost(drag.startX, drag.startY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag]);

  // Window-level pointer tracking while dragging: never loses the piece at the board edge
  useEffect(() => {
    if (!drag) return;
    const endDrag = () => {
      dragRef.current = null;
      setDrag(null);
      setHoverSquare(null);
      document.body.style.cursor = '';
    };

    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 3) d.moved = true;
      latest.current.positionGhost(e.clientX, e.clientY);
      const sq = latest.current.getSquareFromPoint(e.clientX, e.clientY);
      setHoverSquare((prev) => (prev === sq ? prev : sq));
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      const { tryCommitMove: commit, getSquareFromPoint: sqAt, layout: lay, flipped: flip } = latest.current;
      const target = sqAt(e.clientX, e.clientY);

      if (target === d.from || (!d.moved && target === null)) {
        // Plain click on the piece: a second click on an already-selected piece deselects it
        if (d.wasSelected && !d.moved) setSelectedSquare(null);
        endDrag();
        return;
      }

      const committed = target ? commit(d.from, target, true) : false;
      if (!committed) {
        // Illegal drop: slide the piece back home from where it was released
        const p = lay.pieces.find((pp) => pp.square === d.from);
        const el = p ? pieceEls.current.get(p.id) : undefined;
        const board = boardRef.current;
        if (el && board) {
          const rect = board.getBoundingClientRect();
          const { col, row } = squareToColRow(d.from, flip);
          const dx = e.clientX - rect.left - (col + 0.5) * d.sqSize;
          const dy = e.clientY - rect.top - (row + 0.5) * d.sqSize;
          el.style.zIndex = '2';
          const anim = el.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
            { duration: MOVE_ANIM_MS, easing: MOVE_EASING }
          );
          anim.onfinish = anim.oncancel = () => {
            el.style.zIndex = '';
          };
        }
      }
      endDrag();
    };

    const onCancel = (e: PointerEvent) => {
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) endDrag();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [drag]);

  const handleBoardPointerDown = (e: React.PointerEvent) => {
    const sq = getSquareFromPoint(e.clientX, e.clientY);
    if (!sq) return;

    if (e.button === 2) {
      setRightDragFrom(sq);
      setSelectedSquare(null);
      return;
    }
    if (e.button !== 0 || !interactive || pendingPromotion) return;
    e.preventDefault();
    if (userArrows.length > 0) setUserArrows([]);

    const piece = chess.get(sq as Square);

    // Clicking a legal target square of an already selected piece -> slide it there
    if (selectedSquare && legalTargets.has(sq)) {
      tryCommitMove(selectedSquare, sq, false);
      return;
    }

    // Pick up own side-to-move piece: it jumps under the cursor immediately
    if (piece && piece.color === chess.turn()) {
      const rect = boardRef.current!.getBoundingClientRect();
      const info: DragInfo = {
        from: sq,
        piece: { color: piece.color, type: piece.type as PieceType },
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
        wasSelected: selectedSquare === sq,
        sqSize: rect.width / 8,
      };
      dragRef.current = info;
      setSelectedSquare(sq);
      setDrag(info);
      setHoverSquare(sq);
      document.body.style.cursor = 'grabbing';
    } else {
      setSelectedSquare(null);
    }
  };

  const handleBoardPointerUp = (e: React.PointerEvent) => {
    if (e.button === 2 && rightDragFrom) {
      const toSq = getSquareFromPoint(e.clientX, e.clientY);
      if (toSq && toSq !== rightDragFrom) {
        setUserArrows((prev) => {
          const exists = prev.some((a) => a.from === rightDragFrom && a.to === toSq);
          if (exists) return prev.filter((a) => !(a.from === rightDragFrom && a.to === toSq));
          return [...prev, { from: rightDragFrom, to: toSq, color: '#f59e0b', opacity: 0.85 }];
        });
      }
      setRightDragFrom(null);
    }
  };

  const orderedRows = flipped ? [...RANKS].reverse() : [...RANKS];
  const orderedCols = flipped ? [...FILES].reverse() : [...FILES];

  const allArrows = [...arrows, ...userArrows];

  return (
    <div
      ref={boardRef}
      onPointerDown={handleBoardPointerDown}
      onPointerUp={handleBoardPointerUp}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: interactive ? 'none' : undefined, containerType: 'inline-size' }}
      className="relative aspect-square w-full select-none"
    >
      {/* Retry Mistake banner overlay */}
      {retryPrompt && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-[#221C18] text-white text-[14px] font-bold px-4 py-2 rounded-full shadow-lg flex items-center gap-2 pointer-events-none whitespace-nowrap">
          <span className="w-2 h-2 rounded-full bg-[#F6B93B] animate-pulse" />
          {retryPrompt}
        </div>
      )}

      {/* 8x8 Squares Grid */}
      <div
        className="grid grid-cols-8 grid-rows-8 w-full h-full overflow-hidden"
        style={{ borderRadius: '2.4cqw', boxShadow: '0 2.5cqw 6cqw rgba(90,55,20,.28), 0 0 0 0.6cqw #8E6440' }}
      >
        {orderedRows.map((rank, rIdx) =>
          orderedCols.map((file, cIdx) => {
            const sq = `${file}${rank}`;
            const isLight = (FILES.indexOf(file) + RANKS.indexOf(rank)) % 2 === 0;
            const isLastMoveSq = lastMove?.from === sq || lastMove?.to === sq;
            const isSelected = selectedSquare === sq;
            const isCheckedKing = checkedKingSquare === sq;
            const piece = chess.get(sq as Square);
            const canGrab = interactive && piece && piece.color === chess.turn();
            const isLegalTarget = legalTargets.has(sq);
            const isLegalCapture = legalTargets.get(sq) === true;

            let bg = isLight ? theme.light : theme.dark;
            if (isLastMoveSq || isSelected) {
              bg = isLight ? theme.highlightLight : theme.highlightDark;
            }

            const coordColor = theme.id === 'tempo' ? (isLight ? '#9A6B42' : '#F7EBD6') : isLight ? theme.dark : theme.light;
            const showClassificationHere = lastMove?.to === sq && moveClassification;

            return (
              <div
                key={sq}
                style={{ backgroundColor: bg }}
                className={`relative w-full h-full flex items-center justify-center ${
                  drag ? '' : canGrab ? 'cursor-grab' : interactive ? 'cursor-pointer' : ''
                }`}
              >
                {/* Rating tint on the last move's squares (fades with the badge) */}
                {isLastMoveSq && lastMoveTint && (
                  <div
                    className="absolute inset-0 pointer-events-none animate-tint-in"
                    style={{
                      backgroundColor: lastMoveTint,
                      opacity: flashFading ? 0 : 0.5,
                      transition: 'opacity 400ms ease',
                    }}
                  />
                )}

                {/* Check red radial glow */}
                {isCheckedKing && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle, #FF6A5C 0%, rgba(217,58,58,.9) 32%, rgba(217,58,58,0) 74%)',
                    }}
                  />
                )}

                {/* Rank coordinate on left-most column */}
                {cIdx === 0 && (
                  <span
                    className="absolute leading-none pointer-events-none"
                    style={{ color: coordColor, top: '0.5cqw', left: '0.7cqw', font: '800 max(10px, 2.1cqw)/1 Figtree, sans-serif' }}
                  >
                    {rank}
                  </span>
                )}

                {/* File coordinate on bottom-most row */}
                {rIdx === 7 && (
                  <span
                    className="absolute leading-none pointer-events-none"
                    style={{ color: coordColor, bottom: '0.4cqw', right: '0.7cqw', font: '800 max(10px, 2.1cqw)/1 Figtree, sans-serif' }}
                  >
                    {file}
                  </span>
                )}

                {/* Hovered square outline while dragging */}
                {drag && hoverSquare === sq && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ boxShadow: `inset 0 0 0 ${Math.max(2, Math.round(drag.sqSize * 0.05))}px rgba(255,255,255,0.65)` }}
                  />
                )}

                {/* Legal move indicator dot or capture ring */}
                {isLegalTarget && !isLegalCapture && (
                  <div className="rounded-full z-20 pointer-events-none" style={{ width: '3.6cqw', height: '3.6cqw', background: 'rgba(60,30,10,.25)' }} />
                )}
                {isLegalTarget && isLegalCapture && (
                  <div
                    className="absolute inset-0 z-20 pointer-events-none"
                    style={{ inset: '0.5cqw', borderRadius: '50%', border: '1cqw solid rgba(60,30,10,.25)' }}
                  />
                )}

                {/* Move classification badge pinned to top-right of destination square */}
                {showClassificationHere && (
                  <div
                    className={`absolute top-0 right-0 z-30 pointer-events-none ${
                      cIdx === 7 ? 'translate-x-[4%]' : 'translate-x-[30%]'
                    } ${rIdx === 0 ? '-translate-y-[4%]' : '-translate-y-[30%]'}`}
                    style={{ opacity: flashFading ? 0 : 1, transition: 'opacity 400ms ease' }}
                  >
                    <div className="animate-badge-pop">
                      <ClassificationBadge classification={moveClassification} size="board" />
                    </div>
                  </div>
                )}

                {/* Floating callout pill above square (matches video: 'Free Pieces', 'Checks', 'Checkmate', 'Great!') */}
                {squareCallout?.square === sq && (
                  <div
                    style={{ backgroundColor: squareCallout.color }}
                    className="absolute -top-7 left-1/2 -translate-x-1/2 z-40 px-2.5 py-1 rounded-[8px] text-[12px] font-extrabold text-white whitespace-nowrap shadow-lg pointer-events-none animate-badge-pop"
                  >
                    {squareCallout.label}
                  </div>
                )}

                {/* Winner pill on winning king square on checkmate (matches video 2:28!) */}
                {winnerKingSquare === sq && (
                  <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 z-40 px-2.5 py-1 rounded-[8px] bg-[#5BAE4C] text-[12px] font-extrabold text-white whitespace-nowrap shadow-md pointer-events-none animate-badge-pop">
                    Winner
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Piece Layer: absolutely positioned so pieces can slide between squares */}
      <div className="absolute inset-0 pointer-events-none z-10">
        {[...layout.removed, ...layout.pieces].map((p) => {
          const { col, row } = squareToColRow(p.square, flipped);
          const hidden = drag?.from === p.square && layout.pieces.includes(p);
          return (
            <div
              key={p.id}
              ref={(el) => {
                if (el) pieceEls.current.set(p.id, el);
                else pieceEls.current.delete(p.id);
              }}
              className="absolute flex items-center justify-center will-change-transform"
              style={{
                left: `${col * 12.5}%`,
                top: `${row * 12.5}%`,
                width: '12.5%',
                height: '12.5%',
                visibility: hidden ? 'hidden' : undefined,
              }}
            >
              <div className="w-full h-full">
                <ChessPieceSvg color={p.color} type={p.type} />
              </div>
            </div>
          );
        })}
      </div>

      {/* SVG Arrow Layer (Engine Best Move + User Arrows) */}
      {allArrows.length > 0 && (
        <svg
          viewBox="0 0 800 800"
          className="absolute inset-0 w-full h-full pointer-events-none z-20"
        >
          {allArrows.map((arrow, idx) => {
            const start = squareToCoords(arrow.from, flipped);
            const end = squareToCoords(arrow.to, flipped);
            const dx = end.x - start.x;
            const dy = end.y - start.y;
            const len = Math.hypot(dx, dy);
            if (len < 1) return null;

            const ux = dx / len;
            const uy = dy / len;
            const headLen = 38;
            const headWidth = 44;
            const shaftWidth = 18;

            const startOffset = 22;
            const sx = start.x + ux * startOffset;
            const sy = start.y + uy * startOffset;
            const lineEndX = end.x - ux * headLen;
            const lineEndY = end.y - uy * headLen;

            // Perpendicular vector
            const px = -uy;
            const py = ux;

            const tipX = end.x - ux * 6;
            const tipY = end.y - uy * 6;
            const leftX = lineEndX + px * (headWidth / 2);
            const leftY = lineEndY + py * (headWidth / 2);
            const rightX = lineEndX - px * (headWidth / 2);
            const rightY = lineEndY - py * (headWidth / 2);

            return (
              <g key={`${arrow.from}-${arrow.to}-${idx}`} opacity={arrow.opacity ?? 0.85}>
                <line
                  x1={sx}
                  y1={sy}
                  x2={lineEndX + ux * 2}
                  y2={lineEndY + uy * 2}
                  stroke={arrow.color}
                  strokeWidth={shaftWidth}
                  strokeLinecap="round"
                />
                <polygon
                  points={`${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`}
                  fill={arrow.color}
                />
              </g>
            );
          })}
        </svg>
      )}

      {/* Dragging Piece Ghost */}
      {drag && (
        <div
          ref={ghostRef}
          className="absolute left-0 top-0 pointer-events-none z-50 flex items-center justify-center will-change-transform"
          style={{ width: '12.5%', height: '12.5%' }}
        >
          <div className="w-full h-full drop-shadow-[0_6px_8px_rgba(90,55,20,0.35)]">
            <ChessPieceSvg color={drag.piece.color} type={drag.piece.type} />
          </div>
        </div>
      )}

      {/* Pawn Promotion Picker */}
      {pendingPromotion && (
        <div className="absolute inset-0 z-40 bg-[#221C18]/45 flex items-center justify-center" style={{ borderRadius: '2.4cqw' }}>
          <div className="t-card p-3 shadow-2xl flex items-center gap-2 animate-modal">
            {(['q', 'r', 'b', 'n'] as PieceType[]).map((pt) => (
              <button
                key={pt}
                onClick={() => {
                  onUserMove?.(pendingPromotion.from, pendingPromotion.to, pt);
                  setPendingPromotion(null);
                }}
                className="w-16 h-16 rounded-[16px] bg-[#FBF7F1] hover:bg-[#FFE4DC] border-2 border-[#EADFCF] p-1.5 transition"
              >
                <ChessPieceSvg color={pendingPromotion.color} type={pt} />
              </button>
            ))}
            <button
              onClick={() => {
                droppedMoveRef.current = null;
                setPendingPromotion(null);
              }}
              className="ml-1 text-[15px] font-bold text-[#6B5F56] hover:text-[#221C18] px-2 py-1"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
