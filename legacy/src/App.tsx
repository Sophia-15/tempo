import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, Square } from 'chess.js';
import {
  ArrowLeft,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FlipVertical2,
  Pause,
  Play,
  Settings,
  Star,
  Upload,
  Volume2,
  VolumeX,
  Palette,
  Copy,
  Check,
  Award,
  Search,
  Database,
  RefreshCw,
  BookOpen,
  GraduationCap,
  Swords,
} from 'lucide-react';
import {
  AnalyzedMove,
  AppMode,
  BoardArrow,
  BoardThemeId,
  EngineEval,
  EngineLine,
  EngineStrength,
  GameReviewSummary,
  MoveClassification,
  ParsedGame,
  PhaseTakeaway,
  PieceType,
  SkillId,
  ScenarioCategory,
} from './types/chess';
import { computeMaterialFromFen, formatClockDisplay, parsePgnGame } from './utils/pgnParser';
import { ENGINE_DIFFICULTY_CONFIGS, StockfishWorkerClient } from './engine/stockfishService';
import { analyzeFullGame, formatEvalScore } from './engine/analysisEngine';
import { loadEcoDatabase } from './data/openings';
import { soundManager } from './utils/sound';
import { EvalBar } from './components/EvalBar';
import { BOARD_THEMES, ChessBoard } from './components/ChessBoard';
import { PIECE_SET_CREDIT } from './components/ChessPieces';
import { PlayerBar } from './components/PlayerBar';
import { CoachPanel } from './components/CoachPanel';
import { EvalGraph } from './components/EvalGraph';
import { ReviewSummary } from './components/ReviewSummary';
import { MoveList } from './components/MoveList';
import { ImportPgnModal, PgnUploadForm } from './components/ImportPgnModal';
import { DatabaseExplorer } from './components/DatabaseExplorer';
import { RepertoirePanel } from './components/RepertoirePanel';
import { ScenarioPanel } from './components/ScenarioPanel';
import { useInteractiveTrainer } from './hooks/useInteractiveTrainer';
import { usePlayCoach } from './hooks/usePlayCoach';
import { PlayCoachPanel } from './components/PlayCoachPanel';
import { TopNav, type NavMode } from './components/TopNav';
import { CharactersPage } from './components/CharactersPage';
import { ExplorePage } from './components/ExplorePage';
import { ScenarioSetsColumn } from './components/ScenarioPanel';
import { Bubble, Chip, OttoAvatar } from './components/ui';
import { COACH, characterById } from './data/characters';

type ReviewView = 'summary' | 'moves' | 'skills' | 'analysis';

const STARTING_FEN = new Chess().fen();
const TAKEAWAY_ORDER: PhaseTakeaway['id'][] = ['openings', 'tactics', 'strategy'];

const ARROW_COLORS = {
  best: '#5BAE4C',
  mistake: '#EE8333',
  threat: '#D93A3A',
  opportunity: '#1BAFA6',
};

const SKILL_META: { id: SkillId; label: string; description: string; target: number }[] = [
  { id: 'free_pieces', label: 'Free Pieces', description: 'Capturing unprotected or vulnerable enemy pieces', target: 5 },
  { id: 'checks', label: 'Checks', description: 'Delivering accurate forcing checks to press an attack', target: 5 },
  { id: 'checkmates', label: 'Checkmates', description: 'Converting winning attacks into checkmate', target: 3 },
  { id: 'retreats', label: 'Retreats', description: 'Moving threatened pieces to safety accurately', target: 5 },
];

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>('play');
  const [extraPage, setExtraPage] = useState<'characters' | 'explore' | null>(null);
  const showCharacters = extraPage === 'characters';
  const [scenarioSet, setScenarioSet] = useState<ScenarioCategory>('opening_ideas');
  const [game, setGame] = useState<ParsedGame | null>(null);
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [view, setView] = useState<ReviewView>('summary');
  const [activeTakeawayId, setActiveTakeawayId] = useState<PhaseTakeaway['id'] | null>(null);

  // Analysis state
  const [analyzedMoves, setAnalyzedMoves] = useState<AnalyzedMove[]>([]);
  const [initialEval, setInitialEval] = useState<EngineEval | null>(null);
  const [summary, setSummary] = useState<GameReviewSummary | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 1 });
  const [analysisDepth, setAnalysisDepth] = useState<number>(15);
  const [engineStrength, setEngineStrength] = useState<EngineStrength>('full');
  const [useCloudDb, setUseCloudDb] = useState<boolean>(true);
  const [engineName, setEngineName] = useState<string>('Stockfish 19 NNUE');
  const [engineError, setEngineError] = useState<string | null>(null);

  // Live MultiPV lines
  const [showExplain, setShowExplain] = useState<boolean>(false);
  const [liveLines, setLiveLines] = useState<EngineLine[]>([]);

  // Board settings & interactive state
  const [flipped, setFlipped] = useState<boolean>(false);
  const [themeId, setThemeId] = useState<BoardThemeId>('tempo');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [copiedPgn, setCopiedPgn] = useState<boolean>(false);

  // Best Move + Follow-up Stepper
  const [bestPreviewStep, setBestPreviewStep] = useState<number>(0);

  // Retry Mistake state
  const [retryMode, setRetryMode] = useState<boolean>(false);
  const [retryFeedback, setRetryFeedback] = useState<{
    status: 'idle' | 'success' | 'wrong';
    message: string;
  } | null>(null);

  // Free variation exploration
  const [explorationFen, setExplorationFen] = useState<string | null>(null);
  const [explorationLastMove, setExplorationLastMove] = useState<{ from: string; to: string } | null>(
    null
  );

  // Import modal
  const [importOpen, setImportOpen] = useState<boolean>(false);

  // Interactive Repertoire & Scenario Trainer hook
  const handleFlipToSide = useCallback((side: 'w' | 'b') => {
    setFlipped(side === 'b');
  }, []);

  const coach = usePlayCoach({ onFlipToSide: handleFlipToSide });

  const trainer = useInteractiveTrainer({
    appMode,
    engineStrength,
    onFlipToSide: handleFlipToSide,
  });

  // Refs
  const settingsRef = useRef<HTMLDivElement>(null);
  const batchClientRef = useRef<StockfishWorkerClient | null>(null);
  const liveClientRef = useRef<StockfishWorkerClient | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const liveStopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    batchClientRef.current = new StockfishWorkerClient('full');
    liveClientRef.current = new StockfishWorkerClient('full');
    loadEcoDatabase().catch(() => {});

    return () => {
      abortRef.current?.abort();
      liveStopRef.current?.();
      batchClientRef.current?.terminate();
      liveClientRef.current?.terminate();
    };
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [settingsOpen]);

  // Run full-game review
  const runGameReview = useCallback(
    async (
      targetGame: ParsedGame,
      depth: number,
      strength: EngineStrength,
      cloudEnabled: boolean
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsAnalyzing(true);
      setEngineError(null);
      setSummary(null);
      setAnalyzedMoves([]);
      setActiveTakeawayId(null);
      setProgress({ done: 0, total: targetGame.moves.length });

      try {
        const client = batchClientRef.current ?? new StockfishWorkerClient(strength);
        client.setStrength(strength);
        batchClientRef.current = client;
        liveClientRef.current?.setStrength(strength);

        await client.init();
        setEngineName(
          client.engineName || (strength === 'full' ? 'Stockfish 19 NNUE' : 'Stockfish 19 Lite')
        );

        const result = await analyzeFullGame(
          client,
          targetGame,
          depth,
          (done, total, partial) => {
            setProgress({ done, total });
            setAnalyzedMoves(partial);
          },
          controller.signal,
          { useCloudEval: cloudEnabled, useTablebase: cloudEnabled }
        );

        if (controller.signal.aborted) return;

        setGame((prev) =>
          prev
            ? {
                ...prev,
                openingName: result.openingName,
                openingEco: result.openingEco,
                bookDepth: result.bookDepth,
              }
            : prev
        );
        setAnalyzedMoves(result.moves);
        setInitialEval(result.initialEval);
        setSummary(result.summary);
        setIsAnalyzing(false);
        soundManager.playSuccess();
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setIsAnalyzing(false);
        setEngineError(err instanceof Error ? err.message : 'Stockfish encountered an error.');
      }
    },
    []
  );

  // Always import AND analyze
  const handleImportAndAnalyze = useCallback(
    (rawPgn: string, depth: number, strength: EngineStrength, cloudEnabled: boolean) => {
      const parsed = parsePgnGame(rawPgn);
      abortRef.current?.abort();
      setIsPlaying(false);
      setGame(parsed);
      setAnalysisDepth(depth);
      setEngineStrength(strength);
      setUseCloudDb(cloudEnabled);
      setAnalyzedMoves([]);
      setInitialEval(null);
      setSummary(null);
      setActiveTakeawayId(null);
      setBestPreviewStep(0);
      setRetryMode(false);
      setRetryFeedback(null);
      setExplorationFen(null);
      setExplorationLastMove(null);
      setCurrentPly(0);
      setView('summary');
      runGameReview(parsed, depth, strength, cloudEnabled);
    },
    [runGameReview]
  );

  // Step to specific ply
  const goToPly = useCallback(
    (ply: number, playAudio = true) => {
      if (!game) return;
      const clamped = Math.max(0, Math.min(game.moves.length, ply));
      setCurrentPly(clamped);
      setActiveTakeawayId(null);
      setBestPreviewStep(0);
      setRetryMode(false);
      setRetryFeedback(null);
      setExplorationFen(null);
      setExplorationLastMove(null);

      if (playAudio && clamped > 0) {
        const mv = game.moves[clamped - 1];
        const am = analyzedMoves[clamped - 1];
        if (am?.classification === 'brilliant' || am?.skillEarned) {
          soundManager.playBrilliant();
        } else if (mv.san.includes('#')) {
          soundManager.playGameEnd();
        } else if (mv.san.includes('+')) {
          soundManager.playCheck();
        } else if (mv.flags.includes('k') || mv.flags.includes('q')) {
          soundManager.playCastle();
        } else if (mv.promotion) {
          soundManager.playPromote();
        } else if (mv.captured) {
          soundManager.playCapture();
        } else {
          soundManager.playMove();
        }
      }
    },
    [game, analyzedMoves]
  );

  const currentAnalyzedMove: AnalyzedMove | null =
    game && currentPly > 0 && analyzedMoves[currentPly - 1]
      ? analyzedMoves[currentPly - 1]
      : null;
  const currentParsedMove = game && currentPly > 0 ? game.moves[currentPly - 1] : null;

  const activeTakeaway: PhaseTakeaway | null = useMemo(() => {
    if (!activeTakeawayId || !summary) return null;
    return summary.takeaways.find((t) => t.id === activeTakeawayId) ?? null;
  }, [activeTakeawayId, summary]);

  // Compute Best Move follow-up board position when bestPreviewStep > 0
  const bestPreviewState = useMemo(() => {
    if (bestPreviewStep <= 0 || !currentAnalyzedMove) return null;
    const chess = new Chess(currentAnalyzedMove.fenBefore);
    let lastMove: { from: string; to: string } | null = null;
    const movesToApply = Math.min(bestPreviewStep - 1, currentAnalyzedMove.bestLineUci.length);

    for (let i = 0; i < movesToApply; i++) {
      const uci = currentAnalyzedMove.bestLineUci[i];
      if (!uci || uci.length < 4) break;
      try {
        const m = chess.move({
          from: uci.slice(0, 2) as Square,
          to: uci.slice(2, 4) as Square,
          promotion: uci[4] as PieceType | undefined,
        });
        if (!m) break;
        lastMove = { from: m.from, to: m.to };
      } catch {
        break;
      }
    }

    const nextUci = currentAnalyzedMove.bestLineUci[movesToApply];
    const nextArrow: BoardArrow | null =
      nextUci && nextUci.length >= 4
        ? {
            from: nextUci.slice(0, 2),
            to: nextUci.slice(2, 4),
            color: ARROW_COLORS.best,
            opacity: 0.92,
          }
        : null;

    return {
      fen: chess.fen(),
      lastMove,
      nextArrow,
    };
  }, [bestPreviewStep, currentAnalyzedMove]);

  const displayedFen = useMemo(() => {
    if (!game) return STARTING_FEN;
    if (explorationFen) return explorationFen;
    if (bestPreviewState) return bestPreviewState.fen;
    if (retryMode && currentParsedMove) return currentParsedMove.fenBefore;
    if (currentPly === 0) return game.initialFen;
    return game.moves[currentPly - 1]?.fenAfter ?? game.initialFen;
  }, [game, explorationFen, bestPreviewState, retryMode, currentParsedMove, currentPly]);

  // Live MultiPV analysis when Explain is open, Analysis tab is active, or exploring
  useEffect(() => {
    liveStopRef.current?.();
    liveStopRef.current = null;

    if (!game || (!showExplain && !explorationFen && view !== 'analysis')) {
      setLiveLines([]);
      return;
    }

    let cancelled = false;
    const client = liveClientRef.current;
    if (!client) return;

    const timer = setTimeout(() => {
      client.setStrength(engineStrength);
      client
        .startLiveAnalysis(displayedFen, Math.min(22, analysisDepth + 4), 3, (lines) => {
          if (!cancelled) setLiveLines(lines);
        })
        .then((stopFn) => {
          if (cancelled) stopFn();
          else {
            liveStopRef.current = stopFn;
            if (client.engineName) setEngineName(client.engineName);
          }
        })
        .catch(() => {});
    }, 100);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      liveStopRef.current?.();
      liveStopRef.current = null;
    };
  }, [game, displayedFen, showExplain, explorationFen, view, analysisDepth, engineStrength]);

  // Auto-play timer
  useEffect(() => {
    if (!isPlaying || !game) return;
    if (currentPly >= game.moves.length) {
      setIsPlaying(false);
      return;
    }
    const id = setTimeout(() => {
      goToPly(currentPly + 1, true);
    }, 850);
    return () => clearTimeout(id);
  }, [isPlaying, currentPly, game, goToPly]);

  // Step Next (moves -> Openings -> Tactics -> Strategy)
  const handleNextStep = useCallback(() => {
    if (!game) return;
    setIsPlaying(false);

    if (activeTakeawayId) {
      const idx = TAKEAWAY_ORDER.indexOf(activeTakeawayId);
      if (idx >= 0 && idx < TAKEAWAY_ORDER.length - 1) {
        setActiveTakeawayId(TAKEAWAY_ORDER[idx + 1]);
      }
      return;
    }

    if (currentPly < game.moves.length) {
      goToPly(currentPly + 1, true);
    } else if (summary) {
      setBestPreviewStep(0);
      setActiveTakeawayId('openings');
    }
  }, [game, activeTakeawayId, currentPly, goToPly, summary]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (importOpen) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;

      if (e.key.toLowerCase() === 'f') {
        setFlipped((f) => !f);
        return;
      }
      if (extraPage || appMode !== 'review' || !game) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (view === 'summary') setView('moves');
        handleNextStep();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        if (view === 'summary') setView('moves');
        if (activeTakeawayId) {
          const idx = TAKEAWAY_ORDER.indexOf(activeTakeawayId);
          if (idx > 0) setActiveTakeawayId(TAKEAWAY_ORDER[idx - 1]);
          else setActiveTakeawayId(null);
        } else {
          goToPly(currentPly - 1, true);
        }
      } else if (e.key === 'ArrowUp' || e.key === 'Home') {
        e.preventDefault();
        setIsPlaying(false);
        goToPly(0, false);
      } else if (e.key === 'ArrowDown' || e.key === 'End') {
        e.preventDefault();
        setIsPlaying(false);
        goToPly(game.moves.length, false);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (view === 'summary') setView('moves');
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appMode, extraPage, importOpen, game, view, currentPly, activeTakeawayId, goToPly, handleNextStep]);

  // Interactive board moves (Retry or Free Exploration)
  const handleUserMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (!game) return false;
      const chess = new Chess(displayedFen);
      let played;
      try {
        played = chess.move({ from: from as Square, to: to as Square, promotion: promotion || 'q' });
      } catch {
        return false;
      }
      if (!played) return false;

      const uci = `${played.from}${played.to}${played.promotion || ''}`;

      if (retryMode && currentAnalyzedMove) {
        const bestUci = currentAnalyzedMove.bestMoveUci;
        if (uci === bestUci) {
          soundManager.playBrilliant();
          setRetryFeedback({
            status: 'success',
            message: `${played.san} is the engine's top move!`,
          });
          setExplorationFen(chess.fen());
          setExplorationLastMove({ from: played.from, to: played.to });
          return true;
        }
        if (uci === currentAnalyzedMove.uci) {
          soundManager.playError();
          setRetryFeedback({
            status: 'wrong',
            message: `That was the move played in the game (${played.san}). Try another option.`,
          });
          return false;
        }
        soundManager.playError();
        setRetryFeedback({
          status: 'wrong',
          message: `${played.san} isn't the sharpest choice. Hint: check the piece on ${bestUci.slice(0, 2).toUpperCase()}.`,
        });
        return false;
      }

      if (played.captured) soundManager.playCapture();
      else soundManager.playMove();
      setIsPlaying(false);
      setBestPreviewStep(0);
      setActiveTakeawayId(null);
      if (view === 'summary') setView('moves');
      setExplorationFen(chess.fen());
      setExplorationLastMove({ from: played.from, to: played.to });
      return true;
    },
    [game, displayedFen, retryMode, currentAnalyzedMove, view]
  );

  const handlePlayUciMove = (uci: string) => {
    if (!uci || uci.length < 4) return;
    handleUserMove(
      uci.slice(0, 2),
      uci.slice(2, 4),
      (uci[4] as PieceType) || undefined
    );
  };

  const handlePlayEngineLine = (line: EngineLine) => {
    const firstUci = line.pvUci[0];
    if (!firstUci) return;
    handlePlayUciMove(firstUci);
  };

  // Active evaluation for EvalBar
  const activeEval: EngineEval | null = useMemo(() => {
    if (!game) return null;
    if ((explorationFen || view === 'analysis') && liveLines.length > 0) {
      const top = liveLines[0];
      return {
        type: top.type,
        value: top.value,
        depth: top.depth,
        bestMoveUci: top.pvUci[0] || '',
        pvUci: top.pvUci,
      };
    }
    if ((bestPreviewStep > 0 || retryMode) && currentAnalyzedMove) {
      return currentAnalyzedMove.evalBefore;
    }
    if (currentAnalyzedMove) {
      return currentAnalyzedMove.evalAfter;
    }
    if (currentPly === 0 && initialEval) {
      return initialEval;
    }
    return null;
  }, [game, explorationFen, view, liveLines, bestPreviewStep, retryMode, currentAnalyzedMove, currentPly, initialEval]);

  // Automatic color-coded tactical arrows (EXACT match to Chess.com video!)
  const boardArrows: BoardArrow[] = useMemo(() => {
    const list: BoardArrow[] = [];

    if (bestPreviewState) {
      if (bestPreviewState.nextArrow) list.push(bestPreviewState.nextArrow);
      return list;
    }
    if (retryMode) return list;

    if ((explorationFen || view === 'analysis') && liveLines.length > 0 && liveLines[0].pvUci[0]?.length >= 4) {
      const best = liveLines[0].pvUci[0];
      list.push({
        from: best.slice(0, 2),
        to: best.slice(2, 4),
        color: ARROW_COLORS.best,
        opacity: 0.85,
      });
      return list;
    }

    if (!activeTakeawayId && currentAnalyzedMove?.autoArrows?.length) {
      for (const a of currentAnalyzedMove.autoArrows) {
        list.push({
          from: a.from,
          to: a.to,
          color: ARROW_COLORS[a.kind],
          opacity: 0.88,
        });
      }
    }

    return list;
  }, [bestPreviewState, retryMode, explorationFen, view, liveLines, activeTakeawayId, currentAnalyzedMove]);

  const activeLastMove = useMemo(() => {
    if (!game) return null;
    if (explorationLastMove) return explorationLastMove;
    if (bestPreviewState) {
      if (bestPreviewState.lastMove) return bestPreviewState.lastMove;
      const prev = currentPly >= 2 ? game.moves[currentPly - 2] : null;
      return prev ? { from: prev.from, to: prev.to } : null;
    }
    if (retryMode) {
      const prev = currentPly >= 2 ? game.moves[currentPly - 2] : null;
      return prev ? { from: prev.from, to: prev.to } : null;
    }
    return currentParsedMove ? { from: currentParsedMove.from, to: currentParsedMove.to } : null;
  }, [game, explorationLastMove, bestPreviewState, retryMode, currentPly, currentParsedMove]);

  const activeBoardClassification: MoveClassification | null =
    !explorationFen && !bestPreviewState && !retryMode && currentAnalyzedMove
      ? currentAnalyzedMove.classification
      : null;

  // Floating square callout ('Checkmate', 'Free Pieces', 'Checks', 'Great!') + Winner king badge (matches video 0:54, 1:16, 1:56, 2:28!)
  const { squareCallout, winnerKingSquare } = useMemo(() => {
    if (!game || explorationFen || bestPreviewState || retryMode || !currentAnalyzedMove) {
      return { squareCallout: null, winnerKingSquare: null };
    }
    const afterChess = new Chess(currentAnalyzedMove.fenAfter);
    let winKingSq: string | null = null;
    if (afterChess.isCheckmate()) {
      const winnerColor = currentAnalyzedMove.color;
      const board = afterChess.board();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const cell = board[r][c];
          if (cell && cell.type === 'k' && cell.color === winnerColor) {
            winKingSq = cell.square;
          }
        }
      }
      return {
        squareCallout: { square: currentAnalyzedMove.to, label: 'Checkmate', color: '#3D7BE8' },
        winnerKingSquare: winKingSq,
      };
    }

    if (currentAnalyzedMove.skillEarned) {
      return {
        squareCallout: {
          square: currentAnalyzedMove.to,
          label: currentAnalyzedMove.skillEarned.label,
          color: '#3D7BE8',
        },
        winnerKingSquare: null,
      };
    }

    if (currentAnalyzedMove.classification === 'great') {
      return {
        squareCallout: { square: currentAnalyzedMove.to, label: 'Great!', color: '#3D7BE8' },
        winnerKingSquare: null,
      };
    }

    if (currentAnalyzedMove.classification === 'brilliant') {
      return {
        squareCallout: { square: currentAnalyzedMove.to, label: 'Brilliant!!', color: '#1BAFA6' },
        winnerKingSquare: null,
      };
    }

    return { squareCallout: null, winnerKingSquare: null };
  }, [game, explorationFen, bestPreviewState, retryMode, currentAnalyzedMove]);

  // Skill counts earned up to currentPly (for live Skill progress strip above eval graph!)
  const currentSkillProgress = useMemo(() => {
    if (!currentAnalyzedMove?.skillEarned) return null;
    const skillId = currentAnalyzedMove.skillEarned.id;
    const meta = SKILL_META.find((s) => s.id === skillId);
    if (!meta) return null;
    const earnedSoFar = analyzedMoves
      .slice(0, currentPly)
      .filter((m) => m.skillEarned?.id === skillId).length;
    return {
      label: meta.label,
      earned: earnedSoFar,
      target: Math.max(meta.target, earnedSoFar),
    };
  }, [currentAnalyzedMove, analyzedMoves, currentPly]);

  // Grouped skills for Skills tab
  const skillsBreakdown = useMemo(() => {
    return SKILL_META.map((meta) => {
      const matchingPlies = analyzedMoves
        .filter((m) => m.skillEarned?.id === meta.id)
        .map((m) => m.ply);
      return { ...meta, plies: matchingPlies };
    });
  }, [analyzedMoves]);

  const isTrainerMode = appMode === 'repertoire' || appMode === 'scenarios';
  const isPlayMode = appMode === 'play';
  const effectiveBoardFen = isPlayMode
    ? coach.boardDisplay.fen
    : isTrainerMode
    ? trainer.boardDisplay.fen
    : displayedFen;
  const material = useMemo(() => computeMaterialFromFen(effectiveBoardFen), [effectiveBoardFen]);
  const currentTurn = effectiveBoardFen.split(' ')[1] === 'b' ? 'b' : 'w';

  const latestClocks = useMemo(() => {
    if (!game) return { wClock: undefined, bClock: undefined };
    let wClock: string | undefined;
    let bClock: string | undefined;

    if (game.headers.TimeControl) {
      const tcMatch = game.headers.TimeControl.match(/^(\d+)/);
      if (tcMatch) {
        const initFormatted = formatClockDisplay(Number(tcMatch[1]));
        wClock = initFormatted;
        bClock = initFormatted;
      }
    }

    const limit = bestPreviewStep > 0 || retryMode ? Math.max(0, currentPly - 1) : currentPly;
    for (let i = 0; i < limit; i++) {
      const mv = game.moves[i];
      if (mv.color === 'w' && (mv.clockSeconds !== undefined || mv.clock)) {
        wClock = formatClockDisplay(mv.clockSeconds, mv.clock);
      }
      if (mv.color === 'b' && (mv.clockSeconds !== undefined || mv.clock)) {
        bClock = formatClockDisplay(mv.clockSeconds, mv.clock);
      }
    }
    return { wClock, bClock };
  }, [game, currentPly, bestPreviewStep, retryMode]);

  const handleJumpToClassification = (cls: MoveClassification, color: 'w' | 'b') => {
    const matches = analyzedMoves.filter((m) => m.classification === cls && m.color === color);
    if (matches.length === 0) return;
    const next = matches.find((m) => m.ply > currentPly) || matches[0];
    setView('moves');
    goToPly(next.ply, true);
  };

  const handleNextHighlight = () => {
    if (!summary || summary.keyMomentPlies.length === 0) return;
    const next = summary.keyMomentPlies.find((p) => p > currentPly) ?? summary.keyMomentPlies[0];
    setView('moves');
    goToPly(next, true);
  };

  const handleStartReview = () => {
    setView('moves');
    if (game && game.moves.length > 0) {
      goToPly(1, true);
    }
  };

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  const topColor = flipped ? 'w' : 'b';
  const bottomColor = flipped ? 'b' : 'w';

  const isFinishedTakeaways = activeTakeawayId === 'strategy';
  const canGoNext = Boolean(
    game && (currentPly < game.moves.length || (summary && activeTakeawayId !== 'strategy'))
  );

  const isTrainerActivePlay =
    (appMode === 'repertoire' && trainer.repSubView === 'train' && trainer.sessionKind === 'repertoire') ||
    (appMode === 'scenarios' && trainer.scSubView === 'play' && trainer.sessionKind === 'scenario');

  const showEvalBar = isPlayMode ? false : appMode === 'review' ? Boolean(game) : isTrainerActivePlay;
  const effectiveEval = appMode === 'review' ? activeEval : trainer.boardDisplay.evalScore;

  const renderPlayerCard = (color: 'w' | 'b') => {
    const captured = color === 'w' ? material.capturedByWhite : material.capturedByBlack;
    const adv = color === 'w' ? material.whiteAdvantage : -material.whiteAdvantage;
    const quiet = (fallback: string) => (captured.length > 0 || adv > 0 ? undefined : fallback);
    if (isPlayMode) {
      const bot = characterById(coach.levelId);
      const botBar = (
        <PlayerBar
          name={bot.name}
          elo={String(bot.rating)}
          color={color}
          capturedPieces={coach.phase === 'setup' ? [] : captured}
          materialAdvantage={coach.phase === 'setup' ? 0 : adv}
          isTurn={false}
          avatarSrc={bot.img}
          sub={coach.phase === 'setup' ? bot.level : quiet(coach.isThinking ? 'Thinking…' : bot.level)}
        />
      );
      const youBar = (
        <PlayerBar
          name="You"
          color={color}
          capturedPieces={coach.phase === 'setup' ? [] : captured}
          materialAdvantage={coach.phase === 'setup' ? 0 : adv}
          isTurn={false}
          sub={coach.phase === 'setup' ? 'Ready when you are' : quiet(coach.phase === 'over' ? 'Good game' : currentTurn === coach.userColor ? 'Your move' : `${bot.first} is thinking`)}
        />
      );
      if (coach.phase === 'setup') return color === topColor ? botBar : youBar;
      return color === coach.userColor ? youBar : botBar;
    }
    if (appMode === 'scenarios') {
      if (color !== topColor) return null;
      const sc = trainer.scSubView === 'play' ? trainer.activeScenario : null;
      const solved = sc && trainer.scenarioStatus === 'solved';
      const failed = sc && trainer.scenarioStatus === 'failed';
      return (
        <div className="flex items-center gap-3 min-h-[52px]">
          <span className="font-display text-[20px] leading-[1.1]">
            {sc ? `You play ${sc.side === 'w' ? 'White' : 'Black'}` : 'Pick a scenario'}
          </span>
          {sc && (
            <span
              className="ml-auto px-3.5 py-2.5 rounded-[12px] text-[16px] font-extrabold leading-none transition-colors duration-300"
              style={
                solved
                  ? { background: '#5BAE4C', color: '#FFFFFF' }
                  : failed
                  ? { background: '#D93A3A', color: '#FFFFFF' }
                  : { background: '#FFFFFF', color: '#221C18' }
              }
            >
              {solved ? 'Solved!' : failed ? 'Not this time' : trainer.isEngineThinking ? 'Their move' : 'Your move'}
            </span>
          )}
        </div>
      );
    }
    if (isTrainerMode) {
      if (!isTrainerActivePlay) return <div className="min-h-[52px]" />;
      const isUser = color === trainer.playerSide;
      const diffCfg = ENGINE_DIFFICULTY_CONFIGS[trainer.difficulty];
      if (isUser) {
        return <PlayerBar name="You" color={color} capturedPieces={captured} materialAdvantage={adv} isTurn={false} sub={quiet('Your move when it’s your turn')} />;
      }
      return (
        <PlayerBar
          name={COACH.name}
          elo={diffCfg.eloLabel.replace('~', '')}
          color={color}
          capturedPieces={captured}
          materialAdvantage={adv}
          isTurn={false}
          avatarSrc={COACH.img}
          sub={quiet(appMode === 'repertoire' && trainer.inRepertoireBook ? 'Playing your book' : 'Playing on')}
        />
      );
    }

    if (!game) return <div className="min-h-[52px]" />;
    const clock = color === 'w' ? latestClocks.wClock : latestClocks.bClock;
    const isTop = color === topColor;
    const result = game.headers.Result && game.headers.Result !== '*' ? game.headers.Result : null;
    return (
      <PlayerBar
        name={(color === 'w' ? game.headers.White : game.headers.Black) || (color === 'w' ? 'White' : 'Black')}
        elo={color === 'w' ? game.headers.WhiteElo : game.headers.BlackElo}
        color={color}
        capturedPieces={captured}
        materialAdvantage={adv}
        clockDisplay={clock}
        isTurn={currentTurn === color}
        tag={
          clock ? undefined : isTop && game.openingName ? (
            <Chip bg="#FFF0C2" fg="#8A5A00" className="!text-[15px] !px-3 !py-2 !rounded-[12px] max-w-[240px] truncate">
              {game.openingName}
            </Chip>
          ) : !isTop && result ? (
            <span className="px-3 py-2 rounded-[12px] bg-[#221C18] text-white font-mono text-[16px] leading-none">{result}</span>
          ) : undefined
        }
      />
    );
  };

  const navMode: NavMode = extraPage ?? appMode;
  const activeScenarioSet: ScenarioCategory =
    trainer.scSubView === 'play' && trainer.activeScenario ? trainer.activeScenario.category : scenarioSet;
  const isFullPage = showCharacters || (appMode === 'repertoire' && trainer.repSubView === 'library');

  const handleNavigate = (mode: NavMode) => {
    setSettingsOpen(false);
    if (mode === 'characters' || mode === 'explore') {
      setIsPlaying(false);
      setExtraPage(mode);
      return;
    }
    setExtraPage(null);
    setIsPlaying(false);
    setAppMode(mode);
  };

  const repertoirePanelEl = (
          <RepertoirePanel
            repertoires={trainer.repertoires}
            statsMap={trainer.repertoireStats}
            subView={trainer.repSubView}
            selectedRepertoire={trainer.selectedRepertoire}
            selectedLineId={trainer.selectedLineId}
            difficulty={trainer.difficulty}
            trainingStyle={trainer.trainingStyle}
            pauseOnMistake={trainer.pauseOnMistake}
            history={trainer.history}
            isEvaluating={trainer.isEvaluating}
            isEngineThinking={trainer.isEngineThinking}
            pausedAfterMistake={trainer.pausedAfterMistake}
            inRepertoireBook={trainer.inRepertoireBook}
            activeVariationName={trainer.activeVariationName}
            gameOverMessage={trainer.repGameOverMessage}
            showBestArrow={trainer.showBestArrow}
            hintMessage={trainer.hintMessage}
            recordingMoves={trainer.recordingMoves}
            onSelectSubView={(v) => {
              if (v !== 'train') trainer.cancelInFlight();
              trainer.setRepSubView(v);
            }}
            onSelectRepertoire={(rep) => {
              trainer.setSelectedRepertoireId(rep.id);
              setFlipped(rep.side === 'b');
            }}
            onSelectLineId={trainer.setSelectedLineId}
            onChangeDifficulty={trainer.setDifficulty}
            onChangeTrainingStyle={trainer.setTrainingStyle}
            onTogglePauseOnMistake={() => trainer.setPauseOnMistake((p) => !p)}
            onStartTraining={trainer.startRepertoireTraining}
            onCreateRepertoire={trainer.handleCreateRepertoire}
            onAddLineToRepertoire={trainer.handleAddLineToRepertoire}
            onDeleteLine={trainer.handleDeleteLine}
            onDeleteRepertoire={trainer.handleDeleteRepertoire}
            onUndoLastTurn={trainer.handleUndoLastTurn}
            onContinueAfterMistake={trainer.handleContinueAfterMistake}
            onRequestHint={trainer.handleRequestRepertoireHint}
            onToggleBestArrow={() => trainer.setShowBestArrow((v) => !v)}
            onRestartSession={() => {
              if (trainer.selectedRepertoire) {
                trainer.startRepertoireTraining(
                  trainer.selectedRepertoire,
                  trainer.selectedLineId
                );
              }
            }}
            onSendToGameReview={() => {
              const pgn = trainer.buildSessionPgn();
              trainer.cancelInFlight();
              setAppMode('review');
              handleImportAndAnalyze(pgn, analysisDepth, engineStrength, useCloudDb);
            }}
            onStartRecording={trainer.handleStartRecording}
            onUndoRecordingMove={trainer.handleUndoRecordingMove}
            onClearRecording={trainer.handleClearRecording}
            onApplyRecordedMoves={trainer.handleApplyRecordedMoves}
          />
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F6F0E6] text-[#221C18]">
      <TopNav
        active={navMode}
        onNavigate={handleNavigate}
        right={
          <div className="relative" ref={settingsRef}>
            <button
              type="button"
              onClick={() => setSettingsOpen((o) => !o)}
              aria-label="Settings"
              title="Settings"
              className={`w-12 h-12 rounded-[14px] flex items-center justify-center transition-colors cursor-pointer ${
                settingsOpen ? 'bg-[#221C18] text-white' : 'bg-[#F6F0E6] hover:bg-[#EFE6D8]'
              }`}
            >
              <Settings className="w-[22px] h-[22px]" />
            </button>
            {settingsOpen && (
              <div className="absolute right-0 top-[56px] w-72 t-card !rounded-[20px] shadow-[0_18px_40px_rgba(90,55,20,.18)] p-3 space-y-2.5 z-50 animate-modal">
                <button
                  onClick={() => {
                    setFlipped((f) => !f);
                    setSettingsOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold text-neutral-200 hover:bg-[#221C18]/[0.05] transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FlipVertical2 className="w-3.5 h-3.5 text-neutral-400" />
                    Flip Board
                  </span>
                  <span className="text-[10px] font-mono text-neutral-500">F</span>
                </button>

                <button
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    soundManager.enabled = next;
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold text-neutral-200 hover:bg-[#221C18]/[0.05] transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {soundEnabled ? (
                      <Volume2 className="w-3.5 h-3.5 text-[#5BAE4C]" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-neutral-500" />
                    )}
                    Sound
                  </span>
                  <span className="text-[11px] font-bold text-neutral-400">
                    {soundEnabled ? 'On' : 'Off'}
                  </span>
                </button>

                {PIECE_SET_CREDIT && (
                  <p className="px-2.5 text-[10px] leading-snug text-neutral-500">{PIECE_SET_CREDIT}</p>
                )}

                <div className="pt-2 border-t border-[#EADFCF] space-y-2">
                  <div className="flex items-center justify-between px-2 text-[11px] font-semibold text-neutral-400">
                    <span className="flex items-center gap-1.5">
                      <Cpu className="w-3 h-3 text-[#5BAE4C]" />
                      Engine
                    </span>
                    <div className="inline-flex bg-[#FBF7F1] border border-[#EADFCF] rounded-md p-0.5">
                      {(
                        [
                          { id: 'full', label: 'Full' },
                          { id: 'lite', label: 'Lite' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => {
                            setEngineStrength(opt.id);
                            liveClientRef.current?.setStrength(opt.id);
                            batchClientRef.current?.setStrength(opt.id);
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                            engineStrength === opt.id
                              ? 'bg-[#5BAE4C] text-white'
                              : 'text-neutral-400 hover:text-[#221C18]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={() => setUseCloudDb((v) => !v)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold text-neutral-200 hover:bg-[#221C18]/[0.05] transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Database className="w-3.5 h-3.5 text-[#B48A5C]" />
                      Cloud &amp; Syzygy DB
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        useCloudDb ? 'text-[#5BAE4C]' : 'text-neutral-500'
                      }`}
                    >
                      {useCloudDb ? 'On' : 'Off'}
                    </span>
                  </button>

                  {game && (
                    <button
                      onClick={() => {
                        setSettingsOpen(false);
                        runGameReview(game, analysisDepth, engineStrength, useCloudDb);
                      }}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#5BAE4C]/20 hover:bg-[#5BAE4C]/30 text-[#3F8A33] border border-[#5BAE4C]/40 transition cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Re-analyze Game
                    </button>
                  )}
                </div>

                {game && (
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(game.pgn).catch(() => {});
                      setCopiedPgn(true);
                      setTimeout(() => setCopiedPgn(false), 1500);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold text-neutral-200 hover:bg-[#221C18]/[0.05] transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      {copiedPgn ? (
                        <Check className="w-3.5 h-3.5 text-[#5BAE4C]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-neutral-400" />
                      )}
                      {copiedPgn ? 'PGN Copied' : 'Copy PGN'}
                    </span>
                  </button>
                )}

                <div className="pt-2 border-t border-[#EADFCF]">
                  <div className="flex items-center gap-1.5 px-2 text-[11px] font-semibold text-neutral-400 mb-2">
                    <Palette className="w-3 h-3" />
                    Board Theme
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.values(BOARD_THEMES).map((theme) => (
                      <button
                        key={theme.id}
                        onClick={() => setThemeId(theme.id)}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          themeId === theme.id
                            ? 'bg-[#221C18]/[0.05] text-white ring-1 ring-[#5BAE4C]'
                            : 'text-neutral-400 hover:bg-[#221C18]/[0.05] hover:text-neutral-200'
                        }`}
                      >
                        <span className="flex shrink-0 rounded-xs overflow-hidden border border-black/30">
                          <span className="w-2.5 h-2.5" style={{ backgroundColor: theme.light }} />
                          <span className="w-2.5 h-2.5" style={{ backgroundColor: theme.dark }} />
                        </span>
                        <span className="truncate">{theme.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        }
      />

      <div className="flex-1 min-h-0 overflow-y-auto">
        {extraPage === 'explore' ? (
          <ExplorePage theme={BOARD_THEMES[themeId]} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
        ) : showCharacters ? (
          <CharactersPage
            onPlay={(id) => {
              coach.setLevelId(id);
              handleNavigate('play');
            }}
            onReview={() => handleNavigate('review')}
          />
        ) : isFullPage ? (
          repertoirePanelEl
        ) : (
      <main className="max-w-[1320px] mx-auto px-4 sm:px-8 pt-7 pb-7 flex flex-wrap gap-8 items-start justify-center">
        {appMode === 'scenarios' && (
          <ScenarioSetsColumn
            scenarios={trainer.scenarios}
            progressMap={trainer.scenarioProgress}
            active={activeScenarioSet}
            onPick={(c) => {
              setScenarioSet(c);
              trainer.cancelInFlight();
              trainer.setScSubView('library');
            }}
          />
        )}

        <section
          aria-label="Board"
          className="flex-[1_1_520px] min-w-0 flex flex-col gap-4"
          style={{ maxWidth: 'min(700px, calc(100vh - 250px))' }}
        >
          {renderPlayerCard(topColor)}
          <div className="flex items-stretch gap-3">
            {showEvalBar && <EvalBar evaluation={effectiveEval} flipped={flipped} />}
            <div className="flex-1 min-w-0">
              <ChessBoard
                fen={effectiveBoardFen}
                flipped={flipped}
                theme={BOARD_THEMES[themeId]}
                lastMove={isPlayMode ? coach.boardDisplay.lastMove : isTrainerMode ? trainer.boardDisplay.lastMove : activeLastMove}
                moveClassification={
                  isPlayMode
                    ? coach.boardDisplay.classification
                    : isTrainerMode
                    ? trainer.boardDisplay.classification
                    : activeBoardClassification
                }
                lastMoveTint={isPlayMode ? coach.boardDisplay.lastMoveTint : null}
                flashFading={isPlayMode ? coach.boardDisplay.flashFading : false}
                squareCallout={isPlayMode ? null : isTrainerMode ? trainer.boardDisplay.callout : squareCallout}
                winnerKingSquare={isTrainerMode || isPlayMode ? null : winnerKingSquare}
                arrows={isPlayMode ? coach.boardDisplay.arrows : isTrainerMode ? trainer.boardDisplay.arrows : boardArrows}
                interactive={isPlayMode ? coach.boardDisplay.interactive : isTrainerMode ? trainer.boardDisplay.interactive : Boolean(game)}
                onUserMove={isPlayMode ? coach.handleUserMove : isTrainerMode ? trainer.handleTrainerUserMove : handleUserMove}
                retryPrompt={
                  isPlayMode
                    ? null
                    : isTrainerMode
                    ? trainer.boardDisplay.prompt
                    : retryMode
                    ? `Retry: find better than ${currentAnalyzedMove?.san ?? ''}`
                    : bestPreviewStep > 0 && currentAnalyzedMove
                    ? `Best move: ${currentAnalyzedMove.bestMoveSan}`
                    : null
                }
              />
            </div>
          </div>
          {renderPlayerCard(bottomColor)}
        </section>

      <aside
        className="flex-[1_1_380px] min-w-0 max-w-[470px] flex flex-col"
        style={{ height: 'calc(100vh - 136px)', minHeight: 560 }}
      >
        {/* PANEL BODY */}
        {appMode === 'play' ? (
          <PlayCoachPanel
            coach={coach}
            onReviewGame={() => {
              const pgn = coach.getPgn();
              setIsPlaying(false);
              setAppMode('review');
              handleImportAndAnalyze(pgn, analysisDepth, engineStrength, useCloudDb);
            }}
          />
        ) : appMode === 'repertoire' ? (
          repertoirePanelEl
        ) : appMode === 'scenarios' ? (
          <ScenarioPanel
            scenarios={trainer.scenarios}
            progressMap={trainer.scenarioProgress}
            subView={trainer.scSubView}
            activeScenario={trainer.activeScenario}
            category={activeScenarioSet}
            difficulty={trainer.difficulty}
            history={trainer.history}
            isEvaluating={trainer.isEvaluating}
            isEngineThinking={trainer.isEngineThinking}
            pausedAfterMistake={trainer.pausedAfterMistake}
            scenarioStatus={trainer.scenarioStatus}
            statusMessage={trainer.scenarioStatusMessage}
            showHint={trainer.showScenarioHint}
            showKeyIdea={trainer.showScenarioKeyIdea}
            onSelectSubView={(v) => {
              if (v !== 'play') trainer.cancelInFlight();
              trainer.setScSubView(v);
            }}
            onStartScenario={trainer.startScenario}
            onNextScenario={trainer.handleNextScenario}
            onCreateScenario={trainer.handleCreateScenario}
            onDeleteScenario={trainer.handleDeleteScenario}
            onChangeDifficulty={trainer.setDifficulty}
            onUndoLastTurn={trainer.handleUndoLastTurn}
            onContinueAfterMistake={trainer.handleContinueAfterMistake}
            onRequestHint={trainer.handleRequestScenarioHint}
            onToggleKeyIdea={() => trainer.setShowScenarioKeyIdea((v) => !v)}
            onRevealSolution={trainer.handleRevealScenarioBest}
            onResetScenario={() => {
              if (trainer.activeScenario) {
                trainer.startScenario(trainer.activeScenario);
              }
            }}
          />
        ) : !game ? (
          /* Clean Empty Upload State (always imports & analyzes, no example games) */
          <div className="t-card min-h-0 flex flex-col gap-5 p-[26px] overflow-y-auto">
            <h1 className="font-display text-[34px] leading-[1.05]">Review a game</h1>
            <div className="flex gap-3 items-start">
              <OttoAvatar size={56} />
              <Bubble bg="#FFE4DC">
                Hoo! Paste a game or drop a PGN file. I’ll go through every move with you.
              </Bubble>
            </div>
            <PgnUploadForm
              defaultDepth={analysisDepth}
              defaultStrength={engineStrength}
              defaultUseCloudDb={useCloudDb}
              onAnalyzePgn={handleImportAndAnalyze}
            />
          </div>
        ) : (
          <div className={view === 'summary' ? 'flex-1 min-h-0 flex flex-col' : 't-card flex-1 min-h-0 flex flex-col overflow-hidden'}>
            {engineError && (
              <div className="mx-[26px] mt-[26px] mb-2">
                <Bubble bg="#FDDCDC" first={false}>
                  {engineError}
                </Bubble>
              </div>
            )}

            {view === 'summary' && (
              <ReviewSummary
                headers={game.headers}
                summary={summary}
                initialEval={initialEval}
                analyzedMoves={analyzedMoves}
                currentPly={currentPly}
                isAnalyzing={isAnalyzing}
                progressPct={progressPct}
                onStartReview={handleStartReview}
                onOpenImport={() => setImportOpen(true)}
                onSelectPly={(p) => {
                  setView('moves');
                  goToPly(p, true);
                }}
                onJumpToClassification={handleJumpToClassification}
              />
            )}

            {view === 'moves' && (
              <div className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 min-h-0 flex flex-col gap-4 p-[26px] pb-0 overflow-hidden">
                  <CoachPanel
                    currentMove={currentAnalyzedMove}
                    activeTakeaway={activeTakeaway}
                    openingName={game.openingName}
                    isAnalyzing={isAnalyzing}
                    progressPct={progressPct}
                    showExplain={showExplain}
                    onToggleExplain={() => setShowExplain((v) => !v)}
                    bestPreviewStep={bestPreviewStep}
                    bestPreviewSanLine={currentAnalyzedMove?.bestLineSan ?? []}
                    onToggleBestPreview={() => {
                      setRetryMode(false);
                      setRetryFeedback(null);
                      setExplorationFen(null);
                      setActiveTakeawayId(null);
                      setBestPreviewStep((s) => (s > 0 ? 0 : 1));
                    }}
                    onAdvanceBestPreview={() => {
                      soundManager.playMove();
                      setBestPreviewStep((s) => s + 1);
                    }}
                    onExitBestPreview={() => setBestPreviewStep(0)}
                    onNextMove={handleNextStep}
                    onOpenImport={() => setImportOpen(true)}
                    canGoNext={canGoNext}
                    isFinishedTakeaways={isFinishedTakeaways}
                    retryMode={retryMode}
                    retryFeedback={retryFeedback}
                    onStartRetry={() => {
                      setBestPreviewStep(0);
                      setExplorationFen(null);
                      setActiveTakeawayId(null);
                      setRetryMode(true);
                      setRetryFeedback({
                        status: 'idle',
                        message: `Instead of ${currentAnalyzedMove?.san ?? ''}, play a stronger move on the board.`,
                      });
                    }}
                    onCancelRetry={() => {
                      setRetryMode(false);
                      setRetryFeedback(null);
                      setExplorationFen(null);
                      setExplorationLastMove(null);
                    }}
                    isExploring={Boolean(explorationFen) && !retryMode}
                    onReturnToGame={() => {
                      setExplorationFen(null);
                      setExplorationLastMove(null);
                    }}
                    liveLines={liveLines}
                    engineName={engineName}
                    onPlayEngineLine={handlePlayEngineLine}
                  />

                  <MoveList
                    moves={analyzedMoves.length === game.moves.length ? analyzedMoves : game.moves}
                    currentPly={currentPly}
                    result={game.headers.Result}
                    takeaways={summary?.takeaways}
                    activeTakeawayId={activeTakeawayId}
                    onSelectPly={(p) => {
                      setIsPlaying(false);
                      goToPly(p, true);
                    }}
                    onSelectTakeaway={(id) => {
                      setIsPlaying(false);
                      setBestPreviewStep(0);
                      setRetryMode(false);
                      setExplorationFen(null);
                      setCurrentPly(game.moves.length);
                      setActiveTakeawayId(id);
                    }}
                    onNextHighlight={handleNextHighlight}
                    onOpenImport={() => setImportOpen(true)}
                  />

                  {/* Live Skill Point Progress Strip (matches video 0:54, 1:56, 2:02, 2:28!) */}
                  {currentSkillProgress && !activeTakeawayId && (
                    <div className="bg-[#FBF7F1] border border-[#EADFCF] rounded-lg px-3 py-2 shrink-0 animate-modal">
                      <div className="flex items-center justify-between text-xs font-bold mb-1">
                        <span className="text-[#221C18] flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-[#5BAE4C]" />
                          {currentSkillProgress.label}
                        </span>
                        <span className="font-mono text-[#5BAE4C] tabular-nums">
                          {currentSkillProgress.earned}/{currentSkillProgress.target}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#F3EBDF] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#5BAE4C] rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(
                              100,
                              (currentSkillProgress.earned / currentSkillProgress.target) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Evaluation Graph directly above playback controls (matches video!) */}
                  <div className="shrink-0">
                    <EvalGraph
                      initialEval={initialEval}
                      moves={analyzedMoves}
                      currentPly={currentPly}
                      onSelectPly={(p) => {
                        setIsPlaying(false);
                        goToPly(p, true);
                      }}
                      compact={true}
                      showPlayhead={true}
                    />
                  </div>
                </div>
              </div>
            )}

            {view === 'skills' && (
              <div className="flex-1 min-h-0 overflow-y-auto p-[26px] pb-2 space-y-3">
                <div>
                  <h2 className="font-display font-extrabold text-sm text-[#221C18]">
                    Tactical Skills in This Game
                  </h2>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Click any earned skill to jump directly to the move on the board.
                  </p>
                </div>

                {skillsBreakdown.map((sk) => (
                  <div
                    key={sk.id}
                    className="bg-[#FBF7F1] border border-[#EADFCF] rounded-xl p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-[#221C18] flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-[#5BAE4C]" />
                        {sk.label}
                      </span>
                      <span className="font-mono text-xs font-extrabold text-[#5BAE4C] tabular-nums">
                        +{sk.plies.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400">{sk.description}</p>
                    <div className="w-full h-1.5 bg-[#F3EBDF] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#5BAE4C] rounded-full"
                        style={{
                          width: `${Math.min(100, (sk.plies.length / sk.target) * 100)}%`,
                        }}
                      />
                    </div>
                    {sk.plies.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {sk.plies.map((ply) => {
                          const mv = analyzedMoves[ply - 1];
                          if (!mv) return null;
                          return (
                            <button
                              key={ply}
                              onClick={() => {
                                setView('moves');
                                goToPly(ply, true);
                              }}
                              className="px-2 py-0.5 rounded bg-[#F3EBDF] hover:bg-[#5BAE4C] text-[11px] font-mono font-bold text-white transition cursor-pointer"
                            >
                              {mv.moveNumber}
                              {mv.color === 'w' ? '.' : '...'} {mv.san}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {view === 'analysis' && (
              <div className="flex-1 min-h-0 flex flex-col p-[26px] pb-2 gap-3 overflow-hidden">
                <div className="bg-[#FBF7F1] border border-[#EADFCF] rounded-xl p-3 space-y-2 shrink-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#221C18] flex items-center gap-1.5 truncate">
                      <Cpu className="w-3.5 h-3.5 text-[#5BAE4C] shrink-0" />
                      <span className="truncate">{engineName}</span>
                      {liveLines[0] && (
                        <span className="text-[10px] font-mono text-neutral-400 shrink-0">
                          d{liveLines[0].depth}
                        </span>
                      )}
                    </span>
                    {explorationFen && (
                      <button
                        onClick={() => {
                          setExplorationFen(null);
                          setExplorationLastMove(null);
                        }}
                        className="text-[11px] font-bold text-[#5BAE4C] hover:underline cursor-pointer shrink-0"
                      >
                        Back to Game
                      </button>
                    )}
                  </div>

                  {liveLines.length === 0 ? (
                    <div className="text-xs text-neutral-500">Calculating lines...</div>
                  ) : (
                    <div className="space-y-1">
                      {liveLines.slice(0, 3).map((line) => {
                        const score = formatEvalScore(
                          {
                            type: line.type,
                            value: line.value,
                            depth: line.depth,
                            bestMoveUci: line.pvUci[0] || '',
                            pvUci: line.pvUci,
                          },
                          2
                        );
                        const whiteBetter = line.type === 'mate' ? line.value > 0 : line.value >= 0;
                        return (
                          <button
                            key={line.multipv}
                            onClick={() => handlePlayEngineLine(line)}
                            className="w-full flex items-center gap-2 text-left text-xs px-2 py-1.5 rounded bg-[#FFFFFF] hover:bg-[#F3EBDF] transition cursor-pointer"
                          >
                            <span
                              className={`font-mono font-bold text-[11px] px-1.5 py-0.5 rounded min-w-[46px] text-center shrink-0 ${
                                whiteBetter
                                  ? 'bg-[#ffffff] text-[#FFFFFF]'
                                  : 'bg-[#F3EBDF] text-[#221C18]'
                              }`}
                            >
                              {score}
                            </span>
                            <span className="truncate font-mono text-[11px] text-neutral-300">
                              {line.pvSan.slice(0, 7).join(' ')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <DatabaseExplorer
                  fen={displayedFen}
                  onlineEnabled={useCloudDb}
                  onPlayUciMove={handlePlayUciMove}
                />

                <MoveList
                  moves={analyzedMoves.length === game.moves.length ? analyzedMoves : game.moves}
                  currentPly={currentPly}
                  result={game.headers.Result}
                  onSelectPly={(p) => {
                    setIsPlaying(false);
                    goToPly(p, true);
                  }}
                />
              </div>
            )}

            {/* Bottom Playback Bar + Review / Skills / Analysis Sub-Bar (matches video 0:27-2:55!) */}
            {view !== 'summary' && (
              <div className="shrink-0 px-[26px] pt-4 pb-[22px] flex flex-col gap-3">
                <div className="grid grid-cols-5 gap-2">
                  <button
                    onClick={() => {
                      setIsPlaying(false);
                      goToPly(0, false);
                    }}
                    disabled={currentPly === 0 && !explorationFen && !activeTakeawayId}
                    title="First move (Home)"
                    className="btn-outline min-h-[50px] rounded-[14px] flex items-center justify-center"
                  >
                    <ChevronFirst className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => {
                      setIsPlaying(false);
                      if (activeTakeawayId) {
                        const idx = TAKEAWAY_ORDER.indexOf(activeTakeawayId);
                        if (idx > 0) setActiveTakeawayId(TAKEAWAY_ORDER[idx - 1]);
                        else setActiveTakeawayId(null);
                      } else {
                        goToPly(currentPly - 1, true);
                      }
                    }}
                    disabled={currentPly === 0 && !explorationFen && !activeTakeawayId}
                    title="Previous move (←)"
                    className="btn-outline min-h-[50px] rounded-[14px] flex items-center justify-center"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => {
                      if (currentPly >= game.moves.length) {
                        goToPly(0, false);
                        setIsPlaying(true);
                      } else {
                        setIsPlaying((p) => !p);
                      }
                    }}
                    title="Play / Pause (Space)"
                    className="btn-outline min-h-[50px] rounded-[14px] flex items-center justify-center"
                  >
                    {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
                  </button>
                  <button
                    onClick={handleNextStep}
                    disabled={!canGoNext}
                    title="Next move (→)"
                    className="btn-outline min-h-[50px] rounded-[14px] flex items-center justify-center"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => {
                      setIsPlaying(false);
                      goToPly(game.moves.length, false);
                    }}
                    disabled={currentPly >= game.moves.length && !explorationFen && !activeTakeawayId}
                    title="Last move (End)"
                    className="btn-outline min-h-[50px] rounded-[14px] flex items-center justify-center"
                  >
                    <ChevronLast className="w-5 h-5" />
                  </button>
                </div>

                {/* Bottom 3-tab footer matching Chess.com video: Review | Skills | Analysis */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-[16px] bg-[#FBF7F1] border-2 border-[#EADFCF]">
                  <button
                    onClick={() => setView('moves')}
                    className={`min-h-[40px] rounded-[12px] text-[15px] font-bold transition-colors cursor-pointer ${
                      view === 'moves' ? 'bg-[#221C18] text-white' : 'text-[#221C18] hover:bg-white'
                    }`}
                  >
                    Moves
                  </button>
                  <button
                    onClick={() => setView('skills')}
                    className={`min-h-[40px] rounded-[12px] text-[15px] font-bold transition-colors cursor-pointer ${
                      view === 'skills' ? 'bg-[#221C18] text-white' : 'text-[#221C18] hover:bg-white'
                    }`}
                  >
                    Skills
                  </button>
                  <button
                    onClick={() => setView('analysis')}
                    className={`min-h-[40px] rounded-[12px] text-[15px] font-bold transition-colors cursor-pointer ${
                      view === 'analysis' ? 'bg-[#221C18] text-white' : 'text-[#221C18] hover:bg-white'
                    }`}
                  >
                    Explore
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
      </main>
        )}
      </div>

      {/* Minimal Import PGN Modal */}
      <ImportPgnModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onAnalyzePgn={handleImportAndAnalyze}
        defaultDepth={analysisDepth}
        defaultStrength={engineStrength}
        defaultUseCloudDb={useCloudDb}
      />
    </div>
  );
}
