import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, Square } from 'chess.js';
import {
  AppMode,
  BoardArrow,
  EngineDifficulty,
  EngineEval,
  EngineLine,
  EngineStrength,
  MoveClassification,
  ParsedMove,
  PieceColor,
  PieceType,
  Repertoire,
  RepertoireLine,
  RepertoireStats,
  RepertoireTrainingStyle,
  Scenario,
  ScenarioProgress,
  TrainerMoveFeedback,
} from '../types/chess';
import {
  buildRepertoireBook,
  getRepertoireCandidates,
  loadAllRepertoires,
  loadCustomRepertoires,
  loadRepertoireStatsMap,
  pickRepertoireEngineMove,
  RepertoireBookCandidate,
  saveCustomRepertoires,
  saveRepertoireSessionStats,
} from '../data/repertoires';
import {
  loadAllScenarios,
  loadCustomScenarios,
  loadScenarioProgressMap,
  saveCustomScenarios,
  saveScenarioProgress,
} from '../data/scenarios';
import { detectOpening, loadEcoDatabase } from '../data/openings';
import { StockfishWorkerClient } from '../engine/stockfishService';
import { classifySingleMove, evalToSideWinProb } from '../engine/analysisEngine';
import { soundManager } from '../utils/sound';
import { RepertoireSubView } from '../components/RepertoirePanel';
import { ScenarioSubView } from '../components/ScenarioPanel';
import { CLASSIFICATION_META } from '../components/ClassificationBadge';

/** Opponent "think time" in Repertoire mode, in ms [min, max]. Randomized so replies don't feel robotic. */
const REPERTOIRE_BOOK_THINK_MS: [number, number] = [1100, 2000];
/** Minimum think time once the opponent leaves the book and Stockfish takes over. */
const REPERTOIRE_ENGINE_THINK_MS: [number, number] = [1400, 2600];

function randomBetween([min, max]: [number, number]): number {
  return min + Math.random() * (max - min);
}

const STARTING_FEN = new Chess().fen();
const TRAINER_EVAL_DEPTH = 12;

const ARROW_COLORS = {
  best: '#5BAE4C',
  mistake: '#EE8333',
  threat: '#D93A3A',
  opportunity: '#1BAFA6',
};

function playMoveSound(
  san: string,
  flags: string,
  captured?: string,
  promotion?: string,
  classification?: MoveClassification
) {
  if (classification === 'brilliant' || classification === 'great') {
    soundManager.playBrilliant();
    return;
  }
  if (
    classification === 'blunder' ||
    classification === 'mistake' ||
    classification === 'miss'
  ) {
    soundManager.playError();
    return;
  }
  if (san.includes('#')) soundManager.playGameEnd();
  else if (san.includes('+')) soundManager.playCheck();
  else if (flags.includes('k') || flags.includes('q')) soundManager.playCastle();
  else if (promotion) soundManager.playPromote();
  else if (captured) soundManager.playCapture();
  else soundManager.playMove();
}

export function useInteractiveTrainer(options: {
  appMode: AppMode;
  engineStrength: EngineStrength;
  onFlipToSide: (side: PieceColor) => void;
}) {
  const { appMode, engineStrength, onFlipToSide } = options;

  // Library state (persisted in localStorage)
  const [repertoires, setRepertoires] = useState<Repertoire[]>(() => loadAllRepertoires());
  const [repertoireStats, setRepertoireStats] = useState<Record<string, RepertoireStats>>(() =>
    loadRepertoireStatsMap()
  );
  const [scenarios, setScenarios] = useState<Scenario[]>(() => loadAllScenarios());
  const [scenarioProgress, setScenarioProgress] = useState<Record<string, ScenarioProgress>>(() =>
    loadScenarioProgressMap()
  );

  // Navigation subviews
  const [repSubView, setRepSubView] = useState<RepertoireSubView>('library');
  const [selectedRepertoireId, setSelectedRepertoireId] = useState<string | null>(
    repertoires[0]?.id ?? null
  );
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [scSubView, setScSubView] = useState<ScenarioSubView>('library');
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);

  // Settings
  const [difficulty, setDifficulty] = useState<EngineDifficulty>('intermediate');
  const [trainingStyle, setTrainingStyle] = useState<RepertoireTrainingStyle>('sparring');
  const [pauseOnMistake, setPauseOnMistake] = useState<boolean>(true);

  // Active session shared state (used by either Repertoire train or Scenario play)
  const [sessionKind, setSessionKind] = useState<'none' | 'repertoire' | 'scenario'>('none');
  const [initialFen, setInitialFen] = useState<string>(STARTING_FEN);
  const [currentFen, setCurrentFen] = useState<string>(STARTING_FEN);
  const [playerSide, setPlayerSide] = useState<PieceColor>('w');
  const [history, setHistory] = useState<TrainerMoveFeedback[]>([]);
  const [currentEval, setCurrentEval] = useState<EngineEval | null>(null);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [isEngineThinking, setIsEngineThinking] = useState<boolean>(false);
  const [pausedAfterMistake, setPausedAfterMistake] = useState<boolean>(false);

  // Repertoire-specific live session state
  const [inRepertoireBook, setInRepertoireBook] = useState<boolean>(true);
  const [activeVariationName, setActiveVariationName] = useState<string | null>(null);
  const [repGameOverMessage, setRepGameOverMessage] = useState<string | null>(null);
  const [showBestArrow, setShowBestArrow] = useState<boolean>(false);
  const [hintMessage, setHintMessage] = useState<string | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);

  // Scenario-specific live session state
  const [scenarioStatus, setScenarioStatus] = useState<'playing' | 'solved' | 'failed'>('playing');
  const [scenarioStatusMessage, setScenarioStatusMessage] = useState<string | null>(null);
  const [showScenarioHint, setShowScenarioHint] = useState<boolean>(false);
  const [showScenarioKeyIdea, setShowScenarioKeyIdea] = useState<boolean>(false);
  const [solutionStepIndex, setSolutionStepIndex] = useState<number>(0);

  // Board Recording state for Create Repertoire / Add Line
  const [recordingMoves, setRecordingMoves] = useState<string[]>([]);
  const [recordingFen, setRecordingFen] = useState<string>(STARTING_FEN);

  // Worker & async guards
  const trainerClientRef = useRef<StockfishWorkerClient | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionTokenRef = useRef<number>(0);
  const preEvalCacheRef = useRef<{
    fen: string;
    primary: EngineEval;
    lines: EngineLine[];
  } | null>(null);
  const repBookRef = useRef<Map<string, RepertoireBookCandidate[]>>(new Map());
  const sessionStatsRecordedRef = useRef<boolean>(false);

  const selectedRepertoire = useMemo(
    () => repertoires.find((r) => r.id === selectedRepertoireId) ?? null,
    [repertoires, selectedRepertoireId]
  );

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === activeScenarioId) ?? null,
    [scenarios, activeScenarioId]
  );

  // Initialize dedicated Stockfish worker
  useEffect(() => {
    trainerClientRef.current = new StockfishWorkerClient(engineStrength);
    loadEcoDatabase().catch(() => {});
    return () => {
      abortRef.current?.abort();
      trainerClientRef.current?.terminate();
    };
  }, []);

  useEffect(() => {
    trainerClientRef.current?.setStrength(engineStrength);
  }, [engineStrength]);

  const cancelInFlight = useCallback(() => {
    sessionTokenRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    setIsEvaluating(false);
    setIsEngineThinking(false);
    return { token: sessionTokenRef.current, signal: abortRef.current.signal };
  }, []);

  // Pre-evaluate a position silently when it becomes the user's turn for snappy instant feedback
  const preEvaluatePosition = useCallback(
    async (fen: string, token: number, signal: AbortSignal) => {
      const client = trainerClientRef.current;
      if (!client) return;
      try {
        const res = await client.evaluatePosition(fen, TRAINER_EVAL_DEPTH, 2, signal);
        if (sessionTokenRef.current !== token || signal.aborted) return;
        preEvalCacheRef.current = { fen, primary: res.primary, lines: res.lines };
        setCurrentEval(res.primary);
      } catch {
        // ignore abort
      }
    },
    []
  );

  // Helper to commit repertoire stats once per session
  const persistRepertoireStatsIfNeeded = useCallback(
    (repId: string, hist: TrainerMoveFeedback[]) => {
      if (sessionStatsRecordedRef.current) return;
      const uMoves = hist.filter((h) => h.isUserMove && h.analyzed);
      if (uMoves.length < 2) return;
      sessionStatsRecordedRef.current = true;

      const inTheory = uMoves.filter((m) => m.isRepertoireBook).length;
      const good = uMoves.filter((m) =>
        ['brilliant', 'great', 'best', 'excellent', 'good', 'book'].includes(
          m.analyzed!.classification
        )
      ).length;
      const errs = uMoves.filter((m) =>
        ['mistake', 'miss', 'blunder'].includes(m.analyzed!.classification)
      ).length;
      const avgAcc =
        uMoves.reduce((s, m) => s + (m.analyzed?.accuracy || 0), 0) / uMoves.length;

      const updated = saveRepertoireSessionStats(repId, {
        userMoves: uMoves.length,
        inTheoryMoves: inTheory,
        goodMoves: good,
        errorMoves: errs,
        accuracy: avgAcc,
      });
      setRepertoireStats(updated);
    },
    []
  );

  // Engine makes its reply in Repertoire mode
  const runRepertoireEngineReply = useCallback(
    async (
      fen: string,
      currentHistory: TrainerMoveFeedback[],
      rep: Repertoire,
      lineId: string | null,
      diff: EngineDifficulty,
      token: number,
      signal: AbortSignal
    ) => {
      const chess = new Chess(fen);
      if (chess.isGameOver()) return;

      setIsEngineThinking(true);
      try {
        // 1. Check opening repertoire book first so the engine actively tests the chosen opening!
        const bookMove = pickRepertoireEngineMove({
          fen,
          ply: currentHistory.length,
          repertoire: rep,
          book: repBookRef.current,
          activeLineId: lineId,
        });

        let moveUci = '';
        let fromBook = false;
        let variationName: string | undefined;

        if (bookMove) {
          await new Promise((r) => setTimeout(r, randomBetween(REPERTOIRE_BOOK_THINK_MS)));
          if (sessionTokenRef.current !== token || signal.aborted) return;
          moveUci = bookMove.uci;
          fromBook = true;
          variationName = bookMove.lineName;
        } else {
          setInRepertoireBook(false);
          const client = trainerClientRef.current;
          if (!client) return;
          const thinkStart = performance.now();
          const minThink = randomBetween(REPERTOIRE_ENGINE_THINK_MS);
          moveUci = await client.getBestMoveForDifficulty(fen, diff, signal);
          if (sessionTokenRef.current !== token || signal.aborted) return;
          // Pad fast engine answers so the opponent still "thinks" like a person
          const remaining = minThink - (performance.now() - thinkStart);
          if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
          if (sessionTokenRef.current !== token || signal.aborted) return;
        }

        if (!moveUci || moveUci.length < 4) {
          setIsEngineThinking(false);
          return;
        }

        const played = chess.move({
          from: moveUci.slice(0, 2) as Square,
          to: moveUci.slice(2, 4) as Square,
          promotion: (moveUci[4] as PieceType) || undefined,
        });
        if (!played) {
          setIsEngineThinking(false);
          return;
        }

        const nextFen = chess.fen();
        const ply = currentHistory.length + 1;
        const record: TrainerMoveFeedback = {
          ply,
          moveNumber: Math.ceil(ply / 2),
          color: played.color,
          san: played.san,
          uci: `${played.from}${played.to}${played.promotion || ''}`,
          from: played.from,
          to: played.to,
          fenBefore: fen,
          fenAfter: nextFen,
          isUserMove: false,
          isRepertoireBook: fromBook,
        };

        const updatedHistory = [...currentHistory, record];
        setHistory(updatedHistory);
        setCurrentFen(nextFen);
        setIsEngineThinking(false);
        if (variationName) setActiveVariationName(variationName);
        playMoveSound(played.san, played.flags, played.captured, played.promotion);

        // Check game over
        if (chess.isGameOver()) {
          let msg = 'Game drawn!';
          if (chess.isCheckmate()) {
            msg =
              played.color === rep.side
                ? 'Checkmate, you won!'
                : 'Checkmate. The engine won. Review your mistakes or try again!';
          } else if (chess.isStalemate()) {
            msg = 'Draw by stalemate.';
          } else if (chess.isThreefoldRepetition()) {
            msg = 'Draw by threefold repetition.';
          }
          setRepGameOverMessage(msg);
          soundManager.playGameEnd();
          persistRepertoireStatsIfNeeded(rep.id, updatedHistory);
          return;
        }

        // Check if strict theory drill completed
        const userCandidatesNext = getRepertoireCandidates(nextFen, repBookRef.current);
        setInRepertoireBook(userCandidatesNext.length > 0);

        // Pre-evaluate for instant classification on the user's upcoming move
        preEvaluatePosition(nextFen, token, signal);
      } catch {
        setIsEngineThinking(false);
      }
    },
    [persistRepertoireStatsIfNeeded, preEvaluatePosition]
  );

  // Start a Repertoire Training session
  const startRepertoireTraining = useCallback(
    (rep: Repertoire, lineId: string | null) => {
      const { token, signal } = cancelInFlight();
      repBookRef.current = buildRepertoireBook(rep, lineId);
      preEvalCacheRef.current = null;
      sessionStatsRecordedRef.current = false;

      setSessionKind('repertoire');
      setSelectedRepertoireId(rep.id);
      setSelectedLineId(lineId);
      setRepSubView('train');
      setInitialFen(STARTING_FEN);
      setCurrentFen(STARTING_FEN);
      setPlayerSide(rep.side);
      setHistory([]);
      setCurrentEval({ type: 'cp', value: 20, depth: 0, bestMoveUci: '', pvUci: [] });
      setPausedAfterMistake(false);
      setInRepertoireBook(true);
      const chosenLine = lineId ? rep.lines.find((l) => l.id === lineId) : null;
      setActiveVariationName(chosenLine ? chosenLine.name : null);
      setRepGameOverMessage(null);
      setShowBestArrow(false);
      setHintMessage(null);
      setHintArrow(null);
      onFlipToSide(rep.side);

      // If player is Black (e.g. Caro-Kann!), engine plays White's opening move right away!
      if (rep.side === 'b') {
        runRepertoireEngineReply(STARTING_FEN, [], rep, lineId, difficulty, token, signal);
      } else {
        preEvaluatePosition(STARTING_FEN, token, signal);
      }
    },
    [cancelInFlight, difficulty, onFlipToSide, preEvaluatePosition, runRepertoireEngineReply]
  );

  // Start a Scenario Training session
  const startScenario = useCallback(
    (sc: Scenario) => {
      const { token, signal } = cancelInFlight();
      preEvalCacheRef.current = null;

      setSessionKind('scenario');
      setActiveScenarioId(sc.id);
      setScSubView('play');
      setInitialFen(sc.fen);
      setCurrentFen(sc.fen);
      setPlayerSide(sc.side);
      setHistory([]);
      setCurrentEval(null);
      setPausedAfterMistake(false);
      setScenarioStatus('playing');
      setScenarioStatusMessage(null);
      setShowScenarioHint(false);
      setShowScenarioKeyIdea(false);
      setSolutionStepIndex(0);
      setShowBestArrow(false);
      setHintMessage(null);
      setHintArrow(null);
      onFlipToSide(sc.side);

      preEvaluatePosition(sc.fen, token, signal);
    },
    [cancelInFlight, onFlipToSide, preEvaluatePosition]
  );

  // Engine reply in Scenario mode
  const runScenarioEngineReply = useCallback(
    async (
      fen: string,
      currentHistory: TrainerMoveFeedback[],
      sc: Scenario,
      nextStepIdx: number,
      diff: EngineDifficulty,
      token: number,
      signal: AbortSignal
    ) => {
      const chess = new Chess(fen);
      if (chess.isGameOver()) return;

      setIsEngineThinking(true);
      try {
        let played = null;

        // If guided sequence has a scripted opponent reply, play it
        if (sc.goalType === 'sequence' && sc.solutionSan && sc.solutionSan[nextStepIdx]) {
          await new Promise((r) => setTimeout(r, 380));
          if (sessionTokenRef.current !== token || signal.aborted) return;
          try {
            played = chess.move(sc.solutionSan[nextStepIdx]);
          } catch {
            played = null;
          }
        }

        // Otherwise ask Stockfish
        if (!played) {
          const client = trainerClientRef.current;
          if (!client) return;
          const moveUci = await client.getBestMoveForDifficulty(fen, diff, signal);
          if (sessionTokenRef.current !== token || signal.aborted) return;
          if (moveUci && moveUci.length >= 4) {
            played = chess.move({
              from: moveUci.slice(0, 2) as Square,
              to: moveUci.slice(2, 4) as Square,
              promotion: (moveUci[4] as PieceType) || undefined,
            });
          }
        }

        if (!played) {
          setIsEngineThinking(false);
          return;
        }

        const nextFen = chess.fen();
        const ply = currentHistory.length + 1;
        const record: TrainerMoveFeedback = {
          ply,
          moveNumber: Math.ceil(ply / 2),
          color: played.color,
          san: played.san,
          uci: `${played.from}${played.to}${played.promotion || ''}`,
          from: played.from,
          to: played.to,
          fenBefore: fen,
          fenAfter: nextFen,
          isUserMove: false,
          isRepertoireBook: false,
        };

        const updatedHistory = [...currentHistory, record];
        setHistory(updatedHistory);
        setCurrentFen(nextFen);
        setSolutionStepIndex(nextStepIdx + 1);
        setIsEngineThinking(false);
        playMoveSound(played.san, played.flags, played.captured, played.promotion);

        if (chess.isCheckmate()) {
          setScenarioStatus('failed');
          setScenarioStatusMessage('Checkmate! Reset or undo to try a stronger defense.');
          soundManager.playError();
          return;
        }
        if (chess.isDraw()) {
          if (sc.goalType === 'draw') {
            const rated = updatedHistory.filter((h) => h.isUserMove && h.analyzed);
            const acc =
              rated.length > 0
                ? rated.reduce((s, m) => s + (m.analyzed?.accuracy || 0), 0) / rated.length
                : 100;
            setScenarioStatus('solved');
            setScenarioStatusMessage('Draw achieved! You defended this scenario accurately.');
            soundManager.playBrilliant();
            setScenarioProgress(saveScenarioProgress(sc.id, true, acc));
          } else {
            setScenarioStatus('failed');
            setScenarioStatusMessage('Game ended in a draw. Reset to try converting the win!');
          }
          return;
        }

        preEvaluatePosition(nextFen, token, signal);
      } catch {
        setIsEngineThinking(false);
      }
    },
    [preEvaluatePosition]
  );

  // Handle user playing a move on the board in either Repertoire or Scenario mode
  const handleTrainerUserMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      // Board recording mode while creating a custom repertoire/line
      if (appMode === 'repertoire' && (repSubView === 'create' || repSubView === 'add_line')) {
        const chess = new Chess(recordingFen);
        let played;
        try {
          played = chess.move({
            from: from as Square,
            to: to as Square,
            promotion: promotion || 'q',
          });
        } catch {
          return false;
        }
        if (!played) return false;
        setRecordingMoves((prev) => [...prev, played.san]);
        setRecordingFen(chess.fen());
        playMoveSound(played.san, played.flags, played.captured, played.promotion);
        return true;
      }

      if (sessionKind === 'none') return false;
      if (isEvaluating || isEngineThinking || pausedAfterMistake) return false;
      if (sessionKind === 'repertoire' && repGameOverMessage) return false;
      if (sessionKind === 'scenario' && scenarioStatus !== 'playing') return false;

      const chess = new Chess(currentFen);
      if (chess.turn() !== playerSide) return false;

      let played;
      try {
        played = chess.move({
          from: from as Square,
          to: to as Square,
          promotion: promotion || 'q',
        });
      } catch {
        return false;
      }
      if (!played) return false;

      const fenBefore = currentFen;
      const fenAfter = chess.fen();
      const uci = `${played.from}${played.to}${played.promotion || ''}`;
      const ply = history.length + 1;

      setHintMessage(null);
      setHintArrow(null);
      setShowBestArrow(false);

      // Repertoire book check BEFORE async eval
      let isRepBook = false;
      let expectedSans: string[] = [];
      let repNote: string | undefined;

      if (sessionKind === 'repertoire' && selectedRepertoire) {
        const candidates = getRepertoireCandidates(fenBefore, repBookRef.current);
        expectedSans = candidates.map((c) => c.san);
        const matched = candidates.find((c) => c.uci === uci);
        if (matched) {
          isRepBook = true;
          repNote = matched.plyNote || matched.note;
          setActiveVariationName(matched.lineName);
        }
      }

      const provisional: TrainerMoveFeedback = {
        ply,
        moveNumber: Math.ceil(ply / 2),
        color: played.color,
        san: played.san,
        uci,
        from: played.from,
        to: played.to,
        fenBefore,
        fenAfter,
        isUserMove: true,
        isRepertoireBook: isRepBook,
        repertoireExpectedSan: expectedSans,
        repertoireNote: repNote,
      };

      const nextHistory = [...history, provisional];
      setCurrentFen(fenAfter);
      setHistory(nextHistory);
      playMoveSound(played.san, played.flags, played.captured, played.promotion);

      // Now run instant Stockfish evaluation & move classification
      const { token, signal } = cancelInFlight();
      setIsEvaluating(true);

      (async () => {
        try {
          const client = trainerClientRef.current;
          if (!client) return;

          // 1. Get evalBefore (use pre-eval cache if ready!)
          let evalBefore: EngineEval;
          let linesBefore: EngineLine[];
          if (preEvalCacheRef.current && preEvalCacheRef.current.fen === fenBefore) {
            evalBefore = preEvalCacheRef.current.primary;
            linesBefore = preEvalCacheRef.current.lines;
          } else {
            const beforeRes = await client.evaluatePosition(
              fenBefore,
              TRAINER_EVAL_DEPTH,
              2,
              signal
            );
            if (sessionTokenRef.current !== token || signal.aborted) return;
            evalBefore = beforeRes.primary;
            linesBefore = beforeRes.lines;
          }

          // 2. Get evalAfter
          const afterRes = await client.evaluatePosition(
            fenAfter,
            TRAINER_EVAL_DEPTH,
            1,
            signal
          );
          if (sessionTokenRef.current !== token || signal.aborted) return;
          const evalAfter = afterRes.primary;

          // 3. Classify using our exact Chess.com-style classifier!
          const parsedMove: ParsedMove = {
            ply,
            moveNumber: Math.ceil(ply / 2),
            color: played.color,
            san: played.san,
            uci,
            from: played.from,
            to: played.to,
            piece: played.piece as PieceType,
            captured: played.captured as PieceType | undefined,
            promotion: played.promotion as PieceType | undefined,
            flags: played.flags,
            fenBefore,
            fenAfter,
          };

          const allSans = nextHistory.map((h) => h.san);
          const detectedOp =
            sessionKind === 'repertoire'
              ? detectOpening(allSans)
              : { eco: '', name: activeScenario?.title || 'Scenario', bookDepth: 0 };

          const effectiveBookDepth =
            sessionKind === 'repertoire' && isRepBook ? ply : 0;

          const analyzed = classifySingleMove({
            move: parsedMove,
            evalBefore,
            linesBefore,
            evalAfter,
            bestMoveUci: evalBefore.bestMoveUci,
            bookDepth: effectiveBookDepth,
            prevWasBlunderOrMistake: false,
            openingName:
              sessionKind === 'repertoire'
                ? selectedRepertoire?.name || detectedOp.name
                : activeScenario?.title || 'Scenario',
          });

          const enrichedRecord: TrainerMoveFeedback = {
            ...provisional,
            analyzed,
            evalAfter,
          };

          const finalHistory = [...history, enrichedRecord];
          setHistory(finalHistory);
          setCurrentEval(evalAfter);
          setIsEvaluating(false);

          // Audio cue for classification
          if (analyzed.classification === 'brilliant' || analyzed.classification === 'great') {
            soundManager.playBrilliant();
          } else if (
            analyzed.classification === 'blunder' ||
            analyzed.classification === 'mistake' ||
            analyzed.classification === 'miss'
          ) {
            soundManager.playError();
          }

          const isBadMove =
            analyzed.classification === 'mistake' ||
            analyzed.classification === 'miss' ||
            analyzed.classification === 'blunder';

          // ==================== REPERTOIRE POST-MOVE FLOW ====================
          if (sessionKind === 'repertoire' && selectedRepertoire) {
            if (chess.isGameOver()) {
              const msg = chess.isCheckmate()
                ? 'Checkmate! Outstanding conversion!'
                : 'Game ended in a draw.';
              setRepGameOverMessage(msg);
              soundManager.playGameEnd();
              persistRepertoireStatsIfNeeded(selectedRepertoire.id, finalHistory);
              return;
            }

            const deviatedInStrict =
              trainingStyle === 'strict' && !isRepBook && expectedSans.length > 0;

            if ((pauseOnMistake && isBadMove) || deviatedInStrict) {
              setPausedAfterMistake(true);
              setShowBestArrow(true);
              return;
            }

            // Record periodic stats once user reaches 6+ user moves
            const totalUserMoves = finalHistory.filter((h) => h.isUserMove).length;
            if (totalUserMoves === 8) {
              persistRepertoireStatsIfNeeded(selectedRepertoire.id, finalHistory);
            }

            runRepertoireEngineReply(
              fenAfter,
              finalHistory,
              selectedRepertoire,
              selectedLineId,
              difficulty,
              token,
              signal
            );
            return;
          }

          // ==================== SCENARIO POST-MOVE FLOW ====================
          if (sessionKind === 'scenario' && activeScenario) {
            const ratedUserMoves = finalHistory.filter((h) => h.isUserMove && h.analyzed);
            const avgAcc =
              ratedUserMoves.length > 0
                ? ratedUserMoves.reduce((s, m) => s + (m.analyzed?.accuracy || 0), 0) /
                  ratedUserMoves.length
                : 100;

            // Check immediate checkmate by user
            if (chess.isCheckmate()) {
              setScenarioStatus('solved');
              setScenarioStatusMessage(`Checkmate with ${played.san}! ${activeScenario.keyIdea}`);
              soundManager.playBrilliant();
              setScenarioProgress(saveScenarioProgress(activeScenario.id, true, avgAcc));
              return;
            }

            // Check immediate draw
            if (chess.isDraw()) {
              if (activeScenario.goalType === 'draw') {
                setScenarioStatus('solved');
                setScenarioStatusMessage('Draw secured! Great defensive technique.');
                soundManager.playBrilliant();
                setScenarioProgress(saveScenarioProgress(activeScenario.id, true, avgAcc));
              } else {
                setScenarioStatus('failed');
                setScenarioStatusMessage('Stalemate / Draw! Undo or reset to convert the win.');
                soundManager.playError();
              }
              return;
            }

            // Sequence (guided tactic / trap) scenario logic
            if (activeScenario.goalType === 'sequence' && activeScenario.solutionSan) {
              const expectedSan = activeScenario.solutionSan[solutionStepIndex];
              const matchesExpected = expectedSan && played.san === expectedSan;
              const isEquallyWinning =
                !isBadMove &&
                analyzed.winProbLoss <= 0.025 &&
                evalToSideWinProb(evalAfter, playerSide) >= 0.85;

              if (!matchesExpected && !isEquallyWinning) {
                setPausedAfterMistake(true);
                setShowBestArrow(true);
                soundManager.playError();
                return;
              }

              const nextIdx = solutionStepIndex + 1;
              if (nextIdx >= activeScenario.solutionSan.length) {
                setScenarioStatus('solved');
                setScenarioStatusMessage(
                  `Spot on! ${activeScenario.keyIdea}`
                );
                soundManager.playBrilliant();
                setScenarioProgress(saveScenarioProgress(activeScenario.id, true, avgAcc));
                return;
              }

              setSolutionStepIndex(nextIdx);
              runScenarioEngineReply(
                fenAfter,
                finalHistory,
                activeScenario,
                nextIdx,
                difficulty,
                token,
                signal
              );
              return;
            }

            // Play-out scenario (win or draw)
            if (pauseOnMistake && isBadMove) {
              setPausedAfterMistake(true);
              setShowBestArrow(true);
              return;
            }

            const userWinProb = evalToSideWinProb(evalAfter, playerSide);
            const userMovesPlayed = ratedUserMoves.length;

            if (activeScenario.goalType === 'draw') {
              const target = activeScenario.targetMoves || 6;
              if (userMovesPlayed >= target && userWinProb >= 0.36) {
                setScenarioStatus('solved');
                setScenarioStatusMessage(
                  `You successfully held the draw across ${userMovesPlayed} accurate moves! ${activeScenario.keyIdea}`
                );
                soundManager.playBrilliant();
                setScenarioProgress(saveScenarioProgress(activeScenario.id, true, avgAcc));
                return;
              }
            } else if (activeScenario.goalType === 'win') {
              if (activeScenario.targetMoves && userMovesPlayed >= activeScenario.targetMoves && userWinProb >= 0.52) {
                setScenarioStatus('solved');
                setScenarioStatusMessage(
                  `Great strategic execution across ${userMovesPlayed} moves! ${activeScenario.keyIdea}`
                );
                soundManager.playBrilliant();
                setScenarioProgress(saveScenarioProgress(activeScenario.id, true, avgAcc));
                return;
              }
              const userHasDecisiveMate =
                evalAfter.type === 'mate' &&
                ((playerSide === 'w' && evalAfter.value > 0) ||
                  (playerSide === 'b' && evalAfter.value < 0));
              if (!activeScenario.targetMoves && userMovesPlayed >= 4 && userHasDecisiveMate && Math.abs(evalAfter.value) <= 3) {
                // Keep letting them deliver mate!
              }
            }

            runScenarioEngineReply(
              fenAfter,
              finalHistory,
              activeScenario,
              solutionStepIndex + 1,
              difficulty,
              token,
              signal
            );
          }
        } catch {
          setIsEvaluating(false);
        }
      })();

      return true;
    },
    [
      appMode,
      repSubView,
      recordingFen,
      sessionKind,
      isEvaluating,
      isEngineThinking,
      pausedAfterMistake,
      repGameOverMessage,
      scenarioStatus,
      currentFen,
      playerSide,
      history,
      selectedRepertoire,
      selectedLineId,
      difficulty,
      trainingStyle,
      pauseOnMistake,
      activeScenario,
      solutionStepIndex,
      cancelInFlight,
      persistRepertoireStatsIfNeeded,
      runRepertoireEngineReply,
      runScenarioEngineReply,
    ]
  );

  // Undo last user turn (and engine reply if engine already replied)
  const handleUndoLastTurn = useCallback(() => {
    const { token, signal } = cancelInFlight();
    setPausedAfterMistake(false);
    setShowBestArrow(false);
    setHintMessage(null);
    setHintArrow(null);
    setRepGameOverMessage(null);
    if (scenarioStatus !== 'playing') {
      setScenarioStatus('playing');
      setScenarioStatusMessage(null);
    }

    // Walk back to just before the last user move
    let idx = history.length - 1;
    while (idx >= 0 && !history[idx].isUserMove) {
      idx--;
    }
    if (idx < 0) return;

    const targetFen = history[idx].fenBefore;
    const trimmed = history.slice(0, idx);
    setHistory(trimmed);
    setCurrentFen(targetFen);
    setSolutionStepIndex(trimmed.length);
    preEvalCacheRef.current = null;
    if (sessionKind === 'repertoire') {
      const cands = getRepertoireCandidates(targetFen, repBookRef.current);
      setInRepertoireBook(cands.length > 0);
    }
    preEvaluatePosition(targetFen, token, signal);
  }, [cancelInFlight, history, preEvaluatePosition, scenarioStatus, sessionKind]);

  // Continue playing even after a mistake/blunder pause
  const handleContinueAfterMistake = useCallback(() => {
    const { token, signal } = cancelInFlight();
    setPausedAfterMistake(false);
    setShowBestArrow(false);
    if (sessionKind === 'repertoire' && selectedRepertoire) {
      runRepertoireEngineReply(
        currentFen,
        history,
        selectedRepertoire,
        selectedLineId,
        difficulty,
        token,
        signal
      );
    } else if (sessionKind === 'scenario' && activeScenario) {
      runScenarioEngineReply(
        currentFen,
        history,
        activeScenario,
        solutionStepIndex + 1,
        difficulty,
        token,
        signal
      );
    }
  }, [
    cancelInFlight,
    sessionKind,
    selectedRepertoire,
    selectedLineId,
    activeScenario,
    currentFen,
    history,
    difficulty,
    solutionStepIndex,
    runRepertoireEngineReply,
    runScenarioEngineReply,
  ]);

  // Hint button (Repertoire book first, otherwise Stockfish best move)
  const handleRequestRepertoireHint = useCallback(async () => {
    if (sessionKind !== 'repertoire' || !selectedRepertoire) return;
    const candidates = getRepertoireCandidates(currentFen, repBookRef.current);
    if (candidates.length > 0) {
      const pick = candidates[0];
      setHintMessage(
        `Repertoire recommends ${pick.san}${pick.plyNote ? `: ${pick.plyNote}` : ''}`
      );
      setHintArrow({
        from: pick.uci.slice(0, 2),
        to: pick.uci.slice(2, 4),
        color: ARROW_COLORS.opportunity,
        opacity: 0.9,
      });
      return;
    }

    if (preEvalCacheRef.current && preEvalCacheRef.current.fen === currentFen) {
      const bestUci = preEvalCacheRef.current.primary.bestMoveUci;
      const bestSan = preEvalCacheRef.current.lines[0]?.pvSan[0] || bestUci;
      if (bestUci && bestUci.length >= 4) {
        setHintMessage(`Stockfish suggests ${bestSan}.`);
        setHintArrow({
          from: bestUci.slice(0, 2),
          to: bestUci.slice(2, 4),
          color: ARROW_COLORS.opportunity,
          opacity: 0.9,
        });
        return;
      }
    }

    setHintMessage('Calculating hint with Stockfish...');
    const client = trainerClientRef.current;
    if (!client) return;
    try {
      const res = await client.evaluatePosition(currentFen, 11, 1);
      const bestUci = res.primary.bestMoveUci;
      const bestSan = res.lines[0]?.pvSan[0] || bestUci;
      if (bestUci && bestUci.length >= 4) {
        setHintMessage(`Stockfish suggests ${bestSan}.`);
        setHintArrow({
          from: bestUci.slice(0, 2),
          to: bestUci.slice(2, 4),
          color: ARROW_COLORS.opportunity,
          opacity: 0.9,
        });
      }
    } catch {
      // ignore
    }
  }, [sessionKind, selectedRepertoire, currentFen]);

  // Scenario Hint / Reveal Best
  const handleRequestScenarioHint = useCallback(() => {
    setShowScenarioHint(true);
    if (!activeScenario) return;
    if (activeScenario.goalType === 'sequence' && activeScenario.solutionSan?.[solutionStepIndex]) {
      const chess = new Chess(currentFen);
      try {
        const m = chess.move(activeScenario.solutionSan[solutionStepIndex]);
        if (m) {
          // Highlight hint piece subtly by arrow? Keep Hint as text + highlight, Reveal shows arrow!
        }
      } catch {
        // ignore
      }
    }
  }, [activeScenario, solutionStepIndex, currentFen]);

  const handleRevealScenarioBest = useCallback(async () => {
    if (!activeScenario) return;
    setShowScenarioHint(true);
    if (activeScenario.goalType === 'sequence' && activeScenario.solutionSan?.[solutionStepIndex]) {
      const chess = new Chess(currentFen);
      try {
        const m = chess.move(activeScenario.solutionSan[solutionStepIndex]);
        if (m) {
          setHintArrow({
            from: m.from,
            to: m.to,
            color: ARROW_COLORS.best,
            opacity: 0.92,
          });
          return;
        }
      } catch {
        // fallback to engine
      }
    }
    if (preEvalCacheRef.current && preEvalCacheRef.current.fen === currentFen) {
      const bestUci = preEvalCacheRef.current.primary.bestMoveUci;
      if (bestUci && bestUci.length >= 4) {
        setHintArrow({
          from: bestUci.slice(0, 2),
          to: bestUci.slice(2, 4),
          color: ARROW_COLORS.best,
          opacity: 0.92,
        });
        return;
      }
    }
    const client = trainerClientRef.current;
    if (!client) return;
    try {
      const res = await client.evaluatePosition(currentFen, 12, 1);
      const bestUci = res.primary.bestMoveUci;
      if (bestUci && bestUci.length >= 4) {
        setHintArrow({
          from: bestUci.slice(0, 2),
          to: bestUci.slice(2, 4),
          color: ARROW_COLORS.best,
          opacity: 0.92,
        });
      }
    } catch {
      // ignore
    }
  }, [activeScenario, solutionStepIndex, currentFen]);

  // CRUD for Repertoires
  const handleCreateRepertoire = useCallback((rep: Repertoire) => {
    const customs = loadCustomRepertoires();
    const updatedCustoms = [rep, ...customs];
    saveCustomRepertoires(updatedCustoms);
    setRepertoires(loadAllRepertoires());
    setSelectedRepertoireId(rep.id);
    setSelectedLineId(null);
    setRepSubView('detail');
    setRecordingMoves([]);
    setRecordingFen(STARTING_FEN);
  }, []);

  const handleAddLineToRepertoire = useCallback((repId: string, line: RepertoireLine) => {
    const all = loadAllRepertoires();
    const target = all.find((r) => r.id === repId);
    if (!target) return;

    const updatedRep: Repertoire = {
      ...target,
      lines: [...target.lines, line],
    };

    const customs = loadCustomRepertoires().filter((c) => c.id !== repId);
    saveCustomRepertoires([updatedRep, ...customs]);
    setRepertoires(loadAllRepertoires());
    setRepSubView('detail');
    setRecordingMoves([]);
    setRecordingFen(STARTING_FEN);
  }, []);

  const handleDeleteLine = useCallback((repId: string, lineId: string) => {
    const all = loadAllRepertoires();
    const target = all.find((r) => r.id === repId);
    if (!target || target.lines.length <= 1) return;

    const updatedRep: Repertoire = {
      ...target,
      lines: target.lines.filter((l) => l.id !== lineId),
    };
    const customs = loadCustomRepertoires().filter((c) => c.id !== repId);
    saveCustomRepertoires([updatedRep, ...customs]);
    setRepertoires(loadAllRepertoires());
    setSelectedLineId((prev) => (prev === lineId ? null : prev));
  }, []);

  const handleDeleteRepertoire = useCallback((repId: string) => {
    const customs = loadCustomRepertoires().filter((c) => c.id !== repId);
    saveCustomRepertoires(customs);
    const nextAll = loadAllRepertoires();
    setRepertoires(nextAll);
    setSelectedRepertoireId(nextAll[0]?.id ?? null);
    setRepSubView('library');
  }, []);

  // CRUD for Scenarios
  const handleCreateScenario = useCallback(
    (sc: Scenario) => {
      const customs = loadCustomScenarios();
      saveCustomScenarios([sc, ...customs]);
      setScenarios(loadAllScenarios());
      startScenario(sc);
    },
    [startScenario]
  );

  const handleDeleteScenario = useCallback((scId: string) => {
    const customs = loadCustomScenarios().filter((s) => s.id !== scId);
    saveCustomScenarios(customs);
    setScenarios(loadAllScenarios());
  }, []);

  const handleNextScenario = useCallback(() => {
    if (scenarios.length === 0) return;
    const idx = scenarios.findIndex((s) => s.id === activeScenarioId);
    const next = scenarios[(idx + 1) % scenarios.length];
    startScenario(next);
  }, [scenarios, activeScenarioId, startScenario]);

  // Board Recording helpers
  const handleStartRecording = useCallback(() => {
    setRecordingMoves([]);
    setRecordingFen(STARTING_FEN);
  }, []);

  const handleUndoRecordingMove = useCallback(() => {
    setRecordingMoves((prev) => {
      const next = prev.slice(0, -1);
      const chess = new Chess();
      for (const san of next) {
        try {
          chess.move(san);
        } catch {
          break;
        }
      }
      setRecordingFen(chess.fen());
      return next;
    });
  }, []);

  const handleClearRecording = useCallback(() => {
    setRecordingMoves([]);
    setRecordingFen(STARTING_FEN);
  }, []);

  const handleApplyRecordedMoves = useCallback((moves: string[]) => {
    const chess = new Chess();
    const applied: string[] = [];
    for (const san of moves) {
      try {
        const m = chess.move(san);
        if (m) applied.push(m.san);
      } catch {
        break;
      }
    }
    setRecordingMoves(applied);
    setRecordingFen(chess.fen());
  }, []);

  // Build PGN to export sparring session to Game Review
  const buildSessionPgn = useCallback((): string => {
    const chess = new Chess(initialFen);
    for (const mv of history) {
      try {
        chess.move(mv.san);
      } catch {
        break;
      }
    }
    const whiteName =
      playerSide === 'w' ? 'You' : `Stockfish (${difficulty.toUpperCase()})`;
    const blackName =
      playerSide === 'b' ? 'You' : `Stockfish (${difficulty.toUpperCase()})`;
    const opening = selectedRepertoire?.name || activeScenario?.title || 'Training Session';

    chess.setHeader('Event', `Repertoire Training: ${opening}`);
    chess.setHeader('White', whiteName);
    chess.setHeader('Black', blackName);
    chess.setHeader('Opening', opening);
    chess.setHeader('Result', '*');
    return chess.pgn();
  }, [initialFen, history, playerSide, difficulty, selectedRepertoire, activeScenario]);

  // Derived board display state for trainer modes
  const boardDisplay = useMemo(() => {
    // When recording a line in Create/Add Line view
    if (appMode === 'repertoire' && (repSubView === 'create' || repSubView === 'add_line')) {
      return {
        fen: recordingFen,
        lastMove: null as { from: string; to: string } | null,
        classification: null as MoveClassification | null,
        callout: null as { square: string; label: string; color: string } | null,
        arrows: [] as BoardArrow[],
        evalScore: null as EngineEval | null,
        interactive: true,
        prompt:
          recordingMoves.length > 0
            ? `Recording line (${recordingMoves.length} plies)`
            : 'Play moves on board to build your opening line',
      };
    }

    // Preview selected repertoire opening position when browsing detail view
    if (appMode === 'repertoire' && repSubView === 'detail' && selectedRepertoire) {
      const previewLine =
        (selectedLineId
          ? selectedRepertoire.lines.find((l) => l.id === selectedLineId)
          : selectedRepertoire.lines[0]) || selectedRepertoire.lines[0];
      if (previewLine) {
        const chess = new Chess();
        let lastMv: { from: string; to: string } | null = null;
        for (const san of previewLine.moves.trim().split(/\s+/).slice(0, 8)) {
          try {
            const m = chess.move(san);
            if (m) lastMv = { from: m.from, to: m.to };
          } catch {
            break;
          }
        }
        return {
          fen: chess.fen(),
          lastMove: lastMv,
          classification: null as MoveClassification | null,
          callout: null as { square: string; label: string; color: string } | null,
          arrows: [] as BoardArrow[],
          evalScore: null as EngineEval | null,
          interactive: false,
          prompt: `Preview: ${previewLine.name}`,
        };
      }
    }

    // Preview starting board when browsing libraries
    const isActiveForMode =
      (appMode === 'repertoire' && repSubView === 'train' && sessionKind === 'repertoire') ||
      (appMode === 'scenarios' && scSubView === 'play' && sessionKind === 'scenario');

    if (!isActiveForMode) {
      return {
        fen: STARTING_FEN,
        lastMove: null,
        classification: null,
        callout: null,
        arrows: [],
        evalScore: null,
        interactive: false,
        prompt: null,
      };
    }

    const lastEntry = history.length > 0 ? history[history.length - 1] : null;
    const lastUserEntry = [...history].reverse().find((h) => h.isUserMove) ?? null;

    // Show classification badge on the user's destination square when the user just moved OR paused on mistake
    const showUserBadgeOnBoard =
      lastEntry && lastEntry.isUserMove && lastEntry.analyzed
        ? lastEntry.analyzed.classification
        : null;

    let callout: { square: string; label: string; color: string } | null = null;
    if (lastEntry && lastEntry.isUserMove && lastEntry.analyzed) {
      const cls = lastEntry.analyzed.classification;
      const meta = CLASSIFICATION_META[cls];
      callout = {
        square: lastEntry.to,
        label:
          cls === 'book'
            ? 'In Theory'
            : cls === 'brilliant'
            ? 'Brilliant!!'
            : cls === 'blunder'
            ? 'Blunder??'
            : cls === 'mistake'
            ? 'Mistake?'
            : cls === 'miss'
            ? 'Miss!'
            : `${meta.label}!`,
        color: meta.color,
      };
    }

    const arrows: BoardArrow[] = [];
    if (hintArrow) {
      arrows.push(hintArrow);
    } else if (
      (showBestArrow || pausedAfterMistake) &&
      lastUserEntry?.analyzed?.autoArrows?.length
    ) {
      for (const a of lastUserEntry.analyzed.autoArrows) {
        arrows.push({
          from: a.from,
          to: a.to,
          color: ARROW_COLORS[a.kind],
          opacity: 0.9,
        });
      }
    } else if (
      showBestArrow &&
      lastUserEntry?.analyzed?.bestMoveUci &&
      lastUserEntry.analyzed.bestMoveUci.length >= 4
    ) {
      const b = lastUserEntry.analyzed.bestMoveUci;
      arrows.push({
        from: b.slice(0, 2),
        to: b.slice(2, 4),
        color: ARROW_COLORS.best,
        opacity: 0.9,
      });
    }

    const prompt = pausedAfterMistake
      ? 'Mistake detected. Click Retry Move or Continue'
      : isEvaluating
      ? 'Stockfish is evaluating your move...'
      : isEngineThinking
      ? 'Engine is thinking...'
      : null;

    return {
      fen: currentFen,
      lastMove: lastEntry ? { from: lastEntry.from, to: lastEntry.to } : null,
      classification: showUserBadgeOnBoard,
      callout,
      arrows,
      evalScore: currentEval,
      interactive:
        !isEvaluating &&
        !isEngineThinking &&
        !pausedAfterMistake &&
        !(sessionKind === 'repertoire' && Boolean(repGameOverMessage)) &&
        !(sessionKind === 'scenario' && scenarioStatus !== 'playing'),
      prompt,
    };
  }, [
    appMode,
    repSubView,
    scSubView,
    selectedRepertoire,
    selectedLineId,
    recordingFen,
    recordingMoves.length,
    sessionKind,
    history,
    hintArrow,
    showBestArrow,
    pausedAfterMistake,
    isEvaluating,
    isEngineThinking,
    currentFen,
    currentEval,
    repGameOverMessage,
    scenarioStatus,
  ]);

  return {
    // Libraries
    repertoires,
    repertoireStats,
    scenarios,
    scenarioProgress,
    // Selection & Subviews
    repSubView,
    setRepSubView,
    selectedRepertoire,
    setSelectedRepertoireId,
    selectedLineId,
    setSelectedLineId,
    scSubView,
    setScSubView,
    activeScenario,
    // Settings
    difficulty,
    setDifficulty,
    trainingStyle,
    setTrainingStyle,
    pauseOnMistake,
    setPauseOnMistake,
    // Session state
    sessionKind,
    playerSide,
    history,
    isEvaluating,
    isEngineThinking,
    pausedAfterMistake,
    inRepertoireBook,
    activeVariationName,
    repGameOverMessage,
    showBestArrow,
    setShowBestArrow,
    hintMessage,
    scenarioStatus,
    scenarioStatusMessage,
    showScenarioHint,
    showScenarioKeyIdea,
    setShowScenarioKeyIdea,
    recordingMoves,
    // Board display
    boardDisplay,
    // Actions
    cancelInFlight,
    startRepertoireTraining,
    startScenario,
    handleTrainerUserMove,
    handleUndoLastTurn,
    handleContinueAfterMistake,
    handleRequestRepertoireHint,
    handleRequestScenarioHint,
    handleRevealScenarioBest,
    handleCreateRepertoire,
    handleAddLineToRepertoire,
    handleDeleteLine,
    handleDeleteRepertoire,
    handleCreateScenario,
    handleDeleteScenario,
    handleNextScenario,
    handleStartRecording,
    handleUndoRecordingMove,
    handleClearRecording,
    handleApplyRecordedMoves,
    buildSessionPgn,
  };
}
