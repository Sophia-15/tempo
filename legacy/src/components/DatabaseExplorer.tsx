import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Database, Globe, Layers, Loader2 } from 'lucide-react';
import {
  countPiecesInFen,
  ExplorerDatabase,
  ExplorerResult,
  fetchOpeningExplorer,
  fetchSyzygyTablebase,
  TablebaseResult,
} from '../engine/chessDatabase';
import {
  getOfflineBookMoves,
  loadEcoDatabase,
  lookupOpeningByFen,
} from '../data/openings';

interface DatabaseExplorerProps {
  fen: string;
  onlineEnabled: boolean;
  onPlayUciMove: (uci: string) => void;
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function formatTbCategory(cat: string): { label: string; color: string } {
  switch (cat) {
    case 'win':
      return { label: 'Win', color: 'text-[#5BAE4C]' };
    case 'cursed-win':
      return { label: 'Cursed Win', color: 'text-[#a3d160]' };
    case 'draw':
      return { label: 'Draw', color: 'text-neutral-300' };
    case 'blessed-loss':
      return { label: 'Blessed Loss', color: 'text-[#EE8333]' };
    case 'loss':
      return { label: 'Loss', color: 'text-[#e05252]' };
    default:
      return { label: cat, color: 'text-neutral-400' };
  }
}

export const DatabaseExplorer: React.FC<DatabaseExplorerProps> = ({
  fen,
  onlineEnabled,
  onPlayUciMove,
}) => {
  const [source, setSource] = useState<ExplorerDatabase | 'offline'>(
    onlineEnabled ? 'masters' : 'offline'
  );
  const [ecoReady, setEcoReady] = useState(false);
  const [explorer, setExplorer] = useState<ExplorerResult | null>(null);
  const [tablebase, setTablebase] = useState<TablebaseResult | null>(null);
  const [loading, setLoading] = useState(false);

  const pieceCount = useMemo(() => countPiecesInFen(fen), [fen]);
  const isEndgameTablebasePos = pieceCount <= 7;

  useEffect(() => {
    let active = true;
    loadEcoDatabase().then(() => {
      if (active) setEcoReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!onlineEnabled && source !== 'offline') {
      setSource('offline');
    }
  }, [onlineEnabled, source]);

  const offlineOpening = useMemo(
    () => (ecoReady ? lookupOpeningByFen(fen) : null),
    [fen, ecoReady]
  );
  const offlineMoves = useMemo(
    () => (ecoReady ? getOfflineBookMoves(fen) : []),
    [fen, ecoReady]
  );

  useEffect(() => {
    const controller = new AbortController();

    if (!onlineEnabled) {
      setExplorer(null);
      setTablebase(null);
      setLoading(false);
      return () => controller.abort();
    }

    // Fetch Syzygy tablebase when <= 7 pieces
    if (isEndgameTablebasePos) {
      setLoading(true);
      setExplorer(null);
      fetchSyzygyTablebase(fen, controller.signal)
        .then((tb) => {
          if (!controller.signal.aborted) {
            setTablebase(tb);
            setLoading(false);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
      return () => controller.abort();
    }

    setTablebase(null);

    if (source === 'offline') {
      setExplorer(null);
      setLoading(false);
      return () => controller.abort();
    }

    setLoading(true);
    fetchOpeningExplorer(fen, source, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setExplorer(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setExplorer(null);
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [fen, source, onlineEnabled, isEndgameTablebasePos]);

  const activeOpening = explorer?.opening || offlineOpening;

  // Endgame Syzygy Tablebase view
  if (isEndgameTablebasePos && onlineEnabled) {
    const badge = tablebase ? formatTbCategory(tablebase.category) : null;
    return (
      <div className="bg-[#FBF7F1] border border-[#EADFCF] rounded-xl p-3 space-y-2 shrink-0">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[#221C18] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#3D7BE8]" />
            Syzygy Tablebase ({pieceCount} pieces)
          </span>
          {badge && (
            <span className={`font-mono font-bold text-[11px] ${badge.color}`}>
              {badge.label}
              {tablebase?.dtz !== null && tablebase?.dtz !== undefined
                ? ` · DTZ ${Math.abs(tablebase.dtz)}`
                : ''}
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
            <Loader2 className="w-3 h-3 animate-spin" />
            Querying Syzygy tablebase...
          </div>
        ) : !tablebase || tablebase.moves.length === 0 ? (
          <div className="text-[11px] text-neutral-500">
            Tablebase unavailable (offline or terminal position).
          </div>
        ) : (
          <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
            {tablebase.moves.slice(0, 6).map((m) => {
              // Move category in Lichess TB API is from opponent's perspective after move
              const flippedCat =
                m.category === 'loss'
                  ? 'win'
                  : m.category === 'win'
                  ? 'loss'
                  : m.category === 'blessed-loss'
                  ? 'cursed-win'
                  : m.category === 'cursed-win'
                  ? 'blessed-loss'
                  : m.category;
              const info = formatTbCategory(flippedCat);
              return (
                <button
                  key={m.uci}
                  onClick={() => onPlayUciMove(m.uci)}
                  className="w-full flex items-center justify-between px-2 py-1 rounded bg-[#FFFFFF] hover:bg-[#F3EBDF] text-xs transition cursor-pointer"
                >
                  <span className="font-mono font-bold text-[#221C18]">{m.san}</span>
                  <span className={`font-mono text-[11px] font-semibold ${info.color}`}>
                    {info.label}
                    {m.dtz !== null ? ` (DTZ ${Math.abs(m.dtz)})` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-[#FBF7F1] border border-[#EADFCF] rounded-xl p-3 space-y-2 shrink-0">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-xs text-[#221C18] flex items-center gap-1.5">
          <Database className="w-3.5 h-3.5 text-[#B48A5C]" />
          Opening Book
        </span>
        <div className="inline-flex items-center bg-[#FFFFFF] border border-[#EADFCF] rounded-lg p-0.5 text-[10px] font-bold">
          {onlineEnabled && (
            <>
              <button
                type="button"
                onClick={() => setSource('masters')}
                className={`px-2 py-0.5 rounded transition cursor-pointer ${
                  source === 'masters'
                    ? 'bg-[#5BAE4C] text-white'
                    : 'text-neutral-400 hover:text-[#221C18]'
                }`}
              >
                Masters
              </button>
              <button
                type="button"
                onClick={() => setSource('lichess')}
                className={`px-2 py-0.5 rounded transition cursor-pointer ${
                  source === 'lichess'
                    ? 'bg-[#5BAE4C] text-white'
                    : 'text-neutral-400 hover:text-[#221C18]'
                }`}
              >
                Lichess
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setSource('offline')}
            className={`px-2 py-0.5 rounded transition cursor-pointer ${
              source === 'offline'
                ? 'bg-[#5BAE4C] text-white'
                : 'text-neutral-400 hover:text-[#221C18]'
            }`}
          >
            ECO
          </button>
        </div>
      </div>

      {activeOpening && (
        <div className="flex items-center gap-1.5 text-[11px] text-neutral-300 truncate">
          <BookOpen className="w-3 h-3 text-[#B48A5C] shrink-0" />
          <span className="font-mono font-bold text-[#B48A5C]">{activeOpening.eco}</span>
          <span className="truncate">{activeOpening.name}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 py-1">
          <Loader2 className="w-3 h-3 animate-spin" />
          Loading {source === 'masters' ? 'Masters' : 'Lichess'} database...
        </div>
      ) : source !== 'offline' && explorer && explorer.moves.length > 0 ? (
        <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
          {explorer.moves.slice(0, 6).map((m) => {
            const wPct = m.total > 0 ? Math.round((m.white / m.total) * 100) : 0;
            const dPct = m.total > 0 ? Math.round((m.draws / m.total) * 100) : 0;
            const bPct = Math.max(0, 100 - wPct - dPct);
            return (
              <button
                key={m.uci}
                onClick={() => onPlayUciMove(m.uci)}
                title={`${m.san}: ${wPct}% White / ${dPct}% Draw / ${bPct}% Black (${m.total.toLocaleString()} games)`}
                className="w-full grid grid-cols-[44px_46px_1fr] items-center gap-2 px-2 py-1 rounded bg-[#FFFFFF] hover:bg-[#F3EBDF] text-left transition cursor-pointer"
              >
                <span className="font-mono font-bold text-xs text-[#221C18] truncate">{m.san}</span>
                <span className="font-mono text-[10px] text-neutral-400 text-right tabular-nums">
                  {formatCompactCount(m.total)}
                </span>
                <div className="h-3 rounded overflow-hidden flex text-[9px] font-bold leading-3 select-none">
                  {wPct > 0 && (
                    <div
                      style={{ width: `${wPct}%` }}
                      className="bg-[#221C18] text-[#FFFFFF] flex items-center justify-center overflow-hidden"
                    >
                      {wPct >= 18 ? `${wPct}%` : ''}
                    </div>
                  )}
                  {dPct > 0 && (
                    <div
                      style={{ width: `${dPct}%` }}
                      className="bg-[#6B5F56] text-[#221C18] flex items-center justify-center overflow-hidden"
                    >
                      {dPct >= 18 ? `${dPct}%` : ''}
                    </div>
                  )}
                  {bPct > 0 && (
                    <div
                      style={{ width: `${bPct}%` }}
                      className="bg-[#F3EBDF] text-neutral-200 flex items-center justify-center overflow-hidden"
                    >
                      {bPct >= 18 ? `${bPct}%` : ''}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
          <div className="flex items-center justify-between pt-1 text-[10px] text-neutral-500">
            <span className="flex items-center gap-1">
              <Globe className="w-2.5 h-2.5" />
              {source === 'masters' ? 'Masters OTB' : 'Lichess 1600+'}
            </span>
            <span className="font-mono tabular-nums">{explorer.total.toLocaleString()} games</span>
          </div>
        </div>
      ) : offlineMoves.length > 0 ? (
        <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
          {offlineMoves.slice(0, 6).map((m) => (
            <button
              key={m.uci}
              onClick={() => onPlayUciMove(m.uci)}
              className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#FFFFFF] hover:bg-[#F3EBDF] text-left transition cursor-pointer"
            >
              <span className="font-mono font-bold text-xs text-[#221C18] shrink-0">{m.san}</span>
              <span className="text-[11px] text-neutral-400 truncate">
                <span className="font-mono text-[#B48A5C] mr-1">{m.eco}</span>
                {m.name}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="text-[11px] text-neutral-500">
          {source !== 'offline' && onlineEnabled
            ? 'No games found in this database for this position.'
            : 'Out of ECO opening book.'}
        </div>
      )}
    </div>
  );
};
