export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type EngineStrength = 'full' | 'lite';

export interface EngineEval {
  /** 'cp' = centipawns from White's perspective; 'mate' = mate in N (+White mates, -Black mates) */
  type: 'cp' | 'mate';
  value: number;
  depth: number;
  bestMoveUci: string;
  pvUci: string[];
  /** Optional source tag when evaluation came from Lichess Cloud Eval or Syzygy tablebase */
  source?: 'local' | 'cloud' | 'tablebase';
}

export interface EngineLine {
  multipv: number;
  type: 'cp' | 'mate';
  value: number;
  depth: number;
  pvUci: string[];
  pvSan: string[];
}

export interface ParsedMove {
  ply: number; // 1-based ply index (1 = White's 1st move, 2 = Black's 1st move)
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PieceType;
  flags: string;
  fenBefore: string;
  fenAfter: string;
  clock?: string;
  clockSeconds?: number;
  timeSpentSec?: number;
}

export type SkillId = 'free_pieces' | 'checks' | 'checkmates' | 'defends' | 'retreats';

export interface SkillEarned {
  id: SkillId;
  label: string;
}

export interface TacticalArrow {
  from: string;
  to: string;
  kind: 'best' | 'threat' | 'opportunity' | 'mistake';
}

export interface PhaseTakeaway {
  id: 'openings' | 'tactics' | 'strategy';
  title: string;
  grade: 'strong' | 'ok' | 'needs_work';
  summary: string;
  whiteScore: number;
  blackScore: number;
}

export interface AnalyzedMove extends ParsedMove {
  evalBefore: EngineEval;
  evalAfter: EngineEval;
  bestMoveUci: string;
  bestMoveSan: string;
  bestLineUci: string[];
  bestLineSan: string[];
  replyBestUci: string;
  replyBestSan: string;
  /** Win probability for the moving side before the move (0..1) */
  winProbBefore: number;
  /** Win probability for the moving side after the move (0..1) */
  winProbAfter: number;
  /** Expected points lost (0..1) */
  winProbLoss: number;
  /** Move accuracy 0..100 */
  accuracy: number;
  classification: MoveClassification;
  coachTitle: string;
  coachMessage: string;
  isKeyMoment: boolean;
  isLastBookMove?: boolean;
  skillEarned?: SkillEarned;
  /** Automatic contextual board arrows (matches Chess.com: orange mistake + green best / red threat / cyan opportunity) */
  autoArrows?: TacticalArrow[];
}

export interface GameHeaders {
  White: string;
  Black: string;
  WhiteElo?: string;
  BlackElo?: string;
  Result: string;
  Date?: string;
  Event?: string;
  Site?: string;
  TimeControl?: string;
  Termination?: string;
  ECO?: string;
  Opening?: string;
  [key: string]: string | undefined;
}

export interface ParsedGame {
  headers: GameHeaders;
  pgn: string;
  initialFen: string;
  moves: ParsedMove[];
  openingName: string;
  openingEco: string;
  bookDepth: number;
}

export type ClassificationCounts = Record<MoveClassification, number>;

export interface GameReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteRatingEstimate: number;
  blackRatingEstimate: number;
  whiteCounts: ClassificationCounts;
  blackCounts: ClassificationCounts;
  whiteSkillPoints: number;
  blackSkillPoints: number;
  keyMomentPlies: number[];
  openingName: string;
  openingEco: string;
  phaseSummary: string;
  overviewBlurb: string;
  peakAdvantageLabel: string;
  openingGradeWhite: string;
  openingGradeBlack: string;
  strategyLabel: string;
  takeaways: PhaseTakeaway[];
}

export type BoardThemeId = 'tempo' | 'sky' | 'classic' | 'walnut' | 'ocean' | 'slate';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  highlightLight: string;
  highlightDark: string;
}

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
  opacity?: number;
}

export type AppMode = 'play' | 'review' | 'repertoire' | 'scenarios';

export type EngineDifficulty = 'club' | 'intermediate' | 'advanced' | 'master' | 'full';

export type RepertoireTrainingStyle = 'sparring' | 'strict';

export interface RepertoireLine {
  id: string;
  name: string;
  /** Space-separated SAN moves from starting position, e.g. "e4 c6 d4 d5 e5 Bf5" */
  moves: string;
  /** Optional coach note explaining the key plan of this line */
  note?: string;
  /** Optional per-ply coach hints keyed by 1-based ply number */
  plyNotes?: Record<number, string>;
}

export interface Repertoire {
  id: string;
  name: string;
  eco?: string;
  side: PieceColor;
  description: string;
  lines: RepertoireLine[];
  isBuiltIn?: boolean;
  createdAt: number;
}

export interface RepertoireStats {
  sessionsPlayed: number;
  totalMoves: number;
  inTheoryMoves: number;
  bestOrGoodMoves: number;
  mistakesAndBlunders: number;
  bestAccuracy: number;
  lastPlayedAt?: number;
}

export interface TrainerMoveFeedback {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  isUserMove: boolean;
  isRepertoireBook: boolean;
  repertoireExpectedSan?: string[];
  repertoireNote?: string;
  analyzed?: AnalyzedMove;
  evalAfter?: EngineEval;
}

export type ScenarioCategory =
  | 'opening_ideas'
  | 'tactics'
  | 'endgames'
  | 'strategy'
  | 'defense';

export type ScenarioDifficulty = 'beginner' | 'intermediate' | 'advanced';

export type ScenarioGoalType = 'sequence' | 'win' | 'draw';

export interface Scenario {
  id: string;
  title: string;
  category: ScenarioCategory;
  difficulty: ScenarioDifficulty;
  openingTag?: string;
  side: PieceColor;
  fen: string;
  goalType: ScenarioGoalType;
  goalLabel: string;
  description: string;
  keyIdea: string;
  hint: string;
  /** For guided tactical/idea scenarios: expected main line in SAN (alternating user & engine moves) */
  solutionSan?: string[];
  /** Number of user moves needed to pass a 'draw' or survival scenario */
  targetMoves?: number;
  isBuiltIn?: boolean;
}

export interface ScenarioProgress {
  solved: boolean;
  attempts: number;
  bestAccuracy: number;
  lastPlayedAt: number;
}
