import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ExternalLink, Lightbulb, Plus, RotateCcw, Star, Trash2, Undo2 } from 'lucide-react';
import {
  EngineDifficulty,
  MoveClassification,
  PieceColor,
  Repertoire,
  RepertoireLine,
  RepertoireStats,
  RepertoireTrainingStyle,
  TrainerMoveFeedback,
} from '../types/chess';
import { CLASSIFICATION_META } from './ClassificationBadge';
import { MiniBoard, positionAfter } from './MiniBoard';
import {
  Bubble,
  Chip,
  Choice,
  FieldLabel,
  IconBtn,
  MoveRows,
  OttoAvatar,
  Segmented,
  SideChip,
  TypedText,
  inputClass,
  pairRows,
  type MoveCell,
  KIND_TINT,
} from './ui';
import { ENGINE_DIFFICULTY_CONFIGS } from '../engine/stockfishService';
import { OPENING_BOOK } from '../data/openings';
import { formatMovesPreview, parseMovesInputToSan } from '../data/repertoires';

export type RepertoireSubView = 'library' | 'detail' | 'create' | 'add_line' | 'train';

interface RepertoirePanelProps {
  repertoires: Repertoire[];
  statsMap: Record<string, RepertoireStats>;
  subView: RepertoireSubView;
  selectedRepertoire: Repertoire | null;
  selectedLineId: string | null;
  difficulty: EngineDifficulty;
  trainingStyle: RepertoireTrainingStyle;
  pauseOnMistake: boolean;
  // Active training session state
  history: TrainerMoveFeedback[];
  isEvaluating: boolean;
  isEngineThinking: boolean;
  pausedAfterMistake: boolean;
  inRepertoireBook: boolean;
  activeVariationName: string | null;
  gameOverMessage: string | null;
  showBestArrow: boolean;
  hintMessage: string | null;
  // Board recording state (for creating lines visually on the board)
  recordingMoves: string[];
  // Callbacks
  onSelectSubView: (view: RepertoireSubView) => void;
  onSelectRepertoire: (rep: Repertoire) => void;
  onSelectLineId: (lineId: string | null) => void;
  onChangeDifficulty: (d: EngineDifficulty) => void;
  onChangeTrainingStyle: (s: RepertoireTrainingStyle) => void;
  onTogglePauseOnMistake: () => void;
  onStartTraining: (rep: Repertoire, lineId: string | null) => void;
  onCreateRepertoire: (rep: Repertoire) => void;
  onAddLineToRepertoire: (repId: string, line: RepertoireLine) => void;
  onDeleteLine: (repId: string, lineId: string) => void;
  onDeleteRepertoire: (repId: string) => void;
  onUndoLastTurn: () => void;
  onContinueAfterMistake: () => void;
  onRequestHint: () => void;
  onToggleBestArrow: () => void;
  onRestartSession: () => void;
  onSendToGameReview: () => void;
  onStartRecording: () => void;
  onUndoRecordingMove: () => void;
  onClearRecording: () => void;
  onApplyRecordedMoves: (moves: string[]) => void;
}

const OPENING_TINTS = ['#FFF0C2', '#FFE4DC', '#DDE8FF', '#EDE3FF', '#D4F2EE', '#FBDDEA'];


const BADGE_SUMMARY_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const RepertoirePanel: React.FC<RepertoirePanelProps> = ({
  repertoires,
  statsMap,
  subView,
  selectedRepertoire,
  selectedLineId,
  difficulty,
  trainingStyle,
  pauseOnMistake,
  history,
  isEvaluating,
  isEngineThinking,
  pausedAfterMistake,
  inRepertoireBook,
  activeVariationName,
  gameOverMessage,
  showBestArrow,
  hintMessage,
  recordingMoves,
  onSelectSubView,
  onSelectRepertoire,
  onSelectLineId,
  onChangeDifficulty,
  onChangeTrainingStyle,
  onTogglePauseOnMistake,
  onStartTraining,
  onCreateRepertoire,
  onAddLineToRepertoire,
  onDeleteLine,
  onDeleteRepertoire,
  onUndoLastTurn,
  onContinueAfterMistake,
  onRequestHint,
  onToggleBestArrow,
  onRestartSession,
  onSendToGameReview,
  onStartRecording,
  onUndoRecordingMove,
  onClearRecording,
  onApplyRecordedMoves,
}) => {
  // Library filters
  const [showOptions, setShowOptions] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'all' | PieceColor>('all');

  // Create repertoire form state
  const [newRepName, setNewRepName] = useState('');
  const [newRepSide, setNewRepSide] = useState<PieceColor>('b');
  const [newRepDesc, setNewRepDesc] = useState('');
  const [newLineName, setNewLineName] = useState('');
  const [newLineMoves, setNewLineMoves] = useState('');
  const [newLineNote, setNewLineNote] = useState('');
  const [ecoSearch, setEcoSearch] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isRecordingMode, setIsRecordingMode] = useState(false);

  const filteredRepertoires = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repertoires.filter((rep) => {
      if (sideFilter !== 'all' && rep.side !== sideFilter) return false;
      if (!q) return true;
      return (
        rep.name.toLowerCase().includes(q) ||
        (rep.eco || '').toLowerCase().includes(q) ||
        rep.description.toLowerCase().includes(q) ||
        rep.lines.some((l) => l.name.toLowerCase().includes(q))
      );
    });
  }, [repertoires, searchQuery, sideFilter]);

  const matchingEcoOpenings = useMemo(() => {
    const q = ecoSearch.trim().toLowerCase();
    if (!q) return OPENING_BOOK.slice(0, 8);
    return OPENING_BOOK.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.eco.toLowerCase().includes(q) ||
        o.moves.toLowerCase().includes(q)
    ).slice(0, 12);
  }, [ecoSearch]);

  // Session metrics
  const userMoves = useMemo(() => history.filter((h) => h.isUserMove), [history]);
  const latestUserMove = userMoves.length > 0 ? userMoves[userMoves.length - 1] : null;
  const sessionStats = useMemo(() => {
    const counts: Record<MoveClassification, number> = {
      brilliant: 0,
      great: 0,
      best: 0,
      excellent: 0,
      good: 0,
      book: 0,
      inaccuracy: 0,
      mistake: 0,
      miss: 0,
      blunder: 0,
    };
    let accSum = 0;
    let accCount = 0;
    let theoryCount = 0;
    let theoryEligible = 0;

    for (const m of userMoves) {
      if (m.analyzed) {
        counts[m.analyzed.classification]++;
        accSum += m.analyzed.accuracy;
        accCount++;
      }
      if (m.isRepertoireBook || (m.repertoireExpectedSan && m.repertoireExpectedSan.length > 0)) {
        theoryEligible++;
        if (m.isRepertoireBook) theoryCount++;
      }
    }

    const avgAccuracy = accCount > 0 ? Math.round(accSum / accCount) : 100;
    return { counts, avgAccuracy, theoryCount, theoryEligible };
  }, [userMoves]);

  const resetForms = () => {
    setNewRepName('');
    setNewRepSide('b');
    setNewRepDesc('');
    setNewLineName('');
    setNewLineMoves('');
    setNewLineNote('');
    setEcoSearch('');
    setFormError(null);
    setIsRecordingMode(false);
    onClearRecording();
  };

  const effectiveMovesText = isRecordingMode ? recordingMoves.join(' ') : newLineMoves;

  const handleSubmitNewRepertoire = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newRepName.trim()) {
      setFormError('Give your repertoire a name (e.g. "My Caro-Kann" or "Vienna Gambit").');
      return;
    }
    const parsed = parseMovesInputToSan(effectiveMovesText);
    if (!parsed.valid) {
      setFormError(parsed.error || 'Enter a valid opening line.');
      return;
    }

    const created: Repertoire = {
      id: `custom-rep-${Date.now()}`,
      name: newRepName.trim(),
      eco: parsed.detectedOpening?.eco || 'Custom',
      side: newRepSide,
      description:
        newRepDesc.trim() ||
        `Custom ${newRepSide === 'w' ? 'White' : 'Black'} repertoire starting with ${formatMovesPreview(parsed.moves.join(' '), 6)}.`,
      isBuiltIn: false,
      createdAt: Date.now(),
      lines: [
        {
          id: `line-${Date.now()}`,
          name: newLineName.trim() || parsed.detectedOpening?.name || 'Main Line',
          moves: parsed.moves.join(' '),
          note: newLineNote.trim() || undefined,
        },
      ],
    };

    onCreateRepertoire(created);
    resetForms();
  };

  const handleSubmitAddLine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepertoire) return;
    setFormError(null);
    const parsed = parseMovesInputToSan(effectiveMovesText);
    if (!parsed.valid) {
      setFormError(parsed.error || 'Enter a valid move sequence.');
      return;
    }

    const line: RepertoireLine = {
      id: `line-${Date.now()}`,
      name: newLineName.trim() || parsed.detectedOpening?.name || `Variation ${selectedRepertoire.lines.length + 1}`,
      moves: parsed.moves.join(' '),
      note: newLineNote.trim() || undefined,
    };

    onAddLineToRepertoire(selectedRepertoire.id, line);
    resetForms();
  };

  // ==================== LIBRARY VIEW (full page) ====================
  if (subView === 'library') {
    const totalLines = repertoires.reduce((n, r) => n + r.lines.length, 0);
    return (
      <div className="max-w-[1240px] mx-auto px-4 sm:px-8 pt-9 pb-14 flex flex-col gap-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-[44px] leading-[1.05]" style={{ letterSpacing: '-0.03em' }}>
              Your openings
            </h1>
            <p className="text-[19px] font-medium leading-[1.45] text-[#4A4039]">
              Pick one to practise. {repertoires.length} openings, {totalLines} lines.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Segmented
              options={[
                { id: 'all', label: 'All' },
                { id: 'w', label: 'White' },
                { id: 'b', label: 'Black' },
              ]}
              value={sideFilter}
              onChange={(v) => setSideFilter(v as 'all' | PieceColor)}
            />
            <button
              type="button"
              onClick={() => {
                resetForms();
                onSelectSubView('create');
              }}
              className="min-h-[52px] px-5 rounded-[16px] bg-[#221C18] text-white text-[17px] font-extrabold flex items-center gap-2 cursor-pointer hover:bg-black transition-colors"
            >
              <Plus className="w-[18px] h-[18px]" style={{ strokeWidth: 2.8 }} />
              Add opening
            </button>
          </div>
        </div>

        {filteredRepertoires.length === 0 ? (
          <p className="text-[17px] font-semibold text-[#6B5F56]">No openings here yet.</p>
        ) : (
          <div className="grid gap-[22px]" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
            {filteredRepertoires.map((rep, i) => {
              const st = statsMap[rep.id];
              const pct = st && st.totalMoves > 0 ? Math.round((st.inTheoryMoves / st.totalMoves) * 100) : 0;
              const pos = positionAfter(rep.lines[0]?.moves ?? '', 8);
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => {
                    onSelectRepertoire(rep);
                    onSelectLineId(null);
                    onSelectSubView('detail');
                  }}
                  className="flex flex-col gap-3.5 pt-4 px-4 pb-5 rounded-[28px] text-left cursor-pointer transition-transform duration-200 hover:-translate-y-1"
                  style={{ background: OPENING_TINTS[i % OPENING_TINTS.length] }}
                >
                  <span className="block w-full pointer-events-none">
                    <MiniBoard fen={pos.fen} last={pos.last} flipped={rep.side === 'b'} />
                  </span>
                  <span className="flex items-center justify-between gap-2 w-full">
                    <span className="font-display text-[22px] leading-[1.15] truncate">{rep.name}</span>
                    <SideChip side={rep.side} />
                  </span>
                  <span className="flex items-center gap-2.5 w-full">
                    <span className="flex-1 h-2.5 rounded-[5px] bg-[#221C18]/10 overflow-hidden">
                      <span className="block h-full rounded-[5px] bg-[#221C18]" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="font-mono text-[16px]">{st && st.totalMoves > 0 ? `${pct}%` : 'New'}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ==================== CREATE REPERTOIRE OR ADD LINE VIEW ====================
  if (subView === 'create' || subView === 'add_line') {
    const isAddLine = subView === 'add_line' && Boolean(selectedRepertoire);

    return (
      <div className="t-card flex-1 min-h-0 flex flex-col overflow-hidden">
        <form
          onSubmit={isAddLine ? handleSubmitAddLine : handleSubmitNewRepertoire}
          className="flex-1 min-h-0 overflow-y-auto p-[26px] flex flex-col gap-5"
        >
          <button
            type="button"
            onClick={() => {
              resetForms();
              onSelectSubView(isAddLine ? 'detail' : 'library');
            }}
            className="btn-outline self-start min-h-[46px] pl-2.5 pr-4 flex items-center gap-1.5 text-[16px]"
          >
            <ChevronLeft className="w-5 h-5" />
            {isAddLine ? selectedRepertoire?.name : 'All openings'}
          </button>

          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-[30px] leading-[1.1]">
              {isAddLine ? 'Add a line' : 'New opening'}
            </h1>
            <p className="text-[16px] font-medium text-[#4A4039]">
              Play the moves on the board, paste them, or pick a known opening.
            </p>
          </div>

          {!isAddLine && (
            <>
              <label className="block">
                <FieldLabel>Name</FieldLabel>
                <input
                  type="text"
                  value={newRepName}
                  onChange={(e) => setNewRepName(e.target.value)}
                  placeholder="My Caro-Kann"
                  className={inputClass}
                />
              </label>
              <div>
                <FieldLabel>Play as</FieldLabel>
                <Choice
                  options={[
                    { id: 'w', label: 'White' },
                    { id: 'b', label: 'Black' },
                  ]}
                  value={newRepSide}
                  onChange={(v) => setNewRepSide(v as PieceColor)}
                />
              </div>
            </>
          )}

          <label className="block">
            <FieldLabel>Line name</FieldLabel>
            <input
              type="text"
              value={newLineName}
              onChange={(e) => setNewLineName(e.target.value)}
              placeholder="Advance Variation"
              className={inputClass}
            />
          </label>

          <div>
            <FieldLabel>Moves</FieldLabel>
            <Choice
              options={[
                { id: 'text', label: 'Type or pick' },
                { id: 'board', label: 'Play on board' },
              ]}
              value={isRecordingMode ? 'board' : 'text'}
              onChange={(v) => {
                if (v === 'board') {
                  setIsRecordingMode(true);
                  onStartRecording();
                } else setIsRecordingMode(false);
              }}
              height={44}
            />
          </div>

          {isRecordingMode ? (
            <div className="rounded-[20px] bg-[#FFF0C2] p-4 flex flex-col gap-3">
              <span className="flex items-center gap-2 text-[15px] font-extrabold text-[#8A5A00]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#F6B93B] animate-pulse" />
                Play the moves on the board
              </span>
              <div className="font-mono text-[16px] leading-relaxed min-h-[26px]">
                {recordingMoves.length > 0 ? formatMovesPreview(recordingMoves.join(' '), 40) : 'Waiting for your first move…'}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onUndoRecordingMove}
                  disabled={recordingMoves.length === 0}
                  className="btn-outline min-h-[42px] px-4 text-[15px]"
                >
                  Undo
                </button>
                <button
                  type="button"
                  onClick={onClearRecording}
                  disabled={recordingMoves.length === 0}
                  className="btn-outline min-h-[42px] px-4 text-[15px]"
                >
                  Clear
                </button>
              </div>
            </div>
          ) : (
            <>
              <textarea
                rows={3}
                value={newLineMoves}
                onChange={(e) => setNewLineMoves(e.target.value)}
                placeholder="1. e4 c6 2. d4 d5 3. e5 Bf5"
                className={`${inputClass} py-3 font-mono resize-none`}
              />
              <div className="flex flex-col gap-2.5">
                <input
                  type="text"
                  value={ecoSearch}
                  onChange={(e) => setEcoSearch(e.target.value)}
                  placeholder="Search known openings"
                  className={inputClass}
                />
                <div className="max-h-56 overflow-y-auto rounded-[20px] bg-[#FBF7F1] border-2 border-[#EADFCF] p-1.5">
                  {matchingEcoOpenings.map((entry) => (
                    <button
                      type="button"
                      key={`${entry.eco}-${entry.name}-${entry.moves}`}
                      onClick={() => {
                        setNewLineMoves(entry.moves);
                        if (!newLineName) setNewLineName(entry.name);
                        if (!isAddLine && !newRepName) setNewRepName(entry.name.split(':')[0].trim());
                        onApplyRecordedMoves(entry.moves.split(' '));
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-[14px] hover:bg-white flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <span className="min-w-0">
                        <span className="block text-[16px] font-bold truncate">{entry.name}</span>
                        <span className="block font-mono text-[14px] text-[#6B5F56] truncate">
                          {formatMovesPreview(entry.moves, 10)}
                        </span>
                      </span>
                      <span className="font-mono text-[14px] text-[#9A8E84] shrink-0">{entry.eco}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <label className="block">
            <FieldLabel>Note for the coach (optional)</FieldLabel>
            <input
              type="text"
              value={newLineNote}
              onChange={(e) => setNewLineNote(e.target.value)}
              placeholder="Develop Bf5 before …e6"
              className={inputClass}
            />
          </label>

          {formError && <Bubble bg="#FDDCDC">{formError}</Bubble>}
        </form>
        <div className="px-[26px] pb-[26px] pt-2 shrink-0">
          <button
            type="button"
            onClick={(e) => (isAddLine ? handleSubmitAddLine(e) : handleSubmitNewRepertoire(e))}
            className="btn-tempo btn-sun w-full min-h-[64px] text-[22px]"
          >
            {isAddLine ? 'Save line' : 'Create opening'}
          </button>
        </div>
      </div>
    );
  }

  // ==================== REPERTOIRE DETAIL ====================
  if (subView === 'detail' && selectedRepertoire) {
    const st = statsMap[selectedRepertoire.id];
    const lineCount = selectedRepertoire.lines.length;
    const tintIdx = Math.max(0, repertoires.findIndex((r) => r.id === selectedRepertoire.id));
    const tint = OPENING_TINTS[tintIdx % OPENING_TINTS.length];
    const pct = st && st.totalMoves > 0 ? Math.round((st.inTheoryMoves / st.totalMoves) * 100) : null;
    const rows = [{ id: null as string | null, name: 'Mix all lines', moves: 'A different line each time' }].concat(
      selectedRepertoire.lines.map((l) => ({ id: l.id, name: l.name, moves: formatMovesPreview(l.moves, 10) }))
    );
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-[18px] overflow-hidden">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectSubView('library')}
            className="btn-outline min-h-[46px] pl-2.5 pr-4 flex items-center gap-1.5 text-[16px]"
          >
            <ChevronLeft className="w-5 h-5" />
            All openings
          </button>
          {!selectedRepertoire.isBuiltIn && (
            <button
              type="button"
              onClick={() => onDeleteRepertoire(selectedRepertoire.id)}
              aria-label="Delete opening"
              title="Delete opening"
              className="btn-outline w-[46px] h-[46px] flex items-center justify-center hover:!text-[#D93A3A]"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="rounded-[28px] p-6 flex flex-col gap-3 shrink-0" style={{ background: tint }}>
          <SideChip side={selectedRepertoire.side} prefix="Play as " />
          <h1 className="font-display text-[38px] leading-[1.05]" style={{ letterSpacing: '-0.03em' }}>
            {selectedRepertoire.name}
          </h1>
          <span className="text-[18px] font-semibold leading-[1.3]">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
            {pct !== null ? ` · you know ${pct}%` : ''}
          </span>
        </div>

        <div className="t-card !rounded-[28px] p-3.5 flex flex-col gap-1 flex-1 min-h-0 overflow-hidden">
          <div className="flex items-center justify-between px-2.5 pt-2 pb-2.5 shrink-0">
            <span className="text-[15px] font-extrabold leading-none text-[#6B5F56]">Pick a line</span>
            <button
              type="button"
              onClick={() => {
                resetForms();
                onSelectSubView('add_line');
              }}
              className="text-[15px] font-extrabold leading-none text-[#6B5F56] hover:text-[#221C18] flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add line
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1">
            {rows.map((row) => {
              const on = selectedLineId === row.id;
              return (
                <div
                  key={row.id ?? 'all'}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectLineId(row.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelectLineId(row.id)}
                  className="group flex flex-col gap-2.5 p-3.5 rounded-[18px] cursor-pointer transition-colors hover:bg-[#FBF7F1]"
                  style={on ? { background: tint } : undefined}
                >
                  <span className="flex items-center gap-3 w-full">
                    <span
                      className="w-[22px] h-[22px] shrink-0 rounded-full box-border bg-white"
                      style={{ border: on ? '7px solid #221C18' : '2.5px solid #C4B8AB' }}
                    />
                    <span className="text-[18px] font-bold leading-[1.2] truncate">{row.name}</span>
                    {row.id && lineCount > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteLine(selectedRepertoire.id, row.id!);
                        }}
                        aria-label={`Delete ${row.name}`}
                        className="ml-auto p-1 text-[#9A8E84] opacity-0 group-hover:opacity-100 hover:text-[#D93A3A] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </span>
                  {on && (
                    <span className={`pl-[34px] text-[16px] leading-[1.5] text-[#4A4039] ${row.id ? 'font-mono' : 'font-semibold'}`}>{row.moves}</span>
                  )}
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className="mt-1 mx-2.5 py-2 flex items-center gap-1.5 text-[15px] font-extrabold text-[#6B5F56] hover:text-[#221C18] cursor-pointer shrink-0"
          >
            <ChevronDown className={`w-4 h-4 transition-transform ${showOptions ? '' : '-rotate-90'}`} />
            Training options
          </button>
          {showOptions && (
            <div className="px-2.5 pb-2 flex flex-col gap-4 shrink-0">
              <div>
                <FieldLabel>After the theory</FieldLabel>
                <Choice
                  options={[
                    { id: 'sparring', label: 'Play on' },
                    { id: 'strict', label: 'Stop' },
                  ]}
                  value={trainingStyle}
                  onChange={(v) => onChangeTrainingStyle(v as RepertoireTrainingStyle)}
                  height={44}
                />
              </div>
              <div>
                <FieldLabel>Opponent strength</FieldLabel>
                <Choice
                  options={(Object.keys(ENGINE_DIFFICULTY_CONFIGS) as EngineDifficulty[]).map((d) => ({
                    id: d,
                    label: ENGINE_DIFFICULTY_CONFIGS[d].eloLabel.replace('~', ''),
                  }))}
                  value={difficulty}
                  onChange={(v) => onChangeDifficulty(v as EngineDifficulty)}
                  height={44}
                />
              </div>
              <button type="button" onClick={onTogglePauseOnMistake} className="w-full flex items-center justify-between cursor-pointer">
                <span className="text-[16px] font-bold">Stop me after a mistake</span>
                <span className={`w-11 h-[26px] rounded-full p-[3px] transition-colors ${pauseOnMistake ? 'bg-[#221C18]' : 'bg-[#EADFCF]'}`}>
                  <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${pauseOnMistake ? 'translate-x-[18px]' : ''}`} />
                </span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onStartTraining(selectedRepertoire, selectedLineId)}
          className="btn-tempo btn-sun w-full min-h-[64px] text-[22px] shrink-0 mb-1.5"
        >
          Start training
        </button>
      </div>
    );
  }

  // ==================== ACTIVE TRAINING VIEW ====================
  const latestAnalyzed = latestUserMove?.analyzed;
  const isLatestSuboptimal =
    latestAnalyzed && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(latestAnalyzed.classification);

  let coachText: string;
  let coachKey: string;
  let coachBg = '#FFE4DC';
  if (gameOverMessage) {
    coachText = `${gameOverMessage} Accuracy: ${sessionStats.avgAccuracy}%.`;
    coachKey = 'over';
    coachBg = '#E3F3DC';
  } else if (isEvaluating) {
    coachText = 'Hmm, let me look at that move…';
    coachKey = 'eval';
  } else if (latestUserMove && latestAnalyzed) {
    const label = CLASSIFICATION_META[latestAnalyzed.classification].label.toLowerCase();
    const parts = [`${latestAnalyzed.san} is ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label} move.`];
    if (latestUserMove.isRepertoireBook) {
      parts.push(latestUserMove.repertoireNote || "That's in your repertoire.");
    } else if (latestUserMove.repertoireExpectedSan && latestUserMove.repertoireExpectedSan.length > 0) {
      parts.push(`Your repertoire plays ${latestUserMove.repertoireExpectedSan.join(' or ')} here.`);
    } else if (isLatestSuboptimal) {
      parts.push(latestAnalyzed.coachMessage);
    }
    if (isLatestSuboptimal && latestAnalyzed.bestMoveSan && latestAnalyzed.bestMoveSan !== latestAnalyzed.san) {
      parts.push(`Better was ${latestAnalyzed.bestMoveSan}.`);
    }
    coachText = parts.join(' ');
    coachKey = `mv-${history.length}`;
    coachBg = KIND_TINT[latestAnalyzed.classification] ?? '#FFE4DC';
  } else {
    coachText = isEngineThinking
      ? "I'll start."
      : `Your move! Let's practise the ${activeVariationName || selectedRepertoire?.name}.`;
    coachKey = 'intro';
  }

  const rows = pairRows<MoveCell>(
    history.map((mv) => ({
      san: mv.san,
      classification: mv.isUserMove ? mv.analyzed?.classification : undefined,
      muted: !mv.isUserMove,
    }))
  );
  if (rows.length) {
    const lastRow = rows[rows.length - 1];
    const lastCell = lastRow.b ?? lastRow.w;
    if (lastCell) lastCell.active = true;
  }

  return (
    <div className="t-card flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 flex flex-col gap-[18px] p-[26px] pb-0 overflow-hidden">
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex flex-col gap-1.5 min-w-0">
            <span className="font-display text-[26px] leading-[1.1] truncate">{selectedRepertoire?.name}</span>
            <Chip bg={inRepertoireBook ? '#FFF0C2' : '#DDE8FF'} fg={inRepertoireBook ? '#8A5A00' : '#2340A8'}>
              {inRepertoireBook ? activeVariationName || 'In theory' : 'Out of book · playing on'}
            </Chip>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSelectSubView('detail')}
              className="btn-outline min-h-[46px] px-4 text-[16px]"
            >
              Lines
            </button>
            <button
              type="button"
              onClick={onRestartSession}
              aria-label="Start over"
              title="Start over"
              className="btn-outline w-[46px] h-[46px] flex items-center justify-center"
            >
              <RotateCcw className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex gap-3 items-start shrink-0">
          <OttoAvatar size={48} />
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <Bubble bg={coachBg}>
              <TypedText key={coachKey} text={coachText} />
            </Bubble>
            {hintMessage && (
              <Bubble bg="#FFE6CC" first={false}>
                {hintMessage}
              </Bubble>
            )}
            {userMoves.length > 0 && (
              <span className="px-1 text-[15px] font-bold text-[#6B5F56]">
                Accuracy <span className="font-mono font-medium text-[#221C18]">{sessionStats.avgAccuracy}%</span>
                {sessionStats.theoryEligible > 0 && (
                  <>
                    {' · '}Book{' '}
                    <span className="font-mono font-medium text-[#221C18]">
                      {sessionStats.theoryCount}/{sessionStats.theoryEligible}
                    </span>
                  </>
                )}
              </span>
            )}
          </div>
        </div>

        <MoveRows
          rows={rows}
          className="flex-1 min-h-[96px]"
          footer={
            history.length >= 4 ? (
              <button
                type="button"
                onClick={onSendToGameReview}
                className="mt-1 mx-2 mb-1 text-[15px] font-bold text-[#3559D6] hover:underline flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                Review this session
              </button>
            ) : null
          }
        />
      </div>

      <div className="p-[26px] pt-[18px] shrink-0">
        {pausedAfterMistake && !gameOverMessage ? (
          <div className="grid grid-cols-[1.6fr_1fr] gap-2.5">
            <button type="button" onClick={onUndoLastTurn} className="btn-tempo btn-sun btn-sm min-h-[58px] text-[19px] flex items-center justify-center gap-2">
              <Undo2 className="w-5 h-5" />
              Try again
            </button>
            <button type="button" onClick={onContinueAfterMistake} className="btn-outline min-h-[58px] text-[16px]">
              Continue
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_1.6fr_1fr] gap-2.5">
            <IconBtn label="Take back" onClick={onUndoLastTurn} disabled={userMoves.length === 0 || isEvaluating} className="min-h-[58px]">
              <Undo2 className="w-5 h-5" />
              Undo
            </IconBtn>
            <button
              type="button"
              onClick={onRequestHint}
              disabled={isEvaluating || isEngineThinking || Boolean(gameOverMessage)}
              className="btn-tempo btn-sun btn-sm min-h-[58px] text-[19px] flex items-center justify-center gap-2"
            >
              <Lightbulb className="w-5 h-5" />
              Hint
            </button>
            <IconBtn
              label="Show the best move"
              onClick={onToggleBestArrow}
              disabled={!latestAnalyzed?.bestMoveUci}
              className={`min-h-[58px] ${showBestArrow ? '!border-[#221C18]' : ''}`}
            >
              <Star className="w-5 h-5" />
              Best
            </IconBtn>
          </div>
        )}
      </div>
    </div>
  );
};
