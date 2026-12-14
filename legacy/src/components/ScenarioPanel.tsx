import React, { useMemo, useState } from 'react';
import { ChevronLeft, Play, Plus, Trash2 } from 'lucide-react';
import {
  EngineDifficulty,
  Scenario,
  ScenarioCategory,
  ScenarioDifficulty,
  ScenarioGoalType,
  ScenarioProgress,
  TrainerMoveFeedback,
} from '../types/chess';
import { SCENARIO_CATEGORY_META, validateScenarioFen } from '../data/scenarios';
import { CLASSIFICATION_META } from './ClassificationBadge';
import { Bubble, Chip, Choice, FieldLabel, MoveRows, OttoAvatar, TypedText, inputClass, pairRows, type MoveCell, KIND_TINT } from './ui';
import { ENGINE_DIFFICULTY_CONFIGS } from '../engine/stockfishService';

export type ScenarioSubView = 'library' | 'create' | 'play';

interface ScenarioPanelProps {
  scenarios: Scenario[];
  progressMap: Record<string, ScenarioProgress>;
  subView: ScenarioSubView;
  activeScenario: Scenario | null;
  /** The set picked in the left column. */
  category: ScenarioCategory;
  difficulty: EngineDifficulty;
  // Active play state
  history: TrainerMoveFeedback[];
  isEvaluating: boolean;
  isEngineThinking: boolean;
  pausedAfterMistake: boolean;
  scenarioStatus: 'playing' | 'solved' | 'failed';
  statusMessage: string | null;
  showHint: boolean;
  showKeyIdea: boolean;
  // Callbacks
  onSelectSubView: (v: ScenarioSubView) => void;
  onStartScenario: (scenario: Scenario) => void;
  onNextScenario: () => void;
  onCreateScenario: (scenario: Scenario) => void;
  onDeleteScenario: (scenarioId: string) => void;
  onChangeDifficulty: (d: EngineDifficulty) => void;
  onUndoLastTurn: () => void;
  onContinueAfterMistake: () => void;
  onRequestHint: () => void;
  onToggleKeyIdea: () => void;
  onRevealSolution: () => void;
  onResetScenario: () => void;
}

const DIFFICULTY_LABEL: Record<ScenarioDifficulty, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

const CATEGORY_ORDER: ScenarioCategory[] = ['opening_ideas', 'tactics', 'endgames', 'strategy', 'defense'];

/** Look of each set: tile tint, strong ink, darker text ink, icon piece. */
export const SET_STYLE: Record<ScenarioCategory, { name: string; short: string; tile: string; ink: string; deep: string; piece: string }> = {
  opening_ideas: { name: 'Opening traps', short: 'Opening trap', tile: '#FBDDEA', ink: '#C93F79', deep: '#8E2353', piece: 'N' },
  tactics: { name: 'Tactics', short: 'Tactic', tile: '#DDE8FF', ink: '#3559D6', deep: '#2340A8', piece: 'B' },
  endgames: { name: 'Endgames', short: 'Endgame', tile: '#FFF0C2', ink: '#C98B12', deep: '#8A5A00', piece: 'P' },
  strategy: { name: 'Strategy', short: 'Strategy', tile: '#FFE4DC', ink: '#D8452B', deep: '#A93119', piece: 'Q' },
  defense: { name: 'Defence', short: 'Defence', tile: '#D4F2EE', ink: '#16786F', deep: '#16786F', piece: 'R' },
};

export const ScenarioPanel: React.FC<ScenarioPanelProps> = ({
  scenarios,
  progressMap,
  subView,
  activeScenario,
  category: pickedSet,
  difficulty,
  history,
  isEvaluating,
  isEngineThinking,
  pausedAfterMistake,
  scenarioStatus,
  statusMessage,
  showHint,
  showKeyIdea,
  onSelectSubView,
  onStartScenario,
  onNextScenario,
  onCreateScenario,
  onDeleteScenario,
  onChangeDifficulty,
  onUndoLastTurn,
  onContinueAfterMistake,
  onRequestHint,
  onToggleKeyIdea,
  onRevealSolution,
  onResetScenario,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | ScenarioCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Custom scenario creator state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ScenarioCategory>('tactics');
  const [scDifficulty, setScDifficulty] = useState<ScenarioDifficulty>('intermediate');
  const [goalType, setGoalType] = useState<ScenarioGoalType>('win');
  const [fenInput, setFenInput] = useState('');
  const [goalLabel, setGoalLabel] = useState('');
  const [description, setDescription] = useState('');
  const [keyIdea, setKeyIdea] = useState('');
  const [hintText, setHintText] = useState('');
  const [solutionText, setSolutionText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const solvedCount = useMemo(
    () => scenarios.filter((s) => progressMap[s.id]?.solved).length,
    [scenarios, progressMap]
  );

  const filteredScenarios = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scenarios.filter((sc) => {
      if (categoryFilter !== 'all' && sc.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        sc.title.toLowerCase().includes(q) ||
        sc.description.toLowerCase().includes(q) ||
        (sc.openingTag || '').toLowerCase().includes(q) ||
        sc.keyIdea.toLowerCase().includes(q)
      );
    });
  }, [scenarios, categoryFilter, searchQuery]);

  const userMoves = useMemo(() => history.filter((h) => h.isUserMove), [history]);
  const latestUserMove = userMoves.length > 0 ? userMoves[userMoves.length - 1] : null;
  const sessionAccuracy = useMemo(() => {
    const rated = userMoves.filter((m) => Boolean(m.analyzed));
    if (rated.length === 0) return 100;
    return Math.round(
      rated.reduce((sum, m) => sum + (m.analyzed?.accuracy || 0), 0) / rated.length
    );
  }, [userMoves]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Give your scenario a title.');
      return;
    }
    const fenCheck = validateScenarioFen(fenInput);
    if (!fenCheck.valid) {
      setFormError(fenCheck.error || 'Enter a valid FEN position.');
      return;
    }

    const parsedSolution = solutionText
      .replace(/\d+\.(\.\.)?/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (goalType === 'sequence' && parsedSolution.length === 0) {
      setFormError('Guided sequence scenarios require at least 1 SAN move (e.g. Nd6# or Bxh7+ Kxh7 Ng5+).');
      return;
    }

    const created: Scenario = {
      id: `custom-sc-${Date.now()}`,
      title: title.trim(),
      category,
      difficulty: scDifficulty,
      side: fenCheck.side,
      fen: fenInput.trim(),
      goalType,
      goalLabel:
        goalLabel.trim() ||
        (goalType === 'draw'
          ? 'Hold the draw against Stockfish'
          : goalType === 'sequence'
          ? 'Find the winning sequence'
          : 'Win the position against Stockfish'),
      description: description.trim() || 'Custom training scenario.',
      keyIdea: keyIdea.trim() || 'Calculate forcing moves first: checks, captures, and threats.',
      hint: hintText.trim() || 'Look for active piece play and forcing continuations.',
      solutionSan: parsedSolution.length > 0 ? parsedSolution : undefined,
      targetMoves: goalType === 'draw' ? 6 : undefined,
      isBuiltIn: false,
    };

    onCreateScenario(created);
    setTitle('');
    setFenInput('');
    setGoalLabel('');
    setDescription('');
    setKeyIdea('');
    setHintText('');
    setSolutionText('');
    setFormError(null);
  };

  // ==================== LIBRARY (aside list for the chosen set) ====================
  const set = SET_STYLE[pickedSet];
  const setMeta = SCENARIO_CATEGORY_META[pickedSet];
  if (subView === 'library') {
    const inSet = scenarios.filter((sc) => sc.category === pickedSet);
    return (
      <div className="t-card flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="p-[26px] pb-4 flex flex-col gap-2 shrink-0">
          <h2 className="font-display text-[28px] leading-[1.1]">{set.name}</h2>
          <p className="text-[16px] font-medium leading-[1.45] text-[#4A4039]">{setMeta.description}</p>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 flex flex-col gap-1">
          {inSet.length === 0 ? (
            <p className="px-3 text-[16px] font-semibold text-[#6B5F56]">Nothing in this set yet.</p>
          ) : (
            inSet.map((sc) => {
              const solved = progressMap[sc.id]?.solved;
              return (
                <div
                  key={sc.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onStartScenario(sc)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onStartScenario(sc)}
                  className="group flex items-center gap-3 p-3.5 rounded-[18px] hover:bg-[#FBF7F1] transition-colors cursor-pointer"
                >
                  <span className="min-w-0 flex-1 flex flex-col gap-1.5">
                    <span className="text-[18px] font-bold leading-[1.2] line-clamp-2">{sc.title}</span>
                    <span className="text-[15px] font-semibold leading-[1.3] text-[#6B5F56] line-clamp-1">
                      {DIFFICULTY_LABEL[sc.difficulty]} · {sc.goalLabel}
                    </span>
                  </span>
                  {!sc.isBuiltIn && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteScenario(sc.id);
                      }}
                      aria-label={`Delete ${sc.title}`}
                      className="p-1 text-[#9A8E84] opacity-0 group-hover:opacity-100 hover:text-[#D93A3A] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  {solved ? (
                    <span className="px-2.5 py-1.5 rounded-[10px] bg-[#E3F3DC] text-[#2F7A26] text-[14px] font-bold leading-none shrink-0">
                      Solved
                    </span>
                  ) : (
                    <span className="w-9 h-9 rounded-full flex items-center justify-center bg-[#FBDDEA] text-[#C93F79] group-hover:bg-[#C93F79] group-hover:text-white transition-colors shrink-0">
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
        <div className="p-[26px] pt-4 shrink-0">
          <button type="button" onClick={() => onSelectSubView('create')} className="btn-outline w-full min-h-[52px] text-[16px] flex items-center justify-center gap-2">
            <Plus className="w-5 h-5" />
            Make your own scenario
          </button>
        </div>
      </div>
    );
  }

  // ==================== CREATE CUSTOM SCENARIO ====================
  if (subView === 'create') {
    return (
      <div className="t-card flex-1 min-h-0 flex flex-col overflow-hidden">
        <form onSubmit={handleCreateSubmit} className="flex-1 min-h-0 overflow-y-auto p-[26px] flex flex-col gap-5">
          <button
            type="button"
            onClick={() => onSelectSubView('library')}
            className="btn-outline self-start min-h-[46px] pl-2.5 pr-4 flex items-center gap-1.5 text-[16px]"
          >
            <ChevronLeft className="w-5 h-5" />
            Back
          </button>
          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-[30px] leading-[1.1]">New scenario</h1>
            <p className="text-[16px] font-medium text-[#4A4039]">Start from any position and practise it against the engine.</p>
          </div>
          <label className="block">
            <FieldLabel>Title</FieldLabel>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Caro-Kann endgame drill" className={inputClass} />
          </label>
          <label className="block">
            <FieldLabel>Position (FEN)</FieldLabel>
            <input
              type="text"
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              placeholder="r1bqkb1r/pp1npppp/2p2n2/8/3PN3/8/PPP1QPPP/R1B1KBNR w KQkq - 2 6"
              className={`${inputClass} font-mono !text-[14px]`}
            />
          </label>
          <div>
            <FieldLabel>Set</FieldLabel>
            <Choice
              options={CATEGORY_ORDER.map((c) => ({ id: c, label: SET_STYLE[c].short }))}
              value={category}
              onChange={(v) => setCategory(v as ScenarioCategory)}
              cols={3}
              height={44}
            />
          </div>
          <div>
            <FieldLabel>Difficulty</FieldLabel>
            <Choice
              options={[
                { id: 'beginner', label: 'Beginner' },
                { id: 'intermediate', label: 'Intermediate' },
                { id: 'advanced', label: 'Advanced' },
              ]}
              value={scDifficulty}
              onChange={(v) => setScDifficulty(v as ScenarioDifficulty)}
              height={44}
            />
          </div>
          <div>
            <FieldLabel>Goal</FieldLabel>
            <Choice
              options={[
                { id: 'win', label: 'Win it' },
                { id: 'draw', label: 'Hold a draw' },
                { id: 'sequence', label: 'Exact moves' },
              ]}
              value={goalType}
              onChange={(v) => setGoalType(v as ScenarioGoalType)}
              height={44}
            />
          </div>
          {goalType === 'sequence' && (
            <label className="block">
              <FieldLabel>Solution moves</FieldLabel>
              <input type="text" value={solutionText} onChange={(e) => setSolutionText(e.target.value)} placeholder="Bxh7+ Kxh7 Ng5+" className={`${inputClass} font-mono`} />
            </label>
          )}
          <label className="block">
            <FieldLabel>What should the player do?</FieldLabel>
            <input type="text" value={goalLabel} onChange={(e) => setGoalLabel(e.target.value)} placeholder="Convert the extra pawn" className={inputClass} />
          </label>
          <label className="block">
            <FieldLabel>Key idea (optional)</FieldLabel>
            <textarea rows={2} value={keyIdea} onChange={(e) => setKeyIdea(e.target.value)} placeholder="The plan to remember" className={`${inputClass} py-3 resize-none`} />
          </label>
          <label className="block">
            <FieldLabel>Hint (optional)</FieldLabel>
            <input type="text" value={hintText} onChange={(e) => setHintText(e.target.value)} placeholder="A nudge without spoiling it" className={inputClass} />
          </label>
          {formError && <Bubble bg="#FDDCDC">{formError}</Bubble>}
        </form>
        <div className="px-[26px] pb-[26px] pt-2 shrink-0">
          <button type="button" onClick={(e) => handleCreateSubmit(e)} className="btn-tempo btn-berry w-full min-h-[60px] text-[20px]">
            Save and practise
          </button>
        </div>
      </div>
    );
  }

  // ==================== ACTIVE SCENARIO ====================
  if (!activeScenario) return null;
  const sc = SET_STYLE[activeScenario.category];
  const latestAnalyzed = latestUserMove?.analyzed;
  const isLatestSuboptimal =
    latestAnalyzed && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(latestAnalyzed.classification);

  let message: string;
  let messageKey: string;
  let messageBg = '#FFE4DC';
  if (scenarioStatus === 'solved') {
    message = statusMessage || `Hoo-ray! ${activeScenario.keyIdea}`;
    messageKey = 'solved';
    messageBg = '#E3F3DC';
  } else if (scenarioStatus === 'failed') {
    message = statusMessage || 'That one slipped away. Take back a move or start over and try the plan again.';
    messageKey = 'failed';
    messageBg = '#FDDCDC';
  } else if (isEvaluating) {
    message = 'Hmm, let me look at that move…';
    messageKey = 'eval';
  } else if (latestAnalyzed) {
    const label = CLASSIFICATION_META[latestAnalyzed.classification].label.toLowerCase();
    message = `${latestAnalyzed.san} is ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label} move. ${latestAnalyzed.coachMessage}`;
    if (isLatestSuboptimal && latestAnalyzed.bestMoveSan && latestAnalyzed.bestMoveSan !== latestAnalyzed.san) {
      message += ` ${latestAnalyzed.bestMoveSan} was better.`;
    }
    messageKey = `mv-${history.length}`;
    messageBg = KIND_TINT[latestAnalyzed.classification] ?? '#FFE4DC';
  } else {
    message = 'Your move! Take a good look at the position before you play.';
    messageKey = 'intro';
  }
  const nextTitle = (() => {
    const i = scenarios.findIndex((s) => s.id === activeScenario.id);
    return scenarios[(i + 1) % scenarios.length]?.title;
  })();
  const rows = pairRows<MoveCell>(
    history.map((mv) => ({
      san: mv.san,
      classification: mv.isUserMove ? mv.analyzed?.classification : undefined,
      muted: !mv.isUserMove,
    })),
    history[0]?.color === 'b'
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-4 overflow-y-auto pb-1.5">
      <div className="rounded-[28px] p-[22px] flex flex-col gap-3 shrink-0" style={{ background: sc.tile }}>
        <div className="flex gap-2 flex-wrap">
          <Chip bg={sc.ink} fg="#FFFFFF">
            {sc.short}
          </Chip>
          <Chip bg="#FFFFFF">{DIFFICULTY_LABEL[activeScenario.difficulty]}</Chip>
        </div>
        <h2 className="font-display text-[28px] leading-[1.1]">{activeScenario.title}</h2>
        <p className="text-[17px] font-semibold leading-[1.45]">{activeScenario.description}</p>
        <span className="flex items-center gap-2 text-[18px] font-extrabold leading-[1.2]" style={{ color: sc.deep }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true" className="shrink-0">
            <circle cx="12" cy="12" r="8" />
            <circle cx="12" cy="12" r="2.5" fill="currentColor" />
          </svg>
          {activeScenario.goalLabel}
        </span>
      </div>

      <div className="t-card !rounded-[28px] p-5 flex flex-col gap-4 shrink-0">
        <div className="flex gap-3 items-start">
          <OttoAvatar size={52} />
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <Bubble bg={messageBg}>
              <TypedText key={messageKey} text={message} />
            </Bubble>
            {showHint && scenarioStatus === 'playing' && (
              <Bubble bg="#FFF0C2" first={false}>
                {activeScenario.hint}
              </Bubble>
            )}
            {showKeyIdea && (
              <Bubble bg="#DDE8FF" first={false}>
                {activeScenario.keyIdea}
              </Bubble>
            )}
          </div>
        </div>

        {scenarioStatus === 'solved' ? (
          <>
            <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-[16px] bg-[#E3F3DC]">
              <span className="text-[16px] font-extrabold text-[#2F7A26]">Solved!</span>
              <span className="ml-auto font-mono text-[17px]">{sessionAccuracy}% accuracy</span>
            </div>
            <div className="grid grid-cols-[1fr_1.6fr] gap-2">
              <button type="button" onClick={onResetScenario} className="btn-outline min-h-[52px] text-[16px]">
                Again
              </button>
              <button
                type="button"
                onClick={onNextScenario}
                className="min-h-[52px] px-4 rounded-[16px] bg-[#221C18] text-white text-[17px] font-bold flex items-center justify-between gap-2 cursor-pointer hover:bg-black transition-colors"
              >
                <span className="truncate">Next{nextTitle ? `: ${nextTitle}` : ''}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </>
        ) : pausedAfterMistake ? (
          <div className="grid grid-cols-[1.6fr_1fr] gap-2">
            <button type="button" onClick={onUndoLastTurn} className="btn-tempo btn-berry btn-sm min-h-[56px] text-[19px]">
              Try again
            </button>
            <button type="button" onClick={onContinueAfterMistake} className="btn-outline min-h-[56px] text-[16px]">
              Continue
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-2">
              <button type="button" onClick={onUndoLastTurn} disabled={userMoves.length === 0 || isEvaluating} className="btn-outline min-h-[52px] text-[16px]">
                Undo
              </button>
              <button type="button" onClick={onRequestHint} disabled={isEvaluating || isEngineThinking} className="btn-outline min-h-[52px] text-[16px]">
                Hint
              </button>
              <button type="button" onClick={onRevealSolution} disabled={isEvaluating || isEngineThinking} className="btn-outline min-h-[52px] text-[16px]">
                Best
              </button>
              <button type="button" onClick={onResetScenario} className="btn-outline min-h-[52px] text-[16px]">
                Reset
              </button>
            </div>
            <button type="button" onClick={onToggleKeyIdea} className="btn-tempo btn-berry btn-sm min-h-[58px] text-[19px]">
              {showKeyIdea ? 'Hide the key idea' : 'Show the key idea'}
            </button>
          </>
        )}

        {activeScenario.goalType !== 'sequence' && scenarioStatus === 'playing' && (
          <div>
            <FieldLabel>Opponent strength</FieldLabel>
            <Choice
              options={(['club', 'intermediate', 'advanced', 'master'] as EngineDifficulty[]).map((d) => ({
                id: d,
                label: ENGINE_DIFFICULTY_CONFIGS[d].eloLabel.replace('~', ''),
              }))}
              value={difficulty}
              onChange={(v) => onChangeDifficulty(v as EngineDifficulty)}
              height={42}
            />
          </div>
        )}

        {history.length > 0 && <MoveRows rows={rows} activeBg="#FBDDEA" activeFg="#8E2353" className="max-h-[200px]" />}
      </div>
    </div>
  );
};

/* ---------- Left column: the scenario sets ---------- */

export const ScenarioSetsColumn: React.FC<{
  scenarios: Scenario[];
  progressMap: Record<string, ScenarioProgress>;
  active: ScenarioCategory;
  onPick: (c: ScenarioCategory) => void;
}> = ({ scenarios, progressMap, active, onPick }) => (
  <aside aria-label="Scenario sets" className="flex-[1_1_240px] min-w-0 max-w-[270px] flex flex-col gap-2.5">
    <h1 className="font-display text-[36px] leading-[1.05] mb-1.5" style={{ letterSpacing: '-0.03em' }}>
      Scenarios
    </h1>
    {CATEGORY_ORDER.map((c) => {
      const st = SET_STYLE[c];
      const inSet = scenarios.filter((s) => s.category === c);
      const solved = inSet.filter((s) => progressMap[s.id]?.solved).length;
      const on = c === active;
      return (
        <button
          key={c}
          type="button"
          onClick={() => onPick(c)}
          aria-pressed={on}
          className="flex items-center gap-3 p-3 rounded-[20px] text-left cursor-pointer transition-colors border-2"
          style={on ? { background: '#FFFFFF', borderColor: '#221C18' } : { background: 'transparent', borderColor: 'transparent' }}
        >
          <span className="w-11 h-11 shrink-0 rounded-[14px] flex items-center justify-center" style={{ background: st.tile }}>
            <img src={`/pieces/tempo/w${st.piece}.svg`} alt="" className="w-9 h-9" />
          </span>
          <span className="flex flex-col gap-1 min-w-0">
            <span className="text-[17px] font-bold leading-[1.2] truncate">{st.name}</span>
            <span className="font-mono text-[14px] leading-none text-[#6B5F56]">
              {solved} / {inSet.length} solved
            </span>
          </span>
        </button>
      );
    })}
  </aside>
);
