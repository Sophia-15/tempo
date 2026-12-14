import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, FlipVertical2, Loader2, RotateCcw } from 'lucide-react';
import { ChessBoard } from './ChessBoard';
import { IconBtn, Segmented } from './ui';
import { fetchOpeningExplorer, type ExplorerResult } from '../engine/chessDatabase';
import { fetchLocalExplorer, loadLocalExplorerMeta, type LocalExplorerMeta } from '../engine/localExplorer';
import { getOfflineBookMoves, loadEcoDatabase, lookupOpeningByFen } from '../data/openings';
import { soundManager } from '../utils/sound';
import type { BoardArrow, BoardTheme, PieceType } from '../types/chess';

const START_FEN = new Chess().fen();

interface Ply {
  san: string;
  uci: string;
  from: string;
  to: string;
  fen: string;
}

type Source = 'masters' | 'lichess' | 'book';

interface ExploreMove {
  uci: string;
  san: string;
  total: number;
  white: number;
  draws: number;
  black: number;
  name?: string;
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
const sharePct = (part: number, total: number) => {
  const v = pct(part, total);
  return v === 0 && part > 0 ? '<1%' : `${v}%`;
};

/** White / draw / black split, in the board's wood tones. */
const ResultBar: React.FC<{ white: number; draws: number; black: number }> = ({ white, draws, black }) => {
  const total = white + draws + black;
  const w = pct(white, total);
  const d = pct(draws, total);
  const b = Math.max(0, 100 - w - d);
  const seg = (v: number, bg: string, fg: string) =>
    v > 0 && (
      <div
        style={{ width: `${v}%`, background: bg, color: fg }}
        className="flex items-center justify-center overflow-hidden"
      >
        {v >= 14 ? `${v}%` : ''}
      </div>
    );
  return (
    <div
      className="h-[22px] rounded-[8px] overflow-hidden flex text-[12px] font-bold leading-none border-2 border-[#EADFCF] select-none"
      title={`White ${w}% · Draw ${d}% · Black ${b}%`}
    >
      {seg(w, '#FFFFFF', '#221C18')}
      {seg(d, '#C4B8AB', '#221C18')}
      {seg(b, '#221C18', '#FFFFFF')}
    </div>
  );
};

interface ExplorePageProps {
  theme: BoardTheme;
  flipped: boolean;
  onFlip: () => void;
}

export const ExplorePage: React.FC<ExplorePageProps> = ({ theme, flipped, onFlip }) => {
  const [line, setLine] = useState<Ply[]>([]);
  const [cursor, setCursor] = useState(0); // number of plies shown on the board
  const [source, setSource] = useState<Source>('masters');
  const [ecoReady, setEcoReady] = useState(false);
  const [result, setResult] = useState<ExplorerResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [localMeta, setLocalMeta] = useState<LocalExplorerMeta | null>(null);
  const [hoverUci, setHoverUci] = useState<string | null>(null);

  const fen = cursor === 0 ? START_FEN : line[cursor - 1].fen;
  const lastMove = cursor === 0 ? null : { from: line[cursor - 1].from, to: line[cursor - 1].to };

  useEffect(() => {
    let alive = true;
    loadEcoDatabase().then(() => alive && setEcoReady(true));
    loadLocalExplorerMeta().then((m) => alive && setLocalMeta(m));
    return () => {
      alive = false;
    };
  }, []);

  // Move statistics for the shown position (short delay so stepping quickly doesn't spam the API)
  useEffect(() => {
    if (source === 'book') return;
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    const t = setTimeout(() => {
      (source === 'masters' ? fetchOpeningExplorer(fen, 'masters', controller.signal) : fetchLocalExplorer(fen))
        .then((r) => {
          if (controller.signal.aborted) return;
          setResult(r);
          setFailed(r === null);
          setLoading(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 120);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [fen, source]);

  const hasStats = source !== 'book';
  const shown = result && result.source === source ? result : null;
  const moves: ExploreMove[] = useMemo(() => {
    if (hasStats) return shown?.moves ?? [];
    if (!ecoReady) return [];
    return getOfflineBookMoves(fen).map((m) => ({ uci: m.uci, san: m.san, total: 0, white: 0, draws: 0, black: 0, name: `${m.eco} ${m.name}` }));
  }, [hasStats, shown, fen, ecoReady]);

  const positionTotal = shown ? shown.total : 0;
  const opening = (source === 'masters' ? result?.opening : null) ?? (ecoReady ? lookupOpeningByFen(fen) : null);
  // Remember the last named opening along the line, so the title doesn't vanish once you leave theory
  const lineOpening = useMemo(() => {
    if (!ecoReady) return null;
    for (let i = cursor; i >= 1; i--) {
      const o = lookupOpeningByFen(line[i - 1].fen);
      if (o) return o;
    }
    return null;
  }, [ecoReady, line, cursor]);
  const shownOpening = opening ?? lineOpening;

  const playMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      const chess = new Chess(fen);
      let mv;
      try {
        mv = chess.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        return false;
      }
      if (!mv) return false;
      const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const next = line[cursor];
      if (next && next.uci === uci) {
        setCursor(cursor + 1); // same as the line we already had: keep the rest of it
      } else {
        setLine([...line.slice(0, cursor), { san: mv.san, uci, from: mv.from, to: mv.to, fen: chess.fen() }]);
        setCursor(cursor + 1);
      }
      if (mv.captured) soundManager.playCapture();
      else soundManager.playMove();
      setHoverUci(null);
      return true;
    },
    [fen, line, cursor]
  );

  const playUci = (uci: string) => playMove(uci.slice(0, 2), uci.slice(2, 4), (uci[4] as PieceType) || undefined);

  const goTo = useCallback((ply: number) => setCursor(Math.max(0, Math.min(line.length, ply))), [line.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;
      if (e.key === 'ArrowLeft') goTo(cursor - 1);
      else if (e.key === 'ArrowRight') goTo(cursor + 1);
      else if (e.key === 'ArrowUp' || e.key === 'Home') goTo(0);
      else if (e.key === 'ArrowDown' || e.key === 'End') goTo(line.length);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, cursor, line.length]);

  // Arrows for the top three moves, or just the hovered one
  const arrows: BoardArrow[] = useMemo(() => {
    if (hoverUci) return [{ from: hoverUci.slice(0, 2), to: hoverUci.slice(2, 4), color: '#3559D6', opacity: 0.9 }];
    return moves.slice(0, 3).map((m, i) => ({
      from: m.uci.slice(0, 2),
      to: m.uci.slice(2, 4),
      color: '#3559D6',
      opacity: [0.75, 0.45, 0.3][i],
    }));
  }, [moves, hoverUci]);

  const sideToMove = fen.split(' ')[1] === 'w' ? 'White' : 'Black';

  return (
    <main className="max-w-[1320px] mx-auto px-4 sm:px-8 pt-7 pb-7 flex flex-wrap gap-8 items-start justify-center">
      <section
        aria-label="Board"
        className="flex-[1_1_520px] min-w-0 flex flex-col gap-4"
        style={{ maxWidth: 'min(700px, calc(100vh - 170px))' }}
      >
        <ChessBoard fen={fen} flipped={flipped} theme={theme} lastMove={lastMove} arrows={arrows} onUserMove={playMove} />
        <div className="grid grid-cols-6 gap-2">
          <IconBtn label="Start" onClick={() => goTo(0)} disabled={cursor === 0}>
            <ChevronsLeft className="w-5 h-5" />
          </IconBtn>
          <IconBtn label="Back" onClick={() => goTo(cursor - 1)} disabled={cursor === 0}>
            <ChevronLeft className="w-5 h-5" />
          </IconBtn>
          <IconBtn label="Forward" onClick={() => goTo(cursor + 1)} disabled={cursor >= line.length}>
            <ChevronRight className="w-5 h-5" />
          </IconBtn>
          <IconBtn label="End" onClick={() => goTo(line.length)} disabled={cursor >= line.length}>
            <ChevronsRight className="w-5 h-5" />
          </IconBtn>
          <IconBtn label="Flip board" onClick={onFlip}>
            <FlipVertical2 className="w-5 h-5" />
          </IconBtn>
          <IconBtn
            label="New line"
            onClick={() => {
              setLine([]);
              setCursor(0);
            }}
            disabled={line.length === 0}
          >
            <RotateCcw className="w-5 h-5" />
          </IconBtn>
        </div>
      </section>

      <aside className="flex-[1_1_400px] max-w-[520px] min-w-0 flex flex-col gap-4">
        <div className="t-card p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-[30px] leading-[1.1]" style={{ letterSpacing: '-0.03em' }}>
                Explore
              </h1>
              <p className="mt-1 text-[16px] font-semibold text-[#6B5F56] truncate" title={shownOpening?.name}>
                {shownOpening ? (
                  <>
                    <span className="font-mono text-[#8A5A00] mr-1.5">{shownOpening.eco}</span>
                    {shownOpening.name}
                  </>
                ) : (
                  'Play a move on the board'
                )}
              </p>
            </div>
            <Segmented
              options={[
                { id: 'masters', label: 'Masters' },
                { id: 'lichess', label: `Lichess ${localMeta?.minRating ?? 2500}+` },
                { id: 'book', label: 'Book' },
              ]}
              value={source}
              onChange={(v) => setSource(v as Source)}
            />
          </div>

          {line.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-0.5 gap-y-1 font-mono text-[16px]">
              {line.map((p, i) => (
                <React.Fragment key={i}>
                  {i % 2 === 0 && <span className="text-[#9A8E84] pl-1.5">{i / 2 + 1}.</span>}
                  <button
                    type="button"
                    onClick={() => goTo(i + 1)}
                    className="px-1.5 py-[3px] rounded-[8px] cursor-pointer transition-colors hover:bg-[#221C18]/[0.05]"
                    style={
                      i === cursor - 1
                        ? { background: '#FFE4DC', color: '#A93119' }
                        : { color: i >= cursor ? '#9A8E84' : '#221C18' }
                    }
                  >
                    {p.san}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between text-[15px] font-bold text-[#6B5F56]">
            <span>{sideToMove} to move</span>
            {hasStats && shown && <span className="font-mono">{shown.total.toLocaleString()} games</span>}
          </div>

          {shown && shown.total > 0 && (
            <ResultBar white={shown.white} draws={shown.draws} black={shown.black} />
          )}

          <div className="rounded-[20px] bg-[#FBF7F1] border-2 border-[#EADFCF] p-2 min-h-[120px]">
            {loading && moves.length === 0 ? (
              <div className="flex items-center gap-2 px-2 py-3 text-[15px] font-semibold text-[#6B5F56]">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading games…
              </div>
            ) : moves.length === 0 ? (
              <div className="px-2 py-3 text-[15px] font-semibold text-[#9A8E84]">
                {source === 'masters'
                  ? failed
                    ? 'Could not reach the Masters database. Check your connection or switch to Book.'
                    : 'No master games reached this position.'
                  : source === 'lichess'
                  ? !localMeta
                    ? 'The Lichess database has not been built yet. Run npm run build-explorer.'
                    : cursor >= localMeta.plies
                    ? `The Lichess database only covers the first ${localMeta.plies / 2} moves.`
                    : `No ${localMeta.minRating}+ games reached this position.`
                  : 'This position is outside the opening book.'}
              </div>
            ) : (
              <div className={`flex flex-col gap-1 transition-opacity ${loading ? 'opacity-50' : ''}`}>
                {hasStats && (
                  <div className="grid grid-cols-[64px_56px_64px_1fr] gap-2 px-2 pt-1 pb-1.5 text-[12px] font-extrabold uppercase tracking-[.08em] text-[#9A8E84]">
                    <span>Move</span>
                    <span className="text-right">Played</span>
                    <span className="text-right">Games</span>
                    <span>Results</span>
                  </div>
                )}
                {moves.map((m) => (
                  <button
                    key={m.uci}
                    type="button"
                    onClick={() => playUci(m.uci)}
                    onMouseEnter={() => setHoverUci(m.uci)}
                    onMouseLeave={() => setHoverUci(null)}
                    onFocus={() => setHoverUci(m.uci)}
                    onBlur={() => setHoverUci(null)}
                    className={`grid ${
                      hasStats ? 'grid-cols-[64px_56px_64px_1fr]' : 'grid-cols-[64px_1fr]'
                    } items-center gap-2 px-2 min-h-[42px] rounded-[12px] text-left cursor-pointer transition-colors hover:bg-white`}
                  >
                    <span className="font-mono text-[18px] text-[#221C18]">{m.san}</span>
                    {hasStats ? (
                      <>
                        <span className="font-mono text-[15px] text-right text-[#221C18]">{sharePct(m.total, positionTotal)}</span>
                        <span className="font-mono text-[15px] text-right text-[#6B5F56]">{compact(m.total)}</span>
                        <ResultBar white={m.white} draws={m.draws} black={m.black} />
                      </>
                    ) : (
                      <span className="text-[15px] font-semibold text-[#6B5F56] truncate">{m.name}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {shown && shown.topGames.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-extrabold uppercase tracking-[.08em] text-[#9A8E84]">Top games</span>
              {shown.topGames.map((g) => (
                <a
                  key={g.id}
                  href={`https://lichess.org/${g.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-[12px] bg-[#FBF7F1] border-2 border-[#EADFCF] text-[15px] font-semibold hover:bg-white transition-colors"
                >
                  <span className="truncate">
                    {g.white} <span className="text-[#9A8E84]">vs</span> {g.black}
                  </span>
                  <span className="shrink-0 font-mono text-[14px] text-[#6B5F56]">
                    {g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'}
                    {g.year ? ` · ${g.year}` : ''}
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>
      </aside>
    </main>
  );
};
